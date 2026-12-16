#!/usr/bin/env python3
"""
PerseusDL & OpenGreekAndLatin(First1KGreek / csel-dev) 퍼블릭 도메인 TEI XML 직결 수집 ->
서재(Seojae) raw 챕터 데이터(data-lines*.js) 통합 생성 스크립트.

지원 작품 (shell.html / build_portuguese.py 옆에 두고 더블클릭 또는 CLI 실행):
  [그리스어 -> data/greek/<folder>/data-lines<Prefix><N>.js]
  - josephus_ant   : 요세푸스 《유대 고대사》 (1~20권)
  - josephus_vita  : 요세푸스 《자서전》 (1권)
  - josephus_apion : 요세푸스 《아피온 반박문》 (1~2권)
  - josephus_bel   : 요세푸스 《유대 전쟁사》 (1~7권)
  - didache        : 사도 교부 《디다케》 (1권)
  - clement1       : 사도 교부 《클레멘스 1서》 (1권)
  - ignatius       : 사도 교부 《이그나티우스 서신》 (7편: 1~7권 매핑)
  - eusebius       : 에우세비우스 《교회사》 (1~10권)
  - justin         : 순교자 유스티누스 《변증서》 (1~2권)
  - philo_opif     : 필론 《천지창조에 관하여》 (1권)
  - philo_mos      : 필론 《모세의 생애》 (1~2권)

  [라틴어 -> data/latin/<folder>/data-lines<Prefix><N>.js]
  - aug_ep         : 아우구스티누스 《서신집》 (편 단위 분할)
  - tert_apol      : 테르툴리아누스 《호교론》 (1권)
"""

import argparse
import html
import json
import re
import ssl
import sys
import traceback
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

DEFAULT_USER_AGENT = "SeojaePatristicsBuilder/1.1 (https://unstolenclassics.com)"
BASE_DIR = Path(__file__).resolve().parent
GREEK_DIR = BASE_DIR / "data" / "greek"
LATIN_DIR = BASE_DIR / "data" / "latin"

WHITESPACE_RE = re.compile(r"\s+")
# 그리스어(·, ;, .) 및 라틴어(., !, ?) 문장 종결 부호 분리
SENTENCE_END_RE = re.compile(r"([.!?·;…]+[»”’\"')]*)(?=\s+|$)")

