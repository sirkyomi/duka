// Create a detached signing request. The private key never enters Duka.
import {
  cpSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  existsSync,
  renameSync,
  mkdtempSync,
  rmSync,
  realpathSync,
} from "node:fs";
import { resolve, join, relative, isAbsolute, sep } from "node:path";
import { createPublicKey, verify } from "node:crypto";
import { pathToFileURL } from "node:url";
import { inventory } from "./src-tauri/host/releases.mjs";

function manifest(kind, sequence, digest) {
  if (
    !["skill", "engine"].includes(kind) ||
    !Number.isSafeInteger(sequence) ||
    sequence < 1
  )
    throw Error("Expected skill or engine and a positive sequence");
  return JSON.stringify({
    kind,
    protocol: 1,
    sequence,
    target: kind === "skill" ? "any" : process.platform + "-" + process.arch,
    digest,
  });
}
export function prepare(
  kind,
  sequence,
  output,
  seed = resolve("src-tauri/seed"),
) {
  manifest(kind, sequence, "");
  const source = realpathSync(kind === "skill" ? join(seed, "skill") : seed);
  const names =
    kind === "skill"
      ? ["SKILL.md", "references"]
      : [
          "duka.mjs",
          process.platform === "win32" ? "node.exe" : "node",
          "node_modules",
          "licenses",
        ];
  mkdirSync(output, { recursive: true });
  const path = relative(source, realpathSync(output));
  if (!isAbsolute(path) && path !== ".." && !path.startsWith(".." + sep))
    throw Error("Output inside source");
  const temp = mkdtempSync(join(output, ".prepare-"));
  try {
    const payload = join(temp, "payload");
    mkdirSync(payload);
    for (const name of names)
      cpSync(join(source, name), join(payload, name), {
        recursive: true,
        verbatimSymlinks: true,
      });
    const digest = inventory(payload);
    const text = manifest(kind, sequence, digest);
    renameSync(payload, join(temp, digest));
    writeFileSync(join(temp, "manifest.json"), text, { flag: "wx" });
    const destination = join(output, kind + "-" + sequence);
    if (existsSync(destination)) throw Error("Destination exists");
    renameSync(temp, destination);
    return destination;
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}
export function seal(dir, signature, publicPem) {
  const text = readFileSync(join(dir, "manifest.json"), "utf8");
  const key = createPublicKey(publicPem);
  if (
    key.asymmetricKeyType !== "ed25519" ||
    !verify(null, Buffer.from(text), key, signature)
  )
    throw Error("Invalid signature");
  const { kind, sequence, digest } = JSON.parse(text);
  if (
    !/^[a-f0-9]{64}$/.test(digest) ||
    manifest(kind, sequence, digest) !== text ||
    inventory(join(dir, digest)) !== digest
  )
    throw Error("Invalid package");
  writeFileSync(
    join(dir, "next.json"),
    JSON.stringify({ manifest: text, signature: signature.toString("base64") }),
    { flag: "wx" },
  );
}
if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  const [action, a, b, c] = process.argv.slice(2);
  if (action === "prepare") console.log(prepare(a, Number(b), c));
  else if (action === "seal") seal(a, readFileSync(b), readFileSync(c));
  else
    throw Error(
      "prepare <skill|engine> <sequence> <output> or seal <folder> <binary signature> <public PEM>",
    );
}
