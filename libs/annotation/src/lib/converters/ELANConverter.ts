import { OAudiofile } from '@tratt/media';
import { last } from '@tratt/utilities';
import { FileInfo } from '@tratt/web-media';
import X2JS from 'x2js';
import { OAnnotJSON, OLabel, OSegment, OSegmentLevel } from '../annotjson';
import {
  Converter,
  ExportResult,
  IFile,
  ImportResult,
  TrattAnnotationFormatType,
} from './Converter';
import { appendNotCheckMark, stripNotCheckMark } from './not-check-mark';
import {
  SpeakerImportOptions,
  speakerImportSchema,
  splitSpeaker,
} from './speaker';
import {
  BASWebservicesApplication,
  ELANApplication,
  OctraApplication,
} from './SupportedApplications';

/** Label that carries a segment's speaker (diarization). */
const SPEAKER_LABEL = 'Speaker';
/** Linguistic type of the speaker tiers (symbolic association). */
const SPEAKER_TYPE = 'speaker';
/** The dependent tier holding the speakers of `tierId`'s annotations. */
const speakerTierId = (tierId: string) => `${tierId} - ${SPEAKER_LABEL}`;

export class ELANConverter extends Converter {
  override _name: TrattAnnotationFormatType = 'ELAN';

  public constructor() {
    super();
    this._applications = [
      {
        application: new ELANApplication(),
        recommended: true,
      },
      {
        application: new OctraApplication(),
      },
      {
        application: new BASWebservicesApplication(),
      },
    ];
    this._extensions = ['.eaf'];
    this._conversion.export = true;
    this._conversion.import = true;
    this._encoding = 'UTF-8';
    this._multitiers = true;
    this._notice = `
- The attributes MEDIA_URL and RELATIVE_MEDIA_URL will be both set with the relative path. In order to open the transcript in ELAN the transcript file must be in the same folder as the audio file.
- Only attribute "ANNOTATION" of tier is going to be parsed.
`;
  }

