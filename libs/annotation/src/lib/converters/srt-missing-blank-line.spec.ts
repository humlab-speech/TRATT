import { describe, expect, it } from 'vitest';
import { SRTConverter } from './SRTConverter';
import { BASE, audiofile } from './spec-helpers';

const cues = [1, 2, 3].map(
  (i) => `${i}\n00:00:0${i},000 --> 00:00:0${i},900\ncue ${i}`,
);
const importSrt = (content: string) =>
  new SRTConverter().import(
    { name: `${BASE}.srt`, type: 'text/plain', content, encoding: 'UTF-8' },
    audiofile,
  );

describe('SRT cue separators', () => {
  it.each(['\n', '\r\n'])('rejects cues without a blank line (%j)', (eol) => {
    const result = importSrt(cues.join('\n').replace(/\n/g, eol));
    expect(result.error).toContain('Missing blank line');
    expect(result.annotjson).toBeUndefined();
  });

  it.each(['\n', '\r\n'])('imports properly separated cues (%j)', (eol) => {
    const result = importSrt(cues.join('\n\n').replace(/\n/g, eol));
    expect(result.error).toBe('');
  });
});
