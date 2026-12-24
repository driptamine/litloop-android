package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"time"
)

const (
	repoAPI = "https://api.github.com/repos/driptamine/litloop-android"
	apkName = "LitLoop-Android.apk"
)

var github = &http.Client{Timeout: 7 * time.Minute}

type workflowRun struct {
	Number     int    `json:"run_number"`
	Status     string `json:"status"`
	Conclusion string `json:"conclusion"`
}

type asset struct {
	Name string `json:"name"`
	URL  string `json:"browser_download_url"`
	Size int64  `json:"size"`
}

func githubJSON(ctx context.Context, endpoint string, output any) (int, error) {
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return 0, err
	}
	request.Header.Set("Accept", "application/vnd.github+json")
	response, err := github.Do(request)
	if err != nil {
		return 0, err
	}
	defer response.Body.Close()
	if response.StatusCode == http.StatusNotFound {
		return response.StatusCode, nil
	}
	if response.StatusCode != http.StatusOK {
		return response.StatusCode, fmt.Errorf("GitHub returned HTTP %d", response.StatusCode)
	}
	return response.StatusCode, json.NewDecoder(io.LimitReader(response.Body, 2<<20)).Decode(output)
}

func awaitRelease(ctx context.Context, tag string) (string, asset, asset, error) {
	if tag == "" {
		var runs struct {
			Items []workflowRun `json:"workflow_runs"`
		}
		_, err := githubJSON(ctx, repoAPI+"/actions/workflows/android.yml/runs?branch=main&per_page=1", &runs)
		if err != nil {
			return "", asset{}, asset{}, err
		}
		if len(runs.Items) == 0 {
			return "", asset{}, asset{}, errors.New("no Android workflow runs found")
		}
		run := runs.Items[0]
		if run.Status == "completed" && run.Conclusion != "success" {
			return "", asset{}, asset{}, fmt.Errorf("Android build %d ended with %s", run.Number, run.Conclusion)
		}
		tag = fmt.Sprintf("android-%d-1", run.Number)
	}
	log.Printf("Waiting for signed GitHub release %s", tag)
	for {
		var release struct {
			Draft  bool    `json:"draft"`
			Assets []asset `json:"assets"`
		}
		_, err := githubJSON(ctx, repoAPI+"/releases/tags/"+url.PathEscape(tag), &release)
		if err != nil {
			return "", asset{}, asset{}, err
		}
		var apk, checksum asset
		if !release.Draft {
			for _, file := range release.Assets {
				switch file.Name {
				case apkName:
					apk = file
				case apkName + ".sha256":
					checksum = file
				}
			}
		}
		if apk.URL != "" && checksum.URL != "" {
			return tag, apk, checksum, nil
		}
		timer := time.NewTimer(30 * time.Second)
		select {
		case <-ctx.Done():
			timer.Stop()
			return "", asset{}, asset{}, fmt.Errorf("signed release %s is unavailable: %w", tag, ctx.Err())
		case <-timer.C:
		}
	}
}

func download(ctx context.Context, file asset, destination io.Writer) error {
	if file.Size <= 0 || !strings.HasPrefix(file.URL, "https://github.com/driptamine/litloop-android/releases/download/") {
		return fmt.Errorf("unexpected GitHub asset %s", file.Name)
	}
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, file.URL, nil)
	if err != nil {
		return err
	}
	response, err := github.Do(request)
	if err != nil {
		return err
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return fmt.Errorf("downloading %s: HTTP %d", file.Name, response.StatusCode)
	}
	size, err := io.Copy(destination, io.LimitReader(response.Body, file.Size+1))
	if err != nil {
		return err
	}
	if size != file.Size {
		return fmt.Errorf("incorrect download size for %s", file.Name)
	}
	return nil
}

func uploadRelease(state, tag string) error {
	lock, err := os.OpenFile(filepath.Join(state, "tg-apk.lock"), os.O_CREATE|os.O_RDWR, 0600)
	if err != nil {
		return err
	}
	defer lock.Close()
	if err := syscall.Flock(int(lock.Fd()), syscall.LOCK_EX|syscall.LOCK_NB); err != nil {
		return fmt.Errorf("another Telegram APK upload is running: %w", err)
	}

	ctx, cancel := context.WithTimeout(context.Background(), 25*time.Minute)
	defer cancel()
	tag, apk, checksum, err := awaitRelease(ctx, tag)
	if err != nil {
		return err
	}
	var digest strings.Builder
	if checksum.Size > 1024 {
		return errors.New("unexpected checksum file size")
	}
	if err := download(ctx, checksum, &digest); err != nil {
		return err
	}
	fields := strings.Fields(digest.String())
	if len(fields) != 2 || fields[1] != apkName {
		return errors.New("unexpected checksum document format")
	}
	expected, err := hex.DecodeString(fields[0])
	if err != nil || len(expected) != sha256.Size {
		return errors.New("invalid APK checksum")
	}

	cached, err := os.CreateTemp(state, "LitLoop-"+tag+"-*.apk")
	if err != nil {
		return err
	}
	defer os.Remove(cached.Name())
	hash := sha256.New()
	log.Printf("Downloading %s (%d bytes)", apk.Name, apk.Size)
	err = download(ctx, apk, io.MultiWriter(cached, hash))
	closeErr := cached.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return closeErr
	}
	if hex.EncodeToString(hash.Sum(nil)) != strings.ToLower(fields[0]) {
		return errors.New("APK checksum mismatch")
	}

	staging, err := os.MkdirTemp(state, "upload-")
	if err != nil {
		return err
	}
	defer os.Remove(staging)
	filename := filepath.Join(staging, "LitLoop-"+tag+".apk")
	if err := os.Rename(cached.Name(), filename); err != nil {
		return err
	}
	defer os.Remove(filename)
	log.Printf("Checksum verified. Sending %s to Telegram Saved Messages", filepath.Base(filename))
	command := exec.CommandContext(ctx, "go", "-C", "scripts/send-telegram-apk", "run", ".", filename)
	command.Stdout = os.Stdout
	command.Stderr = os.Stderr
	return command.Run()
}

func background(state, tag string) error {
	executable, err := os.Executable()
	if err != nil {
		return err
	}
	logPath := filepath.Join(state, "tg-apk.log")
	output, err := os.OpenFile(logPath, os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0600)
	if err != nil {
		return err
	}
	defer output.Close()
	command := exec.Command(executable, "-worker", "-tag", tag)
	command.Stdout = output
	command.Stderr = output
	command.SysProcAttr = &syscall.SysProcAttr{Setsid: true}
	if err := command.Start(); err != nil {
		return err
	}
	fmt.Printf("Telegram APK job started (PID %d). Log: %s\n", command.Process.Pid, logPath)
	return command.Process.Release()
}

func main() {
	worker := flag.Bool("worker", false, "run the upload in the current process")
	tag := flag.String("tag", "", "signed GitHub release tag (defaults to the latest Android build)")
	flag.Parse()
	home, err := os.UserHomeDir()
	if err != nil {
		log.Fatal(err)
	}
	state := filepath.Join(home, ".local", "state", "litloop")
	if err := os.MkdirAll(state, 0700); err != nil {
		log.Fatal(err)
	}
	if *worker {
		err = uploadRelease(state, *tag)
	} else {
		err = background(state, *tag)
	}
	if err != nil {
		log.Fatal(err)
	}
}
