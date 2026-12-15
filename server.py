#!/usr/bin/env python3
"""Duino-Coin Web Miner local server with WebSocket proxy to the DUCO pool."""

import os
import sys
import socket
import ssl
import select
from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"
PORT = 8095
HOST = "0.0.0.0"
UPSTREAM_HOST = "server.duinocoin.com"
UPSTREAM_PORT = 443


class MinerRequestHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(STATIC_DIR), **kwargs)

    def end_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, format, *args):
        pass

    def do_GET(self):
        # Proxy WebSocket connections under /ws to upstream Duino-Coin pool
        if self.path.startswith("/ws") and self.headers.get("Upgrade", "").lower() == "websocket":
            self.proxy_websocket()
            return

        super().do_GET()

    def proxy_websocket(self):
        """Bridges the local client WebSocket to upstream wss://server.duinocoin.com/ws."""
        upstream = None
        try:
            ctx = ssl.create_default_context()
            raw_s = socket.create_connection((UPSTREAM_HOST, UPSTREAM_PORT), timeout=10)
            upstream = ctx.wrap_socket(raw_s, server_hostname=UPSTREAM_HOST)

            key = self.headers.get("Sec-WebSocket-Key", "")
            req = (
                f"GET /ws HTTP/1.1\r\n"
                f"Host: {UPSTREAM_HOST}\r\n"
                f"Upgrade: websocket\r\n"
                f"Connection: Upgrade\r\n"
                f"Sec-WebSocket-Key: {key}\r\n"
                f"Sec-WebSocket-Version: 13\r\n"
                f"Origin: https://server.duinocoin.com\r\n\r\n"
            )
            upstream.sendall(req.encode("utf-8"))

            resp = b""
            while b"\r\n\r\n" not in resp:
                chunk = upstream.recv(4096)
                if not chunk:
                    break
                resp += chunk

            if b"101 Switching Protocols" not in resp:
                self.send_error(502, "Upstream WebSocket connection failed")
                return

            client_sock = self.connection
            client_sock.sendall(resp)

            sockets = [client_sock, upstream]
            while True:
                r, _, x = select.select(sockets, [], sockets, 60.0)
                if x or not r:
                    break
                for s in r:
                    data = s.recv(16384)
                    if not data:
                        return
                    if s is client_sock:
                        upstream.sendall(data)
                    else:
                        client_sock.sendall(data)
        except Exception:
            pass
        finally:
            if upstream:
                try:
                    upstream.close()
                except Exception:
                    pass


def main():
    server = ThreadingHTTPServer((HOST, PORT), MinerRequestHandler)
    print(f"[*] Duino-Coin Web Miner running on http://{HOST}:{PORT}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n[*] Server stopping...")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