WORKS = {
    "josephus_ant": {
        "title": "요세푸스 《유대 고대사》 (Antiquitates Judaicae)",
        "lang_dir": GREEK_DIR,
        "folder": "josephus_ant",
        "prefix": "data-linesJosephusAnt",
        "ref_label": "유대 고대사",
        "sources": [("PerseusDL/canonical-greekLit", "data/tlg0526/tlg001")],
        "lang_tag": "-grc",
        "unit_label": "권",
    },
    "josephus_vita": {
        "title": "요세푸스 《자서전》 (Vita)",
        "lang_dir": GREEK_DIR,
        "folder": "josephus_vita",
        "prefix": "data-linesJosephusVita",
        "ref_label": "요세푸스 자서전",
        "sources": [("PerseusDL/canonical-greekLit", "data/tlg0526/tlg002")],
        "lang_tag": "-grc",
        "unit_label": "권",
    },
    "josephus_apion": {
        "title": "요세푸스 《아피온 반박문》 (Contra Apionem)",
        "lang_dir": GREEK_DIR,
        "folder": "josephus_apion",
        "prefix": "data-linesJosephusApion",
        "ref_label": "아피온 반박문",
        "sources": [("PerseusDL/canonical-greekLit", "data/tlg0526/tlg003")],
        "lang_tag": "-grc",
        "unit_label": "권",
    },
    "josephus_bel": {
        "title": "요세푸스 《유대 전쟁사》 (Bellum Judaicum)",
        "lang_dir": GREEK_DIR,
        "folder": "josephus_bel",
        "prefix": "data-linesJosephusBel",
        "ref_label": "유대 전쟁사",
        "sources": [("PerseusDL/canonical-greekLit", "data/tlg0526/tlg004")],
        "lang_tag": "-grc",
        "unit_label": "권",
    },
    "didache": {
        "title": "사도 교부 《디다케》 (Didache)",
        "lang_dir": GREEK_DIR,
        "folder": "didache",
        "prefix": "data-linesDidache",
        "ref_label": "디다케",
        "sources": [("OpenGreekAndLatin/First1KGreek", "data/tlg1311/tlg001")],
        "lang_tag": "-grc",
        "unit_label": "권",
    },
    "clement1": {
        "title": "사도 교부 《클레멘스 1서》 (1 Clement)",
        "lang_dir": GREEK_DIR,
        "folder": "clement1",
        "prefix": "data-linesClement1",
        "ref_label": "클레멘스 1서",
        "sources": [("OpenGreekAndLatin/First1KGreek", "data/tlg1271/tlg001")],
        "lang_tag": "-grc",
        "unit_label": "권",
    },
    "ignatius": {
        "title": "사도 교부 《이그나티우스 서신》 (Epistulae)",
        "lang_dir": GREEK_DIR,
        "folder": "ignatius",
        "prefix": "data-linesIgnatius",
        "ref_label": "이그나티우스 서신",
        "sources": [("OpenGreekAndLatin/First1KGreek", "data/tlg1443/tlg001")],
        "lang_tag": "-grc",
        "unit_label": "편",
    },
    "eusebius": {
        "title": "에우세비우스 《교회사》 (Historia Ecclesiastica)",
        "lang_dir": GREEK_DIR,
        "folder": "eusebius",
        "prefix": "data-linesEusebius",
        "ref_label": "교회사",
        "sources": [("OpenGreekAndLatin/First1KGreek", "data/tlg2018/tlg002")],
        "lang_tag": "-grc",
        "unit_label": "권",
    },
    "justin": {
        "title": "순교자 유스티누스 《변증서》 (Apologiae)",
        "lang_dir": GREEK_DIR,
        "folder": "justin",
        "prefix": "data-linesJustin",
        "ref_label": "유스티누스 변증서",
        "sources": [("OpenGreekAndLatin/First1KGreek", "data/tlg0645/tlg001")],
        "lang_tag": "-grc",
        "unit_label": "권",
    },
    "philo_opif": {
        "title": "필론 《천지창조에 관하여》 (De opificio mundi)",
        "lang_dir": GREEK_DIR,
        "folder": "philo_opif",
        "prefix": "data-linesPhiloOpif",
        "ref_label": "천지창조에 관하여",
        "sources": [("OpenGreekAndLatin/First1KGreek", "data/tlg0018/tlg001")],
        "lang_tag": "-grc",
        "unit_label": "권",
    },
    "philo_mos": {
        "title": "필론 《모세의 생애》 (De vita Mosis)",
        "lang_dir": GREEK_DIR,
        "folder": "philo_mos",
        "prefix": "data-linesPhiloMos",
        "ref_label": "모세의 생애",
        "sources": [("OpenGreekAndLatin/First1KGreek", "data/tlg0018/tlg022")],
        "lang_tag": "-grc",
        "unit_label": "권",
    },
    "aug_ep": {
        "title": "아우구스티누스 《서신집》 (Epistulae)",
        "lang_dir": LATIN_DIR,
        "folder": "aug_ep",
        "prefix": "data-linesAugEp",
        "ref_label": "아우구스티누스 서신",
        "sources": [
            ("OpenGreekAndLatin/csel-dev", "data/stoa0040/stoa002"),
            ("PerseusDL/canonical-latinLit", "data/stoa0040/stoa002"),
        ],
        "auto_discover": ("stoa0040", ["epistul", "epist", "stoa002"]),
        "lang_tag": "-lat",
        "unit_label": "편",
    },
    "tert_apol": {
        "title": "테르툴리아누스 《호교론》 (Apologeticum)",
        "lang_dir": LATIN_DIR,
        "folder": "tert_apol",
        "prefix": "data-linesTertApol",
        "ref_label": "호교론",
        "sources": [
            ("PerseusDL/canonical-latinLit", "data/stoa0275/stoa009"),
            ("OpenGreekAndLatin/csel-dev", "data/stoa0275/stoa009"),
        ],
        "auto_discover": ("stoa0275", ["apol", "stoa009", "stoa001"]),
        "lang_tag": "-lat",
        "unit_label": "권",
    },
}

