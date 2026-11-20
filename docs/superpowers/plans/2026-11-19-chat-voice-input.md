# Chat Voice Input Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Members can speak a question (English or Mandarin) into the club assistant's text box, check it, and send it as usual.

**Architecture:**
- A small `SpeechInputService` wraps the browser's Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`) and remembers the chosen language.
- `ChatPanelComponent` adds a language button and a mic button, and writes the recognised text into its existing `draft`.
- No server change.

**Tech Stack:** Angular 16, Angular Material 16 (`MaterialModule`), RxJS, Jasmine/Karma (ChromeHeadless).

**Spec:** `docs/superpowers/specs/2026-11-19-chat-voice-input-design.md`

## Global Constraints

- Languages: `en-US` and `zh-CN` only. Type `VoiceLang = 'en-US' | 'zh-CN'`.
- `localStorage` key `pgc.chat.voiceLang`. Every read and write is wrapped in try/catch.
- Default language when nothing is stored: `navigator.language` starting with `zh` → `zh-CN`, otherwise `en-US`.
- Never auto-send. Speech only fills `draft`; sending stays the member's tap or Enter.
- Exact text for the user, from the spec:
  - blocked: `Microphone access is blocked. Allow it in your browser settings, or type your question.`
  - other failure: `Voice input isn't available right now. Please type your question.`
  - listening hint: `listening…`
- 500-character limit (`ChatPanelComponent.MAX_QUESTION`) applies to spoken text: cut at 500.
- Unsupported browser: no mic button, no language button. Nothing else changes.
- Branch `feature-chat-voice` from `origin/main`. Commit trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Test command (all of these):
  `npx ng test --watch=false --browsers=ChromeHeadless --include='src/app/services/speech-input.service.spec.ts' --include='src/app/component/chat-panel/**/*.spec.ts'`
  - Full suite: the same without `--include`.

## Review Focus

1. **Several interim results, then a final.** The text box shows the earlier text plus the latest transcript, never repeated fragments. *Pinned by:* `interim results replace, not append` (Task 2).
2. **The member types while the mic is listening.** The next result would overwrite their typing, so the text box is read-only while listening. *Pinned by:* `textarea is readonly while listening` (Task 2).
3. **Recognition ends with no final result** (common on iPhone). The last interim text stays in the box. *Pinned by:* `end without final keeps interim text` (Task 2).
4. **`start()` throws** (`InvalidStateError` when already started, or a permissions quirk). The page shows the generic error line and doesn't break. *Pinned by:* `start throwing shows the generic error` (Task 2).
5. **The panel closes or the component is destroyed mid-listening.** The recogniser is stopped; the mic isn't left on. *Pinned by:* `closing the panel stops listening` and `destroy stops listening` (Task 2).

---

### Task 1: `SpeechInputService`

**Files:**
- Create: `src/app/services/speech-input.service.ts`
- Test: `src/app/services/speech-input.service.spec.ts`

**Interfaces:**
- Produces, in `speech-input.service.ts`:
  ```ts
  export type VoiceLang = 'en-US' | 'zh-CN';
  export type SpeechEvent =
    | { kind: 'text'; text: string; final: boolean }
    | { kind: 'error'; code: string };
  /** The browser's recogniser constructor, or null when unsupported. Default factory reads window.SpeechRecognition ?? window.webkitSpeechRecognition ?? null. */
  export const SPEECH_RECOGNITION = new InjectionToken<(new () => any) | null>('SPEECH_RECOGNITION');
  @Injectable({ providedIn: 'root' })
  export class SpeechInputService {
    readonly supported: boolean;
    /** Emits text and error events; completes when the recogniser ends. */
    start(lang: VoiceLang): Observable<SpeechEvent>;
    stop(): void;
    preferredLang(): VoiceLang;
    rememberLang(lang: VoiceLang): void;
  }
  ```
- The recogniser is configured with `lang`, `interimResults = true`, `continuous = false`, `maxAlternatives = 1`.
- A `text` event's `text` joins `event.results[i][0].transcript` for every result. `final` is the last result's `isFinal`.
- `onerror` → `{kind:'error', code: event.error}`. `onend` → complete.
- If `recogniser.start()` throws, emit `{kind:'error', code:'start-failed'}` and complete.

