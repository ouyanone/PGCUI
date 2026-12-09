# Chat voice input — short design

Date: 2026-11-19. Owner: Yan Ou. Status: for owner approval.

## Intent

Members can **speak** a question to the club assistant instead of typing it. The answer stays **text**, as today. This is a first step; spoken answers may come later.

## Owner's decisions

- Voice in, text out (2026-11-19).
- One language per question: **English** or **Mandarin**, never mixed in one sentence. Chinese text in **simplified characters**.
- **Approach A:** the browser's built-in speech recognition (Web Speech API). No server change, no cost.

## Approaches considered

| | How | Trade-off | |
|---|---|---|---|
| **A** | Browser speech recognition, `en-US` / `zh-CN` | Free; no server work; text shows while speaking. No Firefox. Audio goes to Google (Chrome) or Apple (Safari), never to our server. | **chosen** |
| B | Record audio, send it to a cloud speech service | Every browser. About 1–3 ¢/min, an upload endpoint, a key, limits, 1–3 s wait. | possible later, for Firefox |
| C | Speech model inside the page | 40–150 MB download, slow on phones. | dropped |

## Design

- **Where:** the chat panel only (`chat-panel.component.*`), so it serves both bots (J and S). The bots, the server and the prompt are untouched. The prompt already says "Reply in the language of the question" (`ChatPrompt.java:43`), so Chinese questions get Chinese answers.
- **Controls** in the input row, left to right: textarea, language switch `EN | 中`, mic button, Send.
  - **Mic button.** Tap it to start; it turns red ("listening…") while listening. Tap again to stop. It also stops by itself after a pause.
  - **The words go into the text box** as you speak. Interim text is shown live and replaced by the final text. If the box already had text, the speech is added after it with a space.
  - **No auto-send.** The member checks the text (names especially) and presses Send or Enter as now.
  - **Language switch.** `en-US` or `zh-CN`. It's remembered in `localStorage` (`pgc.chat.voiceLang`, read and write wrapped in try/catch). The first time, it starts from `navigator.language`: `zh*` → `zh-CN`, otherwise `en-US`.
- **When there's no support** (no `SpeechRecognition` / `webkitSpeechRecognition`, for example Firefox): the switch and the mic are hidden. Typing is unchanged.
- **Disabled and stopping:**
  - The mic is disabled while an answer is pending.
  - Listening stops on Send and when the panel closes.
  - The 500-character limit still applies to spoken text: it's cut at 500.
- **Errors**, shown as one short line under the input that clears on the next tap:

  | Error | Message |
  |---|---|
  | `not-allowed` / `service-not-allowed` | "Microphone access is blocked. Allow it in your browser settings, or type your question." |
  | `no-speech` | stop quietly |
  | `network`, anything else | "Voice input isn't available right now. Please type your question." |

- **Code shape:** a small `SpeechInputService` wraps the browser API (`supported`, `start(lang)` returning the text as it changes, `stop()`). The component uses it, and the tests replace it with a fake.

## Non-goals

- Spoken answers.
- Firefox support.
- Mixed-language questions.
- Cantonese or traditional characters.
- Sending automatically when you stop talking.
- Storing or sending audio to our server.

## Anti-goals

- A misheard question sent without the member seeing it.
- The typing experience changing for anyone.
- A mic that silently does nothing: unsupported means hidden, and failures say so.

## Constraints

- Angular 16 + Angular Material 16.
- Tests: Jasmine/Karma. The browser API is faked; no real microphone in tests.
- The site is HTTPS, which the microphone requires.
- Work in PGCUI on a new branch `feature-chat-voice` from `origin/main`. Deployed with the usual pgc-deploy-aws flow.

## Left to the builder

Icons (`mic` / `mic_off` / `graphic_eq`), exact CSS, and the internal event wiring.
