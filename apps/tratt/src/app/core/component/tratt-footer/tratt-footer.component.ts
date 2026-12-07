import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { HumlabLogoComponent } from '../humlab-logo/humlab-logo.component';
import { SettingsService } from '../../shared/service';
import { FALLBACK_CITATION, formatCitation, ZENODO_LATEST } from './citation';

@Component({
  selector: 'tratt-footer',
  imports: [TranslocoPipe, HumlabLogoComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './tratt-footer.component.html',
  styleUrl: './tratt-footer.component.scss',
})
export class TrattFooterComponent {
  private readonly settings = inject(SettingsService);
  readonly base = 'https://sprakbanken.se';
  readonly citation = signal(FALLBACK_CITATION);

  async cite(dialog: HTMLDialogElement) {
    dialog.showModal();
    try {
      const response = await fetch(ZENODO_LATEST);
      const latest = formatCitation(await response.json());
      if (latest) {
        this.citation.set(latest);
      }
    } catch {
      // offline or blocked: the fallback stays
    }
  }

  copy() {
    navigator.clipboard.writeText(this.citation());
  }

  get node() {
    return this.settings.appSettings?.tratt?.branding?.node;
  }
}
