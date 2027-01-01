"""이 컴퓨터에 설치된 Claude 스킬을 찾아 읽는다.

찾는 곳
- 직접 설치   ~/.claude/skills/<스킬>/SKILL.md
- 플러그인    ~/.claude/plugins/cache/**, 데스크톱 앱의 rpm/plugin_*/skills
- 앱 기본     데스크톱 앱의 skills-plugin/*/*/skills
- 프로젝트    <프로젝트 폴더>/*/.claude/skills
- 내장        파일로 저장되지 않아 찾을 수 없으므로 data/catalog.json 의 목록을 쓴다

같은 저장소(GitHub)에서 온 스킬은 한 모음집으로 묶는다. 저장소 주소는 짐작하지 않고 설치 기록에서만 읽는다.
- 직접 설치   ~/.agents/.skill-lock.json
- 플러그인    데스크톱 앱의 rpm/manifest.json, 없으면 plugin.json 의 repository
- 프로젝트    <프로젝트 폴더>/skills-lock.json

저장소에는 있지만 이 컴퓨터에는 없는 스킬도 installed=False 로 함께 낸다. 목록은 data/repos.json 에 적어 둔 것을 쓴다(server/repos.py).
하나도 설치하지 않은 저장소는 설명집(data/catalog.json)의 collections 에 적어 둔 것만 낸다.

한국어 설명은 data/catalog.json 에서 온다. 거기에 없는 스킬은 SKILL.md 의 설명과 제목으로 채운다.
"""

from __future__ import annotations

import json
import os
import re
from pathlib import Path
from typing import Any, Dict, Iterator, List, Optional, Tuple

SCRIPT_TYPES = {".py", ".js", ".mjs", ".cjs", ".ts", ".sh", ".ps1", ".rb"}
SKIP_DIRS = {"node_modules", "__pycache__", ".git", ".venv"}
DESKTOP = "Library/Application Support/Claude/local-agent-mode-sessions"

# 저장소 기록이 없는 스킬의 모음집
APP, BUILTIN, LOCAL = "claude-app", "claude-code", "local"
COLORS = ("#8FB4FF", "#FFB385", "#7FE0C2", "#E3A6F2", "#F2D680", "#FF9DB0")

# 설명집에 없는 스킬을 어느 쓰임새에 둘지. 두 낱말 이상 맞을 때만 정하고, 아니면 '새로 발견' 으로 둔다.
GUESS = {
    "design": ("design", "ui", "ux", "css", "animation", "layout", "typography", "color", "interface"),
    "build": ("implement", "feature", "debug", "test", "develop", "framework", "code", "refactor"),
    "review": ("review", "audit", "verify", "merge", "pull request", "lint", "quality"),
    "docs": ("document", "pdf", "word", "excel", "spreadsheet", "slide", "presentation", "report"),
    "research": ("research", "scrape", "browser", "crawl", "search the web", "collect"),
    "auto": ("schedule", "recurring", "automate", "cron", "workflow", "interval"),
    "manage": ("claude code", "settings", "plugin", "memory", "configure", "skill"),
}


def parse_frontmatter(text: str) -> Tuple[Dict[str, str], str]:
    """SKILL.md 앞부분의 설정(YAML)에서 맨 바깥 항목만 읽는다."""
    m = re.match(r"\ufeff?---[ \t]*\r?\n(.*?)\r?\n---[ \t]*(?:\r?\n|$)", text, re.S)
    if not m:
        return {}, text
    meta: Dict[str, str] = {}
    lines = m.group(1).splitlines()
    i = 0
    while i < len(lines):
        kv = re.match(r"([A-Za-z_][\w-]*):[ \t]*(.*)$", lines[i])
        i += 1
        if not kv:
            continue
        key, val = kv.group(1), kv.group(2).strip()
        block: List[str] = []
        while i < len(lines) and (not lines[i].strip() or lines[i][0] in " \t"):
            block.append(lines[i].strip())
            i += 1
        if re.fullmatch(r"[|>][+-]?", val):
            val = ("\n" if val[0] == "|" else " ").join(block).strip()
        elif len(val) >= 2 and val[0] == val[-1] and val[0] in "\"'":
            val = val[1:-1].replace('\\"', '"')
        elif val and block:  # 여러 줄에 걸친 일반 값
            val = " ".join([val, *block]).strip()
        meta[key] = val
    return meta, text[m.end():]


def load_json(path: Path) -> Dict[str, Any]:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def _repo(value: Any) -> Optional[str]:
    """GitHub 주소에서 '주인/저장소' 를 꺼낸다."""
    if isinstance(value, dict):
        value = value.get("url")
    m = re.search(r"github\.com[/:]([\w.-]+)/([\w.-]+)", value) if isinstance(value, str) else None
    return f"{m.group(1)}/{re.sub(r'[.]git$', '', m.group(2))}" if m else None


