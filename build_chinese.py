#!/usr/bin/env python3
"""
위키문헌(zh.wikisource.org, CC BY-SA 4.0 / Public Domain) 한문 고전 본문 수집 및
서재(Seojae) raw 챕터 데이터(data-lines*.js) 통합 생성 스크립트.

지원 작품 (shell.html 옆에 두고 더블클릭 또는 CLI 실행):
  - sunzi         : 《손자병법(孫子兵法)》 13편 -> data/hanmun/sunzi/data-linesSunzi1~13.js
  - lunyu         : 《논어(論語)》 20편 -> data/hanmun/lunyu/data-linesLunyu1~20.js
  - mengzi        : 《맹자(孟子)》 14편 -> data/hanmun/mengzi/data-linesMengzi1~14.js
  - daodejing     : 《도덕경(道德經, 王弼本)》 81장 -> data/hanmun/daodejing/data-linesDaodejing1~81.js
  - houhanshu     : 《후한서(後漢書)》 1~90권 -> data/hanmun/houhanshu/data-linesHouhanshu1~90.js
  - xihanyanyi    : 《서한연의(초한지)》 1~101회 -> data/hanmun/xihanyanyi/data-linesXihanyanyi1~101.js
  - samguksagi    : 《삼국사기(三國史記)》 1~50권 -> data/hanmun/samguksagi/data-linesSamguksagi1~50.js
  - samgukyusa    : 《삼국유사(三國遺事)》 1~5권 -> data/hanmun/samgukyusa/data-linesSamgukyusa1~5.js
  - jingbirok     : 《징비록(懲毖錄)》 1~16권 -> data/hanmun/jingbirok/data-linesJingbirok1~16.js
  - hunminjeongeum: 《훈민정음(訓民正音)》 해례본 8편 -> data/hanmun/hunminjeongeum/data-linesHunminjeongeum1~8.js
  - core4         : 손자병법 + 논어 + 맹자 + 도덕경 일괄 생성
"""

import argparse
import json
import re
import sys
import time
import traceback
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from html.parser import HTMLParser
from pathlib import Path

API_URL = "https://zh.wikisource.org/w/api.php"
DEFAULT_USER_AGENT = "SeojaeDataBuilder/1.5 (https://zh.wikisource.org; contact@example.com)"
BASE_DIR = Path(__file__).resolve().parent
HANMUN_DIR = BASE_DIR / "data" / "hanmun"
CHINESE_DIR = HANMUN_DIR if HANMUN_DIR.exists() or not (BASE_DIR / "data" / "chinese").exists() else (BASE_DIR / "data" / "chinese")

SENTENCE_END_RE = re.compile(r"([。！？][」』》〉）\]\"'’”]*)")
PUNCT_CHARS = set("，、；：。！？「」『』《》〈〉（）()[]\"'’”‘“·—…．.︰﹔")
OPENING_QUOTES = set("「『《〈（([‘“")
INLINE_NOTE_RE = re.compile(r"〈[^〉]*〉")
# 위키문헌 화면에서 딸려 오는 것들: 각주 번호 [一], 주석본 링크(註疏·註釋版), 후한서 이현 주석 문단(注[一]… / 注)
FOOTNOTE_MARK_RE = re.compile(r"[\[［][一二三四五六七八九十百零]+[\]］]")
NAV_ARTIFACTS = {"註疏", "註釋版", "注釋版", "注疏", "注"}
COMMENTARY_PARA_RE = re.compile(r"^注\s*[\[［]")
LUNYU_NUM_PREFIX_RE = re.compile(r"^[一二三四五六七八九十百零]+之[一二三四五六七八九十百零]+\s*")

SUNZI_CHAPTERS = [
    (1, "始計第一"),
    (2, "作戰第二"),
    (3, "謀攻第三"),
    (4, "軍形第四"),
    (5, "兵勢第五"),
    (6, "虛實第六"),
    (7, "軍爭第七"),
    (8, "九變第八"),
    (9, "行軍第九"),
    (10, "地形第十"),
    (11, "九地第十一"),
    (12, "火攻第十二"),
    (13, "用間第十三"),
]

