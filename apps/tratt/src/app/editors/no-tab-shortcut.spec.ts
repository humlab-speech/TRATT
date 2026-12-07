import { describe, expect, it } from '@jest/globals';
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';

// WCAG 2.1.2: Tab moves focus, so no editor may take it as a shortcut.
const files = (readdirSync(__dirname, { recursive: true }) as string[]).filter(
  (f) => f.endsWith('.component.ts'),
);
const boundKeys = files.flatMap((file) =>
  [
    ...readFileSync(join(__dirname, file), 'utf8').matchAll(
      /(?:pc|mac):\s*'([^']*)'/g,
    ),
  ].map((m) => ({ file, key: m[1] })),
);

describe('editor shortcuts', () => {
  it('never bind Tab', () => {
    // guards against the scan silently matching nothing
    expect(boundKeys.length).toBeGreaterThan(20);
    expect(boundKeys.filter((b) => /\bTAB\b/i.test(b.key))).toEqual([]);
  });
});
