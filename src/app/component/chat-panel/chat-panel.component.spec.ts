import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { Subject, of } from 'rxjs';

import { ChatPanelComponent } from './chat-panel.component';
import { ChatEvent, ChatService, ChatReply } from '../../services/chat.service';
import { AuthService } from '../../services/auth.service';
import { MaterialModule } from '../../material-module';
import { SpeechEvent, SpeechInputService, VoiceLang } from '../../services/speech-input.service';

describe('ChatPanelComponent', () => {
  let fixture: ComponentFixture<ChatPanelComponent>;
  let component: ChatPanelComponent;
  let chat: jasmine.SpyObj<ChatService>;
  let pending: Subject<ChatReply>;

  beforeEach(async () => {
    chat = jasmine.createSpyObj<ChatService>('ChatService', ['history', 'ask']);
    chat.history.and.returnValue(of([{ question: 'old q', answer: 'old a', at: '2026-11-15T10:00:00Z' }]));
    pending = new Subject<ChatReply>();
    chat.ask.and.returnValue(pending);

    await TestBed.configureTestingModule({
      declarations: [ChatPanelComponent],
      imports: [FormsModule, NoopAnimationsModule, MaterialModule],
      providers: [
        { provide: ChatService, useValue: chat },
        { provide: AuthService, useValue: { signInUrl: 'https://club.test/oauth2/authorization/cognito' } },
        // The real service would find Chrome's recogniser; these tests are about typing.
        { provide: SpeechInputService, useValue: { supported: false } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ChatPanelComponent);
    component = fixture.componentInstance;
  });

  function open() {
    component.open = true;
    component.ngOnChanges({ open: { currentValue: true, previousValue: false, firstChange: true, isFirstChange: () => true } } as any);
    fixture.detectChanges();
  }

  function el(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function send(q: string) {
    component.draft = q;
    fixture.detectChanges();
    (el().querySelector('[data-test=send]') as HTMLButtonElement).click();
    fixture.detectChanges();
  }

  it('panel: title says Spring AI for the springai variant', () => {
    component.variant = 'springai';
    open();
    expect(el().querySelector('.chat-title')!.textContent!.trim()).toBe('Club Assistant (Spring AI)');
  });

  it('panel: says how the Spring AI assistant is built', () => {
    component.variant = 'springai';
    open();
    expect(el().querySelector('[data-test=built-with]')!.textContent!.trim())
      .toBe('Built with Spring AI · streams its answers');
  });

  it('panel: says how the Java SDK assistant is built', () => {
    open();
    expect(el().querySelector('[data-test=built-with]')!.textContent!.trim())
      .toBe("Built by hand on Anthropic's Java SDK");
  });

  it('panel: title is plain for the default variant', () => {
    open();
    expect(el().querySelector('.chat-title')!.textContent!.trim()).toBe('Club Assistant');
  });

  it('panel: does not load history while closed', () => {
    fixture.detectChanges();
    expect(chat.history).not.toHaveBeenCalled();
  });

  it('panel: loads history on open', () => {
    open();
    expect(chat.history).toHaveBeenCalledTimes(1);
    expect(el().textContent).toContain('old q');
    expect(el().textContent).toContain('old a');
  });

  it('panel: send disabled while waiting', () => {
    open();
    send('Where am I?');
    const button = el().querySelector('[data-test=send]') as HTMLButtonElement;
    expect(button.disabled).toBeTrue();
    expect(el().textContent).toContain('thinking');
    pending.next({ answer: 'You are #7.' });
    pending.complete();
    fixture.detectChanges();
    expect(el().textContent).toContain('You are #7.');
    expect(el().textContent).not.toContain('thinking');
  });

  it('panel: sends the question once, trimmed', () => {
    open();
    send('  hi  ');
    expect(chat.ask).toHaveBeenCalledOnceWith('hi', 'sdk');
  });

  it('panel: blank question is not sent', () => {
    open();
    send('   ');
    expect(chat.ask).not.toHaveBeenCalled();
  });

  it('panel: input is limited to 500 characters', () => {
    open();
    const input = el().querySelector('[data-test=question]') as HTMLTextAreaElement;
    expect(input.maxLength).toBe(500);
  });

  it('panel: signin refusal shows link to signInUrl', () => {
    open();
    send('hi');
    pending.next({ refusal: 'signin' });
    fixture.detectChanges();
    const link = el().querySelector('a[data-test=signin]') as HTMLAnchorElement;
    expect(link).not.toBeNull();
    expect(link.getAttribute('href')).toBe('https://club.test/oauth2/authorization/cognito');
  });

  it('panel: other refusals show their message', () => {
    open();
    send('hi');
    pending.next({ refusal: 'daily_limit', message: "You've reached today's limit." });
    fixture.detectChanges();
    expect(el().textContent).toContain("You've reached today's limit.");
  });

  it('panel: script tag in answer is not rendered as a script', () => {
    open();
    send('hi');
    pending.next({ answer: 'Hi <script>window.__pwned = 1</script><img src=x onerror="window.__pwned=2">' });
    fixture.detectChanges();
    const answers = el().querySelector('[data-test=messages]') as HTMLElement;
    expect(answers.querySelector('script')).toBeNull();
    expect(answers.innerHTML).not.toContain('onerror');
    expect((window as any).__pwned).toBeUndefined();
  });

  it('panel: markdown table in an answer renders as a table', () => {
    open();
    send('standings');
    pending.next({ answer: '| Rank | Player |\n|---|---|\n| 1 | Jane Lee |' });
    fixture.detectChanges();
    expect(el().querySelector('[data-test=messages] table')).not.toBeNull();
  });

  it('panel: close button emits closed', () => {
    open();
    let closed = false;
    component.closed.subscribe(() => closed = true);
    (el().querySelector('[data-test=close]') as HTMLButtonElement).click();
    expect(closed).toBeTrue();
  });
  it('panel: Enter that confirms a Chinese IME candidate does not send', () => {
    open();
    component.draft = '我的积';
    fixture.detectChanges();
    const input = el().querySelector('[data-test=question]') as HTMLTextAreaElement;
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true }));
    expect(chat.ask).not.toHaveBeenCalled();
    expect(component.draft).toBe('我的积');
  });

  it('panel: plain Enter sends, Shift+Enter does not', () => {
    open();
    component.draft = 'hi';
    fixture.detectChanges();
    const input = el().querySelector('[data-test=question]') as HTMLTextAreaElement;
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true }));
    expect(chat.ask).not.toHaveBeenCalled();
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(chat.ask).toHaveBeenCalledOnceWith('hi', 'sdk');
  });
});

