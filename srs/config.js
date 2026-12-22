// 단어장 암기 점수 설정 — 값을 조정할 때는 이 파일만 고친다.
// 고친 뒤: node scripts/srs_inline.mjs (shell.html 에 복사)  →  npm test
// 실제 사용 기록으로 조정하는 법은 docs/srs.md '조정하기' 참고.
export const SRS_CONFIG = {
  // 점수(0~100)
  startScore: 10,          // 새 단어의 시작 점수 (10 아래로 떨어지면 빨강 — 별표만 누르고 방치한 단어)
  practiceGain: 20,        // 연습하기에서 맞힐 때 오르는 점수(운영자 2026-12-22). 몰아서 맞히면 crammingGain 배
  practiceCap: 89,         // 연습만으로는 이 점수까지만 — 90 이상은 시험보기로만 오른다
  examScore: 90,           // 시험보기에서 처음 맞히면 점수를 이 값으로(10~90 노랑, 90 이상 초록)
  examMinStability: 3,     // 그때 안정도는 적어도 이 날 수(90점이 바로 꺼지지 않게)
  examStep: 0.5,           // 90 이상에서 시험을 또 맞히면 남은 거리(100−점수)의 이만큼 더 오른다 → 90 → 95 → 97.5 → 98.75 → 100
  examGrowth: 2.2,         // 그때마다 안정도 ×이 값 → 복습 간격이 점점 길어진다
  perfectAt: 99,           // 맞힌 뒤 점수가 이 이상이면 100 으로
  masteredDueRatio: 0.95,  // 외운(90 이상) 단어는 점수가 마지막 최고점의 이 비율 아래로 내려가면 시험 복습에 나온다
  examWrongHigh: { scoreMul: 0.93, stabilityMul: 0.3 },   // 90 이상에서 시험을 틀리면: 점수 ×, 안정도 × → 떨어지는 속도가 빨라진다
  masteredAt: 90,          // 맞힌 직후 점수가 이 값 이상이면 '외움'
  bands: [30, 60, 90],     // 0~30 새로 익히기 · 30~60 다시 보기 · 60~90 굳히기 · 90 이상 외움

  // 복습
  reviewLine: 70,          // 지금 점수가 이 아래로 내려가면 '오늘 복습'
  masteredReviewLine: 70,  // 외운 단어는 이 아래로 내려갈 때만 복습에 나온다
  minGapHours: 8,          // 마지막 복습 뒤 이만큼은 다시 내지 않는다(같은 자리 되풀이 방지)

  // 감소: 지금 점수 = 최고점 × decayBase^(지난 날 / 안정도). 안정도(일) = 점수가 최고점의 90% 로 떨어지는 날 수
  decayBase: 0.9,
  startStability: 1,       // 새 단어의 안정도(일)
  minStability: 0.25,
  maxStability: 365,

  // 맞힘: 최고점이 100 쪽으로 gain×가중치×간격만큼 다가가고, 안정도는 ×(1 + growth×가중치×간격)
  gain: 0.35,
  growth: 1.2,
  partialGain: 0.12,       // 거의 맞음
  partialGrowth: 0.3,
  // 간격 = 지난 날 / 안정도 를 이 범위로 자른 값. 같은 자리에서 몰아서 맞히면 덜 오른다
  spacingMin: 0.15,
  spacingMax: 1.5,
  gainSpacingFloor: 0.7,   // 복습할 차례에 맞히면 점수 상승을 이 아래로 깎지 않는다
  crammingGain: 0.3,       // 마지막 복습에서 minGapHours 안에 다시 맞히면(몰아서 연습) 점수 상승 배율

  // 외운 단어를 연속으로 맞히면 안정도 배율에 streakBonus × min(연속 정답 수, streakCap) 을 더한다
  streakBonus: 0.3,
  streakCap: 5,

  // 틀림
  wrongScoreMul: 0.5,           // 최고점 ×
  wrongStabilityMul: 0.5,       // 안정도 ×
  wrongMaxStability: 4,         // 틀리면 안정도를 이 날 수 이하로(다시 자주 복습)
  masteredLapseScore: 55,       // 외운 단어를 틀리면 최고점을 이 값 이하로
  masteredLapseStabilityMul: 0.3,
  masteredLapseMaxStability: 3, // 외운 단어를 틀리면 안정도를 이 날 수 이하로

  // 시험 유형별 가중치: 뜻 고르기 < 원어 쓰기·빈칸 < 문법 분석·주요형
  typeWeight: { choose: 0.6, self: 0.8, meaning: 1.0, write: 1.2, cloze: 1.2, parse: 1.5, pparts: 1.5 },

  // 자주 틀린 단어: 시도 minAttempts 번 이상이고 정답률이 maxAccuracy 미만
  oftenMissed: { minAttempts: 3, maxAccuracy: 0.6 },

  // 복습 결과 기록(조정용). 이 기기에만 둔다
  log: { maxEntries: 5000, maxDays: 180 },

  // 예전 칸(0~5칸, 1·3·7·14·30일) → 최고점
  legacyBoxScore: [10, 40, 55, 70, 80, 88],
  legacyMasteredScore: 92,
  legacyMasteredStability: 30,
};
