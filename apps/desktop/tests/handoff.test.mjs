import { createEmptyDocument, applyOperations, solvePageLayout } from "../../../engine/schema/dist/index.js";
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  writeFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import ts from "typescript";
import { dispatch } from "../src-tauri/host/workspace.mjs";

test("approved JSX compiles and renders literal text in React after a later edit", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "handoff-"));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  let folder = join(dir, "project"),
    exportPath = join(dir, "Screen.jsx");
  mkdirSync(folder);
  const sample = JSON.parse(readFileSync("../../engine/tests/dashboard.json"));
  sample.operations[0].node.name = "2026 Projekt";
  sample.operations[1].node.content = 'Hallo {name} & "Team"';
  // A column with a fixed title and a flexible horizontal row.
  const insert = (parentId, type, id, props) =>
    sample.operations.push({
      op: "insert",
      parentId,
      node: { type, id, name: id, ...props },
    });
  insert("screen", "frame", "card", {
    x: 64,
    y: 160,
    width: 480,
    height: 240,
    layout: { mode: "vertical", padding: [16, 16, 16, 16], gap: 12 },
  });
  insert("card", "text", "label", {
    content: "Overview",
    fontFamily: "Plus Jakarta Sans",
    fontSize: 20,
    fontWeight: 600,
    width: 80,
    height: 40,
    sizing: { width: "fill", height: "fixed" },
  });
  insert("card", "frame", "row", {
    width: 100,
    height: 40,
    sizing: { width: "fill", height: "fill" },
    layout: { mode: "horizontal", gap: 8 },
  });
  insert("row", "text", "amount", {
    content: "123.45",
    fontFamily: "IBM Plex Mono",
    fontSize: 16,
    fontWeight: 400,
    width: 120,
    height: 24,
    sizing: { width: "fixed", height: "fill" },
  });
  insert("row", "rect", "bar", {
    width: 30,
    height: 30,
    sizing: { width: "fill", height: "fill" },
    fills: [{ type: "solid", color: "#123456" }],
  });
  const wrappedIds = [];
  for (const [id, y, width, mode] of [
    ["narrow", 150, 215, "horizontal"],
    ["wide", 260, 320, "horizontal"],
    ["columns", 370, 200, "vertical"],
  ]) {
    const vertical = mode === "vertical";
    insert("screen", "frame", id, {
      x: 560,
      y,
      width,
      height: vertical ? 115 : 92,
      layout: { mode, wrap: true, gap: 10 },
    });
    wrappedIds.push(id);
    for (let i = 0; i < 3; i++) {
      const child = id + i;
      wrappedIds.push(child);
      insert(id, "rect", child, {
        width: vertical ? 36 : 100,
        height: vertical ? 50 : 24,
        sizing: { width: "fill", height: "fill" },
        fills: [{ type: "solid", color: ["#327266", "#487395", "#B65F41"][i] }],
      });
    }
  }
  const ask = (action, data = {}) =>
    dispatch(
      { action, data, folder, shared: join(dir, "shared"), exportPath },
      resolve("src-tauri/seed"),
      () => {},
      new AbortController().signal,
      { generate: async () => sample },
    );
  const { id } = await ask("create");
  const first = await ask("generate", { id, revision: 0, prompt: "Start" });
  const bounds = Object.fromEntries(
    first.preview.boxes.map((b) => [b.id, [b.x, b.y, b.width, b.height]]),
  );
  assert.deepEqual(bounds.label, [80, 176, 448, 40]);
  assert.deepEqual(bounds.row, [80, 228, 448, 156]);
  assert.deepEqual(bounds.amount, [80, 228, 120, 156]);
  assert.deepEqual(bounds.bar, [208, 228, 320, 156]);
  assert.deepEqual(bounds.narrow1, [672.5, 150, 102.5, 24]);
  assert.deepEqual(bounds.narrow2, [560, 184, 215, 24]);
  assert.deepEqual(bounds.wide2, [780, 260, 100, 92]);
  assert.deepEqual(bounds.columns2, [606, 370, 36, 115]);
  const approved = await ask("approve", {
    id,
    revision: 1,
    version: 1,
    confirmed: true,
    sha256: first.screens[0].sha256,
  });
  const edited = await ask("changeStyle", {
    id,
    revision: approved.revision,
    version: 1,
    nodeId: "title",
    changes: { content: "Draft only" },
  });
  await ask("export", {
    id,
    revision: edited.revision,
    version: 1,
    approved: true,
    format: "jsx",
  });
  const code = readFileSync(exportPath, "utf8");
  assert.equal(code.match(/content-start/g)?.length, 2);
  assert.match(code, /flex-\[1_1_100px\]/);
  assert.match(code, /export function Duka2026Projekt\(/);
  assert.ok(!code.includes("Draft only"));
  const classesFor = (text) =>
    code.split("\n").find((line) => line.includes(text));
  assert.match(classesFor("Overview"), /shrink-0 h-\[40px\] self-stretch/);
  assert.match(classesFor("123.45"), /shrink-0 w-\[120px\] self-stretch/);
  assert.match(code, /flex-1 min-h-0 self-stretch.*flex flex-row/);
  assert.match(code, /flex-1 min-w-0 self-stretch/);
  // Compile and render only the synthetic fixture above. No user project code.
  function render(code) {
    const out = ts.transpileModule(code, {
      fileName: "Screen.jsx",
      reportDiagnostics: true,
      compilerOptions: {
        jsx: ts.JsxEmit.ReactJSX,
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    });
    assert.equal(out.diagnostics.length, 0);
    return execFileSync(process.execPath, ["--input-type=commonjs", "-"], {
      encoding: "utf8",
      timeout: 10000,
      input:
        out.outputText +
        '\nconsole.log(require("react-dom/server").renderToStaticMarkup(require("react").createElement(exports.Duka2026Projekt)));',
    });
  }
  const html = render(code);
  assert.ok(!code.includes("100cqw"));
  const adaptive = {
    id,
    revision: edited.revision,
    version: 1,
    approved: true,
    widthMode: "adaptive",
  };
  exportPath = join(dir, "Adaptive.jsx");
  await ask("export", { ...adaptive, format: "jsx" });
  const scaled = render(readFileSync(exportPath, "utf8"));
  assert.match(scaled, /100cqw/);
  assert.ok(!scaled.includes("Draft only"));
  exportPath = join(dir, "Adaptive.html");
  await ask("export", { ...adaptive, format: "html" });
  const scaledHtml = readFileSync(exportPath, "utf8");
  assert.match(scaledHtml, /style="zoom:calc\(min\(100cqw,900px\)\/900px\)"/);
  exportPath = join(dir, "Unsupported.svg");
  await assert.rejects(
    ask("export", { ...adaptive, format: "svg" }),
    /nur für HTML/,
  );
  folder = join(dir, "mixed");
  mkdirSync(folder);
  sample.operations.length = 1;
  Object.assign(sample.operations[0].node, {
    width: 221,
    height: 60,
    layout: { mode: "horizontal", gap: 10, wrap: true },
  });
  for (const [i, width] of [80, 100, 100].entries())
    insert("screen", "rect", "cell" + i, {
      width,
      height: 25,
      sizing: { width: "fill", height: "fixed" },
    });
  const mixed = await ask("create");
  const grid = await ask("generate", {
    id: mixed.id,
    revision: 0,
    prompt: "Start",
  });
  exportPath = join(dir, "Grid.html");
  await ask("export", {
    id: mixed.id,
    revision: grid.revision,
    version: 1,
    format: "html",
    widthMode: "adaptive",
  });
  const flexible = readFileSync(exportPath, "utf8");
  exportPath = join(dir, "Grid.jsx");
  await ask("export", {
    id: mixed.id, revision: grid.revision, version: 1,
    format: "jsx", widthMode: "adaptive",
  });
  const gridReact = render(readFileSync(exportPath, "utf8"));
  const { document: design } = applyOperations(createEmptyDocument(), sample.operations);
  const checks = Array.from({ length: 221 }, (_, index) => {
    const w = index + 100;
    design.nodes.screen.width = Math.min(w, 221);
    const layout = solvePageLayout(design, design.pages[0].id);
    const frame = layout.get("screen");
    return [w, [0, 1, 2].map(i => {
      const box = layout.get("cell" + i);
      return [box.x - frame.x, box.y - frame.y, box.width, box.height];
    })];
  });
  assert.deepEqual(checks[90][1][1], [100, 0, 90, 25]);
  assert.match(flexible, /max-w-full/);
  assert.match(flexible, /min-h-\[60px\]/);

  // Nested vertical column with padding and a wrapping row mixing fixed + fill items.
  folder = join(dir, "nested-mixed");
  mkdirSync(folder);
  sample.operations.length = 1;
  Object.assign(sample.operations[0].node, {
    width: 300,
    height: 80,
    layout: { mode: "vertical", gap: 10, padding: [10, 12, 10, 12], alignItems: "stretch" },
  });
  insert("screen", "rect", "hdr", {
    width: 100,
    height: 20,
    sizing: { width: "fill", height: "fixed" },
  });
  insert("screen", "frame", "inner", {
    width: 276,
    height: 25,
    sizing: { width: "fill", height: "fixed" },
    layout: { mode: "horizontal", gap: 10, wrap: true },
  });
  for (const [id, width, sizing] of [
    ["m0", 80, "fill"],
    ["m1", 60, "fixed"],
    ["m2", 100, "fill"],
  ]) {
    insert("inner", "rect", id, {
      width,
      height: 25,
      sizing: { width: sizing, height: "fixed" },
    });
  }
  const nestedDoc = await ask("create");
  const nestedGen = await ask("generate", {
    id: nestedDoc.id,
    revision: 0,
    prompt: "Start",
  });
  exportPath = join(dir, "Nested.html");
  await ask("export", {
    id: nestedDoc.id,
    revision: nestedGen.revision,
    version: 1,
    format: "html",
    widthMode: "adaptive",
  });
  const nestedHtml = readFileSync(exportPath, "utf8");
  exportPath = join(dir, "Nested.jsx");
  await ask("export", {
    id: nestedDoc.id,
    revision: nestedGen.revision,
    version: 1,
    format: "jsx",
    widthMode: "adaptive",
  });
  const nestedReact = render(readFileSync(exportPath, "utf8"));
  const { document: nestedDesign } = applyOperations(
    createEmptyDocument(),
    sample.operations,
  );
  const nestedChecks = Array.from({ length: 221 }, (_, index) => {
    const w = index + 100;
    nestedDesign.nodes.screen.width = Math.min(w, 300);
    const layout = solvePageLayout(nestedDesign, nestedDesign.pages[0].id);
    const innerBox = layout.get("inner");
    return [
      w,
      ["m0", "m1", "m2"].map((cid) => {
        const b = layout.get(cid);
        return [b.x - innerBox.x, b.y - innerBox.y, b.width, b.height];
      }),
    ];
  });
  // At outer width 174 (inner width 150): m0 (80) + 10 + m1 (60) fit on row 1.
  assert.deepEqual(nestedChecks[74][1][1], [90, 0, 60, 25]);
  // At outer width 284 (inner width 260): all 3 fit on 1 row, fill items = (260-80)/2 = 90.
  assert.deepEqual(nestedChecks[184][1][0], [0, 0, 90, 25]);
  assert.deepEqual(nestedChecks[184][1][2], [170, 0, 90, 25]);
  assert.match(nestedHtml, /min-h-\[80px\]/);

  // Wrap inside wrap: innerWrap expands from 145px to 249px when sibling wraps,
  // so its children must unwrap at outer width 249 and re-wrap below 170.
  folder = join(dir, "wrap-in-wrap");
  mkdirSync(folder);
  sample.operations.length = 1;
  Object.assign(sample.operations[0].node, {
    width: 300,
    height: 60,
    layout: { mode: "horizontal", gap: 10, wrap: true },
  });
  insert("screen", "frame", "panel", {
    width: 120,
    height: 25,
    sizing: { width: "fill", height: "fixed" },
    layout: { mode: "horizontal", gap: 10, wrap: true },
  });
  insert("panel", "rect", "pa", {
    width: 60,
    height: 25,
    sizing: { width: "fill", height: "fixed" },
  });
  insert("panel", "rect", "pb", {
    width: 100,
    height: 25,
    sizing: { width: "fill", height: "fixed" },
  });
  insert("screen", "rect", "sib", {
    width: 120,
    height: 25,
    sizing: { width: "fill", height: "fixed" },
  });
  const wwDoc = await ask("create");
  const wwGen = await ask("generate", {
    id: wwDoc.id,
    revision: 0,
    prompt: "Start",
  });
  exportPath = join(dir, "WrapInWrap.html");
  await ask("export", {
    id: wwDoc.id,
    revision: wwGen.revision,
    version: 1,
    format: "html",
    widthMode: "adaptive",
  });
  const wwHtml = readFileSync(exportPath, "utf8");
  exportPath = join(dir, "WrapInWrap.jsx");
  await ask("export", {
    id: wwDoc.id,
    revision: wwGen.revision,
    version: 1,
    format: "jsx",
    widthMode: "adaptive",
  });
  const wwReact = render(readFileSync(exportPath, "utf8"));
  const { document: wwDesign } = applyOperations(
    createEmptyDocument(),
    sample.operations,
  );
  const wwChecks = Array.from({ length: 221 }, (_, index) => {
    const w = index + 100;
    wwDesign.nodes.screen.width = Math.min(w, 300);
    const layout = solvePageLayout(wwDesign, wwDesign.pages[0].id);
    const panelBox = layout.get("panel");
    return [
      w,
      [panelBox.width, ["pa", "pb"].map((cid) => {
        const b = layout.get(cid);
        return [b.x - panelBox.x, b.y - panelBox.y, b.width, b.height];
      })],
    ];
  });
  // At outer width 249, panel expands to 249 and unwraps pa+pb to 119.5 each.
  assert.deepEqual(wwChecks[149][1][1], [
    [0, 0, 119.5, 25],
    [129.5, 0, 119.5, 25],
  ]);

  assert.ok(html.includes("Hallo {name} &amp; &quot;Team&quot;"));
  const css = execFileSync(
    process.execPath,
    [
      resolve("node_modules/tailwindcss/lib/cli.js"),
      "--content",
      "./*.{jsx,html}",
      "-i",
      "-",
    ],
    {
      cwd: dir,
      input: "@tailwind base; @tailwind utilities;",
      encoding: "utf8",
      timeout: 20000,
    },
  );
  for (const property of [
    "@container (min-width:190px)",
    "@container (min-width:150px)",
    "@container (min-width:260px)",
    "@container (min-width:170px)",
    "left: 64px",
    "top: 56px",
    "font-size: 46px",
    "font-family: IBM Plex Sans",
    "font-family: Plus Jakarta Sans",
    "font-family: IBM Plex Mono",
    "align-self: stretch",
    "flex-shrink: 0",
    "width: 710px",
    "height: 70px",
    "position: absolute",
  ])
    assert.ok(css.includes(property), property);
  if (process.env.DUKA_HANDOFF_PREVIEW) {
    // The local test page acts as the consuming project. No network fonts.
    const fonts = [
      ["IBM Plex Sans", 600],
      ["Plus Jakarta Sans", 600],
      ["IBM Plex Mono", 400],
    ];
    const faces = fonts
      .map(([family, weight]) => {
        const slug = family.toLowerCase().replaceAll(" ", "-");
        const file = resolve(
          "../../node_modules/@fontsource",
          slug,
          "files",
          slug + "-latin-" + weight + "-normal.woff2",
        );
        return (
          "@font-face{font-family:'" +
          family +
          "';font-weight:" +
          weight +
          ";src:url(data:font/woff2;base64," +
          readFileSync(file).toString("base64") +
          ")}"
        );
      })
      .join("\n");
    const expected = [
      "title",
      "card",
      "label",
      "row",
      "amount",
      "bar",
      ...wrappedIds,
    ].map((id) => bounds[id]);
    writeFileSync(
      process.env.DUKA_HANDOFF_PREVIEW,
      `<!doctype html><meta charset="utf-8"><title>Duka · React layout check</title>
<style>${css}${faces}</style>${html}
<section>${scaled}</section><section>${scaledHtml}</section><section>${flexible}</section><section>${gridReact}</section><section>${nestedHtml}</section><section>${nestedReact}</section><section>${wwHtml}</section><section>${wwReact}</section>
<script>
document.fonts.ready.then(()=>{
 const expected=${JSON.stringify(expected)};
 const boxes=Array.from(document.querySelectorAll("body > div *"),el=>{
   const r=el.getBoundingClientRect();
   return [r.x,r.y,r.width,r.height];
 });
 const loaded=[...document.fonts].filter(f=>f.status==="loaded").length;
 const row=document.querySelector("body > div").children[2];
 const rows=[];
 const widths=[100,215,320].map(w=>{
   row.style.width=w+"px";
   const rects=[...row.children].map(c=>c.getBoundingClientRect());
   rows.push(new Set(rects.map(r=>r.y)).size);
   return rects.map(r=>r.width);
 });
 row.style.removeProperty("width");
 const resized=rows.join() === "3,2,1" && JSON.stringify(widths)===JSON.stringify([[100,100,100],[102.5,102.5,215],[100,100,100]]);
 const [react,plain,gridH,gridR,nestH,nestR,wwH,wwR]=document.querySelectorAll("section");
 const fits=[react,plain].every(host=>[390,900,1200].every(w=>{
   host.style.width=w+"px";
   const wrapper=host.firstElementChild;
   const r=wrapper.firstElementChild.getBoundingClientRect();
   return Math.abs(r.width-Math.min(w,900))<1 && Math.abs(r.height-r.width*0.6)<1 && wrapper.scrollWidth<=w;
 }));
 const checks=${JSON.stringify(checks)};
 const flows=[gridH,gridR].every(grid=>checks.every(([w,expected])=>{
   grid.style.width=w+"px";
   const frame=grid.firstElementChild.firstElementChild;
   const origin=frame.getBoundingClientRect();
   const cells=[...frame.children].map(c=>{
     const r=c.getBoundingClientRect();
     return [r.x-origin.x,r.y-origin.y,r.width,r.height];
   });
   const match=frame.scrollWidth<=w && frame.scrollHeight<=frame.clientHeight &&
     JSON.stringify(cells)===JSON.stringify(expected);
   if(!match) console.error("grid",{w,expected,cells});
   return match;
 }));
 const nestedChecks=${JSON.stringify(nestedChecks)};
 const nestedOk=[nestH,nestR].every(host=>nestedChecks.every(([w,expected])=>{
   host.style.width=w+"px";
   const outer=host.firstElementChild.firstElementChild;
   const inner=outer.children[1];
   const origin=inner.getBoundingClientRect();
   const cells=[...inner.children].map(c=>{
     const r=c.getBoundingClientRect();
     return [r.x-origin.x,r.y-origin.y,r.width,r.height];
   });
   const match=outer.scrollWidth<=w && outer.scrollHeight<=outer.clientHeight &&
     inner.scrollHeight<=inner.clientHeight &&
     JSON.stringify(cells)===JSON.stringify(expected);
   if(!match) console.error("nested",{w,expected,cells,outerH:[outer.scrollHeight,outer.clientHeight],innerH:[inner.scrollHeight,inner.clientHeight]});
   return match;
 }));
 const wwChecks=${JSON.stringify(wwChecks)};
 const wwOk=[wwH,wwR].every(host=>wwChecks.every(([w,[panelW,expected]])=>{
   host.style.width=w+"px";
   const outer=host.firstElementChild.firstElementChild;
   const panel=outer.children[0];
   const sib=outer.children[1];
   const origin=panel.getBoundingClientRect();
   const sibR=sib.getBoundingClientRect();
   const cells=[...panel.children].map(c=>{
     const r=c.getBoundingClientRect();
     return [r.x-origin.x,r.y-origin.y,r.width,r.height];
   });
   const noOverlap=sibR.left>=origin.right-0.5 || sibR.top>=origin.bottom-0.5;
   const match=outer.scrollWidth<=w && outer.scrollHeight<=outer.clientHeight &&
     panel.scrollHeight<=panel.clientHeight && noOverlap &&
     Math.abs(origin.width-panelW)<0.5 &&
     JSON.stringify(cells)===JSON.stringify(expected);
   if(!match) console.error("ww",{w,panelW,actualW:origin.width,expected,cells,noOverlap});
   return match;
 }));
 const ok=fits&&flows&&nestedOk&&wwOk&&JSON.stringify(boxes)===JSON.stringify(expected)&&loaded===3&&resized;
 document.documentElement.dataset.result=ok?"pass":"fail";
 document.title=ok?"Duka · Layout OK":"Duka · Layout mismatch";
 if(!ok) console.error({expected,boxes,loaded,widths,rows,fits,flows,nestedOk,wwOk});
});
</script>`,
      { flag: "wx" },
    );
  }
});
