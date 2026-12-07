import { describe, expect, it } from 'vitest';
import { OSegment } from '../annotjson';
import { PraatTableConverter } from './PraatTableConverter';
import { BASE, audiofile } from './spec-helpers';

const SR = audiofile.sampleRate;

type Row = [number, string, string, number];

/** [startSample, durationInSamples, text] per tier */
function importRows(rows: Row[]) {
  const content =
    'tmin\ttier\ttext\ttmax\n' + rows.map((r) => r.join('\t')).join('\n') + '\n';
  const result = new PraatTableConverter().import(
    { name: `${BASE}.Table`, type: 'text/plain', content, encoding: 'UTF-8' },
    audiofile,
  );
  expect(result.error).toBe('');
  return result.annotjson!.levels.map((level) =>
    (level.items as OSegment[]).map((s) => [
      s.sampleStart,
      s.sampleDur,
      s.labels[0].value,
    ]),
  );
}

const unit = (from: number, to: number, text: string) => [
  Math.round(from * SR),
  Math.round((to - from) * SR),
  text,
];

describe('Praat .Table import', () => {
  const twoTiers = [
    [unit(0, 10, 'a1'), unit(10, 20, 'a2')],
    [unit(0, 5, 'b1'), unit(5, 20, 'b2')],
  ];

  it('keeps every tier of a table grouped by tier (what TRATT exports)', () => {
    expect(
      importRows([
        [0, 'A', 'a1', 10],
        [10, 'A', 'a2', 20],
        [0, 'B', 'b1', 5],
        [5, 'B', 'b2', 20],
      ]),
    ).toEqual(twoTiers);
  });

  it('keeps every tier of a table with interleaved rows', () => {
    expect(
      importRows([
        [0, 'A', 'a1', 10],
        [0, 'B', 'b1', 5],
        [5, 'B', 'b2', 20],
        [10, 'A', 'a2', 20],
      ]),
    ).toEqual(twoTiers);
  });

  it('pads sub-second and leading gaps', () => {
    expect(
      importRows([
        [5, 'T', 'a', 6],
        [6.4, 'T', 'b', 7],
      ]),
    ).toEqual([
      [unit(0, 5, ''), unit(5, 6, 'a'), unit(6, 6.4, ''), unit(6.4, 7, 'b')],
    ]);
  });

  it('adds no filler between contiguous rows with many decimals', () => {
    let time = 0;
    const rows: Row[] = Array.from({ length: 500 }, (_, i) => {
      const from = time;
      time += 0.2 + ((i * 7919) % 1000) / 333.7;
      return [from, 'T', `w${i}`, time];
    });
    const [units] = importRows(rows);
    expect(units.length).toBe(rows.length);
  });
});
