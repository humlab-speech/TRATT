import {
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  EventEmitter,
  OnDestroy,
  OnInit,
  ViewChild,
} from '@angular/core';
import { TranscrEditorComponent } from '../../core/component';

import {
  TrattAnnotationSegment,
  TrattAnnotationSegmentLevel,
} from '@tratt/annotation';
import { SampleUnit } from '@tratt/media';
import {
  AudioplayerComponent,
  TrattComponentsModule,
} from '@tratt/ngx-components';
import {
  AudioChunk,
  AudioManager,
  Shortcut,
  ShortcutGroup,
} from '@tratt/web-media';
import { HotkeysEvent } from 'hotkeys-js';
import { AudioNavigationComponent } from '../../core/component/audio-navigation';
import { AudioNavigationComponent as AudioNavigationComponent_1 } from '../../core/component/audio-navigation/audio-navigation.component';
import { MergePopoverComponent } from '../../core/component/merge-popover';
import { TranscrEditorComponent as TranscrEditorComponent_1 } from '../../core/component/transcr-editor/transcr-editor.component';
import {
  AudioService,
  SettingsService,
  UserInteractionsService,
} from '../../core/shared/service';
import { AppStorageService } from '../../core/shared/service/appstorage.service';
import { ShortcutService } from '../../core/shared/service/shortcut.service';
import { AnnotationStoreService } from '../../core/store/login-mode/annotation/annotation.store.service';
import { TRATTEditor, TrattEditorRequirements } from '../tratt-editor';
import { EditedSegment, mergeEditedSegments } from './merge-edited-segments';
import { selectedBoundarySamples } from './selected-boundaries';

