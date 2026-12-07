#!/usr/bin/env python3
"""Cross-platform background local launcher for the OFSC API Workbench."""

import os
import socket
import subprocess
import sys
import time
import webbrowser


def is_port_open(host: str, port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.settimeout(0.3)
        return sock.connect_ex((host, port)) == 0


def main() -> None:
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8080
    host = "127.0.0.1"
    docs_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "docs")

    if not is_port_open(host, port):
        cmd = [sys.executable, "-m", "http.server", str(port), "--bind", host, "-d", docs_dir]
        kwargs = {
            "stdin": subprocess.DEVNULL,
            "stdout": subprocess.DEVNULL,
            "stderr": subprocess.DEVNULL,
        }
        if os.name == "nt":
            kwargs["creationflags"] = subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP
        else:
            kwargs["start_new_session"] = True

        subprocess.Popen(cmd, **kwargs)

        for _ in range(30):
            if is_port_open(host, port):
                break
            time.sleep(0.1)

    webbrowser.open(f"http://localhost:{port}")


if __name__ == "__main__":
    main()
