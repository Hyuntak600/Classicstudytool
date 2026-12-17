import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'i18n');
const languages = ['en', 'zh-Hans', 'zh-Hant', 'es', 'pt', 'ru', 'de', 'fr', 'it'];
const keysPath = path.join(dir, 'keys.json');
const keys = JSON.parse(fs.readFileSync(keysPath, 'utf8'));

if (!Array.isArray(keys) || keys.some(key => typeof key !== 'string')) {
  throw new Error('i18n/keys.json은 문자열 배열이어야 합니다.');
}

let hasMissing = false;
for (const language of languages) {
  const file = path.join(dir, `${language}.json`);
  const translations = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!translations || Array.isArray(translations) || typeof translations !== 'object') {
    throw new Error(`${language}.json은 번역 객체여야 합니다.`);
  }
  const missing = keys.filter(key => !Object.hasOwn(translations, key));
  if (missing.length) {
    hasMissing = true;
    console.error(`${language}: ${missing.length}개 키 누락`);
    for (const key of missing) console.error(`  - ${key}`);
  } else {
    console.log(`${language}: 모든 ${keys.length}개 키가 있습니다.`);
  }
}

if (hasMissing) process.exitCode = 1;
