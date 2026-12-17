# i18n 번역 검토

## 범위와 방법

- `i18n/en.json`을 영어 기준으로 삼아 8개 번역 파일을 비교했습니다. 각 파일의 키 수, 빠진 키·추가 키, 영어 값과 완전히 같은 값, `{숫자}` 자리표시자를 확인했습니다.
- 현재 구조에는 `ko.json`이 없습니다. 한국어 원문 문구가 JSON의 키로 쓰이며, 영어와 8개 번역 파일은 그 키를 기준으로 값을 제공합니다.
- 문구의 자연스러움은 대표적인 UI 용어와 긴 설정 레이블을 중심으로 읽어 검토했습니다. 모든 문구의 원어민 교정이나 화면별 실제 폭 측정은 하지 않았습니다.
- JSON과 [shell.html](../shell.html)은 수정하지 않았습니다.

## 키·영문 잔류 검사

| 언어 | 키 수 | 빠진 키 | 추가 키 | 영어와 완전히 같은 값 |
|---|---:|---:|---:|---:|
| 영어 기준 | 2,198 | — | — | — |
| zh-Hans | 2,198 | 0 | 0 | 0 |
| zh-Hant | 2,198 | 0 | 0 | 0 |
| 스페인어 | 2,198 | 0 | 0 | 195 |
| 포르투갈어 | 2,198 | 0 | 0 | 199 |
| 러시아어 | 2,198 | 0 | 0 | 15 |
| 독일어 | 2,198 | 0 | 0 | 243 |
| 프랑스어 | 2,198 | 0 | 0 | 269 |
| 이탈리아어 | 2,198 | 0 | 0 | 200 |

동일한 값은 주로 작품·인명, `LXX Daniel`, `Dom Casmurro`, `Cantar {0}` 같은 고유명사·음역명과 국제적으로 공유되는 용어입니다. `pronominal`, `adjectival`, `ottava rima` 등 문법·운율 용어도 있어, 일치 건수만으로 미번역 오류라고 단정하지 않았습니다. 확인한 범위에서 일반 UI 문구가 통째로 영어로 남은 명확한 사례는 발견하지 못했습니다.

모든 번역에서 영어 기준 키가 빠지거나 추가된 경우는 없었고, `{0}` 형태의 자리표시자 개수·이름 불일치도 없었습니다.

## 번역 제안

| 위치 | 현재 번역 | 제안 | 이유 |
|---|---|---|---|
| [i18n/es.json:798](../i18n/es.json), [i18n/pt.json:798](../i18n/pt.json) | ES `¿Cuáles son los tiempos principales de esta palabra?` / PT `Quais são os tempos principais desta palavra?` | ES `¿Cuáles son las formas principales de esta palabra?` / PT `Quais são as formas principais desta palavra?` | “principal parts”는 동사의 주요 형태들을 뜻하므로 `tiempos/tempos`(시제)보다 `formas`(형태)가 정확합니다. |
| [i18n/fr.json:798](../i18n/fr.json) | `Quels sont les temps primitifs de ce mot ?` | `Quelles sont les formes principales de ce mot ?` | `temps primitifs`는 원문의 “주요형”보다 시제·원시 형태로 읽힐 수 있습니다. |
| [i18n/it.json:798](../i18n/it.json) | `Quali sono i paradigmi di questa parola?` | `Quali sono le forme principali di questa parola?` | `paradigmi`도 문법 용어로 가능하지만, 영어 기준의 “principal parts” 의미를 직접 전달하는 표현을 제안합니다. |

## 길이 확인 후보

| 위치 | 문자열 | 길이 | 검토 의견 |
|---|---|---:|---|
| [shell.html:4244](../shell.html), [i18n/fr.json:528](../i18n/fr.json) | `Télécharger automatiquement les modifications` | 프랑스어 45자 (영어 기준 21자) | 숫자 입력 칸과 한 줄에 놓인 설정 레이블입니다. 좁은 화면에서 줄바꿈·입력 칸 겹침이 없는지 확인할 후보입니다. 번역이 잘못됐다는 뜻은 아니며, 짧게 줄이면 `Téléchargement auto des modifications`를 고려할 수 있습니다. |
| [i18n/de.json:528](../i18n/de.json), [i18n/es.json:528](../i18n/es.json), [i18n/pt.json:528](../i18n/pt.json) | 독일어 36자, 스페인어·포르투갈어 각 33자 | 영어 기준 21자 | 같은 설정 레이블의 확장 번역입니다. 실제 화면 폭에서 함께 확인하는 편이 좋습니다. |
