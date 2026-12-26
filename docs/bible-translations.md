# 성경 행 번역(화면 언어별) — 출처·기준·진행

화면 언어가 ko 가 아닐 때 읽기 화면의 번역 칸에 나오는 성경 번역. 구조는 `SJ_attachLineTrans`(shell.html): 책마다 파일 하나 `data/trans/<언어>/data-book<책>.js` 가 장마다 `window.__SJ_TR['<언어>:data-lines<책><장>'] = { 절: 번역 }` 을 채운다. 쓸 책은 shell.html 의 `SJ_TR_BOOKS` 에 언어별로 등록한다.

## 기준 (운영자 2026-12-23)
1. 화면 언어마다 번역은 **하나만**.
2. **가능한 한 현대어**(젊은 사람이 바로 알아듣는 말), **직역**.
3. **중역 금지**: 원문(히브리어·그리스어)에서 직접 옮긴 판만. 번역자·원본이 안 밝혀진 초안은 제외.
4. **상업적 이용 가능**한 라이선스만(퍼블릭 도메인·CC0). 가져온 번역은 about 에 출처·조건을 적는다(10개 언어).
5. 위를 만족하는 판이 없으면 **원어에서 AI 직역**(스페인어 창세기 방식). 퍼블릭 도메인 판은 베끼지 않고 오류 검수용 대조로만.

## 지금 쓰는 판
| 언어 | 판 | 출처·조건 | 상태 |
|---|---|---|---|
| en | Berean Standard Bible (BSB Publishing, LLC) | eBible.org `engbsb`, 퍼블릭 도메인. 현대 영어 직역 계열 | 65권(요한삼서 제외), 1,189장 중 1,106장 |
| it | Riveduta 1927 (Giovanni Luzzi, 이탈리아 성서공회) | eBible.org `ita1927`, 퍼블릭 도메인. 직역이지만 말투가 낡음(Iddio, Figliuolo 등) | 65권, 1,085장. **확정(운영자 2026-12-23)** — 낡은 말투가 있어도 그대로 쓴다. AI 직역으로 덮어쓰지 않는다 |
| es | 원어 AI 직역 | 원문(히브리어·그리스어) 직접 AI 직역 | **66권 전권, 1,189장 100% 완역** |
| fr·de·ru·zh-Hans·zh-Hant·pt | 없음 | 아래 "검토했지만 안 쓴 판" 참고 | 없음 |

절 번호가 원문과 어긋나는 장은 번역을 붙이지 않는다. 한 절씩 밀려 틀린 번역이 나가는 것을 막기 위해서다.

## 검토했지만 안 쓴 판
- Freedom Bible 계열(it·ru·es·pt·ja 등, 2026 초안): 번역자·원본·AI 사용 여부가 안 밝혀짐 → 중역 가능성을 배제할 수 없어 제외(CC0 이지만).
- Douay-Rheims(영어): 라틴 불가타에서 옮긴 번역 → 중역.
- Reina-Valera 1909·Louis Segond 1910·Lutherbibel 1912·시노달 번역·和合本: 원문에서 직접 옮겼고 퍼블릭 도메인이지만 말투가 낡아 "현대어" 기준에 못 미침. AI 직역의 **검수 기준**으로만 쓴다.
- Nuova Riveduta, CEI, NASB 등: 저작권 있음.

## 만드는 법
```
# 1) USFM 받기(새 빈 폴더에 풀기)
curl -O https://ebible.org/Scriptures/<태그>_usfm.zip     # 예: engbsb, ita1927
# 2) 보고만 보기 → 쓰기
node scripts/build_it_bible.mjs <usfm 폴더> --lang=en --tag=engbsb --name="Berean Standard Bible"
node scripts/build_it_bible.mjs <usfm 폴더> --lang=en --tag=engbsb --name="Berean Standard Bible" --write
# 3) 쓴 책 이름을 shell.html SJ_TR_BOOKS 에 등록, about 출처 문단 추가(+9개 언어: node scripts/i18n_harvest_pages.mjs)
```
스크립트는 앱 절 번호와 맞는 장만 붙인다. 시편은 제목 줄(히브리어는 제목을 1~2절로 센다)을 따로 처리하고, 신약은 비평본에 없는 전통 본문 절(마 12:47 등)이 번역 쪽에만 더 있어도 허용한다. 절 번호를 옮겨 붙인 장은 원문·번역 길이 상관을 한 번 더 본다.

## 원어 AI 직역을 이어 갈 때(다른 세션용 지침)
- 파일 형식·행 번호 규칙은 위 구조와 같다. 절 번호는 `data/<hebrew|greek>/<책>/data-lines<책><장>.js` 의 각 행 `ref` 끝 숫자와 **정확히** 같아야 한다(빠진 절·남는 절 0). 원문에 없는 번호는 만들지 않는다.
- 번역은 항상 현대 단어, 직역에 가깝게, 의역·예스러운 말투 금지. 그리스어·히브리어 원문을 기준으로 하고 다른 번역은 참고만(중역 금지).
- 퍼블릭 도메인 판은 베끼지 않는다. 대조해서 어긋난 곳만 고친다. 참고한 판은 커밋 메시지에 적는다.
- "AI 번역" 표시는 shell.html 이 붙이므로 파일에 넣지 않는다.
- 이탈리아어(it)는 Riveduta 1927 로 확정이라 AI 직역 대상이 아니다. 영어(en)도 BSB 로 확정.
- 새 책 파일을 넣으면 `SJ_TR_BOOKS` 등록이 필요하다(shell.html 은 sync-auto 에서만 고친다).
