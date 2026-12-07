import { describe, expect, it, jest } from '@jest/globals';
import { OAudiofile } from '@tratt/media';
import { FileInfo } from '@tratt/web-media';
import { AppInfo } from '../../../app.info';
import { TrattDropzoneService } from './tratt-dropzone.service';

const TRANSLATED: string[] = [];

const newService = () =>
  new TrattDropzoneService(
    { openModal: jest.fn(async () => ({ action: 'cancel' })) } as never,
    { dispatch: jest.fn() } as never,
    {
      translate: (k: string) => {
        TRANSLATED.push(k);
        return k;
      },
    } as never,
  );

const textgrid = `File type = "ooTextFile"
Object class = "TextGrid"

xmin = 0
xmax = 1
tiers? <exists>
size = 1
item []:
    item [1]:
        class = "IntervalTier"
        name = "words"
        xmin = 0
        xmax = 1
        intervals: size = 1
        intervals [1]:
            xmin = 0
            xmax = 1
            text = "hello"
`;

const rows = () =>
  ['a.TextGrid', 'b.TextGrid'].map((name, i) => ({
    id: i + 1,
    status: 'waiting' as const,
    progress: 1,
    checked_converters: 0,
    content: textgrid,
    file: new FileInfo(name, 'text/plain', 10),
  }));

describe('a converter that throws', () => {
  it('produces an invalid row and lets the rest of the drop run', async () => {
    const converter: any = AppInfo.converters.find(
      (c) => c.name === 'TextGrid',
    );
    expect(converter).toBeDefined();
    const spy = jest.spyOn(converter, 'import').mockImplementation(() => {
      throw new Error('injected structural failure');
    });
    try {
      const service = newService();
      const audio = new OAudiofile();
      audio.name = 'a.wav';
      audio.sampleRate = 16000;
      audio.duration = 16000;
      (service as any)._oaudiofile = audio;
      const files = rows();
      (service as any)._files = files;

      let rejected: unknown;
      await (service as any)
        .checkForValidFiles()
        .catch((e: unknown) => (rejected = e));

      expect(rejected).toBeUndefined();
      expect(files[0].status).toBe('invalid');
      expect(TRANSLATED).toContain('dropzone.invalid transcript');
      expect(files[1].status).not.toBe('waiting');
    } finally {
      spy.mockRestore();
    }
  });
});