- [ ] **Step 1: Write the failing tests.** Use a `FakeRecognition` class: it records its settings, `start`/`stop` calls, and lets the test fire `onresult`/`onerror`/`onend`. Provide `SPEECH_RECOGNITION` with `FakeRecognition` or `null`. `it` blocks:
  - `supported is false when the browser has no recogniser` (token `null`) → `supported === false`.
  - `start configures and starts the recogniser`: `start('zh-CN')` → `lang === 'zh-CN'`, `interimResults === true`, `continuous === false`, `startCalls === 1`.
  - `results become text events`: fire results `[['你好', false]]` then `[['你好吗', true]]` → events `{kind:'text', text:'你好', final:false}`, `{kind:'text', text:'你好吗', final:true}`.
  - `multiple results are joined`: results `[['who is', true], [' leading', false]]` → `text === 'who is leading'`, `final === false`.
  - `errors are passed on`: `onerror({error:'not-allowed'})` → `{kind:'error', code:'not-allowed'}`.
  - `end completes the stream`: `onend()` → complete callback called.
  - `start throwing becomes start-failed`: fake `start` throws → `{kind:'error', code:'start-failed'}`, then complete.
  - `stop stops the recogniser`: after `start`, `stop()` → `stopCalls === 1`; `stop()` before any start does not throw.
  - `preferredLang uses the stored value`: `localStorage['pgc.chat.voiceLang'] = 'zh-CN'` → `'zh-CN'`.
  - `preferredLang falls back to the browser language`: nothing stored, `navigator.language` spied to `'zh-TW'` → `'zh-CN'`; `'en-GB'` → `'en-US'`.
  - `preferredLang ignores junk`: stored `'fr-FR'` → falls back to the browser rule.
  - `storage failures are ignored`: `localStorage.getItem` / `setItem` spied to throw → `preferredLang()` returns the browser rule and `rememberLang('zh-CN')` doesn't throw.
  - `rememberLang stores the choice` → `localStorage.getItem('pgc.chat.voiceLang') === 'zh-CN'`.
  - Clean `pgc.chat.voiceLang` in `afterEach`.
- [ ] **Step 2: Run the tests.** Use the Task 1 test command (`--include='src/app/services/speech-input.service.spec.ts'`). Expected: FAIL, compilation error (module not found).
- [ ] **Step 3: Implement `speech-input.service.ts`** per Interfaces. The default `SPEECH_RECOGNITION` factory is `providedIn: 'root'`.
- [ ] **Step 4: Run the tests.** Expected: all pass.
- [ ] **Step 5: Commit:** `feat(chat): SpeechInputService wraps browser speech recognition`.

### Task 2: Mic and language buttons in the chat panel

**Files:**
- Modify: `src/app/component/chat-panel/chat-panel.component.ts`, `.html`, `.css`
- Test: `src/app/component/chat-panel/chat-panel.component.spec.ts` (add to it; the 16 existing tests stay green)

**Interfaces:**
- Consumes: `SpeechInputService`, `VoiceLang`, `SpeechEvent` from Task 1.
- Produces, on the component:
  - `voiceLang: VoiceLang`;
  - `listening: boolean`;
  - `voiceError?: string`;
  - `toggleMic(): void`;
  - `toggleLang(): void`;
  - `ngOnDestroy(): void`.
- Template `data-test` hooks:
  - `voice-lang`: a `mat-button` whose text is `EN` or `中`, with `aria-label` "Voice language: English" or "Voice language: Chinese";
  - `mic`: a `mat-icon-button`, with `aria-pressed` equal to `listening` and `aria-label` "Speak your question" or "Stop listening";
  - `voice-error`: the error line;
  - `listening`: the hint.
- Order in `.chat-input`: textarea, `voice-lang`, `mic`, `send`.
- **Ruling (spec drew `[EN|中]`):** one small button that shows the current language and switches on tap, rather than a two-segment toggle. `MaterialModule` has no `MatButtonToggleModule`, and one button fits a phone row better. Cost if wrong: swap to a toggle group, about 20 lines.
- Behaviour:
  - On mic start, remember `base = draft.trim()`.
  - On each text event, set `draft = (base ? base + ' ' : '') + text`, cut to 500.
  - On `end`, `listening = false`, and `draft` keeps its current value.
  - Errors:

    | Error code | Effect |
    |---|---|
    | `not-allowed`, `service-not-allowed` | blocked message |
    | `no-speech`, `aborted` | none |
    | anything else, including `start-failed` | the "other failure" message |

  - Every mic tap clears `voiceError` first.

