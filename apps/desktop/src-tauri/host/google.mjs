import { session } from "./acp.mjs";

function safeMode(options) {
  if (options?.find((o) => o.category === "mode")?.currentValue !== "default")
    throw Error("Antigravity erlaubt keinen bestätigten Standardmodus.");
}

const adapter = {
  name: "Google",
  validateMode: safeMode,
  identity: "Antigravity ACP Server",
  command: "antigravity",
  args: [
    "acp",
    "--disable-telemetry",
    "--sandbox",
    "--app-data-dir",
    "duka-google",
  ],
  get binary() {
    return process.env.DUKA_ANTIGRAVITY;
  },
  check() {
    if (!process.env.GEMINI_API_KEY?.trim())
      throw Error(
        "Google benötigt Antigravity CLI und GEMINI_API_KEY für die Gemini API.",
      );
  },
  environment: (cwd) => ({
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    TMP: cwd,
    TEMP: cwd,
    TMPDIR: cwd,
  }),
  async authenticate(info, rpc) {
    if (!info.authMethods?.some((m) => m.id === "gemini-api-key"))
      throw Error("Antigravity unterstützt keinen Gemini-API-Schlüssel.");
    await rpc("authenticate", { methodId: "gemini-api-key" });
  },
  async configure({ sessionId, configOptions, models }, input, rpc) {
    safeMode(configOptions);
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
      safeMode(next);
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
