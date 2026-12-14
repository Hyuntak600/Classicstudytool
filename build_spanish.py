#!/usr/bin/env python3
"""
위키문헌(es.wikisource.org, CC BY-SA 4.0 / Public Domain) 및
프로젝트 구텐베르크(gutenberg.org, Public Domain) 고전 스페인어 본문 수집 ->
서재(Seojae) raw 챕터 데이터(data-lines*.js) 통합 생성 스크립트.

지원 작품 (shell.html 옆에 두고 더블클릭 또는 CLI 실행):
  - lazarillo : 《라사리요 데 토르메스의 생애(El Lazarillo de Tormes)》 서문 + 1~7장
                -> data/spanish/lazarillo/data-linesLazarillo0~7.js
  - celestina : 《라 셀레스티나(La Celestina, 1913)》 1~21막
                -> data/spanish/celestina/data-linesCelestina1~21.js
  - quijote   : 《돈 키호테(Don Quijote, 1905)》 1부 1~52장
                -> data/spanish/quijote/data-linesQuijote1~52.js
  - quijote2  : 《돈 키호테(Don Quijote, 구텐베르크 #2000)》 2부 1~74장
                -> data/spanish/quijote/data-linesQuijote53~126.js
  - all       : 위 전체 일괄 생성
"""

import argparse
import json
import re
import ssl
import sys
import time
import traceback
import urllib.error
import urllib.parse
import urllib.request
from html.parser import HTMLParser
from pathlib import Path

API_URL = "https://es.wikisource.org/w/api.php"
GUTENBERG_QUIJOTE_URL = "https://www.gutenberg.org/ebooks/2000.txt.utf-8"
DEFAULT_USER_AGENT = "SeojaeSpanishBuilder/1.1 (https://es.wikisource.org; contact@example.com)"
BASE_DIR = Path(__file__).resolve().parent
SPANISH_DIR = BASE_DIR / "data" / "spanish"

SENTENCE_END_RE = re.compile(r"([.!?…]+[»”’\"')]*)(?=\s+|$)")
WHITESPACE_RE = re.compile(r"\s+")
ROMAN_MAP = {"I": 1, "V": 5, "X": 10, "L": 50, "C": 100, "D": 500, "M": 1000}
QUIJOTE_CHAPTER_RE = re.compile(
    r"^\s*Cap[íi]tulo\s+(primero|[IVXLCDM]+)(?:\.(?:\s+.*)?|\s*)$",
    re.IGNORECASE | re.MULTILINE,
)

LAZARILLO_PAGES = [
    (0, "El Lazarillo de Tormes/Prólogo", "서문"),
    (1, "El Lazarillo de Tormes/Tratado primero", "1장"),
    (2, "El Lazarillo de Tormes/Tratado segundo", "2장"),
    (3, "El Lazarillo de Tormes/Tratado tercero", "3장"),
    (4, "El Lazarillo de Tormes/Tratado cuarto", "4장"),
    (5, "El Lazarillo de Tormes/Tratado quinto", "5장"),
    (6, "El Lazarillo de Tormes/Tratado sexto", "6장"),
    (7, "El Lazarillo de Tormes/Tratado séptimo", "7장"),
]

CELESTINA_PAGES = [
    (1, "La Celestina (1913)/Aucto primero"),
    (2, "La Celestina (1913)/El segundo aucto"),
    (3, "La Celestina (1913)/El tercer aucto"),
    (4, "La Celestina (1913)/El aucto quarto"),
    (5, "La Celestina (1913)/El aucto quinto"),
    (6, "La Celestina (1913)/El aucto sesto"),
    (7, "La Celestina (1913)/El sétimo aucto"),
    (8, "La Celestina (1913)/El octavo aucto"),
    (9, "La Celestina (1913)/El aucto noveno"),
    (10, "La Celestina (1913)/El décimo aucto"),
    (11, "La Celestina (1913)/El aucto onzeno"),
    (12, "La Celestina (1913)/El aucto dozeno"),
    (13, "La Celestina (1913)/Aucto trezeno"),
    (14, "La Celestina (1913)/Aucto quatorzeno"),
    (15, "La Celestina (1913)/Aucto dézimoquinto"),
    (16, "La Celestina (1913)/Aucto décimo sesto"),
    (17, "La Celestina (1913)/Aucto décimo séptimo"),
    (18, "La Celestina (1913)/Aucto décimo octavo"),
    (19, "La Celestina (1913)/Aucto décimonono"),
    (20, "La Celestina (1913)/El veyteno aucto"),
    (21, "La Celestina (1913)/Veynte e un aucto"),
]

