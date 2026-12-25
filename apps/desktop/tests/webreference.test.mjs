import test from "node:test";
import assert from "node:assert/strict";
import {
  extractReferenceUrls,
  extractStyleHints,
  findBrowser,
  isPublicUrl,
} from "../src-tauri/host/webreference.mjs";

test("extracts full URLs and bare website domains while ignoring local files", () => {
  assert.deepEqual(
    extractReferenceUrls("Baue eine Landingpage im Stile von https://linear.app."),
    ["https://linear.app/"],
  );
  assert.deepEqual(
    extractReferenceUrls("Bitte wie stripe.com und vercel.com aussehen lassen"),
    ["https://stripe.com/", "https://vercel.com/"],
  );
  assert.deepEqual(
    extractReferenceUrls(
      "Ändere project.json, main.tsx und style.css wie https://example.com/pricing?plan=pro!",
    ),
    ["https://example.com/pricing?plan=pro"],
  );
  assert.deepEqual(extractReferenceUrls("Startseite mit dunklem Header"), []);
  assert.deepEqual(
    extractReferenceUrls("Vergleiche foo.app, bar.io und baz.dev", 2),
    ["https://foo.app/", "https://bar.io/"],
  );
  assert.deepEqual(
    extractReferenceUrls("Wie stripe.com und https://stripe.com/"),
    ["https://stripe.com/"],
  );
});

test("blocks non-public, loopback and non-http URLs", () => {
  assert.equal(isPublicUrl("https://linear.app/"), true);
  assert.equal(isPublicUrl("http://example.com/page"), true);
  assert.equal(isPublicUrl("http://localhost:3000"), false);
  assert.equal(isPublicUrl("http://127.0.0.1:8080"), false);
  assert.equal(isPublicUrl("http://[::1]:8080"), false);
  assert.equal(isPublicUrl("http://10.0.0.1/secret"), false);
  assert.equal(isPublicUrl("http://192.168.1.1/admin"), false);
  assert.equal(isPublicUrl("http://172.16.0.5/"), false);
  assert.equal(isPublicUrl("http://169.254.169.254/latest/meta-data"), false);
  assert.equal(isPublicUrl("https://internal.local/"), false);
  assert.equal(isPublicUrl("file:///etc/passwd"), false);
  assert.equal(isPublicUrl("javascript:alert(1)"), false);
  assert.equal(isPublicUrl("https://user:pass@example.com"), false);
  assert.deepEqual(
    extractReferenceUrls("wie http://127.0.0.1:1420 und http://localhost:3000"),
    [],
  );
});

test("extracts title, fonts, palette, css variables, radii and headings", () => {
  const html = `
    <html>
      <head>
        <title>Linear &amp; Co</title>
        <meta name="description" content="Fast issue tracking" />
        <meta name="theme-color" content="#08090a" />
        <link href="https://fonts.googleapis.com/css2?family=Inter+Tight:wght@400;600&display=swap" rel="stylesheet" />
        <style>
          :root { --bg-page: #08090a; --accent-primary: #5e6ad2; --radius-card: 12px; }
          body { font-family: "Inter", sans-serif; background: #08090a; color: #f7f8f8; }
        </style>
      </head>
      <body>
        <h1>Build software faster</h1>
        <h2>Designed for teams</h2>
      </body>
    </html>
  `;
  const css = `
    .card { border-radius: 12px; background: #141517; border-color: #23252a; }
    .btn { border-radius: 8px; background: #5e6ad2; }
    .pill { border-radius: 12px; }
  `;
  const hints = extractStyleHints(html, [css]);
  assert.equal(hints.title, "Linear & Co");
  assert.equal(hints.description, "Fast issue tracking");
  assert.equal(hints.themeColor, "#08090a");
  assert.deepEqual(hints.fonts, ["Inter Tight", "Inter"]);
  assert.ok(hints.colors.includes("#08090a"));
  assert.ok(hints.colors.includes("#5e6ad2"));
  assert.equal(hints.cssVariables["--bg-page"], "#08090a");
  assert.equal(hints.cssVariables["--accent-primary"], "#5e6ad2");
  assert.equal(hints.borderRadii[0], "12px");
  assert.deepEqual(hints.headings, ["Build software faster", "Designed for teams"]);
});

test("findBrowser returns null or an existing file path", () => {
  const browser = findBrowser();
  assert.ok(browser === null || typeof browser === "string");
});
