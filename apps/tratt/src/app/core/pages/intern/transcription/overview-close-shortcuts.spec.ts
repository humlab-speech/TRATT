import { describe, expect, it, jest } from '@jest/globals';
import { readFileSync } from 'fs';
import { join } from 'path';

jest.mock('../../../component/navbar', () => ({}));
jest.mock('../../../../editors/components', () => ({}));

import { TranscriptionComponent } from './transcription.component';

const SRC = readFileSync(join(__dirname, 'transcription.component.ts'), 'utf8');

describe('overview close restores the editor shortcut groups', () => {
  it('the helper re-arms the current editor, and survives having none', () => {
    const enable = jest.fn();
    const call = (self: any) =>
      (TranscriptionComponent.prototype as any).restoreEditorShortcuts.call(
        self,
      );

    call({ _currentEditor: { instance: { enableAllShortcuts: enable } } });
    expect(enable).toHaveBeenCalledTimes(1);

    call({ _currentEditor: undefined }); // no editor mounted yet
    call({ _currentEditor: { instance: undefined } });
    expect(enable).toHaveBeenCalledTimes(1); // still 1: nothing extra happened
  });

  it('every handler that re-enables the shortcut store flag also re-arms the editor groups', () => {
    const reenableSites = SRC.split('setShortcutsEnabled(true)').length - 1;
    const restoreSites = SRC.split('this.restoreEditorShortcuts()').length - 1;
    expect(restoreSites).toBeGreaterThan(0);
    expect(reenableSites).toBeGreaterThanOrEqual(restoreSites);
    for (const m of SRC.matchAll(
      /modalOverview\.result\n([\s\S]{0,400}?)\n\s*\}\)?\s*\.catch/g,
    )) {
      expect(m[1]).toContain('this.restoreEditorShortcuts()');
    }
  });

  it('the overview open paths that disable keys leave a close handler', () => {
    const opens = SRC.split('OverviewModalComponent,').length - 1;
    const handlers = SRC.match(/\.result[\s\S]{0,60}?then\(/g)?.length ?? 0;
    expect(opens).toBeGreaterThanOrEqual(3);
    expect(handlers).toBeGreaterThanOrEqual(2);
  });
});
