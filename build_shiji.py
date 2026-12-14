#!/usr/bin/env python3
"""
위키문헌 《史記(維基文庫點校本)》 (CC BY-SA 4.0) 본문 수집 및
서재(Seojae) raw 챕터 데이터(data-linesShijiN.js) 변환 스크립트.

사용 방법 (이 파일을 shell.html 옆에 두고 실행):
  - 더블클릭 또는 `python build_shiji.py` 실행 후 권 번호 입력 (그냥 Enter 시 7권 실행)
  - 명령줄 실행:
      python build_shiji.py 7              # 제7권(항우본기) 1개 변환
      python build_shiji.py 7 8 92         # 여러 권 지정 변환
      python build_shiji.py --range 1 12   # 제1~12권(본기) 일괄 변환
      python build_shiji.py --all          # 1~130권 전체 변환
"""

import argparse
import json
import re
import sys
import time
import urllib.parse
import urllib.request
from html.parser import HTMLParser
from pathlib import Path

API_URL = "https://zh.wikisource.org/w/api.php"
DEFAULT_USER_AGENT = "SeojaeDataBuilder/1.0 (https://zh.wikisource.org; contact@example.com)"
BASE_DIR = Path(__file__).resolve().parent
DEFAULT_OUT_DIR = (BASE_DIR / "data" / "hanmun") if (BASE_DIR / "data" / "hanmun").exists() or not (BASE_DIR / "data" / "chinese").exists() else (BASE_DIR / "data" / "chinese")

# 문장 종결 부호 및 뒤따르는 닫는 괄호/따옴표
SENTENCE_END_RE = re.compile(r"([。！？][」』》〉）\]\"'’”]*)")
# 한자/숫자 등 기본 글자 뒤에 붙는 문장부호 묶음
PUNCT_CHARS = set("，、；：。！？「」『』《》〈〉（）()[]\"'’”‘“·—…．.")
OPENING_QUOTES = set("「『《〈（([‘“")


