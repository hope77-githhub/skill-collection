"""설치한 스킬이 온 GitHub 저장소와 설명집에 적어 둔 저장소에 어떤 스킬이 있는지 확인해서 data/repos.json 에 적어 둔다.

python3 main.py --check-repos 로 직접 켰을 때만 인터넷을 쓴다. 사이트는 적어 둔 파일만 읽는다.
저장소 맨 위의 skills/, .claude/skills/, .agents/skills/ 를 먼저 보고, 그 밖의 폴더에 있는 스킬은 deep 으로 표시한다.
스킬 이름은 폴더 이름이 아니라 SKILL.md 의 name 이다. 설치하면 그 이름의 폴더가 생긴다.
이름이 같은 스킬은 복사본이므로 한 번만 센다. 다른 스킬의 폴더 안에 든 것은 그 스킬의 일부이고, 시험용 폴더(tests)의 것은 스킬이 아니므로 세지 않는다.
"""

from __future__ import annotations

import json
import re
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import PurePosixPath
from typing import Any, Callable, Dict, Iterable, List, Optional
from urllib.parse import quote

from .scan import SCRIPT_TYPES, SKIP_DIRS, parse_frontmatter

SHELF = re.compile(r"(?:\.claude/|\.agents/)?skills/([\w.-]+)")
NOT_SKILLS = SKIP_DIRS | {"tests", "test"}


def _get(url: str) -> bytes:
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "skill-list"}), timeout=20) as r:
        return r.read()


def read_repo(repo: str, get: Callable[[str], bytes] = _get) -> Optional[Dict[str, Any]]:
    """저장소 하나의 스킬 목록. 맨 위 스킬 폴더가 없으면 None (여러 플러그인을 모아 둔 저장소 등)."""
    tree = json.loads(get(f"https://api.github.com/repos/{repo}/git/trees/HEAD?recursive=1"))
    if tree.get("truncated"):
        return None
    paths = [t["path"] for t in tree["tree"] if t["type"] == "blob"]
    every = [p[:-len("/SKILL.md")] for p in sorted(paths, key=len) if p.endswith("/SKILL.md") and not NOT_SKILLS.intersection(p.split("/"))]
    folders: Dict[str, str] = {}
    for m in filter(None, map(SHELF.fullmatch, every)):
        folders.setdefault(m.group(1), m.group(0))
    if not folders:
        return None

    def read(folder: str) -> str:
        return get(f"https://raw.githubusercontent.com/{repo}/{tree['sha']}/{quote(folder)}/SKILL.md").decode("utf-8")

    copies, tops = set(folders), tuple(f + "/" for f in folders.values())
    with ThreadPoolExecutor(6) as pool:                                  # 폴더 이름이 스킬 이름과 다를 수 있다
        named = list(pool.map(lambda f: parse_frontmatter(read(f))[0].get("name", ""), folders.values()))
    folders = {own if re.fullmatch(r"[\w.-]+", own) else name: folder for own, (name, folder) in zip(named, folders.items())}
    deep = set()
    for folder in every:
        if SHELF.fullmatch(folder) or PurePosixPath(folder).name in copies or folder.startswith(tops):
            continue
        name = parse_frontmatter(read(folder))[0].get("name", "")
        if re.fullmatch(r"[\w.-]+", name) and name not in folders:
            folders[name] = folder
            deep.add(name)

    def one(name: str) -> Dict[str, Any]:
        folder = folders[name]
        text = read(folder)
        files = [PurePosixPath(p) for p in paths if p.startswith(folder + "/") and not SKIP_DIRS.intersection(p.split("/"))]
        return {"path": folder, "description": parse_frontmatter(text)[0].get("description", ""), "size": len(text),
                "files": len(files), "scripts": sum(p.suffix.lower() in SCRIPT_TYPES for p in files), **({"deep": True} if name in deep else {})}

    with ThreadPoolExecutor(6) as pool:
        return {"checked": date.today().isoformat(), "skills": dict(zip(sorted(folders), pool.map(one, sorted(folders))))}


def check(repos: Iterable[str], old: Dict[str, Any], say: Callable[[str], None] = print, get: Callable[[str], bytes] = _get) -> Dict[str, Any]:
    """확인하지 못한 저장소는 전에 적어 둔 내용을 그대로 둔다."""
    out: Dict[str, Any] = {}
    for repo in sorted(set(repos)):
        try:
            found = read_repo(repo, get)
        except (OSError, ValueError, KeyError, TypeError) as e:
            say(f"{repo}: 확인하지 못했어요 ({e})")
            if repo in old:
                out[repo] = old[repo]
            continue
        if found:
            out[repo] = found
            say(f"{repo}: 스킬 {len(found['skills'])}개")
        else:
            say(f"{repo}: 여러 묶음이 섞인 저장소라 설치한 것만 보여 줘요")
    return out


def wanted_repos(skills: List[Dict[str, Any]], known: Iterable[str]) -> List[str]:
    """확인할 저장소: 하나라도 설치한 저장소와, 설명집의 collections 에 '주인/저장소' 로 적어 둔 저장소"""
    return [s["repo"] for s in skills if s["repo"] and s["installed"]] + [r for r in known if re.fullmatch(r"[\w.-]+/[\w.-]+", r)]
