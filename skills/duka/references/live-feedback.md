# Live Preview & Browser Feedback

Use this reference only when starting or managing the local live preview server or handling browser feedback events.

## Start or reuse the live server (non-blocking)

1. Check `.duka/live/session.json`. If it exists and its `url` (`http://127.0.0.1:<port>/api/state`) responds cleanly for this project, reuse that running server.
2. Otherwise launch the engine's internal `live` subcommand detached in the background with `--port 0` so multiple projects never collide on port `4173` and macOS works without `setsid`:
   - Linux/macOS:
     ```sh
     mkdir -p .duka/live && if command -v setsid >/dev/null 2>&1; then setsid nohup "<engine>" live --port 0 </dev/null >.duka/live/server.log 2>&1 & else nohup "<engine>" live --port 0 </dev/null >.duka/live/server.log 2>&1 & fi
     ```
   - Windows (PowerShell):
     ```powershell
     Start-Process -FilePath "<engine>" -ArgumentList "live","--port","0" -WindowStyle Hidden
     ```
3. Poll `.duka/live/session.json` briefly (up to a few seconds) and confirm the reported `http://127.0.0.1:<port>` URL responds.

## Attach the live return channel

Start `"<engine>" live-wait` using your client's native non-blocking background command runner (for example `run_in_background: true` in Claude Code) or streaming watcher (with `--stream` if your client has a streaming monitor tool). `live-wait` connects to `.duka/live/session.json`, enables **Send to agent** in the start form or feedback panel, automatically sends `POST /api/agent/ack` as soon as the user clicks **Send to agent**, prints the JSON feedback request to stdout, and exits cleanly so your client wakes you up. Never block the turn waiting for it, and never poll in a loop.

## Handle `feedback` and `feedback-answer` events

When a background `live-wait` exits with `event: "feedback"` or `"feedback-answer"`:

- Read `request` (or `structuredRequest`, plus `answer` and `request.qaHistory` on `"feedback-answer"`).
- For `request.kind: "create"`, run the new-screen design workflow with the supplied prompt and use `request.screenId` as the first screen’s key in `edit`. In copy-for-chat mode the structured text includes the same key. The first valid saved draft opens the canvas and clears the request automatically. Use `live-ask` if needed and reattach `live-wait` when done.
- Read `request.prompt` as one message. Resolve its inline `@` references by matching them to each entry's `mention` in `request.targets`. Each target identifies an element (`nodeId`) or a drawn bounding box (`targetRegion: { x, y, width, height }` with optional `nodeIds` hints and `sketches`). Older requests can carry a `note` per target or a single target at the top level. Use a drawn region's bounds as the authoritative area.
- **If you need clarification before editing** (for example a missing logo asset or ambiguous wording): do **not** leave the browser stuck on `Generating...` and ask only in chat. Call `"<engine>" live-ask -` via JSON on stdin with `{"requestId":"...","message":"...","questions":[{"id":"logo","label":"Logo","prompt":"...","options":["..."]}]}` (or a single `{"requestId":"...","question":"..."}`). This switches the browser panel to **Needs input** so the user can reply directly in the web view. Do not call `live-complete` yet. Immediately start the next background `"<engine>" live-wait` (so you wake up on `event: "feedback-answer"`), and keep your chat note brief in case they prefer replying there (if they reply in chat, a normal `edit` or `live-complete` still resolves the open request).
- **When ready to edit an existing screen:** Inspect and update the target screen with `edit`.
  - If `request.variants` is greater than `1` (between `2` and `4`), pass the candidate `.duka` variants (`[{"id":"v1","summary":"...","document":{...}}, ...]`, or `version` / `.duka`-scoped `path`) in `"<engine>" live-complete -` via `{"requestId":"...","summary":"...","variants":[...]}` instead of expecting a single disk edit to end the request; temporary variants live only under `.duka/live/variants/` and are cleaned up on Accept or Discard. If only `1` variant is delivered, the browser falls back to normal single-variant review.
  - For `variants: 1`, optionally call `"<engine>" live-complete -` with `{"requestId":"...","summary":"..."}` (passing user text in JSON on stdin).
  - Reply with a brief summary, and immediately launch the next background `"<engine>" live-wait` so the user can send follow-up changes.
- **Timeouts / closed:** If `event` is `"timeout"` or `"closed"`, stop quietly without retrying in a loop.
- **Clients without background commands:** The browser switches the button to **Copy for chat**. Keep the live server running so pasting a single-variant request into chat triggers automatic review reload on disk edit; requests with `Variants: 2`–`4` include the `Request ID` and must still be completed with `"<engine>" live-complete -` (a plain disk edit will not enter review).
