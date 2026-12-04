import { describe, expect, it } from '@jest/globals';
import { ShortcutComponent } from './shortcut.component';

/** What a screen reader gets: the text without the decorative icons. */
function spoken(shortcut: string) {
  const component = new ShortcutComponent();
  component.shortcut = shortcut;
  component.ngOnInit();
  const div = document.createElement('div');
  div.innerHTML = component.parts.map((p) => p.content).join(' ');
  expect(div.querySelectorAll('i:not([aria-hidden="true"])').length).toBe(0);
  div.querySelectorAll('[aria-hidden="true"]').forEach((e) => e.remove());
  return div.textContent!.replace(/\s+/g, ' ').trim();
}

describe('ShortcutComponent names the keys it draws as icons (WCAG 1.1.1)', () => {
  it.each([
    ['SHIFT + ALT + BACKSPACE', 'Shift + alt + Backspace'],
    ['SHIFT + ENTER', 'Shift + Enter'],
    ['ALT + ARROWLEFT', 'alt + Left arrow'],
    ['ALT + ARROWRIGHT', 'alt + Right arrow'],
    ['ALT + ARROWUP', 'alt + Up arrow'],
    ['ALT + ARROWDOWN', 'alt + Down arrow'],
    ['SHIFT + TAB', 'Shift + Tab'],
    ['SHIFT + CMD + Z', 'Shift + Command + Z'],
  ])('%s', (keys, text) => expect(spoken(keys)).toBe(text));
});
