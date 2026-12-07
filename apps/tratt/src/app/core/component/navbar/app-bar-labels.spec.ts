import { describe, expect, it } from '@jest/globals';
import { readFileSync } from 'fs';
import { join } from 'path';

const scss = readFileSync(join(__dirname, 'navbar.component.scss'), 'utf8');
const html = readFileSync(join(__dirname, 'navbar.component.html'), 'utf8');
const utility = readFileSync(
  join(__dirname, '../../../../styles/_components.scss'),
  'utf8',
);

describe('app-bar label collapsing', () => {
  it('every class the app-bar collapse rule targets is a class the template renders', () => {
    const lines = scss.split('\n');
    const from = lines.findIndex((l) => l.includes('max-width: 1799.98px'));
    expect(from).toBeGreaterThan(-1);
    let depth = 0;
    const selectors: string[] = [];
    for (let i = from; i < lines.length; i++) {
      const line = lines[i];
      if (!line.includes('{') && !line.includes('}')) {
        continue;
      }
      if (
        line.includes('{') &&
        line.trim().endsWith('{') &&
        line.includes('.')
      ) {
        selectors.push(line.trim().slice(0, -1));
      }
      depth +=
        (line.match(/\{/g) ?? []).length - (line.match(/\}/g) ?? []).length;
      if (depth <= 0 && i > from) {
        break;
      }
    }
    const labelRule = selectors.find((s) =>
      s.includes('tratt-header--app-bar'),
    );
    expect(labelRule).toBeDefined();
    for (const cls of (labelRule ?? '').match(/\.([A-Za-z][\w-]+)/g) ?? []) {
      expect(html).toContain(cls.slice(1)); // fails today: `.d-xxl-inline`, 0 uses in the template
    }
  });

  it('an app-bar rule that the template can actually match carries the 1799.98 collapse band', () => {
    const live = scss
      .split('@media')
      .slice(1)
      .filter((block) => {
        const maxw = /max-width:\s*([\d.]+)px/.exec(block)?.[1];
        const appBarSelector =
          block.match(/\.tratt-header--app-bar[^{]*/)?.[0] ?? '';
        const classes = Array.from(
          appBarSelector.matchAll(/\.([A-Za-z][\w-]+)/g),
          (m) => m[1],
        );
        return (
          maxw === '1799.98' &&
          classes.length > 0 &&
          classes.every((c) => html.includes(c))
        );
      });
    expect(live.length).toBeGreaterThan(0);
  });
});
