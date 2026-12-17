# 행 첫 단어의 숫자 검사

> `data-lines*.js` 원문 분석 파일에서 `plain: true`가 아닌 행의 첫 단어가 숫자만으로 된 경우를 찾았습니다. `data/trans` 번역 파일은 구조가 달라 제외했습니다.
> 자동 수정하지 않았으며, 숫자 표기가 실제 원문인지 행 번호가 잘못 들어간 것인지는 확인이 필요합니다.
> 검사 파일: 3211개 (제외: data/latin/meta/data-linesMeta14.js)
> 후보: 1행
> 데이터 구조를 읽지 못한 행/파일: 1개

| 데이터 파일 | 배열 행 | ref (작품·권·행) | 첫 단어 |
|---|---:|---|---:|
| `data/greek/iliad/data-linesIliad6.js` | 458 | Iliad 6.461 | 461 |

## 구조가 잘못되어 JSON 판독이 불가능한 행

| 파일 | 배열 행 | 사유 |
|---|---:|---|
| `data/greek/iliad/data-linesIliad6.js` | 511 | No number after minus sign in JSON at position 1686 (line 31 column 18) |
