import json
import unittest

from server import repos


def fake_github(files, truncated=False):
    """인터넷 없이 시험하는 가짜 GitHub. files: 경로 -> 내용"""
    def get(url):
        if url.startswith("https://api.github.com/"):
            return json.dumps({"sha": "abc", "truncated": truncated, "tree": [{"path": p, "type": "blob"} for p in files]}).encode()
        return files[url.split("/abc/", 1)[1]].encode()
    return get


def md(name):
    return f"---\nname: {name}\ndescription: Does things\n---\n# X\n"


class ReposTest(unittest.TestCase):
    def test_counts_every_skill_folder_once(self):
        got = repos.read_repo("me/kit", fake_github({
            "skills/a/SKILL.md": md("a"), "skills/a/run.py": "", "skills/a/node_modules/z.js": "", ".claude/skills/b/SKILL.md": md("b"),
            ".claude/skills/a/SKILL.md": md("a"), "cli/assets/skills/a/SKILL.md": md("a"), "node_modules/z/SKILL.md": md("z"),
        }))
        self.assertEqual(sorted(got["skills"]), ["a", "b"])
        self.assertEqual(got["skills"]["a"], {"path": "skills/a", "description": "Does things", "size": len(md("a")), "files": 2, "scripts": 1})

    def test_skills_in_other_folders_are_found_by_their_own_name(self):
        got = repos.read_repo("me/kit", fake_github({"skills/a/SKILL.md": md("a"), "agent/skill/SKILL.md": md("kit-agent"), "old/copy/skill/SKILL.md": md("kit-agent")}))["skills"]
        self.assertEqual(sorted(got), ["a", "kit-agent"])
        self.assertEqual((got["kit-agent"]["path"], got["kit-agent"]["deep"]), ("agent/skill", True))
        self.assertNotIn("deep", got["a"])

    def test_a_skill_goes_by_the_name_it_is_installed_under(self):
        """폴더 이름이 달라도 설치하면 SKILL.md 의 name 으로 폴더가 생긴다. 이름이 없거나 이상하면 폴더 이름을 쓴다."""
        got = repos.read_repo("me/kit", fake_github({
            "skills/short/SKILL.md": md("me-long-name"), "skills/odd/SKILL.md": md("x; rm -rf ~"), "plugins/p/skills/short/SKILL.md": md("me-long-name"),
        }))["skills"]
        self.assertEqual({n: s["path"] for n, s in got.items()}, {"me-long-name": "skills/short", "odd": "skills/odd"})
        self.assertFalse(any("deep" in s for s in got.values()))

    def test_parts_of_a_skill_and_test_samples_are_not_skills(self):
        got = repos.read_repo("me/kit", fake_github({
            "skills/a/SKILL.md": md("a"), "skills/a/subskills/part/SKILL.md": md("part"), "tests/sample/.claude/skills/fake/SKILL.md": md("fake"),
        }))["skills"]
        self.assertEqual(sorted(got), ["a"])

    def test_repo_without_a_skills_folder_is_left_out(self):
        self.assertIsNone(repos.read_repo("big/market", fake_github({"plugins/p/skills/a/SKILL.md": md("a")})))
        self.assertIsNone(repos.read_repo("me/kit", fake_github({"skills/a/SKILL.md": md("a")}, truncated=True)))

    def test_failed_check_keeps_the_old_record(self):
        def down(url):
            raise OSError("no network")
        old = {"me/kit": {"checked": "2026-01-01", "skills": {}}, "gone/repo": {}}
        self.assertEqual(repos.check(["me/kit", "new/one"], old, say=lambda _: None, get=down), {"me/kit": old["me/kit"]})

    def test_repos_written_in_the_catalog_are_checked_too(self):
        skills = [{"repo": "me/kit", "installed": True}, {"repo": "me/old", "installed": False}, {"repo": None, "installed": True}]
        self.assertEqual(repos.wanted_repos(skills, ["you/kit", "claude-app", "local"]), ["me/kit", "you/kit"])


if __name__ == "__main__":
    unittest.main()
