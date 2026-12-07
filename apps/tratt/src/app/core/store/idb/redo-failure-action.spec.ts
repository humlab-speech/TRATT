import { TestBed } from '@angular/core/testing';
import { describe, expect, it, jest } from '@jest/globals';
import { TranslocoService } from '@jsverse/transloco';
import { provideMockActions } from '@ngrx/effects/testing';
import { provideMockStore } from '@ngrx/store/testing';
import { SessionStorageService } from 'ngx-webstorage';
import { ReplaySubject } from 'rxjs';
import { AudioService } from '../../shared/service';
import { IDBService } from '../../shared/service/idb.service';
import { RoutingService } from '../../shared/service/routing.service';
import { ApplicationActions } from '../application/application.actions';
import { LoginMode, RootState } from '../index';
import { IDBEffects } from './idb-effects.service';

describe('saveAfterRedo failure actions', () => {
  it('answers redoFailed when there is no mode state', (done) => {
    const actions$ = new ReplaySubject(1);
    TestBed.configureTestingModule({
      providers: [
        IDBEffects,
        provideMockActions(() => actions$),
        provideMockStore({
          initialState: {
            application: { mode: LoginMode.ONLINE },
          } as unknown as RootState,
        }),
        { provide: IDBService, useValue: { saveAnnotation: jest.fn() } },
        { provide: SessionStorageService, useValue: {} },
        { provide: RoutingService, useValue: {} },
        { provide: AudioService, useValue: { audioManager: undefined } },
        {
          provide: TranslocoService,
          useValue: { translate: (k: string) => k },
        },
      ],
    });
    const effects = TestBed.inject(IDBEffects);
    const emitted: any[] = [];
    effects.saveAfterRedo.subscribe((a) => emitted.push(a));
    actions$.next(ApplicationActions.redo());
    setTimeout(() => {
      expect(
        emitted.some((a) => a.type === ApplicationActions.redoFailed.type),
      ).toBe(true);
      expect(
        emitted.some((a) => a.type === ApplicationActions.undoFailed.type),
      ).toBe(false);
      done();
    }, 0);
  });
});
