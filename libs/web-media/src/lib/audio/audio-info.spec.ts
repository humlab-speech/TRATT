import { describe, expect, it } from 'vitest';
import { normalizeMimeType } from './audio-info';

describe('normalizeMimeType', () => {
  it('maps video/ogg to audio/ogg', () => {
    expect(normalizeMimeType('video/ogg')).toBe('audio/ogg');
  });

  // macOS (UTType) reports .wma as video/x-ms-wma; it must not become a video
  it('maps video/x-ms-wma to audio/x-ms-wma', () => {
    expect(normalizeMimeType('video/x-ms-wma')).toBe('audio/x-ms-wma');
  });

  it('keeps real video types', () => {
    expect(normalizeMimeType('video/mp4')).toBe('video/mp4');
  });
});
