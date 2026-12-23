"""하고 싶은 일을 적으면 맞는 스킬을 찾는다.

인터넷이나 AI 를 쓰지 않는 낱말 비교다. Claude 가 스킬을 고르는 방식(설명을 읽고 판단)과는 다르므로 안내용으로만 쓴다.
점수 = 설명집 낱말이 요청에 들어 있는 정도 + 예시 문장과 두 글자씩 겹치는 정도. 흔한 낱말일수록 점수가 낮다.
"""

from __future__ import annotations

import math
import re
import unicodedata
from collections import Counter
from typing import Any, Dict, List, Set

MIN_SCORE = 2.6     # 이보다 낮으면 우연히 겹친 것으로 본다
MIN_WITH_KEY = 1.9  # 설명집 낱말이 그대로 들어 있으면 조금 낮아도 믿는다
MIN_WEAK = 0.9      # 확실한 답이 없을 때 '가까운 스킬' 로라도 보여 줄 최소 점수
KEEP_RATIO = 0.42   # 1등 점수의 이 비율보다 낮으면 버린다
NOT_YET = 0.95      # 비슷하게 맞으면 설치하지 않은 스킬보다 설치한 스킬을 먼저 보여 준다

PLAIN_NAMES = {"design", "brand"}  # 평범한 말로도 자주 쓰는 이름. '/design', 'design 스킬' 이거나 이름만 적었을 때만 부른 것으로 본다
# 만들어 줄 스킬이 없는 것: '로고 만들어줘', '명함 디자인', 'logo design'. 이 말이 있으면 나머지 말로만 찾고 확실한 답으로 내지 않는다.
# 설명집에 '로고 만들' 같은 낱말을 가진 스킬이 생기면 그 스킬은 평소처럼 추천한다. '디자인 봐줘' 는 만들어 달라는 말이 아니다.
NOT_MADE = re.compile(
    r"(?:앱\s*)?(?:로고|심볼|명함|간판|아이콘)(?:을|를|도)?\s*(?:(?:좀|새로|하나|세트|이미지|시안)(?:을|를)?\s*)*"
    r"(?:만들|만드|그려|그리|제작|시안|디자인(?!\S*\s*(?:봐|검토|점검|확인|고쳐|개선)))"
    r"|\b(?:design|create|make|draw|generate)\s+(?:(?:me|a|an|some|new|app|brand|company)\s+)*(?:logo|icon|business card)s?\b(?!\s+(?:animation|button))"
    r"|\b(?:logo|icon|business card)s?\s+(?:design|creation)\b(?!\s+(?:system|review))")


def _clean(text: str) -> str:
    return unicodedata.normalize("NFC", text).lower().strip()


def _squash(text: str) -> str:
    return re.sub(r"[^0-9a-z가-힣]", "", text)


def _grams(text: str) -> Set[str]:
    """한글 낱말을 두 글자씩 자른다. 조사가 붙어도(모달이, 모달을) 앞부분이 겹친다."""
    return {w[i:i + 2] for w in re.findall(r"[가-힣]+", text) for i in range(len(w) - 1)}


class Matcher:
    def __init__(self, skills: List[Dict[str, Any]]):
        self.skills = skills
        self.keys = [{_clean(k) for k in s["keys"]} for s in skills]
        self.grams = [_grams(_clean(" ".join([s["ko"], s["one"], *s["say"], *s["keys"]]))) for s in skills]
        self.words = [set(re.findall(r"[a-z]{4,}", s["description"].lower())) for s in skills]
        self.key_df = Counter(k for ks in self.keys for k in ks)
        self.gram_df = Counter(g for gs in self.grams for g in gs)
        self.word_df = Counter(w for ws in self.words for w in ws)

    def _rare(self, df: int) -> float:
        n = len(self.skills)
        return math.log(1 + n / max(df, 1)) / math.log(1 + n)

    @staticmethod
    def _has(key: str, query: str, squashed: str) -> bool:
        if re.fullmatch(r"[\x00-\x7f]+", key):  # 영어는 다른 낱말의 일부(build 속의 ui)를 세지 않는다
            return re.search(rf"(?<![a-z0-9]){re.escape(key)}(?![a-z0-9])", query) is not None
        k = _squash(key)
        if key.startswith("^"):  # 낱말 첫머리에서만 맞는다. '^카드뉴스' 는 '신용카드 뉴스' 에 맞지 않는다
            return re.search(r"(?<![0-9a-z가-힣])" + r"\s*".join(map(re.escape, k)), query) is not None
        return len(k) >= 1 and (k in squashed if len(k) > 1 else k in query.split())

    @staticmethod
    def _called(name: str, query: str) -> bool:
        """이름을 불렀는지. 다른 낱말의 일부(loophole 속의 loop, design-system 속의 design)는 세지 않는다."""
        if re.search(r"[-_ ]", name):
            return name in query or name.replace("-", " ") in query
        n = rf"(?<![a-z0-9-]){re.escape(name)}(?![a-z0-9-])"
        if name in PLAIN_NAMES:
            return query == name or re.search(rf"[/:]{n}|{n}\s*(?:스킬|skill\b)", query) is not None
        return re.search(n, query) is not None

    def find(self, query: str, limit: int = 4, weak: bool = False) -> List[Dict[str, Any]]:
        full = _clean(query)[:300]
        q = NOT_MADE.sub(" ", full)
        squashed, whole = _squash(q), _squash(full)
        if len(whole) < 2:
            return []
        made = q == full
        q_grams, q_words = _grams(q), set(re.findall(r"[a-z]{4,}", q))
        total = sum(self._rare(self.gram_df[g]) for g in q_grams) or 1.0
        scored = []
        for s, keys, grams, words in zip(self.skills, self.keys, self.grams, self.words):
            makes = [] if made else [k for k in keys if NOT_MADE.search(k) and self._has(k, full, whole)]
            hits = sorted({*makes, *(k for k in keys if self._has(k, q, squashed))}, key=len, reverse=True)
            # '스킬 만들' 이 맞았으면 그 안의 '스킬' 은 또 세지 않는다
            hits = [k for i, k in enumerate(hits) if not any(_squash(k) in _squash(big) for big in hits[:i])]
            score = sum((1.6 + 0.55 * min(len(_squash(k)), 6)) * self._rare(self.key_df[k]) for k in hits)
            score += 2.6 * sum(self._rare(self.gram_df[g]) for g in q_grams & grams) / total
            score += sum(0.9 * self._rare(self.word_df[w]) for w in q_words & words)
            called = len(s["name"]) > 3 and self._called(s["name"].lower(), full)
            if called:
                score += 8
                hits = [s["name"], *hits]
            fits = made or called or bool(makes)
            if score > 0 and (fits or hits):
                scored.append((score, bool(hits), s, hits, fits))
        scored.sort(key=lambda x: -x[0] * (1 if x[2].get("installed", True) else NOT_YET))
        sure = [x for x in scored if x[4] and x[0] >= (MIN_WITH_KEY if x[1] else MIN_SCORE)]
        if not sure:
            return [{"id": s["id"], "why": [k.lstrip("^") for k in hits[:3]], "score": round(score, 2), "weak": True}
                    for score, _, s, hits, _ in scored if score >= MIN_WEAK][:3] if weak else []
        scored = sure
        top = max(x[0] for x in scored)
        return [{"id": s["id"], "why": [k.lstrip("^") for k in hits[:3]], "score": round(score, 2)}
                for score, _, s, hits, _ in scored
                if score >= top * KEEP_RATIO][:limit]
