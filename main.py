"""내 스킬 우주: python main.py 로 켜고 Ctrl+C 로 끈다."""

from __future__ import annotations

import argparse
import json
import os
import sys
import threading
import urllib.request
import webbrowser

from server import repos
from server.app import APP_NAME, CATALOG, REPOS, load, make_server
from server.scan import load_json

PORT = 8530


def already_running(port: int) -> bool:
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/api/health", timeout=1) as r:
            return json.load(r).get("app") == APP_NAME
    except (OSError, ValueError, AttributeError):
        return False


def check_repos() -> int:
    print("설치한 스킬이 온 GitHub 저장소를 확인하고 있어요.")
    found = repos.check(repos.wanted_repos(load()["skills"], load_json(CATALOG).get("collections", {})), load_json(REPOS))
    REPOS.write_text(json.dumps(found, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    for s in load()["skills"]:
        if not s["installed"]:
            print(f"  설치 전: {s['name']} ({s['repo']})")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description="설치된 AI 스킬을 3D 우주로 보여 줍니다.")
    ap.add_argument("--port", type=int, default=int(os.environ.get("AI_SKILL_PORT", PORT)))
    ap.add_argument("--no-browser", action="store_true", help="브라우저를 자동으로 열지 않기")
    ap.add_argument("--check-repos", action="store_true", help="설치한 저장소에 스킬이 더 있는지 GitHub에서 확인하고 끝내기")
    args = ap.parse_args()
    if args.check_repos:
        return check_repos()
    url = f"http://127.0.0.1:{args.port}/"
    open_browser = not (args.no_browser or os.environ.get("AI_SKILL_NO_BROWSER"))

    try:
        server = make_server(args.port)
    except OSError:
        if already_running(args.port):
            print(f"이미 켜져 있어요: {url}")
            if open_browser:
                webbrowser.open(url)
            return 0
        print(f"{args.port} 포트를 다른 프로그램이 쓰고 있어요. 다른 번호로 켜 보세요: python main.py --port {args.port + 1}")
        return 1

    print(f"내 스킬 우주: {url}  (끄려면 Ctrl+C)")
    if open_browser:
        threading.Timer(0.4, webbrowser.open, [url]).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n종료했어요.")
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
