import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const esbuild = require(resolve("../../node_modules/esbuild"));

async function loadRegistry(t) {
  const dir = mkdtempSync(join(tmpdir(), "duka-i18n-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const outfile = join(dir, "registry.mjs");
  await esbuild.build({
    entryPoints: [resolve("src/i18n/registry.ts")],
    bundle: true,
    format: "esm",
    platform: "neutral",
    outfile,
  });
  return import(pathToFileURL(outfile).href);
}

test("all registered locales have complete, matching translation keys and metadata", async (t) => {
  const { LOCALE_REGISTRY, AVAILABLE_LOCALES, DEFAULT_FALLBACK_LOCALE } =
    await loadRegistry(t);
  assert.ok(AVAILABLE_LOCALES.length >= 2);
  assert.equal(DEFAULT_FALLBACK_LOCALE, "en");

  const baseKeys = Object.keys(
    LOCALE_REGISTRY[DEFAULT_FALLBACK_LOCALE].messages,
  ).sort();

  for (const [code, entry] of Object.entries(LOCALE_REGISTRY)) {
    assert.equal(entry.meta.code, code);
    assert.ok(entry.meta.nativeName.trim().length > 0);
    assert.ok(entry.meta.intlLocale.trim().length > 0);
    assert.ok(entry.meta.llmLanguageName.trim().length > 0);
    assert.ok(entry.meta.dir === "ltr" || entry.meta.dir === "rtl");

    const keys = Object.keys(entry.messages).sort();
    assert.deepEqual(
      keys,
      baseKeys,
      `Locale "${code}" must define the exact same keys as "${DEFAULT_FALLBACK_LOCALE}"`,
    );
    for (const key of keys) {
      assert.equal(typeof entry.messages[key], "string");
      assert.ok(
        entry.messages[key].length > 0,
        `Locale "${code}" key "${key}" must not be empty`,
      );
    }
  }
});

test("resolveSystemLocale matches exact tags, primary subtags, and falls back to en", async (t) => {
  const { resolveSystemLocale } = await loadRegistry(t);
  assert.equal(resolveSystemLocale(["de-DE"]), "de");
  assert.equal(resolveSystemLocale(["de-AT", "en-US"]), "de");
  assert.equal(resolveSystemLocale(["de"]), "de");
  assert.equal(resolveSystemLocale(["en-GB"]), "en");
  assert.equal(resolveSystemLocale(["en-US", "de-DE"]), "en");
  assert.equal(resolveSystemLocale(["fr-FR", "de-CH"]), "de");
  assert.equal(resolveSystemLocale(["ja-JP", "es-ES"]), "en");
  assert.equal(resolveSystemLocale([]), "en");
});

test("formatMessage and localizeHostStatus interpolate and localize properly", async (t) => {
  const { formatMessage, localizeHostStatus } = await loadRegistry(t);
  assert.equal(
    formatMessage("Version {version} of “{name}”", { version: 3, name: "Home" }),
    "Version 3 of “Home”",
  );
  assert.equal(
    formatMessage("Hello {missing}", {}),
    "Hello {missing}",
  );
  assert.equal(
    localizeHostStatus("Kontext wird vorbereitet …", "en"),
    "Preparing context…",
  );
  assert.equal(
    localizeHostStatus("Kontext wird vorbereitet …", "de"),
    "Kontext wird vorbereitet …",
  );
  assert.equal(
    localizeHostStatus("Entwurf wird visuell geprüft (V2) …", "en"),
    "Visually reviewing draft (V2)…",
  );
  assert.equal(
    localizeHostStatus("Version 3 wird gerendert …", "en"),
    "Rendering version 3…",
  );
  assert.equal(
    localizeHostStatus("Claude Code erstellt den Entwurf …", "en"),
    "Claude Code is creating the draft…",
  );
  assert.equal(
    localizeHostStatus("Codex denkt nach …", "en"),
    "Codex is thinking…",
  );
  assert.equal(
    localizeHostStatus("Abgebrochen.", "en"),
    "Cancelled.",
  );
  assert.equal(
    localizeHostStatus("Erstelle 3 Varianten …", "en"),
    "Creating 3 variants…",
  );
  assert.equal(
    localizeHostStatus("Erstelle 3 Varianten …", "de"),
    "Erstelle 3 Varianten …",
  );
});
