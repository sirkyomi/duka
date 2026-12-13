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
  "Build from overview v2",
];
const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
let tour: gsap.core.Timeline | undefined;
const layers = ["#final", "#draft", "#payments", "#handoff"];
const screen = document.querySelector<HTMLElement>(".screen")!;
screen.setAttribute("role", "group");
function select(i: number) {
  buttons.forEach((b, j) => b.setAttribute("aria-pressed", String(i === j)));
  screen.setAttribute("aria-label", prompts[i]);
  el("request").textContent = prompts[i];
}
function reset() {
  el("live").hidden = true;
  tour?.kill();
  tour = undefined;
  control("demo", true);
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
  if (i === 3) gsap.set("#handoff", { autoAlpha: 1, pointerEvents: "auto" });
  if (!motion.matches)
    gsap.from(layers[[1, 0, 2, 3][i]], { opacity: 0, duration: 0.32 });
}
buttons.forEach((button, i) => (button.onclick = () => stage(i)));
function play(scroll = false) {
  if (scroll) el("demo").scrollIntoView({
    block: "center",
    behavior: motion.matches ? "instant" : "smooth",
  });
  if (scroll && motion.matches) focusVisible(el("demo-control"));
  reset();
  control("demo", false);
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
  type(3);
  tl.to("#payments", { xPercent: 100, opacity: 0, duration: 0.6 })
    .to("#final", { scale: 1, xPercent: 0, yPercent: 0, duration: 0.6 }, "<")
    .to("#handoff", { autoAlpha: 1, pointerEvents: "auto", duration: 0.6 })
    .to({}, { duration: 3.5 })
    .set("#handoff", { pointerEvents: "none" })
    .to(["#handoff", "#final", "#request"], { autoAlpha: 0, duration: 0.65 });
}
function control(kind: "demo" | "flow", paused: boolean) {
  const button = el(kind + "-control");
  button.classList.toggle("paused", paused);
  button.title = (paused ? "Play " : "Pause ") + (kind === "flow" ? "workflow" : "demo");
  button.setAttribute("aria-label", button.title);
}
function pauseDemo() {
  tour?.pause();
  control("demo", true);
}
el("play").onclick = () => play(true);
el("demo-control").onclick = () => {
  if (!tour) return play();
  if (!tour.paused()) return pauseDemo();
  tour.resume();
  control("demo", false);
};
el("handoff").addEventListener("focusin", pauseDemo);
el("flow-control").onclick = () => {
  const workflow = el("workflow");
  workflow.classList.add("started");
  control("flow", workflow.classList.toggle("paused"));
};

const visible = new IntersectionObserver(([entry]) => {
  if (entry.isIntersecting && !motion.matches) {
    play();
    visible.disconnect();
  }
});
function setupMotion() {
  visible.disconnect();
  el("demo-control").hidden = el("flow-control").hidden = false;
  el("workflow").classList.remove("started");
  el("workflow").classList.toggle("paused", motion.matches);
  control("flow", motion.matches);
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
    stage(3);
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
el("try").onclick = () => {
  reset();
  el("live").hidden = false;
  gsap.set("#handoff", { autoAlpha: 0, pointerEvents: "none" });
  focusVisible(el("point"));
  if (!motion.matches)
    gsap.fromTo("#live", { opacity: 0 }, { opacity: 1, duration: 0.35 });
};
el("point").onclick = () => {
  const active = el("point").getAttribute("aria-pressed") !== "true";
  el("point").setAttribute("aria-pressed", String(active));
  el("point").textContent = active ? "Hide highlight" : "Show highlight";
  el("highlight").style.visibility = active ? "visible" : "hidden";
};
