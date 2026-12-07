import { signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from '@jest/globals';
import { TranslocoService } from '@jsverse/transloco';
import { of } from 'rxjs';
import { TrattModalService } from '../../modals/tratt-modal.service';
import { YesNoModalComponent } from '../../modals/yes-no-modal/yes-no-modal.component';
import { AlertService } from '../../shared/service/alert.service';
import { AppStorageService } from '../../shared/service/appstorage.service';
import {
  CapacityService,
  RAM_BUDGET_BYTES,
  ResidentMemoryEstimate,
  StorageCapacity,
} from '../../shared/service/capacity.service';
import {
  CapacityIndicatorComponent,
  formatBytes,
} from './capacity-indicator.component';

describe('formatBytes', () => {
  it('renders sub-gigabyte figures as whole decimal MB', () => {
    expect(formatBytes(400_000_000)).toBe('400 MB');
  });

  it('renders gigabyte figures with one decimal', () => {
    expect(formatBytes(8_000_000_000)).toBe('8.0 GB');
  });

  it('uses the decimal separator of the given locale', () => {
    expect(formatBytes(11_000_000_000, 'sv')).toBe('11,0 GB');
    expect(formatBytes(11_000_000_000, 'en')).toBe('11.0 GB');
  });

  it('renders zero as 0 MB rather than an empty string', () => {
    expect(formatBytes(0)).toBe('0 MB');
  });

  it('clamps a negative figure to zero', () => {
    expect(formatBytes(-5)).toBe('0 MB');
  });
});

describe('CapacityIndicatorComponent', () => {
  let fixture: ComponentFixture<CapacityIndicatorComponent>;
  let storage: WritableSignal<StorageCapacity>;
  let residentMemory: WritableSignal<ResidentMemoryEstimate>;
  let appStorage: { clearWholeSession: jest.Mock };
  let modalService: { openModal: jest.Mock };

  function memoryFill(): HTMLElement {
    return fixture.debugElement.query(
      By.css('.capacity-indicator__memory-fill'),
    ).nativeElement as HTMLElement;
  }

  function text(selector: string): string {
    return (
      fixture.debugElement.query(By.css(selector)).nativeElement as HTMLElement
    ).textContent!.trim();
  }

  beforeEach(async () => {
    storage = signal<StorageCapacity>({
      usedBytes: 500_000_000,
      quotaBytes: 8_000_000_000,
      modelsEstimateBytes: 400_000_000,
    });
    residentMemory = signal<ResidentMemoryEstimate>({
      estimatedBytes: 200_000_000,
      residentCount: 2,
      budgetBytes: RAM_BUDGET_BYTES,
    });

    appStorage = { clearWholeSession: jest.fn() };
    modalService = { openModal: jest.fn() };

    await TestBed.configureTestingModule({
      imports: [CapacityIndicatorComponent],
      providers: [
        { provide: AppStorageService, useValue: appStorage },
        { provide: TrattModalService, useValue: modalService },
        // A stub CapacityService built on REAL writable signals. This is the
        // mechanism that actually supports reactivity under OnPush — unlike
        // workbench.component.spec.ts's outer suite, whose hand-rolled
        // selectSignal returns plain closures that never re-evaluate. See the
        // "live" test at the bottom of this suite.
        { provide: CapacityService, useValue: { storage, residentMemory } },
        {
          provide: TranslocoService,
          useValue: {
            getActiveLang: () => 'en',
            langChanges$: of('en'),
            translate: (key: string) => key,
            selectTranslate: () => of(''),
            config: { reRenderOnLangChange: false },
            // TranslocoPipe.transform() resolves its scope through this
            // before it will call translate() at all — without it every
            // piped label renders as the pipe's empty initial value.
            _loadDependencies: () => of({}),
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(CapacityIndicatorComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('renders both bars', () => {
    expect(
      fixture.debugElement.query(By.css('.capacity-indicator__storage-models')),
    ).toBeTruthy();
    expect(
      fixture.debugElement.query(
        By.css('.capacity-indicator__storage-annotations'),
      ),
    ).toBeTruthy();
    expect(
      fixture.debugElement.query(By.css('.capacity-indicator__memory-fill')),
    ).toBeTruthy();
  });

  it('splits the storage bar into a models segment and an annotations segment', () => {
    const models = fixture.debugElement.query(
      By.css('.capacity-indicator__storage-models'),
    ).nativeElement as HTMLElement;
    const annotations = fixture.debugElement.query(
      By.css('.capacity-indicator__storage-annotations'),
    ).nativeElement as HTMLElement;

    // 400 MB of 8 GB = 5%; the remaining 100 MB of the 500 MB used = 1.25%.
    expect(models.style.width).toBe('5%');
    expect(annotations.style.width).toBe('1.25%');
  });

  it('never lets a configured-but-undownloaded model overflow the used figure', () => {
    storage.set({
      usedBytes: 100_000_000,
      quotaBytes: 8_000_000_000,
      modelsEstimateBytes: 1_200_000_000,
    });
    fixture.detectChanges();

    const models = fixture.debugElement.query(
      By.css('.capacity-indicator__storage-models'),
    ).nativeElement as HTMLElement;
    const annotations = fixture.debugElement.query(
      By.css('.capacity-indicator__storage-annotations'),
    ).nativeElement as HTMLElement;

    // Models clamp to the real 100 MB used (1.25%), annotations to zero.
    expect(models.style.width).toBe('1.25%');
    expect(annotations.style.width).toBe('0%');
  });

  it('shows the unavailable note instead of the breakdown when there is no quota', () => {
    storage.set({ usedBytes: 0, quotaBytes: 0, modelsEstimateBytes: 0 });
    fixture.detectChanges();

    expect(
      fixture.debugElement.query(By.css('.capacity-indicator__storage-note')),
    ).toBeFalsy();
    expect(text('.capacity-indicator__storage-unavailable')).toBe(
      'workbench.capacity.storage_unavailable',
    );
  });

  // F1 (step 3c final review): nothing configured yet means the
  // models/annotations split is UNKNOWN, not genuinely zero. Before the fix,
  // this state rendered the normal breakdown note claiming "Models 0 MB
  // cached", confidently misattributing any real cached-model bytes (from
  // `/local`, which this route can't see) entirely to "annotations".
  it('shows a breakdown-unavailable note instead of a confident 0 MB models split when nothing is configured, even with heavy real usage', () => {
    storage.set({
      usedBytes: 1_500_000_000,
      quotaBytes: 8_000_000_000,
      modelsEstimateBytes: 0,
    });
    fixture.detectChanges();

    expect(
      fixture.debugElement.query(By.css('.capacity-indicator__storage-note')),
    ).toBeFalsy();
    expect(
      fixture.debugElement.query(
        By.css('.capacity-indicator__storage-breakdown-unavailable'),
      ),
    ).toBeTruthy();
    expect(text('.capacity-indicator__storage-breakdown-unavailable')).toBe(
      'workbench.capacity.storage_breakdown_unavailable',
    );
  });

  it('still renders the normal models/annotations breakdown once a model is configured', () => {
    // Default beforeEach state already has modelsEstimateBytes: 400_000_000
    // (non-zero) — this is the happy-path regression guard for F1's fix.
    expect(
      fixture.debugElement.query(
        By.css('.capacity-indicator__storage-breakdown-unavailable'),
      ),
    ).toBeFalsy();
    expect(text('.capacity-indicator__storage-note')).toBe(
      'workbench.capacity.storage_note',
    );
  });

  it('colours the memory bar green below 55% of budget', () => {
    residentMemory.set({
      estimatedBytes: RAM_BUDGET_BYTES * 0.3,
      residentCount: 1,
      budgetBytes: RAM_BUDGET_BYTES,
    });
    fixture.detectChanges();

    expect(memoryFill().classList).toContain(
      'capacity-indicator__memory-fill--ok',
    );
  });

  it('colours the memory bar amber between 55% and 80% of budget', () => {
    residentMemory.set({
      estimatedBytes: RAM_BUDGET_BYTES * 0.6,
      residentCount: 3,
      budgetBytes: RAM_BUDGET_BYTES,
    });
    fixture.detectChanges();

    expect(memoryFill().classList).toContain(
      'capacity-indicator__memory-fill--warn',
    );
  });

  it('colours the memory bar red above 80% of budget', () => {
    residentMemory.set({
      estimatedBytes: RAM_BUDGET_BYTES * 0.9,
      residentCount: 5,
      budgetBytes: RAM_BUDGET_BYTES,
    });
    fixture.detectChanges();

    expect(memoryFill().classList).toContain(
      'capacity-indicator__memory-fill--danger',
    );
  });

  it('caps the memory bar width at 100% when the estimate exceeds the budget', () => {
    residentMemory.set({
      estimatedBytes: RAM_BUDGET_BYTES * 2,
      residentCount: 9,
      budgetBytes: RAM_BUDGET_BYTES,
    });
    fixture.detectChanges();

    expect(memoryFill().style.width).toBe('100%');
  });

  // The coverage gap step 3b-i's own review had to retro-fix: a suite that
  // only ever renders one fixed state proves nothing about a LIVE bar. This
  // drives the same fixture through two states and asserts both the colour
  // class and the width actually change.
  it('re-renders live when the resident-memory signal changes under it', () => {
    residentMemory.set({
      estimatedBytes: RAM_BUDGET_BYTES * 0.1,
      residentCount: 1,
      budgetBytes: RAM_BUDGET_BYTES,
    });
    fixture.detectChanges();
    expect(memoryFill().classList).toContain(
      'capacity-indicator__memory-fill--ok',
    );
    expect(memoryFill().style.width).toBe('10%');

    residentMemory.set({
      estimatedBytes: RAM_BUDGET_BYTES * 0.85,
      residentCount: 6,
      budgetBytes: RAM_BUDGET_BYTES,
    });
    fixture.detectChanges();

    expect(memoryFill().classList).toContain(
      'capacity-indicator__memory-fill--danger',
    );
    expect(memoryFill().classList).not.toContain(
      'capacity-indicator__memory-fill--ok',
    );
    expect(memoryFill().style.width).toBe('85%');
  });

  it('exposes the formatted figures the copy interpolates', () => {
    const component = fixture.componentInstance;

    expect(component.storageUsedText()).toBe('500 MB');
    expect(component.storageQuotaText()).toBe('8.0 GB');
    expect(component.modelsText()).toBe('400 MB');
    expect(component.annotationsText()).toBe('100 MB');
    expect(component.memoryUsedText()).toBe('200 MB');
    expect(component.memoryBudgetText()).toBe('2.0 GB');
    expect(component.residentCount()).toBe(2);
  });

  describe('folding', () => {
    const details = () =>
      fixture.debugElement.query(By.css('.capacity-indicator__details'))
        .nativeElement as HTMLElement;
    const toggle = () =>
      fixture.debugElement.query(By.css('.capacity-indicator__toggle'))
        .nativeElement as HTMLButtonElement;

    it('is folded by default, and opens and closes from its heading', () => {
      expect(details().hidden).toBe(true);
      expect(toggle().getAttribute('aria-expanded')).toBe('false');

      toggle().click();
      fixture.detectChanges();
      expect(details().hidden).toBe(false);
      expect(toggle().getAttribute('aria-expanded')).toBe('true');

      toggle().click();
      fixture.detectChanges();
      expect(details().hidden).toBe(true);
    });

    it('renders a delete button that only shows when the box is opened', () => {
      const button = fixture.debugElement.query(
        By.css('.capacity-indicator__delete'),
      );
      expect(button).toBeTruthy();

      // The button sits inside the folded details, so it is only reachable
      // once the box is opened.
      expect(details().hidden).toBe(true);
      toggle().click();
      fixture.detectChanges();
      expect(details().hidden).toBe(false);
    });

    it('asks for confirmation and clears the whole session on "yes"', async () => {
      modalService.openModal.mockResolvedValue('yes' as never);
      appStorage.clearWholeSession.mockReturnValue(new Promise(() => {}));

      const button = fixture.debugElement.query(
        By.css('.capacity-indicator__delete'),
      ).nativeElement as HTMLButtonElement;
      button.click();
      await fixture.whenStable();

      expect(modalService.openModal).toHaveBeenCalledWith(
        YesNoModalComponent,
        YesNoModalComponent.options,
        { message: 'workbench.capacity.delete_all_data_confirm' },
      );
      expect(appStorage.clearWholeSession).toHaveBeenCalledTimes(1);
    });

    it('clears nothing when the confirmation is declined', async () => {
      modalService.openModal.mockResolvedValue('no' as never);

      const button = fixture.debugElement.query(
        By.css('.capacity-indicator__delete'),
      ).nativeElement as HTMLButtonElement;
      button.click();
      await fixture.whenStable();

      expect(appStorage.clearWholeSession).not.toHaveBeenCalled();
    });

    it('flags amber memory on the folded heading without opening it', () => {
      residentMemory.set({
        estimatedBytes: RAM_BUDGET_BYTES * 0.6,
        residentCount: 3,
        budgetBytes: RAM_BUDGET_BYTES,
      });
      fixture.detectChanges();

      expect(
        fixture.debugElement.query(By.css('.capacity-indicator__alert')),
      ).toBeTruthy();
      expect(details().hidden).toBe(true);
    });

    it.each([
      [
        'memory',
        () =>
          residentMemory.set({
            estimatedBytes: RAM_BUDGET_BYTES * 0.85,
            residentCount: 6,
            budgetBytes: RAM_BUDGET_BYTES,
          }),
      ],
      [
        'storage',
        () =>
          storage.set({
            usedBytes: 7_000_000_000,
            quotaBytes: 8_000_000_000,
            modelsEstimateBytes: 400_000_000,
          }),
      ],
    ])(
      'opens itself and, out of sight, toasts once when %s nears its limit',
      (_, push) => {
        const showAlert = jest
          .spyOn(TestBed.inject(AlertService), 'showAlert')
          .mockResolvedValue(undefined as never);

        push();
        fixture.detectChanges();
        expect(details().hidden).toBe(false);
        expect(
          fixture.debugElement.query(
            By.css('.capacity-indicator__alert--danger'),
          ),
        ).toBeTruthy();
        expect(showAlert).toHaveBeenCalledTimes(1);
        expect(showAlert).toHaveBeenCalledWith(
          'warning',
          'workbench.capacity.near_limit_toast',
        );

        // Still near the limit: no second toast.
        fixture.detectChanges();
        expect(showAlert).toHaveBeenCalledTimes(1);
      },
    );

    describe('the callout pointing at the figures', () => {
      const callout = () =>
        fixture.debugElement.query(By.css('.capacity-indicator__callout'));
      const nearLimit = () =>
        storage.set({
          usedBytes: 9_000_000_000,
          quotaBytes: 10_000_000_000,
          modelsEstimateBytes: 400_000_000,
        });

      beforeEach(() => {
        jest
          .spyOn(TestBed.inject(AlertService), 'showAlert')
          .mockResolvedValue(undefined as never);
      });

      it('appears on crossing a limit, flags the panel, and is dismissable', () => {
        fixture.detectChanges();
        expect(callout()).toBeNull();

        nearLimit();
        fixture.detectChanges();
        expect(callout()).toBeTruthy();
        expect(callout().attributes['role']).toBe('alert');
        expect(
          fixture.debugElement.query(By.css('.capacity-indicator--flagged')),
        ).toBeTruthy();

        callout()
          .query(By.css('.capacity-indicator__callout-close'))
          .nativeElement.click();
        fixture.detectChanges();
        expect(callout()).toBeNull();
        expect(
          fixture.debugElement.query(By.css('.capacity-indicator--flagged')),
        ).toBeNull();
      });

      it('goes away by itself once usage drops below the limit', () => {
        nearLimit();
        fixture.detectChanges();
        expect(callout()).toBeTruthy();

        storage.set({
          usedBytes: 1_000_000_000,
          quotaBytes: 10_000_000_000,
          modelsEstimateBytes: 400_000_000,
        });
        fixture.detectChanges();
        expect(callout()).toBeNull();
      });

      it('scrolls the panel into view instead of toasting when it is on screen', () => {
        const host = fixture.nativeElement as HTMLElement;
        host.getClientRects = () => [{}] as unknown as DOMRectList;
        const scroll = jest.fn();
        host.scrollIntoView = scroll;
        const showAlert = TestBed.inject(AlertService).showAlert as jest.Mock;

        nearLimit();
        fixture.detectChanges();

        expect(scroll).toHaveBeenCalledWith(
          expect.objectContaining({ block: 'nearest' }),
        );
        expect(showAlert).not.toHaveBeenCalled();
      });
    });
  });
});
