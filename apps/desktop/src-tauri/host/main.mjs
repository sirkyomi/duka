import { createInterface } from "node:readline";
import { resolve } from "node:path";
import { dispatch } from "./workspace.mjs";
const lines = createInterface({ input: process.stdin });
const stop = new AbortController();
const send = (data) => console.log(JSON.stringify(data));
lines.once("line", async (line) => {
  lines.on("line", () => stop.abort());
  lines.on("close", () => stop.abort());
  try {
    const request = JSON.parse(line);
    if (request.data?.provider !== "Claude Code")
      delete process.env.ANTHROPIC_API_KEY;
    if (request.data?.provider !== "OpenCode")
      delete process.env.OPENCODE_API_KEY;
    if (
      request.data?.provider !== "Google" ||
      !["models", "generate"].includes(request.action)
    )
      delete process.env.GEMINI_API_KEY;
    const result = await dispatch(
      request,
      resolve("seed"),
      (progress) => send({ progress }),
      stop.signal,
    );
    send({ result });
  } catch (e) {
    send({ error: stop.signal.aborted ? "Abgebrochen." : e.message });
  } finally {
    lines.close();
    process.stdin.destroy();
  }
});