  public export(annotation: OAnnotJSON, audiofile: OAudiofile): ExportResult {
    if (!annotation) {
      return {
        error: 'Annotation file is undefined or null',
      };
    }

    let filename = '';

    const x2js = new X2JS();
    const relativeMediaUrl = `./${annotation.annotates || audiofile?.name || ''}`;

    const jsonObj = {
      _declaration: {
        _attributes: {
          version: '1.0',
          encoding: 'utf-8',
        },
      },
      ANNOTATION_DOCUMENT: {
        _AUTHOR: 'TRATT',
        _DATE: new Date().toISOString(),
        _FORMAT: '3.0',
        _VERSION: '3.0',
        '_xmlns:xsi': 'http://www.w3.org/2001/XMLSchema-instance',
        '_xsi:noNamespaceSchemaLocation':
          'http://www.mpi.nl/tools/elan/EAFv3.0.xsd',
        HEADER: {
          _TIME_UNITS: 'milliseconds',
          MEDIA_DESCRIPTOR: {
            _MEDIA_URL:
              audiofile?.url && audiofile.url !== ''
                ? audiofile.url
                : relativeMediaUrl,
            _RELATIVE_MEDIA_URL: relativeMediaUrl,
            _MIME_TYPE: 'audio/x-wav',
          },
        },
        TIME_ORDER: {
          TIME_SLOT: [] as any,
        },
        TIER: [] as any,
        LINGUISTIC_TYPE: {
          _LINGUISTIC_TYPE_ID: 'default',
        },
      },
    };

    let tsidCounter = 1;
    let aidCounter = 1;
    let hasSpeakerTier = false;
    for (let i = 0; i < annotation.levels.length; i++) {
      const level = annotation.levels[i];

      const tier = {
        ANNOTATION: [] as any,
        _TIER_ID: level.name,
        _LINGUISTIC_TYPE_REF: 'default',
      };
      jsonObj.ANNOTATION_DOCUMENT.TIER.push(tier);
      // Speaker per annotation (diarization), kept as a dependent tier.
      const speakers: { parentId: string; value: string }[] = [];

      if (level.type === 'SEGMENT') {
        // time slot on position 0 needed
        jsonObj.ANNOTATION_DOCUMENT.TIME_ORDER.TIME_SLOT.push({
          _TIME_SLOT_ID: `ts${tsidCounter++}`,
          _TIME_VALUE: `0`,
        });

        // read annotation
        for (const segment of level.items as OSegment[]) {
          const miliseconds = Math.round(
            ((segment.sampleStart + segment.sampleDur) /
              annotation.sampleRate) *
              1000,
          );

          // add time slot
          jsonObj.ANNOTATION_DOCUMENT.TIME_ORDER.TIME_SLOT.push({
            _TIME_SLOT_ID: `ts${tsidCounter}`,
            _TIME_VALUE: `${miliseconds}`,
          });

          // add alignable annotation
          const annotationId = `a${aidCounter}`;
          const transcriptionValue =
            segment.labels?.find((a) => a.name !== SPEAKER_LABEL)?.value ?? '';
          tier.ANNOTATION.push({
            ALIGNABLE_ANNOTATION: {
              _ANNOTATION_ID: annotationId,
              ANNOTATION_VALUE: appendNotCheckMark(
                transcriptionValue,
                segment.verified,
              ),
              _TIME_SLOT_REF1: `ts${tsidCounter - 1}`,
              _TIME_SLOT_REF2: `ts${tsidCounter}`,
            },
          });
          const speaker = segment.labels?.find(
            (a) => a.name === SPEAKER_LABEL,
          )?.value;
          if (speaker) {
            speakers.push({ parentId: annotationId, value: speaker });
          }
          aidCounter++;
          tsidCounter++;
        }
      }

      if (speakers.length > 0) {
        hasSpeakerTier = true;
        jsonObj.ANNOTATION_DOCUMENT.TIER.push({
          ANNOTATION: speakers.map(({ parentId, value }) => ({
            REF_ANNOTATION: {
              _ANNOTATION_ID: `a${aidCounter++}`,
              _ANNOTATION_REF: parentId,
              ANNOTATION_VALUE: value,
            },
          })),
          _TIER_ID: speakerTierId(level.name),
          _LINGUISTIC_TYPE_REF: SPEAKER_TYPE,
          _PARENT_REF: level.name,
        });
      }
    }

    if (hasSpeakerTier) {
      // Schema order: TIER*, LINGUISTIC_TYPE*, …, CONSTRAINT*.
      const doc = jsonObj.ANNOTATION_DOCUMENT as any;
      doc.LINGUISTIC_TYPE = [
        doc.LINGUISTIC_TYPE,
        {
          _LINGUISTIC_TYPE_ID: SPEAKER_TYPE,
          _TIME_ALIGNABLE: 'false',
          _CONSTRAINTS: 'Symbolic_Association',
        },
      ];
      doc.CONSTRAINT = {
        _STEREOTYPE: 'Symbolic_Association',
        _DESCRIPTION: '1-1 association with a parent annotation',
      };
    }

    filename = `${annotation.name}${this._extensions[0]}`;
    const result = x2js.js2xml(jsonObj);

    return {
      file: {
        name: filename,
        content: result,
        encoding: 'UTF-8',
        type: 'text/plain',
      },
    };
  }

  override needsOptionsForImport(
    file: IFile,
    audiofile: OAudiofile,
  ): any | undefined {
    return speakerImportSchema();
  }