VOID_TAGS = {"br", "hr", "img", "input", "meta", "link", "wbr"}


def int_to_roman(n: int) -> str:
    val = [1000, 900, 500, 400, 100, 90, 50, 40, 10, 9, 5, 4, 1]
    sym = ["M", "CM", "D", "CD", "C", "XC", "L", "XL", "X", "IX", "V", "IV", "I"]
    res = []
    for v, s in zip(val, sym):
        while n >= v:
            res.append(s)
            n -= v
    return "".join(res)


def roman_to_int(token: str) -> int | None:
    s = token.strip().upper()
    if s == "PRIMERO":
        return 1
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


class SpanishWikisourceParser(HTMLParser):
    """스페인어 위키문헌 HTML에서 각주·헤더·목차를 제외하고 본문 단락(<p>, <dd>)을 추출한다."""

    SKIP_CLASSES = (
        "mw-editsection",
        "mw-references-wrap",
        "references",
        "reference",
        "notice",
        "metadata",
        "header_notes",
        "ws-noexport",
        "navbox",
        "toc",
        "noprint",
        "pie_obra",
        "cabecera",
    )

    def __init__(self, stop_headings: tuple[str, ...] = ("Notas", "Referencias", "Véase también")):
        super().__init__(convert_charrefs=True)
        self.stop_headings = tuple(k.lower() for k in stop_headings)
        self.paragraphs: list[str] = []

        self._skip_stack: list[str] = []
        self._in_heading = False
        self._heading_buf: list[str] = []
        self._block_tag: str | None = None
        self._block_buf: list[str] = []
        self._stop_parsing = False

    def handle_starttag(self, tag, attrs):
        if self._stop_parsing:
            return
        if tag == "br":
            if self._block_tag is not None and not self._skip_stack:
                self._block_buf.append(" ")
            return
        if tag in VOID_TAGS:
            return

        attr_map = dict(attrs)
        cls = attr_map.get("class", "")
        el_id = attr_map.get("id", "")

        if self._skip_stack:
            self._skip_stack.append(tag)
            return

        if (
            tag in ("sup", "table", "style", "script", "ul", "ol")
            or el_id == "toc"
            or any(c in cls for c in self.SKIP_CLASSES)
        ):
            self._skip_stack.append(tag)
            return

        if tag in ("h1", "h2", "h3", "h4", "h5", "h6"):
            self._in_heading = True
            self._heading_buf = []
            return

        if tag in ("p", "dd") and self._block_tag is None:
            self._block_tag = tag
            self._block_buf = []

    def handle_endtag(self, tag):
        if self._stop_parsing or tag in VOID_TAGS:
            return

        if self._skip_stack:
            if tag == self._skip_stack[-1]:
                self._skip_stack.pop()
            elif tag in self._skip_stack:
                while self._skip_stack and self._skip_stack[-1] != tag:
                    self._skip_stack.pop()
                if self._skip_stack:
                    self._skip_stack.pop()
            return

        if tag in ("h1", "h2", "h3", "h4", "h5", "h6") and self._in_heading:
            heading_text = "".join(self._heading_buf).replace("[editar]", "").replace("editar", "").strip().lower()
            self._in_heading = False
            if any(k in heading_text for k in self.stop_headings):
                self._stop_parsing = True
            return

        if tag == self._block_tag:
            raw = "".join(self._block_buf).replace("[editar]", "")
            text = WHITESPACE_RE.sub(" ", raw).strip()
            if text:
                self.paragraphs.append(text)
            self._block_tag = None
            self._block_buf = []

    def handle_data(self, data):
        if self._stop_parsing or self._skip_stack:
            return
        if self._in_heading:
            self._heading_buf.append(data)
        elif self._block_tag is not None:
            self._block_buf.append(data)