LUNYU_CHAPTERS = [
    (1, ["論語/學而第一"]),
    (2, ["論語/爲政第二", "論語/為政第二"]),
    (3, ["論語/八佾第三"]),
    (4, ["論語/里仁第四"]),
    (5, ["論語/公冶長第五"]),
    (6, ["論語/雍也第六"]),
    (7, ["論語/述而第七"]),
    (8, ["論語/泰伯第八"]),
    (9, ["論語/子罕第九"]),
    (10, ["論語/鄉黨第十"]),
    (11, ["論語/先進第十一"]),
    (12, ["論語/顏淵第十二"]),
    (13, ["論語/子路第十三"]),
    (14, ["論語/憲問第十四"]),
    (15, ["論語/衞靈公第十五", "論語/衛靈公第十五"]),
    (16, ["論語/季氏第十六"]),
    (17, ["論語/陽貨第十七"]),
    (18, ["論語/微子第十八"]),
    (19, ["論語/子張第十九"]),
    (20, ["論語/堯曰第二十"]),
]

MENGZI_CHAPTERS = [
    (1, ["孟子/梁惠王上"]),
    (2, ["孟子/梁惠王下"]),
    (3, ["孟子/公孫丑上"]),
    (4, ["孟子/公孫丑下"]),
    (5, ["孟子/滕文公上"]),
    (6, ["孟子/滕文公下"]),
    (7, ["孟子/離婁上"]),
    (8, ["孟子/離婁下"]),
    (9, ["孟子/萬章上"]),
    (10, ["孟子/萬章下"]),
    (11, ["孟子/告子上"]),
    (12, ["孟子/告子下"]),
    (13, ["孟子/盡心上"]),
    (14, ["孟子/盡心下"]),
]

HUNMIN_SECTIONS = [
    (1, "例義", ("訓民正音",)),
    (2, "制字解", ("制字解",)),
    (3, "初聲解", ("初聲解",)),
    (4, "中聲解", ("中聲解",)),
    (5, "終聲解", ("終聲解",)),
    (6, "合字解", ("合字解",)),
    (7, "用字例", ("用字例",)),
    (8, "鄭麟趾序", ("序",)),
]

HOUHANSU_SPLIT_VOLS = {1, 10, 28, 30, 40, 60, 74, 79, 80, 82}

CHINESE_NUMS = {
    "一": 1, "二": 2, "三": 3, "四": 4, "五": 5,
    "六": 6, "七": 7, "八": 8, "九": 9, "十": 10,
}
INT_TO_CHINESE = {v: k for k, v in CHINESE_NUMS.items()}

VOID_TAGS = {"br", "hr", "img", "input", "meta", "link", "wbr"}


def is_hangul_choseong(ch: str) -> bool:
    cp = ord(ch)
    return (0x1100 <= cp <= 0x115F) or (0xA960 <= cp <= 0xA97F)


def is_hangul_jungseong(ch: str) -> bool:
    cp = ord(ch)
    return (0x1160 <= cp <= 0x11A7) or (0xD7B0 <= cp <= 0xD7C6)


def is_hangul_jongseong(ch: str) -> bool:
    cp = ord(ch)
    return (0x11A8 <= cp <= 0x11FF) or (0xD7CB <= cp <= 0xD7FB)


def is_hangul_syllable_unit(unit: str) -> bool:
    if not unit:
        return False
    cp = ord(unit[0])
    if 0xAC00 <= cp <= 0xD7A3:
        return True
    return len(unit) >= 2 and is_hangul_choseong(unit[0]) and is_hangul_jungseong(unit[1])


