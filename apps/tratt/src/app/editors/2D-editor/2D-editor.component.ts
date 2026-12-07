import {
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  EventEmitter,
  HostListener,
  OnDestroy,
  OnInit,
  Output,
  ViewChild,
} from '@angular/core';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { contains, hasProperty } from '@tratt/utilities';
import { TranscrEditorComponent } from '../../core/component';

import { NgStyle } from '@angular/common';
import { TrattAnnotation, TrattAnnotationSegment } from '@tratt/annotation';
import { AudioSelection, PlayBackStatus, SampleUnit } from '@tratt/media';
import {
  AudioViewerComponent,
  AudioviewerConfig,
  AudioViewerShortcutEvent,
  CurrentLevelChangeEvent,
  NgbModalWrapper,
  TrattComponentsModule,
} from '@tratt/ngx-components';
import {
  AudioChunk,
  AudioManager,
  Shortcut,
  ShortcutGroup,
} from '@tratt/web-media';
import { HotkeysEvent } from 'hotkeys-js';
import { interval, Subscription, timer } from 'rxjs';
import { AudioNavigationComponent } from '../../core/component/audio-navigation';
import { MergePopoverComponent } from '../../core/component/merge-popover';
import { NavbarService } from '../../core/component/navbar/navbar.service';
import { TrattModalService } from '../../core/modals/tratt-modal.service';
import {
  AlertService,
  AlertType,
  AudioService,
  SettingsService,
  UserInteractionsService,
} from '../../core/shared/service';
import { AppStorageService } from '../../core/shared/service/appstorage.service';
import { ShortcutService } from '../../core/shared/service/shortcut.service';
import { AnnotationStoreService } from '../../core/store/login-mode/annotation/annotation.store.service';
import { isDrag, MergeOffer, mergeOfferFor } from '../merge-offer';
import { TRATTEditor, TrattEditorRequirements } from '../tratt-editor';
import { TranscrWindowComponent } from './transcr-window';

