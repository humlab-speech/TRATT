import { NgStyle } from '@angular/common';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  OnChanges,
  OnDestroy,
  OnInit,
  Output,
  Renderer2,
  SimpleChanges,
  ViewChild,
} from '@angular/core';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { TrattAnnotationSegment } from '@tratt/annotation';
import { TrattGuidelines } from '@tratt/assets';
import { SampleUnit } from '@tratt/media';
import { observeTheme } from '@tratt/ngx-components';
import { TimespanPipe } from '@tratt/ngx-utilities';
import {
  escapeHtml,
  escapeRegex,
  insertString,
  isNumber,
  unEscapeHtml,
} from '@tratt/utilities';
import {
  AudioChunk,
  AudioManager,
  BrowserInfo,
  findElements,
  getAttr,
  setStyle,
  Shortcut,
  ShortcutGroup,
  ShortcutManager,
} from '@tratt/web-media';
import { HotkeysEvent } from 'hotkeys-js';
import {
  IControlType,
  IFileBrowser,
  IJodit,
  IToolbarButton,
  IViewBased,
} from 'jodit/types/types';
import { JoditConfig, NgxJoditComponent } from 'ngx-jodit';
import { timer } from 'rxjs';
import { ShortcutService } from '../../shared/service/shortcut.service';
import { AnnotationStoreService } from '../../store/login-mode/annotation/annotation.store.service';
import { DefaultComponent } from '../default.component';
import { TranscrEditorConfig } from './config';
import {
  applyJoditTheme,
  currentJoditTheme,
  ThemableJodit,
} from './jodit-theme';
import { ValidationPopoverComponent } from './validation-popover/validation-popover.component';

type TranscrEditorMarker = TrattGuidelines['markers'][number];

/** A toolbar item that is a `span` to Jodit and a button to everyone else. */
function makeKeyboardButton(element: HTMLElement, label: string) {
  element.setAttribute('role', 'button');
  // Keep what is printed on the button in its name (WCAG 2.5.3).
  const printed = element.textContent?.replace(/\s+/g, ' ').trim();
  element.setAttribute('aria-label', printed || label);
  element.tabIndex = 0;
  element.addEventListener('keydown', (event: KeyboardEvent) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      event.stopPropagation();
      element.click();
    }
  });
}

