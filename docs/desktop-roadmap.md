# Duka Desktop · Roadmap und Abnahme

Stand 25. Dezember 2026 · 0.2.14 · Lokale Entwicklungsvorschau

Der Ablauf vom Prompt bis zum gespeicherten Entwurf funktioniert mit Codex und Google (`agy`) im Desktop-Host. Linux- und Windows-Pakete sind unsignierte Debug-Builds. Der Quellstand liegt auf `feat/desktop-0.2.14` vor (PR #40). Die Prüfungen für die drei Betriebssysteme sind in der Workflow-Datei vorbereitet.

| Etappe | Nachgewiesen oder umgesetzt | Offen |
|---|---|---|
| M0 · Architektur | Getrennte CLI, Skill und Desktop-App mit Tauri, Rust, React und TypeScript. | Verträge bei neuen Engine- und Skill-Versionen weiter prüfen. |
| M1 · Agenten | Codex mit bestehender ChatGPT-Anmeldung (inkl. automatischer Auflösung von Windows-`codex.cmd` auf natives `codex.exe` und `spawnSpec` für `.cmd`-Wrapper). Claude Code, Google (`agy` / `antigravity`) und OpenCode nutzen standardmäßig die lokale CLI und bestehende Abos (mit optionalem API-Schlüssel-Modus und isolierter Umgebung). In-App-Anmeldung (`codex login`, `claude auth login`, `agy acp --login`), Bildübergabe, Prozessbaum-Abbruch (`killProcessTree`), abgewiesene Werkzeugzugriffe und Prozess-Isolation (`isolation.test.mjs`) auf Linux, Windows und macOS getestet (**40/40** Desktop-Tests, **0 übersprungen**; 3-OS-CI in PR #40 Lauf `51758288537` grün). Echte lokale CLI-Prüfungen unter Windows bestanden (`agent-flow.mjs`: `Codex OK` inkl. PNG/Abbruch/Reopen, `test:claude`: 12 Loopback-Anfragen OK, `google-acp.mjs`: Abo- & API-Key-Handshake OK). Echte Online-2-Turn-Abnahme für **Google (`agy`, `gemini-4-neon`, `medium`) bestanden**. | Codex online (ChatGPT-Nutzungslimit bis 27.12.2026 10:34), Claude Code online (lokal abgemeldet), OpenCode online (nicht installiert / Anbieterkontingent). |
| M2 · Entwurfsablauf | In 0.2.0 zwei echte Codex-Anfragen mit synthetischem Projekt, am 25.12.2026 zwei echte Google-Anfragen (`agy`, `gemini-4-neon`) und Windows-Codex-Loopback inkl. Abbruch (`agent-flow.mjs`). Linux-Selbsttest und Windows-Selbsttest ohne System-Node und ohne Fenster. Auf Windows im nativen Fenster (`1440×900`, WebView2 `159.0.4402.78`) geprüft: Projekt anlegen (nativer Ordnerdialog), externe Änderung über `duka.cmd`, direkter Inspector-Edit, Undo/Redo, Dialog-Abbruch, erneute Auswahl und **Screen retten** mit beiden nativen Ordnerdialogen. | Vollständigen nativen Fensterablauf auf macOS durchspielen. |
| M3 · Installation | Zuletzt verwendete Projekte und Screens, lokaler Verlauf, isolierte Komponententests und Rückfall nach manipuliertem Update. Linux-DEB, Windows-NSIS (`Duka_0.2.14_x64-setup.exe`, `35,26 MiB`, `36.977.549` Bytes, **106** Dateien) und macOS-App-Bundle (`Duka Café.app`) in PR #40 CI-Lauf `51758288537` erfolgreich gebaut, entpackt, per `package-layout.mjs`/`lifecycle.mjs` und `--self-test` ohne System-Node geprüft. Windows-Silent-Install/Reinstall/Uninstall in `Duka Café Install` bestanden (Projektindex SHA-256 unverändert, CLI `duka.cmd` und `SKILL.md` erhalten, 0 verbliebene `HKCU`-Uninstall-Einträge). | Produktive Signaturen, macOS-Notarisierung, vertrauenswürdige Verteilung und externe Aktualisierungen. |
| M4 · Designarbeit | Canvas mit SVG-Rendering, Pan und Zoom, Live-Streaming mit Agenten-Cursor und mehrstufigem visuellem Review-Loop, vereinheitlichtes Multi-Screen-Canvas mit Compare-Slider, Dock, schwebender/skalierbarer Chat- & Ebenen-Seitenleiste, Setup-Wizard, Einstellungsdialog, Website-Referenzextraktion, Auswahl und Inspector. Automatische Anordnung, Sperren, Rotation, runder Beschnitt und Pfadauswahl getestet. Strichlücken und transparente Bildbereiche werden berücksichtigt. Großes Bildprojekt (8 PNGs / `4.140.624` Bytes, 320 Textebenen) im nativen Windows-Fenster in `977 ms` gerendert (`duka-desktop` WS `68,26 MiB` / PM `16,86 MiB`, WebView2 `426,29 MiB` WS / `321,05 MiB` PM). Bild-Benchmark inkl. SVG unter Windows: Median `421 ms` (`16.029.774` Bytes Vorschau). | Große Projekte im nativen macOS-Fenster prüfen. |
| M5 · Übergabe | Vergleich von Versionen und Screens, lokale Freigabe, Exporte, direkte Text-, Geometrie- und Stiländerungen, Undo und Redo. Freigegebene JSX-Komponente nach einer weiteren Änderung mit TypeScript kompiliert und mit React gerendert. Verschachtelte Zeilen und Spalten mit drei Schriftfamilien, mehrzeilige Umbrüche, feste und anpassbare Breite, gemischte feste/flexible Zeilen und verschachtelte Umbrüche (Wrap in Wrap) für HTML und JSX in Chromium und WebKitGTK 2.52.6 geprüft. `DUKA_HANDOFF_PREVIEW` (`131.942` Bytes) unter Windows erzeugt. | Firefox prüfen (weder auf Linux-Server noch auf diesem Windows-Rechner installiert). Weitere Agenten erst nach Tests von Modellwahl, Berechtigungen, Bildübergabe und Abbruch freischalten. |

## Prozess-Isolation, Live-Online-Abnahme und Desktop-Vorschau (25. Dezember 2026)

- **Windows-Prozessbaum-Abbruch & `.cmd`-Fixes (`cli.mjs`, `claude.mjs`, `acp.mjs`, `codex.mjs`, `workspace.mjs`, `stage.mjs`):**
  - `killProcessTree()` in `apps/desktop/src-tauri/host/cli.mjs` beendet unter Windows `.cmd`-gewrappte Kindprozesse sauber via `taskkill.exe /T /F /PID` (ohne verwaiste `node.exe`-Prozesse; behob den Hänger in `components.test.mjs`).
  - `codex.mjs` nutzt nun `spawnSpec()` für `login status`, `debug models` und `exec`, sodass auch `DUKA_CODEX=*.cmd`-Wrapper unter Windows funktionieren (ermöglichte `agent-flow.mjs` unter Windows).
  - `workspace.mjs` lässt das optionale Feld `model` im Verlauf weg, wenn nicht gesetzt (behob 3 JSON-Roundtrip-Fehler in `workspace.test.mjs`).
  - `stage.mjs` räumt temporäre `seed-*`-Ordner bei Fehlern per `try/catch` automatisch auf; 13 alte `seed-*`-Reste wurden bereinigt.
- **Neue Tests (`tests/agent-flow.mjs`, `tests/isolation.test.mjs`):**
  - `agent-flow.mjs` läuft jetzt plattformübergreifend auf Linux und Windows (fällt auf `resolveCodexBinary()` zurück und nutzt `.cmd`-Wrapper unter Windows).
  - `isolation.test.mjs` prüft unabhängig an der OS-Prozessgrenze für Claude Code, Google (ACP) und OpenCode (ACP): separates temporäres `cwd` (wird nach Abschluss und Abbruch gelöscht), kein Projektpfad in `cwd`/`argv`/`env`/`prompt`, kein Leak fremder API-Schlüssel und schneller Abbruch.
- **Automatisierte Tests & Build (Windows `10.0.26300`, Node `v24.13.1`, Rust `1.98.1`):**
  - Root (`npm test`): **22/22** Schema-Tests, **32/32** Engine-Tests bestanden.
  - Desktop (`apps/desktop`): `stage` OK (`NODE_LICENSE=C:\nvm4w\nodejs\LICENSE`), `npm test` **40/40** bestanden (**0 fehlgeschlagen, 0 übersprungen**), `test:updates` OK, `test:acceptance` OK, `--public-dry-run OpenCode opencode/fixture-free auto` OK, `benchmark:open -- --images --timing-only` Median **`421 ms`** (`16.029.774` Bytes inkl. SVG), `npm run build` OK (`3,50 s`), `cargo test --locked` **2/2** bestanden.
  - Lokale CLI-Loopbacks: `node tests/agent-flow.mjs` (**`Codex OK`**), `npm run test:claude` (**`Claude Code OK`**, 12 lokale Anfragen), `node tests/google-acp.mjs` (**Abo** 4 Modelle & **API-Key** 8 Modelle OK).
- **Echte Online-2-Turn-Abnahme (`--online`, lokale Abos ohne API-Schlüssel):**
  - **Google (`agy`, `gemini-4-neon`, `medium`):** **bestanden** (`Google online OK: two turns, isolated text edit, original preserved, reopened`).
  - **Codex (`gpt-6.2-sol`, `medium`):** abgebrochen am Konto-Nutzungslimit (`You’ve hit your usage limit. ... try again at Dec 27th, 2026 10:34 AM.`); kein weiterer Retry gestartet.
- **Windows-NSIS-Paketprüfung (`Duka_0.2.14_x64-setup.exe`, `35,26 MiB` / `36.977.549` Bytes):**
  - Entpackt in `%TEMP%\Duka Café – 0.2.14` mit portabler 7-Zip `24.09`.
  - `node tests/package-layout.mjs`: **`106 packaged files verified`**.
  - `node tests/lifecycle.mjs`: bestanden (`reinstall, retained project, standalone CLI and skill, identical preview`).
  - `duka-desktop.exe --self-test` mit leerem `PATH` (ohne System-Node): Exit **`0`**.
- **PR-#40-CI-Lauf (`51758288537`, Commit `89b746f`) — alle 3 Plattformen grün:**
  - `package (ubuntu-24.04, deb)`: **success** (`4m32s`, [Job](https://github.com/sirkyomi/duka/actions/runs/51758288537/job/160007192965))
  - `package (macos-15, app)`: **success** (`6m15s`, [Job](https://github.com/sirkyomi/duka/actions/runs/51758288537/job/160007193068))
  - `package (windows-2022, nsis)`: **success** (`7m53s`, [Job](https://github.com/sirkyomi/duka/actions/runs/51758288537/job/160007192760))

## Lokale CLI-Abos für alle Agenten und plattformübergreifende Tests (24. Dezember 2026)

- **Gemeinsamer CLI-Helfer (`apps/desktop/src-tauri/host/cli.mjs`):**
  - `findOnPath()` sucht ausführbare Programme plattformübergreifend (unter Windows `.exe` vor `.cmd`).
  - `resolveCodexBinary()` löst ein per npm installiertes Windows-`codex.cmd` automatisch direkt auf das native `codex.exe` auf (behebt `ENOENT` ohne `DUKA_CODEX`).
  - `spawnSpec()` kapselt Windows-`.cmd`/`.bat`-Wrapper sicher über `cmd.exe /d /s /c` inkl. Erhalt leerer Argumente (`--tools ""`).
  - `profileEnv()` übernimmt ausschließlich sichere OS-/Profilvariablen für lokale CLI-Abos und leakt niemals fremde API-Schlüssel (`OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `OPENCODE_API_KEY`).
- **Abo-first-Modus für alle vier Anbieter (API-Schlüssel bleiben optional):**
  - **Codex (`codex.mjs`, `setup.mjs`):** nutzt `resolveCodexBinary()` für `models()`, `generate()`, `useInstalled()` und `login()`.
  - **Claude Code (`claude.mjs`):** ohne `ANTHROPIC_API_KEY` wird der bestehende Abo-Login über `claude auth status` geprüft (Exit `1` bei Abmeldung wird inkl. JSON auf `stdout` ausgewertet) und im geschützten Modus (`--safe-mode` bzw. `--setting-sources ""`, `--disable-slash-commands`, `--tools ""`, `--strict-mcp-config`, `--no-session-persistence`) gestartet. Mit `ANTHROPIC_API_KEY` bleibt der isolierte `--bare`-Modus aktiv.
  - **Google / Antigravity (`google.mjs`):** erkennt `agy` und `antigravity` auf `PATH`. Ohne `GEMINI_API_KEY` läuft ACP mit `--sandbox` und bestehender lokaler Google-Anmeldung; mit `GEMINI_API_KEY` weiterhin isoliert über `--app-data-dir duka-google` und `gemini-api-key`.
  - **OpenCode (`opencode.mjs`):** nutzt ohne `OPENCODE_API_KEY` (und ohne `DUKA_OPENCODE_ISOLATED=1`) das lokale OpenCode-Profil mit `permission: { "*": "deny" }`, `share: "disabled"` und deaktivierter Titelgenerierung. Öffentliche Smoke-Tests (`tests/online-flow.mjs --public-dry-run` / `--public-test`) erzwingen `DUKA_OPENCODE_ISOLATED=1`.
- **In-App-Anmeldung & Einwilligung (`workspace.mjs`, `src/main.tsx`):** neue Aktion `loginProvider` für `claude auth login` und `agy acp --login`; Einwilligungsdialog beschreibt nun lokale CLIs und Abos/Limits statt fest verdrahteter API-Kosten.
- **macOS- & Windows-Testfixes (`acp.mjs`, `google.test.mjs`, `components.test.mjs`, `google-acp.mjs`):**
  - `realpathSync(mkdtempSync(...))` in `acp.mjs` und `claude.mjs` behebt das macOS-Symlink-Problem (`/var` → `/private/var`), das `google.test.mjs` in PR #40 fehlschlagen ließ.
  - Alle `win32`-Skips für ACP-Tests entfernt; neuer Test für Windows-`codex.cmd` → `codex.exe` sowie für Claude-Abo- und API-Key-Modus und Google-Abo- und API-Key-Modus.
- **Verifikation unter Windows (`10.0.26300`, Node `v24.13.1`, Rust `1.98.1`):**
  - Root (`npm test`): **22/22** Schema-Tests, **32/32** Engine-Tests bestanden.
  - Desktop (`apps/desktop`): `stage` OK, `test:updates` OK, `test:acceptance` OK, `--public-dry-run OpenCode opencode/fixture-free auto` OK, `npm run build` OK (`2,61 s`), `cargo test --locked` **2/2** bestanden.
  - Reale lokale CLIs: `codex` auto-erkannt (**11 Modelle**, erstes `gpt-6.2-sol`), `claude` Loopback (`npm run test:claude`, **5** lokale Anfragen: `Claude Code OK`), `agy` ACP-Probe (`node tests/google-acp.mjs`: **Abo** mit 4 Gemini-Modellen und **API-Key** mit 8 Gemini-Modellen, jeweils Modell- und Denkaufwand bestätigt ohne Prompt-Versand).

## Windows-Abnahme und Fixes in 0.2.14 (24. Dezember 2026)

Umgebung: Windows 11 (`10.0.26300`), Node `v24.13.1`, npm `11.8.0`, Rust/Cargo `1.98.1`, WebView2 `159.0.4402.78`. Ausgangsbasis: `feat/desktop-0.2.14` (`7c2a06a`, PR #40).

- **PR-#40-CI-Status vor den Windows-Fixes:** `package (ubuntu-24.04, deb)` bestanden, `package (windows-2022, nsis)` fehlgeschlagen in `node tests/lifecycle.mjs` (nach `103 packaged files verified`), `package (macos-15, app)` fehlgeschlagen in `google.test.mjs` (25/26 bestanden, 1 fehlgeschlagen: `Google wurde beendet.`).
- **Drei Windows-Fehler gefunden und behoben (Commit `8f95c6b`):**
  1. **Absturz `0xC0000409` bei Nicht-ASCII-Pfaden (`fs.cpSync`):** Node `v24.13.1` stürzte unter Windows beim rekursiven Kopieren aus `Duka Café\seed` mit `0xC0000409` ab. In `apps/desktop/src-tauri/host/workspace.mjs` und `apps/desktop/tests/lifecycle.mjs` durch rekursives `copyTree()` (inkl. `chmodSync` für POSIX-Dateirechte) ersetzt.
  2. **`--self-test`-Fehler `EISDIR: illegal operation on a directory, lstat 'C:'`:** `tauri::utils::platform::resource_dir()` liefert unter Windows `\\?\`-Präfixe, an denen Node `realpathSync` scheitert. In `apps/desktop/src-tauri/src/main.rs` entfernt `normalize_root()` das `\\?\`-Laufwerkspräfix (mit Rust-Unit-Test `strips_windows_verbatim_drive_prefix`).
  3. **`duka.cmd`-Zeichensatzfehler unter OEM-Codepage:** Wenn `shared` Umlaute oder Gedankenstriche enthielt (`Duka Café – lifecycle …`), konnte `cmd.exe` den in UTF-8 geschriebenen absoluten Pfad in `duka.cmd` nicht auflösen (`Das System kann den angegebenen Pfad nicht finden.`). In `apps/desktop/src-tauri/host/releases.mjs` nutzt Windows nun `%~dp0<relativer-ASCII-Pfad>`, sobald `engine` relativ per ASCII erreichbar ist. Abgesichert durch einen Regressionstest in `apps/desktop/tests/components.test.mjs` (`managed CLI launcher runs under directories with spaces, umlauts and en-dashes`).
- **Automatisierte Tests & Build (nach Commit `8f95c6b`):**
  - Root (`npm test`): **22/22** Schema-Tests, **32/32** Engine-Tests bestanden.
  - Desktop (`apps/desktop`): `stage` OK, `npm test` **25/27** bestanden (**2 übersprungen**: POSIX-ACP-Fixtures unter `win32`), `test:updates` OK, `test:acceptance` OK, `--public-dry-run OpenCode opencode/fixture-free auto` OK, `npm run build` OK (`2,36 s`).
  - Bild-Benchmark (`benchmark:open -- --images --timing-only`, 8 Bilder / `4.140.624` Bytes): Median **`333 ms`**, Vorschau `5.876.177` Bytes, Digest `04d5f76174d9779046fb029cbbd34238614054d3e28a28c4255641244d795c21` (identisch zu Linux).
  - Rust (`cargo test --locked`): **2/2** bestanden (`remembered_paths_only`, `strips_windows_verbatim_drive_prefix`).
  - Debug-Installer: `Duka_0.2.14_x64-setup.exe` (`34,91 MiB`, `36.600.929` Bytes, unsigniert).
- **NSIS-Paketprüfung (`%TEMP%\Duka Café`, entpackt mit portabler 7-Zip `24.09`):**
  - `node tests/package-layout.mjs`: **`103 packaged files verified`**.
  - `node tests/lifecycle.mjs`: bestanden (`reinstall, retained project, standalone CLI and skill, identical preview`).
  - `duka-desktop.exe --self-test` ohne System-Node im `PATH`: bestanden (Exit `0`).
  - Isolierter Silent-Install-/Reinstall-/Uninstall-Lauf (`Duka Café Install`, kein bestehender `HKCU`-Uninstall-Eintrag): Install, Projekterstellung über installierten Host, Reinstall und Uninstall jeweils Exit `0`; App-Exe entfernt, `.duka/project.json` SHA-256 unverändert, `duka.cmd` (`capabilities` Exit `0`) und `SKILL.md` (1 Datei) erhalten, `0` verbliebene `HKCU`-Uninstall-Einträge.
- **Natives Windows-Fenster (M2/M4, isoliertes Profil, UI Automation + Win32 für `rfd::FileDialog`):**
  - Fenster `"Duka"` startete sauber in `1440×900` Client-Größe (`1456×939` Rahmen) ohne Fehler-Toast.
  - **Projekt anlegen:** `Neues Projekt` öffnete `Ordner für neues Projekt wählen`; `.duka/project.json` und isolierte `duka.cmd` wurden angelegt (reales `AppData\Local\duka` blieb unberührt).
  - **Externe Änderung, Edit, Undo/Redo:** Externes `duka.cmd edit -` wurde automatisch per `stamp`-Abfrage erkannt (`Dashboard · Version 1`, `900 × 540`). Direkte Textänderung im Inspector speicherte `Version 2`, `Rückgängig` erzeugte `Version 3`, `Wiederholen` erzeugte `Version 4`.
  - **Abbruch & erneute Auswahl:** Auswahlwechsel auf `Dashboard` aktualisierte den Inspector (`Frame`). Abbruch von `Duka-Projekt öffnen` ließ `Version 4` unverändert.
  - **Projekte → Screen retten:** Beide nativen Ordnerdialoge (`Ruhende Sicherung des Projektordners wählen`, `Leeren Ordner außerhalb der Sicherung wählen`) wurden auf einer ruhenden Kopie mit `.lock` und `.pending-interrupted` durchlaufen. Die gerettete Datei (Standard-Spinnerwert Version 2) öffnete sauber als `rescue-target` (`Version 1`); `.lock` und `.pending-interrupted` blieben im Backup unverändert.
  - **Großes Bildprojekt (`large-images`, 8 PNGs / `4.140.624` Bytes, 320 Textebenen, 329 Ebenen):** Von Dialogbestätigung bis zur sichtbaren `Inventory`-Vorschau **`977 ms`**; Speicherbedarf `duka-desktop` WS `68,26 MiB` / PM `16,86 MiB`, WebView2 (6 Prozesse) WS `426,29 MiB` / PM `321,05 MiB`; Zoom+Fit `176 ms`; Ebenenliste öffnen (`Label 0` sichtbar) `357 ms`.
  - **Hinweis zur Profilisolation:** Für `SHGetKnownFolderPath(FOLDERID_LocalAppData)` und den nativen Ordnerdialog mussten in einem umgeleiteten `USERPROFILE` die Standardordner `AppData\Local`, `AppData\Roaming`, `Desktop`, `Documents` und `Downloads` existieren (sonst meldet Tauri `unknown path`).
- **Firefox (M5):** `winget list --name Firefox` fand keine Installation; nicht unaufgefordert installiert. `DUKA_HANDOFF_PREVIEW` mit `tests/handoff.test.mjs` wurde unter Windows erfolgreich erzeugt (`131.942` Bytes).
- **Weiterhin offen:** Firefox-Prüfung (M5), macOS-Build/-Abnahme inkl. PR-#40-Fehler in `google.test.mjs`, produktive Code-Signierung und macOS-Notarisierung sowie echte Online-Agententests mit freigegebenen API-Schlüsseln (OpenCode-Gratiskontingent, Claude, Google).

## WebKit-Fix, Agenten-Runtimes und natives Fenster in 0.2.14

- **WebKit-Bug gefunden und behoben:** Bei der ersten Prüfung in echtem WebKitGTK 2.52.6 (`xvfb-run` + `WebKit2.WebView`) blieb ein fester, anpassbarer Rahmen bei 390 px Containerbreite auf `900 × 540 px` (`zoom: 1`), obwohl `CSS.supports` den Ausdruck `min(1,tan(atan2(100cqw,900px)))` als gültig meldete.
- Die Skalierung nutzt jetzt `zoom: calc(min(100cqw, <breite>px) / <breite>px)`. Damit stimmen alle 8 Prüfabschnitte (`Duka · Layout OK`, 390 × 234 px bei 390 px sowie 900 × 540 px bei 900 und 1200 px, 3 Schriften, je 221 Containerbreiten für gemischte Zeilen und verschachtelte Umbrüche) sowohl in **WebKitGTK 2.52.6** als auch in **Chromium** überein.
- Das neue Hilfsskript `apps/desktop/tests/webkit-check.py` wiederholt diese WebKit-Prüfung ohne zusätzliche Abhängigkeiten (nur `xvfb-run` und das ohnehin für Tauri installierte `libwebkit2gtk-4.1`).
- **Aktualisierte lokale Agenten-Runtimes geprüft:** `agent-flow.mjs` bestand mit Codex `0.179.0` und OpenCode `2.6.7` (`Codex OK`, `OpenCode OK`). `google-acp.mjs` bestand mit Antigravity `1.6.3` (8 Gemini-Modelle, Bildunterstützung, Modell- und Aufwandswechsel bestätigt).
- **Natives Linux-Fenster und Belastungstest:** `duka-desktop` startete im isolierten Profil unter `xvfb-run` fehlerfrei und öffnete das Fenster `"Duka"` in `1440x900`. Der Bild-Benchmark (`benchmark-open.mjs --images --timing-only`, 8 Bilder / 4,14 MB) lieferte einen Median von `551 ms` (Digest `04d5f761…`).
- **Tests und Paket:** 80 automatisierte Tests (22 Schema, 32 Engine, 26 Desktop), Update- und beide Offline-Abnahmetests bestanden. `Duka-0.2.14-Linux-amd64.deb` (`77,83 MiB`, gebaut mit `CARGO_PROFILE_DEV_DEBUG=0`, unsigniert): 106 Paketdateien verifiziert, Paketwechsel von `0.2.13` auf `0.2.14` sowohl entpackt als auch über isoliertes `dpkg --unpack`/Entfernen bestanden (`needrestart`-Meldung wie erwartet ohne Root-Rechte), nativer Selbsttest ohne System-Node bestanden.
- **Weiterhin extern blockiert bzw. hier nicht verfügbar:** Firefox-Prüfung (nicht installiert), native Windows- und macOS-Tests (nur Linux vorhanden), produktive Code-Signierung und macOS-Notarisierung sowie echte Online-Abnahmen für OpenCode (Gratiskontingent), Claude und Google (keine API-Schlüssel im Schlüsselspeicher).

## Verschachtelte Umbrüche und gemischte Zeilen in 0.2.13

- Der anpassbare HTML- und JSX-Export berücksichtigt jetzt verschachtelte horizontale Rahmen mit Umbruch (`wrap` in `wrap`) sowie Zeilen mit gemischten festen und flexiblen (`fill`) Elementen.
- Ein verschachtelter flexibler Rahmen darf bei breiterem Außenrahmen über seine ursprüngliche Entwurfsbreite hinauswachsen und nutzt die verfügbare Innenbreite für die Umbruchberechnung. Feste Elemente behalten `shrink-0` ohne Container-Abfrage, flexible Elemente teilen sich den verbleibenden Platz (`calc((100% - ...)/n)`).
- Im Browser (Chromium über `openbot_browser`) bestanden alle 8 Prüfabschnitte (`Duka · Layout OK`): feste und skalierte Exporte, 221 Containerbreiten (100 bis 320 px) für gemischte feste/flexible Zeilen in einer gepolsterten Spalte sowie 221 Breiten für einen umbruchfähigen Rahmen innerhalb eines umbruchfähigen Außenrahmens (ohne Überlappung mit Geschwisterelement).
- 22 Schema-, 32 Engine- und 26 Desktop-Tests (insgesamt 80 automatisierte Tests) bestanden. Update- und beide Offline-Abnahmetests bestanden.
- Linux-Paket (`78,24 MiB`, Debug-Binärdatei ohne `debug_info`, unsigniert): 106 Paketdateien verifiziert, Paketwechsel von 0.2.12 auf 0.2.13 mit Erhalt von Projekt, CLI und Skill geprüft sowie nativer Selbsttest ohne System-Node bestanden.
- Offen bleiben weiterhin WebKit/Firefox-Prüfungen, native Windows- und macOS-Läufe, produktive Signaturen sowie Online-Tests für OpenCode, Claude und Google.

## Gemischte Ausgangsbreiten in 0.2.12

- Der anpassbare HTML- und JSX-Export berechnet für horizontale Rahmen mit Umbruch die Breiten, bei denen ein weiteres Element in die Zeile passt. Die Ausgangsbreiten bestimmen den Umbruch. Danach teilen sich die Elemente den Platz gleichmäßig.
- Beispiel mit 80, 100 und 100 px Ausgangsbreite und 10 px Abstand. Bei 189 px stehen alle drei Elemente untereinander. Bei 190 px teilen sich zwei Elemente die erste Zeile mit je 90 px. Die zweite Zeile nutzt alle 190 px.
- Die Regeln gelten für den äußeren Rahmen mit ausschließlich flexiblen Elementen und positiven Ausgangsbreiten. Bei mehr als 48 Elementen oder mehr als 64 Breitenbereichen bleibt die bisherige Näherung erhalten. Die Zielseite braucht Tailwind und CSS-Containerabfragen.
- Gleiche Regeln benachbarter Bereiche werden zusammengefasst. Im synthetischen Test mit 24 Elementen sank der HTML-Umfang innerhalb dieser Entwicklung von 121.185 auf 35.813 Zeichen.

- Browserprüfung bestanden. HTML und React stimmten bei jeder ganzzahligen Containerbreite von 100 bis 320 px für alle drei Rechtecke mit der Engine überein. Ab 221 px blieb die Entwurfsbreite maßgeblich.
- 21 Schema-, 32 Engine- und 26 Desktop-Tests bestanden. Nach der Zusammenfassung der Regeln wurden Schema, Übergabetest und Browser erneut geprüft. 106 Paketdateien, nativer Selbsttest und isolierter Paketwechsel von 0.2.11 mit anschließender Entfernung bestanden. Der Systemdienst needrestart konnte im isolierten Test keine Markierungsdatei schreiben.

## Anpassbare Exportbreite in 0.2.11

- Im Projektmenü gilt „HTML & JSX an Breite anpassen“ für die aktuelle und die freigegebene Version. Standard bleibt die Entwurfsbreite. PNG und SVG bleiben unverändert. Eine ältere Engine ohne Unterstützung löst vor dem Schreiben einen Hinweis aus.
- Im Browser wurde der feste Entwurf von 900 × 540 px bei 390 px auf 390 × 234 px verkleinert. Bei 900 und 1200 px blieb die Originalgröße erhalten. HTML und die mit React gerenderte JSX-Komponente wurden separat gemessen. Die Skalierung verkleinert auch Schrift. Für eigenständige mobile Ansichten sind weitere Layoutentscheidungen nötig.
- Automatische Rahmen können schmaler werden. Der horizontale Testrahmen mit Umbruch wuchs bei Bedarf in der Höhe. Bei 100 und 215 px entstanden drei Zeilen, bei 221 und 320 px zwei. Gemischte Elemente verwenden die im Entwurf berechneten Anteile. Die Umbruchgrenzen können deshalb von einer neu berechneten Engine-Ansicht abweichen.
- 79 Tests bestanden. Projektmenü im Browser mit simuliertem Desktop-Anschluss bedient. Der Linux-Selbsttest ohne System-Node und die Prüfung von 106 Paketdateien bestanden. Der native Speicherdialog bleibt separat zu prüfen.

## Flexible Zeilen und Spalten in 0.2.10

- Der HTML- und React-Export berücksichtigt horizontale und vertikale Umbrüche. Mehrere Zeilen bleiben am Anfang des Rahmens ausgerichtet. Flexible Elemente behalten auch halbe Pixel.
- Im Browser stimmten Position und Größe von 18 Elementen der synthetischen React-Seite nach dem Laden von drei lokalen Schriften bei Fensterbreiten von 390, 900 und 1200 px mit der Engine überein. Der äußere Rahmen blieb 900 px breit und ragte bei 390 px über das Fenster hinaus.
- Bei 100, 215 und 320 px Containerbreite bildeten drei gleich große Elemente drei, zwei und eine Zeile ohne horizontalen Überlauf. Bei 215 px teilten sich zwei Elemente die erste Zeile mit jeweils 102,5 px und 10 px Abstand. Der Test prüft hier Zeilenzahl und Breiten. Bei gemischten Ausgangsgrößen ist die Aufteilung für die Entwurfsgröße geprüft.
- 21 Schema-, 32 Engine- und 26 Desktop-Tests bestanden. Im entpackten Linux-Paket stimmten 106 Dateien mit der Paketliste überein. Der Selbsttest lief mit leerem PATH einschließlich Wiederherstellung und PNG-Export.

## Übergabe an React und HTML in 0.2.9

- Bei automatischen Layouts berücksichtigt der Export die Richtung des übergeordneten Rahmens. Eine Überschrift mit voller Breite und fester Höhe behält in einer Spalte ihre Höhe. Flexible Elemente teilen sich den verbleibenden Platz auf der richtigen Achse.
- Die synthetische React-Testseite lud IBM Plex Sans, Plus Jakarta Sans und IBM Plex Mono lokal. Position und Größe aller sechs geprüften Elemente stimmten im Browser mit der Engine überein. Das Zielprojekt muss die Schriftarten bereitstellen.
- Der Test lässt sich mit der optionalen HTML-Ausgabe wiederholen. Die Seite vergleicht nach dem Laden der Schriften die tatsächlichen Maße mit der gespeicherten Duka-Geometrie.
- 21 Schema-, 32 Engine- und 26 Desktop-Tests bestanden. Alle 106 Paketressourcen wurden verglichen. Der Linux-Selbsttest lief ohne System-Node. Die Entwicklungsvorschau ist unsigniert.

## Online-Abnahme · 21. Dezember 2026

- **Offline-Probelauf** Beide Aufträge mit synthetischer Anleitung liefen lokal bis zum erneuten Öffnen. Eine zusätzlich eingeschleuste Testreferenz und ein Modell ohne Gratis-Kennung führten jeweils zum Abbruch vor dem Versand. Die Online-Abnahme bleibt separat.
- **OpenCode · Online-Abnahme offen.** Um 13:52 Uhr Berliner Zeit bestätigte OpenCode Nemotron 3.5 Super VL als kostenloses Modell. Beim einmaligen Test mit synthetischen Daten meldete OpenCode erneut ein erschöpftes Gratiskontingent und rund 71 Minuten Wartezeit. Der vollständige Ablauf vom Erstellen über die Textänderung und Versionsprüfung bis zum erneuten Öffnen bleibt online unbestätigt. Kein weiterer Versuch geplant.
- **Google** hat keinen verfügbaren Gemini-API-Schlüssel im Schlüsselspeicher oder in der Startumgebung. Die Desktop-Verbindung stoppte vor einer Modellanfrage. Ein echter Generierungstest bleibt offen.

## Nächste Abnahmen in Reihenfolge

1. **Native Pakete** · Auf Windows das erzeugte NSIS-Paket entpacken, auf macOS die App an einen Pfad mit Leerzeichen und Umlaut kopieren. Ressourcen und native Zeichenbibliothek mit dem Build vergleichen und den Selbsttest ausführen. Die sechs lokalen Tests für Verzeichnisstruktur und Prozessorarchitektur bilden die Plattformen mit Testdateien nach.
2. **Installationszyklus** · In frischen Testumgebungen ohne System-Node installieren. Projekt anlegen, Agent anmelden, zweiten Screen erstellen, App schließen und neu starten. Nach Update und Deinstallation Projekt und gemeinsame CLI erneut öffnen. Keine Nutzerdaten für den Test verwenden.
3. **Signierung** · Freigabebuilds getrennt von Debug-Paketen erzeugen. Windows-Herausgebersignatur und macOS-Signierung einschließlich Notarisierung auf den jeweiligen Systemen prüfen. Für die Verteilung erst danach das endgültige Paket mit einem separat signierten Manifest versehen. Den vertrauenswürdigen öffentlichen Schlüssel unabhängig vom Download bereitstellen.
4. **Updates** · Für Engine und Skill den vorgesehenen öffentlichen Schlüssel in einen Freigabebuild einbinden. Updates getrennt ausliefern, Versionsrückschritt und defekte Pakete ablehnen. Die lokale Testsignatur wird nicht für Veröffentlichungen verwendet. Ein gehosteter Update-Kanal ist offen.
5. **Weitere Agenten und Belastung** · OpenCode mit freigegebenem Anbieter testen. Claude mit freigegebenem API-Budget prüfen. Google mit einem freigegebenen API-Konto testen und die Isolation des CLI-Prozesses separat prüfen. Den vorbereiteten Bildtest unter Windows und macOS ausführen. Zeit bis zur tatsächlichen Anzeige im nativen Fenster messen.

## Belastung und Paketwechsel · Linux

- Bei 17 übereinanderliegenden Bildern von jeweils 1024 × 1024 Pixeln belegen die ersten 16 Trefferflächen zusammen 2 MiB vor der Textkodierung. Die letzte Ebene bleibt über ihre geometrische Fläche und die Ebenenliste verfügbar.
- In einer temporären Paketumgebung wurde ein Projekt mit einem zur Hälfte transparenten Bild unter 0.2.7 angelegt, mit 0.2.8 geöffnet und nach Entfernung der Desktop-App erneut mit der eigenständigen CLI gelesen. Projektindex und PNG blieben bytegleich. Die neue Engine erkannte die transparenten Pixel im alten Projekt auch nach Entfernung der App.
- Beim Paketwechsel konnte der Systemdienst needrestart seine Statusdatei mangels Berechtigung nicht schreiben. Der Paketwechsel selbst lief durch. Eine separate Neuinstallation mit entpackten Kopien durchlief dieselben Prüfungen ohne Systemdienst. Die Konfiguration von Systemabhängigkeiten und der native Fensterstart bleiben offen.

## Auswahl auf dem Canvas in 0.2.8

- Klicks auf vollständig transparente Bildpixel, freie Bildränder und Strichlücken gelangen zur darunterliegenden Ebene. Eine Hintergrundfüllung bleibt auswählbar. Im Browser mit simulierter Desktop-Verbindung und echter Engine-Vorschau wurden die Bildfläche und das darunterliegende Rechteck nacheinander als Chat-Kontext ausgewählt.
- Die Engine nutzt ihren eigenen Renderer für die Trefferflächen. Auch Pfade, Ellipsen und Polygone berücksichtigen jetzt das Strichmuster beim Zeichnen. Bereits gespeicherte PNG-Vorschauen bleiben bis zum nächsten Rendern unverändert.
- Pro Vorschau werden höchstens 16.777.216 Pixel auf Deckung geprüft. Für weitere Flächen, die nicht mehr ins Budget passen, bleibt die geometrische Auswahl aktiv. Die Ebenenliste bleibt verfügbar.
- Beim Speichern kann die Engine vollständig deckende Bildquellen vermerken. Alte Projekte funktionieren ohne diesen Hinweis. Im lokalen Test mit acht Fotos und 320 weiteren Elementen sank die mittlere Öffnungszeit (Median) von 589 ms mit ungefilterter Pixelprüfung auf 482 ms. Vor der Erweiterung waren es 471 ms. Alle drei Läufe lieferten dieselbe Vorschau. Die Zeit bezieht sich auf den CLI-Aufruf ohne Fenster.
- Linux-Paket entpackt, alle 106 Ressourcen abgeglichen und den Selbsttest ohne System-Node ausgeführt. Die Entwicklungsvorschau ist unsigniert.

## Google über Antigravity in 0.2.7

- Google ist im Startbildschirm und in der gemeinsamen Auswahl für Anbieter, Modell und Denkaufwand verfügbar. Die Verbindung erfordert die separate Antigravity CLI und einen Gemini-API-Schlüssel. Duka verwendet keine bestehende Google-Browseranmeldung.
- Die echte CLI meldete im entpackten Linux-Paket acht Gemini-Modelle. Sie bestätigte auch den Wechsel von Modell und Denkaufwand im separaten Test. Der Testschlüssel prüft den Protokollablauf. Über die tatsächlich freigeschalteten Modelle entscheidet das Konto.
- Der lokale Testdienst simulierte den Prompt, die Bildübergabe und die Textänderung. Duka renderte beide Versionen und öffnete die zweite erneut. Abbruch, unerlaubte Zugriffe und der Wechsel in den Modus für automatische Änderungen wurden getestet. Die Oberfläche wurde mit einer simulierten Desktop-Verbindung geprüft.
- 26 Desktop-Tests, lokale Codex- und OpenCode-Durchläufe sowie der Linux-Selbsttest ohne System-Node bestanden.
- Vor einer Freigabe bleiben die echte Online-Generierung, die Prüfung der Betriebssystemrechte und die nativen Plattformtests offen. Die Linux-Vorschau ist unsigniert.

## Agenten und Paket in 0.2.6

- Claude Code steht im gemeinsamen Menü mit Sonnet und Opus sowie drei Stufen für den Denkaufwand. Die lokale Vorprüfung erkennt CLI-Funktionen und einen gesetzten API-Schlüssel. Das Konto und die Modellfreigaben bleiben ungeprüft. Ein Abo allein reicht für diesen Adapter nicht.
- Die echte Claude-CLI lief gegen einen lokalen Testdienst. Geprüft wurden Bildübergabe, Fortschritt, Modellwechsel, Abbruch, abgewiesener Werkzeugaufruf, Erstellen, Ändern und erneutes Öffnen. Das Menü wurde im Browser mit simulierter Desktop-Verbindung geprüft.
- OpenCode lieferte online eine Modellliste. Die Generierung mit synthetischen Testdaten stoppte am Gratislimit (HTTP 429). Duka zeigt die Wartezeit an, sofern der Anbieter sie meldet. Kein automatischer Wechsel zu kostenpflichtigen Modellen.
- [Google hat Gemini CLI für Privatkonten abgelöst](https://github.com/google-gemini/gemini-cli/discussions/28017). Der lokale Protokolltest mit Antigravity bestätigt ACP 1 und gemeldete Bildunterstützung. Noch keine Anmeldung, kein Prompt und keine Freigabe im Menü. Vorher Werkzeugzugriffe und Sitzungsisolation prüfen.
- 25 Desktop-Tests, lokale Abläufe für Codex und OpenCode sowie der Offline-Abnahmetest bestanden. Das entpackte Linux-Paket lief ohne System-Node durch den Selbsttest einschließlich Wiederherstellung. Keine produktive Signatur.

## Übergabe, Canvas und lokale Installation in 0.2.5

- Die HTML- und JSX-Ausgabe behält freie Positionen relativ zum übergeordneten Element bei. Das Testprojekt wurde aus einer freigegebenen JSX-Version mit React und Tailwind 3 gerendert. Die Überschrift stand im Browser bei x = 64 und y = 56 mit 710 × 70 Pixeln. Die Schriftfamilie IBM Plex Sans wird als CSS-Eigenschaft übergeben. Die Schriftdateien muss das Zielprojekt bereitstellen.
- Bei diagonalen Linien trifft die Auswahl den Strich. Getestet wurden beide Richtungen und Klicks neben dem Strich. Gestrichelte Linien werden als durchgehend behandelt.
- Fehlen Dateien in der gemeinsamen Startkopie oder stimmen Größe oder Dateityp nicht, legt Duka eine Ersatzkopie an. Beim Test mit einer gekürzten Engine blieb der Projektindex unverändert. Die Prüfung erkennt keine gleich großen Inhaltsänderungen. Signierte Updates wurden getrennt getestet.
- Linux hat die Pakete 0.2.4 und 0.2.5 in einer temporären Paketdatenbank nacheinander entpackt und Duka wieder entfernt. CLI und Skill blieben benutzbar, Index und Vorschaubild bytegleich. Der Systemdienst needrestart durfte seine globale Markierung nicht schreiben. Abhängigkeiten wurden nicht systemweit konfiguriert.
- 74 automatisierte Tests bestanden. Codex und OpenCode liefen mit einem lokalen Testdienst. Der native Linux-Selbsttest lief ohne Fenster. Das echte Paketmanifest wurde mit einem einmaligen Testschlüssel geprüft. Das Paket bleibt eine unsignierte Entwicklungsvorschau.

## Auswahl und Paketwechsel in 0.2.4

Die Engine liefert optionale Konturen für abgerundete Elemente, Ellipsen, Polygone und Pfade. Die App verwendet sie für Treffer und Auswahlrahmen. Ältere Engines behalten die bisherige Auswahl. Geprüft wurden unter anderem ein gedrehter Rahmen, ein verdecktes Kind, ein Pfad mit Aussparung und ein offener Strich. Im Browser mit simulierter Desktop-Verbindung und echter Engine-Vorschau trafen vier Klicks die erwarteten Ebenen. Inspector und Chat-Kontext folgten der Auswahl.

Beim Wechsel der entpackten Linux-Pakete von 0.2.3 auf 0.2.4 sowie einer erneuten Einrichtung von 0.2.4 blieben Projektindex und PNG-Vorschau bytegleich. Nach Entfernen der App-Kopie waren die gemeinsame CLI und der Skill weiter vorhanden. Der Test läuft in einem Wegwerfprofil ohne System-Node im Suchpfad. Die systemweite Paketverwaltung wurde nicht betätigt.

Der Linux-Test mit acht synthetischen PNGs (4.140.624 Bytes) und 320 Textebenen ergab nach einem Aufwärmlauf über fünf Abrufe einen Median von 471 ms und 177.472 KiB Spitzenbedarf pro CLI-Prozess. Die Vorschau blieb bytegleich zum ersten Messlauf mit 445 ms. Ein Geschwindigkeitsgewinn ist nicht belegt. Die Zeit bis zur Anzeige im Fenster bleibt offen.

## Screen retten in 0.2.3

Im Menü **Projekte → Screen retten** eine ruhende Sicherung samt .duka wählen. Screen und Version auswählen und einen leeren Zielordner außerhalb der Sicherung angeben. Duka prüft den Projektindex und die Prüfsumme der Version. Erst nach erfolgreichem Import und Erzeugen der Vorschau wird das neue Projekt im Ziel abgelegt. Es enthält den gewählten Entwurf als Version 1 ohne Verlauf, Freigaben oder Komponentenverknüpfungen.

Im Linux-Paket wurde die erste von vier Versionen trotz unterbrochenem Speichervorgang in ein neues Projekt übernommen, mit der ursprünglichen PNG-Vorschau verglichen und erneut geöffnet. Der Dialog wurde im Browser mit simulierten Antworten auf Auswahl, Fehler und erneute Eingabe geprüft. Die nativen Ordnerdialoge sind noch auf den drei Zielsystemen zu testen.

## Unterbrochene Schreibvorgänge in 0.2.2

Die Engine bereitet alle Dateien und Sicherungen vor, bevor sie die erste Projektdatei ersetzt. Der Projektindex wird zuletzt ersetzt. Wenn das Zurücksetzen fehlschlägt, bleiben die Sicherungen erhalten. Duka blockiert den normalen Projektzugriff bei einer Sperre oder einem zurückgelassenen Speicherordner. Die App löscht solche Dateien nicht automatisch.

Getestet wurden ein Fehler beim Ersetzen des Index, ein zusätzlicher Fehler beim Zurücksetzen und ein Prozessabbruch vor dem Indexwechsel. Beim Abbruch ließ sich der letzte im Index gespeicherte Screen aus einer Testkopie lesen und in ein neues Projekt importieren. Die PNG-Vorschau blieb bytegleich.

Das Hilfsprogramm `engine/rescue.mjs` ist Teil des Quellcodes. Es benötigt einen lesbaren Projektindex und eine passende historische Designdatei. Es rekonstruiert einzelne Entwürfe. Der vollständige Verlauf, Freigaben und Komponentenverknüpfungen werden dabei nicht übertragen. Tests bei Stromausfall sind offen.

## Leistung und Übergabe in 0.2.1

Für einen synthetischen Screen mit 480 Textebenen (1600 × 2400 Pixel) brauchte der Abruf von Projektübersicht und Vorschau unter Linux im Median 279 ms. Vor der Änderung waren es 788 ms. Pro Stand wurde ein Aufwärmlauf verworfen und über fünf weitere Läufe gemessen. Der Median des maximalen Speicherbedarfs eines einzelnen Engine-Prozesses sank von 121.236 auf 111.172 KiB. Die Messung endet nach dem Einlesen der Antwort und umfasst keine Fensterdarstellung.

Die Engine liest Übersicht und aktuelle Vorschau unter derselben Projektsperre. Sie berechnet die Geometrie ohne zusätzlichen SVG-Export. Die Vorschau war vor und nach der Änderung bytegleich (590.321 Byte einschließlich PNG, Ebenen und Bearbeitungsdaten). Der neue Host hat den Selbsttest auch mit der Engine aus 0.2.0 bestanden.

Der React-Test verwendet einen Screen mit führender Zahl im Namen und einen Text mit geschweiften Klammern. Der Test bestätigt, dass nach einer weiteren Änderung weiterhin der freigegebene Text exportiert wird.

## Nachweise im Quellcode

- Die Paket- und Plattformprüfungen stehen in `.github/workflows/desktop.yml` und `apps/desktop/tests/package-layout*.mjs`.
- `apps/desktop/tests/online-flow.mjs` läuft standardmäßig offline. Der Online-Modus benötigt eine ausdrückliche Auswahl von Anbieter, Modell und Denkaufwand.
- `apps/desktop/tests/update-flow.mjs` prüft die Komponenten mit kurzlebigen Testschlüsseln. `apps/desktop/desktop-manifest.mjs` bereitet eine externe Signatur für ein vollständiges Archiv vor und prüft sie.
- Der Signaturtest des Linux-Archivs 0.2.0 nutzte einen einmaligen Schlüssel im Arbeitsspeicher. Das beigefügte Manifest enthält Dateiname, Größe, Ziel, Version und SHA-256. Es enthält keine produktive Signatur.
