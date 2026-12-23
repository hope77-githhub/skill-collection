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
        return len(k) >= 1 and (k in squashed if len(k) > 1 else k in query.split())

    def find(self, query: str, limit: int = 4, weak: bool = False) -> List[Dict[str, Any]]:
        q = _clean(query)[:300]
        squashed = _squash(q)
        if len(squashed) < 2:
            return []
        q_grams, q_words = _grams(q), set(re.findall(r"[a-z]{4,}", q))
        total = sum(self._rare(self.gram_df[g]) for g in q_grams) or 1.0
        scored = []
        for s, keys, grams, words in zip(self.skills, self.keys, self.grams, self.words):
            hits = sorted((k for k in keys if self._has(k, q, squashed)), key=len, reverse=True)
            # '스킬 만들' 이 맞았으면 그 안의 '스킬' 은 또 세지 않는다
            hits = [k for i, k in enumerate(hits) if not any(_squash(k) in _squash(big) for big in hits[:i])]
            score = sum((1.6 + 0.55 * min(len(_squash(k)), 6)) * self._rare(self.key_df[k]) for k in hits)
            score += 2.6 * sum(self._rare(self.gram_df[g]) for g in q_grams & grams) / total
            score += sum(0.9 * self._rare(self.word_df[w]) for w in q_words & words)
            name = s["name"].lower()
            if len(name) > 3 and (name in q or name.replace("-", " ") in q):
                score += 8
                hits = [s["name"], *hits]
            if score > 0:
                scored.append((score, bool(hits), s, hits))
        scored.sort(key=lambda x: -x[0] * (1 if x[2].get("installed", True) else NOT_YET))
        sure = [x for x in scored if x[0] >= (MIN_WITH_KEY if x[1] else MIN_SCORE)]
        if not sure:
            return [{"id": s["id"], "why": hits[:3], "score": round(score, 2), "weak": True}
                    for score, _, s, hits in scored if score >= MIN_WEAK][:3] if weak else []
        scored = sure
        top = max(x[0] for x in scored)
        return [{"id": s["id"], "why": hits[:3], "score": round(score, 2)}
                for score, _, s, hits in scored
                if score >= top * KEEP_RATIO][:limit]
