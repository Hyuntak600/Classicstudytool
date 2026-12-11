# 서재(Seojae) 데이터 자동화 마스터 빌더 운영 가이드

전 작품(197개 작품 · 3,610개 권/장)의 원문 분석 데이터를 Google Gemini API로 안전하게 자동 생성·검증·저장하는 스크립트입니다.

## 1. 초기 설정 (로컬 터미널)

```bash
cp .env.example .env
# .env 파일을 열어 GEMINI_API_KEY=... 에 실제 Gemini API 키를 입력
```

- 외부 `npm install` 없이 **Node.js 22+**만으로 즉시 실행됩니다.
- `.env` 및 `data/.cost-ledger.json`, `data/.review-notes.json`, `data/.build-progress.json`은 `.gitignore`로 자동 보호됩니다.

## 2. 현황 조회 및 Dry-Run (무료 · API 호출 0회)

```bash
# 전 작품 현황 + 이번 달(호주 멜버른 기준) 요금 누적 조회
node scripts/master_builder.mjs --status

# 특정 작품의 권/장별 세부 현황
node scripts/master_builder.mjs --status --work=iliad --detail

# API 호출 없이 처리 예정 배치 미리보기
node scripts/master_builder.mjs --work=iliad --book=4 --limit=6 --dry-run

# 검증 로직 오프라인 단위 테스트
node --test scripts/test_master_builder.mjs
```

## 3. 실제 데이터 생성 실행 예시

```bash
# 기본 주력 모델(gemini-2.5-flash-lite), 1회 한도 A$2.50 (기본값)
node scripts/master_builder.mjs --work=iliad --book=4

# 소액 테스트 (1회 한도 A$0.50, 최대 10행)
node scripts/master_builder.mjs --work=iliad --book=3 --max-aud=0.50 --limit=10

# 고품질 모델(gemini-2.5-flash) 사용
node scripts/master_builder.mjs --work=herodotus --book=1 --quality --max-aud=1.50

# 여러 작품/권 범위 지정
node scripts/master_builder.mjs --work=genesis,meta --book=1-3 --max-aud=2.00
```

## 4. 안전장치 요약

| 항목 | 설정 |
|---|---|
| 모델 | 기본 `gemini-2.5-flash-lite` / `--quality` 시 `gemini-2.5-flash` (Explicit Context Caching 미사용) |
| 호출 단위 | 2행(절) 배치 × 동시 3병렬 × 재시도 0회 |
| 3중 요금 브레이크 | ① 1회 A$2.50(`--max-aud`) ② 월 누적 A$12.00(1 USD = 1.55 AUD, AEDT/AEST 기준) ③ 연속 3회 에러 즉시 중단 |
| Hard 차단 | `MAX_TOKENS` 잘림, `ref` 불일치, 필수 필드 공백, 그리스어 6슬롯/라틴어 4슬롯 `principalParts` 오류, 히브리어 `root` 누락 → 저장 금지(`plain: true` 유지) |
| Soft 저장 | 필수 필드 충족 + 문장 수/실명 서지 인용 미달만 있을 때 → 저장 후 `data/.review-notes.json` 기록 |
| Atomic Write | `data/*.tmp.js` 쓰기 → `node --check` 문법 검증 → `rename` 원자적 교체 |
| 완벽 이어하기 | 이미 완성된(`!plain`) 행은 100% 건너뛰고 멈춘 지점부터 자동 재개 |