_TREE_CACHE: dict[str, list[str]] = {}


def fetch_url_bytes(url: str, user_agent: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": user_agent})
    last_err = None
    for ctx in (None, ssl._create_unverified_context()):
        try:
            with urllib.request.urlopen(req, timeout=60, context=ctx) as resp:
                return resp.read()
        except urllib.error.URLError as err:
            last_err = err
            if ctx is None and isinstance(err.reason, ssl.SSLCertVerificationError):
                continue
            break
    raise RuntimeError(f"다운로드 실패 ({url}): {last_err}")


def get_repo_xml_paths(repo: str, user_agent: str) -> list[str]:
    if repo in _TREE_CACHE:
        return _TREE_CACHE[repo]
    for branch in ("master", "main"):
        try:
            url = f"https://api.github.com/repos/{repo}/git/trees/{branch}?recursive=1"
            data = json.loads(fetch_url_bytes(url, user_agent).decode("utf-8"))
            paths = [
                item["path"]
                for item in data.get("tree", [])
                if item.get("type") == "blob" and item["path"].endswith(".xml")
            ]
            if paths:
                _TREE_CACHE[repo] = paths
                return paths
        except Exception:
            continue
    _TREE_CACHE[repo] = []
    return []


def fetch_tei_xml_from_github(cfg: dict, user_agent: str) -> str:
    lang_tag = cfg["lang_tag"]

    # 1. 지정된 (repo, path) 목록에서 순차 시도
    for repo, path in cfg["sources"]:
        try:
            api_url = f"https://api.github.com/repos/{repo}/contents/{path}"
            raw_json = fetch_url_bytes(api_url, user_agent).decode("utf-8")
            files = json.loads(raw_json)
            matched = sorted(
                [f for f in files if lang_tag in f["name"] and f["name"].endswith(".xml")],
                key=lambda x: x["name"],
            )
            if matched:
                target = matched[0]
                print(f"  -> XML 파일 수신 ({repo}): {target['name']}")
                xml_bytes = fetch_url_bytes(target["download_url"], user_agent)
                return xml_bytes.decode("utf-8", errors="replace")
        except Exception:
            continue

    # 2. 404 발생 시 저장소 전체 트리에서 저자 코드 및 키워드로 자동 탐색
    if "auto_discover" in cfg:
        author_code, keywords = cfg["auto_discover"]
        repos_to_scan = list(dict.fromkeys([r for r, _ in cfg["sources"]] + ["OpenGreekAndLatin/csel-dev", "PerseusDL/canonical-latinLit"]))
        for repo in repos_to_scan:
            paths = get_repo_xml_paths(repo, user_agent)
            author_xmls = [
                p for p in paths
                if author_code in p and lang_tag in p and "__cts__" not in p
            ]
            # 키워드 우선 매칭, 없으면 해당 저자의 첫 번째 유효 작품 선택
            prioritized = [
                p for p in author_xmls
                if any(kw in p.lower() for kw in keywords)
            ]
            candidates = sorted(prioritized or author_xmls)
            if candidates:
                chosen_path = candidates[0]
                for branch in ("master", "main"):
                    raw_url = f"https://raw.githubusercontent.com/{repo}/{branch}/{chosen_path}"
                    try:
                        xml_bytes = fetch_url_bytes(raw_url, user_agent)
                        print(f"  -> 자동 탐색 XML 수신 ({repo}/{chosen_path})")
                        return xml_bytes.decode("utf-8", errors="replace")
                    except Exception:
                        continue

    raise RuntimeError(f"원어 XML을 찾지 못했습니다: {cfg['title']}")


def extract_clean_text(elem: ET.Element) -> str:
    """각주(<note>), 교감표(<app>), 참조(<bibl>/<ref>)를 제외하고 본문 텍스트만 추출"""
    parts = []
    if elem.text:
        parts.append(elem.text)
    for child in elem:
        tag = child.tag.split("}")[-1]
        if tag in ("note", "bibl", "ref", "app", "rdg", "del"):
            if child.tail:
                parts.append(child.tail)
            continue
        parts.append(extract_clean_text(child))
        if child.tail:
            parts.append(child.tail)
    return WHITESPACE_RE.sub(" ", "".join(parts)).strip()


def split_sentences(text: str) -> list[str]:
    clean = WHITESPACE_RE.sub(" ", text).strip()
    if not clean:
        return []
    parts = SENTENCE_END_RE.split(clean)
    sentences: list[str] = []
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


def tokenize_sentence(sentence: str) -> list[dict]:
    normalized = re.sub(r"(\w)—(\w)", r"\1— \2", sentence)
    return [{"g": tok} for tok in normalized.split() if tok]


def sanitize_xml_entities(xml_text: str) -> str:
    """XML 표준 5대 엔티티를 제외한 &mdash;, &nbsp; 등 HTML 엔티티를 유니코드 문자로 치환"""
    def _repl(match: re.Match) -> str:
        ent = match.group(0)
        if ent in ("&amp;", "&lt;", "&gt;", "&quot;", "&apos;"):
            return ent
        return html.unescape(ent)
    return re.sub(r"&[a-zA-Z][a-zA-Z0-9]*;", _repl, xml_text)


def parse_tei_books(xml_text: str) -> dict[int, list[tuple[str, str]]]:
    """
    TEI XML에서 최상위 권/편(book/letter) 단위로 묶고,
    각 단위 내부의 (구절번호_라벨, 원문_문장) 리스트를 반환.
    """
    root = ET.fromstring(sanitize_xml_entities(xml_text))
    ns = {"tei": "http://www.tei-c.org/ns/1.0"}
    body = root.find(".//tei:text/tei:body", ns)
    if body is None:
        raise RuntimeError("TEI XML 내부에 <body> 태그가 없습니다.")

    top_divs = body.findall(".//tei:div[@type='textpart']", ns)
    parent_map = {c: p for p in body.iter() for c in p}
    root_textparts = []
    for d in top_divs:
        p = parent_map.get(d)
        is_nested = False
        while p is not None and p is not body:
            if p.tag.endswith("div") and p.attrib.get("type") == "textpart":
                is_nested = True
                break
            p = parent_map.get(p)
        if not is_nested:
            root_textparts.append(d)

    books: dict[int, list[tuple[str, str]]] = {}

    def collect_leaves(node: ET.Element, trail: list[str], out_rows: list[tuple[str, str]]):
        sub_divs = node.findall("tei:div[@type='textpart']", ns)
        if not sub_divs:
            txt = extract_clean_text(node)
            if not txt:
                return
            loc = ".".join(t for t in trail if t)
            for s_idx, sent in enumerate(split_sentences(txt), start=1):
                ref_suffix = f"{loc}.{s_idx}" if loc else str(s_idx)
                out_rows.append((ref_suffix, sent))
            return

        for sd in sub_divs:
            n_val = sd.attrib.get("n", "").strip()
            collect_leaves(sd, trail + ([n_val] if n_val else []), out_rows)

    if len(root_textparts) == 1 and root_textparts[0].attrib.get("subtype") not in ("book", "letter"):
        rows: list[tuple[str, str]] = []
        collect_leaves(root_textparts[0], [], rows)
        if rows:
            books[1] = rows
        return books

    seq_book = 0
    for b_div in root_textparts:
        raw_n = b_div.attrib.get("n", "").strip()
        book_num = int(raw_n) if raw_n.isdigit() else (seq_book + 1)
        seq_book = max(seq_book + 1, book_num)
        rows = []
        collect_leaves(b_div, [], rows)
        if rows:
            books[book_num] = rows

    if len(books) > 1 and all(
        d.attrib.get("subtype") in ("chapter", "section", "poem") for d in root_textparts
    ):
        merged: list[tuple[str, str]] = []
        for d in root_textparts:
            n_val = d.attrib.get("n", "").strip()
            collect_leaves(d, [n_val] if n_val else [], merged)
        return {1: merged} if merged else {}

    return books


def write_chapter_js(out_dir: Path, key: str, ref_label: str, unit_num: int, unit_label: str, rows: list[tuple[str, str]]) -> Path:
    if not rows:
        raise RuntimeError(f"{key}: 추출된 본문 문장이 없습니다.")
    out_dir.mkdir(parents=True, exist_ok=True)
    out_path = out_dir / f"{key}.js"
    lines = [
        "window.__RAW_CHAPTER_DATA = window.__RAW_CHAPTER_DATA || {};",
        f"window.__RAW_CHAPTER_DATA['{key}'] = [",
    ]
    total = len(rows)
    for idx, (loc_suffix, sent) in enumerate(rows, start=1):
        row = {
            "ref": f"{ref_label} {unit_num}{unit_label} {loc_suffix}",
            "trans": "",
            "words": tokenize_sentence(sent),
            "plain": True,
        }
        comma = "," if idx < total else ""
        lines.append(json.dumps(row, ensure_ascii=False, separators=(",", ":")) + comma)
    lines.append("];")
    out_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return out_path


def build_work(work_key: str, user_agent: str, force: bool = False):
    cfg = WORKS[work_key]
    out_dir = cfg["lang_dir"] / cfg["folder"]
    existing = list(out_dir.glob(f"{cfg['prefix']}*.js")) if out_dir.exists() else []
    if existing and not force:
        print(f"[건너뜀] {cfg['title']} — 이미 {len(existing)}개 파일 존재 (--force 로 덮어쓰기 가능)")
        return

    print(f"\n[수집 시작] {cfg['title']}")
    xml_text = fetch_tei_xml_from_github(cfg, user_agent)
    books = parse_tei_books(xml_text)
    if not books:
        raise RuntimeError("파싱된 본문 데이터가 비어 있습니다.")

    for unit_num in sorted(books.keys()):
        rows = books[unit_num]
        key = f"{cfg['prefix']}{unit_num}"
        path = write_chapter_js(out_dir, key, cfg["ref_label"], unit_num, cfg["unit_label"], rows)
        print(f"  [완료] {cfg['ref_label']} {unit_num:03d}{cfg['unit_label']} -> {path.name} ({len(rows)}문장)")


def main():
    ap = argparse.ArgumentParser(description="Perseus/First1KGreek TEI XML 직결 -> 서재 data-lines*.js 생성기")
    ap.add_argument(
        "target",
        nargs="?",
        choices=list(WORKS.keys()) + ["all"],
        default="all",
        help="수집할 작품 키 (기본값: all)",
    )
    ap.add_argument("--force", action="store_true", help="이미 생성된 파일도 다시 다운로드하여 덮어쓰기")
    ap.add_argument("--user-agent", default=DEFAULT_USER_AGENT)
    args = ap.parse_args()

    interactive = len(sys.argv) == 1
    try:
        keys = list(WORKS.keys()) if args.target == "all" else [args.target]
        for k in keys:
            try:
                build_work(k, args.user_agent, force=args.force)
            except Exception as exc:
                print(f"[오류] {WORKS[k]['title']} 실패: {exc}")
                traceback.print_exc()
    finally:
        if interactive:
            input("\n전체 작업이 끝났습니다. 창을 닫으려면 Enter를 누르세요...")


if __name__ == "__main__":
    main()
