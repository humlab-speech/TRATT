import { Injectable } from '@angular/core';
import { Shortcut, ShortcutGroup } from '@tratt/web-media';
import hotkeys, { HotkeysEvent } from 'hotkeys-js';

const EDITOR_SELECTOR = '[contenteditable], .transcr-editor, .jodit-container';

function focusIsInEditor(target: EventTarget | null): boolean {
  // body = nothing focused: Tab must start the page's tab order, not play.
  // The editor's toolbar buttons and font list keep Tab for moving on.
  return (
    target instanceof Element &&
    !target.closest('.jodit-toolbar__box') &&
    !!target.closest(EDITOR_SELECTOR)
  );
}

function focusTargetForF6(event: KeyboardEvent): HTMLElement | null {
  const dialog = (event.target as Element | null)?.closest?.(
    'ngb-modal-window',
  );
  if (dialog) {
    const header = dialog.querySelector<HTMLElement>('.modal-header button');
    return event.shiftKey
      ? header
      : (dialog.querySelector<HTMLElement>(
          '.modal-footer button:not(:disabled)',
        ) ?? header);
  }
  return event.shiftKey
    ? document.querySelector<HTMLElement>('header a, header button')
    : document.getElementById('main-content');
}

function isTextEntry(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    !!target.closest('input, textarea, select, [contenteditable]')
  );
}

@Injectable({
  providedIn: 'root',
})
export class ShortcutService {
  get generalShortcuts(): ShortcutGroup[] {
    return this._generalShortcuts;
  }

  get groups(): ShortcutGroup[] {
    return this._groups;
  }

  private _groups: ShortcutGroup[] = [];
  private _generalShortcuts: ShortcutGroup[] = [];
  private previouslyEnabled: string[] = [];

  registerGeneralShortcutGroup(shortcutGroup: ShortcutGroup) {
    if (!this._generalShortcuts.find((a) => a.name === shortcutGroup.name)) {
      this._generalShortcuts.push(shortcutGroup);
    }
  }

  registerShortcutGroup(shortcutGroup: ShortcutGroup) {
    if (!this._groups.find((a) => a.name === shortcutGroup.name)) {
      this._groups.push(shortcutGroup);
    }
    this.initShortcuts();
  }

  unregisterShortcutGroup(name: string) {
    this._groups = this._groups.filter((a) => a.name !== name);
    this.initShortcuts();
  }

  initShortcuts() {
    hotkeys.unbind();
    // While a modal has focus, Escape belongs to the modal, not to the app
    // shortcuts. hotkeys-js runs its handler at document level — after
    // ng-bootstrap's own keydown listener on <ngb-modal-window> — and the
    // handler below calls preventDefault(); ng-bootstrap only dismisses on
    // Escape if the event is still unconsumed when its next animation frame
    // runs, so every dialog (however it set `keyboard`) lost the key. Only
    // Escape inside a dialog is filtered: every other shortcut, and Escape
    // everywhere else, keeps working exactly as before. Native <dialog>s
    // need the same: preventDefault() stops their own Escape.
    hotkeys.filter = (event) =>
      event.key !== 'Escape' ||
      !(event.target instanceof Element) ||
      !event.target.closest('ngb-modal-window, dialog[open]');

    const registerItems = (group: ShortcutGroup, isGeneral: boolean) => {
      for (const item of group.items) {
        const hotkeyString = Array.from(new Set([item.keys.mac, item.keys.pc]))
          .filter((a) => a !== undefined)
          .join(',');
        const isTab = /\btab\b/i.test(hotkeyString);
        const isShiftSpace = /\bspace\b/i.test(hotkeyString);
        hotkeys(hotkeyString, (kEvent, hEvent) => {
          // WCAG 2.1.2: Tab only plays/pauses while focus is in a text editor;
          // on any other control (incl. the waveform) it keeps moving focus.
          if (isTab && !focusIsInEditor(kEvent.target)) {
            return;
          }
          // Shift+Space plays from the waveform and the transcript editor; in
          // other text fields it stays a typeable space.
          if (
            isShiftSpace &&
            isTextEntry(kEvent.target) &&
            !focusIsInEditor(kEvent.target)
          ) {
            return;
          }
          const groups = isGeneral ? this._generalShortcuts : this._groups;
          const Group = groups.find((a) => a.name === group.name);
          if (Group && item.callback) {
            if (Group.enabled) {
              kEvent.preventDefault();
              item.callback(kEvent, item, hEvent, Group);
            }
          }
        });
      }
    };

    for (const group of this._groups) {
      registerItems(group, false);
    }

    // WCAG 2.1.2: way out of the editors, whose Tab is a shortcut. Listed in
    // the shortcuts dialog and hinted at the editor itself.
    // F6 moves focus to the page content, Shift+F6 to the header; inside a
    // dialog they move to its footer and header buttons and never leave it.
    hotkeys('f6,shift+f6', (event) => {
      event.preventDefault();
      focusTargetForF6(event)?.focus();
    });

    for (const group of this._generalShortcuts) {
      registerItems(group, true);
    }
  }

  destroy() {
    hotkeys.unbind();
    this._groups = [];
  }

  public unregisterItemFromGroup(groupName: string, itemName: string) {
    this._groups = this._groups.map((a) => {
      if (a.name === groupName) {
        a.items = a.items.filter((b) => b.name !== itemName);
      }
      return a;
    });
  }

  public disableGroup(groupName: string) {
    this._groups = this._groups.map((a) => {
      if (a.name === groupName) {
        return {
          ...a,
          enabled: false,
        };
      }
      return a;
    });
  }

  disableAll() {
    this.previouslyEnabled = this._groups
      .filter((a) => a.enabled)
      .map((a) => a.name);
    this._groups.forEach((group) => {
      group.enabled = false;
    });
  }

  enableAll() {
    this._groups.forEach((group) => {
      group.enabled = this.previouslyEnabled.includes(group.name);
    });
    this.previouslyEnabled = [];
  }

  public enableGroup(groupName: string) {
    this._groups = this._groups.map((a) => {
      if (a.name === groupName) {
        return {
          ...a,
          enabled: true,
        };
      }
      return a;
    });
  }

  public overwriteCallback(
    groupName: string,
    itemName: string,
    callback?: (
      keyboardEvent: KeyboardEvent,
      shortcut: Shortcut,
      hotkeyEvent: HotkeysEvent,
    ) => void,
  ) {
    const groupIndex = this._groups.findIndex((a) => a.name == groupName);

    if (groupIndex > -1) {
      const itemIndex = this._groups[groupIndex].items.findIndex(
        (a) => a.name === itemName,
      );
      if (itemIndex > -1) {
        this._groups[groupIndex].items[itemIndex].callback = callback;
      }
    }
  }
}
