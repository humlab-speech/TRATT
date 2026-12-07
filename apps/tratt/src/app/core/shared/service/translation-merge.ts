// Separate from LocalTranslationService so it can be tested: the service uses
// `import.meta.url`, which jest cannot load.
import { OAnnotJSON, OLabel, OSegment, OSegmentLevel } from '@tratt/annotation';
import { getEnglishLanguageLabel } from '@tratt/utilities';
import {
  isPauseValue,
  DEFAULT_BREAK_MARKER_CODE as PAUSE_MARKER,
} from './local-transcription-finalization';

export interface MergeOptions {
  sourceLanguage: string;
  targetLanguage: string;
}

export interface TranslatedSegment {
  id: number;
  text: string;
}

/**
 * Renumbering the copies to 1..n retargets every `links` entry, because `OLink` is only
 * `{fromID, toID}` with no level qualifier. So a transcript that carries links keeps the source
 * level's ids unchanged (links keep resolving to the units they resolved to before the import) and
 * the NEW target level is numbered above the highest id already in the file, where it cannot collide
 * with any tier an existing link could resolve to. Link-free files stay compacted to 1..n.
 * Mirrors `keepSourceIds` in transcript-pairing.ts.
 */
function idsToUse(annotJson: OAnnotJSON): {
  keepSourceIds: boolean;
  nextId: number;
} {
  const keepSourceIds = (annotJson.links?.length ?? 0) > 0;
  const maxId = Math.max(
    0,
    ...annotJson.levels.flatMap(
      (lvl) => (lvl as OSegmentLevel<OSegment>).items?.map((i) => i.id) ?? [],
    ),
  );
  return { keepSourceIds, nextId: maxId + 1 };
}

export function appendTranslatedLevel(
  annotJson: OAnnotJSON,
  sourceLevel: OSegmentLevel<OSegment>,
  translated: TranslatedSegment[],
  options: MergeOptions,
): OAnnotJSON {
  const sourceLevelName = getEnglishLanguageLabel(options.sourceLanguage);
  const targetLevelName = getEnglishLanguageLabel(options.targetLanguage);

  const usedNames = new Set(annotJson.levels.map((l) => l.name));

  let uniqueSourceName = sourceLevelName;
  let counter = 2;
  while (usedNames.has(uniqueSourceName)) {
    uniqueSourceName = `${sourceLevelName} (${counter++})`;
  }
  usedNames.add(uniqueSourceName);

  let uniqueTargetName = targetLevelName;
  counter = 2;
  while (usedNames.has(uniqueTargetName)) {
    uniqueTargetName = `${targetLevelName} (${counter++})`;
  }

  const extraLabelsOf = (item: OSegment) =>
    (item.labels ?? []).slice(1).map((l) => new OLabel(l.name, l.value));

  const { keepSourceIds, nextId } = idsToUse(annotJson);

  const sourceItems = sourceLevel.items.map((item, idx) => {
    const label = item.labels?.[0];
    const labels: OLabel[] = label
      ? [new OLabel(uniqueSourceName, label.value)]
      : [];
    labels.push(...extraLabelsOf(item));
    return new OSegment(
      keepSourceIds ? item.id : idx + 1,
      item.sampleStart,
      item.sampleDur,
      labels,
      item.verified,
    );
  });

  const targetItems = sourceLevel.items.map((item, idx) => {
    const tr = translated.find((t) => t.id === idx);
    const isPause = isPauseValue(item.labels?.[0]?.value);
    const text = isPause ? PAUSE_MARKER : (tr?.text ?? '');
    const labels: OLabel[] = [new OLabel(uniqueTargetName, text)];
    labels.push(...extraLabelsOf(item));
    // Machine translation is automatically produced text: non-verified
    // until a human listens to or edits it.
    return new OSegment(
      keepSourceIds ? nextId + idx : idx + 1,
      item.sampleStart,
      item.sampleDur,
      labels,
      false,
    );
  });

  const sourceLevel_ = new OSegmentLevel<OSegment>(
    uniqueSourceName,
    sourceItems,
  );
  const targetLevel = new OSegmentLevel<OSegment>(
    uniqueTargetName,
    targetItems,
    uniqueSourceName,
    'translation',
  );

  const mergedLevels = [
    sourceLevel_.serialize(),
    ...(annotJson.levels ?? [])
      .filter((l) => l.name !== sourceLevel.name)
      .map((l) => l.serialize()),
    targetLevel.serialize(),
  ];
  const mergedLinks = (annotJson.links ?? []).map((l) => l.serialize());
  return new OAnnotJSON(
    annotJson.annotates,
    annotJson.name,
    annotJson.sampleRate,
    mergedLevels,
    mergedLinks,
  );
}
