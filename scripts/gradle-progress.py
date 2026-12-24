import os
import subprocess
import sys
import threading

stop = threading.Event()
lines = 0


def report(state):
    command = [
        "gh", "api", "-X", "POST",
        f"repos/{os.environ['GITHUB_REPOSITORY']}/statuses/{os.environ['GITHUB_SHA']}",
        "-f", f"state={state}",
        "-f", f"context=litloop/gradle/{os.environ['GITHUB_RUN_ID']}/{os.environ['GITHUB_RUN_ATTEMPT']}",
        "-f", f"description={lines}",
    ]
    try:
        subprocess.run(command, stdout=subprocess.DEVNULL, check=True, timeout=8)
    except (OSError, subprocess.SubprocessError):
        print("Could not publish the Gradle line count.", file=sys.stderr, flush=True)


def report_during_build():
    while not stop.is_set():
        report("pending")
        stop.wait(30)


environment = dict(os.environ)
environment.pop("GH_TOKEN", None)
with subprocess.Popen(
    sys.argv[1:], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
    errors="replace", env=environment,
) as gradle:
    monitor = threading.Thread(target=report_during_build)
    monitor.start()
    try:
        for line in gradle.stdout:
            lines += 1
            print(line, end="", flush=True)
    finally:
        stop.set()
        monitor.join()
    exit_code = gradle.wait()
    report("success" if exit_code == 0 else "failure")
    sys.exit(exit_code)
