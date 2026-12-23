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


MD = "---\nname: x\ndescription: Does things\n---\n# X\n"


class ReposTest(unittest.TestCase):
    def test_counts_every_skill_folder_once(self):
        got = repos.read_repo("me/kit", fake_github({
            "skills/a/SKILL.md": MD, "skills/a/run.py": "", "skills/a/node_modules/z.js": "", ".claude/skills/b/SKILL.md": MD,
            ".claude/skills/a/SKILL.md": MD, "cli/assets/skills/a/SKILL.md": MD, "node_modules/z/SKILL.md": MD,
        }))
        self.assertEqual(sorted(got["skills"]), ["a", "b"])
        self.assertEqual(got["skills"]["a"], {"path": "skills/a", "description": "Does things", "size": len(MD), "files": 2, "scripts": 1})

    def test_skills_in_other_folders_are_found_by_their_own_name(self):
        md = MD.replace("name: x", "name: kit-agent")
        got = repos.read_repo("me/kit", fake_github({"skills/a/SKILL.md": MD, "agent/skill/SKILL.md": md, "old/copy/skill/SKILL.md": md}))["skills"]
        self.assertEqual(sorted(got), ["a", "kit-agent"])
        self.assertEqual((got["kit-agent"]["path"], got["kit-agent"]["deep"]), ("agent/skill", True))
        self.assertNotIn("deep", got["a"])

    def test_repo_without_a_skills_folder_is_left_out(self):
        self.assertIsNone(repos.read_repo("big/market", fake_github({"plugins/p/skills/a/SKILL.md": MD})))
        self.assertIsNone(repos.read_repo("me/kit", fake_github({"skills/a/SKILL.md": MD}, truncated=True)))

    def test_failed_check_keeps_the_old_record(self):
        def down(url):
            raise OSError("no network")
        old = {"me/kit": {"checked": "2026-01-01", "skills": {}}, "gone/repo": {}}
        self.assertEqual(repos.check(["me/kit", "new/one"], old, say=lambda _: None, get=down), {"me/kit": old["me/kit"]})


if __name__ == "__main__":
    unittest.main()
