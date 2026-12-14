#!/usr/bin/env python3
"""
프로젝트 구텐베르크(gutenberg.org, Public Domain) 고전 포르투갈어 원문 직결 수집 ->
서재(Seojae) raw 챕터 데이터(data-lines*.js) 통합 생성 스크립트.

지원 작품 (shell.html 옆에 두고 더블클릭 또는 CLI 실행):
  - casmurro  : 《동 카스무후(Dom Casmurro, #55752)》 1~148장
                -> data/portuguese/casmurro/data-linesCasmurro1~148.js
  - brascubas : 《브라스 쿠바스의 사후 회고록(Memórias Póstumas de Brás Cubas, #54829)》 1~160장
                -> data/portuguese/brascubas/data-linesBrascubas1~160.js
  - osmaias   : 《오스 마이아스(Os Maias, #40409)》 1~18장 (1·2권 합본)
                -> data/portuguese/osmaias/data-linesOsmaias1~18.js
  - all       : 위 3종 전체 일괄 생성
"""

import argparse
import json
import re
import ssl
import sys
import traceback
import urllib.error
import urllib.request
from pathlib import Path

DEFAULT_USER_AGENT = "SeojaePortugueseBuilder/1.1 (https://www.gutenberg.org; contact@example.com)"
BASE_DIR = Path(__file__).resolve().parent
PORTUGUESE_DIR = BASE_DIR / "data" / "portuguese"

SENTENCE_END_RE = re.compile(r"([.!?…]+[»”’\"')]*)(?=\s+|$)")
WHITESPACE_RE = re.compile(r"\s+")
FOOTNOTE_REF_RE = re.compile(r"\[\d+\]")
ROMAN_MAP = {"I": 1, "V": 5, "X": 10, "L": 50, "C": 100, "D": 500, "M": 1000}

CAPITULO_RE = re.compile(
    r"^[ \t]*[*_\[]*Cap[íi]tulo[ \t]+([IVXLCDM]+|\d+|primero|primeiro)(?:[.:—\-*_\]]*(?:[ \t]+.*)?|[ \t]*)$",
    re.IGNORECASE | re.MULTILINE,
)
BARE_ROMAN_RE = re.compile(
    r"^[ \t]*[*_\[]*([IVXLCDM]+)[.*_\]]*[ \t]*$",
    re.MULTILINE,
)

WORKS = {
    "casmurro": {
        "ebook_id": 55752,
        "title": "동 카스무후 (Dom Casmurro)",
        "folder": "casmurro",
        "prefix": "data-linesCasmurro",
        "ref_label": "동 카스무후",
        "max_ch": 148,
        "multi_volume": False,
    },
    "brascubas": {
        "ebook_id": 54829,
        "title": "브라스 쿠바스의 사후 회고록 (Memórias Póstumas de Brás Cubas)",
        "folder": "brascubas",
        "prefix": "data-linesBrascubas",
        "ref_label": "브라스 쿠바스",
        "max_ch": 160,
        "multi_volume": False,
    },
    "osmaias": {
        "ebook_id": 40409,
        "title": "오스 마이아스 (Os Maias)",
        "folder": "osmaias",
        "prefix": "data-linesOsmaias",
        "ref_label": "오스 마이아스",
        "max_ch": 18,
        "multi_volume": True,
    },
}


def roman_to_int(token: str) -> int | None:
    s = token.strip().upper()
    if s in ("PRIMEIRO", "PRIMERO"):
        return 1
    if s.isdigit():
        return int(s)
    if not s or any(ch not in ROMAN_MAP for ch in s):
        return None
    total = 0
    prev = 0
    for ch in reversed(s):
        val = ROMAN_MAP[ch]
        if val < prev:
            total -= val
        else:
            total += val
            prev = val
    return total


def fetch_gutenberg_text(ebook_id: int, user_agent: str) -> str:
    urls = [
        f"https://www.gutenberg.org/ebooks/{ebook_id}.txt.utf-8",
        f"https://www.gutenberg.org/cache/epub/{ebook_id}/pg{ebook_id}.txt",
    ]
    last_err = None
    for target_url in urls:
        req = urllib.request.Request(target_url, headers={"User-Agent": user_agent})
        for ctx in (None, ssl._create_unverified_context()):
            try:
                with urllib.request.urlopen(req, timeout=60, context=ctx) as resp:
                    raw_bytes = resp.read()
                    for enc in ("utf-8-sig", "utf-8", "latin-1"):
                        try:
                            return raw_bytes.decode(enc)
                        except UnicodeDecodeError:
                            continue
                    return raw_bytes.decode("utf-8", errors="replace")
            except urllib.error.URLError as err:
                last_err = err
                if ctx is None and isinstance(err.reason, ssl.SSLCertVerificationError):
                    print("[안내] SSL 인증서 검증 오류 - 우회 모드로 재시도합니다...")
                    continue
                break
    raise RuntimeError(f"구텐베르크 #{ebook_id} 다운로드 실패: {last_err}")


