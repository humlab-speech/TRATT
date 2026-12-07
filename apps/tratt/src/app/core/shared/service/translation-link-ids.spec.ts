import { describe, expect, it } from '@jest/globals';
import {
  OAnnotJSON,
  OLabel,
  OLink,
  OSegment,
  OSegmentLevel,
} from '@tratt/annotation';
import { getEnglishLanguageLabel } from '@tratt/utilities';
import { appendTranslatedLevel } from './translation-merge';

const SR = 48000;
const SOURCE_IDS = [5, 9, 12];
const TEXTS = ['alpha', 'bravo', 'charlie'];
const SOURCE_LANG = 'sv';
const TARGET_LANG = 'en';
const srcName = getEnglishLanguageLabel(SOURCE_LANG);
void getEnglishLanguageLabel(TARGET_LANG);

function build(): { annotJson: OAnnotJSON; source: OSegmentLevel<OSegment> } {
  const source = new OSegmentLevel<OSegment>(
    srcName,
    SOURCE_IDS.map(
      (id, i) =>
        new OSegment(id, i * 48000, 48000, [new OLabel(srcName, TEXTS[i])]),
    ),
  );
  const other = new OSegmentLevel<OSegment>(
    'Speaker',
    [1, 2, 3].map(
      (id) => new OSegment(id, 0, 48000, [new OLabel('Speaker', `spk${id}`)]),
    ),
  );
  return {
    annotJson: new OAnnotJSON(
      'a.wav',
      'a',
      SR,
      [source, other],
      [new OLink(9, 2)],
    ),
    source,
  };
}

const call = (
  annotJson: OAnnotJSON,
  source: OSegmentLevel<OSegment>,
): OAnnotJSON =>
  appendTranslatedLevel(
    annotJson,
    source as never,
    SOURCE_IDS.map((_, i) => ({ id: i, text: `t${i}` })) as never,
    { sourceLanguage: SOURCE_LANG, targetLanguage: TARGET_LANG },
  );

const resolve = (annot: OAnnotJSON, id: number): string | undefined => {
  for (const lvl of annot.levels) {
    for (const item of (lvl as unknown as OSegmentLevel<OSegment>).items ??
      []) {
      if (item.id === id) {
        return `${lvl.name}:${item.labels?.[0]?.value}`;
      }
    }
  }
  return undefined;
};

const itemsOf = (annot: OAnnotJSON, index: number): OSegment[] => {
  const lvl = annot.levels[index] as unknown as OSegmentLevel<OSegment>;
  expect(lvl).toBeDefined();
  return lvl.items ?? [];
};
const sourceCopy = (annot: OAnnotJSON) => itemsOf(annot, 0);
const targetCopy = (annot: OAnnotJSON) =>
  itemsOf(annot, annot.levels.length - 1);
const idsOf = (items: OSegment[]) => items.map((i) => i.id);
const howManyWithId = (annot: OAnnotJSON, id: number): number =>
  annot.levels.reduce(
    (n, l) =>
      n +
      ((l as unknown as OSegmentLevel<OSegment>).items ?? []).filter(
        (i) => i.id === id,
      ).length,
    0,
  );

describe('machine translation must not retarget links', () => {
  it('control: the probe annotation is internally consistent before the call', () => {
    const { annotJson } = build();
    for (const l of annotJson.links) {
      expect(resolve(annotJson, l.fromID)).not.toBeUndefined();
      expect(resolve(annotJson, l.toID)).not.toBeUndefined();
    }
    expect(annotJson.levels).toHaveLength(2);
  });

  it('every link still points at an existing unit afterwards', () => {
    const { annotJson, source } = build();
    const out = call(annotJson, source);
    const missing = out.links.filter(
      (l) =>
        resolve(out, l.fromID) === undefined ||
        resolve(out, l.toID) === undefined,
    );
    expect(missing).toHaveLength(0);
  });

  it('and it still points at the SAME unit, not another tier that happens to own the id', () => {
    const { annotJson, source } = build();
    const wantText = resolve(build().annotJson, 9)?.split(':').pop();
    const out = call(annotJson, source);
    expect(resolve(out, 9)?.split(':').pop()).toBe(wantText);
    expect(howManyWithId(out, 9)).toBe(1);
  });

  it('the new target tier must not reuse ids another tier already owns', () => {
    const { annotJson, source } = build();
    const out = call(annotJson, source);
    const target = idsOf(targetCopy(out));
    const others = out.levels
      .slice(0, -1)
      .flatMap((l) =>
        idsOf((l as unknown as OSegmentLevel<OSegment>).items ?? []),
      );
    expect(target.filter((id) => others.includes(id))).toEqual([]);
  });

  it('source ids survive unchanged when the file carries links', () => {
    const { annotJson, source } = build();
    const out = call(annotJson, source);
    expect(idsOf(sourceCopy(out))).toEqual(SOURCE_IDS);
  });

  it('a link-free file is still compacted to 1..n (the fix is not unconditional)', () => {
    const { annotJson, source } = build();
    annotJson.links = [];
    const out = call(annotJson, source);
    expect(out.links).toHaveLength(0);
    expect(idsOf(sourceCopy(out))).toEqual([1, 2, 3]);
    expect(idsOf(targetCopy(out))).toEqual([1, 2, 3]);
  });
});