def iter_graphemes(text: str) -> list[str]:
    """옛한글 첫가끝(NFD) 자모 조합과 방점(〮, 〯)을 한 글자 단위로 묶어 반환한다."""
    units: list[str] = []
    i = 0
    n = len(text)
    while i < n:
        ch = text[i]
        if is_hangul_choseong(ch) and i + 1 < n and is_hangul_jungseong(text[i + 1]):
            buf = [ch, text[i + 1]]
            i += 2
            while i < n and is_hangul_jongseong(text[i]):
                buf.append(text[i])
                i += 1
            while i < n and (ord(text[i]) in (0x302E, 0x302F) or unicodedata.combining(text[i]) > 0):
                buf.append(text[i])
                i += 1
            units.append("".join(buf))
            continue

        buf = [ch]
        i += 1
        while i < n and (ord(text[i]) in (0x302E, 0x302F) or unicodedata.combining(text[i]) > 0):
            buf.append(text[i])
            i += 1
        units.append("".join(buf))
    return units


def int_to_chinese(n: int) -> str:
    """1~99 정수를 한자 숫자('一'~'九十九')로 변환한다."""
    if n <= 10:
        return INT_TO_CHINESE[n]
    tens, ones = divmod(n, 10)
    tens_str = "" if tens == 1 else INT_TO_CHINESE[tens]
    ones_str = INT_TO_CHINESE[ones] if ones else ""
    return f"{tens_str}十{ones_str}"


def chinese_chapter_to_int(text: str) -> int | None:
    """'一章' / '第一章' ~ '八十一章' -> 1 ~ 81."""
    s = text.replace("第", "").replace("章", "").strip()
    if not s:
        return None
    if s in CHINESE_NUMS:
        return CHINESE_NUMS[s]
    if "十" in s:
        parts = s.split("十", 1)
        tens = CHINESE_NUMS.get(parts[0], 1) if parts[0] else 1
        ones = CHINESE_NUMS.get(parts[1], 0) if parts[1] else 0
        return tens * 10 + ones
    return None


class WikisourceSectionParser(HTMLParser):
    """위키문헌 HTML을 소제목(heading) 단위로 묶어 본문 단락(<p>, <dd>, 필요 시 <li>)을 추출한다."""

    SKIP_CLASSES = (
        "mw-editsection",
        "mw-references-wrap",
        "references",
        "notice",
        "metadata",
        "header_notes",
        "ws-noexport",
        "navbox",
        "toc",
        "noprint",
    )

    def __init__(self, include_li: bool = False, stop_headings: tuple[str, ...] = ()):
        super().__init__(convert_charrefs=True)
        self.include_li = include_li
        self.stop_headings = stop_headings
        self.sections: list[tuple[str, list[str]]] = []
        self._current_heading = ""
        self._current_paragraphs: list[str] = []

        self._skip_stack: list[str] = []
        self._in_heading = False
        self._heading_buf: list[str] = []
        self._block_tag: str | None = None
        self._block_buf: list[str] = []
        self._stop_parsing = False

    def _flush_section(self):
        if self._current_paragraphs or self._current_heading:
            self.sections.append((self._current_heading, self._current_paragraphs))
        self._current_paragraphs = []

    def handle_starttag(self, tag, attrs):
        if self._stop_parsing or tag in VOID_TAGS:
            return
        attr_map = dict(attrs)
        cls = attr_map.get("class", "")
        el_id = attr_map.get("id", "")

        if self._skip_stack:
            self._skip_stack.append(tag)
            return

        if (
            tag in ("sup", "table", "style", "script")
            or (tag in ("ul", "ol") and not self.include_li)
            or el_id == "toc"
            or any(c in cls for c in self.SKIP_CLASSES)
        ):
            self._skip_stack.append(tag)
            return

        if tag in ("h1", "h2", "h3", "h4", "h5", "h6"):
            self._in_heading = True
            self._heading_buf = []
            return

        target_tags = ("p", "dd", "li") if self.include_li else ("p", "dd")
        if tag in target_tags and self._block_tag is None:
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
            heading_text = "".join(self._heading_buf).replace("編輯", "").strip()
            self._in_heading = False
            if any(k in heading_text for k in self.stop_headings):
                self._flush_section()
                self._stop_parsing = True
                return
            self._flush_section()
            self._current_heading = heading_text
            return

        if tag == self._block_tag:
            text = "".join(self._block_buf).replace("編輯", "").strip()
            if text:
                self._current_paragraphs.append(text)
            self._block_tag = None
            self._block_buf = []

    def handle_data(self, data):
        if self._stop_parsing or self._skip_stack:
            return
        if self._in_heading:
            self._heading_buf.append(data)
        elif self._block_tag is not None:
            self._block_buf.append(data)

    def close(self):
        super().close()
        if not self._stop_parsing:
            self._flush_section()