  public import(
    file: IFile,
    audiofile: OAudiofile,
    options: SpeakerImportOptions = new SpeakerImportOptions(),
  ): ImportResult {
    if (!audiofile?.sampleRate) {
      return {
        error: 'Missing sample rate',
      };
    }
    if (!audiofile?.name) {
      return {
        error: 'Missing audio file name',
      };
    }

    const result: ImportResult = {
      annotjson: undefined,
      audiofile: undefined,
      error: '',
    };

    result.annotjson = new OAnnotJSON(
      audiofile.name,
      FileInfo.extractFileName(file.name).name,
      audiofile.sampleRate,
    );

    const x2js = new X2JS();
    const jsonXML = x2js.xml2js<ELAN30Object>(file.content);

    let counter = 1;

    if (jsonXML !== undefined && jsonXML['ANNOTATION_DOCUMENT']) {
      const timeUnit = jsonXML.ANNOTATION_DOCUMENT.HEADER._TIME_UNITS;

      if (timeUnit !== undefined && timeUnit === 'milliseconds') {
        const tiers = Array.isArray(jsonXML.ANNOTATION_DOCUMENT.TIER)
          ? jsonXML.ANNOTATION_DOCUMENT.TIER
          : [jsonXML.ANNOTATION_DOCUMENT.TIER];
        // Time-aligned annotations by id, so dependent (reference) tiers can
        // attach to them; reference annotations are applied afterwards.
        const segmentsById = new Map<string, OSegment>();
        const references: { tier: (typeof tiers)[number]; ref: any }[] = [];
        for (const tier of tiers) {
          // must be per tier: one shared cursor made every tier after the first
          // inherit the previous tier's end and so lose its own leading pad
          let lastSample = 0;
          const level: OSegmentLevel<OSegment> = new OSegmentLevel<OSegment>(
            tier._TIER_ID,
          );
          const readTier = (annotationElement: any) => {
            if (!annotationElement?.ALIGNABLE_ANNOTATION) {
              if (annotationElement?.REF_ANNOTATION) {
                references.push({
                  tier,
                  ref: annotationElement.REF_ANNOTATION,
                });
              }
              return;
            }
            const t1 = this.getSamplesFromTimeSlot(
              jsonXML,
              annotationElement.ALIGNABLE_ANNOTATION._TIME_SLOT_REF1,
              audiofile.sampleRate,
            );
            const t2 = this.getSamplesFromTimeSlot(
              jsonXML,
              annotationElement.ALIGNABLE_ANNOTATION._TIME_SLOT_REF2,
              audiofile.sampleRate,
            );

            if (t1 < 0 || t2 < 0) {
              result.error = 'Invalid time unit found';
            } else {
              if (t1 > lastSample) {
                // empty segment space before
                (level.items as OSegment[]).push(
                  new OSegment(
                    counter++,
                    lastSample,
                    t1 - lastSample,
                    [new OLabel(tier._TIER_ID, '')],
                    true,
                  ),
                );
              }

              // correct segment
              const split = splitSpeaker(
                annotationElement.ALIGNABLE_ANNOTATION.ANNOTATION_VALUE,
                options.speakerIdentifierPattern,
              );
              const { text: annotationText, verified } = stripNotCheckMark(
                split.text,
              );
              const labels = [new OLabel(tier._TIER_ID, annotationText)];
              if (split.speaker) {
                labels.push(new OLabel(SPEAKER_LABEL, split.speaker));
              }
              const segment = new OSegment(
                counter++,
                t1,
                t2 - t1,
                labels,
                verified,
              );
              (level.items as OSegment[]).push(segment);
              segmentsById.set(
                annotationElement.ALIGNABLE_ANNOTATION._ANNOTATION_ID,
                segment,
              );
            }
            lastSample = t2;
          };

          // The file may list cues in any order; the gap padding needs time order.
          const startOf = (element: any) =>
            element.ALIGNABLE_ANNOTATION
              ? this.getSamplesFromTimeSlot(
                  jsonXML,
                  element.ALIGNABLE_ANNOTATION._TIME_SLOT_REF1,
                  audiofile.sampleRate,
                )
              : 0;
          [tier.ANNOTATION ?? []]
            .flat()
            .sort((a, b) => startOf(a) - startOf(b))
            .forEach(readTier);

          if (level.items.length > 0) {
            if (
              last(level.items) &&
              last(level.items)!.sampleStart + last(level.items)!.sampleDur <
                audiofile.duration
            ) {
              // file space at end
              (level.items as OSegment[]).push(
                new OSegment(
                  counter++,
                  lastSample,
                  audiofile.duration - lastSample,
                  [new OLabel(tier._TIER_ID, '')],
                  true,
                ),
              );
            }

            result.annotjson.levels.push(level);
          }
        }

        // Speaker tiers (written by export, see speakerTierId) become the
        // Speaker label of their parent's segments. Other reference tiers
        // have no counterpart here and are skipped.
        for (const { tier, ref } of references) {
          const isSpeakerTier =
            tier._LINGUISTIC_TYPE_REF === SPEAKER_TYPE ||
            (!!tier._PARENT_REF &&
              tier._TIER_ID === speakerTierId(tier._PARENT_REF));
          const parent = segmentsById.get(ref._ANNOTATION_REF);
          const value = ref.ANNOTATION_VALUE;
          if (isSpeakerTier && parent && typeof value === 'string' && value) {
            parent.labels = parent.labels.filter(
              (a) => a.name !== SPEAKER_LABEL,
            );
            parent.labels.push(new OLabel(SPEAKER_LABEL, value));
          }
        }
      } else {
        result.error = 'The timeunits must be miliseconds';
      }
    } else {
      result.annotjson = undefined;
      result.audiofile = undefined;
      result.error = 'Input file is not compatible to ELAN format.';
    }

    return result;
  }