- [ ] **Step 1: Write the failing tests.** Provide a fake `SpeechInputService`:
  - `supported` is settable;
  - `start` returns a `Subject<SpeechEvent>` the test controls;
  - `stop`, `preferredLang` (returns `'en-US'`) and `rememberLang` are spies.

  `it` blocks:
  - `hides voice controls when unsupported`: no `[data-test=mic]`, no `[data-test=voice-lang]`.
  - `shows voice controls when supported`: both present; `voice-lang` text `EN`.
  - `language button switches and is remembered`: click → text `中`, `rememberLang` called with `'zh-CN'`; click again → `EN`, called with `'en-US'`.
  - `mic starts in the chosen language`: switch to 中, click mic → `start` called with `'zh-CN'`; `aria-pressed="true"`; `[data-test=listening]` text `listening…`.
  - `speech fills the draft`: emit `{text:'who is leading', final:true}` → textarea value `who is leading`.
  - `interim results replace, not append`: emit `who`, `who is`, `who is leading` (non-final) → draft `who is leading`.
  - `speech is added after typed text`: draft `Spring Cup:` before the mic, emit `who is leading` → `Spring Cup: who is leading`.
  - `spoken text is cut at 500`: emit 600 × `a` → draft length 500.
  - `never sends by itself`: final text, then the stream completes → `chat.ask` not called; `listening` false; draft kept.
  - `end without final keeps interim text`: emit interim `hello`, complete → draft `hello`.
  - `textarea is readonly while listening`: the `readonly` attribute is present while listening and absent after the end.
  - `second tap stops`: click mic twice → `stop` called once.
  - `mic disabled while an answer is pending`: `waiting = true` → mic button `disabled`.
  - `sending stops listening`: listening, then `send()` with text → `stop` called.
  - `closing the panel stops listening`: listening, then `ngOnChanges` with `open` false → `stop` called.
  - `destroy stops listening`: listening, then `fixture.destroy()` → `stop` called.
  - `blocked microphone explains itself`: error `not-allowed` → `[data-test=voice-error]` text equals the blocked message exactly.
  - `no-speech is quiet`: error `no-speech` → no `[data-test=voice-error]`.
  - `start throwing shows the generic error`: error `start-failed` → the "other failure" message exactly.
  - `next tap clears the error`: after an error, click mic → no `[data-test=voice-error]`.
- [ ] **Step 2: Run the tests.** Use the Task 2 command (the chat-panel include). Expected: the new tests FAIL (no `data-test=mic`, missing members); the old 16 still pass.
- [ ] **Step 3: Implement the component** per Interfaces and Behaviour.
  - Icons: `mic` idle, `stop` listening; listening colour `warn`.
  - CSS: `.voice-lang` with `min-width: 36px` and `padding: 0 6px`. The error and listening lines are `font-size: 12px` under the input row. No layout change for unsupported browsers.
- [ ] **Step 4: Run all the chat tests, then the full suite.** Expected: all pass, with no new console errors.
- [ ] **Step 5: Commit:** `feat(chat): speak a question in English or Mandarin`.

### Task 3: Build, try it, hand over

- [ ] **Step 1: Production build.** Run `npm run build > $SCRATCH/build.log 2>&1; echo $?`. Expected: `0`, with no new errors in the log. Warnings like NG8102 already existed.
- [ ] **Step 2: Local try** (owner, about 5 minutes). Run `npx ng serve` and open http://localhost:4200 in Chrome. The chat button needs a signed-in session, so run the local backend too (`mvn spring-boot:run -Dspring-boot.run.profiles=local` in PGCServer). The mic only fills the text box, so there's no need to send anything.
  - Speak English → text appears.
  - Switch to 中, speak Mandarin → simplified characters.
  - Deny the mic permission → the blocked message.
  - Expected: all three as described. Firefox shows no mic.
- [ ] **Step 3: Append a PROGRESS.md entry** to `PGCServer/PROGRESS.md` as STEP68: what changed, the tests, and the ruling. Commit and open a PR into `main` **when the owner asks**. Deploying is a separate request (pgc-deploy-aws).
