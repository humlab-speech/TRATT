import { NgClass } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  Input,
  OnInit,
} from '@angular/core';

/** A key drawn as an icon, with its name for screen readers (WCAG 1.1.1). */
function drawnKey(openIcon: string, name: string) {
  return `${openIcon} aria-hidden="true"></i><span class="visually-hidden">${name}</span>`;
}

@Component({
  selector: 'tratt-shortcut',
  templateUrl: './shortcut.component.html',
  styleUrls: ['./shortcut.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgClass],
})
export class ShortcutComponent implements OnInit {
  parts: {
    type: 'key' | 'separator';
    content: string;
  }[] = [];

  @Input() shortcut = '';
  @Input() theme: 'dark' | 'light' = 'light';

  ngOnInit(): void {
    const shortcut = this.replaceWithUTF8Symbols(this.shortcut);
    const splitted =
      shortcut !== '+'
        ? shortcut.split('+').filter((a) => a !== undefined && a !== '')
        : ['+'];

    this.parts = [];
    for (let i = 0; i < splitted.length; i++) {
      const part = splitted[i];

      this.parts.push({
        type: 'key',
        content: part,
      });
      if (i < splitted.length - 1) {
        this.parts.push({
          type: 'separator',
          content: drawnKey('<i class="fa-solid fa-plus"', '+'),
        });
      }
    }
  }

  private replaceWithUTF8Symbols(keyString: string) {
    let result = keyString;

    const regex = new RegExp(
      /((?:(ARROW)?(?:(?:UP)|(?:DOWN)|(?:LEFT)|(?:RIGHT)))|(?:STRG)|(?:CMD)|(?:ENTER)|(?:BACKSPACE)|(?:TAB)|(?:ESC)|(?:ALT)|(?:SHIFT))/g,
    );

    result = result.replace(regex, (g0, g1) => {
      switch (g1) {
        case 'ARROWUP':
        case 'UP':
          return drawnKey('<i class="fa-solid fa-arrow-up"', 'Up arrow');
        case 'ARROWLEFT':
        case 'LEFT':
          return drawnKey('<i class="fa-solid fa-arrow-left"', 'Left arrow');
        case 'ARROWRIGHT':
        case 'RIGHT':
          return drawnKey('<i class="fa-solid fa-arrow-right"', 'Right arrow');
        case 'ARROWDOWN':
        case 'DOWN':
          return drawnKey('<i class="fa-solid fa-arrow-down"', 'Down arrow');
        case 'STRG':
          return 'strg';
        case 'CMD':
          return '<span aria-hidden="true">⌘</span><span class="visually-hidden">Command</span>';
        case 'ENTER':
          return drawnKey('<i class="fa-solid fa-rotate-left"', 'Enter');
        case 'BACKSPACE':
          return drawnKey('<i class="fa-solid fa-delete-left"', 'Backspace');
        case 'TAB':
          return drawnKey('<i class="fa-solid fa-indent"', 'Tab');
        case 'SHIFT':
          return drawnKey('<i class="fa-solid fa-arrow-up"', 'Shift');
        default:
          return g1.toLowerCase();
      }
    });

    return `${result}`;
  }
}
