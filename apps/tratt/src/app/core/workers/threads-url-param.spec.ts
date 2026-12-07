import { describe, expect, it } from '@jest/globals';
import { readFileSync } from 'fs';
import { join } from 'path';
import { ortThreadsOverrideField } from './ort-threads';

const main = readFileSync(join(__dirname, '../../../main.ts'), 'utf8');
const ort = readFileSync(join(__dirname, 'ort-threads.ts'), 'utf8');

describe('the documented ?threads override survives boot', () => {
  const keepList = /\[([^\]]*)\][^]*?url\.searchParams/.exec(main)?.[1] ?? '';
  const documentedParam = /export const THREADS_URL_PARAM = '([^']+)'/.exec(
    ort,
  )?.[1];

  it('both sides of the invariant were actually found (no vacuous pass)', () => {
    expect(documentedParam).toBe('threads');
    expect(keepList.split(',').filter((s) => s.trim()).length).toBeGreaterThan(
      10,
    );
  });

  it('the keep-list contains the param ort-threads documents', () => {
    expect(keepList).toContain(`'${documentedParam}'`); // fails today
  });
});

describe('the override reaches the runtime that advertises it', () => {
  const { ortThreadsOverrideFromUrl } = require('./ort-threads');

  it('the reader takes the value from the page search string, and rejects junk', () => {
    expect(ortThreadsOverrideFromUrl('?debug=1&threads=2')).toBe(2);
    expect(ortThreadsOverrideFromUrl('?threads=8')).toBe(8);
    expect(ortThreadsOverrideFromUrl('?debug=1')).toBeUndefined();
    expect(ortThreadsOverrideFromUrl('?threads=abc')).toBeUndefined();
    expect(ortThreadsOverrideFromUrl('?threads=0')).toBeUndefined();
    expect(ortThreadsOverrideFromUrl('')).toBeUndefined();
  });

  it('the worker-message field is built from exactly that reader', () => {
    const src = readFileSync(join(__dirname, 'ort-threads.ts'), 'utf8');
    const body = src.slice(
      src.indexOf('export function ortThreadsOverrideField'),
    );
    expect(body).toContain('ortThreadsOverrideFromUrl()');
    expect(ortThreadsOverrideField()).toEqual({}); // jsdom search is empty
  });

  it('every worker send site spreads that field, and every worker applies it', () => {
    for (const s of [
      'local-transcription',
      'local-translation',
      'local-diarization-runtime',
    ]) {
      const src = readFileSync(
        join(__dirname, `../shared/service/${s}.service.ts`),
        'utf8',
      );
      expect(src).toContain('...ortThreadsOverrideField()');
    }
    for (const w of [
      'whisper-transcription',
      'translation',
      'pyannote-diarization',
    ]) {
      const src = readFileSync(join(__dirname, `${w}.worker.ts`), 'utf8');
      expect(src).toMatch(
        /configureOrtThreads\([\s\S]{0,200}?data\.numThreads/,
      );
    }
  });
});
