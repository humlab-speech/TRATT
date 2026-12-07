import { describe, expect, it } from 'vitest';
import { OSegment } from '../annotjson';
import { ELANConverter } from './ELANConverter';
import { BASE, audiofile } from './spec-helpers';

const imp = (name: string, content: string, conv: any) =>
  conv.import(
    { name, type: 'text/plain', content, encoding: 'UTF-8' },
    audiofile,
  );
const ts = (id: string, v: number) =>
  `<TIME_SLOT TIME_SLOT_ID="${id}" TIME_VALUE="${v}"/>`;
const cue = (id: string, t1: string, t2: string, val: string) =>
  `<ANNOTATION><ALIGNABLE_ANNOTATION ANNOTATION_ID="${id}" TIME_SLOT_REF1="${t1}" TIME_SLOT_REF2="${t2}"><ANNOTATION_VALUE>${val}</ANNOTATION_VALUE></ALIGNABLE_ANNOTATION></ANNOTATION>`;
const tier = (name: string, ann: string) =>
  `<TIER LINGUISTIC_TYPE_REF="default" TIER_ID="${name}">${ann}</TIER>`;
const slots = [
  ts('ts1', 0),
  ts('ts2', 1000),
  ts('ts3', 3000),
  ts('ts4', 4000),
  ts('ts5', 2000),
];
const doc = `<?xml version="1.0" encoding="UTF-8"?>
<ANNOTATION_DOCUMENT AUTHOR="" DATE="2020-01-01T00:00:00+01:00" FORMAT="3.0" VERSION="3.0" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="http://www.mpi.nl/tools/elan/EAFv3.0.xsd">
<HEADER MEDIA_FILE="" TIME_UNITS="milliseconds"><MEDIA_DESCRIPTOR MEDIA_URL="a.wav" RELATIVE_MEDIA_URL="./a.wav" MIME_TYPE="audio/x-wav"/></HEADER>
<TIME_ORDER>${slots.join('')}</TIME_ORDER>
${tier('A', cue('a1', 'ts1', 'ts2', 'one') + cue('a2', 'ts3', 'ts4', 'two'))}
${tier('B', cue('b1', 'ts5', 'ts3', 'bee'))}
<LINGUISTIC_TYPE LINGUISTIC_TYPE_ID="default" TIME_ALIGNABLE="true"/>
</ANNOTATION_DOCUMENT>`;

const levels = () => {
  const r = imp(`${BASE}.eaf`, doc, new ELANConverter());
  expect(r.error).toBe('');
  return r.annotjson!.levels;
};

describe('ELAN gap padding is per tier', () => {
  it('control: the first tier starts with a pad at 0 (green before and after)', () => {
    const a = levels().find((l) => l.name === 'A')!;
    expect((a.items[0] as OSegment).sampleStart).toBe(0);
  });

  it('the second tier is padded from its own start, not from the first tier end', () => {
    const b = levels().find((l) => l.name === 'B')!;
    expect((b.items[0] as OSegment).sampleStart).toBe(0);
  });

  it('puts cues listed out of order into time order', () => {
    const swapped = doc.replace(
      cue('a1', 'ts1', 'ts2', 'one') + cue('a2', 'ts3', 'ts4', 'two'),
      cue('a2', 'ts3', 'ts4', 'two') + cue('a1', 'ts1', 'ts2', 'one'),
    );
    const read = (content: string) =>
      (
        imp(`${BASE}.eaf`, content, new ELANConverter()).annotjson!.levels[0]
          .items as OSegment[]
      ).map((s) => [s.sampleStart, s.sampleDur, s.labels[0].value]);

    expect(swapped).not.toBe(doc);
    expect(read(swapped)).toEqual(read(doc));
  });
});
