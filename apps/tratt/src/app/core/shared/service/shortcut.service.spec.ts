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

describe('Tab shortcut scope (WCAG 2.1.2)', () => {
  const press = (target: HTMLElement) => {
    const e = new KeyboardEvent('keydown', {
      key: 'Tab',
      code: 'Tab',
      bubbles: true,
      cancelable: true,
    });
    Object.defineProperty(e, 'keyCode', { value: 9 });
    target.dispatchEvent(e);
    return e;
  };

  it('plays only inside a text editor; elsewhere Tab keeps its default', () => {
    const calls: string[] = [];
    const service = new ShortcutService();
    service.registerShortcutGroup({
      name: 'tab group',
      enabled: true,
      items: [
        {
          name: 'play_pause',
          keys: { mac: 'TAB', pc: 'TAB' },
          title: 'play pause',
          callback: () => calls.push('play'),
        },
      ],
    } as any);
    const button = document.body.appendChild(document.createElement('button'));
    const editable = document.body.appendChild(document.createElement('div'));
    editable.setAttribute('contenteditable', 'true');

    expect(press(button).defaultPrevented).toBe(false);
    expect(calls).toEqual([]);
    expect(press(editable).defaultPrevented).toBe(true);
    expect(calls).toEqual(['play']);
    const toolbar = document.body.appendChild(document.createElement('div'));
    toolbar.innerHTML =
      '<div class="jodit-container"><div class="jodit-toolbar__box"><select></select></div></div>';
    expect(press(toolbar.querySelector('select')!).defaultPrevented).toBe(
      false,
    );
    toolbar.remove();

    service.destroy();
    button.remove();
    editable.remove();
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

describe('F6 leaves the editor without leaving a dialog (WCAG 2.1.2, 2.4.3)', () => {
  it('moves to the dialog buttons when pressed inside a dialog', () => {
    const service = new ShortcutService();
    service.initShortcuts();
    document.body.innerHTML = `
      <main id="main-content" tabindex="-1"></main>
      <ngb-modal-window>
        <div class="modal-header"><button id="x"></button></div>
        <div contenteditable="true" id="ed"></div>
        <div class="modal-footer"><button id="save"></button></div>
      </ngb-modal-window>`;
    const press = (shiftKey: boolean) => {
      const e = new KeyboardEvent('keydown', {
        key: 'F6',
        code: 'F6',
        shiftKey,
        bubbles: true,
        cancelable: true,
      });
      Object.defineProperty(e, 'keyCode', { value: 117 });
      document.getElementById('ed')!.dispatchEvent(e);
    };
    press(false);
    expect(document.activeElement?.id).toBe('save');
    press(true);
    expect(document.activeElement?.id).toBe('x');
    service.destroy();
    document.body.innerHTML = '';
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
