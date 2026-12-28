package main

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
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
	"os/signal"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"
)

const (
	repoAPI = "https://api.github.com/repos/driptamine/litloop-android"
	apkName = "LitLoop-Android.apk"
)

var github = &http.Client{Timeout: 7 * time.Minute}
var githubToken string

type workflowRun struct {
	Name       string    `json:"name"`
	Title      string    `json:"display_title"`
	URL        string    `json:"html_url"`
	ID         int64     `json:"id"`
	Attempt    int       `json:"run_attempt"`
	SHA        string    `json:"head_sha"`
	Created    time.Time `json:"created_at"`
	Started    time.Time `json:"run_started_at"`
	Updated    time.Time `json:"updated_at"`
	Number     int       `json:"run_number"`
	Status     string    `json:"status"`
	Conclusion string    `json:"conclusion"`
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
	request.Header.Set("Cache-Control", "no-cache")
	if githubToken != "" {
		request.Header.Set("Authorization", "Bearer "+githubToken)
	}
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
	log.Printf("Waiting for signed GitHub release %s", tag)
	started := time.Now()
	for {
		var release struct {
			Draft  bool    `json:"draft"`
			Assets []asset `json:"assets"`
		}
		_, err := githubJSON(ctx, repoAPI+"/releases/tags/"+url.PathEscape(tag)+fmt.Sprintf("?check=%d", time.Now().UnixNano()), &release)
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
		published, err := signMissingRelease(ctx, tag)
		if err != nil {
			return "", asset{}, asset{}, err
		}
		if published {
			continue
		}
		log.Printf("Release %s is not published yet | waited %s | checking again in 30s", tag, elapsed(started, time.Now()))
		timer := time.NewTimer(30 * time.Second)
		select {
		case <-ctx.Done():
			timer.Stop()
			return "", asset{}, asset{}, fmt.Errorf("signed release %s is unavailable: %w", tag, ctx.Err())
		case <-timer.C:
		}
	}
}

