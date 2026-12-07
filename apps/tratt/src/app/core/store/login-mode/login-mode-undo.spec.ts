import { describe, expect, it } from '@jest/globals';
import { TrattAnnotation, TrattAnnotationSegment } from '@tratt/annotation';
import { SampleUnit } from '@tratt/media';
import { LoginMode } from '../index';
import { AnnotationActions } from './annotation/annotation.actions';
import { initialState } from './annotation/annotation.reducer';
import { LoginModeReducers } from './login-mode.reducer';

const mode = LoginMode.ONLINE;

function withTiers(...names: string[]) {
  const t = new TrattAnnotation<TrattAnnotationSegment>();
  for (const name of names) {
    t.addLevel(t.createSegmentLevel(name));
  }
  t.changeLevelIndex(0);
  return t;
}

const names = (state: any) => state.transcript.levels.map((l: any) => l.name);

// An action that is persisted but not undo-tracked is silently wiped by the
// next UNDO of an older step.
describe('UNDO takes back only the newest transcript change', () => {
  const reducer = new LoginModeReducers(mode).create() as any;

  it.each([
    [
      'overwriteTranscript',
      AnnotationActions.overwriteTranscript.do({
        mode,
        saveToDB: true,
        transcript: withTiers('merged'),
      }),
    ],
    [
      'changeLevelName',
      AnnotationActions.changeLevelName.do({ mode, index: 0, name: 'renamed' }),
    ],
    [
      'duplicateLevel',
      AnnotationActions.duplicateLevel.do({ mode, index: 0 }),
    ],
  ])('%s', (_, action) => {
    let state: any = { ...initialState, transcript: withTiers('first') };
    state = reducer(
      state,
      AnnotationActions.addAnnotationLevel.do({
        mode,
        levelType: 'SEGMENT' as any,
        audioDuration: new SampleUnit(48000, 48000),
      }),
    );
    const before = names(state);

    state = reducer(state, action);
    state = reducer(state, { type: 'UNDO' });

    expect(names(state)).toEqual(before);
  });
});
