import { describe, expect, it } from '@jest/globals';
import { LoginMode } from '../index';
import { LoginModeActions } from './login-mode.actions';
import { LoginModeReducers } from './login-mode.reducer';

const mode = LoginMode.LOCAL;

describe('import options are one setting per local session', () => {
  it('are shared by every file and keep the other formats', () => {
    const reducer = new LoginModeReducers(mode).create() as any;
    let state = reducer(undefined, { type: '@ngrx/store/init' });
    state = reducer(
      state,
      LoginModeActions.createBundle({
        mode,
        bundleId: 'bundle-2',
        sessionFile: {} as any,
      }),
    );
    state = reducer(
      state,
      LoginModeActions.selectBundle({ mode, bundleId: 'bundle-2' }),
    );
    for (const importOptions of [{ SRT: { a: 1 } }, { CTM: { b: 2 } }]) {
      state = reducer(
        state,
        LoginModeActions.changeImportOptions.do({ mode, importOptions }),
      );
    }

    for (const id of state.bundles.ids) {
      expect(state.bundles.entities[id].importOptions).toEqual({
        SRT: { a: 1 },
        CTM: { b: 2 },
      });
    }
  });
});
