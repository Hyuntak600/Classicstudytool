import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const shell = fs.readFileSync(new URL('../shell.html', import.meta.url), 'utf8');
const start = shell.indexOf('function loadVocabMemorized() {');
const end = shell.indexOf('function srsStatusText(', start);
if (start < 0 || end < 0) throw new Error('shell.html의 복습 계산 코드 범위를 찾지 못했습니다.');
const reviewCode = shell.slice(start, end);

function createHarness(initialTime) {
  const values = new Map();
  const clock = { now: initialTime };
  class ClockDate extends Date {
    constructor(...args) {
      super(...(args.length ? args : [clock.now]));
    }

    static now() {
      return clock.now;
    }
  }
  const localStorage = {
    getItem(key) {
      return values.has(key) ? values.get(key) : null;
    },
    setItem(key, value) {
      values.set(key, String(value));
    },
    removeItem(key) {
      values.delete(key);
    },
  };
  const context = vm.createContext({ Date: ClockDate, localStorage, lsFailWarn() {} });
  vm.runInContext(
    `${reviewCode}
globalThis.review = { rateSrs, dayKey, logStudy, studyStreak };`,
    context,
    { filename: 'shell.html' },
  );
  return {
    clock,
    review: context.review,
    read(key) {
      return JSON.parse(localStorage.getItem(key) || '{}');
    },
  };
}

const item = { ref: 'Iliad 1.1', wIdx: 0 };
const dayAt = (offset, hour = 12) => {
  const date = new Date(2025, 0, 1, hour);
  date.setDate(date.getDate() + offset);
  return date.getTime();
};

test('처음 맞힌 단어는 1일 뒤 복습으로 예약된다', () => {
  const now = dayAt(0);
  const h = createHarness(now);

  h.review.rateSrs('iliad', 1, item, 'g2k', true);

  const entry = h.read('vocabSrs').iliad['1']['Iliad 1.1::0'].g2k;
  assert.equal(entry.b, 1);
  assert.equal(entry.due, now + 86400000);
  assert.deepEqual(h.read('vocabLog')[h.review.dayKey(now)], [1, 1]);
});

test('복습할 차례에 맞히면 간격이 늘고, 틀리면 즉시 복습으로 돌아간다', () => {
  const now = dayAt(0);
  const h = createHarness(now);

  h.review.rateSrs('iliad', 1, item, 'g2k', true);
  h.clock.now += 86400001;
  h.review.rateSrs('iliad', 1, item, 'g2k', true);

  let entry = h.read('vocabSrs').iliad['1']['Iliad 1.1::0'].g2k;
  assert.equal(entry.b, 2);
  assert.equal(entry.due, h.clock.now + 3 * 86400000);

  h.clock.now = entry.due + 1;
  h.review.rateSrs('iliad', 1, item, 'g2k', false);
  entry = h.read('vocabSrs').iliad['1']['Iliad 1.1::0'].g2k;
  assert.equal(entry.b, 0);
  assert.equal(entry.m, 1);
  assert.equal(entry.due, h.clock.now);
});

test('자정 전후 학습은 현지 날짜별로 기록되고 연속일에 포함된다', () => {
  const beforeMidnight = new Date(2025, 5, 10, 23, 59, 59).getTime();
  const afterMidnight = new Date(2025, 5, 11, 0, 0, 1).getTime();
  const h = createHarness(beforeMidnight);

  h.review.logStudy(true);
  h.clock.now = afterMidnight;
  h.review.logStudy(false);

  const log = h.read('vocabLog');
  assert.deepEqual(log[h.review.dayKey(beforeMidnight)], [1, 1]);
  assert.deepEqual(log[h.review.dayKey(afterMidnight)], [1, 0]);
  assert.equal(h.review.studyStreak(), 2);
});

test('오늘 기록이 없으면 어제까지 세고, 며칠 비우면 연속일이 끊긴다', () => {
  const h = createHarness(dayAt(0));
  for (let offset = 0; offset < 3; offset++) {
    h.clock.now = dayAt(offset);
    h.review.logStudy(true);
  }

  h.clock.now = dayAt(3);
  assert.equal(h.review.studyStreak(), 3);
  h.clock.now = dayAt(5);
  assert.equal(h.review.studyStreak(), 0);

  h.review.logStudy(false);
  assert.equal(h.review.studyStreak(), 1);
  h.clock.now = dayAt(6);
  h.review.logStudy(true);
  assert.equal(h.review.studyStreak(), 2);
});