def _locked(path: Path) -> Dict[str, str]:
    """skills 설치 도구가 남긴 기록: 스킬 이름 -> 주인/저장소"""
    out: Dict[str, str] = {}
    skills = load_json(path).get("skills")
    for name, rec in (skills.items() if isinstance(skills, dict) else ()):
        if not isinstance(rec, dict):
            continue
        repo = _repo(rec.get("sourceUrl"))
        if not repo and rec.get("sourceType") == "github" and re.fullmatch(r"[\w.-]+/[\w.-]+", str(rec.get("source"))):
            repo = rec["source"]
        if repo:
            out[name] = repo
    return out


def _count_files(folder: Path) -> Tuple[int, int]:
    files = scripts = 0
    for _, dirs, names in os.walk(folder):
        dirs[:] = [d for d in dirs if d not in SKIP_DIRS]
        files += len(names)
        scripts += sum(os.path.splitext(n)[1].lower() in SCRIPT_TYPES for n in names)
    return files, scripts


def _steps_from_headings(body: str) -> List[List[str]]:
    """'Step 1: …' / '1. …' / 'Phase 1 …' 꼴 제목을 작동 순서로 쓴다. 없으면 두 번째 단계 제목을 쓴다."""
    heads, code = [], False
    for line in body.splitlines():
        if line.startswith("```"):
            code = not code
        m = None if code else re.match(r"#{2,3} +(.+?)\s*$", line)
        if m:
            heads.append(re.sub(r"[*`]", "", m.group(1)))
    numbered = [re.sub(r"^(?:(?:step|phase)\s*\d+\w?|\d+)\s*[.:)—–-]*\s*", "", h, flags=re.I)
                for h in heads if re.match(r"(?:step|phase)\s*\d|\d+[.)]", h, re.I)]
    return [[h[:60], ""] for h in (numbered or heads) if h][:5]


def _guess_system(name: str, description: str) -> str:
    text = f"{name} {description}".lower()
    scores = {sid: sum(bool(re.search(rf"\b{re.escape(w)}", text)) for w in words) for sid, words in GUESS.items()}
    best = max(scores, key=scores.get)
    return best if scores[best] >= 2 else "unknown"


def _found(home: Path, projects: Path, desktop: Path) -> Iterator[Dict[str, Any]]:
    """(SKILL.md 경로, 출처) 후보를 모두 낸다. 같은 스킬이 여러 번 나올 수 있다."""
    lock = _locked(home / ".agents/.skill-lock.json")
    for pattern in (".claude/skills/*/SKILL.md", ".claude/skills/synced/*/SKILL.md"):
        for md in home.glob(pattern):
            yield {"md": md, "source": "personal", "repo": lock.get(md.parent.name)}

    plugin_dirs = [m.parent.parent for m in home.glob(".claude/plugins/cache/**/.claude-plugin/plugin.json")]
    plugin_dirs += desktop.glob("*/*/rpm/plugin_*")
    for d in plugin_dirs:
        info = load_json(d / ".claude-plugin/plugin.json")
        plugin = info.get("name") or d.name
        listed = load_json(d.parent / "manifest.json").get("plugins") or []
        record = next((p for p in listed if isinstance(p, dict) and p.get("id") == d.name), {})
        repo = _repo(record.get("upstreamRepoUrl")) or _repo(info.get("repository"))
        for md in d.glob("skills/*/SKILL.md"):
            yield {"md": md, "source": "plugin", "plugin": plugin, "repo": repo}

    for d in desktop.glob("skills-plugin/*/*"):
        plugin = load_json(d / ".claude-plugin/plugin.json").get("name") or "anthropic-skills"
        listed = load_json(d / "manifest.json").get("skills") or []
        off = {s.get("name") for s in listed if isinstance(s, dict) and s.get("enabled") is False}
        for md in d.glob("skills/*/SKILL.md"):
            yield {"md": md, "source": "app", "plugin": plugin, "enabled": md.parent.name not in off}

    for md in projects.glob("*/.claude/skills/*/SKILL.md"):
        root = md.parents[3]
        yield {"md": md, "source": "project", "project": root.name, "repo": _locked(root / "skills-lock.json").get(md.parent.name)}


def _missing(skills: Dict[str, Dict[str, Any]], repos: Dict[str, Any], entries: Dict[str, Any], known: Dict[str, Any]) -> List[Dict[str, Any]]:
    """저장소에는 있지만 설치하지 않은 스킬. 하나라도 설치한 저장소와 설명집에 적어 둔 저장소만 본다."""
    have: Dict[str, Dict[str, str]] = {r: {} for r in known if r in repos}
    for s in skills.values():
        if s["repo"]:
            have.setdefault(s["repo"], {})[s["name"]] = s["source"]
    out = []
    for repo, mine in have.items():
        info = repos.get(repo, {})
        by_plugin = "plugin" in mine.values()                       # 플러그인은 통째로 설치되므로 하나씩 넣는 명령이 없다
        for name, rec in info.get("skills", {}).items():
            if name in mine or not re.fullmatch(r"[\w.-]+", name):
                continue
            out.append({
                "id": f"{repo}/{name}" if name in skills else name, "call": name, "name": name, "source": "repo", "plugin": None, "repo": repo,
                "project": None, "installed": False, "enabled": True, "description": rec["description"], "typed": bool(entries.get(name, {}).get("typed")), "path": None,
                "size": rec["size"], "files": rec["files"], "scripts": rec["scripts"], "updated": 0, "checked": info["checked"],
                "install": None if by_plugin else f"npx skills add {repo} -g -a claude-code -s {name}" + (" --full-depth" if rec.get("deep") else ""),
                "page": f"https://github.com/{repo}/blob/HEAD/{rec['path']}/SKILL.md",
                **_describe(entries.get(name), name, rec["description"], ""),
            })
    return out