  private getSamplesFromTimeSlot(
    obj: ELAN30Object,
    slotID: string,
    sampleRate: number,
  ) {
    const rawSlots = obj.ANNOTATION_DOCUMENT.TIME_ORDER.TIME_SLOT;
    const slots = Array.isArray(rawSlots)
      ? rawSlots
      : rawSlots
        ? [rawSlots]
        : [];
    for (const timeorderElement of slots) {
      if (timeorderElement._TIME_SLOT_ID === slotID) {
        const miliseconds = timeorderElement._TIME_VALUE!;
        return Math.round((miliseconds / 1000) * sampleRate);
      }
    }

    return -1;
  }
}

export interface ELAN30Object {
  ANNOTATION_DOCUMENT: {
    _AUTHOR: string;
    _DATE: string;
    _FORMAT?: string;
    _VERSION: string;
    '_xmlns:xsi': string;
    '_xsi:noNamespaceSchemaLocation': string;
    LICENSE?: {
      _LICENSE_URL?: string;
    };
    HEADER: {
      _MEDIA_FILE?: string;
      _TIME_UNITS?: 'milliseconds' | 'NTSC-frames' | 'PAL-frames';
      MEDIA_DESCRIPTOR?: {
        _MEDIA_URL: string;
        _MIME_TYPE: string;
        _TIME_ORIGIN?: number;
        _EXTRACTED_FROM?: string;
        _RELATIVE_MEDIA_URL?: string;
      };
      LINKED_FILE_DESCRIPTOR?: {
        _LINK_URL: string;
        _RELATIVE_LINK_URL?: string;
        _MIME_TYPE: string;
        _TIME_ORIGIN?: number;
        _ASSOCIATED_WITH?: string;
      };
      PROPERTY: {
        _NAME?: string;
        _text: string;
      }[];
    };
    TIME_ORDER: {
      TIME_SLOT?: {
        _TIME_SLOT_ID: string;
        _TIME_VALUE?: number;
      }[];
    };
    TIER: {
      _LINGUISTIC_TYPE_REF: string;
      _TIER_ID: string;
      _PARTICIPANT?: string;
      _ANNOTATOR?: string;
      _DEFAULT_LOCALE?: string;
      _PARENT_REF?: string;
      _EXT_REF?: string;
      _LANG_REF?: string;
      ANNOTATION: {
        ALIGNABLE_ANNOTATION?: {
          _ANNOTATION_ID: string;
          _TIME_SLOT_REF1: string;
          _TIME_SLOT_REF2: string;
          _SVG_REF?: string;
          ANNOTATION_VALUE: string;
        };
        REF_ANNOTATION?: {
          _ANNOTATION_ID: string;
          _EXT_REF?: string;
          _LANG_REF: string;
          _CVE_REF: string;
          _ANNOTATION_REF: string;
          _PREVIOUS_ANNOTATION?: string;
          ANNOTATION_VALUE: string;
        };
      }[];
    }[];
    LINGUISTIC_TYPE: {
      _LINGUISTIC_TYPE_ID: string;
      _TIME_ALIGNABLE?: string;
      _CONSTRAINTS?: string;
      _GRAPHIC_REFERENCES?: boolean;
      _CONTROLLED_VOCABULARY_REF?: string;
      _EXT_REF?: string;
      _LEXICON_REF?: string;
    };
    LOCALE?: any;
    LANGUAGE?: {
      _LANG_ID: string;
      _LANG_DEF?: string;
      _LANG_LABEL?: string;
    };
    CONSTRAINT: {
      _DESCRIPTION?: string;
      _STEREOTYPE: string;
    }[];
    CONTROLLED_VOCABULARY?: {
      DESCRIPTION?: {
        _text: string;
        _LANG_REF: string;
      };
      CV_ENTRY_ML?: {
        CVE_VALUE: {
          _LANG_REF: string;
          _DESCRIPTION?: string;
          _text: string;
        };
        _CVE_ID: string;
        _EXT_REF?: string;
      };
      _CV_ID: string;
      _EXT_REF?: string;
    };
    LEXICON_REF?: {
      _LEX_REF_ID: string;
      _NAME: string;
      _TYPE: string;
      _URL: string;
      _LEXICON_ID: string;
      _LEXICON_NAME: string;
      _DATCAT_ID?: string;
      _DATCAT_NAME?: string;
    };
    EXTERNAL_REF?: {
      _EXT_REF_ID: string;
      _TYPE: string;
      _VALUE: string;
    };
  };
}
