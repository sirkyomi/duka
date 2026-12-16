import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
gsap.registerPlugin(ScrollTrigger);
gsap.ticker.lagSmoothing(0);
const el = (id: string) => document.getElementById(id)!;
function focusVisible(target: HTMLElement) {
  target.focus({ preventScroll: true });
  const { top, bottom } = target.getBoundingClientRect();
  // Keep the focus outline visible without moving an already visible control.
  const margin = 8;
  if (top < margin || bottom > document.documentElement.clientHeight - margin)
    target.scrollIntoView({ block: "center", behavior: "instant" });
}
const buttons = [
  ...document.querySelectorAll<HTMLButtonElement>("[data-stage]"),
];
const prompts = [
  "Design a revenue dashboard for Forma",
  "Smooth the line and highlight June 20",
  "Show the overview and recent payments",
];
const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
let tour: gsap.core.Timeline | undefined;
const layers = ["#final", "#draft", "#payments"];
const screen = document.querySelector<HTMLElement>(".screen")!;
screen.setAttribute("role", "group");
const indicator = el("indicator");
function positionIndicator() {
  const active = buttons.find(button => button.getAttribute("aria-pressed") === "true")!;
  indicator.style.transform = `translateX(${active.offsetLeft}px)`;
  indicator.style.width = active.offsetWidth + "px";
}
const stageSize = new ResizeObserver(positionIndicator);
buttons.forEach(button => stageSize.observe(button));
stageSize.observe(indicator.parentElement!);
function select(i: number) {
  buttons.forEach((b, j) => b.setAttribute("aria-pressed", String(i === j)));
  positionIndicator();
  screen.setAttribute("aria-label", prompts[i]);
  el("request").textContent = prompts[i];
}
function reset() {
  tour?.kill();
  tour = undefined;
  control(true);
  gsap.killTweensOf([...layers, "#request"]);
  gsap.set(layers, { clearProps: "all" });
  gsap.set("#request", { clearProps: "all" });
}
function stage(i: number) {
  reset();
  select(i);
  if (i === 0) gsap.set("#draft", { opacity: 1 });
  if (i === 2) {
    gsap.set("#payments", {
      opacity: 1,
      scale: 0.61,
      xPercent: 18,
      yPercent: 10,
      boxShadow: "0 10px 40px #14285344",
    });
    gsap.set("#final", { scale: 0.61, xPercent: -18, yPercent: -10 });
  }
  if (!motion.matches)
    gsap.from(layers[[1, 0, 2][i]], { opacity: 0, duration: 0.32 });
}
buttons.forEach((button, i) => (button.onclick = () => stage(i)));
function play(scroll = false) {
  if (scroll) el("demo").scrollIntoView({
    block: "center",
    behavior: motion.matches ? "instant" : "smooth",
  });
  if (scroll && motion.matches) focusVisible(el("demo-control"));
  reset();
  control(false);
  const tl = (tour = gsap.timeline({ repeat: -1, defaults: { ease: "power2.inOut" } }));
  function type(i: number) {
    const value = { n: 0 };
    tl.call(() => select(i)).to(value, {
      n: prompts[i].length,
      duration: 0.85,
      ease: "none",
      onUpdate: () => {
        el("request").textContent = prompts[i].slice(0, Math.floor(value.n));
      },
    });
  }
  tl.set("#final", { opacity: 0 }).set("#draft", {
    opacity: 1,
    clipPath: "inset(0 100% 0 0)",
  });
  type(0);
  tl.to("#draft", { clipPath: "inset(0 81.8% 0 0)", duration: 0.4 })
    .to("#draft", { clipPath: "inset(0 0 0 0)", duration: 0.85 })
    .to("#final", { opacity: 1, duration: 0 });
  type(1);
  tl.to("#draft", { clipPath: "inset(0 0 0 100%)", duration: 1.3 }).to(
    {},
    { duration: 0.7 },
  );
  type(2);
  tl.to("#final", { scale: 0.61, xPercent: -18, yPercent: -10, duration: 0.8 })
    .fromTo(
      "#payments",
      { xPercent: 94, scale: 0.61, opacity: 0 },
      {
        opacity: 1,
        xPercent: 18,
        yPercent: 10,
        boxShadow: "0 10px 40px #14285344",
        duration: 0.9,
      },
      "<",
    )
    .to({}, { duration: 1.2 });
  tl.to("#payments", { xPercent: 100, opacity: 0, duration: 0.6 })
    .to("#final", { scale: 1, xPercent: 0, yPercent: 0, duration: 0.6 }, "<")
    .to({}, { duration: 1.8 })
    .to(["#final", "#request"], { autoAlpha: 0, duration: 0.55 });
}
function control(paused: boolean) {
  const button = el("demo-control");
  button.classList.toggle("paused", paused);
  button.title = paused ? "Play demo" : "Pause demo";
  button.setAttribute("aria-label", button.title);
}
function pauseDemo() {
  tour?.pause();
  control(true);
}
el("play").onclick = () => play(true);
el("demo-control").onclick = () => {
  if (!tour) return play();
  if (!tour.paused()) return pauseDemo();
  tour.resume();
  control(false);
};
const visible = new IntersectionObserver(([entry]) => {
  if (entry.isIntersecting && !motion.matches) {
    play();
    visible.disconnect();
  }
});
function setupMotion() {
  visible.disconnect();
  el("demo-control").hidden = false;
  stage(1);
  if (!motion.matches) visible.observe(el("demo"));
}
setupMotion();
motion.addEventListener("change", setupMotion);
const slider = document.querySelector<HTMLInputElement>(".compare input")!;
slider.oninput = () =>
  slider.parentElement!.style.setProperty("--cut", slider.value + "%");
