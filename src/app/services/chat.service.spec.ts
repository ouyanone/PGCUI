import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';

import { ChatEvent, ChatService } from './chat.service';
import { AuthService } from './auth.service';

describe('ChatService', () => {
  let service: ChatService;
  let http: HttpTestingController;
  let base: string;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule] });
    service = TestBed.inject(ChatService);
    http = TestBed.inject(HttpTestingController);
    base = TestBed.inject(AuthService).backendUrl;
  });

  afterEach(() => http.verify());

  it('history: GETs the member\'s last exchanges with the session cookie', () => {
    let got: any;
    service.history().subscribe(h => got = h);
    const req = http.expectOne(`${base}/webapi/chat/history`);
    expect(req.request.method).toBe('GET');
    expect(req.request.withCredentials).toBeTrue();
    req.flush([{ question: 'q1', answer: 'a1', at: '2026-11-15T10:00:00Z' }]);
    expect(got[0].question).toBe('q1');
  });

  it('ask: POSTs the question as JSON with the session cookie', () => {
    let got: any;
    service.ask('Where am I?').subscribe(r => got = r);
    const req = http.expectOne(`${base}/webapi/chat`);
    expect(req.request.method).toBe('POST');
    expect(req.request.withCredentials).toBeTrue();
    expect(req.request.body).toEqual({ question: 'Where am I?' });
    req.flush({ answer: 'You are #7.' });
    expect(got.answer).toBe('You are #7.');
  });

  it('ask: the Spring AI variant POSTs to /webapi/chat/spring', () => {
    let got: any;
    service.ask('Where am I?', 'springai').subscribe(r => got = r);
    const req = http.expectOne(`${base}/webapi/chat/spring`);
    expect(req.request.method).toBe('POST');
    expect(req.request.withCredentials).toBeTrue();
    expect(req.request.body).toEqual({ question: 'Where am I?' });
    req.flush({ answer: 'You are #7.' });
    expect(got.answer).toBe('You are #7.');
  });

  it('ask: the sdk variant (and the default) POSTs to /webapi/chat', () => {
    service.ask('hi', 'sdk').subscribe();
    http.expectOne(`${base}/webapi/chat`).flush({ answer: 'ok' });
  });

  it('service: 401 maps to signin', () => {
    let got: any;
    service.ask('hi').subscribe(r => got = r);
    http.expectOne(`${base}/webapi/chat`).flush({ refusal: 'signin' }, { status: 401, statusText: 'Unauthorized' });
    expect(got.refusal).toBe('signin');
  });

  it('service: other failures map to unavailable', () => {
    let got: any;
    service.ask('hi').subscribe(r => got = r);
    http.expectOne(`${base}/webapi/chat`).flush('boom', { status: 502, statusText: 'Bad Gateway' });
    expect(got.refusal).toBe('unavailable');
  });

  it('service: a refusal body with 200 passes through', () => {
    let got: any;
    service.ask('hi').subscribe(r => got = r);
    http.expectOne(`${base}/webapi/chat`).flush({ refusal: 'daily_limit', message: 'limit' });
    expect(got.refusal).toBe('daily_limit');
    expect(got.message).toBe('limit');
  });

  describe('askStream', () => {
    const SSE = { 'Content-Type': 'text/event-stream;charset=UTF-8' };

    /** A reply whose body arrives in the given byte pieces, then ends, or fails when told to. */
    function streamed(pieces: Uint8Array[], fail = false): Response {
      let i = 0;
      return new Response(new ReadableStream<Uint8Array>({
        pull(c) {
          if (i < pieces.length) { c.enqueue(pieces[i++]); } else if (fail) { c.error(new TypeError('network')); } else { c.close(); }
        },
      }), { status: 200, headers: SSE });
    }

    const bytes = (text: string) => new TextEncoder().encode(text);

    function collect(reply: Promise<Response>): Promise<ChatEvent[]> {
      spyOn(window, 'fetch').and.returnValue(reply);
      return new Promise((resolve, reject) => {
        const got: ChatEvent[] = [];
        service.askStream('Where am I?').subscribe({ next: e => got.push(e), error: reject, complete: () => resolve(got) });
      });
    }

    it('POSTs the question with the session cookie', async () => {
      await collect(Promise.resolve(streamed([bytes('event: done\ndata: {"answer":"x"}\n\n')])));
      const [url, init] = (window.fetch as jasmine.Spy).calls.mostRecent().args;
      expect(url).toBe(`${base}/webapi/chat/spring/stream`);
      expect(init.method).toBe('POST');
      expect(init.credentials).toBe('include');
      expect(init.headers['Content-Type']).toBe('application/json');
      expect(JSON.parse(init.body)).toEqual({ question: 'Where am I?' });
    });

    it('status, text and done arrive in order', async () => {
      const got = await collect(Promise.resolve(streamed([
        bytes('event: status\ndata: {"text":"thinking…"}\n\nevent: text\ndata: {"text":"You"}\n\n'),
        bytes('event: done\ndata: {"answer":"You are #7.","tools":[]}\n\n')])));
      expect(got).toEqual([{ kind: 'status', text: 'thinking…' }, { kind: 'text', text: 'You' },
        { kind: 'done', answer: 'You are #7.' }]);
    });

    it('a Chinese character split between two pieces arrives whole', async () => {
      const all = bytes('event: done\ndata: {"answer":"球"}\n\n');
      const cut = all.indexOf(0xe7) + 1; // inside the character's three bytes
      const got = await collect(Promise.resolve(streamed([all.slice(0, cut), all.slice(cut)])));
      expect(got).toEqual([{ kind: 'done', answer: '球' }]);
    });

    it('a refusal event passes through', async () => {
      const got = await collect(Promise.resolve(streamed([
        bytes('event: refusal\ndata: {"refusal":"unavailable","message":"later"}\n\n')])));
      expect(got).toEqual([{ kind: 'refusal', refusal: 'unavailable', message: 'later' }]);
    });

    it('a plain JSON refusal becomes a refusal', async () => {
      const got = await collect(Promise.resolve(new Response('{"refusal":"daily_limit","message":"limit"}',
        { status: 200, headers: { 'Content-Type': 'application/json' } })));
      expect(got).toEqual([{ kind: 'refusal', refusal: 'daily_limit', message: 'limit' }]);
    });

    it('401 becomes signin', async () => {
      const got = await collect(Promise.resolve(new Response('', { status: 401 })));
      expect(got).toEqual([{ kind: 'refusal', refusal: 'signin' }]);
    });

    it('a server error, or no connection, becomes unavailable', async () => {
      expect(await collect(Promise.resolve(new Response('boom', { status: 502 }))))
        .toEqual([{ kind: 'refusal', refusal: 'unavailable' }]);
      (window.fetch as jasmine.Spy).and.returnValue(Promise.reject(new TypeError('offline')));
      const got: ChatEvent[] = [];
      await new Promise<void>(done => service.askStream('q').subscribe({ next: e => got.push(e), complete: done }));
      expect(got).toEqual([{ kind: 'refusal', refusal: 'unavailable' }]);
    });

    it('a stream that ends without an ending is dropped', async () => {
      const got = await collect(Promise.resolve(streamed([bytes('event: text\ndata: {"text":"You"}\n\n')])));
      expect(got).toEqual([{ kind: 'text', text: 'You' }, { kind: 'dropped' }]);
    });

    it('a stream that fails midway is dropped', async () => {
      const got = await collect(Promise.resolve(streamed([bytes('event: text\ndata: {"text":"You"}\n\n')], true)));
      expect(got[got.length - 1]).toEqual({ kind: 'dropped' });
    });

    it('nothing follows the ending', async () => {
      const got = await collect(Promise.resolve(streamed([
        bytes('event: done\ndata: {"answer":"x"}\n\nevent: text\ndata: {"text":"y"}\n\n')])));
      expect(got).toEqual([{ kind: 'done', answer: 'x' }]);
    });

    it('unsubscribing aborts the request', () => {
      spyOn(window, 'fetch').and.returnValue(new Promise(() => {}));
      service.askStream('q').subscribe().unsubscribe();
      expect((window.fetch as jasmine.Spy).calls.mostRecent().args[1].signal.aborted).toBeTrue();
    });
  });
});
