# 원문 데이터 감사

## 범위와 방법

- `data/<언어>/<작품>/data-lines*.js` 원문 분석 파일 3,239개, 총 246,542행을 검사했습니다. 원문 데이터와 [shell.html](../shell.html)은 수정하지 않았습니다.
- `scripts/check_data.mjs`로 행 구조, 빈 필드, 동일 내용, ref 순서·중복, UTF-8 및 알려진 모지바케 패턴을 검사했습니다. 별도로 표기 깨짐 검사와 약어 행 분리 후보 검사를 했습니다.
- 검사기는 발견 후보를 표시합니다. 같은 문장이 반복되는 작품의 문체, 판본별 행 번호, 시편·성경의 번호 체계 차이 때문에 자동 결과가 실제 오류라고 단정할 수는 없습니다.
- `data/greek/iliad/data-linesIliad6.js`는 JSON 배열 파싱 오류로 구조 검사에서 제외됐습니다. 오류 위치는 행 참조 `Iliad 6.514`입니다. 이 파일의 빈 단어 배열은 별도 텍스트 검색으로 확인했습니다.

## 요약

| 항목 | 결과 |
|---|---|
| 인코딩 | UTF-8 디코딩 오류 및 알려진 모지바케 패턴은 파싱 가능한 파일에서 발견되지 않음 |
| 표기·문자 후보 | `^a` 형태는 발견되지 않음. 그리스어 어형의 한글·로마자 혼입 후보 189건, 겹친 닫는 따옴표 후보 208건 |
| 약어 뒤 행 분리 | 알려진 약어 목록과 다음 행의 소문자 시작을 기준으로 후보 0건. 파싱 오류 파일 1개는 검사에서 제외 |
| 빈 행 | 파싱 가능한 파일에서 빈 행 객체는 없음. `Iliad 6.257`에 `words: []`인 분석 공백 후보 1건 |
| 중복 | 동일 내용 행 후보 3,006건, 중복 ref 5건 |
| 번호 | ref 번호 건너뜀 후보 133건, ref 범위 변경 25건. 번호 역행 후보는 없음 |
| 빈 문자열 | 990개 필드 후보(일리아스 988, 변신 이야기 2). 대부분 선택적 주석 필드이며 빈 행과는 구분해야 함 |

## 표기·문자 후보

| 작품·권·행 | 데이터 위치 | 관찰 |
|---|---|---|
| 일리아스 1.273 | `data/greek/iliad/data-linesIliad.js`, `principalParts` | `ἔπει사`, `πέ페익아`, `ἐpείσθην`처럼 그리스어 주요형 안에 한글·로마자가 섞임 |
| 일리아스 1.339 | 같은 파일, `lemma` | `μά카ρ`처럼 그리스어 표제어 안에 한글이 섞임 |
| 일리아스 6.465 | `data/greek/iliad/data-linesIliad6.js`, `etymology` | `*b_eud_*`의 밑줄 표기가 마크업 또는 깨진 음운 표기인지 확인 필요 |
| 일리아스 6.466 | 같은 파일, `trans` | 한국어 문장 중간에 아랍 문자 `َه`가 섞임 |

표기 검사에서 그리스어 어형의 비그리스 문자 혼입 189건이 후보로 잡혔습니다. 위 일리아스 사례처럼 실제 오타로 보이는 항목이 있으나, 전체 후보에는 한국어 설명·외국어 인용도 섞일 수 있어 원문 대조가 필요합니다. 그리스어 작품에서 `*weǵ^h-`와 같은 캐럿 표기는 PIE 표기일 수 있으므로 `^a` 마크업과 구별해야 합니다. UTF-8이 아닌 파일이나 대표적인 깨진 인코딩 문자열은 확인되지 않았습니다.

그리스어 원문 단어의 비그리스 문자 후보는 2,995건으로 잡혔지만, 유세비우스·요세푸스의 라틴어 인용과 로마 숫자·고유명사 등이 다수 포함돼 자동 결과만으로는 결함으로 볼 수 없습니다.

