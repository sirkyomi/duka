import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  closeSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { execFileSync, spawn } from "node:child_process";
import { join } from "node:path";
import { resolveCodexBinary } from "./cli.mjs";
// Native platform packages from the @openai/codex npm lock. Update as a unit.
const pins = {
  "darwin-arm64":
    "sha512-JOzMa/uSwC1HH4qnyNtWF9Mr5cwjF1ZEyC+JlahIja13aBw8K1rEKdSJhYSUddG2aprUwlaIPHAtjs8QSQjnMg==",
  "darwin-x64":
    "sha512-k0UcN5+YNcOD7MsRSP8mhhKRid82/rRrsIRgEmxRv2rm6pek7rOQVFe7uwWyCLpQPQt+H2xpKC+u1oYSHaNSkQ==",
  "linux-arm64":
    "sha512-lC8ru79BqsM45MgS5GD7oRYKucRp7KrKrSPkk9WMecOZPJ2M9HQc/RAHn7kujvevS5UDQG1d+eBAExAvL9jTzg==",
  "linux-x64":
    "sha512-4+3scHuHLyLkwveuIEifTvBeNJq+P66Y1S/e/b6DhJ07egobs0yjfLqDt4eLgrKHqGjjZOZGPC7D6ExlGWBMqA==",
  "win32-arm64":
    "sha512-qD1noukqopmXQG7PXztLkEGFQGVZGck+AsR5wOgyzHL3nmSHzTkD58IEh1eFwHCOuj4fYcTdLDno6lqc1d51hQ==",
  "win32-x64":
    "sha512-+5PWoSzczP4pq5IiBTSSyQme0kbpYBRYqKbpZ8lxkH3InEa93WlHhYEAJ/yWem1zE2/YboHeF4hgoSC8Aj+mdg==",
};
const target = process.platform + "-" + process.arch;
const version = "0.179.0";
const name = process.platform === "win32" ? "codex.exe" : "codex";
const directory = (shared) =>
  join(shared, "agents", "codex-" + version + "-" + target);
export function canProvision() {
  return Object.hasOwn(pins, target);
}
export function managedBinaryPath(shared) {
  if (!shared) return null;
  const p = join(directory(shared), name);
  return existsSync(p) ? p : null;
}
export function useInstalled(shared) {
  if (!shared || process.env.DUKA_CODEX) return;
  const path = join(directory(shared), name);
  if (!existsSync(path)) return;
  const { command, prefix } = resolveCodexBinary();
  try {
    execFileSync(command, [...prefix, "--version"], {
      timeout: 5000,
      stdio: "ignore",
      windowsHide: true,
    });
  } catch {
    process.env.DUKA_CODEX = path;
  }
}
export async function provision(shared, progress, signal) {
  if (!Object.hasOwn(pins, target))
    throw Error("Für dieses System ist kein Codex-Paket hinterlegt.");
  const dest = directory(shared);
  if (existsSync(join(dest, name))) return;
  progress("Codex wird von npm geladen …");
  const url =
    "https://registry.npmjs.org/@openai/codex/-/codex-" +
    version +
    "-" +
    target +
    ".tgz";
  const response = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.any([signal, AbortSignal.timeout(180000)]),
  });
  if (!response.ok) throw Error("Codex-Download fehlgeschlagen.");
  const archive = Buffer.from(await response.arrayBuffer());
  if (
    "sha512-" + createHash("sha512").update(archive).digest("base64") !==
    pins[target]
  )
    throw Error("Codex-Prüfsumme stimmt nicht überein.");
  signal.throwIfAborted();
  const parent = join(shared, "agents");
  mkdirSync(parent, { recursive: true });
  const tmp = mkdtempSync(join(parent, ".codex-"));
  try {
    const arch = process.arch === "x64" ? "x86_64" : "aarch64";
    const triple =
      arch +
      {
        linux: "-unknown-linux-musl",
        darwin: "-apple-darwin",
        win32: "-pc-windows-msvc",
      }[process.platform];
    const binary = join(tmp, name);
    const fd = openSync(binary, "wx", 0o700);
    try {
      execFileSync(
        "tar",
        ["-xzOf", "-", "package/vendor/" + triple + "/bin/" + name],
        {
          input: archive,
          stdio: ["pipe", fd, "pipe"],
          windowsHide: true,
          timeout: 120000,
        },
      );
    } finally {
      closeSync(fd);
    }
    if (
      !execFileSync(binary, ["--version"], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
        timeout: 10000,
        windowsHide: true,
      })
        .trim()
        .endsWith(" " + version)
    )
      throw Error("Codex-Version nicht bestätigt.");
    writeFileSync(join(tmp, "source.txt"), url + "\n" + pins[target] + "\n");
    signal.throwIfAborted();
    renameSync(tmp, dest);
  } finally {
    rmSync(tmp, { force: true, recursive: true });
  }
}
export async function login(progress, signal) {
  signal.throwIfAborted();
  progress("Codex-Anmeldung im Browser abschließen …");
  const { command, prefix } = resolveCodexBinary();
  const child = spawn(command, [...prefix, "login"], {
    stdio: "ignore",
    windowsHide: true,
    signal,
    timeout: 180000,
  });
  await new Promise((resolve, reject) => {
    child.once("error", () =>
      reject(Error("Codex-Anmeldung nicht verfügbar.")),
    );
    child.once("close", (code) =>
      code === 0
        ? resolve()
        : reject(Error("Codex-Anmeldung wurde nicht abgeschlossen.")),
    );
  });
}
