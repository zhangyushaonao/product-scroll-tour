import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const [debugAddress, pageAddress, evidence = "evidence", siteDirectory] = process.argv.slice(2);
if (!debugAddress || !pageAddress) throw new Error("Usage: node browser-check.mjs <Chrome debugging origin> <preview origin> <evidence dir> [site dir]");
await mkdir(evidence, { recursive: true });
const configFile = siteDirectory
  ? await readFile(resolve(siteDirectory, "site.json"))
  : await readFile(new URL("../site/site.json", import.meta.url))
    .catch(() => readFile(new URL("../assets/site/site.json", import.meta.url)));
const config = JSON.parse(configFile);
const ids = config.stations.map(({ id }) => id);
const browser = await (await fetch(new URL("/json/version", debugAddress))).json();
const target = await (await fetch(new URL("/json/new?about:blank", debugAddress), { method: "PUT" })).json();
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((done, fail) => {
  socket.addEventListener("open", done, { once: true });
  socket.addEventListener("error", fail, { once: true });
});
let index = 0;
const pending = new Map();
const faults = [];
socket.addEventListener("message", ({ data }) => {
  const response = JSON.parse(data);
  if (response.id) {
    const flight = pending.get(response.id);
    pending.delete(response.id);
    if (response.error) flight.reject(Error(response.error.message));
    else flight.resolve(response.result);
  }
  if (response.method === "Runtime.exceptionThrown") faults.push(response.params.exceptionDetails);
  if (response.method === "Network.responseReceived" && response.params.response.status >= 400) {
    faults.push(response.params.response.url + " " + response.params.response.status);
  }
});
function call(method, params = {}) {
  const id = ++index;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression) {
  const { result, exceptionDetails } = await call("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
  return result.value;
}
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
async function until(expression, limit = 3500) {
  const end = performance.now() + limit;
  while (performance.now() < end) {
    if (await evaluate(expression)) return;
    await sleep(45);
  }
  throw new Error("Timed out: " + expression);
}
async function screenshot(name) {
  const { data } = await call("Page.captureScreenshot", { format: "png", fromSurface: true });
  await writeFile(resolve(evidence, name + ".png"), Buffer.from(data, "base64"));
}

const frame = 'new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))';
const manual = (y) => evaluate(`window.scrollTo({ top: ${y}, behavior: "instant" }); ${frame}`);
const state = () => evaluate('document.querySelector(".app").dataset.tourState');
const click = (selector) => evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
const sampleCode = `(() => {
  const bottle = document.querySelector("[data-moving-bottle]");
  const toBox = ({left,top,width,height}) => ({left,top,width,height});
  const visibility = node => {
    const box = node.getBoundingClientRect();
    const w = Math.max(0, Math.min(innerWidth, box.right) - Math.max(0, box.left));
    const h = Math.max(0, Math.min(innerHeight, box.bottom) - Math.max(0, box.top));
    return box.width && box.height ? w * h / (box.width * box.height) : 0;
  };
  return {
    t: performance.now(), y: scrollY, pose: bottle.dataset.motionState,
    sameNode: bottle === window.verifiedBottle,
    visible: visibility(bottle), box: toBox(bottle.getBoundingClientRect()),
    opacity: +getComputedStyle(bottle).opacity,
    visibleFallbacks: [...document.querySelectorAll(".bottle-fallback")].filter(node => visibility(node) > 0).length,
    line: toBox(document.querySelector("[data-slot=lineup]").getBoundingClientRect()),
    table: toBox(document.querySelector("[data-slot=pairing]").getBoundingClientRect()),
    wash: +getComputedStyle(document.querySelector(".loop-wash")).opacity,
    state: document.querySelector(".app").dataset.tourState
  };
})()`;
const sample = () => evaluate(sampleCode);
const rectDelta = (a, b) => Math.max(...["left", "top", "width", "height"].map(key => Math.abs(a[key] - b[key])));
const output = { browser: browser.Browser, url: pageAddress, viewports: [] };

async function load(suffix = "/") {
  await call("Page.navigate", { url: new URL(suffix, pageAddress).href });
  await until('document.readyState === "complete" && !!document.querySelector("[data-moving-bottle]")');
  await evaluate('document.fonts.ready.then(() => undefined)');
  await until('[...document.images].every(image => image.complete && image.naturalWidth > 0)');
  await evaluate("window.verifiedBottle = document.querySelector('[data-moving-bottle]'); " + frame);
}
await call("Page.enable");
await call("Network.enable");
await call("Runtime.enable");
await call("Page.addScriptToEvaluateOnNewDocument", { source: `{
  const nativeScroll = window.scrollTo;
  window.coveredReturns = [];
  window.scrollTo = function (...args) {
    const target = args[0]?.top ?? args[1];
    const paper = document.querySelector(".loop-wash");
    if (target === 0 && scrollY > 100 && paper) {
      window.coveredReturns.push(Number(getComputedStyle(paper).opacity));
    }
    return nativeScroll.apply(this, args);
  };
}` });

try {
  for (const [label, width, height] of [["wide", 2048, 1687], ["desktop", 1440, 880]]) {
    await call("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
    await load();
    const positions = await evaluate('[...document.querySelectorAll("[data-scene]")].map(el => Math.round(el.getBoundingClientRect().top + scrollY))');
    assert.deepEqual(await evaluate('[...document.querySelectorAll("[data-scene]")].map(el => el.dataset.scene)'), ids);
    assert.equal(await evaluate('document.documentElement.scrollWidth'), width, label + " should fit width");
    assert.equal(await evaluate('document.querySelectorAll("[data-flavor-note]").length'), 3);
    assert.deepEqual(await evaluate('[...[window.verifiedBottle.naturalWidth,window.verifiedBottle.naturalHeight]]'), [config.assets.hero.width, config.assets.hero.height]);
    const samples = [];
    for (const id of ids) {
      await click(`.side-rail a[href="#${id}"]`);
      await until(`Math.abs(scrollY - ${positions[ids.indexOf(id)]}) <= 1 && document.querySelector('.side-rail a[href="#${id}"]').getAttribute("aria-current") === "step"`);
      await evaluate(frame);
      const item = await sample();
      assert.ok(item.sameNode && item.visible > .98 && item.opacity === 1 && item.visibleFallbacks === 0, JSON.stringify({ label, id, item }));
      samples.push({ id, ...item });
      await screenshot(`${label}-${String(samples.length).padStart(2, "0")}-${id}`);
    }
    assert.deepEqual(samples.map(item => item.pose), ["floating", "floating", "floating", "floating", "lineup", "pairing"]);
    const [, , mouth, flavor, lineup, pairing] = samples;
    assert.ok(rectDelta(mouth.box, flavor.box) < 1, label + " held product scale must remain the same through flavor");
    assert.ok(lineup.box.height < flavor.box.height * .88, label + " package visibly scales down only after flavor");
    assert.ok(rectDelta(lineup.box, lineup.line) < 1, label + " lineup anchor");
    assert.ok(rectDelta(pairing.box, pairing.table) < 1, label + " pairing anchor");
    const flightChecks = [];
    const from = Math.floor(Math.max(flavor.y + .14 * height, lineup.y - 1.35 * height));
    const leave = Math.floor(lineup.y + .025 * height);
    const yValues = [from, Math.round((from + lineup.y) / 2), lineup.y - 1, lineup.y, leave,
      Math.round((leave + pairing.y) / 2), pairing.y - 1, pairing.y];
    for (const y of yValues) {
      await manual(y);
      const item = await sample();
      assert.ok(item.sameNode && item.opacity === 1 && item.visible >= .93 && item.visibleFallbacks === 0,
        `In-flight product not fully visible near ${label}/${y} ${JSON.stringify(item)}`);
      flightChecks.push(item);
      if ([1, 5].includes(flightChecks.length - 1)) await screenshot(`${label}-transition-${flightChecks.length === 2 ? "04-05" : "05-06"}`);
    }
    assert.ok(rectDelta(flightChecks[0].box, flavor.box) < 1);
    assert.ok(rectDelta(flightChecks[2].box, lineup.box) <= 2.5, label + " shelf cannot jump on reparent");
    assert.ok(rectDelta(flightChecks[6].box, pairing.box) <= 2.5, label + " table cannot jump on reparent");
    for (const { y, box } of [...samples].reverse()) {
      await manual(y);
      assert.ok(rectDelta((await sample()).box, box) < 1, label + " reverse uses the same pose");
    }
    output.viewports.push({ label, width, height, samples, flightChecks });
  }

  await call("Emulation.setDeviceMetricsOverride", { width: 1440, height: 880, deviceScaleFactor: 1, mobile: false });
  await load();
  const first = await sample();
  await click(".tour-button");
  assert.equal(await state(), "playing");
  await sleep(1700);
  await click(".tour-button");
  const paused = await sample();
  assert.equal(paused.state, "paused");
  await sleep(350);
  assert.equal((await sample()).y, paused.y);
  await click(".tour-button");
  assert.equal(await state(), "playing");
  await sleep(250);
  await call("Input.dispatchMouseEvent", { type: "mouseWheel", x: 550, y: 440, deltaX: 0, deltaY: 270 });
  await until('document.querySelector(".app").dataset.tourState === "idle"');
  assert.ok((await sample()).y > paused.y);
  await click(".restart-button");
  assert.equal(await state(), "playing");
  assert.equal((await sample()).y, 0);
  await click('.side-rail a[href="#flavor"]');
  assert.equal(await state(), "idle");
  output.controls = { pause: true, resume: true, wheelTakeover: true, restart: true, stopNavigationTakeover: true };

  await load("/?tour=1");
  await until('document.querySelector(".app").dataset.tourState === "playing"');
  const frames = await evaluate(`new Promise(resolve => {
    const frames = [];
    function collect() {
      const stamp = ${sampleCode};
      frames.push(stamp);
      if (stamp.state === "idle") resolve(frames);
      else requestAnimationFrame(collect);
    }
    requestAnimationFrame(collect);
    setTimeout(() => resolve(frames), 16500);
  })`);
  await writeFile(resolve(evidence, "auto-frame-samples.json"), JSON.stringify(frames));
  const desktop = output.viewports.find(item => item.label === "desktop");
  let elapsed = 0;
  output.autoHolds = config.stations.map((stop, i) => {
    elapsed += stop.travel;
    const plannedStart = elapsed;
    elapsed += stop.hold;
    const run = frames.filter(item => Math.abs(item.y - desktop.samples[i].y) <= 1 && item.wash < .05);
    const forward = run.filter(item => item.t - frames[0].t < (elapsed + .16) * 1000);
    const sampledHold = forward.at(-1)?.t - forward[0]?.t;
    assert.ok(sampledHold >= (stop.hold - .25) * 1000, stop.id + " dwell was too short: " + sampledHold);
    assert.ok(run.some(item => rectDelta(item.box, desktop.samples[i].box) < 1 && item.sameNode), stop.id + " differs from manual path");
    return { id: stop.id, plannedStart, plannedEnd: elapsed, observedSamePositionSeconds: sampledHold / 1000 };
  });
  const returnIndex = frames.findIndex((item, i) => item.y === 0 && i > 30 && frames[i - 1].y > 100);
  const actualWash = await evaluate("window.coveredReturns.at(-1)");
  assert.ok(returnIndex > 0 && actualWash >= .999, "Return must occur under cover");
  assert.ok(frames.slice(0, returnIndex).every(item => item.sameNode && item.opacity === 1 && item.visible >= .93 && item.visibleFallbacks === 0), "Product must stay visible throughout the forward path");
  const last = frames.at(-1);
  assert.equal(last.state, "idle");
  assert.equal(last.y, 0);
  assert.ok(rectDelta(last.box, first.box) < 1);
  output.return = { observedSeconds: (last.t - frames[0].t) / 1000, washOpacityAtReset: actualWash, replayStartsAtSameBox: true };
  await call("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await load("/?tour=1");
  await sleep(450);
  assert.equal(await state(), "idle");
  assert.ok(await evaluate('[...document.querySelectorAll(".tour-controls button")].every(el => el.disabled)'));
  assert.equal((await sample()).pose, "static");
  for (const id of ["lineup", "pairing"]) {
    await click(`.side-rail a[href="#${id}"]`);
    await evaluate(frame);
    assert.equal((await sample()).visibleFallbacks, 1);
  }
  output.reducedMotion = { autoplayDisabled: true, productAvailableAtLineupAndPairing: true };
  assert.deepEqual(faults, []);

  await call("Emulation.setEmulatedMedia", { features: [] });
  await call("Network.setBlockedURLs", { urls: [`*${config.assets.pour.file}`] });
  await call("Page.navigate", { url: new URL("/?tour=1", pageAddress).href });
  await until('!document.querySelector(".media-warning")?.hidden && document.querySelector(".tour-button")?.disabled');
  assert.equal(await state(), "idle");
  assert.equal(await evaluate('document.querySelectorAll("main > [data-scene]").length'), 6);
  output.missingMedia = { testedWith: config.assets.pour.file, preservesAllSixStops: true, autoplayDisabled: true };
  await call("Network.setBlockedURLs", { urls: [] });

  await writeFile(resolve(evidence, "browser-results.json"), JSON.stringify(output, null, 2));
  console.log(JSON.stringify({ chrome: output.browser, viewports: output.viewports.map(({ label, width, height }) => ({ label, width, height })), return: output.return, controls: output.controls, reducedMotion: output.reducedMotion }));
} finally {
  socket.close();
  await fetch(new URL("/json/close/" + target.id, debugAddress)).catch(() => {});
}
