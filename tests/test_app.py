import http.client
import json
import re
import threading
import unittest

from server.app import WEB, make_server


class AppTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = make_server(0)
        cls.port = cls.server.server_address[1]
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()

    def get(self, path, host=None):
        c = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        c.request("GET", path, headers={"Host": host or f"127.0.0.1:{self.port}"})
        r = c.getresponse()
        body = r.read()
        c.close()
        return r.status, body

    def test_skills_and_match(self):
        status, body = self.get("/api/skills")
        self.assertEqual(status, 200)
        self.assertTrue(json.loads(body)["skills"])
        status, body = self.get("/api/match?q=%EC%98%88%EC%95%BD")  # 예약
        self.assertEqual(json.loads(body)["results"][0]["id"], "schedule")

    def test_other_hosts_are_refused(self):
        self.assertEqual(self.get("/api/skills", host="evil.example")[0], 403)

    def test_cannot_leave_web_folder(self):
        for p in ("/../main.py", "/%2e%2e/main.py", "/..%2fdata/catalog.json", "//etc/passwd", "/%2fetc/passwd"):
            with self.subTest(p=p):
                self.assertEqual(self.get(p)[0], 404)

    def test_source_takes_ids_not_paths(self):
        self.assertEqual(self.get("/api/source?id=/etc/passwd")[0], 404)
        self.assertEqual(self.get("/api/source?id=loop")[0], 404)  # 내장 스킬은 파일이 없다

    def test_every_file_the_page_uses_exists(self):
        todo, seen = ["index.html"], set()
        while todo:
            name = todo.pop()
            if name in seen:
                continue
            seen.add(name)
            status, body = self.get("/" + name)
            self.assertEqual(status, 200, name)
            if "vendor" in name or not name.endswith((".html", ".css", ".js")):
                continue
            text = body.decode("utf-8")
            used = re.findall(r'(?:src|href)="([^"#:]+)"|url\(\'([^\'#:]+)\'\)|from \'([^\']+)\'', text)
            base = (WEB / name).parent
            todo += [(base / next(filter(None, u))).resolve().relative_to(WEB).as_posix() for u in used]
        self.assertIn("vendor/three/three.module.min.js", seen)
        self.assertIn("vendor/fonts/PretendardVariable.woff2", seen)


if __name__ == "__main__":
    unittest.main()