def fetch_page_html(candidates: list[str], user_agent: str) -> str:
    last_err = None
    for page_title in candidates:
        params = urllib.parse.urlencode({
            "action": "parse",
            "page": page_title,
            "prop": "text",
            "variant": "zh-hant",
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


def clean_paragraph(text: str, strip_lunyu_prefix: bool = False) -> str:
    if COMMENTARY_PARA_RE.match(text.strip()):
        return ""
    cleaned = INLINE_NOTE_RE.sub("", text)
    cleaned = FOOTNOTE_MARK_RE.sub("", cleaned)
    cleaned = re.sub(r"^〈[^〉]*$", "", cleaned)
    if strip_lunyu_prefix:
        cleaned = LUNYU_NUM_PREFIX_RE.sub("", cleaned)
    cleaned = re.sub(r"\s+", "", cleaned)
    if cleaned in NAV_ARTIFACTS:
        return ""
    return cleaned.strip()


def split_sentences(paragraphs: list[str], strip_lunyu_prefix: bool = False) -> list[str]:
    sentences = []
    for p in paragraphs:
        clean = clean_paragraph(p, strip_lunyu_prefix=strip_lunyu_prefix)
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
            chunk = chunk.strip()
            if chunk and chunk not in NAV_ARTIFACTS and any(ch not in PUNCT_CHARS for ch in chunk):
                sentences.append(chunk)
    return sentences


def tokenize_sentence(sentence: str, group_hangul_words: bool = False) -> list[dict]:
    tokens: list[dict] = []
    pending_prefix = ""
    prev_was_hangul_syllable = False
    for unit in iter_graphemes(sentence):
        if unit in PUNCT_CHARS:
            prev_was_hangul_syllable = False
            if unit in OPENING_QUOTES and not tokens:
                pending_prefix += unit
            elif tokens:
                tokens[-1]["g"] += unit
            else:
                pending_prefix += unit
        else:
            is_syll = is_hangul_syllable_unit(unit)
            if group_hangul_words and is_syll and prev_was_hangul_syllable and not pending_prefix and tokens:
                tokens[-1]["g"] += unit
            else:
                tokens.append({"g": pending_prefix + unit})
                pending_prefix = ""
            prev_was_hangul_syllable = is_syll
    if pending_prefix:
        if tokens:
            tokens[-1]["g"] += pending_prefix
        else:
            tokens.append({"g": pending_prefix})
    return tokens


def write_chapter_js(
    out_dir: Path,
    key: str,
    ref_prefix: str,
    sentences: list[str],
    group_hangul_words: bool = False,
) -> Path:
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
            "words": tokenize_sentence(sent, group_hangul_words=group_hangul_words),
            "plain": True,
        }
        comma = "," if idx < len(sentences) else ""
        lines.append(json.dumps(row, ensure_ascii=False, separators=(",", ":")) + comma)
    lines.append("];")
    out_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return out_path


def build_sunzi(out_base: Path, user_agent: str):
    html_text = fetch_page_html(["孫子兵法"], user_agent)
    parser = WikisourceSectionParser(include_li=False, stop_headings=("答話", "校勘記", "注釋"))
    parser.feed(html_text)
    parser.close()

    heading_map = {title: paras for _, title in SUNZI_CHAPTERS for h, paras in parser.sections if title in h}
    out_dir = out_base / "sunzi"
    for num, title in SUNZI_CHAPTERS:
        try:
            paras = heading_map.get(title, [])
            sents = split_sentences(paras)
            path = write_chapter_js(out_dir, f"data-linesSunzi{num}", f"손자병법 {num}편", sents)
            print(f"[완료] 손자병법 {num}편 ({title}) -> {path.name} ({len(sents)}문장)")
        except Exception as exc:
            print(f"[실패] 손자병법 {num}편: {exc}")


def build_daodejing(out_base: Path, user_agent: str):
    html_text = fetch_page_html(["道德經 (王弼本)", "道德經(王弼本)", "道德經/王弼本"], user_agent)
    parser = WikisourceSectionParser(
        include_li=False,
        stop_headings=("跋", "經典釋文", "注釋", "校勘記"),
    )
    parser.feed(html_text)
    parser.close()

    out_dir = out_base / "daodejing"
    chapters: dict[int, list[str]] = {}
    for heading, paras in parser.sections:
        ch_num = chinese_chapter_to_int(heading)
        if ch_num is not None and 1 <= ch_num <= 81 and paras:
            chapters[ch_num] = paras

    for num in range(1, 82):
        try:
            paras = chapters.get(num, [])
            sents = split_sentences(paras)
            path = write_chapter_js(out_dir, f"data-linesDaodejing{num}", f"도덕경 {num}장", sents)
            print(f"[완료] 도덕경 {num}장 -> {path.name} ({len(sents)}문장)")
        except Exception as exc:
            print(f"[실패] 도덕경 {num}장: {exc}")


def build_lunyu(out_base: Path, user_agent: str, delay: float):
    out_dir = out_base / "lunyu"
    for i, (num, titles) in enumerate(LUNYU_CHAPTERS):
        try:
            html_text = fetch_page_html(titles, user_agent)
            parser = WikisourceSectionParser(include_li=True, stop_headings=("校勘記", "注釋"))
            parser.feed(html_text)
            parser.close()
            all_paras = [p for _, paras in parser.sections for p in paras]
            sents = split_sentences(all_paras, strip_lunyu_prefix=True)
            path = write_chapter_js(out_dir, f"data-linesLunyu{num}", f"논어 {num}편", sents)
            print(f"[완료] 논어 {num:02d}편 ({titles[0].split('/')[-1]}) -> {path.name} ({len(sents)}문장)")
        except Exception as exc:
            print(f"[실패] 논어 {num:02d}편: {exc}")
        if i + 1 < len(LUNYU_CHAPTERS) and delay > 0:
            time.sleep(delay)


def build_mengzi(out_base: Path, user_agent: str, delay: float):
    out_dir = out_base / "mengzi"
    for i, (num, titles) in enumerate(MENGZI_CHAPTERS):
        try:
            html_text = fetch_page_html(titles, user_agent)
            parser = WikisourceSectionParser(include_li=True, stop_headings=("校勘記", "注釋"))
            parser.feed(html_text)
            parser.close()
            all_paras = [p for _, paras in parser.sections for p in paras]
            sents = split_sentences(all_paras)
            path = write_chapter_js(out_dir, f"data-linesMengzi{num}", f"맹자 {num}편", sents)
            print(f"[완료] 맹자 {num:02d}편 ({titles[0].split('/')[-1]}) -> {path.name} ({len(sents)}문장)")
        except Exception as exc:
            print(f"[실패] 맹자 {num:02d}편: {exc}")
        if i + 1 < len(MENGZI_CHAPTERS) and delay > 0:
            time.sleep(delay)


def build_houhanshu(vols: list[int], out_base: Path, user_agent: str, delay: float):
    out_dir = out_base / "houhanshu"
    for i, vol in enumerate(vols):
        try:
            if vol in HOUHANSU_SPLIT_VOLS:
                pages = [[f"後漢書/卷{vol}上", f"後漢書/卷{vol:02d}上"], [f"後漢書/卷{vol}下", f"後漢書/卷{vol:02d}下"]]
            else:
                pages = [[f"後漢書/卷{vol}", f"後漢書/卷{vol:02d}"]]

            all_paras = []
            for candidates in pages:
                html_text = fetch_page_html(candidates, user_agent)
                parser = WikisourceSectionParser(include_li=False, stop_headings=("校勘記", "注釋"))
                parser.feed(html_text)
                parser.close()
                all_paras.extend(p for _, paras in parser.sections for p in paras)

            sents = split_sentences(all_paras)
            path = write_chapter_js(out_dir, f"data-linesHouhanshu{vol}", f"후한서 {vol}권", sents)
            print(f"[완료] 후한서 {vol:02d}권 -> {path.name} ({len(sents)}문장)")
        except Exception as exc:
            print(f"[실패] 후한서 {vol:02d}권: {exc}")
        if i + 1 < len(vols) and delay > 0:
            time.sleep(delay)


def build_xihanyanyi(episodes: list[int], out_base: Path, user_agent: str, delay: float):
    out_dir = out_base / "xihanyanyi"
    for i, ep in enumerate(episodes):
        try:
            html_text = fetch_page_html([f"西漢演義/{ep:03d}"], user_agent)
            parser = WikisourceSectionParser(include_li=False, stop_headings=("校勘記", "注釋"))
            parser.feed(html_text)
            parser.close()
            all_paras = [p for _, paras in parser.sections for p in paras]
            sents = split_sentences(all_paras)
            path = write_chapter_js(out_dir, f"data-linesXihanyanyi{ep}", f"서한연의 {ep}회", sents)
            print(f"[완료] 서한연의 {ep:03d}회 -> {path.name} ({len(sents)}문장)")
        except Exception as exc:
            print(f"[실패] 서한연의 {ep:03d}회: {exc}")
        if i + 1 < len(episodes) and delay > 0:
            time.sleep(delay)


def build_samguksagi(vols: list[int], out_base: Path, user_agent: str, delay: float):
    out_dir = out_base / "samguksagi"
    for i, vol in enumerate(vols):
        try:
            html_text = fetch_page_html([f"三國史記/卷{vol:02d}", f"三國史記/卷{vol}"], user_agent)
            parser = WikisourceSectionParser(include_li=False, stop_headings=("校勘記", "注釋"))
            parser.feed(html_text)
            parser.close()
            all_paras = [p for _, paras in parser.sections for p in paras]
            sents = split_sentences(all_paras)
            path = write_chapter_js(out_dir, f"data-linesSamguksagi{vol}", f"삼국사기 {vol}권", sents)
            print(f"[완료] 삼국사기 {vol:02d}권 -> {path.name} ({len(sents)}문장)")
        except Exception as exc:
            print(f"[실패] 삼국사기 {vol:02d}권: {exc}")
        if i + 1 < len(vols) and delay > 0:
            time.sleep(delay)


def build_samgukyusa(vols: list[int], out_base: Path, user_agent: str, delay: float):
    out_dir = out_base / "samgukyusa"
    for i, vol in enumerate(vols):
        try:
            zh_num = int_to_chinese(vol)
            html_text = fetch_page_html([f"三國遺事/卷第{zh_num}", f"三國遺事/卷{vol:02d}", f"三國遺事/卷{vol}"], user_agent)
            parser = WikisourceSectionParser(include_li=True, stop_headings=("校勘記", "注釋"))
            parser.feed(html_text)
            parser.close()
            all_paras = [p for _, paras in parser.sections for p in paras]
            sents = split_sentences(all_paras)
            path = write_chapter_js(out_dir, f"data-linesSamgukyusa{vol}", f"삼국유사 {vol}권", sents)
            print(f"[완료] 삼국유사 {vol}권 -> {path.name} ({len(sents)}문장)")
        except Exception as exc:
            print(f"[실패] 삼국유사 {vol}권: {exc}")
        if i + 1 < len(vols) and delay > 0:
            time.sleep(delay)


def build_jingbirok(vols: list[int], out_base: Path, user_agent: str, delay: float):
    out_dir = out_base / "jingbirok"
    for i, vol in enumerate(vols):
        try:
            zh_num = int_to_chinese(vol)
            html_text = fetch_page_html([f"懲毖錄/卷{zh_num}", f"懲毖錄/卷{vol:02d}", f"懲毖錄/卷{vol}"], user_agent)
            parser = WikisourceSectionParser(include_li=False, stop_headings=("校勘記", "注釋"))
            parser.feed(html_text)
            parser.close()
            all_paras = [p for _, paras in parser.sections for p in paras]
            sents = split_sentences(all_paras)
            path = write_chapter_js(out_dir, f"data-linesJingbirok{vol}", f"징비록 {vol}권", sents)
            print(f"[완료] 징비록 {vol:02d}권 -> {path.name} ({len(sents)}문장)")
        except Exception as exc:
            print(f"[실패] 징비록 {vol:02d}권: {exc}")
        if i + 1 < len(vols) and delay > 0:
            time.sleep(delay)


def build_hunminjeongeum(out_base: Path, user_agent: str):
    html_text = fetch_page_html(["訓民正音"], user_agent)
    parser = WikisourceSectionParser(include_li=False, stop_headings=("校勘記", "注釋"))
    parser.feed(html_text)
    parser.close()

    out_dir = out_base / "hunminjeongeum"
    for num, label, keys in HUNMIN_SECTIONS:
        try:
            paras: list[str] = []
            for h, section_paras in parser.sections:
                if not section_paras:
                    continue
                if num == 8:
                    if h.strip() == "序":
                        paras.extend(section_paras)
                elif any(k in h for k in keys):
                    paras.extend(section_paras)

            sents = split_sentences(paras)
            path = write_chapter_js(
                out_dir,
                f"data-linesHunminjeongeum{num}",
                f"훈민정음 {num}편",
                sents,
                group_hangul_words=True,
            )
            print(f"[완료] 훈민정음 {num}편 ({label}) -> {path.name} ({len(sents)}문장)")
        except Exception as exc:
            print(f"[실패] 훈민정음 {num}편 ({label}): {exc}")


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
    ap = argparse.ArgumentParser(description="위키문헌 한문 고전 API -> 서재 data-lines*.js 통합 생성기")
    ap.add_argument(
        "target",
        nargs="?",
        choices=[
            "sunzi", "lunyu", "mengzi", "daodejing", "houhanshu",
            "xihanyanyi", "samguksagi", "samgukyusa", "jingbirok",
            "hunminjeongeum", "core4",
        ],
        help="수집할 작품 (core4 = 손자병법+논어+맹자+도덕경)",
    )
    ap.add_argument("volumes", nargs="*", type=int, help="권/회차 번호 (예: 1 72 85)")
    ap.add_argument("--out-dir", type=Path, default=CHINESE_DIR, help="한문 데이터 기준 폴더")
    ap.add_argument("--delay", type=float, default=1.0, help="요청 간 대기 시간(초, 기본: 1.0)")
    ap.add_argument("--user-agent", default=DEFAULT_USER_AGENT)
    args = ap.parse_args()

    interactive = len(sys.argv) == 1
    target = args.target
    vols = args.volumes

    try:
        if interactive:
            print("=== 서재 한문 고전 데이터 생성기 (위키문헌 API) ===")
            print(f"저장 기준 폴더: {args.out_dir}\n")
            print("  [1] 손자병법 (13편 전체)")
            print("  [2] 논어 (20편 전체)")
            print("  [3] 맹자 (14편 전체)")
            print("  [4] 도덕경 왕필본 (81장 전체)")
            print("  [5] 후한서 (본기·열전 1~90권 선택)")
            print("  [6] 사상·병법 4종 한꺼번에 받기 (손자병법+논어+맹자+도덕경)")
            print("  [7] 서한연의 / 초한지 (1~101회 선택)")
            print("  [8] 삼국사기 (한국 한문, 1~50권 선택)")
            print("  [9] 삼국유사 (한국 한문, 1~5권 선택)")
            print("  [10] 징비록 (한국 한문, 1~16권 선택)")
            print("  [11] 훈민정음 해례본 (한국 한문, 8편 전체)\n")
            choice = input("번호 선택 [Enter=6]: ").strip() or "6"
            mapping = {
                "1": "sunzi",
                "2": "lunyu",
                "3": "mengzi",
                "4": "daodejing",
                "5": "houhanshu",
                "6": "core4",
                "7": "xihanyanyi",
                "8": "samguksagi",
                "9": "samgukyusa",
                "10": "jingbirok",
                "11": "hunminjeongeum",
            }
            target = mapping.get(choice)
            if not target:
                print("올바른 번호를 입력하세요.")
                return
            if target == "houhanshu":
                raw = input("후한서 권 번호 (예: 1 72 85 / 범위: 1-10 / 전체: all) [Enter=1]: ")
                vols = parse_volumes(raw, 90)
            elif target == "xihanyanyi":
                raw = input("서한연의 회차 (예: 1-25 / 전체: all) [Enter=all]: ").strip() or "all"
                vols = parse_volumes(raw, 101)
            elif target == "samguksagi":
                raw = input("삼국사기 권 번호 (예: 1-28 41-50 / 추천 본기+열전: rec / 전체: all) [Enter=rec]: ").strip().lower() or "rec"
                vols = (list(range(1, 29)) + list(range(41, 51))) if raw == "rec" else parse_volumes(raw, 50)
            elif target == "samgukyusa":
                raw = input("삼국유사 권 번호 (1-5 / 전체: all) [Enter=all]: ").strip() or "all"
                vols = parse_volumes(raw, 5)
            elif target == "jingbirok":
                raw = input("징비록 권 번호 (본편 1-2 / 전체: all) [Enter=all]: ").strip() or "all"
                vols = parse_volumes(raw, 16)

        if target == "sunzi":
            build_sunzi(args.out_dir, args.user_agent)
        elif target == "lunyu":
            build_lunyu(args.out_dir, args.user_agent, args.delay)
        elif target == "mengzi":
            build_mengzi(args.out_dir, args.user_agent, args.delay)
        elif target == "daodejing":
            build_daodejing(args.out_dir, args.user_agent)
        elif target == "core4":
            build_sunzi(args.out_dir, args.user_agent)
            build_lunyu(args.out_dir, args.user_agent, args.delay)
            build_mengzi(args.out_dir, args.user_agent, args.delay)
            build_daodejing(args.out_dir, args.user_agent)
        elif target == "houhanshu":
            vols = sorted(set(v for v in (vols or [1]) if 1 <= v <= 90))
            build_houhanshu(vols, args.out_dir, args.user_agent, args.delay)
        elif target == "xihanyanyi":
            eps = sorted(set(v for v in (vols or list(range(1, 102))) if 1 <= v <= 101))
            build_xihanyanyi(eps, args.out_dir, args.user_agent, args.delay)
        elif target == "samguksagi":
            s_vols = sorted(set(v for v in (vols or (list(range(1, 29)) + list(range(41, 51)))) if 1 <= v <= 50))
            build_samguksagi(s_vols, args.out_dir, args.user_agent, args.delay)
        elif target == "samgukyusa":
            u_vols = sorted(set(v for v in (vols or list(range(1, 6))) if 1 <= v <= 5))
            build_samgukyusa(u_vols, args.out_dir, args.user_agent, args.delay)
        elif target == "jingbirok":
            j_vols = sorted(set(v for v in (vols or list(range(1, 17))) if 1 <= v <= 16))
            build_jingbirok(j_vols, args.out_dir, args.user_agent, args.delay)
        elif target == "hunminjeongeum":
            build_hunminjeongeum(args.out_dir, args.user_agent)
    except Exception:
        print("\n[오류 발생]")
        traceback.print_exc()
    finally:
        if interactive:
            input("\n작업이 끝났습니다. 창을 닫으려면 Enter를 누르세요...")


if __name__ == "__main__":
    main()