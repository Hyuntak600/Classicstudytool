# 미사용 파일·함수 조사

조사 기준: `origin/main` 코드 상태 `8ed4206` (현재 브랜치에는 문서 커밋 `f393567`만 추가). 파일과 코드는 삭제하거나 수정하지 않았다. 정적 참조 검색은 런타임의 동적 생성·수동 실행을 완전히 증명하지 못하므로, 제거 후보와 확인 필요 항목을 구분했다.

## 확실히 미사용인 코드

| 종류 | 위치 | 근거 |
|---|---|---|
| 함수 바인딩 `setVocabMemorized` | [shell.html:7218](../shell.html#L7218) | 선언 외 참조가 없다. 현재 방향별 상태 변경은 `setVocabMemDir`에서 처리한다. |
| 함수 바인딩 `poolFor` | [shell.html:8173](../shell.html#L8173) | 해당 스코프에서 선언 외 참조가 없다. 바로 아래의 `unionPoolFor`는 사용된다. |
| 함수 바인딩 `qExportedRow` | [shell.html:12196](../shell.html#L12196) | 선언 외 참조가 없다. 저장된 행 판정은 현재 별도 `isSaved` 로직으로 처리한다. |
| 함수 바인딩 `gemPickKeys` | [shell.html:13178](../shell.html#L13178) | 선언 외 참조가 없다. API 키 선택 경로에서 호출되지 않는다. |
| 함수 바인딩 `codedNow` | [shell.html:13751](../shell.html#L13751) | 자동 코딩 함수 내부에서 선언만 되고 호출·전달되지 않는다. |
| 함수 `initAnki` | [shell.html:15346](../shell.html#L15346) | 선언 외 참조가 없다. Anki 버튼을 만드는 초기화 함수를 호출하는 코드도 찾지 못했다. |

`shell.html`과 추적 중인 앱·스크립트 JS/MJS를 대상으로 함수 선언 및 화살표 함수 바인딩을 검색했다. 이름 있는 IIFE는 선언과 동시에 실행되는 구조라 제외했고, 위 여섯 항목은 선언만 확인됐다. 문자열·계산된 이름으로 호출하는 방식은 별도 런타임 확인이 필요하다.

확실히 미사용이라고 단정할 파일은 찾지 못했다. `initAnki`가 실제로 필요한 기능이면 현재 호출 경로가 없는 점은 별도 동작 확인이 필요하다.

## 확인이 필요한 항목

### 번역 사전 키

9개 언어 JSON은 각각 2,196개 키를 가진다. 앱 키 목록([i18n/keys.json](../i18n/keys.json), 1,622개), 표지 목록([i18n/keys-covers.json](../i18n/keys-covers.json), 622개), 정책 페이지 목록([i18n/keys-pages.json](../i18n/keys-pages.json), 165개)과 대조하고 현재 앱·표지·카탈로그·정책 원본을 검색한 결과:

- 언어 JSON에 있으나 세 키 목록 어디에도 없고, 앱·표지·카탈로그·정책 원본에서 동일 문자열을 찾지 못한 키: **67개**
- 이들은 동적으로 생성되는 문구나 데이터에서 만들어지는 문구일 수 있어 현재 조사만으로 미사용 확정은 불가하다. 특히 어형·권 번호 틀과 작품·표지 설명은 동적 데이터에서 사용되는지 확인해야 한다.

후보 키 전체:

```text
.docx (표)
{0}칸타르
{1}행
\t내 번역
내 번역 보기
내 번역 숨기기
내 번역만
번역 전체 보기
번역 전체 숨기기
번역은 학습자 본인의 것이며 원문 판본은 About & License 페이지를 참고하세요.
서재에서 내보냄
스크롤하며 전체 보기
Primera parte {0}부
Segunda parte {0}부
{0}권
{0}장
{0}편
{0}회
{0}막
{0}부
{0}부 {1}장
魏書 위서 {0}–{1}
蜀書 촉서 {0}–{1}
吳書 오서 {0}–{1}
本紀 본기 {0}–{1}
表 표 {0}–{1}
書 서 {0}–{1}
世家 세가 {0}–{1}
列傳 열전 {0}–{1}
新羅本紀 신라본기 {0}–{1}
高句麗本紀 고구려본기 {0}–{1}
百濟本紀 백제본기 {0}–{1}
年表 연표 {0}–{1}
雜志 잡지 {0}–{1}
귀스타브 모로
바룩 (예레미야서 36:8)
솔로몬의 지혜
솔로몬의 지혜 (솔로몬의 재판)
술람미 여인
앨버트 조지프 무어
예루살렘 성벽 위의 행렬
오하라 미술관 (구라시키)
워커 미술관 (리버풀)
{0}부 {1}장.{2}
규칙 파일: 아직 못 찾음 — shell.html과 같은 폴더에 classics_data_generation_prompt.md 를 두거나 직접 선택하세요.
아직 백업이 없어요. 이 권의 ‘내보내기’를 누를 때마다 그때 받은 파일이 최근 {0}회까지 여기에 복사돼요.
위에서 권 번호를 고르면 이 권의 파일을 받을 수 있어요.
{0}개 저장됨
권 번호를 입력하거나 목록에서 고르세요.
아직 시험 기록이 없습니다.
인칭대명사
부정대명사
부정어
대명형용사
지시형용사
재귀대명사
명사적
관사형
관계부사
의문대명사
서수
강조대명사
관계형용사
의문부사
별칭
형용사적
명사구
```

위 67개는 삭제 대상이 아니라 재검증 후보이다. `i18n/keys.json`은 화면 수집 스크립트로 갱신되고, 표지·정책 페이지는 별도 키 목록과 번역 경로를 사용하므로 각 목록만으로 사용 여부를 판단하지 않았다. 일부 문구는 동적 데이터·사용자가 불러오는 자료에서 사용될 수 있다.

### 파일·도구

| 항목 | 확인된 점 | 판단 |
|---|---|---|
| [fetch_aug_ep.py](../fetch_aug_ep.py) | 앱이나 스크립트에서 호출하는 참조는 찾지 못했다. [build_patristics_fixed.py](../build_patristics_fixed.py#L157)도 `aug_ep`와 같은 `data/latin/aug_ep` 경로의 생성 기능을 제공한다. | 구형·중복 수집 도구일 가능성이 있으나 수동 실행 가능성이 있어 확인 필요. |
| [graphify-out/](../graphify-out/) | `graph.json`, `graph.html`, `manifest.json`, `run.log`, `cost.json`, `.graphify_*`, `GRAPH_REPORT.md`가 추적 중이다. 앱·배포 스크립트에서 참조하는 코드는 찾지 못했다. | 현재 앱에는 미사용. 개념 연결망 시각화 로드맵에서 `graph.json`을 사용할 계획이 있어 캐시·산출물의 보존 여부를 확인해야 한다. |
| [build_chinese.py](../build_chinese.py), [build_patristics_fixed.py](../build_patristics_fixed.py), [build_portuguese.py](../build_portuguese.py), [build_shiji.py](../build_shiji.py), [build_spanish.py](../build_spanish.py) | 앱에서 로드되지는 않지만, 각 파일은 원문 데이터 생성용 CLI/수동 실행 안내를 포함한다. 다른 코드의 자동 호출은 찾지 못했다. | 개발·데이터 구축 도구로 보이며 앱 미사용만으로 제거할 수 없다. |
| [herodotus-tools.js](../herodotus-tools.js), [herodotus-hmap.json](../herodotus-hmap.json), [herodotus-progress.txt](../herodotus-progress.txt) | 앱에서 로드되지 않는다. 도구는 로컬 데이터·진행 파일을 직접 읽고, 일부 검증 로직은 [master_builder.mjs](../scripts/master_builder.mjs#L748)에 통합된 주석이 있다. | 작업용 도구·상태일 가능성이 있어 보존 필요 여부 확인. |

### 테스트용 코드와 테스트 구성

- [scripts/test_master_builder.mjs](../scripts/test_master_builder.mjs)는 [scripts/README.md](../scripts/README.md)에 실행 방법이 안내된 오프라인 단위 테스트로, 고아 테스트 파일이 아니다.
- 현재 추적 목록에는 `package.json`이나 `tests/` 디렉터리가 없다. 테스트는 `node --test scripts/test_master_builder.mjs`로 직접 실행하도록 되어 있다.
- [shell.html](../shell.html)과 [scripts/](../scripts/)에서 명확한 `TEST_ONLY`, `DEMO_ONLY`, 모의 데이터 코드 흔적은 찾지 못했다. 일반 로그·점검 코드는 운영 또는 빌드 기능으로 보여 테스트 전용으로 분류하지 않았다.

## 결론

바로 제거를 검토할 수 있는 확실한 미사용 함수는 `setVocabMemorized`, `poolFor`, `qExportedRow`, `gemPickKeys`, `codedNow`, `initAnki` 여섯 개다. 특히 `initAnki`는 호출되지 않아 Anki 내보내기 버튼이 실제로 표시되는지 확인이 필요하다. 파일은 수동 도구나 향후 기능의 입력일 가능성이 있어 확정 미사용으로 분류하지 않았다. 번역 키 67개와 생성 산출물도 실제 동적 화면·데이터 경로를 확인한 뒤 정리해야 한다.