def fetch_page_html(candidates: list[str], user_agent: str) -> str:
    last_err = None
    for page_title in candidates:
        params = urllib.parse.urlencode({
            "action": "parse",
            "page": page_title,
            "prop": "text",
            "redirects": "1",
            "format": "json",
        })
        url = f"{API_URL}?{params}"
        for attempt in range(4):
            req = urllib.request.Request(url, headers={"User-Agent": user_agent})
            try:
                with urllib.request.urlopen(req, timeout=30) as resp:
                    data = json.loads(resp.read().decode("utf-8"))
                if "error" not in data:
                    return data["parse"]["text"]["*"]
                last_err = data["error"].get("info", data["error"])
                break
            except urllib.error.HTTPError as err:
                last_err = err
                if err.code in (429, 503) and attempt < 3:
                    retry_after = err.headers.get("Retry-After") if err.headers else None
                    wait_sec = int(retry_after) if (retry_after and retry_after.isdigit()) else 5 * (attempt + 1)
                    print(f"[대기] 요청 제한(HTTP {err.code}) - {wait_sec}초 후 재시도...")
                    time.sleep(wait_sec)
                    continue
                raise
    raise RuntimeError(f"API 오류 ({candidates[0]}): {last_err}")


def fetch_text_url(url: str, user_agent: str) -> str:
    urls = [url, "https://www.gutenberg.org/cache/epub/2000/pg2000.txt"]
    last_err = None
    for target_url in urls:
        req = urllib.request.Request(target_url, headers={"User-Agent": user_agent})
        for ctx in (None, ssl._create_unverified_context()):
            try:
                with urllib.request.urlopen(req, timeout=60, context=ctx) as resp:
                    return resp.read().decode("utf-8-sig")
            except urllib.error.URLError as err:
                last_err = err
                if ctx is None and isinstance(err.reason, ssl.SSLCertVerificationError):
                    print("[안내] SSL 인증서 검증 오류 - 우회 모드로 재시도합니다...")
                    continue
                break
    raise RuntimeError(f"다운로드 실패 ({url}): {last_err}")


def split_spanish_sentences(paragraphs: list[str]) -> list[str]:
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


def tokenize_spanish_sentence(sentence: str) -> list[dict]:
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
            "words": tokenize_spanish_sentence(sent),
            "plain": True,
        }
        comma = "," if idx < len(sentences) else ""
        lines.append(json.dumps(row, ensure_ascii=False, separators=(",", ":")) + comma)
    lines.append("];")
    out_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return out_path


def parse_quijote_part2_text(full_text: str) -> dict[int, list[str]]:
    """구텐베르크 #2000 원문에서 상표 머리말/꼬리말 및 목차를 제거하고 2부 1~74장 단락을 추출한다."""
    start_m = re.search(r"\*\*\*\s*START OF (?:THE|THIS) PROJECT GUTENBERG EBOOK.*?\*\*\*", full_text)
    end_m = re.search(r"\*\*\*\s*END OF (?:THE|THIS) PROJECT GUTENBERG EBOOK.*", full_text)
    body = full_text[start_m.end():end_m.start()] if (start_m and end_m) else full_text

    part2_marker = re.compile(
        r"^\s*Segunda\s+parte\s+del\s+ingenioso\s+caballero\s+don\s+Quijote\s+de\s+la\s+Mancha\s*$",
        re.IGNORECASE | re.MULTILINE,
    )
    matches = list(part2_marker.finditer(body))
    if not matches:
        part2_marker = re.compile(r"Segunda\s+parte\s+del\s+ingenioso\s+caballero\s+don\s+Quijote", re.IGNORECASE)
        matches = list(part2_marker.finditer(body))
    if not matches:
        raise RuntimeError("구텐베르크 원문에서 2부 시작 표지를 찾지 못했습니다.")

    # 목차(문서 최상단)와 말미 언급을 피하고 본문 2부 시작점(LXXIV가 뒤에 나오는 위치)을 선택
    part2_start = matches[-1].start()
    for m in reversed(matches):
        tail = body[m.start():]
        if re.search(r"^\s*Cap[íi]tulo\s+LXXIV\b", tail, re.IGNORECASE | re.MULTILINE):
            part2_start = m.start()
            break
    part2_body = body[part2_start:]

    chapter_matches = list(QUIJOTE_CHAPTER_RE.finditer(part2_body))
    chapters: dict[int, list[str]] = {}
    for idx, m in enumerate(chapter_matches):
        ch_num = roman_to_int(m.group(1))
        if ch_num is None or not (1 <= ch_num <= 74):
            continue
        start = m.end()
        end = chapter_matches[idx + 1].start() if idx + 1 < len(chapter_matches) else len(part2_body)
        chunk = part2_body[start:end].strip()
        paras = [WHITESPACE_RE.sub(" ", p).strip() for p in re.split(r"\r?\n\s*\r?\n", chunk) if p.strip()]
        if paras and ch_num not in chapters:
            chapters[ch_num] = paras
    return chapters


