import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Channel, invoke, isTauri } from "@tauri-apps/api/core";
import {
  ArrowUp,
  Undo2,
  LayoutGrid,
  Redo2,
  Check,
  ChevronDown,
  ChevronUp,
  FolderOpen,
  Download,
  Hand,
  History,
  ImagePlus,
  Layers,
  Minus,
  MousePointer2,
  Plus,
  Scan,
  Square,
  Monitor,
  RefreshCw,
  X,
  Focus,
} from "lucide-react";
import "@fontsource/ibm-plex-sans/latin-400.css";
import "@fontsource/ibm-plex-sans/latin-500.css";
import "@fontsource/ibm-plex-sans/latin-600.css";
import "@fontsource/ibm-plex-sans/latin-700.css";
import mark from "../mark.svg";
import "./style.css";

import { Inspector, type Box } from "./Inspector";
type Intent = "auto" | "edit" | "new" | "variant";
type Project = {
  componentWarning?: string;
  recent?: string[];
  openedPath?: string;
  recentError?: string;
  name: string;
  id: string;
  screens: {
    id: string;
    name: string;
    version: number;
    approved: number | null;
    undo: boolean;
    redo: boolean;
    sha256: string;
  }[];
  revision: number;
  preview: null | {
    width: number;
    height: number;
    boxes: Box[];
    png: string;
    version: number;
  };
  history: {
    provider?: string;
    prompt: string;
    note: string;
    screen: string;
    revision: number;
  }[];
  historyError?: string;
};
const providers = ["Codex", "OpenCode", "Claude Code", "Google"] as const;
type Provider = (typeof providers)[number];
type Model = {
  preferred?: boolean;
  id: string;
  name: string;
  efforts: string[];
  standard: string;
};
type Menu =
  "models" | "project" | "layers" | "history" | "screens" | "context" | null;
