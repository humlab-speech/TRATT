import { describe, expect, it } from 'vitest';
import { OEvent, OEventLevel, OLabel } from '../annotjson';
import { PraatTextgridConverter } from './PraatTextgridConverter';
import { BASE, SYNTH_END, audiofile, makeSyntheticAnnot } from './spec-helpers';

const exportOf = (eventFirst: boolean) => {
  const ann = makeSyntheticAnnot();
  if (eventFirst) {
    ann.levels.unshift(
      new OEventLevel('EV', [new OEvent(1, 1000, [new OLabel('EV', 'x')])]),
    );
  }
  return new PraatTextgridConverter().export(ann, {
    ...audiofile,
    duration: SYNTH_END,
  }).file!.content;
};
const numbering = (content: string) => ({
  size: Number(/size = (\d+)/.exec(content)![1]),
  items: Array.from(content.matchAll(/^\s*item \[(\d+)\]:/gm), (m) =>
    Number(m[1]),
  ),
});

describe('TextGrid export item numbering', () => {
  it('control: segment-only export numbers 1..size', () => {
    const { size, items } = numbering(exportOf(false));
    expect(items).toEqual(Array.from({ length: size }, (_, i) => i + 1));
  });

  it('an event tier must not shift the segment tier out of range', () => {
    const exported = exportOf(true);
    const { size, items } = numbering(exported);
    expect(items).toEqual(Array.from({ length: size }, (_, i) => i + 1));
    const back = new PraatTextgridConverter().import(
      {
        name: `${BASE}.TextGrid`,
        type: 'text/plain',
        content: exported,
        encoding: 'UTF-8',
      },
      audiofile,
    );
    expect(back.error).toBe('');
  });
});
