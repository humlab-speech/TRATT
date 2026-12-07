import { describe, expect, it, jest } from '@jest/globals';
// jsdom has no structuredClone, which fake-indexeddb needs
(globalThis as any).structuredClone ??= (v: unknown) =>
  JSON.parse(JSON.stringify(v));
import 'fake-indexeddb/auto';
import { ReplaySubject, throwError } from 'rxjs';
import { TrattDatabase } from '../../shared/tratt-database';
import { LoginMode } from '../index';
import { DEFAULT_BUNDLE_ID } from '../login-mode/annotation/local-bundle-collection';
import { LoginModeActions } from '../login-mode/login-mode.actions';
import { IDBEffects } from './idb-effects.service';

describe('deleting recordings', () => {
  it('tells the user when the stored transcript could not be deleted', () => {
    const actions$ = new ReplaySubject<any>(1);
    const showAlert = jest.fn();
    const effects = new IDBEffects(
      actions$ as any,
      { deleteLocalBundles: () => throwError(() => new Error('disk')) } as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      { translate: (key: string) => key } as any,
      { showAlert } as any,
    );
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    effects.removeBundles$.subscribe();

    actions$.next(
      LoginModeActions.removeBundles({
        mode: LoginMode.LOCAL,
        bundleIds: ['bundle-2'],
      }),
    );

    expect(showAlert).toHaveBeenCalledWith(
      'danger',
      'alerts.delete failed',
      false,
    );
  });

  it("keeps the session's import options when the first file is deleted", async () => {
    const db = new TrattDatabase('bundle-delete');
    await db.init();
    await db.bundles.bulkPut([
      { bundleId: DEFAULT_BUNDLE_ID, name: 'annotation', value: {} },
      { bundleId: DEFAULT_BUNDLE_ID, name: 'importOptions', value: {} },
    ] as any);

    await db.deleteLocalBundles([DEFAULT_BUNDLE_ID]);

    const left = await db.bundles.toArray();
    expect(left.map((row: any) => row.name)).toEqual(['importOptions']);
    db.close();
  });
});