@Component({
  selector: 'tratt-overlay-gui',
  templateUrl: './2D-editor.component.html',
  styleUrls: ['./2D-editor.component.scss'],
  imports: [
    TranslocoPipe,
    TrattComponentsModule,
    NgStyle,
    AudioNavigationComponent,
    MergePopoverComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TwoDEditorComponent
  extends TRATTEditor
  implements OnInit, AfterViewInit, TrattEditorRequirements, OnDestroy
{
  public static editorname = '2D-Editor';
  public initialized: EventEmitter<void> = new EventEmitter<void>();

  @ViewChild('viewer', { static: true }) viewer!: AudioViewerComponent;
  window?: NgbModalWrapper<TranscrWindowComponent>;
  @ViewChild('magnifier', { static: false }) magnifier!: AudioViewerComponent;
  @ViewChild('audionav', { static: true }) audionav!: AudioNavigationComponent;
  @Output() public openModal = new EventEmitter();

  public magnifierHidden = true;
  public selectedIndex!: number;
  public minimagnifier = {
    size: {
      width: 160,
      height: 160,
    },
    location: {
      x: 0,
      y: 0,
    },
  };

  public audioManager!: AudioManager;
  public audioChunkLines!: any;
  public audioChunkWindow!: AudioChunk;
  public audioChunkMagnifier!: AudioChunk;
  public miniMagnifierSettings!: AudioviewerConfig;
  private mousestate = 'initiliazied';
  private intervalID = undefined;
  private factor = 8;
  private scrolltimer?: Subscription;
  private shortcuts!: ShortcutGroup;
  private authWindow?: Window;

  onAudioPlayPause = (
    $event: KeyboardEvent,
    shortcut: Shortcut,
    hotkeyEvent: HotkeysEvent,
  ) => {
    this.triggerUIAction({
      shortcut: hotkeyEvent.shortcut,
      shortcutName: shortcut.name,
      value: shortcut.name,
      type: 'audio',
      timestamp: Date.now(),
    });
    if (this.audioChunkLines.isPlaying) {
      this.audioChunkLines.pausePlayback().catch((error: any) => {
        console.error(error);
      });
    } else {
      this.audioChunkLines.startPlayback(false).catch((error: any) => {
        console.error(error);
      });
    }
  };

  onAudioStop = (
    $event: KeyboardEvent,
    shortcut: Shortcut,
    hotkeyEvent: HotkeysEvent,
  ) => {
    this.triggerUIAction({
      shortcut: hotkeyEvent.shortcut,
      shortcutName: shortcut.name,
      value: shortcut.name,
      type: 'audio',
      timestamp: Date.now(),
    });
    this.audioChunkLines.stopPlayback().catch((error: any) => {
      console.error(error);
    });
  };

  onStepBackward = (
    $event: KeyboardEvent,
    shortcut: Shortcut,
    hotkeyEvent: HotkeysEvent,
  ) => {
    this.triggerUIAction({
      shortcut: hotkeyEvent.shortcut,
      shortcutName: shortcut.name,
      value: shortcut.name,
      type: 'audio',
      timestamp: Date.now(),
    });
    this.audioChunkLines.stepBackward().catch((error: any) => {
      console.error(error);
    });
  };

  onStepBackwardTime = (
    $event: KeyboardEvent,
    shortcut: Shortcut,
    hotkeyEvent: HotkeysEvent,
  ) => {
    this.triggerUIAction({
      shortcut: hotkeyEvent.shortcut,
      shortcutName: shortcut.name,
      value: shortcut.name,
      type: 'audio',
      timestamp: Date.now(),
    });
    this.audioChunkLines.stepBackwardTime(0.5).catch((error: any) => {
      console.error(error);
    });
  };

  onZoomInOut = (
    $event: KeyboardEvent,
    shortcut: Shortcut,
    hotkeyEvent: HotkeysEvent,
  ) => {
    if (this.shortcutsEnabled) {
      if (this.appStorage.showMagnifier) {
        if (hotkeyEvent.key === '.' || hotkeyEvent.key === ',') {
          if (hotkeyEvent.key === '.') {
            this.factor = Math.min(20, this.factor + 1);
          } else if (hotkeyEvent.key === ',') {
            if (this.factor > 3) {
              this.factor = Math.max(1, this.factor - 1);
            }
          }

          this.changeArea(
            this.magnifier,
            this.viewer,
            this.audioManager,
            this.audioChunkMagnifier,
            this.viewer.av.mouseCursor!,
            this.factor,
          ).then((newMagnifierChunk) => {
            if (newMagnifierChunk !== undefined) {
              this.audioChunkMagnifier = newMagnifierChunk;
              this.cd.detectChanges();
            }
          });
        }
      }
    }
  };

  private audioShortcuts: ShortcutGroup = {
    name: '2D-Editor',
    enabled: true,
    items: [
      {
        name: 'play_pause',
        keys: {
          mac: 'SHIFT + SPACE',
          pc: 'SHIFT + SPACE',
        },
        title: 'play pause',
        focusonly: false,
        callback: this.onAudioPlayPause,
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
          mac: 'SHIFT + ALT + BACKSPACE',
          pc: 'SHIFT + ALT + BACKSPACE',
        },
        title: 'step backward time',
        focusonly: false,
        callback: this.onStepBackwardTime,
      },
    ],
  };

  private windowShortcuts: ShortcutGroup = {
    name: 'transcription window',
    enabled: false,
    items: [
      // Esc never reaches the shortcut layer inside a dialog: don't list it.
      ...this.audioShortcuts.items
        .filter((a) => a.name !== 'stop')
        .map((a) => ({ ...a, callback: undefined })),
      {
        name: 'jump_left',
        keys: {
          mac: 'ALT + LEFT',
          pc: 'ALT + LEFT',
        },
        focusonly: false,
        title: 'jump_last_segment',
      },
      {
        name: 'jump_right',
        keys: {
          mac: 'ALT + RIGHT',
          pc: 'ALT + RIGHT',
        },
        focusonly: false,
        title: 'jump_next_segment',
      },
      {
        name: 'close_save',
        keys: {
          mac: 'ALT + DOWN',
          pc: 'ALT + DOWN',
        },
        focusonly: false,
        title: 'close_save',
      },
      {
        name: 'cycle_speaker',
        keys: {
          mac: 'CMD + S',
          pc: 'CTRL + S',
        },
        focusonly: false,
        title: 'cycle_speaker',
      },
    ],
  };

  private miniMagnifierShortcuts: ShortcutGroup = {
    name: 'mini magnifier',
    enabled: true,
    items: [
      /** TODO fix shortcut on focus
       * {
       *         name: 'zoom in',
       *         title: 'zoom in',
       *         keys: {
       *           mac: '.',
       *           pc: '.',
       *         },
       *         focusonly: true,
       *         callback: this.onZoomInOut,
       *       },
       *       {
       *         name: 'zoom out',
       *         title: 'zoom out',
       *         keys: {
       *           mac: ',',
       *           pc: ',',
       *         },
       *         focusonly: true,
       *         callback: this.onZoomInOut,
       *       },
       */
    ],
  };

  public get editor(): TranscrEditorComponent | undefined {
    return this.window?.componentInstance?.editor;
  }

  public get getHeight(): number {
    return window.innerHeight - 350;
  }

  public get app_settings(): any {
    return this.settingsService.appSettings;
  }

  public get projectsettings(): any {
    return this.settingsService.projectsettings;
  }

  constructor(
    public annotationStoreService: AnnotationStoreService,
    public audio: AudioService,
    public uiService: UserInteractionsService,
    public alertService: AlertService,
    public settingsService: SettingsService,
    public appStorage: AppStorageService,
    private cd: ChangeDetectorRef,
    private langService: TranslocoService,
    private modalService: TrattModalService,
    private shortcutService: ShortcutService,
    private navbarService: NavbarService,
  ) {
    super();
    this.initialized = new EventEmitter<void>();
    this.miniMagnifierSettings = new AudioviewerConfig();
    this.subscribe(this.modalService.onModalAction, {
      next: this.onModalAction,
    });
  }

  ngOnInit() {
    this.audioManager = this.audio.current!;
    this.audioChunkLines = this.audioManager.mainchunk.clone();
    this.audioChunkWindow = this.audioManager.mainchunk.clone();

    this.shortcutService.registerShortcutGroup({
      name: '2D-Editor viewer',
      enabled: true,
      items: this.viewer.settings.shortcuts.items,
    });
    this.shortcutService.registerShortcutGroup({
      name: '2D-Editor audio',
      enabled: true,
      items: this.audioShortcuts.items,
    });
    this.shortcutService.registerShortcutGroup(this.miniMagnifierShortcuts);
    this.shortcutService.registerShortcutGroup(this.windowShortcuts);

    this.viewer.settings.multiLine = true;
    // shade the unit under the pointer: the one Enter opens (Preferences)
    this.viewer.settings.unitHover = this.appStorage.highlightHoveredUnit;
    this.viewer.settings.lineheight = 70;
    this.viewer.settings.margin.top = 5;
    this.viewer.settings.margin.right = 0;
    this.viewer.settings.justifySignalHeight = true;
    this.viewer.settings.scrollbar.enabled = true;
    this.viewer.settings.roundValues = false;
    this.viewer.settings.stepWidthRatio =
      this.viewer.settings.pixelPerSec /
      this.audioManager.resource.info.sampleRate;
    this.viewer.settings.showTimePerLine = true;
    this.viewer.settings.showTranscripts = true;
    this.viewer.settings.showProgressBars = true;
    this.viewer.name = 'multiline viewer';

    this.viewer.secondsPerLine = this.appStorage.secondsPerLine ?? 5;

    this.miniMagnifierSettings.roundValues = false;
    this.miniMagnifierSettings.shortcutsEnabled = true;
    this.miniMagnifierSettings.selection.enabled = false;
    this.miniMagnifierSettings.boundaries.readonly = true;
    this.miniMagnifierSettings.cropping = 'circle';
    this.miniMagnifierSettings.cursor.fixed = true;

    this.audioChunkMagnifier = this.audioManager.mainchunk.clone();

    this.subscribe(this.viewer.alert, (result: any) => {
      this.alertService
        .showAlert(result.type as AlertType, result.message)
        .catch((error) => {
          console.error(error);
        });
    });

    this.subscribe(
      this.audioChunkLines.statuschange,
      (state: PlayBackStatus) => {
        if (state === PlayBackStatus.PLAYING) {
          if (this.appStorage.followPlayCursor) {
            if (this.scrolltimer !== undefined) {
              this.scrolltimer.unsubscribe();
            }

            this.scrolltimer = interval(1000).subscribe(() => {
              const absx = this.viewer.av.audioTCalculator!.samplestoAbsX(
                this.audioChunkLines.relativePlayposition!,
              );

              const lines = Math.floor(absx / this.viewer.av.innerWidth!);
              const y =
                lines *
                (this.viewer.settings.lineheight +
                  this.viewer.settings.margin.bottom);

              this.viewer.scrollToAbsY(y);
            });
          }
        } else {
          if (this.scrolltimer !== undefined) {
            this.scrolltimer.unsubscribe();
          }
        }
        this.cd.markForCheck();
      },
    );

    this.subscribe(this.appStorage.settingschange, (event) => {
      switch (event.key) {
        case 'secondsPerLine':
          this.viewer.onSecondsPerLineChanged(event.value);
          break;
        case 'highlightHoveredUnit':
          // the shading shapes are built with the lines, hence the redraw
          this.viewer.settings.unitHover = event.value;
          this.viewer.redraw();
          break;
      }
    });

    this.subscribe(
      this.annotationStoreService.segmentrequested,
      (segnumber: number) => {
        this.openSegment(segnumber);
      },
    );

    this.subscribe(this.annotationStoreService.importOptions$, {
      next: (importOptions) => {
        const pattern = Object.values(importOptions ?? {}).find(
          (o) => o?.speakerIdentifierPattern,
        )?.speakerIdentifierPattern;
        if (pattern) {
          this.viewer.settings.speakerPattern = pattern;
        }
      },
    });
  }

  override ngOnDestroy() {
    super.ngOnDestroy();
    // `?.`: a host can destroy an editor before its ngOnInit ran (the
    // workbench remounting twice within one change detection) — throwing
    // here would abort the host's remount and leave no editor at all.
    this.audioManager?.stopPlayback().catch(() => {
      console.error(`could not stop audio on editor switched`);
    });

    clearInterval(this.intervalID);
    if (this.scrolltimer !== undefined) {
      this.scrolltimer.unsubscribe();
    }

    this.shortcutService.unregisterShortcutGroup('2D-Editor viewer');
    this.shortcutService.unregisterShortcutGroup('2D-Editor audio');
    this.shortcutService.unregisterShortcutGroup(
      this.miniMagnifierShortcuts.name,
    );
    this.shortcutService.unregisterShortcutGroup(this.windowShortcuts.name);
  }

  ngAfterViewInit() {
    if (this.appStorage.showMagnifier) {
      this.magnifier.av.zoomY = this.factor;
    }
    const subscr = this.viewer.onInitialized.subscribe(() => {
      subscr.unsubscribe();
      this.initialized.emit();
    });
  }

  async onSegmentEntered(selected: any) {
    const currentLevel = this.annotationStoreService.currentLevel;

    if (
      currentLevel &&
      currentLevel.items &&
      selected.index > -1 &&
      selected.index < currentLevel.items.length
    ) {
      const segment = currentLevel.items[selected.index];

      if (segment !== undefined && segment instanceof TrattAnnotationSegment) {
        const start: SampleUnit =
          selected.index > 0
            ? (
                currentLevel.items[selected.index - 1] as TrattAnnotationSegment
              ).time.clone()
            : this.audioManager.createSampleUnit(0);
        this.selectedIndex = selected.index;
        this.audioChunkWindow = new AudioChunk(
          new AudioSelection(start, segment.time.clone()),
          this.audioManager,
        );
        this.shortcutsEnabled = false;

        this.viewer.disableShortcuts();

        this.window = this.modalService.openModalRef(
          TranscrWindowComponent,
          {
            ...TranscrWindowComponent.options,
            beforeDismiss: this.onWindowDismiss,
          },
          {
            audiochunk: this.audioChunkWindow,
            easyMode: this.appStorage.easyMode,
            segmentIndex: this.selectedIndex,
          },
        );
        this.subscriptionManager.removeByTag('windowActions');
        this.subscribe(
          this.window.componentInstance.act,
          {
            next: this.onWindowAction,
          },
          'windowActions',
        );

        this.uiService.addElementFromEvent(
          'segment',
          {
            value: 'entered',
          },
          Date.now(),
          this.audioManager.playPosition,
          undefined,
          undefined,
          {
            start: start.samples,
            length:
              (currentLevel.items[selected.index] as TrattAnnotationSegment)
                .time.samples - start.samples,
          },
          TwoDEditorComponent.editorname,
        );
        this.cd.markForCheck();
        this.cd.detectChanges();
      } else {
        console.error(`couldn't find segment with index ${selected.index}`);
      }
    }
  }

  onWindowAction = ({
    action,
    segmentIndex,
  }: {
    action: string;
    segmentIndex: number;
  }) => {
    if (action === 'close') {
      this.viewer.enableShortcuts();
      this.shortcutsEnabled = true;
      this.selectedIndex = segmentIndex;
      this.viewer.selectSegment(this.selectedIndex);
    } else if (action === 'overview') {
      this.shortcutsEnabled = false;
      this.openModal.emit('overview');
    }
  };

  onMouseOver($event: {
    event: MouseEvent | undefined;
    time: SampleUnit | undefined;
  }) {
    this.subscriptionManager.removeByTag('mouseTimer');
    this.mousestate = 'moving';

    this.doPlayOnHover(
      this.audioManager,
      this.appStorage.playOnHover ?? false,
      this.audioChunkLines,
      this.viewer.av.mouseCursor!,
    );

    if (this.appStorage.showMagnifier) {
      if (
        this.viewer.audioChunk!.time.duration.seconds !==
        this.viewer.av.mouseCursor!.seconds
      ) {
        this.magnifierHidden = false;
        this.subscribe(
          timer(0),
          () => {
            this.changeMagnifierPosition($event.event!, $event.time!);
            this.mousestate = 'ended';
            this.cd.markForCheck();
          },
          'mouseTimer',
        );
      } else {
        this.magnifierHidden = false;
      }
    } else {
      this.magnifierHidden = true;
    }
    this.cd.markForCheck();
  }

  public changeMagnifierPosition(
    mouseEvent: MouseEvent,
    cursorTime: SampleUnit,
  ) {
    const offsetX =
      mouseEvent.clientX -
      (mouseEvent.target as HTMLElement).getBoundingClientRect().left;
    const offsetY =
      mouseEvent.clientY -
      (mouseEvent.target as HTMLElement).getBoundingClientRect().top;

    const fullY = offsetY + 30 + this.minimagnifier.size.height;
    const x = offsetX - (this.minimagnifier.size.width - 10) / 2 - 2;

    const newPosition = { ...this.minimagnifier.location };

    if (fullY < this.viewer.height!) {
      // magnifier is fully visible
      newPosition.y = offsetY + 30;
    } else {
      // magnifier out of the bottom border of view rectangle
      newPosition.y = offsetY - 20 - this.minimagnifier.size.height;
    }
    newPosition.x = x;

    this.magnifierHidden = false;
    this.changeArea(
      this.magnifier,
      this.viewer,
      this.audioManager,
      this.audioChunkMagnifier,
      cursorTime,
      this.factor,
    ).then((newMagnifierChunk) => {
      if (newMagnifierChunk !== undefined) {
        this.audioChunkMagnifier = newMagnifierChunk;
        this.minimagnifier.location = newPosition;
        this.viewer.av.focus();
        this.cd.detectChanges();
      }
    });
  }

  onShortCutViewerTriggered($event: AudioViewerShortcutEvent) {
    this.triggerUIAction($event);
    if ($event.shortcutName === 'undo' || $event.shortcutName === 'redo') {
      if (this.appStorage.undoRedoDisabled) {
        this.alertService.showAlert(
          'danger',
          this.langService.translate('alerts.undo deactivated'),
        );
      }
      if ($event.shortcutName === 'undo') {
        this.appStorage.undo();
      } else if ($event.shortcutName === 'redo') {
        this.appStorage.redo();
      }
    }
  }

  private triggerUIAction($event: AudioViewerShortcutEvent) {
    if (
      $event.value === undefined ||
      !(
        // cursor move by keyboard events are note saved because this would be too much
        contains($event.value, 'cursor') ||
        contains($event.value, 'segment_enter') ||
        contains($event.value, 'playonhover')
      )
    ) {
      $event.value = `${$event.type}:${$event.value}`;

      let selection:
        | {
            start: number;
            length: number;
          }
        | undefined = {
        start: -1,
        length: -1,
      };

      if (hasProperty($event, 'selection') && $event.selection !== undefined) {
        selection.start = $event.selection.start.samples;
        selection.length = $event.selection.duration.samples;
      } else {
        selection = undefined;
      }

      const textSelection = this.editor?.textSelection;
      let playPosition = this.audioManager.playPosition;
      if (!this.audioChunkLines.isPlaying) {
        if ($event.type === 'boundary') {
          playPosition = this.viewer.av.MouseClickPos!;
        }
      }

      this.uiService.addElementFromEvent(
        'shortcut',
        $event,
        $event.timestamp,
        playPosition,
        textSelection,
        selection,
        undefined,
        'multi-lines-viewer',
      );
    } else if (
      $event.value !== undefined &&
      contains($event.value, 'playonhover')
    ) {
      this.appStorage.playOnHover = !this.appStorage.playOnHover;
    }
  }

  afterSpeedChange(event: { new_value: number; timestamp: number }) {
    this.appStorage.audioSpeed = event.new_value;

    if (this.appStorage.logging) {
      const textSelection = this.editor?.textSelection;
      this.uiService.addElementFromEvent(
        'slider',
        event,
        event.timestamp,
        this.audioManager.playPosition,
        textSelection,
        undefined,
        undefined,
        'audio_speed',
      );
    }
  }

  afterVolumeChange(event: { new_value: number; timestamp: number }) {
    this.appStorage.audioVolume = event.new_value;

    if (this.appStorage.logging) {
      const textSelection = this.editor?.textSelection;
      this.uiService.addElementFromEvent(
        'slider',
        event,
        event.timestamp,
        this.audioManager.playPosition,
        textSelection,
        undefined,
        undefined,
        'audio_volume',
      );
    }
  }

  onButtonClick(event: { type: string; timestamp: number }) {
    this.selectedIndex = -1;
    if (this.appStorage.logging) {
      const textSelection = this.editor?.textSelection;

      const audioSelection = {
        start: this.viewer.av.drawnSelection!.start.samples,
        length: this.viewer.av.drawnSelection!.duration.samples,
      };

      this.uiService.addElementFromEvent(
        'mouseclick',
        { value: 'click:' + event.type },
        event.timestamp,
        this.audioManager.playPosition,
        textSelection,
        audioSelection,
        undefined,
        'audio_buttons',
      );
    }
  }

  public openSegment(segnumber: number) {
    this.onSegmentEntered({ index: segnumber });
  }

  public update() {
    this.audioChunkLines.startpos = this.audioChunkLines.time.start.clone();
  }

  onScrollbarMouse(event: any) {
    if (event.state === 'mousemove') {
      this.magnifierHidden = true;
    }
  }

  onScrolling(event: any) {
    if (event.state === 'scrolling') {
      this.magnifierHidden = true;
    }
  }

  afterFirstInitialization() {
    this.cd.detectChanges();
  }

  openAuthWindow = () => {
    const url = document.location.href
      .replace('transcr/', '')
      .replace('transcr', '');
    const left = (window.innerHeight - 200) / 2;
    // tslint:disable-next-line:max-line-length
    const tempWindow = window.open(
      url + 'auth',
      '_blank',
      'toolbar=false,scrollbars=yes,resizable=true,top=100,left=' +
        left +
        ',width=760,height=550',
    );

    if (tempWindow !== undefined) {
      this.authWindow = tempWindow as any;
    }
  };

  public enableAllShortcuts() {
    this.shortcutsEnabled = true;
    this.viewer.enableShortcuts();
    if (this.window?.componentInstance?.magnifier !== undefined) {
      this.window.componentInstance.magnifier.enableShortcuts();
    }
  }

  public disableAllShortcuts() {
    this.shortcutsEnabled = false;
    this.viewer.disableShortcuts();
    if (this.window?.componentInstance?.magnifier !== undefined) {
      this.window.componentInstance.magnifier.disableShortcuts();
    }
  }

  @HostListener('window:resize')
  onResize() {
    // this.viewer.height = this.linesViewHeight;
  }

  onEntriesChange(annotation: TrattAnnotation<TrattAnnotationSegment>) {
    // this.annotationStoreService.saveSegments();
    this.annotationStoreService.overwriteTranscript(annotation);
  }

  mergeOffer: MergeOffer | null = null;
  private mergeViewer?: AudioViewerComponent;
  private mergeDownAt?: { clientX: number; clientY: number };

  onViewerMergeDown(event: MouseEvent) {
    this.mergeDownAt = event;
  }

  /** After a drag in a viewer: offer to merge when it covers 2+ units. */
  onViewerMouseUp(event: MouseEvent, viewer: AudioViewerComponent) {
    // only a drag marks units; a plain click must not re-offer an old selection
    if (!isDrag(this.mergeDownAt, event)) {
      return;
    }
    this.mergeViewer = viewer;
    setTimeout(() => {
      const level = this.annotationStoreService.currentLevel;
      this.mergeOffer =
        (this.annotationStoreService.canMergeCurrentLevel() &&
          level &&
          mergeOfferFor(
            event,
            level.items.map((i) => (i as { time: SampleUnit }).time.samples),
            viewer.av.drawnSelection,
          )) ||
        null;
      this.cd.markForCheck();
    });
  }

  confirmMerge() {
    const offer = this.mergeOffer;
    this.mergeOffer = null;
    if (offer) {
      this.annotationStoreService.mergeCurrentLevelItems(offer.from, offer.to);
      const sel = this.mergeViewer?.av.drawnSelection;
      if (sel) {
        sel.start = this.audioManager.createSampleUnit(0);
        sel.end = sel.start.clone();
      }
    }
    this.cd.markForCheck();
  }

  dismissMerge() {
    this.mergeOffer = null;
    this.cd.markForCheck();
  }

  onCurrentLevelChange($event: CurrentLevelChangeEvent) {
    if ($event.type === 'change') {
      this.annotationStoreService.changeCurrentLevelItems(
        $event.items.map((a) => a.instance!),
      );
    }

    if ($event.type === 'remove') {
      this.annotationStoreService.removeCurrentLevelItems(
        $event.items,
        $event.removeOptions?.silenceCode,
        $event.removeOptions?.mergeTranscripts,
      );
    }

    if ($event.type === 'add') {
      this.annotationStoreService.addCurrentLevelItems(
        $event.items.map((a) => a.instance!),
      );
    }
  }

  /**
   * Escape must leave through the window's own close(), which hands the
   * keyboard back and stops its audio; a plain dismissal does neither.
   */
  private onWindowDismiss = () => {
    this.window?.componentInstance.save();
    this.window?.componentInstance.close();
    return false;
  };

  private onModalAction = (event: any) => {
    if (event.type === 'open' && event.name === 'OverviewModalComponent') {
      this.window?.close();
    }
  };
}