def build_lazarillo(out_base: Path, user_agent: str, delay: float):
    out_dir = out_base / "lazarillo"
    for i, (num, page_title, label) in enumerate(LAZARILLO_PAGES):
        try:
            html_text = fetch_page_html([page_title], user_agent)
            parser = SpanishWikisourceParser()
            parser.feed(html_text)
            parser.close()
            sents = split_spanish_sentences(parser.paragraphs)
            ref_prefix = "라사리요 서문" if num == 0 else f"라사리요 {num}장"
            path = write_chapter_js(out_dir, f"data-linesLazarillo{num}", ref_prefix, sents)
            print(f"[완료] 라사리요 ({label}) -> {path.name} ({len(sents)}문장)")
        except Exception as exc:
            print(f"[실패] 라사리요 ({label}): {exc}")
        if i + 1 < len(LAZARILLO_PAGES) and delay > 0:
            time.sleep(delay)


def build_celestina(acts: list[int], out_base: Path, user_agent: str, delay: float):
    out_dir = out_base / "celestina"
    act_map = dict(CELESTINA_PAGES)
    for i, act in enumerate(acts):
        page_title = act_map[act]
        try:
            html_text = fetch_page_html([page_title], user_agent)
            parser = SpanishWikisourceParser()
            parser.feed(html_text)
            parser.close()
            sents = split_spanish_sentences(parser.paragraphs)
            path = write_chapter_js(out_dir, f"data-linesCelestina{act}", f"셀레스티나 {act}막", sents)
            print(f"[완료] 라 셀레스티나 {act:02d}막 -> {path.name} ({len(sents)}문장)")
        except Exception as exc:
            print(f"[실패] 라 셀레스티나 {act:02d}막: {exc}")
        if i + 1 < len(acts) and delay > 0:
            time.sleep(delay)


def build_quijote(chapters: list[int], out_base: Path, user_agent: str, delay: float):
    out_dir = out_base / "quijote"
    for i, ch in enumerate(chapters):
        roman = int_to_roman(ch)
        candidates = [
            f"El ingenioso hidalgo Don Quijote de la Mancha (1905)/Tomo I/Capítulo {roman}",
            f"El ingenioso hidalgo Don Quijote de la Mancha (1905)/Tomo I/Capitulo {roman}",
        ]
        try:
            html_text = fetch_page_html(candidates, user_agent)
            parser = SpanishWikisourceParser()
            parser.feed(html_text)
            parser.close()
            sents = split_spanish_sentences(parser.paragraphs)
            path = write_chapter_js(out_dir, f"data-linesQuijote{ch}", f"돈키호테 1부 {ch}장", sents)
            print(f"[완료] 돈키호테 1부 {ch:02d}장 ({roman}) -> {path.name} ({len(sents)}문장)")
        except Exception as exc:
            print(f"[실패] 돈키호테 1부 {ch:02d}장: {exc}")
        if i + 1 < len(chapters) and delay > 0:
            time.sleep(delay)


