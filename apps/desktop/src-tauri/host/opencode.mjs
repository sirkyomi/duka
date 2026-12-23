import { session } from "./acp.mjs";
const adapter = {
  name: "OpenCode",
  identity: "OpenCode",
  command: "opencode",
  args: ["acp"],
  get binary() {
    return process.env.DUKA_OPENCODE;
  },
  environment: () => ({
    OPENCODE_API_KEY: process.env.OPENCODE_API_KEY,
    OPENCODE_CONFIG_CONTENT: JSON.stringify({
      permission: { "*": "deny" },
      share: "disabled",
      // Disposable turns have no title to display. Avoid a second model request.
      agents: { title: { disabled: true } },
    }),
  }),
  async configure(session, input, rpc) {
    const { sessionId } = session;
    const option = session.configOptions?.find(
      (opt) => opt.category === "model",
    );
    if (!sessionId || !option) throw Error("Keine Modellauswahl über ACP.");
    const models = option.options
      .flatMap((o) => o.options ?? [o])
      .filter((o) => typeof o.value === "string")
      .map((o) => ({
        id: o.value,
        name: o.name || o.value,
        efforts: ["auto"],
        standard: "auto",
        preferred: o.value === option.currentValue,
      }));
    if (!input) return models;
    if (!models.some((m) => m.id === input.model) || input.effort !== "auto")
      throw Error("OpenCode-Modell nicht verfügbar.");
    const configured = await rpc("session/set_config_option", {
      sessionId,
      configId: option.id,
      value: input.model,
    });
    if (
      !configured.configOptions.some(
        (o) => o.id === option.id && o.currentValue === input.model,
      )
    )
      throw Error("Modellwechsel nicht bestätigt.");
  },
};
export const models = (signal) => session(adapter, null, () => {}, signal);
export const generate = (input, progress, signal) =>
  session(adapter, input, progress, signal);
