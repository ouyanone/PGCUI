import { Inject, Injectable, InjectionToken, NgZone } from '@angular/core';
import { Observable } from 'rxjs';

export type VoiceLang = 'en-US' | 'zh-CN';

export type SpeechEvent =
  | { kind: 'text'; text: string; final: boolean }
  | { kind: 'error'; code: string };

/**
 * The browser's speech recogniser constructor, or null when the browser has none (Firefox).
 * A token so tests can supply a fake.
 */
export const SPEECH_RECOGNITION = new InjectionToken<(new () => any) | null>('SPEECH_RECOGNITION', {
  providedIn: 'root',
  factory: () => {
    const w = window as any;
    return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
  },
});

const LANG_KEY = 'pgc.chat.voiceLang';

/**
 * Speech to text with the browser's own recogniser (Web Speech API). Audio goes to the
 * browser maker (Google for Chrome, Apple for Safari), never to the club's server.
 */
@Injectable({ providedIn: 'root' })
export class SpeechInputService {

  readonly supported: boolean;
  private recognition: any = null;

  constructor(@Inject(SPEECH_RECOGNITION) private readonly ctor: (new () => any) | null, private readonly zone: NgZone) {
    this.supported = ctor !== null;
  }

  /**
   * Listens once in `lang`; emits the text as it changes, and completes when listening ends.
   * The browser fires the recogniser's callbacks outside Angular's zone (zone.js doesn't patch
   * SpeechRecognition), so every emission is brought back into the zone or the screen won't update.
   * Unsubscribing aborts the recogniser and drops anything it delivers afterwards.
   */
  start(lang: VoiceLang): Observable<SpeechEvent> {
    return new Observable<SpeechEvent>(subscriber => {
      if (!this.ctor) {
        subscriber.next({ kind: 'error', code: 'start-failed' });
        subscriber.complete();
        return;
      }
      const recognition = new this.ctor();
      recognition.lang = lang;
      recognition.interimResults = true;
      recognition.continuous = false;
      recognition.maxAlternatives = 1;
      recognition.onresult = (event: any) => {
        const results = Array.from(event.results as ArrayLike<any>);
        const text = results.map(r => r[0].transcript).join('');
        const final = results.length > 0 && !!results[results.length - 1].isFinal;
        this.zone.run(() => subscriber.next({ kind: 'text', text, final }));
      };
      recognition.onerror = (event: any) =>
        this.zone.run(() => subscriber.next({ kind: 'error', code: String(event?.error ?? 'unknown') }));
      recognition.onend = () => {
        if (this.recognition === recognition) {
          this.recognition = null;
        }
        this.zone.run(() => subscriber.complete());
      };
      this.recognition = recognition;
      try {
        recognition.start();
      } catch {
        this.recognition = null;
        subscriber.next({ kind: 'error', code: 'start-failed' });
        subscriber.complete();
      }
      return () => {
        recognition.onresult = recognition.onerror = recognition.onend = null;
        if (this.recognition === recognition) {
          this.recognition = null;
          recognition.abort();
        }
      };
    });
  }

  /** Stops listening; the recogniser then delivers its last result and ends. Safe when idle. */
  stop(): void {
    this.recognition?.stop();
  }

  /** The member's last choice, else the browser's language: Chinese → zh-CN, anything else → en-US. */
  preferredLang(): VoiceLang {
    try {
      const stored = localStorage.getItem(LANG_KEY);
      if (stored === 'en-US' || stored === 'zh-CN') {
        return stored;
      }
    } catch {
      // Storage blocked (private mode, site data off): fall through to the browser's language.
    }
    return (navigator.language ?? '').toLowerCase().startsWith('zh') ? 'zh-CN' : 'en-US';
  }

  rememberLang(lang: VoiceLang): void {
    try {
      localStorage.setItem(LANG_KEY, lang);
    } catch {
      // Not remembered; the default applies next time.
    }
  }
}