// signMissingRelease finishes the CI artifact locally with the existing private key.
// The trust anchor is the original keystore certificate, never a temporary old APK.
func signMissingRelease(ctx context.Context, tag string) (bool, error) {
	parts := strings.Split(tag, "-")
	if len(parts) != 3 || parts[0] != "android" {
		return false, fmt.Errorf("signed release %s is missing", tag)
	}
	number, err := strconv.Atoi(parts[1])
	if err != nil || number < 1 {
		return false, fmt.Errorf("invalid Android release tag")
	}
	attempt, err := strconv.Atoi(parts[2])
	if err != nil || attempt < 1 {
		return false, fmt.Errorf("invalid Android release attempt")
	}
	var builds struct {
		Runs []workflowRun `json:"workflow_runs"`
	}
	if _, err := githubJSON(ctx, repoAPI+"/actions/workflows/android.yml/runs?branch=main&per_page=100", &builds); err != nil {
		return false, err
	}
	var run workflowRun
	for _, candidate := range builds.Runs {
		if candidate.Number == number {
			run = candidate
			break
		}
	}
	if run.ID == 0 {
		return false, fmt.Errorf("release %s is missing and its GitHub build was not found", tag)
	}
	if run.Status != "completed" {
		return false, nil
	}
	if run.Conclusion != "success" {
		return false, fmt.Errorf("GitHub build #%d finished with %s", number, run.Conclusion)
	}
	if run.Attempt != attempt {
		return false, fmt.Errorf("release attempt does not match GitHub build attempt")
	}
	home, err := os.UserHomeDir()
	if err != nil {
		return false, err
	}
	dir := os.Getenv("LITLOOP_ANDROID_SIGNING_DIR")
	if dir == "" {
		dir = filepath.Join(home, ".local", "share", "litloop-android", "original-signing")
	}
	var credentials struct {
		Android struct {
			Keystore struct {
				Path          string `json:"keystorePath"`
				StorePassword string `json:"keystorePassword"`
				Alias         string `json:"keyAlias"`
				KeyPassword   string `json:"keyPassword"`
			} `json:"keystore"`
		} `json:"android"`
	}
	raw, err := os.ReadFile(filepath.Join(dir, "credentials.json"))
	if err != nil {
		return false, fmt.Errorf("CI APK is ready but original signing credentials are unavailable in %s", dir)
	}
	if err := json.Unmarshal(raw, &credentials); err != nil {
		return false, fmt.Errorf("invalid signing credentials file")
	}
	key := credentials.Android.Keystore
	if key.Path == "" || key.Alias == "" || key.StorePassword == "" || key.KeyPassword == "" {
		return false, fmt.Errorf("original signing credentials are incomplete")
	}
	keystore := key.Path
	if !filepath.IsAbs(keystore) {
		keystore = filepath.Join(dir, keystore)
	}
	lock, err := os.OpenFile(filepath.Join(dir, "publication.lock"), os.O_CREATE|os.O_RDWR, 0600)
	if err != nil {
		return false, err
	}
	defer lock.Close()
	if err := syscall.Flock(int(lock.Fd()), syscall.LOCK_EX|syscall.LOCK_NB); err != nil {
		if errors.Is(err, syscall.EWOULDBLOCK) {
			log.Print("Another process is signing this build; waiting for its release")
			return false, nil
		}
		return false, err
	}
	var existing struct {
		Draft  bool    `json:"draft"`
		Assets []asset `json:"assets"`
	}
	code, err := githubJSON(ctx, repoAPI+"/releases/tags/"+url.PathEscape(tag), &existing)
	if err != nil {
		return false, err
	}
	if code == http.StatusOK {
		complete := 0
		for _, file := range existing.Assets {
			if file.Name == apkName || file.Name == apkName+".sha256" {
				complete++
			}
		}
		if complete == 2 && !existing.Draft {
			return true, nil
		}
	}
	sdk := os.Getenv("ANDROID_HOME")
	if sdk == "" {
		sdk = os.Getenv("ANDROID_SDK_ROOT")
	}
	roots := []string{sdk, filepath.Join(home, "Library", "Android", "sdk"), filepath.Join(home, "Android", "Sdk")}
	tools := ""
	for _, root := range roots {
		if root == "" {
			continue
		}
		matches, _ := filepath.Glob(filepath.Join(root, "build-tools", "*", "apksigner"))
		sort.Strings(matches)
		if len(matches) > 0 {
			tools = filepath.Dir(matches[len(matches)-1])
			break
		}
	}
	if tools == "" {
		return false, fmt.Errorf("CI APK needs signing: install Android SDK build-tools or set ANDROID_HOME")
	}
	temporary, err := os.MkdirTemp("", "litloop-sign-*")
	if err != nil {
		return false, err
	}
	defer os.RemoveAll(temporary)
	execute := func(program string, arguments ...string) error {
		command := exec.CommandContext(ctx, program, arguments...)
		command.Stdout, command.Stderr = os.Stdout, os.Stderr
		return command.Run()
	}
	log.Printf("CI APK has no signed release. Downloading and signing build #%d with the original key", number)
	if err := execute("gh", "run", "download", strconv.FormatInt(run.ID, 10), "--repo", "driptamine/litloop-android", "--name", "LitLoop-Android-for-signing", "--dir", temporary); err != nil {
		return false, fmt.Errorf("download signing artifact: %w", err)
	}
	unsigned := filepath.Join(temporary, "LitLoop-Android-ci.apk")
	checksum, err := os.ReadFile(unsigned + ".sha256")
	if err != nil {
		return false, err
	}
	file, err := os.Open(unsigned)
	if err != nil {
		return false, err
	}
	hash := sha256.New()
	_, err = io.Copy(hash, file)
	file.Close()
	if err != nil {
		return false, err
	}
	fields := strings.Fields(string(checksum))
	if len(fields) != 2 || fields[1] != filepath.Base(unsigned) || !strings.EqualFold(fields[0], hex.EncodeToString(hash.Sum(nil))) {
		return false, fmt.Errorf("CI APK checksum mismatch")
	}
	env := append(os.Environ(), "LITLOOP_KS_PASSWORD="+key.StorePassword, "LITLOOP_KEY_PASSWORD="+key.KeyPassword)
	exported := exec.CommandContext(ctx, "keytool", "-exportcert", "-keystore", keystore, "-alias", key.Alias, "-storepass:env", "LITLOOP_KS_PASSWORD")
	exported.Env = env
	certificate, err := exported.Output()
	if err != nil {
		return false, fmt.Errorf("could not read original signing certificate")
	}
	expected := sha256.Sum256(certificate)
	apk := filepath.Join(temporary, apkName)
	sign := exec.CommandContext(ctx, filepath.Join(tools, "apksigner"), "sign", "--ks", keystore, "--ks-key-alias", key.Alias, "--ks-pass", "env:LITLOOP_KS_PASSWORD", "--key-pass", "env:LITLOOP_KEY_PASSWORD", "--out", apk, unsigned)
	sign.Env = env
	sign.Stdout, sign.Stderr = os.Stdout, os.Stderr
	if err := sign.Run(); err != nil {
		return false, fmt.Errorf("APK signing failed: %w", err)
	}
	report, err := exec.CommandContext(ctx, filepath.Join(tools, "apksigner"), "verify", "--print-certs", apk).Output()
	if err != nil {
		return false, fmt.Errorf("signed APK verification failed")
	}
	if !strings.Contains(string(report), "Signer #1 certificate SHA-256 digest: "+hex.EncodeToString(expected[:])) {
		return false, fmt.Errorf("APK certificate does not match the original keystore")
	}
	packageInfo, err := exec.CommandContext(ctx, filepath.Join(tools, "aapt"), "dump", "badging", apk).Output()
	if err != nil || !strings.Contains(string(packageInfo), fmt.Sprintf("name='com.fliptaminesteam.litsearchandroid' versionCode='%d'", number)) || !strings.Contains(string(packageInfo), "application-label:'LitLoop'") {
		return false, fmt.Errorf("APK package, name or build number mismatch")
	}
	signed, err := os.Open(apk)
	if err != nil {
		return false, err
	}
	hash.Reset()
	_, err = io.Copy(hash, signed)
	signed.Close()
	if err != nil {
		return false, err
	}
	checksumPath := apk + ".sha256"
	if err := os.WriteFile(checksumPath, []byte(hex.EncodeToString(hash.Sum(nil))+"  "+apkName+"\n"), 0600); err != nil {
		return false, err
	}
	if code == http.StatusOK {
		err = execute("gh", "release", "upload", tag, apk, checksumPath, "--repo", "driptamine/litloop-android", "--clobber")
		if err == nil {
			err = execute("gh", "release", "edit", tag, "--repo", "driptamine/litloop-android", "--draft=false")
		}
	} else {
		err = execute("gh", "release", "create", tag, apk, checksumPath, "--repo", "driptamine/litloop-android", "--target", run.SHA, "--prerelease", "--title", fmt.Sprintf("LitLoop Android · Build %d", number), "--notes", "Built in GitHub Actions and signed with the original LitLoop certificate.")
	}
	if err != nil {
		return false, fmt.Errorf("publish signed release: %w", err)
	}
	log.Printf("Signed APK verified against the original keystore and published: %s", tag)
	return true, nil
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

type downloadProgressWriter struct {
	destination io.Writer
	progress    *transferProgress
	done        int64
}

func (w *downloadProgressWriter) Write(data []byte) (int, error) {
	n, err := w.destination.Write(data)
	w.done += int64(n)
	w.progress.report(w.done, false)
	return n, err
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
	if strings.HasSuffix(file.Name, ".apk") {
		progress := newTransferProgress("Download", file.Size)
		defer progress.report(-1, true)
		destination = &downloadProgressWriter{destination: destination, progress: progress}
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

func uploadRelease(ctx context.Context, state, tag string, website bool) error {
	lockName := "tg-apk.lock"
	if website {
		lockName = "web-apk.lock"
	}
	lock, err := os.OpenFile(filepath.Join(state, lockName), os.O_CREATE|os.O_RDWR, 0600)
	if err != nil {
		return err
	}
	defer lock.Close()
	if err := syscall.Flock(int(lock.Fd()), syscall.LOCK_EX|syscall.LOCK_NB); err != nil {
		return fmt.Errorf("another APK publication is running: %w", err)
	}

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

	if website {
		return publishWebsite(ctx, tag, apk, fields[0])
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
	sender := filepath.Join(state, "send-telegram-apk")
	log.Printf("Preparing Telegram sender (Go build cache)")
	build := exec.CommandContext(ctx, "go", "-C", "scripts/send-telegram-apk", "build", "-o", sender, ".")
	build.Stdout, build.Stderr = os.Stdout, os.Stderr
	if err := build.Run(); err != nil {
		return fmt.Errorf("building Telegram sender: %w", err)
	}
	command := exec.CommandContext(ctx, sender, filename)
	command.Stdout = os.Stdout
	command.Stderr = os.Stderr
	if err := command.Run(); err != nil {
		return fmt.Errorf("Telegram delivery failed: %w", err)
	}
	log.Printf("APK delivered and verified in Telegram Saved Messages")
	return nil
}

type websiteRelease struct {
	Tag    string `json:"tag"`
	URL    string `json:"url"`
	Size   int64  `json:"size"`
	SHA256 string `json:"sha256"`
}

func releaseNumber(tag string) int {
	parts := strings.Split(tag, "-")
	if len(parts) != 3 || parts[0] != "android" {
		return 0
	}
	n, _ := strconv.Atoi(parts[1])
	return n
}

func publishWebsite(ctx context.Context, tag string, apk asset, checksum string) error {
	const endpoint = "repos/driptamine/litsearch-frontend/contents/public/download/latest.json"
	desired := websiteRelease{Tag: tag, URL: apk.URL, Size: apk.Size, SHA256: strings.ToLower(checksum)}
	log.Print("APK checksum verified. Publishing download information to litloop.org/download")
	body, err := exec.CommandContext(ctx, "gh", "api", endpoint+"?ref=main").Output()
	if err != nil {
		return fmt.Errorf("reading website manifest: %w", err)
	}
	var contents struct {
		SHA     string `json:"sha"`
		Content string `json:"content"`
	}
	if err := json.Unmarshal(body, &contents); err != nil {
		return err
	}
	decoded, err := base64.StdEncoding.DecodeString(contents.Content)
	if err != nil {
		return err
	}
	var current websiteRelease
	if err := json.Unmarshal(decoded, &current); err != nil {
		return err
	}
	if releaseNumber(current.Tag) > releaseNumber(tag) {
		return fmt.Errorf("website already has newer release %s", current.Tag)
	}
	if current != desired {
		manifest, _ := json.MarshalIndent(desired, "", "  ")
		payload, err := json.Marshal(map[string]string{
			"message": "Publish LitLoop Android download " + tag,
			"content": base64.StdEncoding.EncodeToString(append(manifest, '\n')),
			"sha":     contents.SHA, "branch": "main",
		})
		if err != nil {
			return err
		}
		command := exec.CommandContext(ctx, "gh", "api", "--method", "PUT", endpoint, "--input", "-")
		command.Stdin = strings.NewReader(string(payload))
		command.Stderr = os.Stderr
		if _, err := command.Output(); err != nil {
			return fmt.Errorf("updating website manifest: %w", err)
		}
		log.Print("Download manifest updated. GitHub Actions is deploying the website.")
	} else {
		log.Print("Download manifest is current. Checking the public website.")
	}
	started := time.Now()
	for {
		check, cancel := context.WithTimeout(ctx, 12*time.Second)
		request, err := http.NewRequestWithContext(check, http.MethodGet, fmt.Sprintf("https://litloop.org/download/latest.json?check=%d", time.Now().Unix()), nil)
		if err != nil {
			cancel()
			return err
		}
		request.Header.Set("Cache-Control", "no-cache")
		response, requestErr := github.Do(request)
		var live websiteRelease
		if requestErr == nil {
			if response.StatusCode == http.StatusOK {
				_ = json.NewDecoder(io.LimitReader(response.Body, 4096)).Decode(&live)
			}
			response.Body.Close()
		}
		cancel()
		if live == desired {
			fmt.Printf("APK %s published and verified at https://litloop.org/download\n", tag)
			fmt.Printf("Download: %s\n", apk.URL)
			return nil
		}
		log.Printf("Waiting for website deployment | %s | %s", tag, elapsed(started, time.Now()))
		timer := time.NewTimer(15 * time.Second)
		select {
		case <-ctx.Done():
			timer.Stop()
			return fmt.Errorf("waiting for website deployment: %w", ctx.Err())
		case <-timer.C:
		}
	}
}

func latestBuild(ctx context.Context) (workflowRun, error) {
	var result struct {
		Items []workflowRun `json:"workflow_runs"`
	}
	_, err := githubJSON(ctx, repoAPI+"/actions/workflows/android.yml/runs?branch=main&per_page=1", &result)
	if err != nil {
		return workflowRun{}, err
	}
	if len(result.Items) == 0 {
		return workflowRun{}, errors.New("no Android workflow runs found")
	}
	return result.Items[0], nil
}

func buildStep(ctx context.Context, run workflowRun) string {
	var result struct {
		Jobs []struct {
			Steps []struct {
				Name   string `json:"name"`
				Status string `json:"status"`
			} `json:"steps"`
		} `json:"jobs"`
	}
	endpoint := fmt.Sprintf("%s/actions/runs/%d/attempts/%d/jobs", repoAPI, run.ID, run.Attempt)
	if _, err := githubJSON(ctx, endpoint, &result); err != nil {
		return run.Status
	}
	for _, job := range result.Jobs {
		for _, step := range job.Steps {
			if step.Status == "in_progress" {
				return step.Name
			}
		}
	}
	return run.Status
}

func gradleLines(ctx context.Context, run workflowRun) string {
	var result struct {
		Statuses []struct {
			Context string `json:"context"`
			Count   string `json:"description"`
		} `json:"statuses"`
	}
	_, err := githubJSON(ctx, repoAPI+"/commits/"+run.SHA+"/status", &result)
	if err == nil {
		name := fmt.Sprintf("litloop/gradle/%d/%d", run.ID, run.Attempt)
		for _, status := range result.Statuses {
			if status.Context == name && strings.Trim(status.Count, "0123456789") == "" && status.Count != "" {
				return status.Count
			}
		}
	}
	return "—"
}

func elapsed(start, end time.Time) string {
	seconds := max(0, int(end.Sub(start)/time.Second))
	return fmt.Sprintf("%02d:%02d", seconds/60, seconds%60)
}

func watchBuild(ctx context.Context, run workflowRun) error {
	ticker := time.NewTicker(time.Second)
	defer ticker.Stop()
	start := run.Created
	if !run.Started.IsZero() {
		start = run.Started
	}
	info, _ := os.Stdout.Stat()
	terminal := info != nil && info.Mode()&os.ModeCharDevice != 0 && os.Getenv("TERM") != "dumb"
	name := run.Name
	if name == "" {
		name = "Android APK"
	}
	if run.Title != "" && run.Title != name {
		name += " · " + run.Title
	}
	link := run.URL
	if link == "" {
		link = fmt.Sprintf("https://github.com/driptamine/litloop-android/actions/runs/%d", run.ID)
	}
	fmt.Printf("%s #%d\n%s\n", name, run.Number, link)
	step, lines := run.Status, "0"
	nextPoll := time.Time{}
	for {
		if !time.Now().Before(nextPoll) {
			poll, cancel := context.WithTimeout(ctx, 12*time.Second)
			_, err := githubJSON(poll, fmt.Sprintf("%s/actions/runs/%d", repoAPI, run.ID), &run)
			if err != nil {
				cancel()
				return err
			}
			if !run.Started.IsZero() {
				start = run.Started
			}
			step = run.Conclusion
			if run.Status != "completed" {
				step = buildStep(poll, run)
			}
			if count := gradleLines(poll, run); count != "—" {
				lines = count
			} else if step == "Assemble release APK" && lines == "0" {
				lines = "waiting for first update"
			} else if run.Status == "completed" && (lines == "0" || lines == "waiting for first update") {
				lines = "unavailable"
			}
			cancel()
			nextPoll = time.Now().Add(30 * time.Second)
			if !terminal || run.Status == "completed" {
				end := time.Now()
				if run.Status == "completed" && !run.Updated.IsZero() {
					end = run.Updated
				}
				if terminal {
					fmt.Print("\r\033[K")
				}
				fmt.Printf("GitHub #%d | %s | %s | Gradle lines: %s\n", run.Number, elapsed(start, end), step, lines)
			}
		}
		if run.Status == "completed" {
			if run.Conclusion != "success" {
				return fmt.Errorf("Android build %d ended with %s", run.Number, run.Conclusion)
			}
			return nil
		}
		if terminal {
			fmt.Printf("\r\033[K GitHub #%d | %s | %s | Gradle lines: %s", run.Number, elapsed(start, time.Now()), step, lines)
		}
		select {
		case <-ctx.Done():
			if terminal {
				fmt.Println()
			}
			return ctx.Err()
		case <-ticker.C:
		}
	}
}

func main() {
	tag := flag.String("tag", "", "download a specific signed release without monitoring the latest build")
	website := flag.Bool("publish-web", false, "publish the verified APK on litloop.org/download")
	statusOnly := flag.Bool("status", false, "show GitHub build progress without sending an APK")
	flag.Parse()
	app, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	ctx, cancel := context.WithTimeout(app, 65*time.Minute)
	defer cancel()
	if token, err := exec.CommandContext(ctx, "gh", "auth", "token", "--hostname", "github.com").Output(); err == nil {
		githubToken = strings.TrimSpace(string(token))
	}
	if *tag == "" || *statusOnly {
		run, err := latestBuild(ctx)
		if err != nil {
			log.Fatal(err)
		}
		if err := watchBuild(ctx, run); err != nil {
			log.Fatal(err)
		}
		if *statusOnly {
			log.Print("Status-only mode: APK was not sent. Run go run tg-apk.go without --status to send it.")
			return
		}
		*tag = fmt.Sprintf("android-%d-%d", run.Number, max(1, run.Attempt))
	}
	home, err := os.UserHomeDir()
	if err != nil {
		log.Fatal(err)
	}
	state := filepath.Join(home, ".local", "state", "litloop")
	if err := os.MkdirAll(state, 0700); err != nil {
		log.Fatal(err)
	}
	if err := uploadRelease(ctx, state, *tag, *website); err != nil {
		log.Fatal(err)
	}
}
