const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// 1. Sticky Header elevation + 2px terracotta scroll progress hairline
const header = document.querySelector<HTMLElement>("[data-header]");
const progressBar = document.querySelector<HTMLElement>("[data-scroll-progress]");
function updateScrollChrome() {
  const y = window.scrollY;
  header?.classList.toggle("is-scrolled", y > 8);
  if (progressBar) {
    const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    progressBar.style.transform = `scaleX(${Math.min(1, Math.max(0, y / max))})`;
  }
}
updateScrollChrome();
window.addEventListener("scroll", updateScrollChrome, { passive: true });
window.addEventListener("resize", updateScrollChrome, { passive: true });

// 1b. Mobile Navigation Drawer
const menuToggle = document.querySelector<HTMLButtonElement>("[data-mobile-menu-toggle]");
const mobileNav = document.querySelector<HTMLElement>("[data-mobile-nav]");
if (menuToggle && mobileNav) {
  const setMenuOpen = (open: boolean) => {
    mobileNav.hidden = !open;
    menuToggle.setAttribute("aria-expanded", String(open));
    menuToggle.dataset.state = open ? "open" : "closed";
    menuToggle.setAttribute(
      "aria-label",
      open
        ? menuToggle.dataset.labelClose || "Close navigation"
        : menuToggle.dataset.labelOpen || "Open navigation",
    );
  };
  setMenuOpen(false);
  menuToggle.addEventListener("click", () => {
    setMenuOpen(mobileNav.hidden);
  });
  for (const link of mobileNav.querySelectorAll<HTMLAnchorElement>("a")) {
    link.addEventListener("click", () => setMenuOpen(false));
  }
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !mobileNav.hidden) {
      setMenuOpen(false);
      menuToggle.focus();
    }
  });
  document.addEventListener("click", (e) => {
    if (!mobileNav.hidden && header && !header.contains(e.target as Node)) {
      setMenuOpen(false);
    }
  });
  window.addEventListener(
    "resize",
    () => {
      if (window.innerWidth > 780 && !mobileNav.hidden) setMenuOpen(false);
    },
    { passive: true },
  );
}

// 2. Sliding Pill Indicator helper
function positionIndicator(group: HTMLElement, ensureVisible = false) {
  const pill = group.querySelector<HTMLElement>("[data-indicator]");
  const active = group.querySelector<HTMLElement>(".is-active");
  if (!pill || !active) return;
  pill.style.width = `${active.offsetWidth}px`;
  pill.style.transform = `translateX(${active.offsetLeft}px)`;
  if (ensureVisible && group.scrollWidth > group.clientWidth + 2) {
    active.scrollIntoView({
      behavior: reducedMotion ? "auto" : "smooth",
      inline: "nearest",
      block: "nearest",
    });
  }
}

const indicatorGroups = [...document.querySelectorAll<HTMLElement>("[data-indicator-group]")];
function syncAllIndicators() {
  for (const g of indicatorGroups) positionIndicator(g);
}
window.addEventListener("resize", syncAllIndicators, { passive: true });
window.addEventListener("orientationchange", syncAllIndicators, { passive: true });
requestAnimationFrame(syncAllIndicators);
document.fonts?.ready.then(syncAllIndicators).catch(() => {});

// 3. Staggered Scroll Reveals
const reveals = [...document.querySelectorAll<HTMLElement>(".reveal")];
if (reducedMotion || !("IntersectionObserver" in window)) {
  for (const el of reveals) el.classList.add("is-visible");
} else {
  const revealObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          revealObserver.unobserve(entry.target);
        }
      }
    },
    { threshold: 0.08, rootMargin: "0px 0px -24px 0px" },
  );
  for (const el of reveals) revealObserver.observe(el);
}

// 4. Toast Stack
const toastRegion = document.querySelector<HTMLElement>("[data-toast-region]");
function showToast(message: string) {
  if (!toastRegion) return;
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = message;
  toastRegion.appendChild(el);
  window.setTimeout(() => {
    el.classList.add("is-leaving");
    window.setTimeout(() => el.remove(), 160);
  }, 2400);
}

// 5. Copy buttons with contextual Copy -> Check icon cross-fade
for (const btn of document.querySelectorAll<HTMLButtonElement>("[data-copy]")) {
  let resetTimer: number | undefined;
  btn.addEventListener("click", async () => {
    const text = btn.dataset.copy || "";
    const toastMsg = btn.dataset.copiedToast || "Copied";
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    btn.dataset.state = "copied";
    showToast(toastMsg);
    window.clearTimeout(resetTimer);
    resetTimer = window.setTimeout(() => {
      delete btn.dataset.state;
    }, 1800);
  });
}

// 6. Hero Studio Dock & Video Switcher
const hero = document.querySelector<HTMLElement>("[data-hero]");
if (hero) {
  const modeBtns = [...hero.querySelectorAll<HTMLButtonElement>("[data-hero-mode]")];
  const videos = [...hero.querySelectorAll<HTMLVideoElement>("[data-hero-video]")];
  const playToggle = hero.querySelector<HTMLButtonElement>("[data-hero-play-toggle]");
  const group = hero.querySelector<HTMLElement>("[data-indicator-group]");

  let userPaused = reducedMotion;

  function activeHeroVideo() {
    return videos.find((v) => v.classList.contains("is-active")) || videos[0];
  }

  function updateHeroPlayState() {
    if (!playToggle) return;
    playToggle.dataset.state = userPaused ? "paused" : "playing";
    playToggle.setAttribute(
      "aria-label",
      userPaused ? playToggle.dataset.labelPlay || "Play" : playToggle.dataset.labelPause || "Pause",
    );
    const v = activeHeroVideo();
    if (!v) return;
    if (userPaused) v.pause();
    else v.play().catch(() => {});
  }

  function setHeroMode(id: string) {
    for (const btn of modeBtns) {
      const active = btn.dataset.heroMode === id;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", String(active));
    }
    for (const v of videos) {
      const active = v.dataset.heroVideo === id;
      v.classList.toggle("is-active", active);
      v.setAttribute("aria-hidden", String(!active));
      if (active) {
        if (v.preload === "none") v.preload = "metadata";
        if (!userPaused) v.play().catch(() => {});
      } else {
        v.pause();
      }
    }
    if (group) positionIndicator(group, true);
  }

  for (const btn of modeBtns) {
    btn.addEventListener("click", () => setHeroMode(btn.dataset.heroMode || "stream"));
  }
  playToggle?.addEventListener("click", () => {
    userPaused = !userPaused;
    updateHeroPlayState();
  });
  updateHeroPlayState();
}

