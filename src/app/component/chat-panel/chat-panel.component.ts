import { Component, EventEmitter, Input, OnChanges, OnDestroy, Output, SimpleChanges } from '@angular/core';
import { marked } from 'marked';
import { Subscription } from 'rxjs';

import { ChatService, ChatReply, ChatVariant } from '../../services/chat.service';
import { AuthService } from '../../services/auth.service';
import { SpeechEvent, SpeechInputService, VoiceLang } from '../../services/speech-input.service';

const VOICE_BLOCKED = 'Microphone access is blocked. Allow it in your browser settings, or type your question.';
/** Safari reports this when Siri & Dictation is off, which is the usual iPhone cause. */
const VOICE_DICTATION_OFF = 'Voice input is turned off on this device. On iPhone, turn on Dictation in Settings → General → Keyboard, or type your question.';
const VOICE_UNAVAILABLE = "Voice input isn't available right now. Please type your question.";
/** Recogniser errors that need no message: nothing was said, or listening was stopped on purpose. */
const VOICE_QUIET = ['no-speech', 'aborted'];

interface ChatLine {
  question: string;
  /** Rendered Markdown, bound with [innerHTML] -- Angular's sanitizer strips scripts and handlers. */
  answerHtml?: string;
  refusal?: string;
  message?: string;
}

/** The club assistant: a panel that slides in from the right (full screen on phones). */
@Component({
  selector: 'app-chat-panel',
  templateUrl: './chat-panel.component.html',
  styleUrls: ['./chat-panel.component.css']
})
export class ChatPanelComponent implements OnChanges, OnDestroy {

  static readonly MAX_QUESTION = 500;

  @Input() open = false;
  /** Which bot answers; the history is shared, so only the title and endpoint change. */
  @Input() variant: ChatVariant = 'sdk';
  @Output() closed = new EventEmitter<void>();

  lines: ChatLine[] = [];
  draft = '';
  waiting = false;
  readonly maxLength = ChatPanelComponent.MAX_QUESTION;
  private loaded = false;

  /** Speech input: the language to listen in, whether the mic is on, and the last failure. */
  voiceLang: VoiceLang;
  listening = false;
  voiceError?: string;
  private listen?: Subscription;
  /** What the text box held when the mic started; speech is added after it. */
  private voiceBase = '';

  constructor(private chat: ChatService, public auth: AuthService, public speech: SpeechInputService) {
    this.voiceLang = speech.supported ? speech.preferredLang() : 'en-US';
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['open'] && !this.open) {
      this.stopListening();
    }
    if (changes['open'] && this.open && !this.loaded) {
      this.loaded = true;
      this.chat.history().subscribe(history => {
        this.lines = history.map(h => ({ question: h.question, answerHtml: this.render(h.answer) }));
      });
    }
  }

  send(): void {
    const question = this.draft.trim();
    if (!question || this.waiting) {
      return;
    }
    // Cancel, not stop: stop() still delivers a final result, which would refill the box just sent.
    this.cancelListening();
    const line: ChatLine = { question };
    this.lines = [...this.lines, line];
    this.draft = '';
    this.waiting = true;
    this.chat.ask(question, this.variant).subscribe({
      next: (reply: ChatReply) => {
        if (reply.answer !== undefined) {
          line.answerHtml = this.render(reply.answer);
        } else {
          line.refusal = reply.refusal ?? 'unavailable';
          line.message = reply.message;
        }
        this.waiting = false;
      },
      error: () => {
        line.refusal = 'unavailable';
        this.waiting = false;
      },
    });
  }

  onKeydown(event: KeyboardEvent): void {
    // isComposing / keyCode 229: Enter is confirming a Chinese (IME) candidate, not sending.
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && event.keyCode !== 229) {
      event.preventDefault();
      this.send();
    }
  }

  ngOnDestroy(): void {
    this.cancelListening();
  }

  toggleLang(): void {
    this.voiceLang = this.voiceLang === 'en-US' ? 'zh-CN' : 'en-US';
    this.speech.rememberLang(this.voiceLang);
  }

  /** Mic tap: start listening, or stop when already listening. Speech fills the box; it never sends. */
  toggleMic(): void {
    this.voiceError = undefined;
    if (this.listening) {
      this.stopListening();
      return;
    }
    this.voiceBase = this.draft.trim();
    this.listening = true;
    const listen = this.speech.start(this.voiceLang).subscribe({
      next: event => this.onSpeech(event),
      complete: () => {
        this.listening = false;
        this.listen = undefined;
      },
    });
    // A start that fails completes inside subscribe(); don't keep that closed subscription.
    this.listen = listen.closed ? undefined : listen;
  }

  private onSpeech(event: SpeechEvent): void {
    if (event.kind === 'text') {
      const text = (this.voiceBase ? this.voiceBase + ' ' : '') + event.text.trim();
      this.draft = text.slice(0, ChatPanelComponent.MAX_QUESTION);
    } else if (event.code === 'not-allowed') {
      this.voiceError = VOICE_BLOCKED;
    } else if (event.code === 'service-not-allowed') {
      this.voiceError = VOICE_DICTATION_OFF;
    } else if (!VOICE_QUIET.includes(event.code)) {
      this.voiceError = VOICE_UNAVAILABLE;
    }
  }

  /** Ends listening gracefully: the recogniser delivers what it heard, then ends. */
  private stopListening(): void {
    if (this.listening) {
      this.speech.stop();
    }
  }

  /** Ends listening at once and ignores anything the recogniser still delivers. */
  private cancelListening(): void {
    this.stopListening();
    this.listen?.unsubscribe();
    this.listen = undefined;
    this.listening = false;
  }

  private render(markdown: string): string {
    return marked.parse(markdown ?? '', { async: false }) as string;
  }
}
