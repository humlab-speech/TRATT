import { describe, expect, it } from 'vitest';
import { CTMConverter } from './CTMConverter';
import { BASE, audiofile } from './spec-helpers';

const imp = (content: string) =>
  new CTMConverter().import(
    { name: `${BASE}.ctm`, type: 'text/plain', content, encoding: 'UTF-8' },
    audiofile,
  );

describe('CTM recording-name guard', () => {
  it('control: a foreign recording name is rejected', () => {
    expect(imp('SOMETHING_ELSE 1 0.0 1.0 hello world 1.00\n').error).not.toBe(
      '',
    );
  });

  it('a leading blank line must not bypass that guard', () => {
    const r = imp('\nSOMETHING_ELSE 1 0.0 1.0 hello world 1.00\n');
    expect(r.error).not.toBe('');
  });

  it('panel B: a blank first line must not also cost the file its leading pad', () => {
    const withBlank: any = imp('\nIntervju 1 2.0 1.0 hello world 1.00\n');
    const plain: any = imp('Intervju 1 2.0 1.0 hello world 1.00\n');
    expect(withBlank.error).toBe('');
    const a = withBlank.annotjson.levels[0].items;
    const b = plain.annotjson.levels[0].items;
    expect(a).toHaveLength(b.length);
    expect(a[0].sampleStart).toBe(0); // the pad covers 0 .. first row
    expect(a[0].sampleDur).toBe(b[0].sampleDur);
  });

  it('and the real recording still imports (the guard is not simply turned off)', () => {
    const ok = imp('Intervju 1 0.0 1.0 hello world 1.00\n');
    expect(ok.error).toBe('');
  });
});
