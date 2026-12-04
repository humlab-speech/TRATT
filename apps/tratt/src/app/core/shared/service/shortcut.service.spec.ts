import { describe, expect, it } from '@jest/globals';
import { ShortcutService } from './shortcut.service';

describe('ShortcutService.unregisterShortcutGroup scopes removal (C14)', () => {
  it('removes only the named group, leaving unrelated groups registered', () => {
    const service = new ShortcutService();
    service.registerShortcutGroup({ name: 'editor group', items: [] } as any);
    service.registerShortcutGroup({ name: 'overview modal', items: [] } as any);

    service.unregisterShortcutGroup('editor group');

    const names = service.groups.map((g: any) => g.name);
    expect(names).not.toContain('editor group');
    expect(names).toContain('overview modal');
  });

  it('destroy() (the old behavior) wipes everything, demonstrating why editors must not call it', () => {
    const service = new ShortcutService();
    service.registerShortcutGroup({ name: 'editor group', items: [] } as any);
    service.registerShortcutGroup({ name: 'overview modal', items: [] } as any);

    service.destroy();

    expect(service.groups.length).toBe(0);
  });
});

describe('Shift+Space shortcut', () => {
  it('fires from the waveform and the transcript editor, not other text fields', () => {
    let n = 0;
    const service = new ShortcutService();
    service.registerShortcutGroup({
      name: 'space group',
      enabled: true,
      items: [
        {
          name: 'play_pause',
          keys: { mac: 'SHIFT + SPACE', pc: 'SHIFT + SPACE' },
          title: 'play pause',
          callback: () => n++,
        },
      ],
    } as any);
    const press = (t: HTMLElement) => {
      const e = new KeyboardEvent('keydown', {
        key: ' ',
        code: 'Space',
        shiftKey: true,
        bubbles: true,
        cancelable: true,
      });
      Object.defineProperty(e, 'keyCode', { value: 32 });
      t.dispatchEvent(e);
    };
    const wave = document.body.appendChild(document.createElement('div'));
    const input = document.body.appendChild(document.createElement('input'));
    press(wave);
    expect(n).toBe(1);
    press(input);
    expect(n).toBe(1);
    const editor = document.body.appendChild(document.createElement('div'));
    editor.setAttribute('contenteditable', 'true');
    press(editor);
    expect(n).toBe(2);
    editor.remove();
    service.destroy();
    wave.remove();
    input.remove();
  });
});

describe('Escape belongs to an open native dialog', () => {
  it('is left unconsumed there, so the dialog can close itself', () => {
    let calls = 0;
    const service = new ShortcutService();
    service.registerShortcutGroup({
      name: 'esc group',
      enabled: true,
      items: [
        {
          name: 'close',
          keys: { mac: 'ESC', pc: 'ESC' },
          title: 'close',
          callback: () => calls++,
        },
      ],
    } as any);
    document.body.innerHTML = '<dialog open><button></button></dialog>';
    const e = new KeyboardEvent('keydown', {
      key: 'Escape',
      code: 'Escape',
      bubbles: true,
      cancelable: true,
    });
    Object.defineProperty(e, 'keyCode', { value: 27 });
    document.querySelector('button')!.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(false);
    expect(calls).toBe(0);
    service.destroy();
    document.body.innerHTML = '';
  });
});