class WikisourceBodyParser(HTMLParser):
    """위키문헌 HTML에서 편집자 소제목·각주·교감기를 제외한 본문 <p>만 추출한다."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.paragraphs = []
        self._in_p = False
        self._buf = []
        self._skip_depth = 0
        self._in_heading = False
        self._heading_buf = []
        self._stop_parsing = False

    def handle_starttag(self, tag, attrs):
        if self._stop_parsing:
            return
        attr_map = dict(attrs)
        cls = attr_map.get("class", "")

        if tag in ("h1", "h2", "h3", "h4", "h5", "h6"):
            self._in_heading = True
            self._heading_buf = []
            return

        # 본문이 아닌 영역(각주, 편집 버튼, 안내 박스, 표, 스타일/스크립트) 건너뛰기
        if (
            tag in ("sup", "table", "style", "script", "ol", "ul")
            or "mw-editsection" in cls
            or "mw-references-wrap" in cls
            or "references" in cls
            or "notice" in cls
            or "metadata" in cls
            or "header_notes" in cls
            or "ws-noexport" in cls
        ):
            self._skip_depth += 1
            return

        if tag == "p" and self._skip_depth == 0:
            self._in_p = True
            self._buf = []

    def handle_endtag(self, tag):
        if self._stop_parsing:
            return

        if tag in ("h1", "h2", "h3", "h4", "h5", "h6"):
            heading_text = "".join(self._heading_buf).strip()
            self._in_heading = False
            # 교감기/주석 섹션 이후는 원문이 아니므로 중단
            if any(k in heading_text for k in ("校勘記", "校勘", "注釋", "參考")):
                self._stop_parsing = True
            return

        if self._skip_depth > 0 and tag in ("sup", "table", "style", "script", "ol", "ul", "span", "div"):
            self._skip_depth -= 1
            return

        if tag == "p" and self._in_p:
            text = "".join(self._buf).strip()
            if text:
                self.paragraphs.append(text)
            self._in_p = False
            self._buf = []

    def handle_data(self, data):
        if self._stop_parsing:
            return
        if self._in_heading:
            self._heading_buf.append(data)
        elif self._in_p and self._skip_depth == 0:
            self._buf.append(data)


def fetch_volume_html(vol: int, user_agent: str) -> str:
    candidates = [
        f"史記/卷{vol:03d}",
        f"史記(維基文庫點校本)/卷{vol:03d}",
        f"史记(维基文库点校本)/卷{vol:03d}",
    ]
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
        req = urllib.request.Request(url, headers={"User-Agent": user_agent})
        with urllib.request.urlopen(req, timeout=30) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        if "error" not in data:
            return data["parse"]["text"]["*"]
        last_err = data["error"].get("info", data["error"])
    raise RuntimeError(f"API 오류 (제{vol}권): {last_err}")


# 본문 앞에 딸려 오는 링크 글자(註釋版, 인물 이름 링크 張良·項羽 등): 구두점이 하나도 없는 짧은 단락은 본문이 시작되기 전까지 버린다
SHIJI_NAV_RE = re.compile(r"^[^，。、；！？「」『』]{1,12}$")  # 蘇秦弟:代厲 처럼 반각 쌍점이 낀 링크도 포함


def split_sentences(paragraphs: list[str]) -> list[str]:
    sentences = []
    started = False
    for p in paragraphs:
        clean = re.sub(r"\s+", "", p)
        if not started and SHIJI_NAV_RE.match(clean):
            continue
        if clean:
            started = True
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
            if chunk:
                sentences.append(chunk)
    return sentences


def tokenize_sentence(sentence: str) -> list[dict]:
    """data-linesSanguozhi*.js와 동일한 글자+후행부호 단위로 토큰화한다."""
    tokens = []
    pending_prefix = ""

    for ch in sentence:
        if ch in PUNCT_CHARS:
            if ch in OPENING_QUOTES and not tokens:
                pending_prefix += ch
            elif tokens:
                tokens[-1]["g"] += ch
            else:
                pending_prefix += ch
        else:
            tokens.append({"g": pending_prefix + ch})
            pending_prefix = ""

    if pending_prefix:
        if tokens:
            tokens[-1]["g"] += pending_prefix
        else:
            tokens.append({"g": pending_prefix})

    return tokens


def build_volume(vol: int, out_dir: Path, user_agent: str) -> Path:
    html_text = fetch_volume_html(vol, user_agent)
    parser = WikisourceBodyParser()
    parser.feed(html_text)
    parser.close()

    sentences = split_sentences(parser.paragraphs)
    if not sentences:
        raise RuntimeError(f"제{vol}권에서 추출된 본문 문장이 없습니다.")

    key = f"data-linesShiji{vol}"
    out_path = out_dir / f"{key}.js"

    lines = [
        "window.__RAW_CHAPTER_DATA = window.__RAW_CHAPTER_DATA || {};",
        f"window.__RAW_CHAPTER_DATA['{key}'] = [",
    ]
    for idx, sent in enumerate(sentences, start=1):
        row = {
            "ref": f"사기 {vol}권.{idx}",
            "trans": "",
            "words": tokenize_sentence(sent),
            "plain": True,
        }
        comma = "," if idx < len(sentences) else ""
        lines.append(json.dumps(row, ensure_ascii=False, separators=(",", ":")) + comma)
    lines.append("];")

    out_dir.mkdir(parents=True, exist_ok=True)
    out_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return out_path


def parse_interactive_volumes(raw: str) -> list[int]:
    text = raw.strip().lower()
    if not text:
        return [7]
    if text == "all":
        return list(range(1, 131))

    vols = []
    for part in re.split(r"[\s,]+", text):
        if not part:
            continue
        if "-" in part:
            a, b = part.split("-", 1)
            if a.isdigit() and b.isdigit():
                start, end = int(a), int(b)
                if start <= end:
                    vols.extend(range(start, end + 1))
        elif part.isdigit():
            vols.append(int(part))
    return sorted(set(v for v in vols if 1 <= v <= 130))


def main():
    ap = argparse.ArgumentParser(description="위키문헌 《史記》 API -> 서재 data-linesShijiN.js 변환기")
    ap.add_argument("volumes", nargs="*", type=int, help="변환할 권 번호 (예: 7 8 92)")
    ap.add_argument("--range", nargs=2, type=int, metavar=("START", "END"), help="범위 지정 (예: --range 1 12)")
    ap.add_argument("--all", action="store_true", help="1~130권 전체 변환")
    ap.add_argument("--out-dir", type=Path, default=DEFAULT_OUT_DIR, help="출력 폴더 (기본: ./data/hanmun)")
    ap.add_argument("--delay", type=float, default=0.5, help="요청 간 대기 시간(초, 기본: 0.5)")
    ap.add_argument("--user-agent", default=DEFAULT_USER_AGENT, help="Wikimedia API 요청용 User-Agent")
    args = ap.parse_args()

    interactive = len(sys.argv) == 1
    vols = list(args.volumes)
    if args.range:
        start, end = args.range
        vols.extend(range(start, end + 1))
    if args.all:
        vols.extend(range(1, 131))

    vols = sorted(set(v for v in vols if 1 <= v <= 130))

    if not vols and interactive:
        print("=== 서재 《史記》 데이터 생성기 ===")
        print(f"저장 폴더: {args.out_dir}")
        user_input = input("변환할 권 번호 입력 (예: 7 / 여러 개: 7 8 92 / 범위: 1-12 / 전체: all) [Enter=7]: ")
        vols = parse_interactive_volumes(user_input)

    if not vols:
        print("변환할 권 번호를 찾지 못했습니다. (1~130 사이 숫자를 입력하세요)")
        if interactive:
            input("창을 닫으려면 Enter를 누르세요...")
        return

    for i, vol in enumerate(vols):
        try:
            out_path = build_volume(vol, args.out_dir, args.user_agent)
            print(f"[완료] 제{vol:03d}권 -> {out_path}")
        except Exception as exc:
            print(f"[실패] 제{vol:03d}권: {exc}")
        if i + 1 < len(vols) and args.delay > 0:
            time.sleep(args.delay)

    if interactive:
        input("\n작업이 끝났습니다. 창을 닫으려면 Enter를 누르세요...")


if __name__ == "__main__":
    main()