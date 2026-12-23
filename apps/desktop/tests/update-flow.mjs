import { generateKeyPairSync, sign } from "node:crypto";
import {
  appendFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
import { dispatch } from "../src-tauri/host/workspace.mjs";
import { prepare, seal } from "../prepare-update.mjs";

// A disposable install and ephemeral signing identity. No profile or network.
const root = mkdtempSync(join(tmpdir(), "duka-update-"));
try {
  const source = resolve("src-tauri/seed"),
    seed = join(root, "seed"),
    folder = join(root, "project"),
    shared = join(root, "shared");
  for (const dir of [seed, folder, shared]) mkdirSync(dir);
  delete process.env.DUKA_ENGINE_DIR;
  delete process.env.DUKA_SKILL_DIR;
  process.env.HOME = process.env.USERPROFILE = root;
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const pem = publicKey.export({ format: "pem", type: "spki" });
  cpSync(source, seed, { recursive: true });
  writeFileSync(join(seed, "release-public.pem"), pem);
  const revision = readFileSync(join(source, "revision"), "utf8").trim();
  writeFileSync(join(seed, "revision"), revision);
  const base = join(shared, "releases", revision);
  cpSync(seed, base, { recursive: true });
  const skillSource = join(root, "skill-update");
  const update = (kind) => {
    const out = join(shared, "updates");
    const dir = prepare(kind, 1, out, kind === "skill" ? skillSource : source);
    const bytes = readFileSync(join(dir, "manifest.json"));
    seal(dir, sign(null, bytes, privateKey), pem);
    const target = join(out, kind);
    renameSync(dir, target);
    return join(target, JSON.parse(bytes).digest);
  };
  const ask = (action, data = {}, generate) =>
    dispatch(
      { folder, shared, action, data },
      seed,
      () => {},
      new AbortController().signal,
      { generate },
    );
  const { id } = await ask("create");
  const launcher = () =>
    readFileSync(
      join(shared, "bin", process.platform === "win32" ? "duka.cmd" : "duka"),
      "utf8",
    );
  const initial = launcher();
  const runtime = update("engine");
  assert.equal((await ask("open")).componentWarning, "");
  assert.notEqual(launcher(), initial);
  assert.ok(existsSync(join(runtime, "..", "accepted.json")));
  cpSync(join(source, "skill"), join(skillSource, "skill"), {
    recursive: true,
  });
  appendFileSync(
    join(skillSource, "skill", "SKILL.md"),
    "\nDUKA_SKILL_TEST_MARKER\n",
  );
  const skill = update("skill");
  const first = await ask(
    "generate",
    { id, revision: 0, prompt: "Start" },
    async ({ prompt }) => {
      assert.match(prompt, /DUKA_SKILL_TEST_MARKER/);
      return JSON.parse(readFileSync("../../engine/tests/dashboard.json"));
    },
  );
  assert.equal(first.revision, 1);
  assert.ok(existsSync(join(skill, "..", "accepted.json")));
  appendFileSync(
    join(runtime, "duka.mjs"),
    "\nthrow Error('must never execute');",
  );
  const recovered = await ask("open");
  assert.match(recovered.componentWarning, /Engine/);
  assert.doesNotMatch(recovered.componentWarning, /Skill/);
  assert.equal(launcher(), initial);
  assert.equal(recovered.preview.png, first.preview.png);
  appendFileSync(join(skill, "SKILL.md"), "changed");
  const fallback = await ask("open");
  assert.match(fallback.componentWarning, /Skill/);
  assert.equal(fallback.revision, 1);
  assert.deepEqual(fallback.history, first.history);
  console.log(
    "Independent signed engine and skill updates, CLI switch and recovery OK",
  );
} finally {
  rmSync(root, { recursive: true, force: true, maxRetries: 5 });
}
