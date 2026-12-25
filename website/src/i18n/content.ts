export type Locale = "de" | "en";

export interface VideoItem {
  id: string;
  category: "desktop" | "outside";
  badge: string;
  title: string;
  description: string;
  mp4: string;
  gif: string;
  poster: string;
  alt: string;
}

export interface ProviderItem {
  id: "Codex" | "Claude Code" | "Google" | "OpenCode";
  name: string;
  vendor: string;
  desc: string;
  badge: string;
}

export interface ArchNodeItem {
  id: string;
  step: string;
  title: string;
  subtitle: string;
  telemetry: string;
  code: string;
  badge?: string;
  relation?: string;
}

export interface ArchComponentItem {
  nodeId: "desktop" | "skill" | "engine" | "project";
  name: string;
  path: string;
  role: string;
  summary: string;
  uses: string;
  usedBy: string;
}

export interface SiteContent {
  lang: Locale;
  otherLang: Locale;
  otherHref: string;
  meta: {
    title: string;
    description: string;
  };
  skip: string;
  nav: {
    paths: string;
    architecture: string;
    videos: string;
    compare: string;
    cta: string;
    menuOpen: string;
    menuClose: string;
  };
  hero: {
    titleStart: string;
    titleSelection: string;
    titleTag: string;
    titleEnd: string;
    subtitle: string;
    ctaDesktop: string;
    ctaCli: string;
    providersNote: string;
    dockLabel: string;
    dockModes: {
      id: "stream" | "select" | "compare" | "overview";
      label: string;
    }[];
    playLabel: string;
    pauseLabel: string;
  };
  paths: {
    heading: string;
    lead: string;
    tabs: {
      desktop: string;
      cli: string;
      compare: string;
    };
    desktop: {
      title: string;
      desc: string;
      steps: { num: string; title: string; text: string }[];
      providersTitle: string;
      providersLead: string;
      providers: ProviderItem[];
    };
    cli: {
      title: string;
      desc: string;
      steps: { num: string; title: string; text: string }[];
      commandsTitle: string;
      commands: { label: string; copyLabel: string; text: string }[];
    };
    compare: {
      headers: [string, string, string];
      rows: [string, string, string][];
    };
    bridgeText: string;
  };
  architecture: {
    heading: string;
    lead: string;
    tabs: {
      ecosystem: string;
      runtime: string;
    };
    modeCli: string;
    modeHarness: string;
    harnessTitle: string;
    harnessChips: string[];
    harnessTelemetry: string;
    harnessCode: string;
    cliLegend: string;
    harnessLegend: string;
    runtimeLegend: string;
    ecosystemLoopLabel: string;
    runtimeLoopLabel: string;
    playLabel: string;
    pauseLabel: string;
    hint: string;
    ecosystemNodes: ArchNodeItem[];
    runtimeNodes: ArchNodeItem[];
    breakdownHeading: string;
    usesLabel: string;
    usedByLabel: string;
    components: ArchComponentItem[];
  };
  videos: {
    heading: string;
    lead: string;
    filters: {
      all: string;
      desktop: string;
      outside: string;
    };
    modeMp4: string;
    modeGif: string;
    expand: string;
    play: string;
    pause: string;
    closeDialog: string;
    items: VideoItem[];
  };
  compare: {
    heading: string;
    lead: string;
    fleetTitle: string;
    fleetLead: string;
    modeSlider: string;
    modeSbs: string;
    withoutLabel: string;
    withLabel: string;
    sliderAria: string;
    promptLink: string;
    pickupTitle: string;
    pickupLead: string;
    pickupVariants: { id: string; label: string; src: string; alt: string; note: string }[];
    approveBtn: string;
    approvedBtn: string;
    approvedToast: string;
  };
  start: {
    heading: string;
    lead: string;
    desktopCard: {
      title: string;
      text: string;
      meta: string;
      cta: string;
      secondary: string;
    };
    cliCard: {
      title: string;
      text: string;
      commands: { label: string; copyLabel: string; text: string }[];
    };
  };
  footer: {
    docs: string;
    github: string;
    roadmap: string;
  };
  toast: {
    copied: string;
  };
}