// 7. Workflow Paths Tabs
const pathsSection = document.querySelector<HTMLElement>("[data-paths]");
if (pathsSection) {
  const pathBtns = [...pathsSection.querySelectorAll<HTMLButtonElement>("[data-path-tab]")];
  const pathPanels = [...pathsSection.querySelectorAll<HTMLElement>("[data-path-panel]")];
  const group = pathsSection.querySelector<HTMLElement>("[data-indicator-group]");

  const selectPath = (id: string) => {
    for (const btn of pathBtns) {
      const active = btn.dataset.pathTab === id;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", String(active));
    }
    for (const panel of pathPanels) {
      const active = panel.dataset.pathPanel === id;
      panel.hidden = !active;
      panel.classList.toggle("is-active", active);
    }
    if (group) positionIndicator(group, true);
  };

  for (const btn of pathBtns) {
    btn.addEventListener("click", () => selectPath(btn.dataset.pathTab || "desktop"));
  }
  for (const cta of document.querySelectorAll<HTMLElement>("[data-open-path]")) {
    cta.addEventListener("click", () => {
      const target = cta.dataset.openPath;
      if (target) selectPath(target);
    });
  }
}

// 8. Featured Video & GIF Theater + Playlist
const gallery = document.querySelector<HTMLElement>("[data-gallery]");
if (gallery) {
  const filterBtns = [...gallery.querySelectorAll<HTMLButtonElement>("[data-filter]")];
  const playlistItems = [...gallery.querySelectorAll<HTMLButtonElement>("[data-playlist-item]")];
  const group = gallery.querySelector<HTMLElement>("[data-indicator-group]");

  const theater = gallery.querySelector<HTMLElement>("[data-theater]");
  const vid = gallery.querySelector<HTMLVideoElement>("[data-theater-video]");
  const gif = gallery.querySelector<HTMLImageElement>("[data-theater-gif]");
  const bar = gallery.querySelector<HTMLElement>("[data-theater-bar]");
  const titleEl = gallery.querySelector<HTMLElement>("[data-theater-title]");
  const descEl = gallery.querySelector<HTMLElement>("[data-theater-desc]");
  const playBtn = gallery.querySelector<HTMLButtonElement>("[data-theater-play]");
  const expandBtn = gallery.querySelector<HTMLButtonElement>("[data-theater-expand]");
  const fmtBtns = [...gallery.querySelectorAll<HTMLButtonElement>("[data-fmt]")];

  const dialog = gallery.querySelector<HTMLDialogElement>("[data-media-dialog]");
  const dialogTitle = gallery.querySelector<HTMLElement>("[data-dialog-title]");
  const dialogVideo = gallery.querySelector<HTMLVideoElement>("[data-dialog-video]");
  const dialogImg = gallery.querySelector<HTMLImageElement>("[data-dialog-img]");
  const dialogClose = gallery.querySelector<HTMLButtonElement>("[data-dialog-close]");

  let manualPaused = reducedMotion;

  const activateItem = (item: HTMLButtonElement) => {
    if (!theater) return;
    for (const el of playlistItems) {
      const active = el === item;
      el.classList.toggle("is-active", active);
      el.setAttribute("aria-selected", String(active));
    }
    const mp4 = item.dataset.mp4 || "";
    const gifUrl = item.dataset.gif || "";
    const poster = item.dataset.poster || "";
    const title = item.dataset.title || "";
    const desc = item.dataset.desc || "";
    const alt = item.dataset.alt || "";

    theater.dataset.mp4 = mp4;
    theater.dataset.gif = gifUrl;
    theater.dataset.title = title;
    theater.dataset.alt = alt;
    if (titleEl) titleEl.textContent = title;
    if (descEl) descEl.textContent = desc;
    if (bar) bar.style.transform = "scaleX(0)";

    if (vid) {
      vid.src = mp4;
      vid.poster = poster;
      vid.setAttribute("aria-label", alt);
      if (theater.dataset.format === "mp4" && !manualPaused) {
        vid.play().catch(() => {});
      }
    }
    if (gif) {
      gif.alt = alt;
      if (theater.dataset.format === "gif") {
        gif.src = gifUrl;
      }
    }
  };

  for (const item of playlistItems) {
    item.addEventListener("click", () => {
      activateItem(item);
      if (window.innerWidth <= 1020) {
        const stageFrame = theater?.querySelector<HTMLElement>(".theater-frame");
        if (stageFrame && stageFrame.getBoundingClientRect().top < 64) {
          stageFrame.scrollIntoView({
            behavior: reducedMotion ? "auto" : "smooth",
            block: "nearest",
          });
        }
      }
    });
  }

  for (const btn of filterBtns) {
    btn.addEventListener("click", () => {
      const filter = btn.dataset.filter || "all";
      for (const b of filterBtns) {
        const active = b === btn;
        b.classList.toggle("is-active", active);
        b.setAttribute("aria-selected", String(active));
      }
      let firstVisible: HTMLButtonElement | null = null;
      let activeStillVisible = false;
      for (const item of playlistItems) {
        const show = filter === "all" || item.dataset.category === filter;
        item.hidden = !show;
        if (show && !firstVisible) firstVisible = item;
        if (show && item.classList.contains("is-active")) activeStillVisible = true;
      }
      if (!activeStillVisible && firstVisible) activateItem(firstVisible);
      if (group) positionIndicator(group, true);
    });
  }

  vid?.addEventListener("timeupdate", () => {
    if (bar && vid.duration > 0) {
      bar.style.transform = `scaleX(${vid.currentTime / vid.duration})`;
    }
  });

  if (playBtn && reducedMotion) {
    playBtn.dataset.state = "paused";
  }

  playBtn?.addEventListener("click", () => {
    if (!vid || theater?.dataset.format !== "mp4") return;
    if (vid.paused) {
      manualPaused = false;
      playBtn.dataset.state = "playing";
      playBtn.setAttribute("aria-label", playBtn.dataset.labelPause || "Pause");
      vid.play().catch(() => {});
    } else {
      manualPaused = true;
      playBtn.dataset.state = "paused";
      playBtn.setAttribute("aria-label", playBtn.dataset.labelPlay || "Play");
      vid.pause();
    }
  });

  for (const fbtn of fmtBtns) {
    fbtn.addEventListener("click", () => {
      if (!theater) return;
      const fmt = fbtn.dataset.fmt || "mp4";
      theater.dataset.format = fmt;
      for (const b of fmtBtns) {
        const active = b === fbtn;
        b.classList.toggle("is-active", active);
        b.setAttribute("aria-pressed", String(active));
      }
      if (fmt === "gif") {
        vid?.pause();
        if (vid) vid.hidden = true;
        if (gif) {
          gif.src = theater.dataset.gif || "";
          gif.hidden = false;
        }
        if (playBtn) playBtn.hidden = true;
        if (bar) bar.style.transform = "scaleX(0)";
      } else {
        if (gif) gif.hidden = true;
        if (vid) {
          vid.hidden = false;
          if (!manualPaused) vid.play().catch(() => {});
        }
        if (playBtn) playBtn.hidden = false;
      }
    });
  }

  if (theater && "IntersectionObserver" in window) {
    const obs = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!vid || theater.dataset.format !== "mp4") continue;
          if (entry.isIntersecting && !manualPaused) {
            vid.play().catch(() => {});
            if (playBtn) playBtn.dataset.state = "playing";
          } else {
            vid.pause();
            if (playBtn) playBtn.dataset.state = "paused";
          }
        }
      },
      { threshold: 0.3 },
    );
    obs.observe(theater);
  }

  expandBtn?.addEventListener("click", () => {
    if (!theater || !dialog || !dialogTitle || !dialogVideo || !dialogImg) return;
    dialogTitle.textContent = theater.dataset.title || "";
    if (theater.dataset.format === "gif") {
      dialogVideo.pause();
      dialogVideo.hidden = true;
      dialogImg.src = theater.dataset.gif || "";
      dialogImg.alt = theater.dataset.alt || "";
      dialogImg.hidden = false;
    } else {
      dialogImg.hidden = true;
      dialogVideo.src = theater.dataset.mp4 || "";
      dialogVideo.hidden = false;
      dialogVideo.play().catch(() => {});
    }
    dialog.showModal();
  });

  const closeDialog = () => {
    dialogVideo?.pause();
    dialog?.close();
  };
  dialogClose?.addEventListener("click", closeDialog);
  dialog?.addEventListener("click", (e) => {
    if (e.target === dialog) closeDialog();
  });
}

