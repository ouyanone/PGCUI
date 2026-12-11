import { Injectable } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Observable, catchError, of } from 'rxjs';

import { AuthService } from './auth.service';
import { SseParser } from './sse-parser';

export interface ChatExchange {
  question: string;
  answer: string;
  at: string;
}

/** An answer, or a refusal: daily_limit | budget | signin | unavailable | invalid. */
export interface ChatReply {
  answer?: string;
  refusal?: string;
  message?: string;
}

/**
 * One step of a streamed answer. `status` says what the assistant is doing and replaces any text so far; `text` adds to
 * the answer. It ends with one of: `done` (the whole answer), `refusal`, or `dropped` (the connection was lost, so the
 * question may or may not have been answered).
 */
export type ChatEvent =
  | { kind: 'status' | 'text'; text: string }
  | { kind: 'done'; answer: string }
  | { kind: 'refusal'; refusal: string; message?: string }
  | { kind: 'dropped' };

/** Which backend answers: the Anthropic Java SDK bot, or the Spring AI one. Both share history. */
export type ChatVariant = 'sdk' | 'springai';

/** The club assistant's endpoints. The session cookie is the member's credential. */
@Injectable({ providedIn: 'root' })
export class ChatService {

  constructor(private http: HttpClient, private auth: AuthService) {}

  history(): Observable<ChatExchange[]> {
    return this.http
      .get<ChatExchange[]>(`${this.auth.backendUrl}/webapi/chat/history`, { withCredentials: true })
      .pipe(catchError(() => of([] as ChatExchange[])));
  }

  ask(question: string, variant: ChatVariant = 'sdk'): Observable<ChatReply> {
    const path = variant === 'springai' ? '/webapi/chat/spring' : '/webapi/chat';
    return this.http
      .post<ChatReply>(`${this.auth.backendUrl}${path}`, { question }, { withCredentials: true })
      .pipe(catchError((e: HttpErrorResponse) => of(
        e.status === 401 ? { refusal: 'signin' }
          : e.error && typeof e.error === 'object' && e.error.refusal ? e.error as ChatReply
          : { refusal: 'unavailable' })));
  }

  /** Asks the Spring AI assistant and reports its answer as it is written. Unsubscribing stops listening. */
  askStream(question: string): Observable<ChatEvent> {
    return new Observable<ChatEvent>(out => {
      const abort = new AbortController();
      this.readStream(question, abort.signal, e => out.next(e)).then(() => out.complete());
      return () => abort.abort();
    });
  }

  /** Never throws: every failure is reported as a `refusal` or `dropped` event. */
  private async readStream(question: string, signal: AbortSignal, emit: (e: ChatEvent) => void): Promise<void> {
    let response: Response;
    try {
      // fetch, because HttpClient only hands over a reply once it is complete.
      response = await fetch(`${this.auth.backendUrl}/webapi/chat/spring/stream`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question }),
        signal,
      });
    } catch {
      emit({ kind: 'refusal', refusal: 'unavailable' });
      return;
    }
    if (response.status === 401) {
      emit({ kind: 'refusal', refusal: 'signin' });
      return;
    }
    if (!response.body || !(response.headers.get('Content-Type') ?? '').startsWith('text/event-stream')) {
      emit(await this.plainReply(response));
      return;
    }
    try {
      const reader = response.body.getReader();
      const decoder = new TextDecoder(); // one decoder: a character can be split between pieces
      const parser = new SseParser();
      for (let piece = await reader.read(); !piece.done; piece = await reader.read()) {
        for (const { event, data } of parser.push(decoder.decode(piece.value, { stream: true }))) {
          const body = JSON.parse(data);
          if (event === 'status' || event === 'text') {
            emit({ kind: event, text: body.text });
          } else if (event === 'done') {
            emit({ kind: 'done', answer: body.answer });
            return;
          } else if (event === 'refusal') {
            emit({ kind: 'refusal', refusal: body.refusal, message: body.message });
            return;
          }
        }
      }
    } catch {
      // Lost midway: reported below.
    }
    emit({ kind: 'dropped' });
  }

  /** The server refused before streaming anything: an ordinary JSON reply. */
  private async plainReply(response: Response): Promise<ChatEvent> {
    const body = await response.json().catch(() => null);
    return body?.refusal
      ? { kind: 'refusal', refusal: body.refusal, message: body.message }
      : { kind: 'refusal', refusal: 'unavailable' };
  }
}