## 약어 뒤 행 분리

`etc.`, `e.g.`, `i.e.`, `cf.`, `Dr.`, `Mr.`, `St.`, `vol.`, `p.`, `pp.` 등으로 끝나는 행과, 이어지는 행이 소문자로 시작하는 경우를 검사했습니다. 파싱 가능한 원문 파일에서는 후보가 없었습니다. 이 검사는 약어 목록 기반이므로 목록 밖의 약어는 놓칠 수 있습니다.

## 빈 행 및 구조 오류

| 작품·권·행 | 데이터 파일 | 내용 |
|---|---|---|
| 일리아스 6.257 | `data/greek/iliad/data-linesIliad6.js` | `trans`는 “내용이 256행과 이어짐”이고 `words`가 빈 배열. 의도적인 이어쓰기 자리인지 확인 필요 |
| 일리아스 6.514 | 같은 파일 | 파일 실제 45314행 부근에 `"lemma":- "δέ"`가 있어 데이터 배열 JSON 파싱 실패. 구조 검사에서 이 파일의 나머지 행은 검증되지 않음 |

## 중복 행 후보

완전히 같은 내용을 가진 서로 다른 ref 3,006쌍을 찾았습니다. 반복 구절·정형 문구·성경의 병행 구절일 수 있어 아래는 중복 확정이 아닌 검토 후보입니다.

| 작품 경로 | 후보 수 |
|---|---:|
| greek/eusebius | 164 |
| greek/iliad | 1 |
| greek/josephus_ant | 79 |
| greek/lxxchroniclesa | 2 |
| greek/lxxesdrasb | 1 |
| greek/lxxexodus | 8 |
| greek/lxxezekiel | 34 |
| greek/lxxjeremiah | 5 |
| greek/lxxjob | 12 |
| greek/lxxkingdomsc | 1 |
| greek/lxxkingdomsd | 1 |
| greek/lxxleviticus | 27 |
| greek/lxxnumbers | 71 |
| greek/lxxproverbs | 12 |
| greek/lxxpsalms | 18 |
| greek/lxxsong | 1 |
| greek/lxxzechariah | 1 |
| greek/matthew | 4 |
| greek/revelation | 3 |
| hanmun/daodejing | 7 |
| hanmun/houhanshu | 13 |
| hanmun/hunminjeongeum | 4 |
| hanmun/jingbirok | 83 |
| hanmun/lunyu | 30 |
| hanmun/mengzi | 74 |
| hanmun/samguksagi | 193 |
| hanmun/samgukyusa | 231 |
| hanmun/sanguo | 434 |
| hanmun/sanguozhi | 131 |
| hanmun/shiji | 89 |
| hanmun/sunzi | 2 |
| hanmun/xihanyanyi | 342 |
| hebrew/chroniclesa | 2 |
| hebrew/exodus | 17 |
| hebrew/ezekiel | 36 |
| hebrew/jeremiah | 12 |
| hebrew/job | 13 |
| hebrew/joshua | 1 |
| hebrew/judges | 1 |
| hebrew/kingsa | 4 |
| hebrew/kingsb | 3 |
| hebrew/leviticus | 31 |
| hebrew/numbers | 93 |
| hebrew/proverbs | 3 |
| hebrew/psalms | 26 |
| hebrew/song | 1 |
| hebrew/zechariah | 2 |
| portuguese/brascubas | 82 |
| portuguese/casmurro | 82 |
| portuguese/osmaias | 314 |
| spanish/celestina | 41 |
| spanish/lazarillo | 5 |
| spanish/quijote | 171 |

대표 예: `교회사 10.14`와 `1.22`, `유대 고대사 10.12`와 `1.12`, `삼국지연의 10回.204`와 `1回.227`, `오스 마이아스 10장.63`과 `1장.206`. 각 쌍은 원문 대조 전까지 중복 오류로 확정하지 않았습니다.

## ref 중복·번호 건너뜀