const platform = el("platform") as HTMLSelectElement;
platform.onchange = () => (el("artifact").textContent = platform.value);
const menu = el("menu");
function toggle(open: boolean) {
  menu.setAttribute("aria-expanded", String(open));
  el("nav").classList.toggle("open", open);
  menu.textContent = open ? "Close" : "Menu";
}
menu.onclick = () => toggle(menu.getAttribute("aria-expanded") !== "true");
el("nav").onclick = () => toggle(false);
document.addEventListener("focusin", (event) => {
  if (event.target !== menu && !el("nav").contains(event.target as Node))
    toggle(false);
});
window.matchMedia("(max-width: 800px)").addEventListener("change", () => toggle(false));
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  if (menu.getAttribute("aria-expanded") === "true") {
    toggle(false);
    focusVisible(menu);
  } else if (!el("live").hidden) {
    toggleChart(false);
    focusVisible(el("try"));
  }
});

document.querySelectorAll<HTMLButtonElement>(".copy").forEach((button) => {
  const code = el(button.getAttribute("aria-describedby")!);
  const status = button.closest(".prompt-example")!.querySelector(".copy-status")!;
  const label = button.querySelector(".copy-label")!;
  let reset: number;
  button.hidden = false;
  function showSuccess() {
    button.classList.add("copied");
    label.textContent = "Copied";
    status.textContent = "Copied to clipboard.";
    reset = window.setTimeout(() => {
      button.classList.remove("copied");
      label.textContent = "Copy";
      status.textContent = "";
    }, 2000);
  }
  button.onclick = async () => {
    window.clearTimeout(reset);
    status.textContent = "";
    if (typeof navigator.clipboard?.writeText === "function") {
      try {
        await navigator.clipboard.writeText(code.textContent!);
        return showSuccess();
      } catch {
        // Keep the manual selection available when clipboard access is denied.
      }
    }
    button.classList.remove("copied");
    label.textContent = "Copy";
    const selection = window.getSelection();
    if (!selection) {
      status.textContent = "Select the text above and choose Copy.";
      return;
    }
    const range = document.createRange();
    range.selectNodeContents(code);
    selection.removeAllRanges();
    selection.addRange(range);
    // LAN previews over HTTP lack the async Clipboard API.
    if (!window.isSecureContext) {
      try {
        if (document.execCommand("copy")) {
          selection.removeAllRanges();
          return showSuccess();
        }
      } catch {
        // Leave the prompt selected for manual copying.
      }
    }
    status.textContent = "Text selected. Press Ctrl+C or Command+C, or choose Copy on your device.";
  };
});
const mm = gsap.matchMedia();
mm.add("(prefers-reduced-motion: no-preference)", () => {
  gsap.from("header .logo span", {
    y: -14,
    ease: "bounce.out",
    duration: 0.75,
  });
  gsap.from(".intro>*", {
    y: 15,
    opacity: 0,
    stagger: 0.07,
    duration: 0.65,
    ease: "power3.out",
  });
  gsap.from(".studio", {
    y: 26,
    opacity: 0,
    duration: 0.8,
    ease: "power3.out",
  });
  gsap.to(".waves", {
    y: 20,
    duration: 2.2,
    ease: "sine.inOut",
    yoyo: true,
    repeat: 1,
  });
  gsap.utils
    .toArray<HTMLElement>(
      ".features article,.block h2,.setup li",
    )
    .forEach((target) => {
      gsap.from(target, {
        scrollTrigger: { trigger: target, start: "top 94%", once: true },
        y: 22,
        opacity: 0,
        duration: 0.65,
        ease: "power2.out",
      });
    });
});
function toggleChart(open: boolean) {
  el("live").hidden = !open;
  el("try").setAttribute("aria-expanded", String(open));
  el("try").textContent = open ? "Close chart" : "Try the coded chart";
  if (!open) return;
  focusVisible(el("point"));
  if (!motion.matches)
    gsap.fromTo("#live", { opacity: 0 }, { opacity: 1, duration: 0.35, overwrite: true });
}
el("try").onclick = () => toggleChart(el("live").hidden);
el("point").onclick = () => {
  const active = el("point").getAttribute("aria-pressed") !== "true";
  el("point").setAttribute("aria-pressed", String(active));
  el("point").textContent = active ? "Hide highlight" : "Show highlight";
  el("highlight").style.visibility = active ? "visible" : "hidden";
};

