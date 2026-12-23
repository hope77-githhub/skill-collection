"""127.0.0.1 에서만 열리는 작은 웹 서버. 표준 라이브러리만 쓴다.

GET /api/skills            스킬 전체 (부를 때마다 디스크를 다시 읽는다)
GET /api/match?q=…         하고 싶은 일에 맞는 스킬
GET /api/source?id=…       SKILL.md 원문
GET /api/health            이 서버가 맞는지 확인용
그 밖                       web/ 폴더의 파일
"""

from __future__ import annotations

import json
import mimetypes
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Dict
from urllib.parse import parse_qs, unquote, urlsplit

from . import scan
from .match import Matcher

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
CATALOG = ROOT / "data" / "catalog.json"
REPOS = ROOT / "data" / "repos.json"
APP_NAME = "ai_skill"
TYPES = {".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".json": "application/json",
         ".woff2": "font/woff2", ".svg": "image/svg+xml"}
CSP = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'"


def load() -> Dict[str, Any]:
    return scan.scan(json.loads(CATALOG.read_text(encoding="utf-8")), repos=scan.load_json(REPOS))


class Handler(BaseHTTPRequestHandler):
    server_version = APP_NAME
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt: str, *args: Any) -> None:
        if args and str(args[1] if len(args) > 1 else "").startswith(("4", "5")):
            super().log_message(fmt, *args)

    def _send(self, body: bytes, ctype: str, status: int = 200, cache: str = "no-store") -> None:
        self.send_response(status)
        self.send_header("Content-Type", ctype if ctype.startswith("font/") else f"{ctype}; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", cache)
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy", CSP)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def _json(self, data: Any, status: int = 200) -> None:
        self._send(json.dumps(data, ensure_ascii=False).encode("utf-8"), "application/json", status)

    def _local(self) -> bool:
        """다른 웹사이트가 이 서버를 몰래 읽지 못하게, 주소창이 이 컴퓨터일 때만 답한다."""
        host = (self.headers.get("Host") or "").rsplit(":", 1)[0].lower()
        return host in {"127.0.0.1", "localhost"}

    def do_HEAD(self) -> None:
        self.do_GET()

    def do_GET(self) -> None:
        if not self._local():
            return self._json({"error": "이 컴퓨터에서만 열 수 있어요."}, HTTPStatus.FORBIDDEN)
        url = urlsplit(self.path)
        query = {k: v[0] for k, v in parse_qs(url.query).items()}
        try:
            if url.path == "/api/health":
                return self._json({"app": APP_NAME})
            if url.path == "/api/skills":
                return self._json(load())
            if url.path == "/api/match":
                return self._json({"results": Matcher(load()["skills"]).find(query.get("q", ""), weak=True)})
            if url.path == "/api/source":
                return self._source(query.get("id", ""))
            if url.path.startswith("/api/"):
                return self._json({"error": "없는 주소예요."}, HTTPStatus.NOT_FOUND)
            return self._static(unquote(url.path))
        except (BrokenPipeError, ConnectionResetError):
            return None
        except (OSError, ValueError, KeyError) as e:
            return self._json({"error": f"스킬 정보를 읽지 못했어요: {e}"}, HTTPStatus.INTERNAL_SERVER_ERROR)

    def _source(self, skill_id: str) -> None:
        # 경로를 받지 않고 스캔 결과에 있는 스킬만 연다
        skill = next((s for s in load()["skills"] if s["id"] == skill_id), None)
        if not skill or not skill["path"]:
            return self._json({"error": "원문 파일이 없는 스킬이에요."}, HTTPStatus.NOT_FOUND)
        return self._json({"path": skill["path"], "text": Path(skill["path"]).read_text(encoding="utf-8")})

    def _static(self, path: str) -> None:
        file = (WEB / (path.lstrip("/") or "index.html")).resolve()
        if not file.is_relative_to(WEB) or not file.is_file():
            return self._json({"error": "없는 파일이에요."}, HTTPStatus.NOT_FOUND)
        ctype = TYPES.get(file.suffix) or mimetypes.guess_type(file.name)[0] or "application/octet-stream"
        cache = "max-age=86400" if "vendor" in file.relative_to(WEB).parts else "no-cache"
        return self._send(file.read_bytes(), ctype, cache=cache)


class Server(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def make_server(port: int) -> Server:
    return Server(("127.0.0.1", port), Handler)
