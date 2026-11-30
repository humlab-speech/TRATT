import { OAnnotJSON, OLabel, OSegment, OSegmentLevel } from '@tratt/annotation';
import { renamePlaceholderLevels } from '@tratt/utilities';
import {
  applySpeakerTurnsToAnnotJson,
  SpeakerTurn,
} from './local-diarization.service';

/**
 * Break marker written for ASR-detected pauses. ponytail: every shipped
 * guideline uses `<P>`; read it from the guidelines if one ever differs.
 */
export const PAUSE_MARKER = '<P>';

/** A silent gap shorter than this is absorbed by the unit before it (ms). */
export const MIN_PAUSE_MS = 100;

/**
 * Turns the empty gap units of an ASR level into `<P>` units. Gaps shorter
 * than {@link MIN_PAUSE_MS} between two units are absorbed by the unit before.
 */
function markPauses(level: OSegmentLevel<OSegment>, sampleRate: number): void {
  const minSamples = (MIN_PAUSE_MS / 1000) * sampleRate;
  const textLabel = (item: OSegment) =>
    item.labels.find((l) => l.name !== 'Speaker');
  const isEmpty = (item: OSegment) =>
    (textLabel(item)?.value ?? '').trim() === '';
  const items: OSegment[] = [];
  level.items.forEach((item, i) => {
    if (isEmpty(item)) {
      const prev = items[items.length - 1];
      if (prev && i < level.items.length - 1 && item.sampleDur < minSamples) {
        prev.sampleDur += item.sampleDur;
        return;
      }
      const label = textLabel(item);
      if (label) label.value = PAUSE_MARKER;
      else item.labels.push(new OLabel(level.name, PAUSE_MARKER));
    }
    items.push(item);
  });
  level.items = items;
  items.forEach((item, i) => (item.id = i + 1));
}

export interface TranscriptionFinalizationOptions {
  speakerTurns?: SpeakerTurn[];
  /** Localized tier name (follows the UI language). */
  defaultLevelName: string;
}

export function finalizeTranscriptionAnnotJson(
  annotJson: OAnnotJSON,
  options: TranscriptionFinalizationOptions,
): OAnnotJSON {
  renamePlaceholderLevels(annotJson, options.defaultLevelName);

  for (const level of annotJson.levels ?? []) {
    if (level instanceof OSegmentLevel) {
      markPauses(level as OSegmentLevel<OSegment>, annotJson.sampleRate);
    }
  }

  const result = options.speakerTurns?.length
    ? applySpeakerTurnsToAnnotJson(annotJson, options.speakerTurns)
    : annotJson;

  // Everything this function touches was produced automatically by ASR: no
  // human has listened to or edited it yet, so every transcription segment
  // starts out as non-verified. Stamp AFTER diarization so rebuilt segments
  // (which preserve `verified` from their source) keep the same value.
  for (const level of result.levels ?? []) {
    if (level instanceof OSegmentLevel) {
      for (const item of level.items) {
        if (item instanceof OSegment) {
          item.verified = false;
        }
      }
    }
  }

  return result;
}
