import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from '@jest/globals';
import { provideMockActions } from '@ngrx/effects/testing';
import { ReplaySubject } from 'rxjs';
import { ApplicationActions } from '../../store/application/application.actions';
import { IDBActions } from '../../store/idb/idb.actions';
import { AnnotationActions } from '../../store/login-mode/annotation/annotation.actions';
import { AnnotationSaveTracker } from './annotation-save-tracker.service';

describe('AnnotationSaveTracker counts the undo/redo writes', () => {
  let actions$: ReplaySubject<any>;
  let tracker: AnnotationSaveTracker;

  beforeEach(() => {
    actions$ = new ReplaySubject(1);
    TestBed.configureTestingModule({
      providers: [AnnotationSaveTracker, provideMockActions(() => actions$)],
    });
    tracker = TestBed.inject(AnnotationSaveTracker);
  });

  it('an undo is in flight until it is answered', () => {
    actions$.next(ApplicationActions.undo());
    expect(tracker.inFlight).toBe(1);
    actions$.next(ApplicationActions.undoSuccess());
    expect(tracker.inFlight).toBe(0);
  });

  it('a failed undo releases too, and so does either redo terminal', () => {
    actions$.next(ApplicationActions.undo());
    actions$.next(ApplicationActions.undoFailed({ error: 'x' } as any));
    expect(tracker.inFlight).toBe(0);

    actions$.next(ApplicationActions.redo());
    expect(tracker.inFlight).toBe(1);
    actions$.next(ApplicationActions.redoFailed({ error: 'x' } as any));
    expect(tracker.inFlight).toBe(0);

    actions$.next(ApplicationActions.redo());
    expect(tracker.inFlight).toBe(1);
    actions$.next(ApplicationActions.redoSuccess());
    expect(tracker.inFlight).toBe(0);
  });

  it('control: the existing save-trigger pairing is unchanged', () => {
    actions$.next(AnnotationActions.changeCurrentItemById.do({} as any));
    expect(tracker.inFlight).toBe(1);
    actions$.next(IDBActions.saveAnnotation.success());
    expect(tracker.inFlight).toBe(0);
  });

  it('control: an unpaired answer cannot drive the count negative', () => {
    actions$.next(ApplicationActions.undoSuccess());
    actions$.next(IDBActions.saveAnnotation.fail({ error: 'x' } as any));
    expect(tracker.inFlight).toBe(0);
  });
});
