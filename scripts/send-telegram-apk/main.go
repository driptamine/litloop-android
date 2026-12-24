package main

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"math/rand/v2"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/gotd/td/session"
	"github.com/gotd/td/telegram"
	"github.com/gotd/td/telegram/uploader"
	"github.com/gotd/td/tg"
)

func confirmation(result tg.UpdatesClass, randomID int64) int {
	var updates []tg.UpdateClass
	switch u := result.(type) {
	case *tg.UpdateShortSentMessage:
		return u.ID
	case *tg.Updates:
		updates = u.Updates
	case *tg.UpdatesCombined:
		updates = u.Updates
	case *tg.UpdateShort:
		updates = []tg.UpdateClass{u.Update}
	}
	for _, update := range updates {
		if m, ok := update.(*tg.UpdateMessageID); ok && m.RandomID == randomID {
			return m.ID
		}
	}
	return 0
}

func savedMessage(ctx context.Context, api *tg.Client, id int, selfID int64) (*tg.Message, error) {
	result, err := api.MessagesGetMessages(ctx, []tg.InputMessageClass{&tg.InputMessageID{ID: id}})
	if err != nil {
		return nil, err
	}
	modified, ok := result.AsModified()
	if !ok {
		return nil, fmt.Errorf("message is unavailable")
	}
	for _, value := range modified.GetMessages() {
		if m, ok := value.(*tg.Message); ok && m.ID == id {
			if peer, ok := m.PeerID.(*tg.PeerUser); ok && peer.UserID == selfID {
				return m, nil
			}
		}
	}
	return nil, fmt.Errorf("could not verify the message in Saved Messages")
}

func send(metadata, apkPath string) error {
	if !strings.EqualFold(filepath.Ext(apkPath), ".apk") {
		return fmt.Errorf("expected an APK file")
	}
	stat, err := os.Stat(apkPath)
	if err != nil {
		return err
	}
	if !stat.Mode().IsRegular() || stat.Size() == 0 {
		return fmt.Errorf("APK must be a nonempty regular file")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 12*time.Minute)
	defer cancel()
	config, err := os.Open(filepath.Join(metadata, "config.json"))
	if err != nil {
		return err
	}
	var data map[string]any
	decoder := json.NewDecoder(config)
	decoder.UseNumber()
	err = decoder.Decode(&data)
	config.Close()
	if err != nil {
		return err
	}
	apiID, err := strconv.Atoi(strings.TrimSpace(fmt.Sprint(data["api_id"])))
	if err != nil {
		return fmt.Errorf("invalid Telegram application ID")
	}
	apiHash, _ := data["api_hash"].(string)
	if apiID < 1 || len(apiHash) != 32 {
		return fmt.Errorf("Telegram configuration incomplete")
	}
	// Keep the session used by the running nsfw-go uploader untouched.
	stored, err := os.ReadFile(filepath.Join(metadata, "gotd.json"))
	if err != nil {
		return err
	}
	storage := new(session.StorageMemory)
	if err = storage.StoreSession(ctx, stored); err != nil {
		return err
	}
	client := telegram.NewClient(apiID, apiHash, telegram.Options{SessionStorage: storage})
	return client.Run(ctx, func(ctx context.Context) error {
		status, err := client.Auth().Status(ctx)
		if err != nil {
			return err
		}
		if !status.Authorized {
			return fmt.Errorf("saved Telegram session is unauthorized")
		}
		api := client.API()
		randomID := int64(rand.Uint64())
		file, err := uploader.NewUploader(api).WithThreads(4).FromPath(ctx, apkPath)
		if err != nil {
			return err
		}
		updates, err := api.MessagesSendMedia(ctx, &tg.MessagesSendMediaRequest{
			Peer: &tg.InputPeerSelf{}, RandomID: randomID, Message: "LitLoop Android",
			Media: &tg.InputMediaUploadedDocument{File: file, ForceFile: true, MimeType: "application/vnd.android.package-archive",
				Attributes: []tg.DocumentAttributeClass{&tg.DocumentAttributeFilename{FileName: filepath.Base(apkPath)}}},
		})
		if err != nil {
			return err
		}
		id := confirmation(updates, randomID)
		if id <= 0 {
			return fmt.Errorf("Telegram response did not contain a confirmed message ID. Check Saved Messages before retrying")
		}
		fmt.Printf("Saved Messages confirmed, message %d\n", id)
		m, e := savedMessage(ctx, api, id, status.User.ID)
		if e != nil {
			return e
		}
		media, ok := m.Media.(*tg.MessageMediaDocument)
		if !ok {
			return fmt.Errorf("Telegram did not return an APK document")
		}
		document, ok := media.Document.(*tg.Document)
		if !ok {
			return fmt.Errorf("Telegram document metadata missing")
		}
		if document.Size != stat.Size() {
			return fmt.Errorf("Telegram document size mismatch")
		}
		for _, attribute := range document.Attributes {
			if name, ok := attribute.(*tg.DocumentAttributeFilename); ok && name.FileName == filepath.Base(apkPath) {
				fmt.Printf("Verified Telegram document %s, %d bytes\n", name.FileName, document.Size)
				return nil
			}
		}
		return fmt.Errorf("Telegram document filename mismatch")
	})
}
func main() {
	metadata := os.Getenv("LITLOOP_TELEGRAM_METADATA")
	if metadata == "" {
		if home, err := os.UserHomeDir(); err == nil {
			metadata = filepath.Join(home, "Desktop", "nsfw-dl", ".telegram")
		}
	}
	telegramDir := flag.String("telegram-dir", metadata, "folder containing config.json and gotd.json from an authorized Telegram session")
	flag.Usage = func() {
		fmt.Fprintln(os.Stderr, "Usage: go -C scripts/send-telegram-apk run . [--telegram-dir DIR] /path/to/LitLoop.apk")
		flag.PrintDefaults()
	}
	flag.Parse()
	if flag.NArg() != 1 || *telegramDir == "" {
		flag.Usage()
		os.Exit(2)
	}
	apk, err := filepath.Abs(flag.Arg(0))
	if err == nil {
		err = send(*telegramDir, apk)
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