export const content: Record<Locale, SiteContent> = {
  de: {
    lang: "de",
    otherLang: "en",
    otherHref: "/en/",
    meta: {
      title: "duka — UI-Entwürfe lokal mit KI-Agenten",
      description:
        "Arbeite visuell in Duka Desktop oder direkt im Terminal über Skill und CLI. Alle Entwürfe, Versionen und Freigaben bleiben lokal in deinem Projektordner.",
    },
    skip: "Zum Inhalt springen",
    nav: {
      paths: "Arbeitswege",
      architecture: "Architektur",
      videos: "Abläufe",
      compare: "Vergleich",
      cta: "Starten",
      menuOpen: "Navigation öffnen",
      menuClose: "Navigation schließen",
    },
    hero: {
      titleStart: "Direkt markieren.",
      titleSelection: "Live",
      titleTag: "headline",
      titleEnd: "zusehen.",
      subtitle:
        "Arbeite visuell in Duka Desktop oder komplett im Terminal über Skill und CLI. Alle Entwürfe, Versionen und Freigaben bleiben lokal in deinem Projektordner.",
      ctaDesktop: "Duka Desktop",
      ctaCli: "Direkt im Terminal",
      providersNote:
        "Funktioniert lokal mit Codex, Claude Code, Google und OpenCode.",
      dockLabel: "Vorschau umschalten",
      dockModes: [
        { id: "stream", label: "Live-Stream" },
        { id: "select", label: "Inspector" },
        { id: "compare", label: "Terminal" },
        { id: "overview", label: "Übersicht" },
      ],
      playLabel: "Abspielen",
      pauseLabel: "Pausieren",
    },
    paths: {
      heading: "Mit Desktop oder komplett im Terminal",
      lead: "Beide Wege nutzen dieselbe lokale Render-Engine, denselben Skill und dasselbe Projektformat.",
      tabs: {
        desktop: "Mit Duka Desktop",
        cli: "Ohne App (CLI)",
        compare: "Im Vergleich",
      },
      desktop: {
        title: "Visuell auf dem Live-Canvas arbeiten",
        desc: "Für schnelle Iteration mit direkter Elementauswahl, Live-Streaming, Inspector, Slider-Vergleich und lokalem Export.",
        steps: [
          {
            num: "1",
            title: "Ordner öffnen und Anbieter wählen",
            text: "Der Assistent erkennt lokale CLIs wie Codex, Claude Code, Google und OpenCode direkt über bestehende Abos.",
          },
          {
            num: "2",
            title: "Live beim Entwerfen zusehen",
            text: "LiveCanvas zeichnet jedes Element sofort mit Agent-Cursor und Terrakotta-Highlight auf die Arbeitsfläche.",
          },
          {
            num: "3",
            title: "Klicken, anpassen, vergleichen",
            text: "Wähle Ebenen für den Chat-Kontext, ändere Text oder Farbe im Inspector und vergleiche zwei Versionen per Slider.",
          },
          {
            num: "4",
            title: "Freigeben und sauber exportieren",
            text: "Markiere genau eine Version für die Übergabe als PNG, SVG, HTML oder anpassbares React/JSX.",
          },
        ],
        providersTitle: "Unterstützte lokale Anbieter",
        providersLead: "Bestehende CLIs zuerst, API-Schlüssel bleiben optional.",
        providers: [
          {
            id: "Codex",
            name: "Codex",
            vendor: "OpenAI",
            desc: "ChatGPT-Abo oder API-Schlüssel",
            badge: "codex login",
          },
          {
            id: "Claude Code",
            name: "Claude Code",
            vendor: "Anthropic",
            desc: "Sonnet und Opus im Safe-Mode",
            badge: "claude auth",
          },
          {
            id: "Google",
            name: "Google",
            vendor: "Antigravity CLI",
            desc: "Gemini-Modelle mit Sandbox",
            badge: "agy acp",
          },
          {
            id: "OpenCode",
            name: "OpenCode",
            vendor: "OpenCode CLI",
            desc: "Lokale und freie Modelle",
            badge: "opencode",
          },
        ],
      },
      cli: {
        title: "Ohne Desktop-App direkt im Terminal",
        desc: "Installiere den Duka-Skill, starte /duka im Projektordner und prüfe alle Screens offline in overview.html.",
        steps: [
          {
            num: "1",
            title: "Skill einmalig installieren",
            text: "Ein Befehl ergänzt deinen Coding-Agenten um alle Gestaltungsregeln und Engine-Kommandos.",
          },
          {
            num: "2",
            title: "Mit /duka im Projekt starten",
            text: "Die Engine legt .duka/project.json an, prüft Geometrie und Kontrast und rendert lokale Vorschauen.",
          },
          {
            num: "3",
            title: "Offline in overview.html prüfen",
            text: "Öffne die eigenständige HTML-Datei im Browser mit Canvas, Views-Panel, Grid-Modus und Zoom.",
          },
          {
            num: "4",
            title: "Version freigeben und exportieren",
            text: "Skriptbar per CLI mit SHA-256-Freigabe und adaptivem HTML- oder JSX-Export.",
          },
        ],
        commandsTitle: "Typische Befehle",
        commands: [
          {
            label: "Skill global installieren",
            copyLabel: "Installationsbefehl kopieren",
            text: "npx skills@latest add Sirkyomi/duka --skill duka -g",
          },
          {
            label: "Im Agenten starten",
            copyLabel: "Prompt kopieren",
            text: "/duka Entwirf ein Finanz-Dashboard mit KPI-Karten und Rechnungsliste",
          },
          {
            label: "Engine lokal ausführen",
            copyLabel: "CLI-Befehl kopieren",
            text: "node /path/to/duka/dist/duka.mjs init && node /path/to/duka/dist/duka.mjs list",
          },
        ],
      },
      compare: {
        headers: ["Funktion", "Mit Duka Desktop", "Ohne App (CLI und overview.html)"],
        rows: [
          ["Projektformat", "Identisch (.duka/)", "Identisch (.duka/)"],
          ["Live-Canvas beim Generieren", "Ja, mit Agent-Cursor und Highlights", "Nach dem Durchlauf in overview.html"],
          ["Element-Auswahl und Inspector", "Direktklick plus Stil- und Texteditor", "Per Prompt oder JSON-Operation"],
          ["Versionsvergleich", "Interaktiver Slider und Nebeneinander", "Separate PNG/SVG und Versionsliste"],
          ["Offline-Übersicht", "Integriert und als Export", "Eigenständige overview.html"],
          ["KI-Anbieter und Isolation", "Geführte Prüfung in der App", "Über deinen bestehenden Agenten"],
          ["Freigabe und JSX/HTML-Export", "Dialog mit anpassbarer Breite", "CLI-Befehl (approve / export)"],
          ["Installation", "Desktop-Paket (Deutsch und Englisch)", "Nur Node.js 22+ und Skill"],
        ],
      },
      bridgeText:
        "Beide Wege teilen denselben Projektordner. Starte im Terminal, verfeinere in Duka Desktop und exportiere per CLI.",
    },
    architecture: {
      heading: "So hängt alles in Duka zusammen",
      lead: "Zuerst der direkte CLI-Ablauf ohne App — danach legt sich Duka Desktop als visuelle Oberfläche um genau dieselben Bausteine.",
      tabs: {
        ecosystem: "Aufbau & Desktop",
        runtime: "Prompt-Ablauf",
      },
      modeCli: "1 · Ohne App (CLI)",
      modeHarness: "2 · Mit Duka Desktop",
      harnessTitle: "Duka Desktop · Oberfläche",
      harnessChips: ["LiveCanvas", "Inspector", "Slider", "Safe-Mode"],
      harnessTelemetry:
        "Duka Desktop legt sich als visuelle Oberfläche um Agent, Skill und Engine — mit LiveCanvas, Inspector, Slider und Safe-Mode.",
      harnessCode: "apps/desktop → wraps(Agent + Skill + Engine)",
      cliLegend: "Ohne App · Direkter CLI-Ablauf",
      harnessLegend: "Mit Duka Desktop · Visuelle Oberfläche",
      runtimeLegend: "Laufzeit · keine Cloud-Zwischenschicht",
      ecosystemLoopLabel: "Visuelle Prüfschleife",
      runtimeLoopLabel: "Visuelle Prüfschleife",
      playLabel: "Animation starten",
      pauseLabel: "Animation pausieren",
      hint: "Wechsle oben zwischen CLI und Desktop oder klicke auf eine Karte darunter.",
      ecosystemNodes: [
        {
          id: "agent",
          step: "01",
          badge: "CLI / Agent",
          title: "KI-Agent (CLI)",
          subtitle: "Codex · Claude · Google · OpenCode",
          relation: "Verwendet: Duka Skill (/duka)",
          telemetry: "Läuft direkt im Terminal über /duka — oder isoliert innerhalb von Duka Desktop.",
          code: "codex · claude · agy · opencode",
        },
        {
          id: "skill",
          step: "02",
          badge: "skills/duka",
          title: "Duka Skill",
          subtitle: "SKILL.md & Design-Regeln",
          relation: "Verwendet: Duka Engine & CLI",
          telemetry: "Definiert Gestaltungsregeln, Prüf-Schritte und das JSON-Protokoll für die Duka Engine.",
          code: "SKILL.md + references/ → duka.mjs",
        },
        {
          id: "engine",
          step: "03",
          badge: "dist/duka.mjs",
          title: "Duka Engine & CLI",
          subtitle: "Layout · Audit · Render · Export",
          relation: "Verwendet: @duka/schema · schreibt .duka/",
          telemetry: "Berechnet Layouts, prüft Geometrie & Kontrast, rendert PNG/SVG/overview.html und exportiert JSX/HTML.",
          code: "duka.mjs edit | preview | approve | export",
        },
        {
          id: "project",
          step: "04",
          badge: ".duka/",
          title: "Lokales Projekt",
          subtitle: "project.json · Versionen · Exports",
          relation: "Geteilt zwischen Desktop & CLI",
          telemetry: "Bleibt eigenständig im Projektordner: identische Screens, Versionen, SHA-256-Freigaben und overview.html.",
          code: ".duka/project.json + previews/overview.html",
        },
      ],
      runtimeNodes: [
        {
          id: "prompt",
          step: "01",
          title: "Prompt & Kontext",
          subtitle: "Chat, Element #id, Bereich",
          telemetry: "Prompt, angeklicktes Element #kpi-1 und Referenzbild werden gebündelt.",
          code: "prompt + [KPI #kpi-1] + crop.png",
        },
        {
          id: "desktop",
          step: "02",
          title: "Duka Desktop",
          subtitle: "Tauri IPC + Node-Host",
          telemetry: "Host lädt SKILL.md, Tokens und den aktuellen Screen-Stand aus .duka/.",
          code: 'invoke("request") → host/workspace.mjs',
        },
        {
          id: "agent",
          step: "03",
          title: "Lokaler KI-Agent",
          subtitle: "Codex · Claude · Google · OpenCode",
          telemetry: "Isolierter CLI-Lauf streamt JSON-Designoperationen ohne Dateizugriff.",
          code: 'stream_op { op: "insert" | "update" }',
        },
        {
          id: "canvas",
          step: "04",
          title: "LiveCanvas",
          subtitle: "60-fps Live-Vorschau",
          telemetry: "Zeichnet jede Operation live mit Agent-Cursor und Terrakotta-Highlight.",
          code: "LiveCanvas.tsx → Canvas 2D",
        },
        {
          id: "engine",
          step: "04",
          title: "Duka Engine",
          subtitle: "Layout, Audit & .duka/",
          telemetry: "Prüft Geometrie & Kontrast, rendert PNG/SVG und startet bei Bedarf die Prüfschleife.",
          code: "duka.mjs edit → .duka/project.json",
        },
        {
          id: "output",
          step: "05",
          title: "Freigabe & Export",
          subtitle: "Slider, SHA-256 & Code",
          telemetry: "V1/V2-Slider, SHA-256-Freigabe und Export als PNG, SVG, HTML oder JSX.",
          code: "approve(sha256) → export.jsx",
        },
      ],
      breakdownHeading: "Was alles zu Duka gehört",
      usesLabel: "Verwendet",
      usedByLabel: "Genutzt von",
      components: [
        {
          nodeId: "desktop",
          name: "Duka Desktop",
          path: "apps/desktop",
          role: "Studio-App",
          summary: "Visuelle Oberfläche mit LiveCanvas, Element-Auswahl, Inspector, Versions-Slider und geführter Anbieter-Einrichtung.",
          uses: "Duka Skill, Duka Engine, lokale KI-CLIs",
          usedBy: "Designer & Entwickler (Windows, macOS, Linux)",
        },
        {
          nodeId: "skill",
          name: "Duka Skill",
          path: "skills/duka",
          role: "Design-Wissen",
          summary: "Gestaltungsregeln (SKILL.md + Referenzen), Anti-Slop-Checks und der /duka-Ablauf für konsistente Oberflächen.",
          uses: "Duka Engine & CLI",
          usedBy: "Duka Desktop & Terminal-Agenten",
        },
        {
          nodeId: "engine",
          name: "Duka Engine & CLI",
          path: "engine/ · dist/duka.mjs",
          role: "Kern-Engine",
          summary: "Deterministischer Layout-Solver, Kontrast- & Geometrie-Audit, PNG/SVG-Renderer, overview.html und HTML/JSX-Exporter (@duka/schema).",
          uses: "@duka/schema, lokale Schriften, Canvas",
          usedBy: "Duka Desktop, Duka Skill & Skripte",
        },
        {
          nodeId: "project",
          name: "Lokales Projekt",
          path: ".duka/",
          role: "Dateiformat",
          summary: "Einheitliches Projektformat mit project.json, unveränderlichen Versionen, SHA-256-Freigaben und Offline-Vorschauen.",
          uses: "Nur lokale Dateien (keine Cloud)",
          usedBy: "Identisch in Desktop & CLI",
        },
      ],
    },
    videos: {
      heading: "So sieht es im Alltag aus",
      lead: "Alle Aufnahmen stammen aus der Desktop-App, der lokalen Engine und der offline generierten overview.html. Umschaltbar zwischen MP4-Video und GIF.",
      filters: {
        all: "Alle",
        desktop: "In Duka Desktop",
        outside: "Ohne App",
      },
      modeMp4: "MP4",
      modeGif: "GIF",
      expand: "Vollbild",
      play: "Video abspielen",
      pause: "Video pausieren",
      closeDialog: "Ansicht schließen",
      items: [
        {
          id: "desktop-live-stream",
          category: "desktop",
          badge: "In Duka Desktop",
          title: "Live-Canvas und Agent-Stream",
          description:
            "Der Agent streamt Operationen direkt auf die Arbeitsfläche mit Cursor, Highlights und fertiger Vorschau.",
          mp4: "/media/de/desktop-live-stream.mp4",
          gif: "/media/de/desktop-live-stream.gif",
          poster: "/media/de/desktop-live-stream-poster.webp",
          alt: "Aufnahme aus Duka Desktop: Prompt wird gesendet, LiveCanvas zeichnet das Forma-Dashboard live.",
        },
        {
          id: "desktop-inspect-compare",
          category: "desktop",
          badge: "In Duka Desktop",
          title: "Inspector, Slider und Export",
          description:
            "Klicke auf eine Karte, öffne die Versionsliste, ziehe den Slider zwischen V1 und V2 und starte den Export.",
          mp4: "/media/de/desktop-inspect-compare.mp4",
          gif: "/media/de/desktop-inspect-compare.gif",
          poster: "/media/de/desktop-inspect-compare-poster.webp",
          alt: "Aufnahme aus Duka Desktop: Elementauswahl, Inspector, Slider-Vergleich und Export-Popover.",
        },
        {
          id: "cli-agent-workflow",
          category: "outside",
          badge: "Ohne App im Terminal",
          title: "Skill und CLI im Terminal",
          description:
            "Von der Installation über /duka und lokale Prüfung bis zur SHA-256-Freigabe und dem JSX-Export.",
          mp4: "/media/de/cli-agent-workflow.mp4",
          gif: "/media/de/cli-agent-workflow.gif",
          poster: "/media/de/cli-agent-workflow-poster.webp",
          alt: "Terminal-Ablauf ohne Desktop-App mit Duka-Engine-Output und JSX-Export.",
        },
        {
          id: "offline-overview",
          category: "outside",
          badge: "Ohne App im Browser",
          title: "overview.html offline erkunden",
          description:
            "Dieselbe Oberfläche ganz ohne App: Canvas, Views-Panel, Grid-Modus und Zoom in einer Datei.",
          mp4: "/media/de/offline-overview.mp4",
          gif: "/media/de/offline-overview.gif",
          poster: "/media/de/offline-overview-poster.webp",
          alt: "Aufnahme der offline generierten overview.html mit Canvas, Views-Panel, Grid-Modus und Detailansicht.",
        },
      ],
    },
    compare: {
      heading: "Gleicher Auftrag. Zweimal umgesetzt.",
      lead: "Ziehe den Regler zwischen direkter HTML-Ausgabe und dem Duka-Entwurf oder teste die Variantenauswahl darunter.",
      fleetTitle: "Fleet Dispatch im Vergleich",
      fleetLead:
        "Links direktes HTML vom Agenten. Rechts derselbe Auftrag über Duka mit Fokus auf zeitkritische Entscheidungen.",
      modeSlider: "Slider",
      modeSbs: "Nebeneinander",
      withoutLabel: "Ohne Duka",
      withLabel: "Mit Duka",
      sliderAria: "Fleet-Dashboard vergleichen: ohne Duka links, mit Duka rechts",
      promptLink: "Briefing auf GitHub lesen",
      pickupTitle: "Ein Detail. Drei Varianten.",
      pickupLead:
        "Wechsle zwischen Ausgangsversion und verfeinerten Alternativen und probiere die lokale Freigabe aus.",
      pickupVariants: [
        {
          id: "original",
          label: "Original",
          src: "/demo/pickup/original.png",
          alt: "Originalentwurf des Pickup-Screens",
          note: "Ausgangsversion (v1)",
        },
        {
          id: "arrival",
          label: "Ankunftszeit",
          src: "/demo/pickup/arrival-time.png",
          alt: "Variante mit hervorgehobener Ankunftszeit",
          note: "Fokus auf ETA (v2)",
        },
        {
          id: "contrast",
          label: "Hoher Kontrast",
          src: "/demo/pickup/high-contrast.png",
          alt: "Variante mit erhöhtem Kontrast für unterwegs",
          note: "Kontrast erhöht (v3)",
        },
      ],
      approveBtn: "Version freigeben",
      approvedBtn: "Freigegeben",
      approvedToast: "Lokal als Übergabe-Version markiert (Demo).",
    },
    start: {
      heading: "In zwei Minuten bereit",
      lead: "Alles läuft lokal auf deinem Rechner ohne Cloud-Zwang und ohne Telemetrie.",
      desktopCard: {
        title: "Duka Desktop",
        text: "Für Windows, macOS und Linux. Enthält die integrierte Engine, den Skill und lokale Schriften.",
        meta: "Version 0.8.0",
        cta: "Herunterladen",
        secondary: "Anleitung öffnen",
      },
      cliCard: {
        title: "Direkt im Terminal",
        text: "Nutze Duka in Claude Code, Codex, OpenCode oder jedem Agenten mit Skill-Unterstützung.",
        commands: [
          {
            label: "Skill installieren",
            copyLabel: "Skill-Befehl kopieren",
            text: "npx skills@latest add Sirkyomi/duka --skill duka -g",
          },
          {
            label: "Ersten Screen entwerfen",
            copyLabel: "Beispiel-Prompt kopieren",
            text: "/duka Entwirf eine Aufgaben-App für Takt",
          },
        ],
      },
    },
    footer: {
      docs: "Dokumentation",
      github: "GitHub",
      roadmap: "Roadmap",
    },
    toast: {
      copied: "In die Zwischenablage kopiert.",
    },
  },
  en: {
    lang: "en",
    otherLang: "de",
    otherHref: "/",
    meta: {
      title: "duka — Local UI design with AI agents",
      description:
        "Work visually in Duka Desktop or stay in the terminal with the skill and CLI. Every screen, version, and approval stays local in your project folder.",
    },
    skip: "Skip to content",
    nav: {
      paths: "Workflows",
      architecture: "Architecture",
      videos: "In action",
      compare: "Compare",
      cta: "Start",
      menuOpen: "Open navigation",
      menuClose: "Close navigation",
    },
    hero: {
      titleStart: "Point it out.",
      titleSelection: "See it change",
      titleTag: "headline",
      titleEnd: "live.",
      subtitle:
        "Work visually in Duka Desktop or stay completely in the terminal with the skill and CLI. Every draft, revision, and approval stays local in your project folder.",
      ctaDesktop: "Duka Desktop",
      ctaCli: "Use the CLI",
      providersNote:
        "Works locally with Codex, Claude Code, Google, and OpenCode.",
      dockLabel: "Switch preview",
      dockModes: [
        { id: "stream", label: "Live Stream" },
        { id: "select", label: "Inspector" },
        { id: "compare", label: "Terminal" },
        { id: "overview", label: "Overview" },
      ],
      playLabel: "Play",
      pauseLabel: "Pause",
    },
    paths: {
      heading: "With Desktop or purely in the terminal",
      lead: "Both paths share the same local render engine, the same skill rules, and the same project format.",
      tabs: {
        desktop: "With Duka Desktop",
        cli: "Without app (CLI)",
        compare: "Compare",
      },
      desktop: {
        title: "Work visually on the live canvas",
        desc: "Built for fast iteration with direct selection, live streaming, inspector controls, slider compare, and clean local export.",
        steps: [
          {
            num: "1",
            title: "Open a folder and pick a provider",
            text: "The assistant detects local CLIs including Codex, Claude Code, Google, and OpenCode using your existing subscriptions.",
          },
          {
            num: "2",
            title: "Watch the screen build live",
            text: "LiveCanvas renders each element onto the workspace with an agent cursor and terracotta highlight.",
          },
          {
            num: "3",
            title: "Click, inspect, compare",
            text: "Select layers for chat context, edit text or color in the inspector, and drag the slider between two versions.",
          },
          {
            num: "4",
            title: "Approve and export cleanly",
            text: "Mark a single version for handoff as PNG, SVG, HTML, or adaptive React/JSX.",
          },
        ],
        providersTitle: "Supported local providers",
        providersLead: "Existing CLIs first, API keys stay optional.",
        providers: [
          {
            id: "Codex",
            name: "Codex",
            vendor: "OpenAI",
            desc: "ChatGPT subscription or API key",
            badge: "codex login",
          },
          {
            id: "Claude Code",
            name: "Claude Code",
            vendor: "Anthropic",
            desc: "Sonnet and Opus in safe mode",
            badge: "claude auth",
          },
          {
            id: "Google",
            name: "Google",
            vendor: "Antigravity CLI",
            desc: "Gemini models with sandbox",
            badge: "agy acp",
          },
          {
            id: "OpenCode",
            name: "OpenCode",
            vendor: "OpenCode CLI",
            desc: "Local and free models",
            badge: "opencode",
          },
        ],
      },
      cli: {
        title: "Headless right inside your terminal",
        desc: "Install the Duka skill, run /duka in your repo, and review every screen offline in overview.html.",
        steps: [
          {
            num: "1",
            title: "Install the skill once",
            text: "One command adds Duka's layout rules and engine commands to your coding agent.",
          },
          {
            num: "2",
            title: "Run /duka in your project",
            text: "The engine initializes .duka/project.json, checks geometry and contrast, and renders local previews.",
          },
          {
            num: "3",
            title: "Inspect offline overview.html",
            text: "Open the self-contained HTML file in any browser with canvas pan, Views panel, grid mode, and zoom.",
          },
          {
            num: "4",
            title: "Approve and export via CLI",
            text: "Scriptable SHA-256 approvals and adaptive HTML or JSX export straight into your codebase.",
          },
        ],
        commandsTitle: "Common commands",
        commands: [
          {
            label: "Install skill globally",
            copyLabel: "Copy install command",
            text: "npx skills@latest add Sirkyomi/duka --skill duka -g",
          },
          {
            label: "Start in your agent",
            copyLabel: "Copy prompt",
            text: "/duka Design a finance dashboard with KPI cards and invoices",
          },
          {
            label: "Run the engine locally",
            copyLabel: "Copy CLI command",
            text: "node /path/to/duka/dist/duka.mjs init && node /path/to/duka/dist/duka.mjs list",
          },
        ],
      },
      compare: {
        headers: ["Capability", "With Duka Desktop", "Without app (CLI and overview.html)"],
        rows: [
          ["Project format", "Identical (.duka/)", "Identical (.duka/)"],
          ["Live streaming canvas", "Yes, with agent cursor and highlights", "After the run in overview.html"],
          ["Selection and inspector", "Click-to-context plus style editor", "Prompt or JSON operation"],
          ["Version comparison", "Interactive slider and side by side", "Separate PNG/SVG and version list"],
          ["Offline overview", "Built in plus export", "Self-contained overview.html"],
          ["Providers and isolation", "Guided checks inside the app", "Via your existing coding agent"],
          ["Approve and JSX/HTML export", "Dialog with adaptive width option", "CLI command (approve / export)"],
          ["Installation", "Desktop bundle (German and English)", "Only Node.js 22+ and skill"],
        ],
      },
      bridgeText:
        "Both paths share the same project folder. Start in the terminal, refine in Desktop, and export via CLI.",
    },
    architecture: {
      heading: "How everything in Duka fits together",
      lead: "First the direct CLI flow without the app — then Duka Desktop wraps those exact same components in a visual harness.",
      tabs: {
        ecosystem: "Architecture & Harness",
        runtime: "Prompt Flow",
      },
      modeCli: "1 · Without app (CLI)",
      modeHarness: "2 · With Duka Desktop Harness",
      harnessTitle: "Duka Desktop · Harness",
      harnessChips: ["LiveCanvas", "Inspector", "Slider", "Safe-Mode"],
      harnessTelemetry:
        "Duka Desktop wraps Agent, Skill, and Engine in a visual harness — adding LiveCanvas, Inspector, Slider, and Safe-Mode.",
      harnessCode: "apps/desktop → wraps(Agent + Skill + Engine)",
      cliLegend: "Without app · Direct CLI flow",
      harnessLegend: "With Duka Desktop · Visual harness",
      runtimeLegend: "Runtime · zero cloud relay",
      ecosystemLoopLabel: "Visual review loop",
      runtimeLoopLabel: "Visual review loop",
      playLabel: "Play animation",
      pauseLabel: "Pause animation",
      hint: "Switch between CLI and Harness above, or click any card below.",
      ecosystemNodes: [
        {
          id: "agent",
          step: "01",
          badge: "CLI / Agent",
          title: "AI Agent (CLI)",
          subtitle: "Codex · Claude · Google · OpenCode",
          relation: "Uses: Duka Skill (/duka)",
          telemetry: "Runs directly in your terminal via /duka — or isolated inside the Duka Desktop harness.",
          code: "codex · claude · agy · opencode",
        },
        {
          id: "skill",
          step: "02",
          badge: "skills/duka",
          title: "Duka Skill",
          subtitle: "SKILL.md & Design Rules",
          relation: "Uses: Duka Engine & CLI",
          telemetry: "Defines layout rules, review steps, and the JSON contract that drives the Duka Engine.",
          code: "SKILL.md + references/ → duka.mjs",
        },
        {
          id: "engine",
          step: "03",
          badge: "dist/duka.mjs",
          title: "Duka Engine & CLI",
          subtitle: "Layout · Audit · Render · Export",
          relation: "Uses: @duka/schema · writes .duka/",
          telemetry: "Solves layouts, checks geometry & contrast, renders PNG/SVG/overview.html, and exports JSX/HTML.",
          code: "duka.mjs edit | preview | approve | export",
        },
        {
          id: "project",
          step: "04",
          badge: ".duka/",
          title: "Local Project",
          subtitle: "project.json · Versions · Exports",
          relation: "Shared between Desktop & CLI",
          telemetry: "Stays outside the harness: identical screens, versions, SHA-256 approvals, and overview.html.",
          code: ".duka/project.json + previews/overview.html",
        },
      ],
      runtimeNodes: [
        {
          id: "prompt",
          step: "01",
          title: "Prompt & Context",
          subtitle: "Chat, Layer #id, Region",
          telemetry: "Bundles your prompt, clicked layer #kpi-1, and optional cropped screenshot.",
          code: "prompt + [KPI #kpi-1] + crop.png",
        },
        {
          id: "desktop",
          step: "02",
          title: "Duka Desktop",
          subtitle: "Tauri IPC + Node Host",
          telemetry: "Host loads SKILL.md, design tokens, and the current screen state from .duka/.",
          code: 'invoke("request") → host/workspace.mjs',
        },
        {
          id: "agent",
          step: "03",
          title: "Local AI Agent",
          subtitle: "Codex · Claude · Google · OpenCode",
          telemetry: "Tool-free isolated CLI streams JSON design operations without file access.",
          code: 'stream_op { op: "insert" | "update" }',
        },
        {
          id: "canvas",
          step: "04",
          title: "LiveCanvas",
          subtitle: "60 fps Live Preview",
          telemetry: "Draws every operation live with the agent cursor and terracotta highlight.",
          code: "LiveCanvas.tsx → Canvas 2D",
        },
        {
          id: "engine",
          step: "04",
          title: "Duka Engine",
          subtitle: "Layout, Audit & .duka/",
          telemetry: "Checks geometry & contrast, renders PNG/SVG, and runs the visual review loop.",
          code: "duka.mjs edit → .duka/project.json",
        },
        {
          id: "output",
          step: "05",
          title: "Approve & Export",
          subtitle: "Slider, SHA-256 & Code",
          telemetry: "V1/V2 slider, SHA-256 approval, and clean PNG, SVG, HTML, or JSX export.",
          code: "approve(sha256) → export.jsx",
        },
      ],
      breakdownHeading: "What makes up Duka",
      usesLabel: "Uses",
      usedByLabel: "Used by",
      components: [
        {
          nodeId: "desktop",
          name: "Duka Desktop",
          path: "apps/desktop",
          role: "Studio App",
          summary: "Visual workspace with LiveCanvas, direct layer selection, inspector, version slider, and guided provider setup.",
          uses: "Duka Skill, Duka Engine, local AI CLIs",
          usedBy: "Designers & developers (Windows, macOS, Linux)",
        },
        {
          nodeId: "skill",
          name: "Duka Skill",
          path: "skills/duka",
          role: "Design Knowledge",
          summary: "Layout guidelines (SKILL.md + references), anti-slop checks, and the /duka workflow for consistent interfaces.",
          uses: "Duka Engine & CLI",
          usedBy: "Duka Desktop & terminal agents",
        },
        {
          nodeId: "engine",
          name: "Duka Engine & CLI",
          path: "engine/ · dist/duka.mjs",
          role: "Core Engine",
          summary: "Deterministic layout solver, contrast & geometry audit, PNG/SVG renderer, overview.html, and HTML/JSX exporter (@duka/schema).",
          uses: "@duka/schema, local fonts, Canvas",
          usedBy: "Duka Desktop, Duka Skill & scripts",
        },
        {
          nodeId: "project",
          name: "Local Project",
          path: ".duka/",
          role: "File Format",
          summary: "Unified project format with project.json, immutable versions, SHA-256 approvals, and offline previews.",
          uses: "Local files only (no cloud)",
          usedBy: "Identical in Desktop & CLI",
        },
      ],
    },
    videos: {
      heading: "How it looks in practice",
      lead: "Every clip comes from the desktop app, the local engine, and the offline overview.html. Toggle inline between MP4 video and GIF.",
      filters: {
        all: "All",
        desktop: "In Duka Desktop",
        outside: "Without app",
      },
      modeMp4: "MP4",
      modeGif: "GIF",
      expand: "Fullscreen",
      play: "Play video",
      pause: "Pause video",
      closeDialog: "Close preview",
      items: [
        {
          id: "desktop-live-stream",
          category: "desktop",
          badge: "In Duka Desktop",
          title: "Live canvas and agent stream",
          description:
            "Operations stream directly onto the workspace with the agent cursor, highlights, and final preview.",
          mp4: "/media/en/desktop-live-stream.mp4",
          gif: "/media/en/desktop-live-stream.gif",
          poster: "/media/en/desktop-live-stream-poster.webp",
          alt: "Duka Desktop recording: prompt sent and LiveCanvas drawing the Forma dashboard live.",
        },
        {
          id: "desktop-inspect-compare",
          category: "desktop",
          badge: "In Duka Desktop",
          title: "Inspector, slider, and export",
          description:
            "Click any card, open the version popover, drag the divider between V1 and V2, and start the export.",
          mp4: "/media/en/desktop-inspect-compare.mp4",
          gif: "/media/en/desktop-inspect-compare.gif",
          poster: "/media/en/desktop-inspect-compare-poster.webp",
          alt: "Duka Desktop recording: layer selection, inspector, slider compare, and export popover.",
        },
        {
          id: "cli-agent-workflow",
          category: "outside",
          badge: "Without app in terminal",
          title: "Skill and CLI in the terminal",
          description:
            "From installing the skill through /duka and local checks to SHA-256 approval and JSX export.",
          mp4: "/media/en/cli-agent-workflow.mp4",
          gif: "/media/en/cli-agent-workflow.gif",
          poster: "/media/en/cli-agent-workflow-poster.webp",
          alt: "Terminal workflow without the desktop app showing Duka engine output and JSX export.",
        },
        {
          id: "offline-overview",
          category: "outside",
          badge: "Without app in browser",
          title: "Explore offline overview.html",
          description:
            "The exact same interface without the app: canvas, Views panel, grid mode, and zoom in one file.",
          mp4: "/media/en/offline-overview.mp4",
          gif: "/media/en/offline-overview.gif",
          poster: "/media/en/offline-overview-poster.webp",
          alt: "Recording of the offline overview.html with infinite canvas, Views sidebar, grid mode, and detail zoom.",
        },
      ],
    },
    compare: {
      heading: "Same brief. Built twice.",
      lead: "Drag the divider between direct HTML output and the Duka draft, or flip through the variants below.",
      fleetTitle: "Fleet dispatch comparison",
      fleetLead:
        "Left: direct HTML from the agent. Right: the same brief designed through Duka with clear priority for urgent decisions.",
      modeSlider: "Slider",
      modeSbs: "Side by side",
      withoutLabel: "Without Duka",
      withLabel: "With Duka",
      sliderAria: "Compare fleet dashboards: without Duka on the left, with Duka on the right",
      promptLink: "Read the brief on GitHub",
      pickupTitle: "One detail. Three variants.",
      pickupLead:
        "Switch between baseline and refined alternatives and try the local approval flow.",
      pickupVariants: [
        {
          id: "original",
          label: "Original",
          src: "/demo/pickup/original.png",
          alt: "Original pickup screen design",
          note: "Baseline (v1)",
        },
        {
          id: "arrival",
          label: "Arrival time",
          src: "/demo/pickup/arrival-time.png",
          alt: "Variant emphasizing arrival time",
          note: "ETA focus (v2)",
        },
        {
          id: "contrast",
          label: "High contrast",
          src: "/demo/pickup/high-contrast.png",
          alt: "High-contrast variant for outdoor readability",
          note: "Contrast tuned (v3)",
        },
      ],
      approveBtn: "Approve version",
      approvedBtn: "Approved",
      approvedToast: "Marked locally as the handoff version (demo).",
    },
    start: {
      heading: "Ready in two minutes",
      lead: "Everything runs locally on your machine with no forced cloud and no telemetry.",
      desktopCard: {
        title: "Duka Desktop",
        text: "For Windows, macOS, and Linux. Bundles the engine, skill, and local fonts.",
        meta: "Version 0.8.0",
        cta: "Download",
        secondary: "Open guide",
      },
      cliCard: {
        title: "Use the CLI",
        text: "Run Duka inside Claude Code, Codex, OpenCode, or any agent that supports skills.",
        commands: [
          {
            label: "Install the skill",
            copyLabel: "Copy skill command",
            text: "npx skills@latest add Sirkyomi/duka --skill duka -g",
          },
          {
            label: "Design your first screen",
            copyLabel: "Copy example prompt",
            text: "/duka Design a task app for Takt",
          },
        ],
      },
    },
    footer: {
      docs: "Docs",
      github: "GitHub",
      roadmap: "Roadmap",
    },
    toast: {
      copied: "Copied to clipboard.",
    },
  },
};