// 9. Fleet Compare Slider + Mode Toggle
const fleetCompare = document.querySelector<HTMLElement>("[data-fleet-compare]");
if (fleetCompare) {
  const stage = fleetCompare.querySelector<HTMLElement>("[data-compare-stage]");
  const range = fleetCompare.querySelector<HTMLInputElement>("[data-compare-range]");
  const modeBtns = [...fleetCompare.querySelectorAll<HTMLButtonElement>("[data-cmp-mode]")];
  const group = fleetCompare.querySelector<HTMLElement>("[data-indicator-group]");

  if (stage && range) {
    const syncSplit = () => {
      stage.style.setProperty("--split", `${range.value}%`);
    };
    syncSplit();
    range.addEventListener("input", syncSplit);
    range.addEventListener("pointerdown", () => stage.classList.add("is-dragging"));
    const endDrag = () => stage.classList.remove("is-dragging");
    range.addEventListener("pointerup", endDrag);
    range.addEventListener("pointercancel", endDrag);
  }

  for (const btn of modeBtns) {
    btn.addEventListener("click", () => {
      const mode = btn.dataset.cmpMode || "slider";
      fleetCompare.dataset.mode = mode;
      for (const b of modeBtns) {
        const active = b === btn;
        b.classList.toggle("is-active", active);
        b.setAttribute("aria-selected", String(active));
      }
      if (group) positionIndicator(group, true);
    });
  }
}

// 10. Pickup Variant Switcher + Mock Approve Toast
const pickup = document.querySelector<HTMLElement>("[data-pickup]");
if (pickup) {
  const tabs = [...pickup.querySelectorAll<HTMLButtonElement>("[data-pickup-tab]")];
  const imgs = [...pickup.querySelectorAll<HTMLImageElement>("[data-pickup-img]")];
  const noteEl = pickup.querySelector<HTMLElement>("[data-pickup-note]");
  const approveBtn = pickup.querySelector<HTMLButtonElement>("[data-approve-demo]");
  const group = pickup.querySelector<HTMLElement>("[data-indicator-group]");
  const approvedSet = new Set<string>();
  let currentId = tabs[0]?.dataset.pickupTab || "original";

  const syncApproveBtn = () => {
    if (!approveBtn) return;
    const isApproved = approvedSet.has(currentId);
    approveBtn.classList.toggle("is-approved", isApproved);
    const span = approveBtn.querySelector("span");
    if (span) {
      span.textContent = isApproved
        ? approveBtn.dataset.labelApproved || "Approved"
        : approveBtn.dataset.labelApprove || "Approve";
    }
  };

  for (const tab of tabs) {
    tab.addEventListener("click", () => {
      currentId = tab.dataset.pickupTab || "original";
      for (const t of tabs) {
        const active = t === tab;
        t.classList.toggle("is-active", active);
        t.setAttribute("aria-selected", String(active));
      }
      for (const img of imgs) {
        img.classList.toggle("is-active", img.dataset.pickupImg === currentId);
      }
      if (noteEl) noteEl.textContent = tab.dataset.note || "";
      syncApproveBtn();
      if (group) positionIndicator(group, true);
    });
  }

  approveBtn?.addEventListener("click", () => {
    approvedSet.add(currentId);
    syncApproveBtn();
    showToast(approveBtn.dataset.toast || "Approved");
  });
}

