#!/usr/bin/env python3
"""Cross-platform background local launcher for the OFSC API Workbench."""

import importlib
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


def preflight_check(root_dir: str, docs_dir: str, host: str, port: int) -> bool:
    ok = True

    if sys.version_info >= (3, 8):
        print(f"[OK] Python {sys.version.split()[0]} (>= 3.8)")
    else:
        print(f"[MISSING] Python {sys.version.split()[0]} — Python >= 3.8 is required")
        ok = False

    for mod in ("http.server", "socket", "subprocess", "webbrowser", "json"):
        try:
            importlib.import_module(mod)
            print(f"[OK] stdlib module: {mod}")
        except ImportError:
            print(f"[MISSING] stdlib module: {mod}")
            ok = False

    bundle = [
        os.path.join(docs_dir, "index.html"),
        os.path.join(docs_dir, "app.js"),
        os.path.join(docs_dir, "styles.css"),
        os.path.join(root_dir, "ofsc.postman_collection.json"),
    ]
    for path in bundle:
        rel = os.path.relpath(path, root_dir)
        if os.path.isfile(path) and os.path.getsize(path) > 0:
            print(f"[OK] {rel}")
        else:
            print(f"[MISSING] {rel} (missing or empty)")
            ok = False

    if is_port_open(host, port):
        print(f"[OK] {host}:{port} already listening")
    else:
        print(f"[OK] {host}:{port} free to bind")

    return ok


def main() -> None:
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8080
    host = "127.0.0.1"
    root_dir = os.path.dirname(os.path.abspath(__file__))
    docs_dir = os.path.join(root_dir, "docs")

    if not preflight_check(root_dir, docs_dir, host, port):
        print("\nPre-flight check failed. Ensure Python >= 3.8 and run from the repository root.")
        sys.exit(1)

    print(f"[READY] Everything is set — launching http://localhost:{port}")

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
