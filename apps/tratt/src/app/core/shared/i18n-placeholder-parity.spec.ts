import { describe, expect, it } from '@jest/globals';
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';

const DIR = join(__dirname, '../../../assets/i18n');
const RX = /{{\s*([A-Za-z0-9_-]+)\s*(?:\|[^}]*)?\}}/g;

function walk(o: any, path = ''): Record<string, Set<string>> {
  const out: Record<string, Set<string>> = {};
  for (const [k, v] of Object.entries(o as object)) {
    const key = path + k;
    if (v && typeof v === 'object') {
      Object.assign(out, walk(v, key + '.'));
    } else if (typeof v === 'string') {
      const found = Array.from(v.matchAll(RX), (m) => m[1]);
      if (found.length) out[key] = new Set(found);
    }
  }
  return out;
}
const load = (f: string) =>
  walk(JSON.parse(readFileSync(join(DIR, f), 'utf8')));

const ALLOW_MISSING_VALUE = new Set([
  'ko.json:login.online mode continue',
  'ko.json:maintenance.in app',
]);

describe('locale files keep the placeholder names of en.json', () => {
  const en = load('en.json');
  const files = readdirSync(DIR).filter(
    (f) => f.endsWith('.json') && f !== 'en.json',
  );

  it('the comparison is not vacuous', () => {
    expect(files.length).toBeGreaterThanOrEqual(5);
    expect(Object.keys(en).length).toBeGreaterThanOrEqual(50);
  });

  it('no locale renames a placeholder, and none invents one', () => {
    const bad: string[] = [];
    for (const f of files) {
      const loc = load(f);
      for (const key of new Set([...Object.keys(en), ...Object.keys(loc)])) {
        if (!(key in loc) || !(key in en)) {
          if (key in loc && !(key in en)) {
            bad.push(
              `${f}:${key} locale={${[...loc[key]].join(',')}} en has no placeholder`,
            );
          }
          continue;
        }
        const extra = [...loc[key]].some((p) => !en[key].has(p));
        const fewer = [...en[key]].some((p) => !loc[key].has(p));
        if (!extra && !fewer) continue;
        if (!extra && fewer && ALLOW_MISSING_VALUE.has(`${f}:${key}`)) continue;
        bad.push(
          `${f}:${key} en={${[...en[key]].join(',')}} locale={${[...loc[key]].join(',')}}`,
        );
      }
    }
    expect(bad).toEqual([]);
  });
});
