package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

type signingTransport func(*http.Request) (*http.Response, error)

func (transport signingTransport) RoundTrip(request *http.Request) (*http.Response, error) {
	return transport(request)
}

func signingFixture(t *testing.T, state string) string {
	t.Helper()
	root := t.TempDir()
	signing := filepath.Join(root, "signing")
	tools := filepath.Join(root, "sdk", "build-tools", "37.0.0")
	bin := filepath.Join(root, "bin")
	for _, dir := range []string{signing, tools, bin} {
		if err := os.MkdirAll(dir, 0700); err != nil {
			t.Fatal(err)
		}
	}
	credentials := map[string]any{"android": map[string]any{"keystore": map[string]any{"keystorePath": "original.jks", "keystorePassword": "test-store-password", "keyAlias": "original", "keyPassword": "test-key-password"}}}
	data, _ := json.Marshal(credentials)
	if err := os.WriteFile(filepath.Join(signing, "credentials.json"), data, 0600); err != nil {
		t.Fatal(err)
	}
	t.Setenv("LITLOOP_ANDROID_SIGNING_DIR", signing)
	t.Setenv("ANDROID_HOME", filepath.Join(root, "sdk"))
	t.Setenv("PATH", bin+string(os.PathListSeparator)+os.Getenv("PATH"))
	t.Setenv("LITLOOP_TEST_FIXTURE", root)
	certificate := sha256.Sum256([]byte("original-test-certificate"))
	t.Setenv("LITLOOP_TEST_CERT", hex.EncodeToString(certificate[:]))
	apk := []byte("CI artifact payload")
	sum := sha256.Sum256(apk)
	if err := os.WriteFile(filepath.Join(root, "LitLoop-Android-ci.apk"), apk, 0600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, "LitLoop-Android-ci.apk.sha256"), []byte(hex.EncodeToString(sum[:])+"  LitLoop-Android-ci.apk\n"), 0600); err != nil {
		t.Fatal(err)
	}
	scripts := map[string]string{
		filepath.Join(bin, "keytool"): `#!/bin/sh
[ "$LITLOOP_KS_PASSWORD" = test-store-password ] || exit 1
printf original-test-certificate
`,
		filepath.Join(bin, "gh"): `#!/bin/sh
printf '%s\n' "$*" >> "$LITLOOP_TEST_FIXTURE/commands.log"
if [ "$1 $2" = 'run download' ]; then
 while [ "$#" -gt 0 ]; do
  if [ "$1" = --dir ]; then shift; cp "$LITLOOP_TEST_FIXTURE/LitLoop-Android-ci.apk" "$LITLOOP_TEST_FIXTURE/LitLoop-Android-ci.apk.sha256" "$1/"; break; fi
  shift
 done
fi
`,
		filepath.Join(tools, "apksigner"): `#!/bin/sh
if [ "$1" = sign ]; then
 [ "$LITLOOP_KS_PASSWORD" = test-store-password ] || exit 1
 [ "$LITLOOP_KEY_PASSWORD" = test-key-password ] || exit 1
 while [ "$#" -gt 0 ]; do
  if [ "$1" = --out ]; then shift; destination="$1"; fi
  source="$1"; shift
 done
 cp "$source" "$destination"
else
 printf 'Signer #1 certificate SHA-256 digest: %s\n' "$LITLOOP_TEST_CERT"
fi
`,
		filepath.Join(tools, "aapt"): `#!/bin/sh
printf "package: name='com.fliptaminesteam.litsearchandroid' versionCode='99'\napplication-label:'LitLoop'\n"
`,
	}
	for path, script := range scripts {
		if err := os.WriteFile(path, []byte(script), 0700); err != nil {
			t.Fatal(err)
		}
	}
	previous := github
	t.Cleanup(func() { github = previous })
	github = &http.Client{Transport: signingTransport(func(request *http.Request) (*http.Response, error) {
		code := http.StatusOK
		body := `{"workflow_runs":[{"id":88,"run_number":99,"run_attempt":1,"head_sha":"source-sha","status":"` + state + `","conclusion":"success"}]}`
		if !strings.Contains(request.URL.Path, "/actions/workflows/") {
			code = http.StatusNotFound
			body = `{}`
		}
		return &http.Response{StatusCode: code, Body: io.NopCloser(strings.NewReader(body)), Header: make(http.Header)}, nil
	})}
	return root
}

func TestSignsMissingReleaseUsingOriginalKeystore(t *testing.T) {
	root := signingFixture(t, "completed")
	published, err := signMissingRelease(context.Background(), "android-99-1")
	if err != nil || !published {
		t.Fatalf("published=%v error=%v", published, err)
	}
	commands, err := os.ReadFile(filepath.Join(root, "commands.log"))
	if err != nil {
		t.Fatal(err)
	}
	log := string(commands)
	if !strings.Contains(log, "release create android-99-1") || !strings.Contains(log, "--target source-sha") {
		t.Fatal(log)
	}
	if strings.Contains(log, "test-store-password") || strings.Contains(log, "test-key-password") {
		t.Fatal("password exposed in command arguments")
	}
}
func TestSigningRejectsCorruptArtifact(t *testing.T) {
	root := signingFixture(t, "completed")
	os.WriteFile(filepath.Join(root, "LitLoop-Android-ci.apk"), []byte("changed"), 0600)
	_, err := signMissingRelease(context.Background(), "android-99-1")
	if err == nil || !strings.Contains(err.Error(), "checksum mismatch") {
		t.Fatal(err)
	}
	log, _ := os.ReadFile(filepath.Join(root, "commands.log"))
	if strings.Contains(string(log), "release create") {
		t.Fatal("corrupt artifact published")
	}
}
func TestSigningRejectsDifferentCertificate(t *testing.T) {
	root := signingFixture(t, "completed")
	t.Setenv("LITLOOP_TEST_CERT", strings.Repeat("0", 64))
	_, err := signMissingRelease(context.Background(), "android-99-1")
	if err == nil || !strings.Contains(err.Error(), "certificate does not match") {
		t.Fatal(err)
	}
	log, _ := os.ReadFile(filepath.Join(root, "commands.log"))
	if strings.Contains(string(log), "release create") {
		t.Fatal("wrong certificate published")
	}
}
func TestSigningWaitsForRunningBuild(t *testing.T) {
	root := signingFixture(t, "in_progress")
	published, err := signMissingRelease(context.Background(), "android-99-1")
	if err != nil || published {
		t.Fatalf("published=%v error=%v", published, err)
	}
	if _, err := os.Stat(filepath.Join(root, "commands.log")); !os.IsNotExist(err) {
		t.Fatal("downloaded unfinished build")
	}
}
func TestSigningExplainsMissingCredentials(t *testing.T) {
	root := signingFixture(t, "completed")
	t.Setenv("LITLOOP_ANDROID_SIGNING_DIR", filepath.Join(root, "missing"))
	_, err := signMissingRelease(context.Background(), "android-99-1")
	if err == nil || !strings.Contains(err.Error(), "credentials are unavailable") {
		t.Fatal(err)
	}
}
