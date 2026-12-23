"""추천이 실제 한국어 요청에 맞는지. (요청, 상위 3개 안에 있어야 할 스킬 이름)"""
import json
import unittest
from pathlib import Path

from server import match, scan

ROOT = Path(__file__).resolve().parent.parent

REPO_ONLY = [
    ("인스타에 올릴 할인 배너 만들어줘", "banner-design"),
    ("우리 가게 로고 만들어줘", "design"),
    ("투자 설명용 슬라이드를 html로 만들어줘", "slides"),
    ("브랜드 말투랑 색 정리해줘", "brand"),
    ("색이랑 간격을 디자인 토큰으로 정리하고 싶어", "design-system"),
    ("shadcn으로 로그인 화면 만들어줘", "ui-styling"),
    ("애니메이션 속도가 제각각이라 맞추고 싶어", "transitions-polish"),
    ("공통 컴포넌트에 움직임 규칙을 정하고 싶어", "transitions-ds"),
    ("카드가 AI가 그리는 것처럼 나타나면 좋겠어", "transitions-ui-generation"),
    ("인스타에 올릴 할인 배너 만들고 싶어", "banner-design"),
    ("카페 로고를 만들고 싶은데", "design"),
    ("우리 앱 움직임 점수 매겨줘", "transitions-agent"),
    ("화면 보면서 애니메이션 조절하고 싶어", "refine-live"),
]

CASES = [
    ("사진 올릴 때 로딩 애니메이션을 넣고 싶어", "transitions-dev"),
    ("모달이 부드럽게 열리게 해줘", "transitions-dev"),
    ("서버가 자꾸 에러 나는데 원인을 모르겠어", "superpowers:systematic-debugging"),
    ("어제까지 되던 기능이 갑자기 안돼", "superpowers:systematic-debugging"),
    ("PDF 여러 개를 하나로 합치기", "anthropic-skills:pdf"),
    ("발표자료 만들어줘", "anthropic-skills:pptx"),
    ("엑셀 파일 정리해줘", "anthropic-skills:xlsx"),
    ("구글 시트에 가계부 만들어줘", "anthropic-skills:google-workspace"),
    ("새 앱을 만들고 싶은데 뭐부터 해야 하지", "superpowers:brainstorming"),
    ("작업 계획 세워줘", "superpowers:writing-plans"),
    ("홈페이지를 예쁘게 디자인해줘", "frontend-design:frontend-design"),
    ("이 화면 색 조합이랑 접근성 봐줘", "ui-ux-pro-max"),
    ("API가 없는 사이트에서 데이터 가져오고 싶어", "reverse-api-engineer"),
    ("전기차 시장 조사해서 보고서 써줘", "anthropic-skills:deep-research"),
    ("매주 월요일마다 자동으로 실행되게 예약해줘", "schedule"),
    ("5분마다 배포 상태 확인해줘", "loop"),
    ("보안 문제 없는지 봐줘", "security-review"),
    ("코드가 너무 복잡해서 간단하게 정리하고 싶어", "simplify"),
    ("바꾼 코드에 버그 있는지 찾아줘", "code-review"),
    ("main 브랜치에 합치자", "superpowers:finishing-a-development-branch"),
    ("월별 매출 그래프 그려줘", "dataviz"),
    ("아이폰 위젯 만들어줘", "anthropic-skills:iphone-widget-builder"),
    ("허용할지 묻는 창이 너무 자주 떠", "fewer-permission-prompts"),
    ("나만의 스킬 만들고 싶어", "anthropic-skills:skill-creator"),
    ("내 앱에 AI 챗봇 넣고 싶어", "claude-api"),
    ("깃허브에 올려줘", "ship"),
    ("토큰을 어디에 많이 썼는지 궁금해", "anthropic-skills:explain-usage"),
    ("바꾼 기능이 실제로 동작하는지 확인해줘", "verify"),
    ("프로젝트 전체를 타입스크립트로 옮기고 싶어", "batch"),
    ("안 쓰는 스킬 정리하고 싶어", "doctor"),
    ("서비스 흐름도 그려줘", "artifact-diagramming"),
]


def fake_skills(missing=()):
    """디스크에 무엇이 깔렸는지와 상관없이, 설명집에 있는 스킬 전부로 시험한다."""
    cat = json.loads((ROOT / "data/catalog.json").read_text(encoding="utf-8"))
    return [{"id": k, "call": k, "name": k.split(":")[-1], "description": "", "typed": v.get("typed", False), "installed": k not in missing, **v}
            for k, v in cat["skills"].items()]


class MatchTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.m = match.Matcher(fake_skills())

    def test_korean_requests(self):
        for q, want in CASES:
            with self.subTest(q=q):
                self.assertIn(want, [r["id"] for r in self.m.find(q)][:3])

    def test_first_place_rate(self):
        first = sum((self.m.find(q) or [{"id": ""}])[0]["id"] == want for q, want in CASES)
        self.assertGreaterEqual(first / len(CASES), 0.8)

    def test_skills_not_installed_yet_step_back(self):
        """설치 전 스킬이 있어도 설치한 스킬 추천은 그대로이고, 설치 전 스킬에만 맞는 요청이면 그것을 알려 준다."""
        m = match.Matcher(fake_skills({want for _, want in REPO_ONLY}))
        first = sum((m.find(q) or [{"id": ""}])[0]["id"] == want for q, want in CASES)
        self.assertGreaterEqual(first / len(CASES), 0.8)
        for q, want in REPO_ONLY:
            with self.subTest(q=q):
                self.assertEqual((m.find(q) or [{"id": None}])[0]["id"], want)

    def test_unrelated_request_finds_nothing(self):
        for q in ("오늘 저녁 뭐 먹지", "안녕", "ㅋㅋㅋ", "", "   ", "?!"):
            with self.subTest(q=q):
                self.assertEqual(self.m.find(q), [])

    def test_short_english_key_needs_word_boundary(self):
        ids = [r["id"] for r in self.m.find("build equipment")]
        self.assertNotIn("ui-ux-pro-max", ids)

    def test_reason_words_come_from_the_request(self):
        r = self.m.find("모달이 부드럽게 열리게 해줘")[0]
        self.assertIn("모달", r["why"])

    def test_weak_results_are_marked(self):
        weak = self.m.find("화면이 이상하네 배치", weak=True) or self.m.find("창문 배치", weak=True)
        self.assertTrue(all("weak" not in r for r in self.m.find("pdf 합치기", weak=True)))
        self.assertTrue(all(isinstance(r["id"], str) for r in weak))
        self.assertEqual(self.m.find("ㅋㅋㅋ", weak=True), [])

    def test_exact_skill_name(self):
        self.assertEqual(self.m.find("transitions-dev")[0]["id"], "transitions-dev")


class CatalogTest(unittest.TestCase):
    def test_every_entry_is_complete(self):
        cat = json.loads((ROOT / "data/catalog.json").read_text(encoding="utf-8"))
        systems = {s["id"] for s in cat["systems"]}
        for name, e in cat["skills"].items():
            with self.subTest(name=name):
                self.assertIn(e["system"], systems)
                self.assertTrue(3 <= len(e["steps"]) <= 5)
                self.assertTrue(all(len(s) == 2 and all(s) for s in e["steps"]))
                self.assertTrue(e["ko"] and e["one"] and e["say"] and e["keys"])
                self.assertTrue(all(n in cat["skills"] for n in e["next"]))
                self.assertNotIn(name, e["next"])
        self.assertTrue(all(b in cat["skills"] for b in cat["builtin"]))


if __name__ == "__main__":
    unittest.main()
