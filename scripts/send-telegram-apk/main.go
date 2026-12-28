package main

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"math/rand/v2"
	"os"
	"os/signal"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"syscall"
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

// transferProgress reports acknowledged bytes rather than scheduled upload chunks.
type transferProgress struct {
	mu                 sync.Mutex
	label              string
	total, done        int64
	started, last      time.Time
	terminal, finished bool
}

func newTransferProgress(label string, total int64) *transferProgress {
	info, _ := os.Stdout.Stat()
	p := &transferProgress{label: label, total: total, started: time.Now(),
		terminal: info != nil && info.Mode()&os.ModeCharDevice != 0 && os.Getenv("TERM") != "dumb"}
	p.report(0, false)
	return p
}

func (p *transferProgress) report(done int64, final bool) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.finished {
		return
	}
	p.done = min(p.total, max(p.done, done))
	now := time.Now()
	interval := 200 * time.Millisecond
	if !p.terminal {
		interval = 5 * time.Second
	}
	if !final && !p.last.IsZero() && now.Sub(p.last) < interval {
		return
	}
	p.last = now
	seconds := max(now.Sub(p.started).Seconds(), 0.001)
	rate := float64(p.done) / seconds
	ratio := float64(p.done) / float64(max(1, p.total))
	fill := min(24, int(ratio*24))
	eta := "—"
	if rate > 0 {
		eta = transferTime(time.Duration(float64(p.total-p.done) / rate * float64(time.Second)))
	}
	line := fmt.Sprintf("%s [%s%s] %5.1f%% | %.1f/%.1f MiB | %.1f MiB/s | %s | ETA %s",
		p.label, strings.Repeat("#", fill), strings.Repeat("-", 24-fill), ratio*100,
		float64(p.done)/(1<<20), float64(p.total)/(1<<20), rate/(1<<20), transferTime(now.Sub(p.started)), eta)
	if p.terminal {
		fmt.Print("\r\033[K" + line)
	} else {
		fmt.Println(line)
	}
	if final {
		p.finished = true
		if p.terminal {
			fmt.Println()
		}
	}
}

func transferTime(duration time.Duration) string {
	seconds := max(0, int(duration/time.Second))
	return fmt.Sprintf("%02d:%02d", seconds/60, seconds%60)
}

func (p *transferProgress) Chunk(ctx context.Context, state uploader.ProgressState) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	p.report(state.Uploaded, false)
	return nil
}

func send(parent context.Context, metadata, apkPath string, verifyOnly bool) error {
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
	ctx, cancel := context.WithTimeout(parent, 12*time.Minute)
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
	fmt.Println("Connecting to Telegram…")
	return client.Run(ctx, func(ctx context.Context) error {
		status, err := client.Auth().Status(ctx)
		if err != nil {
			return err
		}
		if !status.Authorized {
			return fmt.Errorf("saved Telegram session is unauthorized")
		}
		api := client.API()
		if verifyOnly {
			history, err := api.MessagesGetHistory(ctx, &tg.MessagesGetHistoryRequest{Peer: &tg.InputPeerSelf{}, Limit: 100})
			if err != nil {
				return err
			}
			modified, ok := history.AsModified()
			if !ok {
				return fmt.Errorf("Saved Messages history is unavailable")
			}
			for _, item := range modified.GetMessages() {
				message, ok := item.(*tg.Message)
				if !ok {
					continue
				}
				peer, ok := message.PeerID.(*tg.PeerUser)
				if !ok || peer.UserID != status.User.ID {
					continue
				}
				media, ok := message.Media.(*tg.MessageMediaDocument)
				if !ok {
					continue
				}
				document, ok := media.Document.(*tg.Document)
				if !ok || document.Size != stat.Size() {
					continue
				}
				for _, attribute := range document.Attributes {
					if filename, ok := attribute.(*tg.DocumentAttributeFilename); ok && filename.FileName == filepath.Base(apkPath) {
						fmt.Printf("Verified Saved Messages APK %s, %d bytes, message %d\n", filename.FileName, document.Size, message.ID)
						return nil
					}
				}
			}
			return fmt.Errorf("APK %s was not found in the last 100 Saved Messages", filepath.Base(apkPath))
		}
		randomID := int64(rand.Uint64())
		progress := newTransferProgress("Telegram upload", stat.Size())
		file, err := uploader.NewUploader(api).WithThreads(4).WithProgress(progress).FromPath(ctx, apkPath)
		progress.report(-1, true)
		if err != nil {
			return err
		}
		fmt.Println("Upload complete. Waiting for Telegram message confirmation…")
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
	verifyOnly := flag.Bool("verify", false, "verify an existing APK in Saved Messages without sending it again")
	flag.Parse()
	if flag.NArg() != 1 || *telegramDir == "" {
		flag.Usage()
		os.Exit(2)
	}
	apk, err := filepath.Abs(flag.Arg(0))
	if err == nil {
		ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
		defer stop()
		err = send(ctx, *telegramDir, apk, *verifyOnly)
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