| 유형 | 작품·권·행 | 데이터 파일 | 확인 내용 |
|---|---|---|---|
| 중복 ref 5건 | 일리아스 23.751–23.755 | `data/greek/iliad/data-linesIliad24.js` | 24권 파일에 23권 ref가 있으며, 동일 ref가 `data-linesIliad23.js`에 이미 존재 |
| 번호 건너뜀 133건 | 아래 작품별 요약 | 각 작품의 `data-lines*.js` | 인접 ref 번호가 이어지지 않는 후보. 판본·장절 번호 체계에 따른 차이 가능 |
| ref 범위 변경 25건 | 일리아스·변신 이야기 | `data/greek/iliad/data-linesIliad24.js`, `data/latin/meta/data-linesMeta14.js` | 한 파일 안에서 ref의 작품·권 접두부가 바뀜. 인용문·부록 구성일 수도 있어 확인 필요 |

### 번호 건너뜀 후보: 작품별 건수와 예시

| 작품 경로 | 건수 | 예시 ref |
|---|---:|---|
| greek/acts | 4 | 사도행전 15:35, 24:8 |
| greek/iliad | 9 | Iliad 11.544, 14.270 |
| greek/john | 1 | 요한복음 5:5 |
| greek/luke | 2 | 누가복음 17:37, 23:18 |
| greek/lxxchroniclesa | 3 | 70인역 역대상 1:17, 1:24 |
| greek/lxxchroniclesb | 2 | 70인역 역대하 27:9, 3:13 |
| greek/lxxdaniel | 1 | 70인역 다니엘 3:71 |
| greek/lxxdeuteronomy | 1 | 70인역 신명기 14:15 |
| greek/lxxesdrasb | 9 | 70인역 에스라·느헤미야 13:8, 17:69 |
| greek/lxxesther | 3 | 70인역 에스더 4:7, 9:6 |
| greek/lxxexodus | 10 | 70인역 출애굽기 25:7, 28:29 |
| greek/lxxezekiel | 7 | 70인역 에스겔 1:15, 10:15 |
| greek/lxxgenesis | 2 | 70인역 창세기 31:52, 35:22 |
| greek/lxxjeremiah | 20 | 70인역 예레미야 10:9, 10:11 |
| greek/lxxjob | 2 | 70인역 욥기 23:15, 35:4 |
| greek/lxxjoshua | 5 | 70인역 여호수아 10:16, 20:7 |
| greek/lxxkingdomsa | 6 | 70인역 사무엘상 17:32, 17:42 |
| greek/lxxkingdomsb | 1 | 70인역 사무엘하 23:32 |
| greek/lxxkingdomsc | 16 | 70인역 열왕기상 11:4, 11:25 |
| greek/lxxlamentations | 2 | 70인역 애가 3:25, 3:30 |
| greek/lxxproverbs | 12 | 70인역 잠언 1:17, 11:5 |
| greek/lxxpsalms | 1 | 70인역 시편 115:6 |
| greek/mark | 5 | 마가복음 11:27, 15:29 |
| greek/matthew | 3 | 마태복음 17:22, 18:12 |
| greek/romans | 1 | 로마서 16:25 |
| latin/meta | 5 | Metamorphoses 14.445, 14.483 |

## 빈 문자열 및 번역 공란

빈 문자열 990건은 실제 빈 행이라기보다 다음 선택 필드에 집중됩니다.

| 작품 경로 | 건수 | 예시 |
|---|---:|---|
| greek/iliad | 988 | `Iliad 1.62`의 `gloss_note`, `Iliad 1.93`의 `syntax_extra`, 여러 행의 `textcrit`·`etymology` |
| latin/meta | 2 | `Metamorphoses 13.535`의 `kr_reading` |

별도로 `data/hanmun/sanguo/data-linesSanguo1.js`에서 번역 공란 후보 218행, `data/hebrew/genesis/data-linesGenesis1.js`에서 23행이 보고됐습니다. 두 파일은 전체/부분 원문 전용 데이터일 수 있어 오류로 단정하지 않았습니다.
