import json
import tempfile
import unittest
from pathlib import Path

from server import scan


def write_skill(folder: Path, name: str, front: str, body: str = "# Title\n\n## Step 1: Look\n\n## Step 2: Do\n") -> Path:
    d = folder / name
    d.mkdir(parents=True)
    (d / "SKILL.md").write_text(f"---\n{front}\n---\n{body}", encoding="utf-8")
    return d


class FrontmatterTest(unittest.TestCase):
    def test_plain_and_quoted_values(self):
        meta, body = scan.parse_frontmatter('---\nname: "a-b"\ndescription: Say: hello\n---\nBody')
        self.assertEqual(meta["name"], "a-b")
        self.assertEqual(meta["description"], "Say: hello")
        self.assertEqual(body, "Body")

    def test_folded_and_literal_blocks(self):
        meta, _ = scan.parse_frontmatter("---\ndescription: >\n  one\n  two\nnote: |\n  a\n  b\n---\n")
        self.assertEqual(meta["description"], "one two")
        self.assertEqual(meta["note"], "a\nb")

    def test_nested_keys_do_not_leak(self):
        meta, _ = scan.parse_frontmatter("---\nname: x\nmetadata:\n  name: other\n---\n")
        self.assertEqual(meta["name"], "x")

    def test_no_frontmatter(self):
        self.assertEqual(scan.parse_frontmatter("# Hi"), ({}, "# Hi"))


class ScanTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name)
        self.home, self.projects, self.desktop = root / "home", root / "projects", root / "desktop"
        for p in (self.home, self.projects, self.desktop):
            p.mkdir()
        self.catalog = {
            "systems": [{"id": "docs", "name": "문서", "desc": "", "color": "#fff"},
                        {"id": "unknown", "name": "새로 발견", "desc": "", "color": "#aaa"}],
            "skills": {"loop": {"system": "docs", "ko": "반복", "one": "한 줄", "say": ["해 줘"], "steps": [["a", "b"]], "keys": ["반복"], "next": ["gone"]}},
            "builtin": ["loop"],
        }

    def scan(self, repos=None):
        return scan.scan(self.catalog, home=self.home, projects=self.projects, desktop=self.desktop, repos=repos)

    def by_call(self):
        return {s["call"]: s for s in self.scan()["skills"]}

    def test_personal_skill_counts_files_and_scripts(self):
        d = write_skill(self.home / ".claude/skills", "mine", "name: mine\ndescription: Edit PDF documents")
        (d / "tool.py").write_text("x")
        (d / "ref.md").write_text("x")
        for skipped in ("node_modules/lib", "assets/__pycache__"):                    # 받아 온 꾸러미와 임시 파일은 세지 않는다
            (d / skipped).mkdir(parents=True)
            (d / skipped / "x.js").write_text("x")
        s = self.by_call()["mine"]
        self.assertEqual((s["source"], s["files"], s["scripts"]), ("personal", 3, 1))
        self.assertGreater(s["size"], 0)

    def test_unknown_skill_gets_steps_from_headings(self):
        write_skill(self.home / ".claude/skills", "mine", "name: mine\ndescription: Something odd")
        s = self.by_call()["mine"]
        self.assertFalse(s["curated"])
        self.assertEqual([t for t, _ in s["steps"]], ["Look", "Do"])
        self.assertEqual(s["system"], "unknown")

    def test_plugin_skill_uses_plugin_prefix_and_newest_copy(self):
        for account, text in (("a", "old"), ("b", "new")):
            plug = self.desktop / account / "org" / "rpm" / "plugin_1"
            (plug / ".claude-plugin").mkdir(parents=True)
            (plug / ".claude-plugin/plugin.json").write_text(json.dumps({"name": "super"}))
            d = write_skill(plug / "skills", "plan", f"name: plan\ndescription: {text}")
            import os
            os.utime(d / "SKILL.md", (1, 1) if text == "old" else (9, 9))
        got = self.by_call()
        self.assertEqual([c for c in got if c.startswith("super")], ["super:plan"])
        self.assertEqual(got["super:plan"]["description"], "new")

    def test_disabled_app_skill_is_marked(self):
        base = self.desktop / "skills-plugin/x/y"
        (base / ".claude-plugin").mkdir(parents=True)
        (base / ".claude-plugin/plugin.json").write_text(json.dumps({"name": "anthropic-skills"}))
        (base / "manifest.json").write_text(json.dumps({"skills": [{"name": "pdf", "enabled": False}]}))
        write_skill(base / "skills", "pdf", "name: pdf\ndescription: d")
        s = self.by_call()["anthropic-skills:pdf"]
        self.assertEqual(s["source"], "app")
        self.assertFalse(s["enabled"])

    def test_disable_model_invocation_means_typed(self):
        write_skill(self.home / ".claude/skills", "quiet", "name: quiet\ndescription: d\ndisable-model-invocation: true")
        self.assertTrue(self.by_call()["quiet"]["typed"])

    def test_project_skill_names_its_project(self):
        write_skill(self.projects / "OurStory/.claude/skills", "deploy", "name: deploy\ndescription: d")
        s = self.by_call()["deploy"]
        self.assertEqual((s["source"], s["project"]), ("project", "OurStory"))

    def test_builtin_from_catalog_and_missing_links_removed(self):
        s = self.by_call()["loop"]
        self.assertEqual(s["source"], "builtin")
        self.assertIsNone(s["path"])
        self.assertEqual(s["next"], [])

    def test_personal_skills_from_one_repo_share_a_collection(self):
        for name in ("a", "b", "c"):
            write_skill(self.home / ".claude/skills", name, f"name: {name}\ndescription: d")
        lock = self.home / ".agents/.skill-lock.json"
        lock.parent.mkdir()
        lock.write_text(json.dumps({"skills": {
            "a": {"sourceType": "github", "source": "me/kit", "sourceUrl": "https://github.com/me/kit.git"},
            "b": {"sourceType": "github", "source": "me/kit"},
        }}))
        out = self.scan()
        got = {s["name"]: s["collection"] for s in out["skills"]}
        self.assertEqual((got["a"], got["b"], got["c"]), ("me/kit", "me/kit", "local"))
        kit = next(c for c in out["collections"] if c["id"] == "me/kit")
        self.assertEqual((kit["name"], kit["url"]), ("kit", "https://github.com/me/kit"))

    def install(self, name, repo):
        write_skill(self.home / ".claude/skills", name, f"name: {name}\ndescription: d")
        lock = self.home / ".agents/.skill-lock.json"
        lock.parent.mkdir(exist_ok=True)
        old = json.loads(lock.read_text())["skills"] if lock.exists() else {}
        lock.write_text(json.dumps({"skills": {**old, name: {"sourceType": "github", "source": repo}}}))

    @staticmethod
    def record(*names):
        return {"checked": "2026-01-02", "skills": {n: {"path": f"skills/{n}", "description": "Edit things", "size": 900, "files": 3, "scripts": 1} for n in names}}

    def test_skills_left_in_the_repo_are_listed_as_not_installed(self):
        self.install("a", "me/kit")
        got = {s["name"]: s for s in self.scan({"me/kit": self.record("a", "b"), "no/one": self.record("z")})["skills"]}
        self.assertTrue(got["a"]["installed"])
        self.assertFalse(got["b"]["installed"])
        self.assertNotIn("z", got)                       # 하나도 설치하지 않은 저장소는 보여 주지 않는다
        self.assertEqual((got["b"]["collection"], got["b"]["size"], got["b"]["path"]), ("me/kit", 900, None))
        self.assertIn("me/kit", got["b"]["install"])
        self.assertTrue(got["b"]["install"].endswith("-s b"))

    def test_a_repo_written_in_the_catalog_is_listed_before_anything_is_installed(self):
        self.catalog["collections"] = {"you/kit": {"name": "You", "desc": "d", "color": "#123456"}, "not/checked": {"name": "N", "desc": "", "color": "#000000"}}
        self.catalog["skills"]["y"] = {**self.catalog["skills"]["loop"], "typed": True}
        out = self.scan({"you/kit": self.record("y", "z"), "no/one": self.record("w")})
        got = {s["name"]: s for s in out["skills"] if s["repo"]}
        self.assertEqual({n: (s["installed"], s["typed"], s["curated"]) for n, s in got.items()}, {"y": (False, True, True), "z": (False, False, False)})
        self.assertTrue(got["y"]["install"].endswith("you/kit -g -a claude-code -s y"))
        self.assertEqual([c["name"] for c in out["collections"] if c["repo"]], ["You"])

    def test_installing_a_listed_skill_flips_its_state(self):
        self.install("a", "me/kit")
        self.install("b", "me/kit")
        both = [s for s in self.scan({"me/kit": self.record("a", "b")})["skills"] if s["repo"]]
        self.assertEqual([(s["name"], s["installed"]) for s in both], [("a", True), ("b", True)])

    def test_same_name_from_elsewhere_keeps_both(self):
        self.install("a", "me/kit")
        write_skill(self.home / ".claude/skills", "b", "name: b\ndescription: mine")
        got = {s["id"]: s["installed"] for s in self.scan({"me/kit": self.record("a", "b")})["skills"]}
        self.assertEqual((got["b"], got["me/kit/b"]), (True, False))

    def test_odd_names_never_reach_the_install_command(self):
        self.install("a", "me/kit")
        names = [s["name"] for s in self.scan({"me/kit": self.record("a", "x; rm -rf ~")})["skills"]]
        self.assertNotIn("x; rm -rf ~", names)

    def test_plugin_repo_comes_from_the_install_record(self):
        rpm = self.desktop / "a/org/rpm"
        for pid, name, repo in (("plugin_1", "one", None), ("plugin_2", "two", "https://github.com/own/two"), ("plugin_3", "three", None)):
            (rpm / pid / ".claude-plugin").mkdir(parents=True)
            (rpm / pid / ".claude-plugin/plugin.json").write_text(json.dumps({"name": name, "repository": repo}))
            write_skill(rpm / pid / "skills", "s", "name: s\ndescription: d")
        (rpm / "manifest.json").write_text(json.dumps({"plugins": [{"id": "plugin_1", "upstreamRepoUrl": "https://github.com/big/market"}]}))
        got = {c: s["collection"] for c, s in self.by_call().items()}
        self.assertEqual((got["one:s"], got["two:s"], got["three:s"]), ("big/market", "own/two", "plugin:three"))

    def test_every_skill_belongs_to_a_listed_collection(self):
        write_skill(self.projects / "Shop/.claude/skills", "deploy", "name: deploy\ndescription: d")
        out = self.scan()
        self.assertEqual({s["collection"] for s in out["skills"]}, {c["id"] for c in out["collections"]})
        self.assertIn("project:Shop", {c["id"] for c in out["collections"]})

    def test_only_github_addresses_count_as_a_repo(self):
        self.assertEqual(scan._repo("git@github.com:a/b.git"), "a/b")
        self.assertIsNone(scan._repo("https://example.com/a/b"))
        self.assertIsNone(scan._repo(None))

    def test_broken_skill_is_reported_not_fatal(self):
        d = self.home / ".claude/skills/bad"
        d.mkdir(parents=True)
        (d / "SKILL.md").write_bytes(b"\xff\xfe\x00bad")
        write_skill(self.home / ".claude/skills", "good", "name: good\ndescription: d")
        self.assertIn("good", self.by_call())

    def test_ids_are_unique_when_two_projects_share_a_name(self):
        for p in ("A", "B"):
            write_skill(self.projects / p / ".claude/skills", "deploy", "name: deploy\ndescription: d")
        ids = [s["id"] for s in self.scan()["skills"]]
        self.assertEqual(len(ids), len(set(ids)))
        self.assertEqual(sum(i.endswith("deploy") for i in ids), 2)


if __name__ == "__main__":
    unittest.main()
