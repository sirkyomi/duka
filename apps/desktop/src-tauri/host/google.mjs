import { spawn } from "node:child_process";
import { isAbsolute } from "node:path";
import { findOnPath, profileEnv, spawnSpec } from "./cli.mjs";
import { session } from "./acp.mjs";

const hasApiKey = () => Boolean(process.env.GEMINI_API_KEY?.trim());

function safeMode(options) {
  if (options?.find((o) => o.category === "mode")?.currentValue !== "default")
    throw Error("Antigravity erlaubt keinen bestätigten Standardmodus.");
}

const adapter = {
  name: "Google",
  validateMode: safeMode,
  identity: "Antigravity ACP Server",
  command: "agy",
  commands: ["agy", "antigravity"],
  commandLabel: "Antigravity (agy / antigravity)",
  isolateProfile: () => hasApiKey(),
  args: (input) => {
    const base = ["acp", "--disable-telemetry"];
    if (input?.fullAccess !== true) base.push("--sandbox");
    if (hasApiKey()) base.push("--app-data-dir", "duka-google");
    return base;
  },
  get binary() {
    return process.env.DUKA_ANTIGRAVITY;
  },
  authError:
    "Bitte zuerst bei Google anmelden (agy acp --login) oder GEMINI_API_KEY setzen.",
  environment: (cwd) =>
    hasApiKey()
      ? {
          GEMINI_API_KEY: process.env.GEMINI_API_KEY,
          TMP: cwd,
          TEMP: cwd,
          TMPDIR: cwd,
        }
      : { TMP: cwd, TEMP: cwd, TMPDIR: cwd },
  async authenticate(info, rpc) {
    if (!hasApiKey()) return;
    if (!info.authMethods?.some((m) => m.id === "gemini-api-key"))
      throw Error("Antigravity unterstützt keinen Gemini-API-Schlüssel.");
    await rpc("authenticate", { methodId: "gemini-api-key" });
  },
  async configure({ sessionId, configOptions, models }, input, rpc) {
    if (input?.fullAccess !== true) safeMode(configOptions);
    const option = configOptions.find((o) => o.category === "model");
    const thought = configOptions.find((o) => o.category === "thought_level");
    const choices = (option?.options ?? []).flatMap(({ value: id, name }) => {
      if (typeof id !== "string" || !id.startsWith("gemini-")) return [];
      const efforts = ["low", "medium", "high", "xhigh"].filter((e) =>
        models?.availableModels?.some((m) => m.modelId === id + "-" + e),
      );
      if (!efforts.length) return [];
      const preferred = id === option.currentValue;
      return [
        {
          id,
          name: name || id,
          preferred,
          efforts,
          standard:
            preferred && efforts.includes(thought?.currentValue)
              ? thought.currentValue
              : efforts.includes("medium")
                ? "medium"
                : efforts[0],
        },
      ];
    });
    if (!choices.length)
      throw Error("Keine kompatiblen Gemini-Modelle in Antigravity.");
    if (!input) return choices;
    if (
      !choices.find((m) => m.id === input.model)?.efforts.includes(input.effort)
    )
      throw Error("Gemini-Modell oder Denkaufwand nicht verfügbar.");
    const set = async (configId, value) => {
      const { configOptions: next } = await rpc("session/set_config_option", {
        sessionId,
        configId,
        value,
      });
      if (input?.fullAccess !== true) safeMode(next);
      if (
        !next.some((o) => o.id === configId && o.currentValue === value) ||
        !next.some((o) => o.id === option.id && o.currentValue === input.model)
      )
        throw Error("Google hat die Modellauswahl nicht bestätigt.");
      return next;
    };
    const next = await set(option.id, input.model);
    const level = next.find((o) => o.category === "thought_level");
    if (!level?.options?.some((o) => o.value === input.effort))
      throw Error("Google unterstützt diesen Denkaufwand nicht.");
    await set(level.id, input.effort);
  },
};
export const models = (signal) => session(adapter, null, () => {}, signal);
export const generate = (input, progress, signal) =>
  session(adapter, input, progress, signal);

export async function login(progress, signal) {
  signal.throwIfAborted();
  const custom = process.env.DUKA_ANTIGRAVITY;
  if (custom && !isAbsolute(custom))
    throw Error("Absoluten Google-Pfad angeben.");
  const exe = custom || findOnPath(["agy", "antigravity"]) || "agy";
  const spec = spawnSpec(exe, ["acp", "--login"]);
  progress("Google-Anmeldung im Browser abschließen …");
  const child = spawn(spec.command, spec.args, {
    env: profileEnv(),
    stdio: "ignore",
    windowsHide: true,
    signal,
    timeout: 180000,
    ...spec.options,
  });
  await new Promise((resolve, reject) => {
    child.once("error", () =>
      reject(Error("Google-Anmeldung nicht verfügbar.")),
    );
    child.once("close", (code) =>
      code === 0
        ? resolve()
        : reject(Error("Google-Anmeldung wurde nicht abgeschlossen.")),
    );
  });
}