def _collection_id(skill: Dict[str, Any]) -> str:
    if skill["repo"]:
        return skill["repo"]
    return {"plugin": f"plugin:{skill['plugin']}", "project": f"project:{skill['project']}", "app": APP, "builtin": BUILTIN}.get(skill["source"], LOCAL)


def _collections(skills: List[Dict[str, Any]], known: Dict[str, Any]) -> List[Dict[str, Any]]:
    """스킬이 하나라도 있는 모음집만, 설명집 순서대로. 설명집에 없는 저장소는 저장소 이름을 그대로 쓴다."""
    seen = dict.fromkeys(s["collection"] for s in skills)
    order = [c for c in known if c in seen] + sorted(c for c in seen if c not in known)
    out = []
    for cid in order:
        repo = next((s["repo"] for s in skills if s["collection"] == cid), None)
        info = known.get(cid, {})
        color = COLORS[sum(map(ord, cid)) % len(COLORS)]
        out.append({"id": cid, "repo": repo, "url": f"https://github.com/{repo}" if repo else None,
                    "name": info.get("name") or cid.split("/")[-1].split(":")[-1], "desc": info.get("desc", ""), "color": info.get("color", color)})
    return out


def _describe(entry: Optional[Dict[str, Any]], name: str, description: str, body: str) -> Dict[str, Any]:
    if entry:
        return {"curated": True, "system": entry["system"], "ko": entry["ko"], "one": entry["one"], "say": entry["say"],
                "steps": entry["steps"], "keys": entry["keys"], "next": entry["next"]}
    return {"curated": False, "system": _guess_system(name, description), "ko": name, "one": description, "say": [],
            "steps": _steps_from_headings(body), "keys": [], "next": []}


def scan(catalog: Dict[str, Any], home: Optional[Path] = None, projects: Optional[Path] = None,
         desktop: Optional[Path] = None, repos: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    home = home or Path.home()
    desktop = desktop or home / DESKTOP
    projects = projects or Path(__file__).resolve().parents[2]
    entries = catalog["skills"]
    skills: Dict[str, Dict[str, Any]] = {}
    problems: List[str] = []

    for f in _found(home, projects, desktop):
        md: Path = f["md"]
        try:
            stat = md.stat()
            text = md.read_text(encoding="utf-8")
        except (OSError, UnicodeDecodeError):
            problems.append(str(md))
            continue
        meta, body = parse_frontmatter(text)
        name = md.parent.name
        call = f"{f['plugin']}:{name}" if f.get("plugin") else name
        sid = f"{f['project']}/{name}" if f["source"] == "project" else call
        if sid in skills and skills[sid]["updated"] >= stat.st_mtime:
            continue
        files, scripts = _count_files(md.parent)
        description = meta.get("description", "")
        entry = entries.get(call) if f["source"] != "project" else None
        skills[sid] = {
            "id": sid, "call": call, "name": name, "source": f["source"], "plugin": f.get("plugin"), "repo": f.get("repo"),
            "project": f.get("project"), "installed": True, "enabled": f.get("enabled", True), "description": description,
            "typed": meta.get("disable-model-invocation", "").lower() == "true" or bool((entry or {}).get("typed")),
            "path": str(md), "size": len(text), "files": files, "scripts": scripts, "updated": stat.st_mtime,
            **_describe(entry, name, description, body),
        }

    for call in catalog.get("builtin", []):
        if call in skills or call not in entries:
            continue
        skills[call] = {
            "id": call, "call": call, "name": call, "source": "builtin", "plugin": None, "repo": None, "project": None, "installed": True, "enabled": True,
            "description": "", "typed": bool(entries[call].get("typed")), "path": None, "size": None, "files": None,
            "scripts": None, "updated": 0, **_describe(entries[call], call, "", ""),
        }

    skills.update((s["id"], s) for s in _missing(skills, repos or {}, entries, catalog.get("collections", {})))
    order = {s["id"]: i for i, s in enumerate(catalog["systems"])}
    rank = {k: i for i, k in enumerate(entries)}
    out = sorted(skills.values(), key=lambda s: (not s["installed"], order.get(s["system"], 99), rank.get(s["call"], 999), s["id"]))
    for s in out:
        s["next"] = [n for n in s["next"] if n in skills]
        s["collection"] = _collection_id(s)
    used = {s["system"] for s in out}
    return {"systems": [s for s in catalog["systems"] if s["id"] in used], "collections": _collections(out, catalog.get("collections", {})),
            "skills": out, "problems": problems}