const labels: Record<string, string> = {
  auto: "Auto",
  minimal: "Minimal",
  low: "Niedrig",
  medium: "Mittel",
  high: "Hoch",
  xhigh: "Sehr hoch",
  none: "Aus",
};
const effortLabel = (e: string) => labels[e] || e;
function request<T>(
  action: string,
  data: object = {},
  status = (s: string) => {},
) {
  if (!isTauri())
    return Promise.reject(new Error("Bitte Duka als Desktop-App starten."));
  const progress = new Channel<string>();
  progress.onmessage = status;
  return invoke<T>("request", { action, data, progress });
}
const hitContext = document.createElement("canvas").getContext("2d");
const outlines = new WeakMap<Box, Path2D>();
const masks = new WeakMap<Box, string>();
function containsPoint(b: Box, x: number, y: number) {
  const mask = b.coverage;
  if (mask) {
    const col = Math.floor(x) - mask.x,
      row = Math.floor(y) - mask.y;
    if (col < 0 || row < 0 || col >= mask.width || row >= mask.height)
      return false;
    let bytes = masks.get(b);
    if (bytes === undefined) {
      bytes = atob(mask.bits);
      masks.set(b, bytes);
    }
    const index = row * mask.width + col;
    if (!(bytes.charCodeAt(index >> 3) & (1 << (index & 7)))) return false;
  }
  if (b.hit && hitContext) {
    let shape = outlines.get(b);
    if (!shape) {
      shape = new Path2D(b.hit.d);
      outlines.set(b, shape);
    }
    return hitContext.isPointInPath(shape, x, y, b.hit.rule);
  }
  if (!b.polygon)
    return x >= b.x && x <= b.x + b.width && y >= b.y && y <= b.y + b.height;
  return b.polygon.every(([a, c], i, points) => {
    const [u, v] = points[(i + 1) % points.length];
    return (u - a) * (y - c) - (v - c) * (x - a) >= -0.01;
  });
}
function App() {
  const [project, setProject] = useState<Project>();
  const [adaptive, setAdaptive] = useState(false);
  const [menu, setMenu] = useState<Menu>(null);
  const rescueDialog = useRef<HTMLDialogElement>(null);
  const [backup, setBackup] = useState<{
    name: string;
    fingerprint: string;
    screens: { id: string; latest: number }[];
  }>();
  const [screenIndex, setScreenIndex] = useState(0);
  const [rescueVersion, setRescueVersion] = useState("");
  const [rescueError, setRescueError] = useState("");
  const chosen = backup?.screens[screenIndex];
  async function pickBackup() {
    if (active.current) return;
    active.current = true;
    setBusy("Sicherung wird gelesen …");
    setRescueError("");
    try {
      const result = await request<typeof backup | null>("recoveryList");
      if (!result) return;
      setBackup(result);
      setScreenIndex(0);
      setRescueVersion(String(result.screens[0].latest));
    } catch (e) {
      setRescueError(String(e));
    } finally {
      active.current = false;
      setBusy("");
    }
  }
  const setup = useRef<HTMLDialogElement>(null);
  const [installAgent, setInstallAgent] = useState(false);
  const [provider, setProvider] = useState<Provider>("Codex");
  const [models, setModels] = useState<Model[]>([]);
  const [model, setModel] = useState<Model>();
  const [effort, setEffort] = useState("");
  const [busy, setBusy] = useState("");
  const approval = useRef<HTMLDialogElement>(null);
  const [approving, setApproving] = useState(false);
  const restoreDialog = useRef<HTMLDialogElement>(null);
  const [restoring, setRestoring] = useState(false);
  const versions = useRef<HTMLDialogElement>(null);
  const [snapshot, setSnapshot] = useState<{
    otherId?: string;
    version: number;
    png: string;
    sha256: string;
  }>();
  const otherScreen = project?.screens.find(
    (screen) => screen.id === snapshot?.otherId,
  );
  const [loadingVersion, setLoadingVersion] = useState(false);
  const [versionError, setVersionError] = useState("");
  const [compare, setCompare] = useState(false);
  const clarify = useRef<HTMLDialogElement>(null);
  const consent = useRef<HTMLDialogElement>(null);
  const consented = useRef(false);
  const [newScreen, setNewScreen] = useState(false);
  const [includeHistory, setIncludeHistory] = useState(false);
  const historyChoice = (
    <label className="history-choice">
      <input
        type="checkbox"
        checked={includeHistory}
        disabled={!!busy}
        onChange={(event) => setIncludeHistory(event.target.checked)}
      />
      <span>
        Bis zu 5 frühere Aufträge und Antworten zum aktuellen Screen als Text an
        {provider} senden
      </span>
    </label>
  );
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const clearDialog = useRef<HTMLDialogElement>(null);
  async function clearHistory() {
    if (active.current) return;
    active.current = true;
    try {
      await request("clearHistory");
      setIncludeHistory(false);
      setProject(
        (old) => old && { ...old, history: [], historyError: undefined },
      );
      setError("");
    } catch (e) {
      setError(String(e));
    } finally {
      active.current = false;
      clearDialog.current?.close();
    }
  }
  const [inspecting, setInspecting] = useState(false);
  const [selection, setSelection] = useState<Box>();
  const [overview, setOverview] = useState<{
    page: number;
    items: { id: string; version: number; png: string }[];
  }>();
  const [pan, setPan] = useState(false);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [size, setSize] = useState([innerWidth, innerHeight]);
  const picker = useRef<HTMLInputElement>(null);
  const [dropping, setDropping] = useState(false);
  const editor = useRef<HTMLDivElement>(null);
  const dragging = useRef<{ x: number; y: number } | null>(null);
  const active = useRef(false);
  const [recent, setRecent] = useState<string[]>([]);
  const openedPath = useRef("");
  const recentChanged = useRef(false);
  useEffect(() => {
    request<string[]>("recent")
      .then((paths) => {
        if (!recentChanged.current && Array.isArray(paths)) setRecent(paths);
      })
      .catch(() => setError("Projektliste konnte nicht geladen werden."));
  }, []);
  async function forget(recentPath: string) {
    if (active.current) return;
    active.current = true;
    try {
      const paths = await request<string[]>("forgetRecent", { recentPath });
      recentChanged.current = true;
      setRecent(paths);
      setError("");
    } catch (e) {
      setError(String(e));
    } finally {
      active.current = false;
    }
  }
  const stamp = useRef("");
  const view = project?.preview;
  const current = project?.screens.find((s) => s.id === project.id);
  const fit = view
    ? Math.min(1, (size[0] - 200) / view.width, (size[1] - 360) / view.height)
    : 1;
  async function showScreens(page: number) {
    if (!project || active.current) return;
    active.current = true;
    setMenu(null);
    setBusy("Screens werden geladen …");
    setError("");
    try {
      const items = await request<
        { id: string; version: number; png: string }[]
      >("thumbnails", { page, revision: project.revision });
      setOverview({ page, items });
      setPan(false);
      setOffset({ x: 0, y: 0 });
      setZoom(1);
    } catch (error) {
      setError(String(error));
    } finally {
      active.current = false;
      setBusy("");
    }
  }
  async function travel(action: "undo" | "redo") {
    if (active.current || !view || !project || !current?.[action]) return;
    active.current = true;
    setBusy("Version wird geladen …");
    setError("");
    setMenu(null);
    try {
      const next = await request<Project>(action, {
        id: project.id,
        revision: project.revision,
        version: view.version,
      });
      setOverview(undefined);
      setProject(next);
      setSelection(next.preview?.boxes.find((box) => box.id === selection?.id));
      syncReferences(next);
    } catch (e) {
      setError(String(e));
    } finally {
      active.current = false;
      setBusy("");
    }
  }
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (
        !(e.ctrlKey || e.metaKey) ||
        e.altKey ||
        e.isComposing ||
        e.defaultPrevented ||
        document.querySelector("dialog[open]") ||
        (e.target instanceof Element &&
          e.target.closest("input,textarea,select,[contenteditable]"))
      )
        return;
      const key = e.key.toLowerCase();
      if (key !== "z" && key !== "y") return;
      e.preventDefault();
      void travel(key === "y" || e.shiftKey ? "redo" : "undo");
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  });
  async function changeStyle(changes: Record<string, string | number>) {
    if (!project || !view || !selection || active.current) return;
    active.current = true;
    setBusy("Änderungen werden gespeichert …");
    setError("");
    try {
      const updated = await request<Project>("changeStyle", {
        id: project.id,
        revision: project.revision,
        version: view.version,
        nodeId: selection.id,
        changes,
      });
      setProject(updated);
      syncReferences(updated);
      setSelection(
        updated.preview?.boxes.find((box) => box.id === selection.id),
      );
    } catch (error) {
      setError(String(error));
    } finally {
      active.current = false;
      setBusy("");
    }
  }
  async function approveVersion() {
    if (!project || !snapshot || snapshot.otherId || active.current) return;
    active.current = true;
    setApproving(true);
    try {
      const updated = await request<Project>("approve", {
        id: project.id,
        revision: project.revision,
        version: snapshot.version,
        sha256: snapshot.sha256,
        confirmed: true,
      });
      setProject(updated);
      setError("");
    } catch (error) {
      setVersionError(String(error));
    } finally {
      active.current = false;
      setApproving(false);
      approval.current?.close();
    }
  }
  async function restoreVersion() {
    if (
      !project ||
      !snapshot ||
      snapshot.otherId ||
      !view ||
      snapshot.version >= view.version ||
      active.current
    )
      return;
    active.current = true;
    setRestoring(true);
    try {
      const restored = await request<Project>("restore", {
        id: project.id,
        revision: project.revision,
        version: snapshot.version,
      });
      setOverview(undefined);
      setProject(restored);
      setSelection(undefined);
      setOffset({ x: 0, y: 0 });
      setZoom(1);
      setError("");
      restoreDialog.current?.close();
      versions.current?.close();
    } catch (e) {
      restoreDialog.current?.close();
      setVersionError(String(e));
    } finally {
      active.current = false;
      setRestoring(false);
    }
  }
  async function showVersion(version: number, otherId?: string) {
    if (!project || !view || active.current) return;
    setMenu(null);
    setVersionError("");
    if (!versions.current?.open) {
      setCompare(false);
      versions.current?.showModal();
    }
    if (!otherId && version === view.version) {
      setCompare(false);
      setSnapshot({ version, png: view.png, sha256: current!.sha256 });
      return;
    }
    active.current = true;
    setLoadingVersion(true);
    try {
      const result = await request<{
        version: number;
        png: string;
        sha256: string;
      }>("versionPreview", {
        id: otherId ?? project.id,
        revision: project.revision,
        version,
      });
      if (versions.current?.open) {
        setSnapshot({ ...result, otherId });
        if (otherId) setCompare(true);
      }
    } catch (error) {
      if (versions.current?.open) setVersionError(String(error));
    } finally {
      active.current = false;
      setLoadingVersion(false);
    }
  }
  function toggle(name: Menu) {
    setMenu(menu === name ? null : name);
  }
  function choose(m: Model) {
    if (provider !== "Codex" && m.id !== model?.id) {
      consented.current = false;
      setIncludeHistory(false);
    }
    setModel(m);
    setEffort(m.efforts.includes(m.standard) ? m.standard : m.efforts[0]);
  }
  async function connect(next: Provider = provider, setupAgent = false) {
    if (active.current) return;
    active.current = true;
    setBusy(next + " wird geprüft …");
    setError("");
    try {
      const list = await request<Model[]>(
        setupAgent ? "setupCodex" : "models",
        { provider: next, confirmed: setupAgent, install: installAgent },
        setBusy,
      );
      if (!list.length) throw Error("Keine Modelle gefunden.");
      if (provider !== next) {
        consented.current = false;
        setIncludeHistory(false);
      }
      setProvider(next);
      setModels(list);
      choose(
        list.find((m) => m.preferred) ||
          list.find((m) => m.id === "gpt-5.4") ||
          list[0],
      );
    } catch (e) {
      if (
        !setupAgent &&
        next === "Codex" &&
        /Codex CLI fehlt|codex login/.test(String(e))
      ) {
        setInstallAgent(String(e).includes("CLI fehlt"));
        setup.current?.showModal();
      } else setError(String(e));
    } finally {
      active.current = false;
      setBusy("");
    }
  }
  async function load(
    action: string,
    id = project?.id,
    prompt = "",
    background = false,
    images: string[] = [],
    recentPath?: string,
    intent: Intent = "auto",
  ) {
    if (active.current) return;
    active.current = true;
    if (!background) {
      setMenu(null);
      setBusy(
        action === "generate"
          ? provider + " startet …"
          : "Projekt wird geladen …",
      );
      setError("");
    }
    setWorking(action === "generate");
    try {
      const next = await request<Project | { clarify: true } | null>(
        action,
        {
          id:
            action === "refresh" ||
            action === "generate" ||
            action === "recover"
              ? id
              : undefined,
          ...(action === "recover"
            ? {
                version: Number(rescueVersion),
                fingerprint: backup?.fingerprint,
              }
            : {}),
          recentPath,
          revision: project?.revision,
          prompt,
          images,
          includeHistory,
          intent: newScreen ? "new" : intent,
          provider,
          sharePreview: true,
          model: model?.id,
          effort,
        },
        setBusy,
      );
      if (!next) return;
      if ("clarify" in next) {
        clarify.current?.showModal();
        return;
      }
      if (
        background &&
        next.revision !== project?.revision &&
        document.querySelector(".style-form")
      ) {
        setError(
          "Projekt extern geändert. Kopiere offene Eingaben und schließe die Bearbeitung zum Aktualisieren.",
        );
        return;
      }
      const changed = ["open", "create", "reopen", "recover"].includes(action);
      const reset = changed || next.id !== project?.id;
      if (changed) {
        openedPath.current = next.openedPath || "";
        if (next.recent) {
          recentChanged.current = true;
          setRecent(next.recent);
        }
        if (next.recentError) setError(next.recentError);
        consented.current = false;
        setIncludeHistory(false);

        stamp.current = "";
      }
      if (!background || next.revision !== project?.revision)
        setOverview(undefined);
      if (reset || action === "generate") {
        setNewScreen(false);
        editor.current?.replaceChildren();
      }
      if (
        !reset &&
        action === "refresh" &&
        next.preview?.version !== view?.version
      )
        syncReferences(next);
      if (reset || next.preview?.version !== view?.version)
        setSelection(undefined);
      if (next.componentWarning && !background) setError(next.componentWarning);
      if (next.historyError && !background) setError(next.historyError);
      if (reset || !view || (overview && !background)) {
        setOffset({ x: 0, y: 0 });
        setZoom(1);
      }
      setProject(next);
      if (action === "recover") rescueDialog.current?.close();
      return true;
    } catch (e) {
      if (action === "recover") setRescueError(String(e));
      else setError(String(e));
    } finally {
      setWorking(false);
      active.current = false;
      setBusy("");
    }
  }
  useEffect(() => {
    function resize() {
      setSize([innerWidth, innerHeight]);
    }
    function close(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setMenu(null);
        setOverview(undefined);
      }
    }
    window.addEventListener("resize", resize);
    window.addEventListener("keydown", close);
    return () => {
      window.removeEventListener("resize", resize);
      window.removeEventListener("keydown", close);
    };
  }, []);
  useEffect(() => {
    if (!project) return;
    let alive = true;
    const tick = async () => {
      if (
        !alive ||
        active.current ||
        rescueDialog.current?.open ||
        clarify.current?.open ||
        versions.current?.open ||
        document.hidden
      )
        return;
      try {
        const s = await invoke<string | null>("stamp");
        if (
          s &&
          alive &&
          !active.current &&
          !versions.current?.open &&
          s !== stamp.current
        ) {
          if (await load("refresh", project.id, "", true)) stamp.current = s;
        }
      } catch {}
    };
    const timer = setInterval(tick, 2300);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [project]);
  function syncReferences(next: Project) {
    const boxes = new Map(next.preview?.boxes.map((box) => [box.id, box]));
    editor.current
      ?.querySelectorAll<HTMLElement>(".token[data-id]")
      .forEach((token) => {
        const match = boxes.get(token.dataset.id!);
        if (!match) token.remove();
        else if (token.textContent !== match.name)
          token.textContent = match.name;
      });
  }
  function hasContext(id: string) {
    return Array.from(
      editor.current?.querySelectorAll<HTMLElement>(".token[data-id]") ?? [],
    ).some((el) => el.dataset.id === id);
  }
  function select(b: Box) {
    setMenu(null);
    if (busy) return;
    setSelection(b);
    setInspecting(true);
    if (!hasContext(b.id)) insertContext(b.name, b.id);
  }
  async function attach(files: File[]) {
    if (!files.length || active.current || !editor.current) return;
    setMenu(null);
    setError("");
    if (
      files.length + editor.current.querySelectorAll(".reference").length >
      4
    ) {
      setError("Maximal vier Referenzbilder pro Nachricht.");
      return;
    }
    active.current = true;
    setBusy("Bilder werden geprüft …");
    try {
      const sources = await Promise.all(
        files.map(async (file) => {
          if (
            !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
            file.size > 1024 * 1024
          )
            throw Error(
              "PNG, JPEG oder WebP mit höchstens 1 MB pro Bild verwenden.",
            );
          const url = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result));
            reader.onerror = () =>
              reject(Error("Bild konnte nicht geladen werden."));
            reader.readAsDataURL(file);
          });
          const image = new Image();
          image.src = url;
          await image.decode();
          if (Math.max(image.naturalWidth, image.naturalHeight) > 4096)
            throw Error("Maximal 4096 Pixel pro Seite.");
          return url;
        }),
      );
      sources.forEach((url, i) => insertContext(files[i].name, undefined, url));
    } catch (e) {
      setError(String(e));
    } finally {
      active.current = false;
      setBusy("");
      requestAnimationFrame(() => editor.current?.focus());
    }
  }
  function insertContext(name: string, id?: string, url?: string) {
    const el = editor.current;
    if (!el) return;
    const token = document.createElement("span");
    token.className = "token";
    token.contentEditable = "false";
    if (url) {
      token.classList.add("reference");
      const thumb = new Image();
      thumb.src = url;
      thumb.alt = "";
      thumb.draggable = false;
      const label = document.createElement("span");
      label.textContent = name;
      token.append(thumb, label);
    } else if (id) {
      token.textContent = name;
      token.dataset.id = id;
    }
    token.title = "Kontext entfernen";
    token.onclick = () => {
      if (!el.isContentEditable) return;
      token.remove();
      if (id) setSelection((old) => (old?.id === id ? undefined : old));
    };
    const sel = window.getSelection();
    const range =
      sel?.rangeCount && el.contains(sel.anchorNode)
        ? sel.getRangeAt(0)
        : document.createRange();
    if (!el.contains(range.startContainer)) {
      range.selectNodeContents(el);
      range.collapse(false);
    }
    range.deleteContents();
    const space = document.createTextNode("\u00a0");
    range.insertNode(space);
    range.insertNode(token);
    range.setStartAfter(space);
    range.collapse(true);
    el.focus();
    sel?.removeAllRanges();
    sel?.addRange(range);
  }
  function submit(intent: Intent = "auto") {
    if (!model) {
      setMenu("models");
      return;
    }
    const copy = editor.current?.cloneNode(true) as HTMLDivElement;
    const images: string[] = [];
    for (const t of copy.querySelectorAll<HTMLElement>(".token")) {
      const image = t.querySelector("img");
      if (image) {
        images.push(image.src);
        t.replaceWith("[Referenzbild " + images.length + "]");
        continue;
      }
      if (!view?.boxes.some((b) => b.id === t.dataset.id)) {
        setError("Die Auswahl ist veraltet. Bitte erneut auswählen.");
        return;
      }
      t.replaceWith("[" + t.textContent + " #" + t.dataset.id + "]");
    }
    copy.querySelectorAll("br").forEach((br) => br.replaceWith("\n"));
    const prompt = copy.textContent?.trim();
    if (!prompt) {
      editor.current?.focus();
      return;
    }
    if (!consented.current) {
      consent.current?.showModal();
      return;
    }
    void load(
      "generate",
      project?.id,
      prompt,
      false,
      images,
      undefined,
      intent,
    );
  }
  const newScreenAction = view && !newScreen && (
    <button
      disabled={!!busy}
      onClick={() => {
        setNewScreen(true);
        setMenu(null);
        editor.current?.focus();
      }}
    >
      <Plus />
      Neuer Screen
    </button>
  );
  async function exportScreen(
    format: string,
    version: number,
    approved: boolean,
  ) {
    if (!project || !view || active.current) return;
    active.current = true;
    setMenu(null);
    setBusy("Export wird vorbereitet …");
    setError("");
    try {
      const name = await request<string | null>("export", {
        format,
        ...(adaptive && (format === "html" || format === "jsx")
          ? { widthMode: "adaptive" } : {}),
        id: project.id,
        revision: project.revision,
        version,
        approved,
      });
      if (name) setError("Gespeichert als " + name);
    } catch (e) {
      setError(String(e));
    } finally {
      active.current = false;
      setBusy("");
    }
  }
  const projects = (
    <>
      <button onClick={() => load("open")}>
        <FolderOpen />
        Projekt öffnen
      </button>
      <button onClick={() => load("create")}>
        <Plus />
        Neues Projekt
      </button>
    </>
  );
  function recentList(limit: number) {
    const rows = recent
      .filter((path) => path !== openedPath.current)
      .slice(0, limit);
    if (!rows.length) return null;
    return (
      <section className="recents" aria-label="Zuletzt geöffnet">
        <h3>Zuletzt geöffnet</h3>
        {rows.map((path) => {
          const parts = path.split(/[\\/]/);
          const name = parts.pop() || path;
          return (
            <div key={path}>
              <button
                title={path}
                disabled={!!busy}
                onClick={() => load("reopen", undefined, "", false, [], path)}
              >
                <FolderOpen />
                <span>
                  {name}
                  <small dir="rtl">
                    <bdi>{path.slice(0, -name.length)}</bdi>
                  </small>
                </span>
              </button>
              <button
                title="Aus Liste entfernen"
                aria-label={name + " aus Liste entfernen"}
                disabled={!!busy}
                onClick={() => forget(path)}
              >
                <X />
              </button>
            </div>
          );
        })}
      </section>
    );
  }
  const layers = view?.boxes.map((b) => (
    <button
      key={b.id}
      style={{ paddingLeft: 12 + Math.min(b.depth, 8) * 12 }}
      onClick={() => select(b)}
    >
      {b.name}
    </button>
  ));
  return (
    <main
      onDragOver={(e) => {
        e.preventDefault();
        if (project && !busy && e.dataTransfer.types.includes("Files"))
          setDropping(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null))
          setDropping(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDropping(false);
        if (project && !busy) void attach(Array.from(e.dataTransfer.files));
      }}
      onPointerDown={(e) => {
        if (!(e.target as Element).closest(".popup,.trigger")) setMenu(null);
      }}
    >
      <header>
        <img src={mark} width="28" alt="" /> <strong>duka</strong>
        <span className="slash">/</span>
        <button className="trigger" onClick={() => toggle("project")}>
          {project?.name || "Projekte"}
          <ChevronDown />
        </button>
        {menu === "project" && (
          <section className="popup projects">
            {projects}
            <button
              disabled={!!busy}
              onClick={() => {
                setMenu(null);
                setBackup(undefined);
                setRescueError("");
                setError("");
                rescueDialog.current?.showModal();
              }}
            >
              <History />
              Screen retten …
            </button>
            {project && (
              <button onClick={() => load("refresh")}>
                <RefreshCw />
                Neu laden
              </button>
            )}
            {view && (
              <label className="export-width" title="Automatische Layouts passen sich an. Feste Entwürfe werden proportional verkleinert.">
                <input type="checkbox" checked={adaptive} onChange={(e) => setAdaptive(e.target.checked)} />
                HTML &amp; JSX an Breite anpassen
              </label>
            )}
            {view &&
              [
                view.version,
                ...(current?.approved && current.approved !== view.version
                  ? [current.approved]
                  : []),
              ].map((version) => {
                const approved = current?.approved === version;
                return (
                  <div key={version} className="export-options">
                    <small>
                      <Download />
                      {approved ? "Freigabe" : "Aktueller Screen"} · Version{" "}
                      {version}
                    </small>
                    <div>
                      {["png", "svg", "html", "jsx"].map((format) => (
                        <button
                          key={format}
                          disabled={!!busy}
                          onClick={() =>
                            exportScreen(format, version, approved)
                          }
                        >
                          {format.toUpperCase()}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            {recentList(6)}
          </section>
        )}
        <div className="spacer" />
        {project && (
          <>
            <button
              title="Rückgängig"
              disabled={!!busy || !current?.undo}
              onClick={() => travel("undo")}
            >
              <Undo2 />
            </button>
            <button
              title="Wiederholen"
              disabled={!!busy || !current?.redo}
              onClick={() => travel("redo")}
            >
              <Redo2 />
            </button>
            <button className="trigger" onClick={() => toggle("history")}>
              <History />
              Verlauf
            </button>
            <i />
            <button
              aria-label="Verkleinern"
              onClick={() => setZoom(Math.max(0.1, zoom / 1.2))}
            >
              <Minus />
            </button>
            <button onClick={() => setZoom(1)}>
              {Math.round(zoom * (overview ? 1 : fit) * 100)} %
            </button>
            <button
              aria-label="Vergrößern"
              onClick={() => setZoom(Math.min(12, zoom * 1.2))}
            >
              <Plus />
            </button>
            <button
              aria-label="Einpassen"
              onClick={() => {
                setOffset({ x: 0, y: 0 });
                setZoom(1);
              }}
            >
              <Scan />
            </button>
          </>
        )}
      </header>
      {menu === "history" && (
        <section className="popup history">
          {view && (
            <button
              className="version-link"
              disabled={!!busy || loadingVersion}
              onClick={() => showVersion(view.version)}
            >
              <History />
              Versionen ansehen · {view.version}
            </button>
          )}
          <b>Projektverlauf</b>
          {historyChoice}
          {project?.historyError && <p>{project.historyError}</p>}
          {project?.history?.length
            ? project.history.map((h) => (
                <article key={h.revision}>
                  <small>
                    {project.screens.find((s) => s.id === h.screen)?.name ||
                      h.screen}{" "}
                    · Revision {h.revision}
                  </small>
                  <p>
                    <b>Du</b>
                    <br />
                    {h.prompt}
                  </p>
                  <p>
                    <b>{h.provider ?? "Codex"}</b>
                    <br />
                    {h.note}
                  </p>
                </article>
              ))
            : !project?.historyError && <p>Noch keine Nachrichten.</p>}
          {(!!project?.history?.length || project?.historyError) && (
            <button
              disabled={!!busy}
              onClick={() => clearDialog.current?.showModal()}
            >
              Verlauf löschen …
            </button>
          )}
        </section>
      )}
      {!project ? (
        <div className="welcome">
          <img src={mark} width="52" alt="" />
          <h1>Dein nächster Entwurf</h1>
          <div>{projects}</div>
          <section className="providers">
            {providers.map((p) => (
              <button key={p} disabled={!!busy} onClick={() => connect(p)}>
                {model && provider === p ? (
                  <>
                    <Check />
                    {p} verbunden
                  </>
                ) : (
                  p + " verbinden"
                )}
              </button>
            ))}
          </section>
          {recentList(3)}
        </div>
      ) : (
        <>
          <div
            className="stage"
            onPointerDown={(e) => {
              if (pan || e.button === 1) {
                dragging.current = {
                  x: e.clientX - offset.x,
                  y: e.clientY - offset.y,
                };
                e.currentTarget.setPointerCapture(e.pointerId);
              }
            }}
            onPointerMove={(e) => {
              const d = dragging.current;
              if (d) setOffset({ x: e.clientX - d.x, y: e.clientY - d.y });
            }}
            onPointerUp={() => (dragging.current = null)}
            onPointerCancel={() => (dragging.current = null)}
            onWheel={(e) =>
              setZoom((z) =>
                Math.max(0.1, Math.min(12, z * Math.exp(-e.deltaY * 0.001))),
              )
            }
            style={{ cursor: pan ? "grab" : "default" }}
          >
            {overview ? (
              <section
                className="board"
                style={{
                  transform:
                    "translate(" +
                    offset.x +
                    "px," +
                    offset.y +
                    "px) scale(" +
                    zoom +
                    ")",
                }}
              >
                <div className="board-controls">
                  <b>Alle Screens</b>
                  <div className="spacer" />
                  {project.screens.length > 6 && (
                    <>
                      <button
                        disabled={overview.page === 0 || !!busy}
                        onClick={() => showScreens(overview.page - 1)}
                      >
                        Zurück
                      </button>
                      <span>
                        {overview.page + 1} /{" "}
                        {Math.ceil(project.screens.length / 6)}
                      </span>
                      <button
                        disabled={
                          (overview.page + 1) * 6 >= project.screens.length ||
                          !!busy
                        }
                        onClick={() => showScreens(overview.page + 1)}
                      >
                        Weiter
                      </button>
                    </>
                  )}
                  <button
                    title="Übersicht schließen"
                    onClick={() => setOverview(undefined)}
                  >
                    <X />
                  </button>
                </div>
                <div className="board-items">
                  {overview.items.map((item) => (
                    <button
                      key={item.id}
                      disabled={!!busy || pan}
                      aria-pressed={item.id === project.id}
                      onClick={() => load("refresh", item.id)}
                    >
                      <img
                        draggable={false}
                        src={"data:image/png;base64," + item.png}
                        alt=""
                      />
                      <b>
                        {project.screens.find((s) => s.id === item.id)?.name}
                      </b>
                      <small>Version {item.version}</small>
                    </button>
                  ))}
                </div>
              </section>
            ) : view ? (
              <div
                className="art"
                style={{
                  width: view.width,
                  height: view.height,
                  transform:
                    "translate(" +
                    offset.x +
                    "px," +
                    offset.y +
                    "px) scale(" +
                    fit * zoom +
                    ")",
                }}
              >
                <div className="caption">
                  <button className="trigger" onClick={() => toggle("screens")}>
                    <Monitor />
                    {current?.name}
                  </button>
                  <button
                    className="version-trigger"
                    disabled={!!busy || loadingVersion}
                    onClick={() => showVersion(view.version)}
                  >
                    <span>Version {view.version}</span>
                    <ChevronDown />
                  </button>
                  <span>
                    {view.width} × {view.height}
                  </span>
                </div>
                {menu === "screens" && (
                  <section className="popup screens">
                    {newScreenAction}
                    {project.screens.map((s) => (
                      <button
                        key={s.id}
                        aria-pressed={s.id === project.id}
                        onClick={() => load("refresh", s.id)}
                      >
                        {s.name}
                        {project.screens.some(
                          (other) => other.id !== s.id && other.name === s.name,
                        ) && " · " + s.id}
                      </button>
                    ))}
                  </section>
                )}
                <img
                  draggable={false}
                  src={"data:image/png;base64," + view.png}
                  alt={current?.name}
                  onClick={(e) => {
                    if (pan) return;
                    const rect = e.currentTarget.getBoundingClientRect(),
                      x = ((e.clientX - rect.x) * view.width) / rect.width,
                      y = ((e.clientY - rect.y) * view.height) / rect.height;
                    const b = view.boxes.findLast((box) =>
                      containsPoint(box, x, y),
                    );
                    if (b) select(b);
                  }}
                />
                {selection?.polygon ? (
                  <svg
                    className="outline"
                    aria-hidden="true"
                    width={view.width}
                    height={view.height}
                  >
                    {selection.hit ? (
                      <path
                        d={selection.hit.d}
                        fillRule={selection.hit.rule}
                        vectorEffect="non-scaling-stroke"
                      />
                    ) : (
                      <polygon
                        points={selection.polygon
                          .map((p) => p.join(","))
                          .join(" ")}
                        vectorEffect="non-scaling-stroke"
                      />
                    )}
                  </svg>
                ) : (
                  selection && (
                    <div
                      className="selected"
                      style={{
                        left: selection.x,
                        top: selection.y,
                        width: selection.width,
                        height: selection.height,
                      }}
                    />
                  )
                )}
              </div>
            ) : (
              <div className="blank">
                <h2>Was möchtest du gestalten?</h2>Beschreibe deinen ersten
                Screen im Chat.
              </div>
            )}
          </div>
          {view && (
            <nav>
              <button
                title="Auswählen"
                aria-pressed={!pan}
                onClick={() => setPan(false)}
              >
                <MousePointer2 />
              </button>
              <button
                title="Verschieben"
                aria-pressed={pan}
                onClick={() => setPan(true)}
              >
                <Hand />
              </button>
              <hr />
              <button
                className="trigger"
                title="Alle Screens"
                aria-pressed={!!overview}
                disabled={!!busy}
                onClick={() =>
                  overview ? setOverview(undefined) : showScreens(0)
                }
              >
                <LayoutGrid />
              </button>
              <button
                className="trigger"
                disabled={!!overview}
                title="Ebenen"
                onClick={() => toggle("layers")}
              >
                <Layers />
              </button>
              <button
                title="Referenzbild hinzufügen"
                disabled={!!busy}
                onClick={() => picker.current?.click()}
              >
                <ImagePlus />
              </button>
            </nav>
          )}
          {selection && view && inspecting && !menu && !overview && (
            <Inspector
              key={JSON.stringify([selection.id, view.version])}
              save={changeStyle}
              busy={!!busy}
              box={selection}
              close={() => setInspecting(false)}
              left={
                (selection.x + selection.width / 2 - view.width / 2) *
                  zoom *
                  fit +
                  offset.x >
                size[0] / 2 - 278
              }
            />
          )}
          {menu === "layers" && (
            <section className="popup layers">
              <b>Ebenen</b>
              {layers}
            </section>
          )}
          <input
            ref={picker}
            type="file"
            hidden
            multiple
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => {
              void attach(Array.from(e.target.files ?? []));
              e.target.value = "";
            }}
          />
          {dropping && (
            <div className="drop">
              <ImagePlus />
              Als Referenz im Chat hinzufügen
            </div>
          )}
          {view && (
            <dialog
              className="versions"
              ref={versions}
              aria-label="Versionsverlauf"
              onClose={() => setSnapshot(undefined)}
            >
              <div className="version-head">
                <b>{current?.name}</b>
                <span>Versionsverlauf</span>
                <div className="spacer" />
                {snapshot &&
                  (snapshot.otherId || snapshot.version !== view.version) && (
                    <button
                      disabled={loadingVersion}
                      aria-pressed={compare}
                      onClick={() => setCompare(!compare)}
                    >
                      {compare ? "Einzelansicht" : "Mit aktuell vergleichen"}
                    </button>
                  )}
                {snapshot &&
                  !snapshot.otherId &&
                  !versionError &&
                  !loadingVersion &&
                  snapshot.version < view.version && (
                    <button
                      className="restore"
                      onClick={() => restoreDialog.current?.showModal()}
                    >
                      Wiederherstellen
                    </button>
                  )}
                <button
                  aria-label="Vorschau schließen"
                  onClick={() => versions.current?.close()}
                >
                  <X />
                </button>
              </div>
              <div className="version-body">
                <section aria-label="Gespeicherte Versionen">
                  {Array.from(
                    { length: view.version },
                    (_, i) => view.version - i,
                  ).map((v) => (
                    <button
                      key={v}
                      disabled={loadingVersion}
                      aria-pressed={
                        !snapshot?.otherId && snapshot?.version === v
                      }
                      onClick={() => showVersion(v)}
                    >
                      Version {v}
                      {current?.approved === v ? (
                        <Check aria-label="Freigegeben" />
                      ) : (
                        v === view.version && <small>Aktuell</small>
                      )}
                    </button>
                  ))}
                  {project.screens.length > 1 && (
                    <>
                      <h4>Andere Screens</h4>
                      {project.screens
                        .filter((screen) => screen.id !== project.id)
                        .map((screen) => (
                          <button
                            key={screen.id}
                            title={screen.name + " · " + screen.id}
                            disabled={loadingVersion}
                            aria-pressed={snapshot?.otherId === screen.id}
                            onClick={() =>
                              showVersion(screen.version, screen.id)
                            }
                          >
                            <span>{screen.name}</span>
                            <small>V{screen.version}</small>
                          </button>
                        ))}
                    </>
                  )}
                </section>
                <div className="version-images" aria-live="polite">
                  {loadingVersion ? (
                    <p>Version wird geladen …</p>
                  ) : versionError ? (
                    <p>{versionError}</p>
                  ) : (
                    snapshot &&
                    [snapshot, ...(compare ? [view] : [])].map((item, i) => (
                      <figure key={i}>
                        <figcaption>
                          {otherScreen &&
                            (i === 0 ? otherScreen.name : current?.name) +
                              " · "}
                          Version {item.version}
                          {(i === 0 && otherScreen) ||
                          item.version === view.version
                            ? " · Aktuell"
                            : ""}
                          {item.version ===
                          (i === 0 && otherScreen ? otherScreen : current)
                            ?.approved
                            ? " · Freigegeben"
                            : ""}
                        </figcaption>
                        <img
                          alt={
                            ((i === 0 && otherScreen ? otherScreen : current)
                              ?.name ?? "") +
                            " · Version " +
                            item.version
                          }
                          src={"data:image/png;base64," + item.png}
                        />
                      </figure>
                    ))
                  )}
                </div>
              </div>
              {snapshot &&
                !snapshot.otherId &&
                !loadingVersion &&
                !versionError && (
                  <div className="approval-bar">
                    {current?.approved ? (
                      <span>Version {current.approved} ist freigegeben</span>
                    ) : (
                      <span>Keine Freigabe</span>
                    )}
                    {current?.approved !== snapshot.version && (
                      <button
                        className="restore"
                        onClick={() => approval.current?.showModal()}
                      >
                        Version {snapshot.version} freigeben
                      </button>
                    )}
                  </div>
                )}
            </dialog>
          )}
          <dialog
            ref={approval}
            aria-label="Design freigeben"
            onCancel={(e) => {
              if (approving) e.preventDefault();
            }}
          >
            <b>
              Version {snapshot?.version} von „{current?.name}“ freigeben?
            </b>
            <p>
              Die Freigabe gilt nur für diese Version.{" "}
              {current?.approved
                ? "Sie ersetzt die Freigabe von Version " +
                  current.approved +
                  ". "
                : ""}
              Du kannst sie im Projektmenü separat exportieren. Es wird nichts
              veröffentlicht.
            </p>
            <footer>
              <button
                disabled={approving}
                onClick={() => approval.current?.close()}
              >
                Abbrechen
              </button>
              <button disabled={approving} onClick={approveVersion}>
                {approving ? "Speichere …" : "Freigeben"}
              </button>
            </footer>
          </dialog>
          <dialog
            ref={restoreDialog}
            aria-label="Version wiederherstellen"
            onCancel={(e) => {
              if (restoring) e.preventDefault();
            }}
          >
            <b>Version {snapshot?.version} wiederherstellen?</b>
            <p>
              Duka speichert diesen Stand als Version {(view?.version ?? 0) + 1}
              . Alle bisherigen Versionen bleiben erhalten.
            </p>
            <p>
              Spätere Änderungen an gemeinsamen Komponenten und Design-Tokens
              werden für diesen Stand nicht automatisch übernommen.
            </p>
            <footer>
              <button
                disabled={restoring}
                onClick={() => restoreDialog.current?.close()}
              >
                Abbrechen
              </button>
              <button disabled={restoring} onClick={restoreVersion}>
                {restoring ? "Speichere …" : "Wiederherstellen"}
              </button>
            </footer>
          </dialog>
          <dialog
            className="intent-dialog"
            ref={clarify}
            aria-label="Ziel auswählen"
          >
            <b>Was möchtest du gestalten?</b>
            <p>
              Dein Entwurf ist unverändert. Mit deiner Auswahl geht der Auftrag
              erneut an {provider}.
            </p>
            {(
              [
                ["edit", "„" + current?.name + "“ bearbeiten"],
                ["new", "Neuen Screen erstellen"],
                ["variant", "Variante als eigenen Screen erstellen"],
              ] as const
            ).map(([intent, label]) => (
              <button
                key={intent}
                onClick={() => {
                  clarify.current?.close();
                  submit(intent);
                }}
              >
                {intent === "edit" ? (
                  <Monitor />
                ) : intent === "new" ? (
                  <Plus />
                ) : (
                  <Layers />
                )}
                {label}
              </button>
            ))}
            <footer>
              <button
                onClick={() => {
                  clarify.current?.close();
                  editor.current?.focus();
                }}
              >
                Abbrechen
              </button>
            </footer>
          </dialog>
          <dialog ref={clearDialog} aria-label="Projektverlauf löschen">
            <b>Lokalen Verlauf löschen?</b>
            <p>
              Alle gespeicherten Nachrichten für „{project.name}“ werden auf
              diesem Gerät endgültig gelöscht. Deine Entwürfe und Versionen
              bleiben erhalten.
            </p>
            <footer>
              <button onClick={() => clearDialog.current?.close()}>
                Abbrechen
              </button>
              <button onClick={clearHistory}>Verlauf löschen</button>
            </footer>
          </dialog>
          <dialog ref={consent} aria-label={"Projektzugriff für " + provider}>
            <b>Mit {provider} gestalten?</b>
            <p>
              Bei jedem Auftrag erhält{" "}
              {provider === "Codex"
                ? "OpenAI"
                : provider === "Claude Code"
                  ? "Anthropic über die kostenpflichtige API (" +
                    model?.name +
                    ")"
                  : provider === "Google"
                    ? "Google über die Gemini API (" + model?.name + ")"
                    : "der über OpenCode gewählte Dienst (" +
                      model?.name +
                      ")"}{" "}
              deine Nachricht, den aktuellen Screen einschließlich Vorschau und
              eingebetteter Bilder, angehängte Referenzbilder, das Designsystem
              und die Duka-Anleitung. Duka speichert die letzten 100
              erfolgreichen Aufträge und Antworten lokal als Text. Du kannst sie
              im Verlauf löschen. Je nach Anbieter können Kosten entstehen.
            </p>
            {historyChoice}
            <footer>
              <button onClick={() => consent.current?.close()}>
                Abbrechen
              </button>
              <button
                onClick={() => {
                  consent.current?.close();
                  consented.current = true;
                  submit();
                }}
              >
                Für dieses Projekt senden
              </button>
            </footer>
          </dialog>
          <div className="composer">
            {newScreen && (
              <button
                className="new-screen"
                title="Abbrechen und aktuellen Screen bearbeiten"
                disabled={!!busy}
                onClick={() => {
                  setNewScreen(false);
                  editor.current?.focus();
                }}
              >
                <Monitor />
                <span>Neuer Screen · Vorlage „{current?.name}“</span>
                <X />
              </button>
            )}
            <div
              role="textbox"
              spellCheck={false}
              aria-label="Designwunsch"
              ref={editor}
              contentEditable={!busy}
              className="editor"
              data-placeholder={
                newScreen
                  ? "Beschreibe den neuen Screen …"
                  : "Beschreibe deinen Entwurf …"
              }
              onPaste={(e) => {
                e.preventDefault();
                if (e.clipboardData.files.length) {
                  void attach(Array.from(e.clipboardData.files));
                  return;
                }
                document.execCommand(
                  "insertText",
                  false,
                  e.clipboardData.getData("text/plain"),
                );
              }}
              onInput={() => {
                if (selection && !hasContext(selection.id))
                  setSelection(undefined);
              }}
              onDrop={(e) => e.preventDefault()}
              onKeyDown={(e) => {
                if (
                  e.key === "Enter" &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing
                ) {
                  e.preventDefault();
                  submit();
                }
              }}
            />
            <footer>
              <button
                className="trigger"
                title="Kontext hinzufügen"
                onClick={() => toggle("context")}
              >
                <Plus />
              </button>
              <i />
              <button
                className="trigger model"
                onClick={() => toggle("models")}
              >
                {model ? (
                  <>
                    <b title={model.name}>
                      {model.name.replace(/^OpenCode \/ /, "")}
                    </b>
                    <span>{effortLabel(effort)}</span>
                    {menu === "models" ? <ChevronUp /> : <ChevronDown />}
                  </>
                ) : (
                  "Agent verbinden"
                )}
              </button>
              <div className="spacer" />
              <button
                className="send"
                disabled={!!busy && !working}
                aria-label={working ? "Abbrechen" : "Senden"}
                onClick={() => (working ? invoke("cancel") : submit())}
              >
                {working ? <Square /> : <ArrowUp />}
              </button>
            </footer>
            {menu === "context" && (
              <section className="popup context">
                {newScreenAction}
                <button
                  disabled={!!busy}
                  onClick={() => picker.current?.click()}
                >
                  <ImagePlus />
                  Referenzbild hinzufügen
                </button>
                <b>
                  <Focus /> Element einfügen
                </b>
                {layers || <p>Noch keine Elemente.</p>}
              </section>
            )}
            {menu === "models" && (
              <section className="popup picker">
                <div>
                  <h3>Anbieter</h3>
                  {providers.map((p) => (
                    <button
                      key={p}
                      disabled={!!busy}
                      aria-pressed={!!model && provider === p}
                      onClick={() => connect(p)}
                    >
                      {p}
                      {model && provider === p && <Check />}
                    </button>
                  ))}
                </div>
                <div>
                  <h3>Modell</h3>
                  {models.map((m) => (
                    <button
                      disabled={!!busy}
                      key={m.id}
                      aria-pressed={model?.id === m.id}
                      onClick={() => choose(m)}
                    >
                      {m.name}
                      {model?.id === m.id && <Check />}
                    </button>
                  ))}
                </div>
                <div>
                  <h3>Denkaufwand</h3>
                  {model?.efforts.map((e) => (
                    <button
                      disabled={!!busy}
                      key={e}
                      aria-pressed={effort === e}
                      onClick={() => {
                        setEffort(e);
                        setMenu(null);
                      }}
                    >
                      {effortLabel(e)}
                      {effort === e && <Check />}
                    </button>
                  ))}
                </div>
              </section>
            )}
          </div>
        </>
      )}
      <dialog
        ref={rescueDialog}
        className="rescue"
        aria-label="Screen retten"
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <b>Screen retten</b>
        <p>
          Schließe alle laufenden Schreibvorgänge ab. Wähle eine ruhende Kopie
          des Projektordners mit dem Unterordner .duka. Die Kopie bleibt
          unverändert.
        </p>
        <button disabled={!!busy} onClick={pickBackup}>
          <FolderOpen />
          {backup ? "Andere Sicherung wählen" : "Sicherung wählen"}
        </button>
        {backup && chosen && (
          <form
            id="rescue"
            onSubmit={(e) => {
              e.preventDefault();
              setRescueError("");
              void load("recover", chosen.id);
            }}
          >
            <label>
              Screen aus {backup.name}
              <select
                disabled={!!busy}
                value={screenIndex}
                onChange={(e) => {
                  const i = Number(e.target.value);
                  setScreenIndex(i);
                  setRescueVersion(String(backup.screens[i].latest));
                  setRescueError("");
                }}
              >
                {backup.screens.map((s, i) => (
                  <option value={i} key={s.id}>
                    {s.id}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Version (1 bis {chosen.latest})
              <input
                disabled={!!busy}
                type="number"
                required
                min={1}
                max={chosen.latest}
                step={1}
                value={rescueVersion}
                onChange={(e) => {
                  setRescueVersion(e.target.value);
                  setRescueError("");
                }}
              />
            </label>
            <p>
              Wähle einen leeren Ordner außerhalb der Sicherung. Der Screen
              startet dort als Version 1 ohne Verlauf, Freigaben und
              Komponentenverknüpfungen.
            </p>
          </form>
        )}
        {rescueError && <p role="alert">{rescueError}</p>}
        {busy && <p role="status">{busy}</p>}
        <footer>
          <button
            disabled={!!busy}
            onClick={() => rescueDialog.current?.close()}
          >
            Abbrechen
          </button>
          {chosen && (
            <button disabled={!!busy} form="rescue" type="submit">
              Ziel wählen und retten
            </button>
          )}
        </footer>
      </dialog>
      <dialog ref={setup} aria-label="Codex einrichten">
        <b>{installAgent ? "Codex installieren?" : "Bei Codex anmelden?"}</b>
        <p>
          {installAgent
            ? "Duka lädt die Codex-CLI von npm, prüft das Paket und installiert sie in deinen lokalen Duka-Daten. "
            : ""}
          Für die Anmeldung öffnet Codex bei Bedarf den Browser. Es werden keine
          Entwürfe gesendet.
        </p>
        <footer>
          <button onClick={() => setup.current?.close()}>Abbrechen</button>
          <button
            onClick={() => {
              setup.current?.close();
              void connect("Codex", true);
            }}
          >
            {installAgent ? "Installieren und verbinden" : "Anmelden"}
          </button>
        </footer>
      </dialog>
      {(busy || error) && (
        <aside role="status">
          {busy || error}
          {!busy && (
            <button aria-label="Schließen" onClick={() => setError("")}>
              <X />
            </button>
          )}
        </aside>
      )}
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
