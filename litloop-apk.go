// Run with go run litloop-apk.go to publish the latest signed Android build
// on https://litloop.org/download. Downloads are hosted in GitHub Releases.
package main

import (
	"fmt"
	"os"
	"os/exec"
)

func main() {
	args := append([]string{"run", "tg-apk.go", "--publish-web"}, os.Args[1:]...)
	command := exec.Command("go", args...)
	command.Stdin, command.Stdout, command.Stderr = os.Stdin, os.Stdout, os.Stderr
	if err := command.Run(); err != nil {
		if exit, ok := err.(*exec.ExitError); ok {
			os.Exit(exit.ExitCode())
		}
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
