#!/usr/bin/env python3
"""
라틴어 위키문헌(la.wikisource.org) API ->
서재(Seojae) raw 챕터 데이터(data/latin/aug_ep/data-linesAugEp*.js) 생성 스크립트.
"""

import json
import re
import ssl
import sys
import time
import traceback
import urllib.parse
import urllib.request
from html import unescape
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
OUT_DIR = BASE_DIR / "data" / "latin" / "aug_ep"
API_ENDPOINT = "https://la.wikisource.org/w/api.php"
USER_AGENT = "ClassicStudyTool/1.0 (https://unstolenclassics.com; contact@unstolenclassics.com)"

WHITESPACE_RE = re.compile(r"\s+")
TAG_RE = re.compile(r"<[^>]+>")
SENTENCE_END_RE = re.compile(r"([.!?…]+[»”’\"')]*)(?=\s+|$)")


def api_get(params: dict) -> dict:
    query = urllib.parse.urlencode({**params, "format": "json"})
    url = f"{API_ENDPOINT}?{query}"
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    ctx = ssl._create_unverified_context()
    with urllib.request.urlopen(req, timeout=60, context=ctx) as resp:
        return json.loads(resp.read().decode("utf-8"))


def clean_html_to_paragraphs(html_text: str) -> list[str]:
    # 편집 버튼, 목차, 탐색 상자 제거
    html_text = re.sub(r"<style[^>]*>.*?</style>", " ", html_text, flags=re.I | re.S)
    html_text = re.sub(r"<table[^>]*>.*?</table>", " ", html_text, flags=re.I | re.S)
    html_text = re.sub(r'<span class="mw-editsection">.*?</span>', " ", html_text, flags=re.I | re.S)
    paras = []
    for p in re.findall(r"<p[^>]*>(.*?)</p>", html_text, flags=re.I | re.S):
        txt = TAG_RE.sub(" ", p)
        txt = unescape(txt)
        txt = WHITESPACE_RE.sub(" ", txt).strip()
        if txt and any(c.isalpha() for c in txt):
            paras.append(txt)
    return paras


def split_sentences(paras: list[str]) -> list[str]:
    out = []
    for p in paras:
        parts = SENTENCE_END_RE.split(p)
        i = 0
        while i < len(parts):
            chunk = parts[i] + (parts[i + 1] if i + 1 < len(parts) else "")
            i += 2
            s = chunk.strip()
            if s and any(c.isalpha() for c in s):
                out.append(s)
    return out


def tokenize_sentence(sentence: str) -> list[dict]:
    normalized = re.sub(r"(\w)—(\w)", r"\1— \2", sentence)
    return [{"g": tok} for tok in normalized.split() if tok]


def main():
    interactive = len(sys.argv) == 1
    try:
        print("[조회 중] 라틴어 위키문헌 아우구스티누스 서신집(Epistulae) 하위 문서 목록...")
        res = api_get({
            "action": "query",
            "list": "allpages",
            "apprefix": "Epistulae (Augustinus)/",
            "aplimit": "500",
        })
        pages = res.get("query", {}).get("allpages", [])
        if not pages:
            # 대체 제목 접두사 확인
            res = api_get({
                "action": "query",
                "list": "allpages",
                "apprefix": "Epistula ",
                "aplimit": "500",
            })
            pages = [p for p in res.get("query", {}).get("allpages", []) if "Augustin" in p["title"]]

        if not pages:
            print("라틴어 위키문헌에서 서신집 하위 페이지를 찾지 못했습니다.")
            return

        # 숫자 기준 정렬
        def sort_key(p):
            m = re.search(r"(\d+)", p["title"])
            return (int(m.group(1)) if m else 999999, p["title"])

        pages = sorted(pages, key=sort_key)
        OUT_DIR.mkdir(parents=True, exist_ok=True)
        saved = 0

        for p in pages:
            title = p["title"]
            m = re.search(r"(\d+)", title.split("/")[-1])
            ep_num = int(m.group(1)) if m else (saved + 1)

            parse_res = api_get({
                "action": "parse",
                "page": title,
                "prop": "text",
                "redirects": "1",
            })
            html_body = parse_res.get("parse", {}).get("text", {}).get("*", "")
            sents = split_sentences(clean_html_to_paragraphs(html_body))
            if not sents:
                continue

            key = f"data-linesAugEp{ep_num}"
            lines = [
                "window.__RAW_CHAPTER_DATA = window.__RAW_CHAPTER_DATA || {};",
                f"window.__RAW_CHAPTER_DATA['{key}'] = [",
            ]
            for s_idx, sent in enumerate(sents, start=1):
                row = {
                    "ref": f"아우구스티누스 서신 {ep_num}편 {s_idx}",
                    "trans": "",
                    "words": tokenize_sentence(sent),
                    "plain": True,
                }
                comma = "," if s_idx < len(sents) else ""
                lines.append(json.dumps(row, ensure_ascii=False, separators=(",", ":")) + comma)
            lines.append("];")
            (OUT_DIR / f"{key}.js").write_text("\n".join(lines) + "\n", encoding="utf-8")
            saved += 1
            print(f"[완료] {title} -> {key}.js ({len(sents)}문장)")
            time.sleep(0.3)

        print(f"\n총 {saved}편 저장 완료!")
    except Exception:
        traceback.print_exc()
    finally:
        if interactive:
            input("\n작업이 끝났습니다. 창을 닫으려면 Enter를 누르세요...")


if __name__ == "__main__":
    main()