@Component({
  selector: 'tratt-audioplayer-gui',
  templateUrl: './dictaphone-editor.component.html',
  styleUrls: ['./dictaphone-editor.component.scss'],
  imports: [
    AudioNavigationComponent_1,
    TrattComponentsModule,
    TranscrEditorComponent_1,
    MergePopoverComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DictaphoneEditorComponent
  extends TRATTEditor
  implements OnInit, OnDestroy, AfterViewInit, TrattEditorRequirements
{
  public static editorname = 'Dictaphone Editor';

  @ViewChild('nav', { static: true }) nav!: AudioNavigationComponent;
  @ViewChild('audioplayer', { static: true })
  audioplayer!: AudioplayerComponent;
  @ViewChild('transcr', { static: true })
  public editor!: TranscrEditorComponent;

  public audiochunk!: AudioChunk;
  public audioManager!: AudioManager;
  public initialized: EventEmitter<void> = new EventEmitter<void>();

  public get highlighting(): boolean {
    return this.appStorage.highlightingEnabled ?? false;
  }

  public set highlighting(value: boolean) {
    this.appStorage.highlightingEnabled = value;
  }

  public segments?: TrattAnnotationSegment[] = [];

  private oldRaw = '';
  boundaryselected = false;

  onAudioPlayerPlay = (
    keyboardEvent: KeyboardEvent,
    shortcut: Shortcut,
    hotKeyEvent: HotkeysEvent,
  ) => {
    this.triggerUIAction(keyboardEvent, {
      shortcut: shortcut.name,
      value: hotKeyEvent.shortcut,
    });

    if (this.audiochunk.isPlaying) {
      this.audiochunk.pausePlayback().catch((error: any) => {
        console.error(error);
      });
    } else {
      this.audiochunk.startPlayback(false).catch((error: any) => {
        console.error(error);
      });
    }
  };

  onAudioStop = (
    keyboardEvent: KeyboardEvent,
    shortcut: Shortcut,
    hotKeyEvent: HotkeysEvent,
  ) => {
    this.triggerUIAction(keyboardEvent, {
      shortcut: shortcut.name,
      value: hotKeyEvent.shortcut,
    });

    this.audiochunk.stopPlayback().catch((error: any) => {
      console.error(error);
    });
  };

  onStepBackward = (
    keyboardEvent: KeyboardEvent,
    shortcut: Shortcut,
    hotKeyEvent: HotkeysEvent,
  ) => {
    this.triggerUIAction(keyboardEvent, {
      shortcut: shortcut.name,
      value: hotKeyEvent.shortcut,
    });

    this.audiochunk.stepBackward().catch((error: any) => {
      console.error(error);
    });
  };

  onStepBackwardTime = (
    keyboardEvent: KeyboardEvent,
    shortcut: Shortcut,
    hotKeyEvent: HotkeysEvent,
  ) => {
    this.triggerUIAction(keyboardEvent, {
      shortcut: shortcut.name,
      value: hotKeyEvent.shortcut,
    });

    this.audiochunk.stepBackwardTime(0.5).catch((error: any) => {
      console.error(error);
    });
  };

  public shortcuts: ShortcutGroup = {
    name: 'audioplayer',
    enabled: true,
    items: [
      {
        name: 'play_pause',
        keys: {
          mac: 'TAB',
          pc: 'TAB',
        },
        title: 'play pause',
        focusonly: false,
        callback: this.onAudioPlayerPlay,
      },
      {
        name: 'play_pause_shift_space',
        keys: {
          mac: 'SHIFT + SPACE',
          pc: 'SHIFT + SPACE',
        },
        title: 'play pause',
        focusonly: false,
        callback: this.onAudioPlayerPlay,
      },
      {
        name: 'stop',
        keys: {
          mac: 'ESC',
          pc: 'ESC',
        },
        title: 'stop playback',
        focusonly: false,
        callback: this.onAudioStop,
      },
      {
        name: 'step_backward',
        keys: {
          mac: 'SHIFT + BACKSPACE',
          pc: 'SHIFT + BACKSPACE',
        },
        title: 'step backward',
        focusonly: false,
        callback: this.onStepBackward,
      },
      {
        name: 'step_backwardtime',
        keys: {
          mac: 'SHIFT + TAB',
          pc: 'SHIFT + TAB',
        },
        title: 'step backward time',
        focusonly: false,
        callback: this.onStepBackwardTime,
      },
    ],
  };

  public get settings() {
    return this.audioplayer.settings;
  }

  public set settings(value: any) {
    this.audioplayer.settings = value;
  }

  public get app_settings(): any {
    return this.settingsService.appSettings;
  }

  public get projectsettings(): any {
    return this.settingsService.projectsettings;
  }

  constructor(
    public audio: AudioService,
    public shortcutService: ShortcutService,
    public annotationStoreService: AnnotationStoreService,
    private uiService: UserInteractionsService,
    public settingsService: SettingsService,
    public appStorage: AppStorageService,
    private cdr: ChangeDetectorRef,
  ) {
    super();
  }

  ngOnInit() {
    this.audioManager = this.audio.current!;
    this.audiochunk = this.audioManager.mainchunk.clone();
    this.editor.settings.markers =
      this.annotationStoreService.guidelines?.markers ?? [];
    this.editor.settings.specialMarkers.boundary = true;
    this.editor.settings.highlightingEnabled = true;

    this.shortcutService.unregisterShortcutGroup(this.shortcuts.name);
    this.shortcutService.registerShortcutGroup(this.shortcuts);

    this.initialized.emit();
  }

  ngAfterViewInit() {
    this.loadEditor();
  }

  override ngOnDestroy() {
    super.ngOnDestroy();
    // `?.`: a host can destroy an editor before its ngOnInit ran (the
    // workbench remounting twice within one change detection) — throwing
    // here would abort the host's remount and leave no editor at all.
    this.audioManager?.stopPlayback().catch(() => {
      console.error(`could not stop audio on editor switched`);
    });
    this.shortcutService.unregisterShortcutGroup(this.shortcuts.name);
  }

  onButtonClick(event: { type: string; timestamp: number }) {
    this.uiService.addElementFromEvent(
      'mouseclick',
      { value: event.type },
      event.timestamp,
      this.audioManager.playPosition,
      this.editor.textSelection,
      undefined,
      undefined,
      'audio_buttons',
    );
  }

  afterSpeedChange(event: { new_value: number; timestamp: number }) {
    this.appStorage.audioSpeed = event.new_value;
    this.uiService.addElementFromEvent(
      'slider',
      event,
      event.timestamp,
      this.audioManager.playPosition,
      this.editor.textSelection,
      undefined,
      undefined,
      'audio_speed',
    );
  }

  afterVolumeChange(event: { new_value: number; timestamp: number }) {
    this.appStorage.audioVolume = event.new_value;
    this.uiService.addElementFromEvent(
      'slider',
      event,
      event.timestamp,
      this.audioManager.playPosition,
      this.editor.textSelection,
      undefined,
      undefined,
      'audio_volume',
    );
  }

  afterTyping(status: string) {
    if (status === 'started') {
      this.oldRaw = this.editor.rawText;
    }

    if (status === 'stopped') {
      if (this.oldRaw === this.editor.rawText) {
        this.appStorage.savingNeeded = false;
        this.oldRaw = this.editor.rawText;
      }

      this.editor.updateRawText();
      this.saveTranscript();

      if (this.oldRaw === this.editor.rawText) {
        this.appStorage.saving.emit('success');
      }
    }
  }

  // TrattEditorRequirements: commits whatever's still sitting inside the
  // typing-debounce window straight to the store, bypassing the timer —
  // called by a host about to dispose this editor's view (e.g. a live
  // editor switch), so an edit mid-debounce isn't silently lost.
  flushPendingEdits(): void {
    this.afterTyping('stopped');
  }

  private triggerUIAction = (keyboardEvent: Event, shortcutObj: any) => {
    shortcutObj.value = `audio:${shortcutObj.value}`;
    this.uiService.addElementFromEvent(
      'shortcut',
      shortcutObj,
      Date.now(),
      this.audioManager.playPosition,
      this.editor.textSelection,
      undefined,
      undefined,
      'texteditor',
    );
  };

  onBoundaryClicked(samples: SampleUnit) {
    const i: number =
      this.annotationStoreService.transcript?.getCurrentSegmentIndexBySamplePosition(
        samples,
      ) ?? -1;

    if (i > -1) {
      this.boundaryselected = true;
      const start =
        i > 0
          ? (this.annotationStoreService.currentLevel?.items[i - 1] as any).time
              .samples
          : 0;

      new Promise<void>((resolve) => {
        if (this.audiochunk.isPlaying) {
          this.audiochunk.stopPlayback().then(resolve);
        } else {
          resolve();
        }
      }).then(() => {
        this.audiochunk.startpos = this.audioManager.createSampleUnit(start);
        this.audiochunk.selection.end = (this.annotationStoreService
          .currentLevel!.items[i] as any)!.time.clone();

        this.audiochunk.startPlayback().then(() => {
          // set start pos to selected boundary
          this.audiochunk.startpos = samples.clone();
          this.audioplayer.update();
        });
        this.boundaryselected = false;
      });
    } else {
      this.boundaryselected = false;
    }
  }

  onBoundaryInserted() {
    this.uiService.addElementFromEvent(
      'segment',
      { value: 'boundaries:add' },
      Date.now(),
      this.audioManager.playPosition,
      this.editor.textSelection,
      undefined,
      undefined,
      'texteditor',
    );
  }

  onMarkerInsert(markerCode: string) {
    this.uiService.addElementFromEvent(
      'shortcut',
      { value: 'markers:' + markerCode },
      Date.now(),
      this.audioManager.playPosition,
      this.editor.textSelection,
      undefined,
      undefined,
      'texteditor',
    );
  }

  onMarkerClick(markerCode: string) {
    this.afterTyping('stopped');

    this.uiService.addElementFromEvent(
      'mouseclick',
      { value: markerCode },
      Date.now(),
      this.audioManager.playPosition,
      this.editor.textSelection,
      undefined,
      undefined,
      'texteditor_toolbar',
    );
  }

  /** Popup offered after marking text across 2+ units. */
  mergeOffer: {
    x: number;
    y: number;
    samples: number[];
  } | null = null;

  onEditorMouseUp(event: MouseEvent) {
    // clicking a boundary marker selects the image, not text
    if ((event.target as HTMLElement | null)?.tagName === 'IMG') {
      return;
    }
    setTimeout(() => {
      const wysiwyg = this.editor.wysiwyg;
      const range = window.getSelection()?.rangeCount
        ? window.getSelection()!.getRangeAt(0)
        : undefined;
      const samples =
        wysiwyg && range && this.annotationStoreService.canMergeCurrentLevel()
          ? selectedBoundarySamples(wysiwyg, range)
          : [];
      this.mergeOffer = samples.length
        ? { x: event.clientX, y: event.clientY, samples }
        : null;
      this.cdr.markForCheck();
    });
  }

  confirmMerge() {
    const offer = this.mergeOffer;
    this.mergeOffer = null;
    if (offer) {
      // flush typed text so every marked boundary exists in the store
      this.saveTranscript();
      const items = this.annotationStoreService.currentLevel?.items ?? [];
      const indexOf = (samples: number) =>
        items.findIndex((i) => (i as any).time.samples === samples);
      const from = indexOf(offer.samples[0]);
      const last = indexOf(offer.samples[offer.samples.length - 1]);
      if (from > -1 && last > -1) {
        this.annotationStoreService.mergeCurrentLevelItems(from, last + 1);
        this.loadEditor();
      }
    }
    this.cdr.markForCheck();
  }

  dismissMerge() {
    this.mergeOffer = null;
    this.cdr.markForCheck();
  }

  saveTranscript() {
    const transcript = this.annotationStoreService.transcript!.clone();

    if (transcript.currentLevel && transcript.currentLevel.type === 'SEGMENT') {
      const previous = [
        ...(
          transcript.currentLevel as TrattAnnotationSegmentLevel<TrattAnnotationSegment>
        ).items,
      ];
      const rawText = this.editor.rawText;
      // split text at the position of every boundary marker
      let segTexts: string[] = rawText.split(/\s*{[0-9]+}\s*/g);

      const samplesArray: number[] = [];
      rawText.replace(new RegExp(/\s*{([0-9]+)}\s*/, 'g'), (match, g1) => {
        samplesArray.push(Number(g1));
        return '';
      });

      // remove invalid boundaries
      if (segTexts.length > 1) {
        let start = 0;
        for (let i = 0; i < samplesArray.length; i++) {
          if (!(samplesArray[i] > start)) {
            // remove boundary
            samplesArray.splice(i, 1);

            // concat
            segTexts[i + 1] = segTexts[i] + segTexts[i + 1];
            segTexts.splice(i, 1);

            --i;
          } else {
            start = samplesArray[i];
          }
        }
      }

      segTexts = segTexts.map((a: string) => {
        return a.replace(/(^\s+)|(\s+$)/g, '');
      });

      const edited: EditedSegment[] = segTexts.map((text, i) => ({
        time:
          i < samplesArray.length
            ? new SampleUnit(samplesArray[i], this.audioManager.sampleRate)
            : this.audioManager.resource.info.duration,
        text,
      }));

      // Keeps each segment's id and its labels this editor doesn't show
      // (diarization speakers); `undefined` = nothing changed, so a flush
      // on switching files/editors doesn't rewrite the transcript.
      const items = mergeEditedSegments(
        previous,
        edited,
        transcript.currentLevel.name,
        (time, labels) => transcript.createSegment(time, labels),
      );
      if (!items) {
        return;
      }
      // The dictaphone's text is what the user typed for the whole
      // transcript: every resulting segment is verified by the edit.
      for (const item of items) {
        item.verified = true;
      }
      transcript.currentLevel.overwriteItems(items as any);
      this.annotationStoreService.overwriteTranscript(transcript);
    }
  }

  public update() {
    this.audiochunk.startpos = this.audiochunk.time.start;
    this.loadEditor();
    this.cdr.markForCheck();
  }

  public afterFirstInitialization() {
    // ignore
  }

  public enableAllShortcuts() {
    this.shortcutsEnabled = true;
  }

  public disableAllShortcuts() {
    this.shortcutsEnabled = false;
  }

  onKeyUp() {
    this.appStorage.savingNeeded = true;
  }

  onTranscrEditorRedoUndo(type: 'undo' | 'redo') {
    this.subscriptionManager.removeByTag('annochange');
    this.subscriptionManager.add(
      this.appStorage.annotationChanged.subscribe(() => {
        this.subscriptionManager.removeByTag('annochange');
        this.loadEditor();
        this.cdr.markForCheck();
      }),
      'annochange',
    );

    if (type === 'undo') {
      this.appStorage.undo();
    } else if (type === 'redo') {
      this.appStorage.redo();
    }
  }

  openSegment(index: number) {
    // ignore
  }

  private loadEditor() {
    if (
      this.annotationStoreService.currentLevel &&
      this.annotationStoreService.currentLevel instanceof
        TrattAnnotationSegmentLevel &&
      this.annotationStoreService.currentLevel.items.length > 0
    ) {
      this.segments = this.annotationStoreService.currentLevel.items;
    }
    this.editor.settings.height = 100;
    this.oldRaw = this.editor.rawText;
  }
}
