// Detached signatures for distribution archives. Private keys stay with the signer.
import { createHash, createPublicKey, verify } from "node:crypto";
import {
  createReadStream,
  lstatSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { basename, extname } from "node:path";
import { pathToFileURL } from "node:url";
const config = JSON.parse(
  readFileSync(new URL("./src-tauri/tauri.conf.json", import.meta.url)),
);
export async function desktopManifest(file, target) {
  const [platform, arch, ...rest] = target.split("-");
  const ext = new Map([
    ["linux", ".deb"],
    ["win32", ".exe"],
    ["darwin", ".dmg"],
  ]).get(platform);
  if (
    !ext ||
    rest.length ||
    !["arm64", "x64"].includes(arch) ||
    extname(file).toLowerCase() !== ext
  )
    throw Error("Unsupported archive or target");
  const stat = lstatSync(file);
  if (!stat.isFile() || !stat.size)
    throw Error("Expected nonempty regular file");
  const hash = createHash("sha256");
  let size = 0;
  for await (const chunk of createReadStream(file)) {
    hash.update(chunk);
    size += chunk.length;
  }
  if (size !== stat.size) throw Error("File changed during hashing");
  return Buffer.from(
    JSON.stringify({
      schema: 1,
      app: config.identifier,
      version: config.version,
      target,
      file: basename(file),
      size,
      sha256: hash.digest("hex"),
    }) + "\n",
  );
}
export async function verifyDesktop(file, target, manifest, signature, pem) {
  if (!pem.toString().startsWith("-----BEGIN PUBLIC KEY-----"))
    throw Error("Expected public PEM");
  const key = createPublicKey(pem);
  if (
    key.asymmetricKeyType !== "ed25519" ||
    signature.length !== 64 ||
    !verify(null, manifest, key, signature)
  )
    throw Error("Invalid desktop signature");
  if (!(await desktopManifest(file, target)).equals(manifest))
    throw Error("Archive or build metadata mismatch");
}
if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  const [action, file, target, manifest, sig, key] = process.argv.slice(2);
  if (action === "prepare" && process.argv.length === 6) {
    writeFileSync(manifest, await desktopManifest(file, target), {
      flag: "wx",
    });
  } else if (action === "verify" && process.argv.length === 8) {
    await verifyDesktop(
      file,
      target,
      readFileSync(manifest),
      readFileSync(sig),
      readFileSync(key),
    );
    console.log("Detached desktop signature and archive match");
  } else
    throw Error(
      "prepare FILE TARGET MANIFEST or verify FILE TARGET MANIFEST SIGNATURE TRUSTED_PUBLIC_PEM",
    );
}
