import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

type Stop = { id: string; hold: number; travel: number };
type Box = { left: number; top: number; width: number; height: number };
type TourState = "idle" | "playing" | "paused";
type Pose = "floating" | "lineup-flight" | "lineup" | "pairing-flight" | "pairing" | "static";

const clamp = gsap.utils.clamp(0, 1);
const mix = gsap.utils.interpolate;
const sine = gsap.parseEase("sine.inOut");
const travelEase = (t: number) => t - Math.sin(2 * Math.PI * t) / (2 * Math.PI);
const follow = (t: number) => { const x = clamp((t - .68) / .32); return x * x * (3 - 2 * x); };

export function createTour(app: HTMLDivElement, stops: Stop[]) {
  const find = <T extends HTMLElement = HTMLElement>(selector: string) => app.querySelector<T>(selector)!;
  const sections = stops.map(({ id }) => document.getElementById(id)!);
  const links = [...app.querySelectorAll<HTMLAnchorElement>(".side-rail nav a")];
  const bottle = find<HTMLImageElement>("[data-moving-bottle]");
  const layer = find(".product-image-layer");
  const anchor = find(".float-anchor");
  const lineup = find("[data-slot=lineup]");
  const pairing = find("[data-slot=pairing]");
  const paper = find(".loop-wash");
  const heading = find(".availability-heading");
  const rack = find(".package-lineup");
  const flavorCollage = [...app.querySelectorAll<HTMLElement>(".flavor-splat, .glass-crop")];
  const play = find<HTMLButtonElement>(".tour-button");
  const restartButton = find<HTMLButtonElement>(".restart-button");
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const narrow = matchMedia("(max-width: 800px)");

  let pose: Pose | undefined;
  let positions: number[] = [];
  let active = -1;
  let state: TourState = "idle";
  let currentScroll = window.scrollY;
  let autoplay: gsap.core.Tween | undefined;
  let refreshFrame = 0;
  let disposed = false;
  let missingMedia = false;
  let userIntervened = false;
  const motionAllowed = () => !motion.matches && !missingMedia;

  function setState(next: TourState) {
    state = next;
    app.dataset.tourState = next;
    play.setAttribute("aria-pressed", String(next === "playing"));
    play.setAttribute("aria-label", next === "playing" ? "Pause tour" : next === "paused" ? "Resume tour" : "Play tour");
    play.firstElementChild!.textContent = next === "playing" ? "■" : "▶";
  }

  function attach(where: HTMLElement, next: Pose) {
    if (pose === next && bottle.parentElement === where) return;
    if (bottle.parentElement !== where) where.append(bottle);
    gsap.set(bottle, { clearProps: "position,top,left,width,height,transform,transformOrigin,filter" });
    pose = next;
    bottle.dataset.motionState = next;
  }

  function fly(from: Box, to: Box, progress: number, next: Pose, baseShadow: number, targetShadow: number) {
    attach(layer, next);
    const p = sine(progress);
    const scale = mix(1, to.height / from.height, p);
    const shadow = mix(baseShadow, targetShadow, p) / scale;
    gsap.set(bottle, {
      position: "fixed", top: 0, left: 0, width: from.width, height: from.height,
      x: mix(from.left, to.left, p), y: mix(from.top, to.top, p), scale,
      rotation: 0, transformOrigin: "0 0", force3D: true,
      filter: `drop-shadow(${shadow}px ${shadow * .75}px ${shadow * .58}px rgba(40,31,22,.29))`,
    });
  }

  function render(scroll: number) {
    if (!positions.length) return;
    const [, , mouthfeelY, flavorY, lineupY, pairingY] = positions;
    const index = sections.reduce((current, _, i) => scroll >= positions[i] - 2 ? i : current, 0);
    if (active !== index) {
      links[active]?.removeAttribute("aria-current");
      links[index].setAttribute("aria-current", "step");
      active = index;
    }

    if (!motionAllowed()) {
      attach(layer, "static");
      return;
    }

    const h = window.innerHeight;
    const flightStart = Math.max(flavorY + .14 * h, lineupY - 1.35 * h);
    const flavorTravel = clamp((scroll - flavorY) / (flightStart - flavorY || 1));
    const exit = clamp((scroll - flightStart) / (lineupY - flightStart || 1));
    const lift = -.18 * h * (1 - exit) * clamp((scroll - flightStart) / (h * .2));
    const leaving = lineupY + h * .025;
    gsap.set(heading, { y: lift });
    gsap.set(rack, { y: lift });
    const collageProgress = flavorTravel * Math.sin(Math.PI * exit);
    flavorCollage.forEach((piece, i) => {
      gsap.set(piece, { y: collageProgress * h * [0.10, 0.28, 0.48, 0.41][i] * (narrow.matches ? .45 : 1) });
    });

    if (scroll < flightStart) {
      attach(layer, "floating");
      const intro = sine(clamp(scroll / Math.min(250, mouthfeelY)));
      gsap.set(bottle, {
        x: narrow.matches ? mix(-layer.clientWidth * .23, 0, intro) : 0,
        y: h * mix(-.04, .04, intro),
        rotation: mix(15, 0, intro), transformOrigin: "50% 90%",
      });
      return;
    }

    if (scroll < lineupY - .5) {
      const origin = anchor.getBoundingClientRect();
      const slot = lineup.getBoundingClientRect();
      const from = { left: origin.left, top: origin.top + h * .04, width: origin.width, height: origin.height };
      // Measure the final slot by removing scroll and rack lift, then follow
      // its live position on approach so reparenting preserves the same box.
      const to = { ...box(slot), top: slot.top + (scroll - lineupY - lift) * (1 - follow(exit)) };
      fly(from, to, exit, "lineup-flight", 26, 11);
      return;
    }

    if (scroll <= leaving) {
      attach(lineup, "lineup");
      return;
    }

    if (scroll < pairingY - .5) {
      const progress = clamp((scroll - leaving) / (pairingY - leaving || 1));
      const start = lineup.getBoundingClientRect();
      const end = pairing.getBoundingClientRect();
      const from = { ...box(start), top: start.top + (scroll - leaving) };
      const to = { ...box(end), top: end.top + (scroll - pairingY) * (1 - follow(progress)) };
      fly(from, to, progress, "pairing-flight", 11, 5);
      return;
    }
    attach(pairing, "pairing");
  }

  function box({ left, top, width, height }: DOMRect): Box {
    return { left, top, width, height };
  }

  function measure() {
    positions = sections.map((section) => Math.round(section.getBoundingClientRect().top + window.scrollY));
    render(window.scrollY);
  }

  const trigger = ScrollTrigger.create({
    id: "beverage-scroll",
    start: 0, end: "max",
    onUpdate: () => render(window.scrollY),
    onRefresh: measure,
  });

  function scrollAt(top: number) {
    window.scrollTo({ top, behavior: "instant" });
    currentScroll = window.scrollY;
    ScrollTrigger.update();
  }

  const timeline = gsap.timeline({ paused: true, onComplete: () => setState("idle") });
  const playheads: { progress: number }[] = [];
  stops.forEach((stop, index) => {
    if (index > 0) {
      const playhead = { progress: 0 };
      playheads.push(playhead);
      timeline.to(playhead, {
        progress: 1, duration: stop.travel, ease: travelEase,
        // Use the measured boundary, not a live scroll read at timeline initialization.
        onUpdate: () => scrollAt(mix(positions[index - 1], positions[index], playhead.progress)),
        onComplete: () => scrollAt(positions[index]),
      });
    }
    timeline.addLabel(stop.id).to({}, { duration: stop.hold });
  });
  // The sixth hold is the end of the tour content. Return under the wash.
  timeline
    .to(paper, { autoAlpha: 1, duration: .55, ease: "sine.inOut" })
    .to({}, { duration: .45 })
    .call(() => scrollAt(0))
    .to(paper, { autoAlpha: 0, duration: .65, ease: "sine.inOut" })
    .to({}, { duration: .65 });

  function restart() {
    if (!motionAllowed()) return;
    autoplay?.kill();
    timeline.pause(0, true);
    playheads.forEach((playhead) => { playhead.progress = 0; });
    gsap.set(paper, { autoAlpha: 0 });
    setState("playing");
    scrollAt(0);
    timeline.invalidate().restart();
  }

  function toggle() {
    if (state === "playing") {
      timeline.pause();
      setState("paused");
    } else if (state === "paused") {
      setState("playing");
      timeline.resume();
    } else {
      restart();
    }
  }

  function takeOver() {
    autoplay?.kill();
    if (state === "idle") return;
    timeline.pause();
    gsap.set(paper, { autoAlpha: 0 });
    setState("idle");
  }

  function onScroll() {
    if (state !== "idle" && Math.abs(currentScroll - window.scrollY) > 2) takeOver();
  }

  function onKey(event: KeyboardEvent) {
    if (event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey) return;
    if (event.key === "Escape") {
      takeOver();
    } else if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(event.key)
      && !(event.target instanceof HTMLElement && (event.target.closest("input, select, textarea, [contenteditable]")
        || (event.key === " " && event.target.closest("button, a"))))) {
      takeOver();
    }
  }

  function onClick(event: MouseEvent) {
    const link = event.target instanceof Element && event.target.closest<HTMLAnchorElement>('a[href^="#"]');
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const section = document.getElementById(link.hash.slice(1));
    if (!section) return;
    event.preventDefault();
    takeOver();
    history.replaceState(null, "", link.hash);
    section.scrollIntoView({ block: "start", behavior: motion.matches ? "instant" : "smooth" });
  }

  function onMotionChange() {
    const enabled = motionAllowed();
    app.classList.toggle("motion-active", enabled);
    play.disabled = !enabled;
    restartButton.disabled = !enabled;
    if (!enabled) {
      takeOver();
      gsap.set([heading, rack, ...flavorCollage], { clearProps: "transform" });
    }
    measure();
  }

  const controller = new AbortController();
  const listener = { signal: controller.signal };
  window.addEventListener("wheel", takeOver, { ...listener, passive: true });
  window.addEventListener("touchmove", takeOver, { ...listener, passive: true });
  window.addEventListener("keydown", onKey, listener);
  window.addEventListener("scroll", onScroll, { ...listener, passive: true });
  app.addEventListener("click", onClick, listener);
  motion.addEventListener("change", onMotionChange, listener);
  onMotionChange();

  const refresh = () => {
    if (!disposed) trigger.refresh();
  };
  refreshFrame = requestAnimationFrame(() => {
    refresh();
    const section = sections.find((item) => `#${item.id}` === location.hash);
    if (section) scrollAt(positions[sections.indexOf(section)]);
  });
  document.fonts.ready.then(refresh);
  const images = [...app.querySelectorAll<HTMLImageElement>("img")];
  const autoRequested = new URLSearchParams(location.search).get("tour") === "1";
  // A slow connection can otherwise leave the first short stop without a product photo.
  Promise.allSettled(images.map((img) => img.decode())).then((results) => {
    if (disposed) return;
    if (results.some((result) => result.status === "rejected")) {
      missingMedia = true;
      find(".media-warning").hidden = false;
      onMotionChange();
    } else if (autoRequested && motionAllowed() && state === "idle" && !userIntervened) {
      autoplay = gsap.delayedCall(.25, restart);
    }
  });

  function markIntervention() { userIntervened = true; }
  window.addEventListener("pointerdown", markIntervention, listener);
  window.addEventListener("wheel", markIntervention, listener);
  window.addEventListener("keydown", markIntervention, listener);

  return {
    toggle,
    restart,
    dispose() {
      disposed = true;
      controller.abort();
      autoplay?.kill();
      timeline.kill();
      trigger.kill();
      cancelAnimationFrame(refreshFrame);
      attach(layer, "static");
    },
  };
}
