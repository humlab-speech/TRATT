import { EventEmitter } from '@angular/core';
import { describe, expect, it, jest } from '@jest/globals';
import { readFileSync } from 'fs';
import { join } from 'path';

jest.mock('../../core/component/navbar', () => ({}));

import { TwoDEditorComponent } from './2D-editor.component';

describe('closing the transcription window keeps the typed text', () => {
  it('Escape saves and leaves through close() instead of dismissing', () => {
    const calls: string[] = [];
    const deps: any[] = Array.from({ length: 11 }, () => ({}));
    deps[8] = { onModalAction: new EventEmitter() }; // TrattModalService
    const component = new (TwoDEditorComponent as any)(...deps);
    component.window = {
      componentInstance: {
        save: () => calls.push('save'),
        close: () => calls.push('close'),
      },
    };

    expect(component.onWindowDismiss()).toBe(false);
    expect(calls).toEqual(['save', 'close']);
  });

  it('the close button saves too', () => {
    const html = readFileSync(
      join(__dirname, 'transcr-window/transcr-window.component.html'),
      'utf8',
    );
    expect(html).toMatch(/class="btn-close"[^>]*\(click\)="save\(\); close\(\)"/);
  });
});
