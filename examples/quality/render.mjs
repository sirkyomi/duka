import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const engine = fileURLToPath(new URL("../../dist/duka.mjs", import.meta.url));
const examples = fileURLToPath(new URL(".", import.meta.url));
const demo = fileURLToPath(new URL("../../website/public/demo/pickup/", import.meta.url));

function render(spec, destination) {
  const cwd = mkdtempSync(join(tmpdir(), "duka-quality-reference-"));
  try {
    execFileSync(process.execPath, [engine, "init"], { cwd, stdio: "pipe" });
    execFileSync(process.execPath, [engine, "edit", "-"], { cwd, input: JSON.stringify(spec) });
    copyFileSync(join(cwd, ".duka", "previews", "screens", spec.id + ".png"), destination);
  } finally {
    rmSync(cwd, { force: true, recursive: true });
  }
}

for (const name of ["dispatch", "fieldnotes", "pickup"]) {
  const spec = JSON.parse(readFileSync(join(examples, name + ".json"), "utf8"));
  render(spec, join(examples, name + ".png"));
  if (name !== "pickup") continue;

  mkdirSync(demo, { recursive: true });
  copyFileSync(join(examples, "pickup.png"), join(demo, "original.png"));
  for (const [file, text, size, color, detail] of [
    ["high-contrast", "Due in 6 min", 48, "#18271f", null],
    ["arrival-time", "09:24", 68, "#28583c", "6 minutes away · Updated just now"],
  ]) {
    const variant = structuredClone(spec);
    const arrival = variant.operations.find((op) => op.node.id === "arrival").node;
    arrival.content = text;
    arrival.fontSize = size;
    arrival.fills[0].color = color;
    if (detail) variant.operations.find((op) => op.node.id === "arrival-time").node.content = detail;
    render(variant, join(demo, file + ".png"));
  }
}
