import { TestBed } from '@angular/core/testing';

import { SPEECH_RECOGNITION, SpeechEvent, SpeechInputService } from './speech-input.service';

/** Stands in for the browser's SpeechRecognition; the test fires its callbacks. */
class FakeRecognition {
  static last: FakeRecognition;
  static throwOnStart = false;
  lang = '';
  interimResults = false;
  continuous = true;
  maxAlternatives = 0;
  startCalls = 0;
  stopCalls = 0;
  onresult: ((e: any) => void) | null = null;
  onerror: ((e: any) => void) | null = null;
  onend: (() => void) | null = null;

  constructor() {
    FakeRecognition.last = this;
  }

  start(): void {
    this.startCalls++;
    if (FakeRecognition.throwOnStart) {
      throw new Error('InvalidStateError');
    }
  }

  stop(): void {
    this.stopCalls++;
  }

  /** Fires onresult with [transcript, isFinal] pairs, shaped like a SpeechRecognitionEvent. */
  fire(results: [string, boolean][]): void {
    const list = results.map(([transcript, isFinal]) => Object.assign([{ transcript }], { isFinal }));
    this.onresult?.({ results: list });
  }
}

const KEY = 'pgc.chat.voiceLang';

describe('SpeechInputService', () => {
  function make(ctor: any): SpeechInputService {
    TestBed.configureTestingModule({ providers: [{ provide: SPEECH_RECOGNITION, useValue: ctor }] });
    return TestBed.inject(SpeechInputService);
  }

  function collect(service: SpeechInputService, lang: 'en-US' | 'zh-CN' = 'en-US') {
    const events: SpeechEvent[] = [];
    let done = false;
    service.start(lang).subscribe({ next: e => events.push(e), complete: () => (done = true) });
    return { events, isDone: () => done };
  }

  beforeEach(() => {
    FakeRecognition.throwOnStart = false;
  });

  afterEach(() => {
    localStorage.removeItem(KEY);
  });

  it('supported is false when the browser has no recogniser', () => {
    expect(make(null).supported).toBeFalse();
  });

  it('start configures and starts the recogniser', () => {
    const service = make(FakeRecognition);
    expect(service.supported).toBeTrue();
    collect(service, 'zh-CN');
    const r = FakeRecognition.last;
    expect(r.lang).toBe('zh-CN');
    expect(r.interimResults).toBeTrue();
    expect(r.continuous).toBeFalse();
    expect(r.maxAlternatives).toBe(1);
    expect(r.startCalls).toBe(1);
  });

  it('results become text events', () => {
    const { events } = collect(make(FakeRecognition));
    FakeRecognition.last.fire([['你好', false]]);
    FakeRecognition.last.fire([['你好吗', true]]);
    expect(events).toEqual([
      { kind: 'text', text: '你好', final: false },
      { kind: 'text', text: '你好吗', final: true },
    ]);
  });

  it('multiple results are joined', () => {
    const { events } = collect(make(FakeRecognition));
    FakeRecognition.last.fire([['who is', true], [' leading', false]]);
    expect(events).toEqual([{ kind: 'text', text: 'who is leading', final: false }]);
  });

  it('errors are passed on', () => {
    const { events } = collect(make(FakeRecognition));
    FakeRecognition.last.onerror?.({ error: 'not-allowed' });
    expect(events).toEqual([{ kind: 'error', code: 'not-allowed' }]);
  });

  it('end completes the stream', () => {
    const { isDone } = collect(make(FakeRecognition));
    expect(isDone()).toBeFalse();
    FakeRecognition.last.onend?.();
    expect(isDone()).toBeTrue();
  });

  it('start throwing becomes start-failed', () => {
    FakeRecognition.throwOnStart = true;
    const { events, isDone } = collect(make(FakeRecognition));
    expect(events).toEqual([{ kind: 'error', code: 'start-failed' }]);
    expect(isDone()).toBeTrue();
  });

  it('stop stops the recogniser', () => {
    const service = make(FakeRecognition);
    expect(() => service.stop()).not.toThrow();
    collect(service);
    service.stop();
    expect(FakeRecognition.last.stopCalls).toBe(1);
  });

  it('preferredLang uses the stored value', () => {
    localStorage.setItem(KEY, 'zh-CN');
    expect(make(FakeRecognition).preferredLang()).toBe('zh-CN');
  });

  it('preferredLang falls back to the browser language', () => {
    const service = make(FakeRecognition);
    const lang = spyOnProperty(navigator, 'language', 'get');
    lang.and.returnValue('zh-TW');
    expect(service.preferredLang()).toBe('zh-CN');
    lang.and.returnValue('en-GB');
    expect(service.preferredLang()).toBe('en-US');
  });

  it('preferredLang ignores junk', () => {
    localStorage.setItem(KEY, 'fr-FR');
    const service = make(FakeRecognition);
    spyOnProperty(navigator, 'language', 'get').and.returnValue('en-AU');
    expect(service.preferredLang()).toBe('en-US');
  });

  it('storage failures are ignored', () => {
    const service = make(FakeRecognition);
    spyOn(Storage.prototype, 'getItem').and.throwError('denied');
    spyOn(Storage.prototype, 'setItem').and.throwError('denied');
    spyOnProperty(navigator, 'language', 'get').and.returnValue('zh-CN');
    expect(service.preferredLang()).toBe('zh-CN');
    expect(() => service.rememberLang('zh-CN')).not.toThrow();
  });

  it('rememberLang stores the choice', () => {
    make(FakeRecognition).rememberLang('zh-CN');
    expect(localStorage.getItem(KEY)).toBe('zh-CN');
  });
});