const liveVideo = document.getElementById("live-video") as HTMLVideoElement | null;
if (liveVideo) {
  const liveToggle = el("live-toggle") as HTMLButtonElement;
  const liveToggleLabel = liveToggle.querySelector(".live-toggle-label")!;
  const liveTime = el("live-time");
  const liveProgressFill = el("live-progress-fill");
  const liveChapterMobile = el("live-chapter-mobile");
  const chapterButtons = [
    ...document.querySelectorAll<HTMLButtonElement>(".live-chapters button[data-seek]"),
  ];
  const chapters = chapterButtons.map((btn) => ({
    btn,
    num: btn.querySelector("span")?.textContent || "",
    label: btn.textContent?.replace(/^\s*\d+\s*/, "").trim() || "",
    start: Number(btn.dataset.seek || 0),
  }));

  const formatTime = (sec: number) => {
    if (!Number.isFinite(sec) || sec < 0) return "0:00";
    const total = Math.floor(sec);
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  };

  function syncToggleUI() {
    const paused = liveVideo!.paused;
    liveToggle.classList.toggle("paused", paused);
    liveToggleLabel.textContent = paused ? "Play" : "Pause";
    liveToggle.setAttribute("aria-label", paused ? "Play live demo" : "Pause live demo");
    liveToggle.setAttribute("aria-pressed", String(paused));
  }

  function syncProgress() {
    const duration = Number.isFinite(liveVideo!.duration) && liveVideo!.duration > 0 ? liveVideo!.duration : 16.5;
    const current = liveVideo!.currentTime || 0;
    liveTime.textContent = `${formatTime(current)} / ${formatTime(duration)}`;
    liveProgressFill.style.width = `${Math.min(100, Math.max(0, (current / duration) * 100))}%`;
    let activeIdx = 0;
    for (let i = 0; i < chapters.length; i++) {
      if (current >= chapters[i].start - 0.15) activeIdx = i;
    }
    chapters.forEach((c, idx) =>
      c.btn.setAttribute("aria-pressed", String(idx === activeIdx)),
    );
    const active = chapters[activeIdx];
    if (active) {
      const numEl = document.createElement("span");
      numEl.textContent = active.num;
      liveChapterMobile.replaceChildren(numEl, document.createTextNode(" " + active.label));
    }
  }

  function applyLiveMotionPreference() {
    if (motion.matches) {
      liveVideo!.removeAttribute("autoplay");
      liveVideo!.pause();
    } else {
      liveVideo!.muted = true;
      liveVideo!.play().catch(() => {});
    }
    syncToggleUI();
  }

  liveToggle.onclick = () => {
    if (liveVideo.paused) {
      liveVideo.muted = true;
      liveVideo.play().catch(() => {});
    } else {
      liveVideo.pause();
    }
  };

  chapters.forEach((c) => {
    c.btn.onclick = () => {
      liveVideo.currentTime = c.start;
      syncProgress();
    };
  });

  liveVideo.addEventListener("play", syncToggleUI);
  liveVideo.addEventListener("pause", syncToggleUI);
  liveVideo.addEventListener("loadedmetadata", syncProgress);
  liveVideo.addEventListener("timeupdate", syncProgress);
  motion.addEventListener("change", applyLiveMotionPreference);
  applyLiveMotionPreference();
  syncProgress();
}
