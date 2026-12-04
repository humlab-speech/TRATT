import { inject, Injectable } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterStateSnapshot, TitleStrategy } from '@angular/router';
import { TranslocoService } from '@jsverse/transloco';
import { take } from 'rxjs';

/**
 * WCAG 2.4.2: route `title` is a Transloco key; the page title is
 * "<translated title> – Tratt" and follows the interface language.
 * Routes without a title keep the title from index.html.
 */
@Injectable({ providedIn: 'root' })
export class TrattTitleStrategy extends TitleStrategy {
  private readonly title = inject(Title);
  private readonly transloco = inject(TranslocoService);
  private readonly base = this.title.getTitle();
  private key?: string;

  constructor() {
    super();
    this.transloco.langChanges$.subscribe(() => this.apply());
  }

  override updateTitle(snapshot: RouterStateSnapshot) {
    this.key = this.buildTitle(snapshot);
    this.apply();
  }

  private apply() {
    if (!this.key) {
      this.title.setTitle(this.base);
      return;
    }
    this.transloco
      .selectTranslate(this.key)
      .pipe(take(1))
      .subscribe((t) => this.title.setTitle(`${t} – Tratt`));
  }
}