def strip_gutenberg_boilerplate(full_text: str) -> str:
    normalized = full_text.replace("\r\n", "\n").replace("\r", "\n")
    start_m = re.search(r"\*\*\*\s*START OF (?:THE|THIS) PROJECT GUTENBERG EBOOK.*?\*\*\*", normalized)
    end_m = re.search(r"\*\*\*\s*END OF (?:THE|THIS) PROJECT GUTENBERG EBOOK.*", normalized)
    if start_m and end_m and start_m.end() < end_m.start():
        return normalized[start_m.end():end_m.start()]
    return normalized


def _clean_chunk_paragraphs(chunk: str) -> list[str]:
    paras = []
    for p in re.split(r"\n\s*\n", chunk):
        cleaned = FOOTNOTE_REF_RE.sub("", p)
        cleaned = WHITESPACE_RE.sub(" ", cleaned).strip()
        if cleaned and not cleaned.startswith("[Nota"):
            paras.append(cleaned)
    return paras


def parse_chapters_from_gutenberg(
    full_text: str,
    max_ch: int,
    multi_volume: bool = False,
) -> dict[int, list[str]]:
    body = strip_gutenberg_boilerplate(full_text)

    cap_matches = [
        m for m in CAPITULO_RE.finditer(body)
        if (n := roman_to_int(m.group(1))) is not None and 1 <= n <= max_ch
    ]
    bare_matches = [
        m for m in BARE_ROMAN_RE.finditer(body)
        if (n := roman_to_int(m.group(1))) is not None and 1 <= n <= max_ch
    ]
    matches = cap_matches if len(cap_matches) >= max(5, max_ch // 4) or len(cap_matches) >= len(bare_matches) else bare_matches

    if not matches:
        raise RuntimeError("본문에서 장(Capítulo) 구분을 찾지 못했습니다.")

    if multi_volume:
        # 다권본(예: 오스 마이아스 1·2권)은 각 권마다 장 번호가 I부터 다시 시작하므로 순차 매핑
        raw_sections: dict[int, list[str]] = {}
        seq_idx = 0
        prev_roman = 0
        for idx, m in enumerate(matches):
            roman_num = roman_to_int(m.group(1))
            if roman_num is None:
                continue
            start = m.end()
            end = matches[idx + 1].start() if idx + 1 < len(matches) else len(body)
            paras = _clean_chunk_paragraphs(body[start:end].strip())
            if sum(len(x) for x in paras) < 200:
                continue
            if seq_idx == 0 and roman_num != 1:
                continue
            if roman_num == 1 or roman_num > prev_roman or seq_idx < max_ch:
                seq_idx += 1
                prev_roman = roman_num
                if seq_idx <= max_ch:
                    raw_sections[seq_idx] = paras
        return raw_sections

    # 단권본: 같은 장 번호가 목차와 본문에 두 번 나오면 가장 긴 본문(뒤쪽)을 우선
    raw_sections = {}
    for idx, m in enumerate(matches):
        ch_num = roman_to_int(m.group(1))
        if ch_num is None or not (1 <= ch_num <= max_ch):
            continue
        start = m.end()
        end = matches[idx + 1].start() if idx + 1 < len(matches) else len(body)
        paras = _clean_chunk_paragraphs(body[start:end].strip())
        if paras:
            prev_len = sum(len(x) for x in raw_sections.get(ch_num, []))
            curr_len = sum(len(x) for x in paras)
            if curr_len >= prev_len:
                raw_sections[ch_num] = paras
    return raw_sections


def split_portuguese_sentences(paragraphs: list[str]) -> list[str]:
    sentences: list[str] = []
    for p in paragraphs:
        clean = WHITESPACE_RE.sub(" ", p).strip()
        if not clean:
            continue
        parts = SENTENCE_END_RE.split(clean)
        i = 0
        while i < len(parts):
            chunk = parts[i]
            if i + 1 < len(parts):
                chunk += parts[i + 1]
                i += 2
            else:
                i += 1
            s = chunk.strip()
            if s and any(ch.isalpha() for ch in s):
                sentences.append(s)
    return sentences


def tokenize_portuguese_sentence(sentence: str) -> list[dict]:
    normalized = re.sub(r"(\w)—(\w)", r"\1— \2", sentence)
    return [{"g": tok} for tok in normalized.split() if tok]


def write_chapter_js(out_dir: Path, key: str, ref_prefix: str, sentences: list[str]) -> Path:
    if not sentences:
        raise RuntimeError(f"{key}: 추출된 본문 문장이 없습니다.")
    out_dir.mkdir(parents=True, exist_ok=True)
    out_path = out_dir / f"{key}.js"
    lines = [
        "window.__RAW_CHAPTER_DATA = window.__RAW_CHAPTER_DATA || {};",
        f"window.__RAW_CHAPTER_DATA['{key}'] = [",
    ]
    for idx, sent in enumerate(sentences, start=1):
        row = {
            "ref": f"{ref_prefix}.{idx}",
            "trans": "",
            "words": tokenize_portuguese_sentence(sent),
            "plain": True,
        }
        comma = "," if idx < len(sentences) else ""
        lines.append(json.dumps(row, ensure_ascii=False, separators=(",", ":")) + comma)
    lines.append("];")
    out_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return out_path


def build_work(work_key: str, chapters: list[int], out_base: Path, user_agent: str):
    cfg = WORKS[work_key]
    print(f"[다운로드] {cfg['title']} (구텐베르크 #{cfg['ebook_id']}) 불러오는 중...")
    full_text = fetch_gutenberg_text(cfg["ebook_id"], user_agent)
    parsed = parse_chapters_from_gutenberg(
        full_text,
        cfg["max_ch"],
        multi_volume=cfg["multi_volume"],
    )

    out_dir = out_base / cfg["folder"]
    for ch in chapters:
        try:
            paras = parsed.get(ch, [])
            sents = split_portuguese_sentences(paras)
            path = write_chapter_js(
                out_dir,
                f"{cfg['prefix']}{ch}",
                f"{cfg['ref_label']} {ch}장",
                sents,
            )
            print(f"[완료] {cfg['ref_label']} {ch:03d}장 -> {path.name} ({len(sents)}문장)")
        except Exception as exc:
            print(f"[실패] {cfg['ref_label']} {ch:03d}장: {exc}")


def parse_volumes(raw: str, max_vol: int) -> list[int]:
    text = raw.strip().lower()
    if not text:
        return [1]
    if text == "all":
        return list(range(1, max_vol + 1))
    vols = []
    for part in re.split(r"[\s,]+", text):
        if not part:
            continue
        if "-" in part:
            a, b = part.split("-", 1)
            if a.isdigit() and b.isdigit() and int(a) <= int(b):
                vols.extend(range(int(a), int(b) + 1))
        elif part.isdigit():
            vols.append(int(part))
    return sorted(set(v for v in vols if 1 <= v <= max_vol))


def main():
    ap = argparse.ArgumentParser(description="포르투갈어 구텐베르크 직결 -> 서재 data-lines*.js 생성기")
    ap.add_argument(
        "target",
        nargs="?",
        choices=["casmurro", "brascubas", "osmaias", "all"],
        help="수집할 작품 (all = 3종 전체)",
    )
    ap.add_argument("chapters", nargs="*", type=int, help="장 번호 (예: 1 2 3)")
    ap.add_argument("--out-dir", type=Path, default=PORTUGUESE_DIR, help="포르투갈어 데이터 기준 폴더")
    ap.add_argument("--user-agent", default=DEFAULT_USER_AGENT)
    args = ap.parse_args()

    interactive = len(sys.argv) == 1
    target = args.target
    chapters = args.chapters

    try:
        if interactive:
            print("=== 서재 고전 포르투갈어 데이터 생성기 (구텐베르크 직결) ===")
            print(f"저장 기준 폴더: {args.out_dir}\n")
            print("  [1] 동 카스무후 (마샤두 드 아시스, 1~148장)")
            print("  [2] 브라스 쿠바스의 사후 회고록 (마샤두 드 아시스, 1~160장)")
            print("  [3] 오스 마이아스 (에사 드 케이로스, 1~18장)")
            print("  [4] 위 3종 전체 한꺼번에 받기\n")
            choice = input("번호 선택 [Enter=4]: ").strip() or "4"
            mapping = {
                "1": "casmurro",
                "2": "brascubas",
                "3": "osmaias",
                "4": "all",
            }
            target = mapping.get(choice)
            if not target:
                print("올바른 번호를 입력하세요.")
                return
            if target != "all":
                max_ch = WORKS[target]["max_ch"]
                raw = input(f"장 번호 (예: 1-20 / 전체: all) [Enter=all]: ").strip() or "all"
                chapters = parse_volumes(raw, max_ch)

        if target == "all":
            for key in ("casmurro", "brascubas", "osmaias"):
                try:
                    build_work(key, list(range(1, WORKS[key]["max_ch"] + 1)), args.out_dir, args.user_agent)
                except Exception as exc:
                    print(f"[오류] {WORKS[key]['title']} 수집 실패: {exc}")
                    traceback.print_exc()
        else:
            max_ch = WORKS[target]["max_ch"]
            chs = sorted(set(v for v in (chapters or list(range(1, max_ch + 1))) if 1 <= v <= max_ch))
            build_work(target, chs, args.out_dir, args.user_agent)
    except Exception:
        print("\n[오류 발생]")
        traceback.print_exc()
    finally:
        if interactive:
            input("\n작업이 끝났습니다. 창을 닫으려면 Enter를 누르세요...")


if __name__ == "__main__":
    main()