// 11. Animated Architecture Documentation & Duka Desktop Harness Graph
const archSection = document.querySelector<HTMLElement>("[data-arch-graph]");
if (archSection) {
  type ArchView = "ecosystem" | "runtime";
  type EcoPhase = {
    start: number;
    end: number;
    harness: "off" | "trace" | "on";
    nodes: readonly string[];
    edges: readonly string[];
    a: string | null;
    loop: boolean;
    showHarnessTelemetry?: boolean;
  };
  type RunPhase = {
    start: number;
    end: number;
    nodes: readonly string[];
    edges: readonly string[];
    a: string | null;
    b: string | null;
    loop: boolean;
  };

  const frame = archSection.querySelector<HTMLElement>(".arch-canvas-frame");
  const viewBtns = [...archSection.querySelectorAll<HTMLButtonElement>("[data-arch-view]")];
  const viewGroup = archSection.querySelector<HTMLElement>("[data-indicator-group]");
  const ecoModesWrap = archSection.querySelector<HTMLElement>("[data-arch-eco-modes]");
  const ecoModeBtns = [...archSection.querySelectorAll<HTMLButtonElement>("[data-eco-mode]")];
  const runtimeLegendWrap = archSection.querySelector<HTMLElement>("[data-arch-runtime-legend]");
  const harnessEl = archSection.querySelector<HTMLElement>("[data-arch-harness]");
  const harnessRect = archSection.querySelector<SVGRectElement>("[data-harness-rect]");

  const panels: Record<ArchView, HTMLElement | null> = {
    ecosystem: archSection.querySelector<HTMLElement>('[data-arch-panel="ecosystem"]'),
    runtime: archSection.querySelector<HTMLElement>('[data-arch-panel="runtime"]'),
  };
  const svgs: Record<ArchView, SVGSVGElement | null> = {
    ecosystem: archSection.querySelector<SVGSVGElement>('[data-arch-svg="ecosystem"]'),
    runtime: archSection.querySelector<SVGSVGElement>('[data-arch-svg="runtime"]'),
  };
  const loopLabelEl = archSection.querySelector<HTMLElement>("[data-arch-loop-label]");
  const loopChip = archSection.querySelector<HTMLElement>("[data-arch-loop-chip]");
  const playBtn = archSection.querySelector<HTMLButtonElement>("[data-arch-play-toggle]");
  const stepEl = archSection.querySelector<HTMLElement>("[data-arch-step]");
  const titleEl = archSection.querySelector<HTMLElement>("[data-arch-title]");
  const descEl = archSection.querySelector<HTMLElement>("[data-arch-desc]");
  const codeEl = archSection.querySelector<HTMLElement>("[data-arch-code]");
  const partCards = [...archSection.querySelectorAll<HTMLButtonElement>("[data-arch-part]")];

  const nodeEls = new Map<string, HTMLButtonElement>();
  for (const el of archSection.querySelectorAll<HTMLButtonElement>("[data-node]")) {
    const id = el.dataset.node;
    if (id) nodeEls.set(id, el);
  }
  const edgeEls = new Map<string, SVGPathElement>();
  for (const el of archSection.querySelectorAll<SVGPathElement>("[data-edge]")) {
    const id = el.dataset.edge;
    if (id) edgeEls.set(id, el);
  }
  const trailEls = new Map<string, SVGPathElement>();
  for (const el of archSection.querySelectorAll<SVGPathElement>("[data-trail]")) {
    const id = el.dataset.trail;
    if (id) trailEls.set(id, el);
  }
  const bubbleEls = new Map<string, SVGGElement>();
  for (const el of archSection.querySelectorAll<SVGGElement>("[data-bubble]")) {
    const id = el.dataset.bubble;
    if (id) bubbleEls.set(id, el);
  }

  const pathLengths = new Map<string, number>();
  let harnessPerimeter = 1000;

  function rectInPanel(panel: HTMLElement, el: HTMLElement) {
    const sRect = panel.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    return {
      left: r.left - sRect.left,
      right: r.right - sRect.left,
      top: r.top - sRect.top,
      bottom: r.bottom - sRect.top,
      cx: r.left - sRect.left + r.width / 2,
      cy: r.top - sRect.top + r.height / 2,
      w: r.width,
      h: r.height,
    };
  }

  function makeBezier(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    horizontal: boolean,
  ) {
    if (horizontal) {
      const dx = Math.max(24, Math.abs(x2 - x1) * 0.48);
      return `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${(x1 + dx).toFixed(1)} ${y1.toFixed(1)}, ${(x2 - dx).toFixed(1)} ${y2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;
    }
    const dy = Math.max(16, Math.abs(y2 - y1) * 0.5);
    return `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${x1.toFixed(1)} ${(y1 + dy).toFixed(1)}, ${x2.toFixed(1)} ${(y2 - dy).toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;
  }

  // Orthogonal rounded-corner return bus entering target strictly vertically at 90°
  function makeOrthogonalReturnH(
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    busY: number,
    radius = 14,
  ) {
    const r = Math.min(radius, Math.max(4, Math.abs(fromX - toX) / 4), Math.max(4, Math.abs(busY - fromY) / 2));
    return [
      `M ${fromX.toFixed(1)} ${fromY.toFixed(1)}`,
      `L ${fromX.toFixed(1)} ${(busY - r).toFixed(1)}`,
      `Q ${fromX.toFixed(1)} ${busY.toFixed(1)} ${(fromX - r).toFixed(1)} ${busY.toFixed(1)}`,
      `L ${(toX + r).toFixed(1)} ${busY.toFixed(1)}`,
      `Q ${toX.toFixed(1)} ${busY.toFixed(1)} ${toX.toFixed(1)} ${(busY - r).toFixed(1)}`,
      `L ${toX.toFixed(1)} ${(toY + 4).toFixed(1)}`,
    ].join(" ");
  }

  // Mobile vertical orthogonal return bus entering target strictly horizontally at 0°
  function makeOrthogonalReturnV(
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    busX: number,
    radius = 12,
  ) {
    const r = Math.min(radius, Math.max(4, Math.abs(busX - fromX) / 2), Math.max(4, Math.abs(fromY - toY) / 4));
    return [
      `M ${fromX.toFixed(1)} ${fromY.toFixed(1)}`,
      `L ${(busX - r).toFixed(1)} ${fromY.toFixed(1)}`,
      `Q ${busX.toFixed(1)} ${fromY.toFixed(1)} ${busX.toFixed(1)} ${(fromY - r).toFixed(1)}`,
      `L ${busX.toFixed(1)} ${(toY + r).toFixed(1)}`,
      `Q ${busX.toFixed(1)} ${toY.toFixed(1)} ${(busX - r).toFixed(1)} ${toY.toFixed(1)}`,
      `L ${(toX + 4).toFixed(1)} ${toY.toFixed(1)}`,
    ].join(" ");
  }

  // Ultra-narrow mobile left-side orthogonal channel to bypass intermediate stacked cards
  function makeOrthogonalLeftV(
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    busX: number,
    radius = 10,
  ) {
    const r = Math.min(radius, Math.max(4, Math.abs(fromX - busX) / 2), Math.max(4, Math.abs(toY - fromY) / 4));
    return [
      `M ${fromX.toFixed(1)} ${fromY.toFixed(1)}`,
      `L ${(busX + r).toFixed(1)} ${fromY.toFixed(1)}`,
      `Q ${busX.toFixed(1)} ${fromY.toFixed(1)} ${busX.toFixed(1)} ${(fromY + r).toFixed(1)}`,
      `L ${busX.toFixed(1)} ${(toY - r).toFixed(1)}`,
      `Q ${busX.toFixed(1)} ${toY.toFixed(1)} ${(busX + r).toFixed(1)} ${toY.toFixed(1)}`,
      `L ${(toX - 4).toFixed(1)} ${toY.toFixed(1)}`,
    ].join(" ");
  }

  function setPaths(defs: Record<string, string>) {
    for (const [id, dStr] of Object.entries(defs)) {
      const path = edgeEls.get(id);
      if (!path) continue;
      path.setAttribute("d", dStr);
      try {
        pathLengths.set(id, path.getTotalLength());
      } catch {
        pathLengths.set(id, 0);
      }
    }
  }

  function buildPaths(view: ArchView) {
    const panel = panels[view];
    const svg = svgs[view];
    if (!panel || !svg || panel.hidden) return;
    const sRect = panel.getBoundingClientRect();
    if (sRect.width <= 0 || sRect.height <= 0) return;
    svg.setAttribute("viewBox", `0 0 ${sRect.width} ${sRect.height}`);
    const horizontal = window.innerWidth >= 920;

    if (view === "ecosystem") {
      const agent = nodeEls.get("eco:agent");
      const skill = nodeEls.get("eco:skill");
      const engine = nodeEls.get("eco:engine");
      const project = nodeEls.get("eco:project");
      if (!agent || !skill || !engine || !project) return;

      const ra = rectInPanel(panel, agent);
      const rs = rectInPanel(panel, skill);
      const re = rectInPanel(panel, engine);
      const rp = rectInPanel(panel, project);

      if (harnessEl && harnessRect) {
        const rh = rectInPanel(panel, harnessEl);
        harnessRect.setAttribute("x", rh.left.toFixed(1));
        harnessRect.setAttribute("y", rh.top.toFixed(1));
        harnessRect.setAttribute("width", Math.max(0, rh.w).toFixed(1));
        harnessRect.setAttribute("height", Math.max(0, rh.h).toFixed(1));
        harnessPerimeter = Math.max(10, 2 * (rh.w + rh.h));
        harnessRect.setAttribute("stroke-dasharray", `${harnessPerimeter.toFixed(1)} ${harnessPerimeter.toFixed(1)}`);
      }

      if (horizontal) {
        const busY = Math.max(ra.bottom, re.bottom) + 34;
        setPaths({
          "eco:agent-skill": `M ${ra.right.toFixed(1)} ${ra.cy.toFixed(1)} L ${(rs.left - 4).toFixed(1)} ${rs.cy.toFixed(1)}`,
          "eco:skill-engine": `M ${rs.right.toFixed(1)} ${rs.cy.toFixed(1)} L ${(re.left - 4).toFixed(1)} ${re.cy.toFixed(1)}`,
          "eco:engine-project": `M ${re.right.toFixed(1)} ${re.cy.toFixed(1)} L ${(rp.left - 4).toFixed(1)} ${rp.cy.toFixed(1)}`,
          "eco:engine-agent": makeOrthogonalReturnH(re.cx, re.bottom, ra.cx, ra.bottom, busY),
        });
      } else {
        const rh = harnessEl ? rectInPanel(panel, harnessEl) : null;
        const busX = rh
          ? Math.min(rh.right - 9, Math.max(ra.right, re.right) + 15)
          : Math.min(sRect.width - 10, Math.max(ra.right, re.right) + 16);
        setPaths({
          "eco:agent-skill": `M ${ra.cx.toFixed(1)} ${ra.bottom.toFixed(1)} L ${rs.cx.toFixed(1)} ${(rs.top - 4).toFixed(1)}`,
          "eco:skill-engine": `M ${rs.cx.toFixed(1)} ${rs.bottom.toFixed(1)} L ${re.cx.toFixed(1)} ${(re.top - 4).toFixed(1)}`,
          "eco:engine-project": `M ${re.cx.toFixed(1)} ${re.bottom.toFixed(1)} L ${rp.cx.toFixed(1)} ${(rp.top - 4).toFixed(1)}`,
          "eco:engine-agent": makeOrthogonalReturnV(re.right, re.cy, ra.right, ra.cy, busX),
        });
      }
      return;
    }

    const p = nodeEls.get("run:prompt");
    const d = nodeEls.get("run:desktop");
    const a = nodeEls.get("run:agent");
    const c = nodeEls.get("run:canvas");
    const e = nodeEls.get("run:engine");
    const o = nodeEls.get("run:output");
    if (!p || !d || !a || !c || !e || !o) return;

    const rp = rectInPanel(panel, p);
    const rd = rectInPanel(panel, d);
    const ra = rectInPanel(panel, a);
    const rc = rectInPanel(panel, c);
    const re = rectInPanel(panel, e);
    const ro = rectInPanel(panel, o);

    if (horizontal) {
      const busY = re.bottom + 32;
      setPaths({
        "run:prompt-desktop": `M ${rp.right.toFixed(1)} ${rp.cy.toFixed(1)} L ${(rd.left - 4).toFixed(1)} ${rd.cy.toFixed(1)}`,
        "run:desktop-agent": `M ${rd.right.toFixed(1)} ${rd.cy.toFixed(1)} L ${(ra.left - 4).toFixed(1)} ${ra.cy.toFixed(1)}`,
        "run:agent-canvas": makeBezier(ra.right, ra.cy - 8, rc.left - 4, rc.cy, true),
        "run:agent-engine": makeBezier(ra.right, ra.cy + 8, re.left - 4, re.cy, true),
        "run:engine-agent": makeOrthogonalReturnH(re.cx, re.bottom, ra.cx, ra.bottom, busY),
        "run:canvas-output": makeBezier(rc.right, rc.cy, ro.left - 4, ro.cy - 8, true),
        "run:engine-output": makeBezier(re.right, re.cy, ro.left - 4, ro.cy + 8, true),
      });
    } else {
      const busX = Math.min(sRect.width - 10, Math.max(ra.right, re.right) + 16);
      const branchSideBySide = Math.abs(rc.top - re.top) < 24;
      if (branchSideBySide) {
        setPaths({
          "run:prompt-desktop": `M ${rp.cx.toFixed(1)} ${rp.bottom.toFixed(1)} L ${rd.cx.toFixed(1)} ${(rd.top - 4).toFixed(1)}`,
          "run:desktop-agent": `M ${rd.cx.toFixed(1)} ${rd.bottom.toFixed(1)} L ${ra.cx.toFixed(1)} ${(ra.top - 4).toFixed(1)}`,
          "run:agent-canvas": makeBezier(ra.cx - 18, ra.bottom, rc.cx, rc.top - 4, false),
          "run:agent-engine": makeBezier(ra.cx + 18, ra.bottom, re.cx, re.top - 4, false),
          "run:engine-agent": makeOrthogonalReturnV(re.right, re.cy, ra.right, ra.cy, busX),
          "run:canvas-output": makeBezier(rc.cx, rc.bottom, ro.cx - 18, ro.top - 4, false),
          "run:engine-output": makeBezier(re.cx, re.bottom, ro.cx + 18, ro.top - 4, false),
        });
      } else {
        const leftBusX = Math.max(8, Math.min(ra.left, rc.left, re.left, ro.left) - 14);
        setPaths({
          "run:prompt-desktop": `M ${rp.cx.toFixed(1)} ${rp.bottom.toFixed(1)} L ${rd.cx.toFixed(1)} ${(rd.top - 4).toFixed(1)}`,
          "run:desktop-agent": `M ${rd.cx.toFixed(1)} ${rd.bottom.toFixed(1)} L ${ra.cx.toFixed(1)} ${(ra.top - 4).toFixed(1)}`,
          "run:agent-canvas": `M ${ra.cx.toFixed(1)} ${ra.bottom.toFixed(1)} L ${rc.cx.toFixed(1)} ${(rc.top - 4).toFixed(1)}`,
          "run:agent-engine": makeOrthogonalLeftV(ra.left, ra.cy, re.left, re.cy, leftBusX),
          "run:engine-agent": makeOrthogonalReturnV(re.right, re.cy, ra.right, ra.cy, busX),
          "run:canvas-output": makeOrthogonalLeftV(rc.left, rc.cy, ro.left, ro.cy, leftBusX),
          "run:engine-output": `M ${re.cx.toFixed(1)} ${re.bottom.toFixed(1)} L ${ro.cx.toFixed(1)} ${(ro.top - 4).toFixed(1)}`,
        });
      }
    }
  }

  function setHarnessProgress(progress: number) {
    const p = Math.max(0, Math.min(1, progress));
    if (harnessRect) {
      if (p <= 0.001) {
        harnessRect.setAttribute("opacity", "0");
        harnessRect.setAttribute("stroke-dashoffset", harnessPerimeter.toFixed(1));
      } else {
        harnessRect.setAttribute("opacity", Math.min(1, p * 2.5).toFixed(2));
        harnessRect.setAttribute(
          "stroke-dashoffset",
          (harnessPerimeter * (1 - p)).toFixed(1),
        );
      }
    }
    harnessEl?.classList.toggle("is-visible", p >= 0.35);
    for (const btn of ecoModeBtns) {
      const isHarnessMode = btn.dataset.ecoMode === "harness";
      const active = p >= 0.25 ? isHarnessMode : !isHarnessMode;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", String(active));
    }
  }

  function placeSignal(
    prefix: "eco" | "run",
    slot: "a" | "b",
    edgeId: string | null,
    t: number,
  ) {
    const bubble = bubbleEls.get(`${prefix}:${slot}`);
    const trail = trailEls.get(`${prefix}:${slot}`);
    if (!edgeId) {
      bubble?.setAttribute("opacity", "0");
      trail?.setAttribute("opacity", "0");
      return;
    }
    const path = edgeEls.get(edgeId);
    const len = pathLengths.get(edgeId) ?? 0;
    const dStr = path?.getAttribute("d") || "";
    if (!path || len <= 0 || !dStr) {
      bubble?.setAttribute("opacity", "0");
      trail?.setAttribute("opacity", "0");
      return;
    }
    const clamped = Math.max(0, Math.min(1, t));
    const headDist = clamped * len;
    const pt = path.getPointAtLength(headDist);
    bubble?.setAttribute("transform", `translate(${pt.x.toFixed(1)}, ${pt.y.toFixed(1)})`);
    bubble?.setAttribute("opacity", "1");

    if (trail) {
      const trailLen = Math.min(44, len * 0.45, Math.max(4, headDist));
      trail.setAttribute("d", dStr);
      trail.setAttribute("stroke-dasharray", `${trailLen.toFixed(1)} ${len.toFixed(1)}`);
      trail.setAttribute("stroke-dashoffset", `${(-(headDist - trailLen)).toFixed(1)}`);
      trail.setAttribute("opacity", "1");
    }
  }

  function setTelemetry(step: string, title: string, desc: string, code: string) {
    if (stepEl) stepEl.textContent = step;
    if (titleEl) titleEl.textContent = title;
    if (descEl) descEl.textContent = desc;
    if (codeEl) codeEl.textContent = code;
  }

  function setActiveVisual(
    view: ArchView,
    activeNodes: readonly string[],
    activeEdges: readonly string[],
    loopActive: boolean,
    overrideHarnessTelemetry = false,
  ) {
    const prefix = view === "ecosystem" ? "eco" : "run";
    const markerIdle = `url(#arch-chev-${prefix})`;
    const markerLit = `url(#arch-chev-${prefix}-lit)`;

    for (const [id, el] of nodeEls.entries()) {
      if (!id.startsWith(prefix + ":")) continue;
      const active = activeNodes.includes(id);
      el.classList.toggle("is-active", active);
      el.setAttribute("aria-pressed", String(active));
    }
    for (const [id, path] of edgeEls.entries()) {
      if (!id.startsWith(prefix + ":")) continue;
      const lit = activeEdges.includes(id);
      path.classList.toggle("is-lit", lit);
      path.setAttribute("marker-end", lit ? markerLit : markerIdle);
    }
    loopChip?.classList.toggle("is-active", loopActive);

    if (overrideHarnessTelemetry && frame) {
      setTelemetry(
        frame.dataset.harnessStep || "+",
        frame.dataset.harnessTitle || "Duka Desktop · Harness",
        frame.dataset.harnessTelemetry || "",
        frame.dataset.harnessCode || "",
      );
    } else {
      const primaryId = activeNodes[0];
      const primary = primaryId ? nodeEls.get(primaryId) : undefined;
      if (primary) {
        setTelemetry(
          primary.dataset.step || "",
          primary.dataset.title || "",
          primary.dataset.telemetry || "",
          primary.dataset.code || "",
        );
      }
    }

    const activeParts = new Set<string>();
    if (overrideHarnessTelemetry) activeParts.add("desktop");
    for (const id of activeNodes) {
      const part = nodeEls.get(id)?.dataset.part;
      if (part) activeParts.add(part);
      else if (id === "run:desktop") activeParts.add("desktop");
      else if (id === "run:engine") activeParts.add("engine");
    }
    for (const card of partCards) {
      const isLit = Boolean(card.dataset.archPart && activeParts.has(card.dataset.archPart));
      card.classList.toggle("is-active", isLit);
      card.setAttribute("aria-pressed", String(isLit));
    }
  }

  // Two-Act Ecosystem Timeline:
  // Act 1 (0..4200): Direct CLI flow WITHOUT Duka Desktop harness
  // Act 2 (4200..10400): Duka Desktop harness wraps [Agent, Skill, Engine] + review loop!
  const ECO_TOTAL_MS = 10400;
  const ECO_PHASES: readonly EcoPhase[] = [
    { start: 0, end: 1300, harness: "off", nodes: ["eco:agent", "eco:skill"], edges: ["eco:agent-skill"], a: "eco:agent-skill", loop: false },
    { start: 1300, end: 2600, harness: "off", nodes: ["eco:skill", "eco:engine"], edges: ["eco:skill-engine"], a: "eco:skill-engine", loop: false },
    { start: 2600, end: 3900, harness: "off", nodes: ["eco:engine", "eco:project"], edges: ["eco:engine-project"], a: "eco:engine-project", loop: false },
    { start: 3900, end: 4200, harness: "off", nodes: ["eco:project"], edges: [], a: null, loop: false },
    { start: 4200, end: 5400, harness: "trace", nodes: ["eco:agent", "eco:skill", "eco:engine"], edges: [], a: null, loop: false, showHarnessTelemetry: true },
    { start: 5400, end: 6500, harness: "on", nodes: ["eco:agent", "eco:skill"], edges: ["eco:agent-skill"], a: "eco:agent-skill", loop: false },
    { start: 6500, end: 7600, harness: "on", nodes: ["eco:skill", "eco:engine"], edges: ["eco:skill-engine"], a: "eco:skill-engine", loop: false },
    { start: 7600, end: 8900, harness: "on", nodes: ["eco:engine", "eco:agent"], edges: ["eco:engine-agent"], a: "eco:engine-agent", loop: true },
    { start: 8900, end: 10000, harness: "on", nodes: ["eco:engine", "eco:project"], edges: ["eco:engine-project"], a: "eco:engine-project", loop: false },
    { start: 10000, end: 10400, harness: "on", nodes: ["eco:project"], edges: [], a: null, loop: false },
  ];

  const RUN_TOTAL_MS = 7900;
  const RUN_PHASES: readonly RunPhase[] = [
    { start: 0, end: 1300, nodes: ["run:prompt", "run:desktop"], edges: ["run:prompt-desktop"], a: "run:prompt-desktop", b: null, loop: false },
    { start: 1300, end: 2600, nodes: ["run:desktop", "run:agent"], edges: ["run:desktop-agent"], a: "run:desktop-agent", b: null, loop: false },
    { start: 2600, end: 4000, nodes: ["run:canvas", "run:engine"], edges: ["run:agent-canvas", "run:agent-engine"], a: "run:agent-canvas", b: "run:agent-engine", loop: false },
    { start: 4000, end: 5300, nodes: ["run:engine", "run:agent"], edges: ["run:engine-agent"], a: "run:engine-agent", b: null, loop: true },
    { start: 5300, end: 6800, nodes: ["run:output"], edges: ["run:canvas-output", "run:engine-output"], a: "run:canvas-output", b: "run:engine-output", loop: false },
    { start: 6800, end: 7900, nodes: ["run:output"], edges: [], a: null, b: null, loop: false },
  ];

  const focusMap: Record<
    string,
    { view: ArchView; harness?: number; edges: string[]; a: string | null; b: string | null; t: number; loop: boolean }
  > = {
    "eco:agent": { view: "ecosystem", harness: 0, edges: ["eco:agent-skill"], a: "eco:agent-skill", b: null, t: 0.45, loop: false },
    "eco:skill": { view: "ecosystem", harness: 1, edges: ["eco:agent-skill", "eco:skill-engine"], a: "eco:skill-engine", b: null, t: 0.4, loop: false },
    "eco:engine": { view: "ecosystem", harness: 1, edges: ["eco:skill-engine", "eco:engine-project", "eco:engine-agent"], a: "eco:engine-agent", b: null, t: 0.45, loop: true },
    "eco:project": { view: "ecosystem", harness: 1, edges: ["eco:engine-project"], a: "eco:engine-project", b: null, t: 0.85, loop: false },
    "run:prompt": { view: "runtime", edges: ["run:prompt-desktop"], a: "run:prompt-desktop", b: null, t: 0.35, loop: false },
    "run:desktop": { view: "runtime", edges: ["run:prompt-desktop", "run:desktop-agent"], a: "run:desktop-agent", b: null, t: 0.38, loop: false },
    "run:agent": { view: "runtime", edges: ["run:desktop-agent", "run:agent-canvas", "run:agent-engine"], a: "run:agent-canvas", b: "run:agent-engine", t: 0.45, loop: false },
    "run:canvas": { view: "runtime", edges: ["run:agent-canvas", "run:canvas-output"], a: "run:canvas-output", b: null, t: 0.35, loop: false },
    "run:engine": { view: "runtime", edges: ["run:agent-engine", "run:engine-agent", "run:engine-output"], a: "run:engine-agent", b: "run:engine-output", t: 0.4, loop: true },
    "run:output": { view: "runtime", edges: ["run:canvas-output", "run:engine-output"], a: "run:canvas-output", b: "run:engine-output", t: 0.85, loop: false },
  };

  let currentView: ArchView = "ecosystem";
  let focusedState: { kind: "node"; id: string } | { kind: "harness" } | null = null;
  let playing = !reducedMotion;
  let inView = false;
  let elapsed = 0;
  let lastTs = 0;
  let rafId = 0;

  function easeInOut(x: number) {
    return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
  }

  function renderFrame(ms: number) {
    if (currentView === "ecosystem") {
      const tMod = ((ms % ECO_TOTAL_MS) + ECO_TOTAL_MS) % ECO_TOTAL_MS;
      const phase = ECO_PHASES.find((p) => tMod >= p.start && tMod < p.end) || ECO_PHASES[0];
      const localT = easeInOut((tMod - phase.start) / Math.max(1, phase.end - phase.start));
      const harnessProg =
        phase.harness === "off" ? 0 : phase.harness === "on" ? 1 : localT;
      setHarnessProgress(harnessProg);
      setActiveVisual(
        "ecosystem",
        phase.nodes,
        phase.edges,
        phase.loop,
        Boolean(phase.showHarnessTelemetry),
      );
      placeSignal("eco", "a", phase.a, localT);
      return;
    }

    const tMod = ((ms % RUN_TOTAL_MS) + RUN_TOTAL_MS) % RUN_TOTAL_MS;
    const phase = RUN_PHASES.find((p) => tMod >= p.start && tMod < p.end) || RUN_PHASES[0];
    const localT = easeInOut((tMod - phase.start) / Math.max(1, phase.end - phase.start));
    setActiveVisual("runtime", phase.nodes, phase.edges, phase.loop);
    placeSignal("run", "a", phase.a, localT);
    placeSignal("run", "b", phase.b, localT);
  }

  function renderFocused() {
    if (!focusedState) return;
    if (focusedState.kind === "harness") {
      setHarnessProgress(1);
      setActiveVisual(
        "ecosystem",
        ["eco:agent", "eco:skill", "eco:engine"],
        ["eco:agent-skill", "eco:skill-engine", "eco:engine-agent"],
        true,
        true,
      );
      placeSignal("eco", "a", "eco:engine-agent", 0.5);
      return;
    }
    const cfg = focusMap[focusedState.id];
    if (!cfg) return;
    const prefix = cfg.view === "ecosystem" ? "eco" : "run";
    if (cfg.view === "ecosystem" && cfg.harness !== undefined) {
      setHarnessProgress(cfg.harness);
    }
    setActiveVisual(cfg.view, [focusedState.id], cfg.edges, cfg.loop);
    placeSignal(prefix, "a", cfg.a, cfg.t);
    if (prefix === "run") placeSignal("run", "b", cfg.b, cfg.t);
  }

  function syncPlayBtn() {
    if (!playBtn) return;
    playBtn.dataset.state = playing ? "playing" : "paused";
    playBtn.setAttribute(
      "aria-label",
      playing ? playBtn.dataset.labelPause || "Pause" : playBtn.dataset.labelPlay || "Play",
    );
  }

  function stopLoop() {
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    lastTs = 0;
  }

  function tick(ts: number) {
    if (!playing || !inView) {
      rafId = 0;
      lastTs = 0;
      return;
    }
    if (!lastTs) lastTs = ts;
    elapsed += ts - lastTs;
    lastTs = ts;
    renderFrame(elapsed);
    rafId = window.requestAnimationFrame(tick);
  }

  function startLoop() {
    if (playing && inView && !rafId) {
      lastTs = 0;
      rafId = window.requestAnimationFrame(tick);
    }
  }

  function switchView(next: ArchView, opts?: { keepPaused?: boolean }) {
    currentView = next;
    for (const btn of viewBtns) {
      const active = btn.dataset.archView === next;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", String(active));
    }
    if (viewGroup) positionIndicator(viewGroup, true);
    if (ecoModesWrap) ecoModesWrap.hidden = next !== "ecosystem";
    if (runtimeLegendWrap) runtimeLegendWrap.hidden = next !== "runtime";
    for (const key of ["ecosystem", "runtime"] as const) {
      const panel = panels[key];
      if (panel) panel.hidden = key !== next;
    }
    if (loopLabelEl && frame) {
      loopLabelEl.textContent =
        next === "ecosystem"
          ? frame.dataset.loopEcosystem || ""
          : frame.dataset.loopRuntime || "";
    }
    elapsed = 0;
    focusedState = null;
    buildPaths(next);
    renderFrame(0);
    if (!opts?.keepPaused && playing) startLoop();
  }

  for (const btn of viewBtns) {
    btn.addEventListener("click", () => {
      switchView(btn.dataset.archView === "runtime" ? "runtime" : "ecosystem");
    });
  }

  for (const btn of ecoModeBtns) {
    btn.addEventListener("click", () => {
      const mode = btn.dataset.ecoMode;
      focusedState = null;
      if (mode === "harness") {
        elapsed = 4200;
        renderFrame(elapsed);
      } else {
        elapsed = 0;
        renderFrame(elapsed);
      }
      if (!playing) {
        if (mode === "harness") {
          focusedState = { kind: "harness" };
          renderFocused();
        }
      } else {
        startLoop();
      }
    });
  }

  playBtn?.addEventListener("click", () => {
    playing = !playing;
    if (playing) focusedState = null;
    syncPlayBtn();
    if (playing) startLoop();
    else stopLoop();
  });

  for (const [id, btn] of nodeEls.entries()) {
    btn.addEventListener("click", () => {
      playing = false;
      focusedState = { kind: "node", id };
      stopLoop();
      syncPlayBtn();
      renderFocused();
    });
  }

  for (const card of partCards) {
    card.addEventListener("click", () => {
      const part = card.dataset.archPart;
      if (!part) return;
      playing = false;
      stopLoop();
      syncPlayBtn();
      if (currentView !== "ecosystem") {
        switchView("ecosystem", { keepPaused: true });
      }
      focusedState =
        part === "desktop"
          ? { kind: "harness" }
          : { kind: "node", id: `eco:${part}` };
      renderFocused();
    });
  }

  const ro = new ResizeObserver(() => {
    buildPaths(currentView);
    if (focusedState) renderFocused();
    else renderFrame(elapsed);
  });
  if (panels.ecosystem) ro.observe(panels.ecosystem);
  if (panels.runtime) ro.observe(panels.runtime);

  buildPaths("ecosystem");
  syncPlayBtn();
  renderFrame(0);
  document.fonts?.ready.then(() => buildPaths(currentView)).catch(() => {});

  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver(
      (entries) => {
        inView = entries.some((e) => e.isIntersecting);
        if (inView) {
          buildPaths(currentView);
          startLoop();
        } else {
          stopLoop();
        }
      },
      { threshold: 0.12 },
    );
    io.observe(archSection);
  } else {
    inView = true;
    startLoop();
  }
}
