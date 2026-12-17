"""
Optional Standalone Thai-IP Relay Server for Vercel -> TrueMoney Angpao
Run on any Thai VPS or PC with:
  pip install curl_cffi
  python scripts/thai-relay.py
Then paste http://<YOUR-THAI-IP>:8787/redeem into Settings -> External Angpao Proxy Endpoint.
"""

import json
import os
from http.server import BaseHTTPRequestHandler, HTTPServer
from tmn_redeem import extract_hash, redeem_voucher
import io
import contextlib


class RelayHandler(BaseHTTPRequestHandler):
    def do_POST(self):
        if self.path.rstrip("/") not in ("", "/redeem"):
            self.send_response(404)
            self.end_headers()
            return

        expected_secret = os.environ.get("RELAY_SECRET", "").strip()
        if expected_secret:
            auth = (self.headers.get("X-Relay-Secret") or "").strip()
            if auth != expected_secret:
                self.send_response(401)
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                self.wfile.write(b'{"success":false,"code":"UNAUTHORIZED"}')
                return

        length = int(self.headers.get("Content-Length", "0") or "0")
        raw = self.rfile.read(length).decode("utf-8", errors="ignore")
        try:
            body = json.loads(raw or "{}")
        except Exception:
            body = {}

        voucher = str(body.get("voucher_hash") or body.get("voucher_url") or "").strip()
        phone = str(body.get("phone") or body.get("mobile") or "").strip()

        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            redeem_voucher(extract_hash(voucher), phone)

        out = buf.getvalue().strip() or '{"success":false,"code":"EXECUTION_ERROR"}'
        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.end_headers()
        self.wfile.write(out.encode("utf-8"))

    def log_message(self, format, *args):
        return


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "8787"))
    print(f"TrueMoney Thai Relay listening on 0.0.0.0:{port}/redeem")
    HTTPServer(("0.0.0.0", port), RelayHandler).serve_forever()
