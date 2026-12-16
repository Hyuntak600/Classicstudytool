#!/usr/bin/env python3
import json
import re
import ssl
import urllib.request
from html import unescape
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
OUT_DIR = BASE_DIR / "data" / "latin" / "aug_ep"
INDEX_URL = "https://www.thelatinlibrary.com/august.html"

WHITESPACE_RE = re.compile(r"\s+")
TAG_RE = re.compile(r"<[^>]+>")
SENTENCE_END_RE = re.compile(r"([.!?…]+[»”’\"')]*)(?=\s+|$)")


def fetch_html(url: str) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    ctx = ssl._create_unverified_context()
    with urllib.request.urlopen(req, timeout=60, context=ctx) as resp:
        raw = resp.read()
        for enc in ("utf-8", "latin-1", "cp1252"):
            try:
                return raw.decode(enc)
            except UnicodeDecodeError:
                continue
        return raw.decode("utf-8", errors="replace")


def parse_paragraphs(html_text: str) -> list[str]:
    body_m = re.search(r"<body[^>]*>(.*?)</body>", html_text, re.I | re.S)
    body = body_m.group(1) if body_m else html_text
    paras = []
    for p in re.findall(r"<p[^>]*>(.*?)</p>", body, re.I | re.S):
        txt = TAG_RE.sub(" ", p)
        txt = unescape(txt)
        txt = WHITESPACE_RE.sub(" ", txt).strip()
        # 하단 네비게이션 문구 제외
        if not txt or "The Latin Library" in txt or "Christian Latin" in txt:
            continue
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


def main():
    index_html = fetch_html(INDEX_URL)
    # august/ep... 또는 august.ep... 형태의 서신 링크 추출
    links = re.findall(r'href=["\'](august[^"\']*ep[^"\']*\.html)["\']', index_html, re.I)
    links = list(dict.fromkeys(links))
    if not links:
        print("서신집 링크를 찾지 못했습니다.")
        return

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for idx, rel_url in enumerate(links, start=1):
        full_url = f"https://www.thelatinlibrary.com/{rel_url.lstrip('/')}"
        try:
            page_html = fetch_html(full_url)
            sents = split_sentences(parse_paragraphs(page_html))
            if not sents:
                continue
            key = f"data-linesAugEp{idx}"
            lines = [
                "window.__RAW_CHAPTER_DATA = window.__RAW_CHAPTER_DATA || {};",
                f"window.__RAW_CHAPTER_DATA['{key}'] = [",
            ]
            for s_idx, sent in enumerate(sents, start=1):
                row = {
                    "ref": f"아우구스티누스 서신 {idx}편 {s_idx}",
                    "trans": "",
                    "words": [{"g": tok} for tok in sent.split() if tok],
                    "plain": True,
                }
                comma = "," if s_idx < len(sents) else ""
                lines.append(json.dumps(row, ensure_ascii=False, separators=(",", ":")) + comma)
            lines.append("];")
            (OUT_DIR / f"{key}.js").write_text("\n".join(lines) + "\n", encoding="utf-8")
            print(f"[완료] 아우구스티누스 서신 {idx:03d}편 -> {key}.js ({len(sents)}문장)")
        except Exception as e:
            print(f"[오류] {rel_url}: {e}")


if __name__ == "__main__":
    main()