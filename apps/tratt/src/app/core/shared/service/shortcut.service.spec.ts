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

    service.destroy();
    button.remove();
    editable.remove();
  });
});
