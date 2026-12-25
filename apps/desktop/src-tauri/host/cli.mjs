import { spawn } from "node:child_process";
import { accessSync, constants, existsSync, statSync } from "node:fs";
import { delimiter, dirname, join } from "node:path";

const PROFILE_KEYS = [
  "PATH",
  "PATHEXT",
  "SystemRoot",
  "ComSpec",
  "ProgramData",
  "TEMP",
  "TMP",
  "TMPDIR",
  "LANG",
  "LC_ALL",
  "HOME",
  "USERPROFILE",
  "HOMEDRIVE",
  "HOMEPATH",
  "APPDATA",
  "LOCALAPPDATA",
  "XDG_CONFIG_HOME",
  "XDG_DATA_HOME",
  "XDG_CACHE_HOME",
  "XDG_STATE_HOME",
  "CLAUDE_CONFIG_DIR",
  "DBUS_SESSION_BUS_ADDRESS",
  "GNOME_KEYRING_CONTROL",
  "SSH_AUTH_SOCK",
];

function isFile(path) {
  try {
    return existsSync(path) && statSync(path).isFile();
  } catch {
    return false;
  }
}

function isExecutable(path) {
  try {
    accessSync(path, constants.X_OK);
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

export function findOnPath(names, envPath = process.env.PATH) {
  const candidates = Array.isArray(names) ? names : [names];
  const dirs = (envPath ?? "")
    .split(delimiter)
    .map((entry) => entry.trim().replace(/^"+|"+$/g, ""))
    .filter(Boolean);
  if (process.platform === "win32") {
    for (const name of candidates) {
      for (const ext of [".exe", ".cmd"]) {
        const suffix = name.toLowerCase().endsWith(ext) ? "" : ext;
        for (const dir of dirs) {
          const full = join(dir, name + suffix);
          if (isFile(full)) return full;
        }
      }
    }
    return null;
  }
  for (const name of candidates) {
    for (const dir of dirs) {
      const full = join(dir, name);
      if (isExecutable(full)) return full;
    }
  }
  return null;
}

export function resolveCodexBinary() {
  if (process.env.DUKA_CODEX)
    return { command: process.env.DUKA_CODEX, prefix: [] };
  if (process.platform === "win32") {
    const found = findOnPath(["codex"]);
    if (found) {
      if (/\.exe$/i.test(found)) return { command: found, prefix: [] };
      if (/\.cmd$/i.test(found)) {
        const dir = dirname(found);
        const arch = process.arch === "arm64" ? "arm64" : "x64";
        const triple =
          (arch === "arm64" ? "aarch64" : "x86_64") + "-pc-windows-msvc";
        const pkg = "codex-win32-" + arch;
        const exes = [
          join(
            dir,
            "node_modules",
            "@openai",
            "codex",
            "node_modules",
            "@openai",
            pkg,
            "vendor",
            triple,
            "bin",
            "codex.exe",
          ),
          join(
            dir,
            "node_modules",
            "@openai",
            pkg,
            "vendor",
            triple,
            "bin",
            "codex.exe",
          ),
          join(
            dir,
            "node_modules",
            "@openai",
            "codex",
            "vendor",
            triple,
            "bin",
            "codex.exe",
          ),
        ];
        const exe = exes.find(isFile);
        if (exe) return { command: exe, prefix: [] };
        const codexJs = join(
          dir,
          "node_modules",
          "@openai",
          "codex",
          "bin",
          "codex.js",
        );
        if (isFile(codexJs))
          return { command: process.execPath, prefix: [codexJs] };
      }
    }
  }
  return { command: "codex", prefix: [] };
}

function quoteCmdArg(value) {
  return '"' + String(value).replace(/"/g, '""') + '"';
}

export function spawnSpec(command, args = []) {
  if (process.platform === "win32" && /\.(cmd|bat)$/i.test(command)) {
    for (const token of [command, ...args]) {
      if (/[\r\n]/.test(String(token)))
        throw Error("Ungültiges Befehlsargument.");
    }
    const line = [command, ...args].map(quoteCmdArg).join(" ");
    return {
      command: process.env.ComSpec || "cmd.exe",
      args: ["/d", "/s", "/c", '"' + line + '"'],
      options: { windowsVerbatimArguments: true },
    };
  }
  return { command, args, options: {} };
}

export function profileEnv(extra = {}) {
  const env = {};
  for (const key of PROFILE_KEYS) {
    if (process.env[key] !== undefined) env[key] = process.env[key];
  }
  for (const [key, value] of Object.entries(extra)) {
    if (value !== undefined) env[key] = value;
  }
  return env;
}

export function killProcessTree(child) {
  if (!child) return;
  if (
    process.platform === "win32" &&
    Number.isInteger(child.pid) &&
    child.pid > 0
  ) {
    const taskkill = join(
      process.env.SystemRoot || "C:\\Windows",
      "System32",
      "taskkill.exe",
    );
    const fallback = () => {
      try {
        child.kill("SIGKILL");
      } catch {}
    };
    try {
      const killer = spawn(taskkill, ["/T", "/F", "/PID", String(child.pid)], {
        stdio: "ignore",
        windowsHide: true,
      });
      killer.once("error", fallback);
      killer.once("close", (code) => {
        if (code !== 0) fallback();
      });
      return;
    } catch {
      fallback();
      return;
    }
  }
  try {
    child.kill("SIGKILL");
  } catch {}
}