@Component({
  selector: 'tratt-transcr-editor',
  templateUrl: './transcr-editor.component.html',
  styleUrls: ['./transcr-editor.component.scss'],
  providers: [],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ValidationPopoverComponent,
    NgStyle,
    NgxJoditComponent,
    TranslocoPipe,
  ],
})
export class TranscrEditorComponent
  extends DefaultComponent
  implements OnChanges, AfterViewInit, OnInit, OnDestroy
{
  private static nextId = 0;
  readonly exitHintId = `editor-exit-hint-${TranscrEditorComponent.nextId++}`;

  @Output() loaded: EventEmitter<boolean> = new EventEmitter<boolean>();
  @Output() onkeyup: EventEmitter<KeyboardEvent> =
    new EventEmitter<KeyboardEvent>();
  @Output() markerInsert: EventEmitter<string> = new EventEmitter<string>();
  @Output() markerClick: EventEmitter<string> = new EventEmitter<string>();
  @Output() typing = new EventEmitter<string>();
  @Output() boundaryclicked: EventEmitter<SampleUnit> =
    new EventEmitter<SampleUnit>();
  @Output() boundaryinserted: EventEmitter<number> = new EventEmitter<number>();
  @Output() selectionchanged: EventEmitter<
    | {
        start?: number;
        end?: number;
      }
    | undefined
  > = new EventEmitter<
    | {
        start?: number;
        end?: number;
      }
    | undefined
  >();

  @Input() visible = true;
  @Input() markers?: TranscrEditorMarker[] = [];
  @Input() easymode?: undefined | null | boolean = true;
  @Input() height = 0;
  @Input() playposition?: SampleUnit;
  @Input() audiochunk?: AudioChunk;
  @Input() validationEnabled = false;
  @Output() enterKeyPressed = new EventEmitter<void>();
  @Output() shiftEnterKeyPressed = new EventEmitter<void>();
  @Output() escapeKeyPressed = new EventEmitter<void>();
  @Input() externalShortcutManager?: ShortcutManager;
  // tslint:disable-next-line:no-output-on-prefix
  @Output() redoUndo = new EventEmitter<'undo' | 'redo'>();

  @Input()
  font?: string | null;

  @Output()
  fontChange = new EventEmitter<string>();

  @ViewChild('validationPopover', { static: true })
  validationPopover!: ValidationPopoverComponent;
  @ViewChild('transcrEditor', { static: true }) transcrEditor?: ElementRef;
  @ViewChild('jodit', { static: false }) joditComponent?: NgxJoditComponent;
  public focused = false;

  public joditOptions: JoditConfig = {};
  private guidelines?: TrattGuidelines;

  private joditDefaultOptions: JoditConfig = {
    statusbar: false,
  };
  private stopThemeObserver?: () => void;

  size = {
    height: 100,
    width: 100,
  };
  public popovers: {
    segmentBoundary?: HTMLElement;
    validationError?: HTMLElement;
  } = {
    segmentBoundary: undefined,
    validationError: undefined,
  };
  public popoversNew = {
    validation: {
      location: {
        x: 0,
        y: 0,
      },
      visible: false,
      currentGuideline: {
        description: '',
        title: '',
      },
    },
  };
  @Output() highlightingEnabledChange = new EventEmitter();
  @Input() segments?: TrattAnnotationSegment[] = undefined;
  @Input() public transcript = '';
  private internalTyping: EventEmitter<string> = new EventEmitter<string>();
  private _lastAudioChunkID = -1;
  private _settings: TranscrEditorConfig;
  private lastkeypress = 0;
  private lastCursorPosition?: {
    collapsed: boolean;
    startId: string;
    endId?: string;
    startMarker: string;
    endMarker?: string;
  };
  private highlightingRunning = false;
  private lockHighlighting = false;
  private lastHighlightedSegment = -1;

  private isValidating = false;
  private validationFinish = new EventEmitter();

  private shortcuts: ShortcutGroup = {
    name: 'texteditor',
    enabled: true,
    items: [],
  };

  public htmlValue = '';
  private initialized = false;
  /** True once setTranscript() has written content into the Jodit DOM via rawToHTML. */
  private _transcriptLoaded = false;

  constructor(
    private cd: ChangeDetectorRef,
    private shortcutService: ShortcutService,
    private langService: TranslocoService,
    private annotationStoreService: AnnotationStoreService,
    private renderer: Renderer2,
  ) {
    super();
    this._settings = new TranscrEditorConfig();
  }

  private _highlightingEnabled = true;

  get highlightingEnabled() {
    return this._highlightingEnabled;
  }

  @Input()
  set highlightingEnabled(value: boolean) {
    this._highlightingEnabled = value !== undefined ? value : true;
    this.highlightingEnabledChange.emit(value);
  }

  public get textSelection():
    | {
        start?: number;
        end?: number;
      }
    | undefined {
    if (!this.focused) {
      return undefined;
    }
    return this._textSelection;
  }

  get audioManager(): AudioManager {
    return this.audiochunk!.audioManager;
  }

  get settings(): TranscrEditorConfig {
    return this._settings;
  }

  @Input()
  set settings(value: TranscrEditorConfig) {
    this._settings = value;
  }

  get html(): string {
    if (
      this.joditComponent !== undefined &&
      this.joditComponent?.jodit?.value !== undefined
    ) {
      return this.joditComponent.jodit.value;
    }
    return '';
  }

  get workplace() {
    return this.joditComponent?.jodit?.currentPlace.workplace;
  }

  public get wysiwyg(): HTMLElement | null {
    return this.workplace?.querySelector('.jodit-wysiwyg') as HTMLElement;
  }

  get toolbar() {
    return this.joditComponent?.jodit?.toolbar.container;
  }

  private _isTyping = false;

  set isTyping(value: boolean) {
    this._isTyping = value;
  }

  private _textSelection: {
    start: number;
    end: number;
  } = {
    start: 0,
    end: 0,
  };

  private _rawText = '';

  get rawText(): string {
    return this._rawText;
  }

  /**
   * called when key pressed in editor
   */
  onKeyDown = ($event: KeyboardEvent) => {
    if ($event.key === 'Enter' || $event.keyCode === 13) {
      if ($event.shiftKey) {
        this.shiftEnterKeyPressed.emit();
      } else {
        this.enterKeyPressed.emit();
      }
      $event.preventDefault();
      $event.stopPropagation();
    } else if ($event.key === 'Escape' || $event.keyCode === 27) {
      this.escapeKeyPressed.emit();
      $event.preventDefault();
      $event.stopPropagation();
    }
  };

  /**
   * called after key up in editor
   */
  onKeyUp = ($event: KeyboardEvent) => {
    this.onkeyup.emit($event);
    this.triggerTyping();
  };

  /**
   * converts the editor's html text to raw text
   */
  getRawText = (replaceEmptySpaces = true) => {
    if (!this.wysiwyg) {
      return '';
    }
    let html = this.wysiwyg.innerHTML;

    html = html.replace(/<((p)|(\s?\/p))>/g, '');
    html = html.replace(/&nbsp;/g, ' ');

    // check for markers that are utf8 symbols
    if (this.markers) {
      for (const marker of this.markers) {
        if (
          marker.icon !== undefined &&
          marker.icon.indexOf('.png') < 0 &&
          marker.icon.indexOf('.jpg') < 0 &&
          marker.icon.indexOf('.gif') < 0 &&
          marker.icon !== '' &&
          marker.code !== '' &&
          marker.icon !== marker.code
        ) {
          // replace all utf8 symbols with the marker's code
          html = html.replace(new RegExp(marker.icon, 'g'), marker.code);
        }
      }
    }

    const dom: HTMLElement = document.createElement('p');
    dom.innerHTML = html;

    let charCounter = 0;

    const textSelection = {
      start: -1,
      end: -1,
    };

    const replaceFunc = (elem: ChildNode) => {
      const el = elem as HTMLElement;
      const tagName = el.tagName;
      const text = tagName ? el.outerHTML : el.nodeValue;
      if (
        getAttr(el, 'data-jodit-selection_marker') === undefined &&
        elem.childNodes.length > 0
      ) {
        elem.childNodes.forEach(replaceFunc);
      } else {
        let attr = getAttr(el, 'data-marker-code');
        if (getAttr(el, 'data-value') !== undefined) {
          const value = getAttr(el, 'data-value');
          attr += '=' + value;
        }
        if (attr && this.markers) {
          const markerCode = unEscapeHtml(attr);

          for (const marker of this.markers) {
            if (markerCode === marker.code) {
              const parent = elem.parentNode;
              parent!.replaceChild(document.createTextNode(markerCode), elem);
              charCounter += markerCode.length;
              break;
            }
          }
        } else if (elem.nodeType === 3) {
          // is textNode
          const text = elem.nodeValue;
          charCounter += text!.length;
          el.innerText = text!;
        } else if (tagName.toLowerCase() === 'img') {
          if (getAttr(el, 'data-samples') !== undefined) {
            const boundaryText = `{${getAttr(el, 'data-samples')}}`;
            const textnode = document.createTextNode(boundaryText);
            elem.parentNode!.insertBefore(textnode, elem);
            elem.remove();
            charCounter += boundaryText.length;
          }
        } else if (
          getAttr(el, 'class') === 'val-error' &&
          tagName.toLowerCase() !== 'textspan'
        ) {
          elem.remove();
        } else if (tagName.toLowerCase() === 'span') {
          if (getAttr(el, 'data-jodit-selection_marker') === 'start') {
            // save start selection
            textSelection.start = charCounter;
          } else if (getAttr(el, 'data-jodit-selection_marker') === 'end') {
            // save start selection
            textSelection.end = charCounter;
          } else if (getAttr(el, 'class') === 'highlighted') {
            elem.remove();
          } else {
            const elemText = el.innerText;
            const textnode = document.createTextNode(elemText);
            elem.parentNode!.insertBefore(textnode, elem);
            elem.remove();
            charCounter += elemText.length;
          }
        }
      }
    };

    if (textSelection.start === -1 || textSelection.end === -1) {
      textSelection.start = 0;
      textSelection.end = 0;
    }

    this._textSelection = textSelection;

    dom.childNodes.forEach(replaceFunc);

    let rawText = dom.innerText;

    if (replaceEmptySpaces) {
      rawText = rawText.replace(/[\s ]+/g, ' ');
    }

    return rawText.replace(/\uFEFF/gm, '');
  };
  /**
   * initializes the editor and the containing jodit editor
   */
  public initialize = () => {
    if (
      this.audiochunk !== undefined &&
      this.transcrEditor &&
      this.joditComponent
    ) {
      this.initializeShortcuts();
      this.shortcutService.unregisterShortcutGroup('texteditor');
      this.shortcutService.registerShortcutGroup(this.shortcuts);

      this.joditOptions = {
        ...this.joditDefaultOptions,
        theme: currentJoditTheme(),
        disablePlugins:
          'add-new-line,image-processor,image-properties,image,video,media,file,resize-cells,select-cells,' +
          'table-keyboard-navigation,table,preview,print,about,drag-and-drop,iframe,indent,inline-popup,' +
          'drag-and-drop-element,format-block,resizer,hr,hotkeys,fullsize,font,justify,limit,link,class-span,' +
          'bold,delelte,clean-html,wrap-text-nodes,copy-format,clipboard,paste,paste-storage,color,enter,' +
          'error-messages,mobile,ordered-list,placeholder,redo-undo,search,select,size,resize-handler' +
          'source,stat,sticky,symbols,xpath,debug,dtd',
        events: {
          blur: () => {
            this.focused = false;
          },
          mouseup: () => {
            this.selectionchanged.emit(this.textSelection);
          },
          afterInit: this.onAfterInit,
        },
        buttons: [],
        extraButtons: [],
      };
      this.initialized = false;
      this._transcriptLoaded = false;
      this.initToolbar();

      if (
        this.settings.specialMarkers.boundary &&
        this.joditOptions.extraButtons
      ) {
        this.joditOptions.extraButtons.push(this.createBoundaryButton());
        if (this._settings.highlightingEnabled) {
          this.joditOptions.extraButtons.push(this.createHighlightingButton());
        }
      }
      this.joditOptions.extraButtons!.push(this.createFontSelectionButton());

      this.cd.markForCheck();
      this.cd.detectChanges();

      const validationError = document.createElement('div');
      validationError.setAttribute('class', 'card error-card');
      validationError.innerHTML = `
      <div class="card-header" style="padding:5px 10px; font-weight: bold;background-color:var(--tratt-surface-subtle);">
      <span style="color:var(--tratt-danger-text);">( ! )</span> <span class="error-title"></span></div>
      <div class="card-body" style="padding:5px 10px;"></div>
      `;
      setStyle(validationError, {
        maxWidth: '500px',
        position: 'absolute',
        marginTop: '0px',
        zIndex: 200,
        display: 'none',
      });
      this.popovers.validationError = validationError;
      this.toolbar?.parentNode?.insertBefore(
        this.popovers.validationError!,
        this.toolbar,
      );

      this.size.height = this.transcrEditor.nativeElement.offsetHeight;
      this.size.width = this.transcrEditor.nativeElement.offsetWidth;

      if (this._settings.highlightingEnabled) {
        this.startRecurringHighlight();
      }

      if (this.font) {
        this.changeFont(this.font, false);
      }

      this.initialized = true;
    }
  };

  private changeFont = (fontName: string, trigger = false) => {
    if (
      this.joditComponent?.jodit &&
      fontName &&
      typeof fontName === 'string' &&
      fontName !== ''
    ) {
      const fontFamily = this.getFontFamily(fontName);
      const joditContainer = this.joditComponent.jodit
        .container as HTMLDivElement;
      const wysiwyg = joditContainer!.querySelector(
        '.jodit-wysiwyg',
      ) as HTMLElement;
      wysiwyg!.style!.fontFamily = fontFamily;

      if (trigger) {
        this.fontChange.emit(fontName);
      }
    }
  };

  private getFontFamily(fontName: string) {
    switch (fontName) {
      case 'Arial':
        return 'Arial, Helvetica, serif';
      case 'Helvetica':
        return 'Helvetica, Arial, serif';
      case 'Courier New':
        return "'Courier New', serif";
      case 'Times New Roman':
        return "'Times New Roman', serif";
      case 'Verdana':
        return 'Verdana, Geneva, sans-serif';
    }
    return 'Helvetica, Arial, serif';
  }

  /**
   * inserts a marker to the editors html
   */
  insertMarker = (markerCode: string, icon: string) => {
    const editor = this.joditComponent?.jodit;
    markerCode = escapeHtml(markerCode);

    if (icon === undefined || icon === '') {
      // text only
      editor!.selection.insertHTML(markerCode + ' ');
    } else {
      if (
        icon.indexOf('.png') > -1 ||
        icon.indexOf('.jpg') > -1 ||
        icon.indexOf('.gif') > -1
      ) {
        // it's an icon

        const element = document.createElement('img');
        element.setAttribute('src', icon);
        element.setAttribute('class', 'btn-icon-text');
        element.setAttribute('data-marker-code', markerCode);
        element.setAttribute('alt', markerCode);

        editor!.selection.insertNode(document.createTextNode(' '), true);
        editor!.selection.insertHTML(element.outerHTML, true);
        editor!.selection.insertNode(document.createTextNode(' '), true);
      } else {
        editor!.selection.insertHTML(icon, true);
      }
    }
    this.triggerTyping();
  };

  /**
   * set focus to the very last position of the editors text
   */
  public focus = (atEnd = true, later = false) => {
    return new Promise<void>((resolve, reject) => {
      const func = () => {
        try {
          if (!this.wysiwyg) {
            resolve();
            return;
          }

          if (this.joditComponent) {
            if (this.wysiwyg.innerHTML.indexOf('<p>') === 0) {
              this.placeAtEnd(this.wysiwyg.getElementsByTagName('p')[0]);
            } else {
              this.placeAtEnd(this.wysiwyg);
            }
          }
          resolve();
        } catch (exception) {
          // ignore errors
          reject(exception);
        }
      };

      if (later) {
        this.subscribe(timer(300), () => {
          func();
        });
      } else {
        func();
      }
    });
  };

  ngAfterViewInit() {
    this.settings.height = this.height;
    if (this.audiochunk !== undefined) {
      this._lastAudioChunkID = this.audiochunk.id;
    }
    this.initialize();

    this.subscriptionManager.removeByTag('typing_change');
    this.subscribe(
      this.internalTyping,
      async (status) => {
        if (status === 'stopped') {
          await this.validate();
          await this.initPopover();
        }

        this.typing.emit(status);
      },
      'typing_change',
    );
  }

  ngOnInit() {
    this.subscriptionManager.removeByTag('initialization');
    this.subscribe(this.annotationStoreService.guidelines$, {
      next: (guidelines) => {
        this.guidelines = guidelines?.selected?.json;
      },
    });
  }

  override ngOnDestroy() {
    this.stopThemeObserver?.();
    super.ngOnDestroy();
  }

  async ngOnChanges(obj: SimpleChanges) {
    let renew = false;
    if (
      Object.keys(obj).includes('markers') &&
      obj['markers'].currentValue !== obj['markers'].previousValue
    ) {
      if (obj['markers'].currentValue === undefined) {
        this.markers = [];
      }
      renew = true;
    }
    if (
      !(obj['easymode'] === undefined) &&
      obj['easymode'].previousValue !== obj['easymode'].currentValue &&
      !obj['easymode'].firstChange
    ) {
      renew = true;
    }
    if (
      obj['audiochunk'] !== undefined &&
      obj['audiochunk'].currentValue !== undefined &&
      !obj['audiochunk'].firstChange
    ) {
      renew = true;
    }

    if (
      obj['transcript'] !== undefined &&
      obj['transcript'].currentValue !== undefined &&
      !obj['transcript'].firstChange
    ) {
      //await this.setTranscript(obj['transcript'].currentValue);
    }

    if (
      obj['segments'] !== undefined &&
      obj['segments'].currentValue !== undefined &&
      !obj['segments'].firstChange
    ) {
      this.setSegments(
        obj['segments'].currentValue as TrattAnnotationSegment[],
      );
    }

    if (renew) {
      this.initialize();
      this.initPopover();
    }
  }

  public update() {
    this.subscriptionManager.destroy();
    this.initialize();
    this.cd.markForCheck();
    this.cd.detectChanges();
  }

  /**
   * initializes the navbar bar of the editor
   */
  initToolbar() {
    this.joditOptions.extraButtons = [];
    if (this.markers) {
      for (let i = 0; i < this.markers.length; i++) {
        const marker = this.markers[i];
        this.joditOptions.extraButtons.push(this.createMarkerButton(marker));
      }
    }
  }

  /**
   * creates a button for the toolbar
   */
  createButton(
    name: string,
    tooltip: string,
    getContent: () => string | HTMLElement,
    events?: {
      onClick?: (event: MouseEvent, button: HTMLElement) => void;
      /** Accessible name; the content alone is icon-only on narrow screens. */
      label?: string;
    },
    hotkeys?: string,
  ): IControlType<IJodit | IViewBased | IFileBrowser, IToolbarButton> {
    return {
      name,
      data: {
        active: false,
      },
      getContent: (
        _editor: IJodit | IViewBased | IFileBrowser,
        b: IToolbarButton,
      ) => {
        // Jodit's UIButton aliases `button` to `container` at runtime
        // (see node_modules/jodit/esm/core/ui/button/button/button.js),
        // but only `container` is part of the public IUIElement type.
        const parent: HTMLElement = b.container;
        const btn = parent.querySelector('.tratt-marker-btn');
        if (!btn) {
          const content = getContent();

          const button = document.createElement('span');

          if (tooltip) {
            button.setAttribute('title', tooltip);
          }

          button.setAttribute(
            'class',
            'me-2 align-items-center px-1 h-100 tratt-marker-btn btn-description',
          );
          if (typeof content === 'string') {
            // Reuse the already-computed `content` instead of invoking
            // getContent() a second time (the previous re-invocation could
            // return a value inconsistent with what was already narrowed
            // to a string above).
            button.innerHTML = content;
            if (events?.onClick) {
              button.addEventListener('click', (event: MouseEvent) => {
                events!.onClick!(event, button);
              });
              makeKeyboardButton(button, events.label ?? tooltip);
            }
          } else {
            button.appendChild(content);
          }

          button.setAttribute('tratt-initialized', 'true');
          return button;
        } else {
          // `btn` was created by this same function as a `<span>`
          // (document.createElement('span')), so it is genuinely an
          // HTMLElement at runtime; querySelector only widens the static
          // type to Element.
          return btn as HTMLElement;
        }
      },
      tooltip,
      hotkeys,
    };
  }

  /**
   * creates a marker button for the toolbar
   */
  createMarkerButton(
    marker: TranscrEditorMarker,
  ): IControlType<IJodit | IViewBased | IFileBrowser, IToolbarButton> {
    return this.createButton(
      marker.name,
      marker.description,
      () => {
        let content = '';
        const platform = BrowserInfo.platform;
        if (
          marker.icon === undefined ||
          marker.icon === '' ||
          (marker.icon.indexOf('.png') < 0 && marker.icon.indexOf('.jpg') < 0)
        ) {
          // text only or utf8 symbol
          content =
            marker.icon !== undefined &&
            (marker.icon.indexOf('.png') < 0 || marker.icon.indexOf('.jpg') < 0)
              ? marker.icon
              : '';

          if (!this.easymode) {
            content =
              `${marker.button_text}<span class="btn-shortcut d-none d-lg-inline"> ` +
              `[${marker.shortcut[platform]}]</span>`;
          } else {
            content += ' ' + marker.button_text;
          }
        } else {
          if (!this.easymode) {
            content =
              `<img src="${marker.icon}" class="btn-icon me-1" alt="${marker.button_text}"/>` +
              `<span class="btn-description d-none d-lg-inline"> ${marker.button_text}` +
              `</span><span class="btn-shortcut d-none d-lg-inline"> [${marker.shortcut[platform]}]</span>`;
          } else {
            content = `<img src="${marker.icon}" class="btn-icon" alt="${marker.button_text}"/>`;
          }
        }
        return content;
      },
      {
        label: marker.button_text,
        onClick: () => {
          // invoke insertText method with 'hello' on editor module.
          this.insertMarker(marker.code, marker.icon!);
          this.markerClick.emit(marker.name);
        },
      },
    );
  }

  async initPopover() {
    if (!this.wysiwyg) {
      return;
    }

    if (this.popovers.validationError && this.popovers.segmentBoundary) {
      this.popovers.validationError.style.display = 'none';
      this.popovers.segmentBoundary.style.display = 'none';
    }

    const dataSampleDivs = findElements(
      this.wysiwyg,
      '.btn-icon-text[data-samples]',
    );
    for (const dataSampleDiv of dataSampleDivs) {
      dataSampleDiv.removeEventListener('click', this.onDataSampleClick);
      dataSampleDiv.removeEventListener(
        'mouseover',
        this.onSegmentBoundaryMouseOver,
      );
      dataSampleDiv.removeEventListener(
        'mouseleave',
        this.onSegmentBoundaryMouseLeave,
      );
    }

    // set popover for errors
    const valErrorDivs = findElements(this.wysiwyg, '.val-error');
    for (const valErrorDiv of valErrorDivs) {
      valErrorDiv.removeEventListener(
        'mouseenter',
        this.onValidationErrorMouseOver,
      );
      valErrorDiv.removeEventListener(
        'mouseleave',
        this.onSegmentBoundaryMouseLeave,
      );
    }

    const valErrorChildren = findElements(this.wysiwyg, '.val-error *');
    for (const valErrorChild of valErrorChildren) {
      valErrorChild.removeEventListener(
        'mouseenter',
        this.onValidationErrorMouseOver,
      );
      valErrorChild.removeEventListener(
        'mouseleave',
        this.onValidationErrorMouseLeave,
      );
    }

    await this.waitForValidationFinished();

    const dataSamples = findElements(
      this.wysiwyg,
      '.btn-icon-text[data-samples]',
    );
    for (const dataSample of dataSamples) {
      dataSample.addEventListener('click', this.onDataSampleClick);
      dataSample.addEventListener('mouseover', this.onSegmentBoundaryMouseOver);
      dataSample.addEventListener(
        'mouseleave',
        this.onSegmentBoundaryMouseLeave,
      );
    }

    const valErrors = findElements(this.wysiwyg, '.val-error');
    for (const valError of valErrors) {
      valError.addEventListener('mouseenter', this.onValidationErrorMouseOver);
      valError.addEventListener('mouseleave', this.onValidationErrorMouseLeave);
    }

    const valErrorsChildren = findElements(this.wysiwyg, '.val-error *');
    for (const valErrorsChild of valErrorsChildren) {
      valErrorsChild.addEventListener(
        'mouseenter',
        this.onValidationErrorMouseOver,
      );
      valErrorsChild.addEventListener(
        'mouseleave',
        this.onValidationErrorMouseLeave,
      );
    }
  }

  createHighlightingButton(): IControlType<
    IJodit | IViewBased | IFileBrowser,
    IToolbarButton
  > {
    const getContent = () => {
      let content = '';

      content = this.highlightingEnabled
        ? `<img src="assets/img/components/transcr-editor/highlightingEnabled.jpg"
         class="btn-icon highlight-button me-1" style="height:15px;" alt=""/>`
        : `<img src="assets/img/components/transcr-editor/highlightingDisbled.jpg"
         class="btn-icon highlight-button me-1" style="height:15px;" alt=""/>`;
      return content;
    };
    const label = this.langService.translate('a11y.highlighting');
    return this.createButton('highlight', label, getContent, {
      label,
      onClick: (_event, button) => {
        if (!this.wysiwyg || !this.toolbar) {
          return;
        }
        if (this._highlightingEnabled) {
          this.highlightingEnabled = false;
          this.stopRecurringHighlight();
        } else {
          this.highlightingEnabled = true;
          this.startRecurringHighlight();
        }

        button.innerHTML = getContent();
        button.setAttribute('aria-pressed', String(this._highlightingEnabled));
      },
    });
  }

  createFontSelectionButton(): IControlType<
    IJodit | IViewBased | IFileBrowser,
    IToolbarButton
  > {
    const getContent = () => {
      const currentFont = this.font
        ? this.font
        : BrowserInfo.platform === 'mac'
          ? 'Helvetica'
          : 'Arial';

      const createOption = (fontName: string) => {
        const option = document.createElement('option');
        option.setAttribute('value', fontName);
        option.style.fontSize = '0.85rem';
        option.innerText = fontName;
        if (fontName === currentFont) {
          option.setAttribute('selected', 'selected');
        }
        return option;
      };

      const selection: HTMLSelectElement = document.createElement('select');
      selection.value = currentFont;
      selection.appendChild(createOption('Helvetica'));
      selection.appendChild(createOption('Arial'));
      selection.appendChild(createOption('Courier New'));
      selection.appendChild(createOption('Times New Roman'));
      selection.appendChild(createOption('Verdana'));
      selection.style.fontSize = '0.85rem';
      selection.setAttribute(
        'aria-label',
        this.langService.translate('a11y.font'),
      );

      selection.addEventListener('change', (event) => {
        this.changeFont((event.target as HTMLSelectElement).value, true);
      });
      return selection;
    };

    return this.createButton(
      'font',
      this.langService.translate('a11y.font'),
      getContent,
    );
  }

  insertBoundary(imgURL: string) {
    const element = document.createElement('img');
    element.setAttribute('src', imgURL);
    element.setAttribute('class', 'btn-icon-text boundary');
    element.setAttribute(
      'data-samples',
      this.audiochunk!.absolutePlayposition.samples.toString(),
    );
    element.setAttribute(
      'alt',
      '[|' + this.audiochunk!.absolutePlayposition.samples.toString() + '|]',
    );

    // timeout needed to fix summernote
    this.subscribe(timer(100), () => {
      this.joditComponent?.jodit?.selection.insertHTML(element.outerHTML);

      this.subscribe(timer(200), () => {
        // set popover
        element.addEventListener('click', this.onDataSampleClick);
        element.addEventListener('mouseover', this.onSegmentBoundaryOver);
        element.addEventListener(
          'mouseleave',
          this.onSegmentBoundaryMouseLeave,
        );
      });
    });
  }

  saveSelection() {
    const cursorPositions = this.joditComponent?.jodit?.selection.save(true);
    if (cursorPositions && cursorPositions.length > 0) {
      this.lastCursorPosition = cursorPositions[0];
    }
  }

  restoreSelection() {
    this.joditComponent?.jodit?.selection.restore();
  }

  /**
   * updates the raw text of the editor
   */
  updateTextField() {
    this._rawText = this.tidyUpRaw(this.getRawText());
  }

  public getSegmentByCaretPos(caretpos: number): number {
    let rawtext = this.getRawText();

    const regex2 = /{([0-9]+)}/g;

    if (this.markers) {
      for (const marker of this.markers) {
        const replaceFunc = (x: string, g1: string, g2: string, g3: string) => {
          const s1 = g1 ? g1 : '';
          const s3 = g3 ? g3 : '';
          return s1 + 'X' + s3;
        };

        const regex = new RegExp(
          '(\\s)*(' + escapeRegex(marker.code) + ')(\\s)*',
          'g',
        );

        rawtext = rawtext.replace(regex, replaceFunc);
      }
    }

    const segTexts = rawtext.split(regex2).filter((a) => !isNumber(a));

    let start = 0;

    if (segTexts.length > 1) {
      if (caretpos === 0) {
        return 0;
      } else if (caretpos >= rawtext.replace(/\s?{([0-9]+)}\s?/g, ' ').length) {
        return segTexts.length - 1;
      }

      for (let i = 0; i < segTexts.length; i++) {
        const text = segTexts[i];
        if (start >= caretpos) {
          return Math.max(0, i - 1);
        }
        start += text.length - 1;
      }

      if (start >= caretpos) {
        return segTexts.length - 1;
      }
    }

    return -1;
  }

  public async validate() {
    if (!this.wysiwyg) {
      return;
    }
    if (this.validationEnabled) {
      if (!this.isValidating) {
        this.isValidating = true;
        this.lockHighlighting = true;
        this.saveSelection();
        this._rawText = this.getRawText(false);

        const focusAtEnd = this.lastCursorPosition === undefined;
        if (this._rawText !== '') {
          let code = this._rawText;
          // insert selection placeholders
          if (!focusAtEnd) {
            const startMarker = '✉✉✉sel-start/📩📩📩';
            const endMarker = '✉✉✉sel-end/📩📩📩';
            code =
              this.lastCursorPosition!.endMarker !== undefined &&
              this._textSelection.end >= this._textSelection.start
                ? insertString(
                    this._rawText,
                    this._textSelection.end,
                    endMarker,
                  )
                : this._rawText;
            code = insertString(code, this._textSelection.start, startMarker);
            code = this.tidyUpRaw(code);
          }

          const validation = this.annotationStoreService.validate(code);
          code = this.annotationStoreService.underlineTextRed(code, validation);
          code = await this.annotationStoreService.rawToHTML(code);

          if (!focusAtEnd) {
            code = code.replace(
              /([\s ]+)(<sel-start \/?><sel-end \/?><\/p>)?$/g,
              '&nbsp;$2',
            );
            code = code.replace(
              /<sel-start ?\/?>/g,
              this.lastCursorPosition!.startMarker,
            );
            code = code.replace(
              /<sel-end ?\/?>/g,
              this.lastCursorPosition!.endMarker
                ? this.lastCursorPosition!.endMarker
                : '',
            );
          }

          this._rawText = this.tidyUpRaw(this._rawText);

          if (this.wysiwyg) {
            this.wysiwyg.innerHTML = code;
            if (focusAtEnd) {
              this.placeAtEnd(this.wysiwyg.firstChild as HTMLElement);
            } else {
              this.restoreSelection();
            }
          }

          this.lastHighlightedSegment--;
        }
        this.lockHighlighting = false;
        this.isValidating = false;
        this.validationFinish.emit();
      }
    } else {
      this._rawText = this.getRawText(false);
      this._rawText = this.tidyUpRaw(this._rawText);
    }
  }

  public updateRawText() {
    if (!this._transcriptLoaded) {
      // Jodit DOM doesn't have content yet (rawToHTML still pending or timer not elapsed).
      // User cannot have edited anything. Use _rawText (set by setTranscript) or fall back
      // to the transcript @Input to prevent overwriting the segment with empty string.
      if (this._rawText === '') {
        this._rawText = this.tidyUpRaw(this.transcript ?? '');
      }
      return;
    }
    this._rawText = this.tidyUpRaw(this.getRawText());
  }

  public changeValidationPopoverLocation(x: number, y: number) {
    this.popoversNew.validation.location.x = x;
    this.popoversNew.validation.location.y = y;
  }

  @HostListener('window:resize')
  onResize() {
    if (this.transcrEditor) {
      this.size.height = this.transcrEditor.nativeElement.offsetHeight;
      this.size.width = this.transcrEditor.nativeElement.offsetWidth;
    }
  }

  public startRecurringHighlight() {
    this.subscriptionManager.removeByTag('highlight');
    this.lockHighlighting = false;

    if (this._highlightingEnabled && this._settings.highlightingEnabled) {
      this.highlightingRunning = true;

      const highlight = () => {
        if (this.highlightingRunning) {
          if (!this.lockHighlighting) {
            this.highlightCurrentSegment(this.audiochunk!.absolutePlayposition);
          }
          this.subscribe(
            timer(100),
            () => {
              highlight();
            },
            'highlight',
          );
        } else {
          this.removeHighlight();
        }
      };
      highlight();
    }
  }

  public stopRecurringHighlight() {
    this.highlightingRunning = false;
    this.lastHighlightedSegment = -1;
  }

  public highlightCurrentSegment(playPosition: SampleUnit) {
    if (!this.annotationStoreService.currentLevel || !this.wysiwyg) {
      return;
    }
    if (playPosition.samples === 0) {
      playPosition = this.audioManager.createSampleUnit(1);
    }

    const segIndexPlayposition =
      this.annotationStoreService.transcript?.getCurrentSegmentIndexBySamplePosition(
        playPosition,
      ) ?? -1;

    if (
      segIndexPlayposition > -1 &&
      segIndexPlayposition !== this.lastHighlightedSegment
    ) {
      this.saveSelection();
      const currentlyPlayedSegment = this.annotationStoreService.currentLevel
        .items[segIndexPlayposition]! as TrattAnnotationSegment;

      this.removeHighlight();

      const dom = this.wysiwyg.querySelector('p')!;

      if (!dom) {
        return;
      }

      let currentSegIndex = 0;
      let puffer = document.createElement('span');
      puffer.setAttribute('class', 'highlighted');

      const parentElement: HTMLElement = dom;
      let pointer: ChildNode | null | undefined = dom.childNodes?.item(0);

      while (pointer) {
        const tagName = pointer.nodeName;

        const addElemToPuffer = () => {
          if (currentSegIndex === segIndexPlayposition && pointer) {
            const nextPointer = pointer?.nextSibling;
            pointer.remove();
            puffer.appendChild(pointer.cloneNode(true));
            pointer = nextPointer;
          } else {
            pointer = pointer?.nextSibling;
          }
        };

        if (
          pointer.nodeType === 3 ||
          (tagName && !['img', 'p', 'div'].includes(tagName.toLowerCase()))
        ) {
          // other content
          addElemToPuffer();
        } else if (tagName) {
          if (tagName.toLowerCase() === 'img') {
            const dataSamples = getAttr(pointer as HTMLElement, 'data-samples');
            if (dataSamples !== undefined) {
              const segSamples = Number(dataSamples);
              const foundSegment = currentlyPlayedSegment.time.samples;
              if (segSamples === foundSegment) {
                if (puffer.childNodes.length > 0) {
                  pointer.parentNode!.insertBefore(puffer, pointer);
                }
                this.lastHighlightedSegment = currentSegIndex;
                puffer = document.createElement('span');
                puffer.setAttribute('class', 'highlighted');

                pointer = pointer.nextSibling;
                currentSegIndex++;
              } else {
                puffer = document.createElement('span');
                puffer.setAttribute('class', 'highlighted');
                currentSegIndex++;
                pointer = pointer.nextSibling;
              }
            } else {
              // skip pointer
              pointer = pointer.nextSibling;
            }
          } else {
            // skip pointer
            pointer = pointer.nextSibling;
          }
        } else {
          // skip pointer
          pointer = pointer.nextSibling;
        }
        //end of scan
      }

      if (puffer.childNodes.length > 0) {
        // puffer not added, last segment
        parentElement.appendChild(puffer);
        this.lastHighlightedSegment = currentSegIndex;
      }
      this.restoreSelection();
      this.initPopover();
    }
  }

  public waitForValidationFinished(): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      if (this.validationEnabled) {
        if (this.isValidating) {
          this.subscribe(this.validationFinish, () => {
            resolve();
          });
        } else {
          resolve();
        }
      } else {
        resolve();
      }
    });
  }

  private isMarker(shortcut: string) {
    if (this.markers !== undefined) {
      const platform = BrowserInfo.platform;
      return (
        this.markers.findIndex((a) => a.shortcut[platform] === shortcut) > -1 ||
        (shortcut === 'ALT + S' && this.settings.specialMarkers.boundary)
      );
    }

    return false;
  }

  private createBoundaryButton(): IControlType<
    IJodit | IViewBased | IFileBrowser,
    IToolbarButton
  > {
    const boundaryDescr = this.langService.translate(
      'special_markers.boundary.description',
      { type: '' },
    );

    return this.createButton(
      'boundary',
      boundaryDescr,
      () => {
        let content = '';
        // create boudary button
        const boundaryLabel = this.langService.translate(
          'special_markers.boundary.insert',
          { type: '' },
        );
        if (!this.easymode) {
          content =
            `<img src="assets/img/components/transcr-editor/boundary.png" class="btn-icon me-1" alt=""/> ` +
            `<span class="btn-description d-none d-md-inline">${boundaryLabel}</span>` +
            `<span class="btn-shortcut d-none d-lg-inline"> ` +
            `[ALT + S]</span>`;
        } else {
          content = `<img src="assets/img/components/transcr-editor/boundary.png" class="btn-icon" alt=""/>`;
        }
        return content;
      },
      {
        label: this.langService.translate('special_markers.boundary.insert', {
          type: '',
        }),
        onClick: () => {
          this.markerClick.emit('boundary');
          this.insertBoundary(
            'assets/img/components/transcr-editor/boundary.png',
          );
          this.subscribe(timer(100), {
            next: () => {
              this.validate();
              this.initPopover();
            },
          });
        },
      },
    );
  }

  /** True once the Jodit DOM holds the text last handed to the editor. */
  get transcriptLoaded(): boolean {
    return this._transcriptLoaded;
  }

  /**
   * Replaces the editor's text without recreating Jodit. For hosts that
   * switch units while keeping the same audiochunk, where `onAfterInit`
   * (the only other loader) never runs again.
   */
  public loadTranscript(rawText: string): Promise<void> {
    this._transcriptLoaded = false;
    return this.setTranscript(rawText);
  }

  private async setTranscript(rawText: string) {
    if (this.joditComponent?.jodit) {
      this._rawText = this.tidyUpRaw(rawText);
      const jodit = this.joditComponent.jodit;

      // set cursor at the end after focus

      const html = await this.annotationStoreService.rawToHTML(rawText);
      if (this.joditComponent?.jodit !== jodit) {
        // recreated while converting: the new instance loads its own text
        return;
      }
      jodit.value = html;
      this._transcriptLoaded = true;
      this.subscribe(
        timer(500),
        {
          next: async () => {
            await this.validate();
            await this.initPopover();
          },
        },
        'initialization',
      );
    }
  }

  private setSegments(segments: TrattAnnotationSegment[]) {
    let result = '';

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      result += seg!.getFirstLabelWithoutName('Speaker')?.value;

      if (i < segments.length - 1) {
        result += `{${segments[i]!.time.samples}}`;
      }
    }

    this.setTranscript(result);
  }

  /** Disarms the typing debounce; the host has already committed the text. */
  public cancelTyping() {
    this._isTyping = false;
    this.lastkeypress = -1;
  }

  private triggerTyping() {
    // this.highlightingRunning = false;
    this.subscribe(timer(1000), () => {
      if (Date.now() - this.lastkeypress >= 900 && this.lastkeypress > -1) {
        if (this._isTyping) {
          if (this.audiochunk!.id === this._lastAudioChunkID) {
            this._isTyping = false;
            this.internalTyping.emit('stopped');

            this.lastkeypress = -1;
          } else {
            // ignore typing stop after audioChunk was changed
            this._lastAudioChunkID = this.audiochunk!.id;
          }
        }
      }
    });

    if (!this._isTyping) {
      this.internalTyping.emit('started');
    }
    this._isTyping = true;
    this.lastkeypress = Date.now();
  }

  /**
   * tidy up the raw text, remove white spaces etc.
   */
  private tidyUpRaw(raw: string): string {
    return this.guidelines ? tidyUpAnnotation(raw, this.guidelines) : raw;
  }

  private onSegmentBoundaryOver = (event: MouseEvent) => {
    const target = event.target as HTMLElement;
    if (getAttr(target, 'data-samples') !== undefined) {
      this.onSegmentBoundaryMouseOver(event);
    } else if (getAttr(target, 'data-errorcode') !== undefined) {
      this.onValidationErrorMouseOver(event);
    }
  };

  private onSegmentBoundaryMouseOver = (event: MouseEvent) => {
    if (!this.transcrEditor) {
      return;
    }
    const target = event.target as HTMLElement;
    const segPopover = this.transcrEditor.nativeElement.querySelector(
      '.seg-popover',
    ) as HTMLDivElement;

    if (segPopover && this.workplace && this.wysiwyg) {
      const segSamples = getAttr(target, 'data-samples');

      if (segSamples !== undefined && isNumber(segSamples)) {
        const samples = Number(segSamples);
        const time = new SampleUnit(samples, this.audioManager.sampleRate);
        this.renderer.setStyle(segPopover, 'z-index', 30);
        this.renderer.setStyle(segPopover, 'position', 'absolute');
        this.renderer.setStyle(segPopover, 'background-color', 'var(--tratt-surface-page)');
        this.renderer.setStyle(segPopover, 'display', 'inherit');
        this.renderer.setStyle(segPopover, 'box-shadow', '0px 0px 10px gray');

        this.renderer.setStyle(target, 'cursor', 'pointer');

        const timespan = new TimespanPipe();
        const text = timespan.transform(time.unix, {
          showHour: true,
          showMilliSeconds: true,
          maxDuration: this.audiochunk!.time.duration.unix,
        });
        this.renderer.setProperty(segPopover, 'innerText', text);

        const width = segPopover.offsetWidth;
        const height = segPopover.offsetHeight;
        const marginLeft = target.offsetLeft - width / 2 + 'px';
        // The popover's static position is already below the toolbar, so
        // the toolbar height must not be added again: with a one-row toolbar
        // that put the popover on top of the marker it describes.
        const marginTop =
          target.offsetTop - this.wysiwyg.scrollTop - height - 10 + 'px';
        this.renderer.setStyle(segPopover, 'margin-left', marginLeft);
        this.renderer.setStyle(segPopover, 'margin-top', marginTop);
      }
    }
  };

  private onDataSampleClick = (event: MouseEvent) => {
    const samples = getAttr(event.target as HTMLElement, 'data-samples')!;

    if (isNumber(samples)) {
      this.boundaryclicked.emit(
        new SampleUnit(Number(samples), this.audioManager.sampleRate),
      );
    }
  };

  private onSegmentBoundaryMouseLeave = () => {
    if (this.transcrEditor) {
      const segPopover =
        this.transcrEditor.nativeElement.querySelector('.seg-popover');
      if (segPopover) {
        // Hovering is not typing: triggerTyping() here queued a validate() +
        // initPopover() (which hides this popover again) and a full
        // saveTranscript() one second after every marker the pointer left.
        this.renderer.setStyle(segPopover, 'display', 'none');
      }
    }
  };

  private onValidationErrorMouseOver = async (event: MouseEvent) => {
    let target: HTMLElement = event.target as HTMLElement;
    if (getAttr(event.target as HTMLElement, 'data-errorcode') === undefined) {
      target = (event.target as HTMLElement).parentNode as HTMLElement;
    }

    const errorCode = getAttr(target, 'data-errorcode');

    if (errorCode !== undefined) {
      const errorDetails =
        await this.annotationStoreService.getErrorDetails(errorCode);
      if (errorDetails !== undefined && this.toolbar && this.wysiwyg) {
        // set values
        this.validationPopover.show();
        this.validationPopover.description = errorDetails.description;
        this.validationPopover.title = errorDetails.title;

        let marginLeft = target.offsetLeft;
        const height = this.validationPopover.height;

        if (
          this.validationPopover.width + marginLeft >
            this.wysiwyg.offsetWidth &&
          marginLeft - this.validationPopover.width > 0
        ) {
          marginLeft -= this.validationPopover.width;

          if (target.offsetWidth > 10) {
            marginLeft += 10;
          }
        }

        this.changeValidationPopoverLocation(
          marginLeft,
          target.offsetTop - height + this.toolbar.offsetHeight,
        );
        this.cd.markForCheck();
        this.cd.detectChanges();
      }
    } else {
      console.error(`errorcode is undefined!`);
    }
  };

  private removeHighlight() {
    if (!this.wysiwyg) {
      return;
    }

    const highlight = this.wysiwyg.querySelector('.highlighted');
    if (highlight?.parentNode) {
      let pointer: ChildNode | null | undefined = highlight.childNodes?.item(0);

      while (pointer) {
        const nextSibling: ChildNode | null = pointer.nextSibling;
        pointer.remove();
        (highlight.parentNode as HTMLElement)?.insertBefore(
          pointer.cloneNode(true),
          highlight,
        );
        pointer = nextSibling;
      }

      highlight.remove();
    }
  }

  private onValidationErrorMouseLeave = () => {
    this.validationPopover.hide();
  };

  private initializeShortcuts() {
    this.shortcuts.items = [];
    this.shortcuts.items.push({
      name: 'add-boundary',
      keys: {
        mac: 'ALT + S',
        pc: 'ALT + S',
      },
      title: 'add boundary',
      label: 'add boundary',
      callback: this.addBoundary,
      focusonly: true,
    });
    this.shortcuts.items.push({
      name: 'undo',
      keys: {
        mac: 'CMD + Z',
        pc: 'CTR + Z',
      },
      title: 'redo',
      focusonly: true,
      callback: this.onRedoUndo,
    });
    this.shortcuts.items.push({
      name: 'redo',
      keys: {
        mac: 'SHIFT + CMD + Z',
        pc: 'CTRL + Y',
      },
      title: 'redo',
      focusonly: true,
      callback: this.onRedoUndo,
    });

    if (this.markers) {
      for (const marker of this.markers) {
        this.shortcuts.items.push({
          name: marker.name,
          keys: marker.shortcut,
          focusonly: true,
          title: marker.button_text,
          label: marker.button_text,
          callback: this.onMarkerInsert,
        });
      }
    }
  }

  onChange() {
    this.triggerTyping();
  }

  async onPaste($event: ClipboardEvent) {
    $event.preventDefault();
    // Jodit's event emitter sets `originalEvent` on every dispatched event
    // (defaulting to a self-reference), and defines `clipboardData` via a
    // getter for legacy IE (see event-emitter.js in the jodit package). The
    // fallback chain below mirrors that behaviour.
    const joditEvent = $event as ClipboardEvent & {
      originalEvent?: ClipboardEvent;
    };
    const bufferText = (joditEvent.originalEvent?.clipboardData ||
      joditEvent.clipboardData ||
      (window as Window & { clipboardData?: DataTransfer })
        .clipboardData)!.getData('Text');
    let html = bufferText
      .replace(/(<p>)|(<\/p>)/g, '')
      .replace(new RegExp(/\[\|/, 'g'), '{')
      .replace(new RegExp(/\|]/, 'g'), '}');
    html = unEscapeHtml(html);
    html =
      '<span>' +
      (await this.annotationStoreService.rawToHTML(html)) +
      '</span>';
    html = html.replace(/(<p>)|(<\/p>)|(<br\/?>)/g, '');
    const htmlObj = document.createElement('span');
    htmlObj.innerHTML = html;

    if (this.rawText !== undefined && this._rawText !== '') {
      this.joditComponent!.jodit!.selection.insertHTML(htmlObj.innerHTML, true);
    } else if (this.joditComponent) {
      this.joditComponent.jodit!.value = html;
      this.focus(true, false).catch((error) => {
        console.error(error);
      });
    }
  }

  /** The editable area is Jodit's own element: give it its ARIA here. */
  private describeEditable(instance?: ThemableJodit) {
    const jodit = (instance ?? this.joditComponent?.jodit) as
      | { editor?: HTMLElement }
      | undefined;
    const editable = jodit?.editor;
    if (!editable) {
      return;
    }
    editable.setAttribute('role', 'textbox');
    editable.setAttribute('aria-multiline', 'true');
    editable.setAttribute(
      'aria-label',
      this.langService.translate('a11y.transcript field'),
    );
    editable.setAttribute('aria-describedby', this.exitHintId);
    // Jodit leaves it at -1: Tab could never reach the text field.
    editable.tabIndex = 0;
  }

  onAfterInit = (instance?: ThemableJodit) => {
    applyJoditTheme(instance ?? this.joditComponent?.jodit);
    this.describeEditable(instance);
    this.stopThemeObserver?.();
    this.stopThemeObserver = observeTheme(() =>
      applyJoditTheme(this.joditComponent?.jodit ?? instance),
    );
    this.subscriptionManager.removeByTag('initialization');
    this.subscribe(
      timer(200),
      () => {
        if (this.workplace?.parentNode) {
          if (!this.popovers.segmentBoundary) {
            const segmentBoundary = document.createElement('div');
            segmentBoundary.setAttribute('class', 'panel seg-popover');
            segmentBoundary.innerHTML = '00:00:000';
            this.popovers.segmentBoundary = segmentBoundary;

            this.workplace?.parentNode?.insertBefore(
              this.popovers.segmentBoundary!,
              this.workplace,
            );
          }
        } else {
          console.error(
            "Can't set segment boundary because workplace or parentNode is undefined",
          );
        }

        if (this.segments === undefined || this.segments.length === 0) {
          this.setTranscript(this.transcript);
        } else {
          this.setSegments(this.segments);
        }
        this.focus(true, true)
          .then(() => {
            this.loaded.emit(true);
          })
          .catch((error) => {
            console.error(error);
          });
      },
      'initialization',
    );
  };

  placeAtEnd(element: HTMLElement) {
    if (element?.lastChild) {
      this.joditComponent?.jodit?.selection.setCursorAfter(element.lastChild);
    } else {
      this.joditComponent?.jodit?.selection.focus();
      element.innerHTML = element.innerHTML.replace(
        /(<p>).*(<span[^>]+>[^<]+<\/span>)/g,
        '$1$2',
      );
      element.innerHTML = element.innerHTML.replace(/(<br\/?>)/g, '');
    }
  }

  private addBoundary = () => {
    if (this.settings.specialMarkers.boundary) {
      this.insertBoundary('assets/img/components/transcr-editor/boundary.png');
      this.boundaryinserted.emit(this.audiochunk!.absolutePlayposition.samples);
    }
  };

  private onRedoUndo = (
    keyboardEvent: KeyboardEvent,
    shortcutInfo: Shortcut,
  ) => {
    if (shortcutInfo.name === 'undo') {
      this.joditComponent?.jodit?.history?.undo();
    } else {
      this.joditComponent?.jodit?.history?.redo();
    }
    this.triggerTyping();
  };

  private onMarkerInsert = (
    $event: KeyboardEvent,
    shortcutInfo: Shortcut,
    hotkeyEvent: HotkeysEvent,
  ) => {
    if (this.markers) {
      for (const marker of this.markers) {
        for (const key of Object.keys(
          marker.shortcut,
        ) as (keyof typeof marker.shortcut)[]) {
          if (
            marker.shortcut[key]?.replace(/\s/g, '') === hotkeyEvent.shortcut
          ) {
            this.insertMarker(marker.code, marker.icon);
            this.markerInsert.emit(marker.name);
            this.triggerTyping();
            return;
          }
        }
      }
    }
  };
}
