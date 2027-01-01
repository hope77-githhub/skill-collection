"""추천이 실제 한국어 요청에 맞는지. (요청, 상위 3개 안에 있어야 할 스킬 이름)"""
import json
import unittest
from pathlib import Path

from server import match, scan

ROOT = Path(__file__).resolve().parent.parent

REPO_ONLY = [
    ("인스타에 올릴 할인 배너 만들어줘", "banner-design"),
    ("유튜브 썸네일 만들어줘", "design"),
    ("투자 설명용 슬라이드를 html로 만들어줘", "slides"),
    ("브랜드 말투랑 색 정리해줘", "brand"),
    ("색이랑 간격을 디자인 토큰으로 정리하고 싶어", "design-system"),
    ("shadcn으로 로그인 화면 만들어줘", "ui-styling"),
    ("애니메이션 속도가 제각각이라 맞추고 싶어", "transitions-polish"),
    ("공통 컴포넌트에 움직임 규칙을 정하고 싶어", "transitions-ds"),
    ("카드가 AI가 그리는 것처럼 나타나면 좋겠어", "transitions-ui-generation"),
    ("카드가 점선 밑그림부터 그려지면서 나타나게 해줘", "transitions-ui-generation"),
    ("인스타에 올릴 할인 배너 만들고 싶어", "banner-design"),
    ("인스타 이미지 만들고 싶은데", "design"),
    ("우리 앱 움직임 점수 매겨줘", "transitions-agent"),
    ("화면 보면서 애니메이션 조절하고 싶어", "refine-live"),
    ("사이트를 버셀에 배포해줘", "deploy-to-vercel"),
    ("리액트 화면이 느려", "vercel-react-best-practices"),
    ("스크린샷과 똑같은 화면을 만들어줘", "image-to-ui"),
    ("창을 손으로 끌어서 닫게 해줘", "gestures"),
    ("휴대폰에서 웹이 앱처럼 느껴지게 해줘", "mobile-native"),
    ("사진이 뜰 때 화면이 덜컥 밀려", "fix-layout-shift"),
    ("이름이 길면 화면이 깨지는지 봐줘", "break-ui"),
    ("움직임이 너무 많아 덜어내줘", "improve-animations"),
    ("결제 화면을 잘 만든 앱을 찾아줘", "ui-radar"),
    ("여러 시안을 만들어서 비교하고 싶어", "prototype"),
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
    ("서비스 흐름도 그려줘", "diagram-design"),
    ("우리 회사 조직도 그려줘", "diagram-design"),
    ("프로젝트 일정을 간트 차트로 그려줘", "diagram-design"),
    ("이 화면에서 AI가 만든 티를 없애줘", "unslop"),
    ("이 화면을 더 차분하게 다듬어줘", "impeccable"),
    ("버튼을 누르는 느낌이 어색해", "make-interfaces-feel-better"),
    ("버튼 문구를 쉬운 말로 고쳐줘", "taste-copywriting"),
    ("포트폴리오 페이지 만들어줘", "design-taste-frontend"),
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

    def test_removed_features_do_not_point_to_design(self):
        """design 스킬에서 외부 AI 키가 필요한 기능(로고, 아이콘, 명함과 간판 시안)을 뺐다."""
        for q in ("우리 가게 로고 만들어줘", "카페 로고를 만들고 싶은데", "앱 아이콘 그려줘",
                  "우리 가게 명함 만들어줘", "간판 시안 만들어줘"):
            with self.subTest(q=q):
                self.assertNotIn("design", [r["id"] for r in self.m.find(q, weak=True)])

    def test_no_skill_makes_logos_so_nothing_is_sure(self):
        """만들어 줄 스킬이 없는 것을 부탁하면 다른 스킬을 확실한 답으로 내지 않는다."""
        for q in ("로고 디자인", "로고 디자인 해줘", "명함 디자인 해줘", "간판 디자인", "브랜드 로고 만들어줘", "로고를 새로 하나 만들고 싶어",
                  "아이콘 세트 디자인", "앱 아이콘 그려줘", "logo design", "design an app icon", "create a logo for my brand", "make a logo"):
            with self.subTest(q=q):
                self.assertEqual(self.m.find(q), [])
                self.assertNotIn("design", [r["id"] for r in self.m.find(q, weak=True)])

    def test_logo_in_another_request_is_fine(self):
        for q, want in (("로고 규칙 정리해줘", "brand"), ("홈페이지에 로고 넣어줘", "frontend-design:frontend-design"),
                        ("로고에 맞춰 할인 배너 만들어줘", "banner-design"), ("어울리는 아이콘 골라줘", "ui-ux-pro-max")):
            with self.subTest(q=q):
                self.assertEqual((self.m.find(q) or [{"id": None}])[0]["id"], want)
        self.assertIn("frontend-design:frontend-design", [r["id"] for r in self.m.find("명함 디자인이랑 홈페이지 만들어줘", weak=True)])

    def test_a_skill_that_makes_logos_is_recommended(self):
        skills = fake_skills()
        maker = {**next(s for s in skills if s["id"] == "design"), "id": "logo-kit", "call": "logo-kit", "name": "logo-kit", "keys": ["로고 디자인", "로고 만들"]}
        self.assertEqual(match.Matcher([*skills, maker]).find("로고 디자인 해줘")[0]["id"], "logo-kit")

    def test_plain_word_is_not_a_skill_name(self):
        """design, brand 는 평범한 말이기도 해서 콕 집어 불렀을 때만, 다른 이름은 온전한 낱말일 때만 이름으로 본다."""
        for q in ("/design", "design", "design 스킬 써줘", "/design 인스타 이미지"):
            with self.subTest(q=q):
                self.assertEqual(self.m.find(q)[0]["id"], "design")
        for q in ("design a database schema", "find the loophole", "initial setup", "/design-system"):
            with self.subTest(q=q):
                self.assertFalse({"design", "loop", "init"} & {r["id"] for r in self.m.find(q)})
        for q, want in (("superpowers:brainstorming", "superpowers:brainstorming"), ("simplify this code", "simplify"), ("ship it", "ship"),
                        ("계약서.docx에서 날짜만 바꿔줘", "anthropic-skills:docx"), ("design a landing page", "frontend-design:frontend-design")):
            with self.subTest(q=q):
                self.assertEqual((self.m.find(q) or [{"id": None}])[0]["id"], want)

    def test_card_news_is_not_credit_card_news(self):
        for q in ("신용카드 뉴스 찾아줘", "신용카드 뉴스 요약해줘", "신용카드뉴스 찾아줘"):
            with self.subTest(q=q):
                self.assertEqual(self.m.find(q), [])
        for q in ("카드뉴스 만들어줘", "카드 뉴스 만들어줘", "인스타 카드뉴스 5장 만들어줘", "카드뉴스 5장 만들어줘", "카드뉴스를 만들고 싶어"):
            with self.subTest(q=q):
                self.assertEqual((self.m.find(q) or [{"id": None}])[0]["id"], "design")

    def test_diagram_requests(self):
        for q in ("서비스 흐름도 그려줘", "앱 구조도 만들어줘", "회사 연혁을 타임라인으로 그려줘", "이 과정을 그림으로 설명해줘",
                  "mermaid로 그린 걸 예쁘게 다시 그려줘", "draw a flowchart", "순서도"):
            with self.subTest(q=q):
                self.assertEqual((self.m.find(q) or [{"id": None}])[0]["id"], "diagram-design")
        for q in ("인도식 카레 레시피 알려줘", "월별 매출 그래프 그려줘", "두 사람 관계도 알려줘"):
            with self.subTest(q=q):
                self.assertNotIn("diagram-design", [r["id"] for r in self.m.find(q)])

    def test_unrelated_request_finds_nothing(self):
        for q in ("오늘 저녁 뭐 먹지", "안녕", "ㅋㅋㅋ", "", "   ", "?!"):
            with self.subTest(q=q):
                self.assertEqual(self.m.find(q), [])

    def test_design_words_do_not_pull_in_other_requests(self):
        """화면을 다듬는 스킬이 많아서, 화면 이야기가 아닌 요청까지 가져가지 않는지 본다."""
        for q in ("서버가 자꾸 끊겨", "서비스가 버벅거려", "번역이 어색해", "계약서 진동 조항 봐줘"):
            with self.subTest(q=q):
                self.assertEqual({r["id"] for r in self.m.find(q)} & {"improve-animations", "make-interfaces-feel-better", "animate-expo", "gestures"}, set())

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