describe('ChatPanelComponent streaming', () => {
  let fixture: ComponentFixture<ChatPanelComponent>;
  let component: ChatPanelComponent;
  let chat: jasmine.SpyObj<ChatService>;
  let events: Subject<ChatEvent>;

  beforeEach(async () => {
    chat = jasmine.createSpyObj<ChatService>('ChatService', ['history', 'ask', 'askStream']);
    chat.history.and.returnValue(of([]));
    chat.ask.and.returnValue(new Subject<ChatReply>());
    events = new Subject<ChatEvent>();
    chat.askStream.and.returnValue(events);
    await TestBed.configureTestingModule({
      declarations: [ChatPanelComponent],
      imports: [FormsModule, NoopAnimationsModule, MaterialModule],
      providers: [
        { provide: ChatService, useValue: chat },
        { provide: AuthService, useValue: { signInUrl: 'https://club.test/signin' } },
        { provide: SpeechInputService, useValue: { supported: false } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(ChatPanelComponent);
    component = fixture.componentInstance;
    component.variant = 'springai';
  });

  function start(q = 'Where am I?') {
    component.open = true;
    component.ngOnChanges({ open: { currentValue: true, previousValue: false, firstChange: true, isFirstChange: () => true } } as any);
    component.draft = q;
    component.send();
    fixture.detectChanges();
  }

  function emit(e: ChatEvent) {
    events.next(e);
    tick(100);
    fixture.detectChanges();
  }

  function messages(): HTMLElement {
    return (fixture.nativeElement as HTMLElement).querySelector('[data-test=messages]') as HTMLElement;
  }

  it('springai uses askStream', () => {
    start();
    expect(chat.askStream).toHaveBeenCalledOnceWith('Where am I?');
    expect(chat.ask).not.toHaveBeenCalled();
    expect(messages().textContent).toContain('thinking…');
  });

  it('sdk uses ask', () => {
    component.variant = 'sdk';
    start();
    expect(chat.ask).toHaveBeenCalledOnceWith('Where am I?', 'sdk');
    expect(chat.askStream).not.toHaveBeenCalled();
  });

  it('status replaces thinking…', fakeAsync(() => {
    start();
    emit({ kind: 'status', text: 'Checking standings…' });
    expect(messages().textContent).toContain('Checking standings…');
    expect(messages().textContent).not.toContain('thinking…');
  }));

  it('text grows in the answer, and the status line goes', fakeAsync(() => {
    start();
    emit({ kind: 'status', text: 'Checking standings…' });
    emit({ kind: 'text', text: 'You are ' });
    emit({ kind: 'text', text: '**7th**' });
    expect(messages().querySelector('.chat-answer')!.textContent!.trim()).toBe('You are 7th');
    expect(messages().querySelector('.chat-answer strong')!.textContent).toBe('7th');
    expect(messages().textContent).not.toContain('Checking');
    expect(component.waiting).toBeTrue();
  }));

  it('status after text clears the text', fakeAsync(() => {
    start();
    emit({ kind: 'text', text: 'Let me check.' });
    emit({ kind: 'status', text: 'Checking standings…' });
    expect(messages().textContent).not.toContain('Let me check.');
    emit({ kind: 'text', text: 'You are 7th' });
    expect(messages().textContent).toContain('You are 7th');
    expect(messages().textContent).not.toContain('Let me check.');
  }));

  it('done replaces the text with the final answer and frees the input', fakeAsync(() => {
    start();
    emit({ kind: 'text', text: 'You are 7' });
    emit({ kind: 'done', answer: 'You are 7th.' });
    events.complete();
    fixture.detectChanges();
    expect(messages().querySelector('.chat-answer')!.textContent!.trim()).toBe('You are 7th.');
    expect(messages().textContent).not.toContain('thinking…');
    expect(component.waiting).toBeFalse();
  }));

  it('a piece rendered late does not overwrite the final answer', fakeAsync(() => {
    start();
    events.next({ kind: 'text', text: 'You' });
    events.next({ kind: 'done', answer: 'You are 7th.' });
    events.complete();
    tick(200);
    fixture.detectChanges();
    expect(messages().querySelector('.chat-answer')!.textContent!.trim()).toBe('You are 7th.');
  }));

  it('refusal clears the text and shows its message', fakeAsync(() => {
    start();
    emit({ kind: 'text', text: 'You are' });
    emit({ kind: 'refusal', refusal: 'unavailable', message: 'Please try later.' });
    events.complete();
    fixture.detectChanges();
    expect(messages().querySelector('.chat-answer')).toBeNull();
    expect(messages().textContent).toContain('Please try later.');
    expect(component.waiting).toBeFalse();
  }));

  it('dropped clears the text, shows the reload message, and does not resend', fakeAsync(() => {
    start();
    emit({ kind: 'text', text: 'You are' });
    emit({ kind: 'dropped' });
    events.complete();
    fixture.detectChanges();
    expect(messages().querySelector('.chat-answer')).toBeNull();
    expect(messages().textContent).toContain('The connection dropped before the answer finished. It may have been saved: reload the page before asking again.');
    expect(chat.askStream).toHaveBeenCalledTimes(1);
    expect(component.waiting).toBeFalse();
  }));

  it('ten quick pieces render at most twice in 100 ms', fakeAsync(() => {
    start();
    const render = spyOn(component as any, 'render').and.callThrough();
    for (let i = 0; i < 10; i++) {
      events.next({ kind: 'text', text: 'x' });
      tick(10);
    }
    expect(render.calls.count()).toBeLessThanOrEqual(2);
    tick(100);
    fixture.detectChanges();
    expect(messages().textContent).toContain('xxxxxxxxxx');
  }));

  it('script tag in streamed text is not rendered as a script', fakeAsync(() => {
    start();
    emit({ kind: 'text', text: 'Hi <script>window.__pwned = 1</script><img src=x onerror="window.__pwned=2">' });
    expect(messages().querySelector('script')).toBeNull();
    expect(messages().innerHTML).not.toContain('onerror');
    expect((window as any).__pwned).toBeUndefined();
  }));

  it('follows the text unless scrolled up', fakeAsync(() => {
    start();
    const box = messages();
    box.style.cssText = 'height:100px;max-height:100px;overflow-y:auto;display:block;flex:none';
    const long = (n: number) => Array.from({ length: n }, (_, i) => `line ${i}\n\n`).join('');
    emit({ kind: 'text', text: long(30) });
    tick(100);
    expect(box.scrollTop).toBeGreaterThan(100);
    expect(box.scrollHeight - box.scrollTop - box.clientHeight).toBeLessThan(40);
    box.scrollTop = 0;
    emit({ kind: 'text', text: long(30) });
    tick(100);
    expect(box.scrollTop).toBe(0);
  }));
});

describe('ChatPanelComponent voice input', () => {
  const BLOCKED = 'Microphone access is blocked. Allow it in your browser settings, or type your question.';
  const DICTATION_OFF = 'Voice input is turned off on this device. On iPhone, turn on Dictation in Settings → General → Keyboard, or type your question.';
  const UNAVAILABLE = "Voice input isn't available right now. Please type your question.";

  let fixture: ComponentFixture<ChatPanelComponent>;
  let component: ChatPanelComponent;
  let chat: jasmine.SpyObj<ChatService>;
  let speech: {
    supported: boolean;
    start: jasmine.Spy;
    stop: jasmine.Spy;
    preferredLang: jasmine.Spy;
    rememberLang: jasmine.Spy;
  };
  let heard: Subject<SpeechEvent>;

  async function setup(supported = true) {
    chat = jasmine.createSpyObj<ChatService>('ChatService', ['history', 'ask']);
    chat.history.and.returnValue(of([]));
    chat.ask.and.returnValue(new Subject<ChatReply>());
    heard = new Subject<SpeechEvent>();
    speech = {
      supported,
      start: jasmine.createSpy('start').and.callFake(() => heard),
      stop: jasmine.createSpy('stop'),
      preferredLang: jasmine.createSpy('preferredLang').and.returnValue('en-US' as VoiceLang),
      rememberLang: jasmine.createSpy('rememberLang'),
    };
    await TestBed.configureTestingModule({
      declarations: [ChatPanelComponent],
      imports: [FormsModule, NoopAnimationsModule, MaterialModule],
      providers: [
        { provide: ChatService, useValue: chat },
        { provide: AuthService, useValue: { signInUrl: 'https://club.test/signin' } },
        { provide: SpeechInputService, useValue: speech },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(ChatPanelComponent);
    component = fixture.componentInstance;
    component.open = true;
    component.ngOnChanges({ open: { currentValue: true, previousValue: false, firstChange: true, isFirstChange: () => true } } as any);
    fixture.detectChanges();
  }

  function el(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function q(test: string): HTMLElement | null {
    return el().querySelector(`[data-test=${test}]`);
  }

  function tapMic() {
    (q('mic') as HTMLButtonElement).click();
    fixture.detectChanges();
  }

  function hear(text: string, final = false) {
    heard.next({ kind: 'text', text, final });
    fixture.detectChanges();
  }

  function textarea(): HTMLTextAreaElement {
    return q('question') as HTMLTextAreaElement;
  }

  async function textareaValue(): Promise<string> {
    await fixture.whenStable();
    return textarea().value;
  }

  it('hides voice controls when unsupported', async () => {
    await setup(false);
    expect(q('mic')).toBeNull();
    expect(q('voice-lang')).toBeNull();
  });

  it('shows voice controls when supported', async () => {
    await setup();
    expect(q('mic')).not.toBeNull();
    expect(q('voice-lang')!.textContent!.trim()).toBe('EN');
  });

  it('language button switches and is remembered', async () => {
    await setup();
    (q('voice-lang') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(q('voice-lang')!.textContent!.trim()).toBe('中');
    expect(speech.rememberLang).toHaveBeenCalledWith('zh-CN');
    (q('voice-lang') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(q('voice-lang')!.textContent!.trim()).toBe('EN');
    expect(speech.rememberLang).toHaveBeenCalledWith('en-US');
  });

  it('mic starts in the chosen language', async () => {
    await setup();
    (q('voice-lang') as HTMLButtonElement).click();
    fixture.detectChanges();
    tapMic();
    expect(speech.start).toHaveBeenCalledWith('zh-CN');
    expect(q('mic')!.getAttribute('aria-pressed')).toBe('true');
    expect(q('listening')!.textContent!.trim()).toBe('listening…');
  });

  it('speech fills the draft', async () => {
    await setup();
    tapMic();
    hear('who is leading', true);
    expect(await textareaValue()).toBe('who is leading');
  });

  it('interim results replace, not append', async () => {
    await setup();
    tapMic();
    hear('who');
    hear('who is');
    hear('who is leading');
    expect(component.draft).toBe('who is leading');
  });

  it('speech is added after typed text', async () => {
    await setup();
    component.draft = 'Spring Cup:';
    fixture.detectChanges();
    tapMic();
    hear('who is leading', true);
    expect(component.draft).toBe('Spring Cup: who is leading');
  });

  it('spoken text is cut at 500', async () => {
    await setup();
    tapMic();
    hear('a'.repeat(600), true);
    expect(component.draft.length).toBe(500);
  });

  it('never sends by itself', async () => {
    await setup();
    tapMic();
    hear('who is leading', true);
    heard.complete();
    fixture.detectChanges();
    expect(chat.ask).not.toHaveBeenCalled();
    expect(component.listening).toBeFalse();
    expect(component.draft).toBe('who is leading');
  });

  it('end without final keeps interim text', async () => {
    await setup();
    tapMic();
    hear('hello');
    heard.complete();
    fixture.detectChanges();
    expect(component.draft).toBe('hello');
  });

  it('textarea is readonly while listening', async () => {
    await setup();
    tapMic();
    expect(textarea().hasAttribute('readonly')).toBeTrue();
    heard.complete();
    fixture.detectChanges();
    expect(textarea().hasAttribute('readonly')).toBeFalse();
  });

  it('second tap stops', async () => {
    await setup();
    tapMic();
    tapMic();
    expect(speech.stop).toHaveBeenCalledTimes(1);
  });

  it('mic disabled while an answer is pending', async () => {
    await setup();
    component.waiting = true;
    fixture.detectChanges();
    expect((q('mic') as HTMLButtonElement).disabled).toBeTrue();
  });

  it('sending stops listening', async () => {
    await setup();
    tapMic();
    hear('who is leading');
    component.send();
    expect(speech.stop).toHaveBeenCalled();
  });

  it('closing the panel stops listening', async () => {
    await setup();
    tapMic();
    component.open = false;
    component.ngOnChanges({ open: { currentValue: false, previousValue: true, firstChange: false, isFirstChange: () => false } } as any);
    expect(speech.stop).toHaveBeenCalled();
  });

  it('destroy stops listening', async () => {
    await setup();
    tapMic();
    fixture.destroy();
    expect(speech.stop).toHaveBeenCalled();
  });

  it('blocked microphone explains itself', async () => {
    await setup();
    tapMic();
    heard.next({ kind: 'error', code: 'not-allowed' });
    fixture.detectChanges();
    expect(q('voice-error')!.textContent!.trim()).toBe(BLOCKED);
  });

  // Review M5, re-graded Important: on iPhone this code means Dictation is off, not a browser setting.
  it('service-not-allowed points to Dictation', async () => {
    await setup();
    tapMic();
    heard.next({ kind: 'error', code: 'service-not-allowed' });
    fixture.detectChanges();
    expect(q('voice-error')!.textContent!.trim()).toBe(DICTATION_OFF);
  });

  // Review I1: stop() still delivers a final result, which put the sent question back in the box.
  it('a late result after sending does not refill the box', async () => {
    await setup();
    tapMic();
    hear('who is leading');
    component.send();
    hear('who is leading', true);
    expect(component.draft).toBe('');
    expect(component.listening).toBeFalse();
  });

  it('no-speech is quiet', async () => {
    await setup();
    tapMic();
    heard.next({ kind: 'error', code: 'no-speech' });
    fixture.detectChanges();
    expect(q('voice-error')).toBeNull();
  });

  it('start throwing shows the generic error', async () => {
    await setup();
    tapMic();
    heard.next({ kind: 'error', code: 'start-failed' });
    heard.complete();
    fixture.detectChanges();
    expect(q('voice-error')!.textContent!.trim()).toBe(UNAVAILABLE);
  });

  it('next tap clears the error', async () => {
    await setup();
    tapMic();
    heard.next({ kind: 'error', code: 'network' });
    heard.complete();
    fixture.detectChanges();
    expect(q('voice-error')).not.toBeNull();
    heard = new Subject<SpeechEvent>();
    tapMic();
    expect(q('voice-error')).toBeNull();
  });
});
