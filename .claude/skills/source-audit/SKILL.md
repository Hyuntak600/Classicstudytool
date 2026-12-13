---
name: source-audit
description: 원문 데이터의 출처·라이선스·본문 정확성 점검. 작품별 출처 줄 모으기, 분석본 본문을 원본 TEI(Perseus·OGL)와 행 단위로 대조, 원문 낱말·원형·주요형 속 한글·로마자 깨짐과 권 번호가 틀린 ref 찾기. "라이선스", "저작권", "출처", "판본", "about.html", "원본이랑 같아?", "데이터 깨졌어"라는 말이 나오거나, 새 작품·권을 채운 뒤, 배포 전 점검이면 이 스킬을 쓴다.
---

# source-audit — 출처·라이선스·데이터 점검

스크립트는 모두 읽기만 한다. 저장소 뿌리에서 실행한다.

## 1. 출처 줄 모으기
```bash
node .claude/skills/source-audit/scripts/survey-sources.mjs data
```
"출처 줄 없음"인 작품은 about.html 표가 유일한 근거다. 표와 데이터가 맞는지 본다.

## 2. 원본과 대조 (운문)
```bash
node .claude/skills/source-audit/scripts/compare-tei.mjs data/greek/iliad <TEI 주소> grc 8
node .claude/skills/source-audit/scripts/compare-tei.mjs data/latin/meta <TEI 주소> lat 8
```
- TEI 주소는 `references/licenses.md` 표에 있다(about.html의 "원본 XML" 링크와 같다).
- 읽는 법: 완전일치가 90%를 넘으면 그 원본에서 온 본문이다. "생략부호만 다름"은 문제가 아니다. "낱말이 다름"은 옮기다 생긴 오류이거나 다른 판본의 읽기다. "원본에 없는 번호"는 대개 권 번호가 틀린 ref다.
- 산문(헤로도토스·플라톤·투키디데스 등)은 TEI가 단락 단위라 이 행 대조가 맞지 않는다.

## 3. 깨짐 검사
```bash
node .claude/skills/source-audit/scripts/scan-data.mjs data [작품 폴더 이름]
```
다음을 찾는다.
1. 원문 낱말 속 다른 문자 (`ἱκό메σθα`, `tὸν`, `inheritdoc`)
2. 원형·주요형 속 한글·로마자 (`πέ페익아`). 뒤에 붙은 조사 "의·에서"는 정상이라 잡지 않는다.
3. 닫는 따옴표 겹침
4. 파일 권 번호와 다른 ref (`Iliad 24` 파일 속 `Iliad 6.718`)

## 고칠 때
- 값 하나만 그 자리에서 바꾼다(파일을 다시 직렬화하지 않는다). 바꾼 파일은 `node --check`.
- 원문 낱말은 같은 행의 원본 TEI에서 맞는 낱말을 찾아 쓴다. 추측으로 채우지 않는다. 확신이 없으면 목록으로 남겨 사용자에게 알린다.
- ref는 사용자 메모·내 번역 키에 들어가므로 마이그레이션 없이 바꾸지 않는다(shell-patch 스킬 참고).
- 헤로도토스는 다른 작업 트리(`../cst-herodotus`)에서 채우는 중이다. 여기서 고치지 말고 개수만 알린다.
- 마스터 렉시콘(`data/lexicons/lexicon-greek.json`)이 깨져 있으면 새로 채우는 권으로 번진다. 데이터를 고친 뒤 렉시콘도 같이 본다.

## 라이선스 판단
`references/licenses.md`에 확인한 출처·조건·의무를 정리해 두었다. about.html을 고치기 전에 읽는다. 새 출처를 쓰면 그 저장소의 LICENSE·README와 TEI 머리의 `<licence>`를 직접 확인하고, 확인한 날짜와 함께 표에 더한다. 확인 전에 추측으로 적지 않는다.
