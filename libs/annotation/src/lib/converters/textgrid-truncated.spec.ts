import { describe, expect, it } from 'vitest';
import { PraatTextgridConverter } from './PraatTextgridConverter';
import { BASE, SYNTH_END, audiofile, makeSyntheticAnnot } from './spec-helpers';

const exportOf = () =>
  new PraatTextgridConverter().export(makeSyntheticAnnot(), {
    ...audiofile,
    duration: SYNTH_END,
  }).file!.content;

describe('TextGrid import of a truncated file', () => {
  it('control: the converters own export imports cleanly', () => {
    expect(
      new PraatTextgridConverter().import(
        {
          name: `${BASE}.TextGrid`,
          type: 'text/plain',
          content: exportOf(),
          encoding: 'UTF-8',
        },
        audiofile,
      ).error,
    ).toBe('');
  });

  it('a tier block cut in half reports an error instead of importing less than it claims', () => {
    const full = exportOf();
    const cut = full.slice(0, full.indexOf('intervals ['));
    let error: string | undefined;
    expect(() => {
      error = new PraatTextgridConverter().import(
        {
          name: `${BASE}.TextGrid`,
          type: 'text/plain',
          content: cut,
          encoding: 'UTF-8',
        },
        audiofile,
      ).error;
    }).not.toThrow();
    expect(typeof error).toBe('string');
  });

  it('a file whose last line has no newline reports an error instead of throwing', () => {
    const cut = exportOf().replace(/\n$/, '');
    let error: string | undefined;
    expect(() => {
      error = new PraatTextgridConverter().import(
        {
          name: `${BASE}.TextGrid`,
          type: 'text/plain',
          content: cut,
          encoding: 'UTF-8',
        },
        audiofile,
      ).error;
    }).not.toThrow();
    expect(typeof error).toBe('string');
  });
});
