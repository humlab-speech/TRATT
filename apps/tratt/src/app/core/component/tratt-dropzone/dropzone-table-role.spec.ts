import { describe, expect, it } from '@jest/globals';
import { readFileSync } from 'fs';
import { join } from 'path';

const app = join(__dirname, '../../../..'); // apps/tratt/src
const dropzone = readFileSync(
  join(app, 'app/core/component/tratt-dropzone/tratt-dropzone.component.html'),
  'utf8',
);
const navbar = readFileSync(
  join(app, 'app/core/component/navbar/navbar.component.html'),
  'utf8',
);
const signup = readFileSync(
  join(
    app,
    'app/core/component/authentication-component/signup/signup.component.html',
  ),
  'utf8',
);

const tableTag =
  /<table[^>]*class="[^"]*dropzone-table[^"]*"[^>]*>/.exec(dropzone)?.[0] ?? '';

describe('the per-file dropzone table keeps data-table semantics', () => {
  it('the guard is looking at the right element', () => {
    expect(tableTag).toContain('dropzone-table');
    expect(tableTag).toContain('[hidden]="files.length === 0"');
  });

  it('it is not marked presentational', () => {
    expect(tableTag).not.toContain('role="presentation"');
  });

  it('control: layout tables elsewhere keep role="presentation"', () => {
    const layout = [navbar, signup]
      .map((src) =>
        src
          .split('<table')
          .slice(1)
          .filter((t) => t.includes('role="presentation"')),
      )
      .flat();
    expect(layout.length).toBeGreaterThanOrEqual(4);
  });

  it('the rows the association is about are still there', () => {
    expect(dropzone).toMatch(
      /@for \(fileProgress of files; track fileProgress\.id\)/,
    );
    expect(dropzone).toContain(
      'getDropzoneFileString(fileProgress.file.file!)',
    );
    expect(dropzone).toMatch(
      /\[attr\.aria-label\]="\s*\n?\s*\('dropzone\.validation error'/,
    );
  });
});
