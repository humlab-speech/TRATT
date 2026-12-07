import { describe, expect, it, jest } from '@jest/globals';

jest.mock('../../core/component/navbar', () => ({}));

import { ShortcutService } from '../../core/shared/service/shortcut.service';
import { LinearEditorComponent } from './linear-editor.component';

const create = () => {
  const component: any = new LinearEditorComponent(
    {
      audiomanagers: [],
      audioManager: { createSampleUnit: (n: number) => ({ samples: n }) },
    } as any,
    {} as any,
    { currentLevel: { items: [] } } as any,
    {} as any,
    { markForCheck: () => undefined } as any,
    {} as any,
    {} as any,
    {} as any,
  );
  component.appStorage = { logging: false };
  const chunk = () => ({
    stopPlayback: jest.fn(() => Promise.resolve()),
    pausePlayback: jest.fn(() => Promise.resolve()),
    startPlayback: jest.fn(() => Promise.resolve()),
    stepBackward: jest.fn(() => Promise.resolve()),
  });
  component.audioChunkTop = chunk();
  component.audioChunkDown = chunk();
  component.selectedAudioChunk = component.audioChunkTop;
  return component;
};

const register = (component: any, service: ShortcutService) => {
  service.registerShortcutGroup({
    name: 'signaldisplay_top_audio',
    enabled: true,
    items: component.audioShortcutsTopDisplay.items,
  });
  service.registerShortcutGroup({
    name: 'signaldisplay_down_audio',
    enabled: true,
    items: component.audioShortcutsBottomDisplay.items,
  });
};

const pressEsc = (target: Element | Document) => {
  const ev = new KeyboardEvent('keydown', {
    key: 'Escape',
    bubbles: true,
    cancelable: true,
  });
  Object.defineProperty(ev, 'keyCode', { get: () => 27 });
  Object.defineProperty(ev, 'which', { get: () => 27 });
  target.dispatchEvent(ev);
  return ev;
};

describe('one ESC press in the linear editor', () => {
  it('is registered for exactly one of the two audio groups', () => {
    const component = create();
    const service = new ShortcutService();
    register(component, service);
    const escOwners = service.groups.filter((g) =>
      (g.items as any[]).some((i) => i.keys?.pc === 'ESC'),
    );
    expect(escOwners.map((g) => g.name)).toEqual(['signaldisplay_top_audio']); // fails today: both
  });

  it('stops the focused chunk only, and logs one row', () => {
    const component = create();
    const service = new ShortcutService();
    register(component, service);
    const logged = jest
      .spyOn(component, 'triggerUIActionAfterShortcut')
      .mockImplementation(() => undefined);
    const viewer = document.createElement('div');
    viewer.id = 'viewer';
    document.body.appendChild(viewer);
    try {
      pressEsc(viewer);
      expect(component.audioChunkTop.stopPlayback).toHaveBeenCalledTimes(1);
      expect(component.audioChunkDown.stopPlayback).not.toHaveBeenCalled(); // fails today: both stop
      expect(logged).toHaveBeenCalledTimes(1); // fails today: two rows
      expect(component.selectedAudioChunk).toBe(component.audioChunkTop); // fails today: flipped to down
    } finally {
      viewer.remove();
    }
  });

  it('control: a transport button (no key event) still stops its own chunk', () => {
    const component = create();
    jest
      .spyOn(component, 'triggerUIActionAfterShortcut')
      .mockImplementation(() => undefined);
    component.onAudioStop(
      undefined as any,
      { name: 'stop' } as any,
      { shortcut: 'esc' } as any,
      { name: 'signaldisplay_down_audio' } as any,
    );
    expect(component.audioChunkDown.stopPlayback).toHaveBeenCalledTimes(1);
    expect(component.audioChunkTop.stopPlayback).not.toHaveBeenCalled();
  });

  it('control: step_backward keeps its own per-display keys', () => {
    const component = create();
    const keys = (g: any) =>
      (g.items as any[]).find((i) => i.name === 'step_backward')?.keys?.pc;
    expect(keys(component.audioShortcutsTopDisplay)).toBe('SHIFT + BACKSPACE');
    expect(keys(component.audioShortcutsBottomDisplay)).toBe('SHIFT + ENTER');
  });
});