def build_quijote2(chapters: list[int], out_base: Path, user_agent: str):
    print("[다운로드] 구텐베르크 #2000 원문 불러오는 중...")
    full_text = fetch_text_url(GUTENBERG_QUIJOTE_URL, user_agent)
    parsed = parse_quijote_part2_text(full_text)
    out_dir = out_base / "quijote"
    for ch in chapters:
        try:
            paras = parsed.get(ch, [])
            sents = split_spanish_sentences(paras)
            file_num = 52 + ch
            path = write_chapter_js(out_dir, f"data-linesQuijote{file_num}", f"돈키호테 2부 {ch}장", sents)
            print(f"[완료] 돈키호테 2부 {ch:02d}장 -> {path.name} ({len(sents)}문장)")
        except Exception as exc:
            print(f"[실패] 돈키호테 2부 {ch:02d}장: {exc}")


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
    ap = argparse.ArgumentParser(description="스페인어 위키문헌/구텐베르크 -> 서재 data-lines*.js 생성기")
    ap.add_argument(
        "target",
        nargs="?",
        choices=["lazarillo", "celestina", "quijote", "quijote2", "all"],
        help="수집할 작품 (all = 전체)",
    )
    ap.add_argument("chapters", nargs="*", type=int, help="장/막 번호 (예: 1 2 3)")
    ap.add_argument("--out-dir", type=Path, default=SPANISH_DIR, help="스페인어 데이터 기준 폴더")
    ap.add_argument("--delay", type=float, default=1.0, help="위키문헌 요청 간 대기 시간(초, 기본: 1.0)")
    ap.add_argument("--user-agent", default=DEFAULT_USER_AGENT)
    args = ap.parse_args()

    interactive = len(sys.argv) == 1
    target = args.target
    chapters = args.chapters

    try:
        if interactive:
            print("=== 서재 고전 스페인어 데이터 생성기 ===")
            print(f"저장 기준 폴더: {args.out_dir}\n")
            print("  [1] 라사리요 데 토르메스의 생애 (서문 + 1~7장 전체)")
            print("  [2] 라 셀레스티나 (1913년판, 1~21막 선택)")
            print("  [3] 돈 키호테 1부 (위키문헌 1905년판, 1~52장 선택)")
            print("  [4] 돈 키호테 2부 (구텐베르크 #2000 직결, 1~74장 -> quijote/data-linesQuijote53~126.js)")
            print("  [5] 위 전체 한꺼번에 받기\n")
            choice = input("번호 선택 [Enter=1]: ").strip() or "1"
            mapping = {
                "1": "lazarillo",
                "2": "celestina",
                "3": "quijote",
                "4": "quijote2",
                "5": "all",
            }
            target = mapping.get(choice)
            if not target:
                print("올바른 번호를 입력하세요.")
                return
            if target == "celestina":
                raw = input("라 셀레스티나 막 번호 (예: 1-5 / 전체: all) [Enter=all]: ").strip() or "all"
                chapters = parse_volumes(raw, 21)
            elif target == "quijote":
                raw = input("돈 키호테 1부 장 번호 (예: 1-10 / 전체: all) [Enter=all]: ").strip() or "all"
                chapters = parse_volumes(raw, 52)
            elif target == "quijote2":
                raw = input("돈 키호테 2부 장 번호 (예: 1-10 / 전체: all) [Enter=all]: ").strip() or "all"
                chapters = parse_volumes(raw, 74)

        if target == "lazarillo":
            build_lazarillo(args.out_dir, args.user_agent, args.delay)
        elif target == "celestina":
            acts = sorted(set(v for v in (chapters or list(range(1, 22))) if 1 <= v <= 21))
            build_celestina(acts, args.out_dir, args.user_agent, args.delay)
        elif target == "quijote":
            chs = sorted(set(v for v in (chapters or list(range(1, 53))) if 1 <= v <= 52))
            build_quijote(chs, args.out_dir, args.user_agent, args.delay)
        elif target == "quijote2":
            chs2 = sorted(set(v for v in (chapters or list(range(1, 75))) if 1 <= v <= 74))
            build_quijote2(chs2, args.out_dir, args.user_agent)
        elif target == "all":
            build_lazarillo(args.out_dir, args.user_agent, args.delay)
            build_celestina(list(range(1, 22)), args.out_dir, args.user_agent, args.delay)
            build_quijote(list(range(1, 53)), args.out_dir, args.user_agent, args.delay)
            build_quijote2(list(range(1, 75)), args.out_dir, args.user_agent)
    except Exception:
        print("\n[오류 발생]")
        traceback.print_exc()
    finally:
        if interactive:
            input("\n작업이 끝났습니다. 창을 닫으려면 Enter를 누르세요...")


if __name__ == "__main__":
    main()