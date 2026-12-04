// Axonometra: a smoke check of the standalone build (run fork/build-standalone.mjs first).
//
//   cd frontend && node ../fork/smoke-standalone.mjs
//
// Serves dist/standalone, opens the demo page in a headless Chrome, and checks that the planner mounts with no
// Home Assistant: the panel renders, the editor opens, a plan saved through the host comes back. Any error the
// page throws, and any response of 400 or more, fails the check. Writes dist/standalone-smoke.png. CHROME_PATH overrides
// the browser. SMOKE_DIR, SMOKE_PAGE and SMOKE_SHOTS point it at another served folder, page and screenshot folder
// (fork/pack-test.mjs runs it against the npm package installed from its tarball).

import { createServer } from "node:http";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { madeUpStream } from "./made-up-stream.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dir = process.env.SMOKE_DIR ?? join(root, "dist/standalone");
const pagePath = process.env.SMOKE_PAGE ?? "index.html";
const shots = process.env.SMOKE_SHOTS ?? join(root, "dist");
const puppeteer = createRequire(join(root, "frontend/package.json"))("puppeteer-core");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".woff2": "font/woff2", ".jpg": "image/jpeg", ".png": "image/png" };

if (!existsSync(join(dir, pagePath))) {
  console.error("No standalone build: run node ../fork/build-standalone.mjs first.");
  process.exit(2);
}
const server = createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^(\.\.[/\\])+/, "");
  const file = join(dir, path === "/" ? "index.html" : path);
  if (!file.startsWith(dir) || !existsSync(file)) return res.writeHead(404).end();
  res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" }).end(readFileSync(file));
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const url = `http://127.0.0.1:${server.address().port}/${pagePath}?fresh&lang=en`;

const executablePath = [
  process.env.CHROME_PATH,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
].filter(Boolean).find((p) => existsSync(p));
const browser = await puppeteer.launch({ executablePath, headless: true, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const failures = [];
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 800 });
  page.on("pageerror", (err) => failures.push(`page error: ${err.message}`));
  page.on("requestfailed", (req) => failures.push(`request failed: ${req.url()}`));
  page.on("response", (res) => {
    if (res.status() >= 400) failures.push(`HTTP ${res.status()}: ${res.url()}`);
  });
  await page.goto(url, { waitUntil: "networkidle0" });
  await page.waitForFunction(() => window.axonometra?.element?.shadowRoot?.querySelector("h1"), { timeout: 15000 });

  const title = await page.evaluate(() => window.axonometra.element.shadowRoot.querySelector("h1").textContent.trim());
  if (title !== "Axonometra") failures.push(`panel title is "${title}"`);

  // the editor opens (its own bundle, loaded lazily beside the main one)
  await page.evaluate(() => {
    const tabs = [...window.axonometra.element.shadowRoot.querySelectorAll(".fp3d-seg button")];
    tabs.find((b) => b.getAttribute("aria-pressed") === "false" && !b.classList.contains("fp3d-tab-ext"))?.click();
  });
  await page.waitForFunction(() => customElements.get("axonometra-editor"), { timeout: 15000 });
  const tabs = await page.evaluate(() =>
    [...window.axonometra.element.shadowRoot.querySelectorAll(".fp3d-seg button")].filter((b) => getComputedStyle(b).display !== "none").length,
  );
  if (tabs !== 2) failures.push(`expected the View and Editor tabs only (no shop page), found ${tabs}`);

  // a plan saved through the host comes back from it
  const revision = await page.evaluate(async () => {
    const hass = window.axonometra.element.hass;
    const { building } = await hass.callWS({ type: "axonometra/building/get" });
    await hass.callWS({ type: "axonometra/building/save", building: { ...building, floors: [{ id: "f1", name: "Deck", elevation: 0, height: 2.1, rooms: [], walls: [], openings: [], furniture: [] }] } });
    return (await hass.callWS({ type: "axonometra/building/get" })).revision;
  });
  if (revision !== 1) failures.push(`saved plan came back at revision ${revision}`);

  await new Promise((ok) => setTimeout(ok, 1500));
  await page.screenshot({ path: join(shots, "standalone-smoke.png") });

  // Home Assistant's parts: hidden with no Home Assistant behind the host, shown when the page turns them on (?ha).
  // The version label is the integration's, so it goes with them. The 3D view draws its chips only for a plan with a room, so one is saved first; the time-travel chip stands in
  // for the rest (the hooks themselves are pinned by frontend/src/homeassistant.test.ts)
  const ttChip = async (address) => {
    await page.goto(address, { waitUntil: "networkidle0" });
    await page.waitForFunction(() => window.axonometra?.element?.shadowRoot?.querySelector("h1"), { timeout: 15000 });
    await page.evaluate(async () => {
      const hass = window.axonometra.element.hass;
      const { building } = await hass.callWS({ type: "axonometra/building/get" });
      const room = { id: "r1", name: "Saloon", area_id: null, points: [[0, 0], [4, 0], [4, 3], [0, 3]], floor_material: "wood" };
      await hass.callWS({ type: "axonometra/building/save", building: { ...building, floors: [{ id: "f1", name: "Deck", elevation: 0, height: 2.1, cut_height: 1.15, rooms: [room], openings: [], furniture: [], placements: [], background: null, outdoor: [], walls: [], ha_floor: null }] } });
    });
    // the panel reads the plan when it opens: reload, then make sure the 3D view is showing (it keeps the last mode)
    await page.reload({ waitUntil: "networkidle0" });
    await page.waitForFunction(() => window.axonometra?.element?.shadowRoot?.querySelector(".fp3d-seg button"), { timeout: 15000 });
    await page.evaluate(() => {
      const first = window.axonometra.element.shadowRoot.querySelector(".fp3d-seg button");
      if (first.getAttribute("aria-pressed") !== "true") first.click();
    });
    await page.waitForFunction(() => window.axonometra.element.shadowRoot.querySelector(".fp3d-overlay"), { timeout: 15000 });
    return page.evaluate(() => ({
      tt: !!window.axonometra.element.shadowRoot.querySelector(".axonometra-tt-chip"),
      version: !!window.axonometra.element.shadowRoot.querySelector(".fp3d-version"),
    }));
  };
  // a plan kept in the browser (not ?fresh), so it is there after the reload
  const kept = url.replace("?fresh", "?plan=smoke-ha");
  const off = await ttChip(kept);
  if (off.tt) failures.push("the time-travel chip shows with no Home Assistant");
  if (off.version) failures.push("the integration's version label shows with no Home Assistant");
  const on = await ttChip(`${kept}&ha`);
  if (!on.tt) failures.push("with ?ha the time-travel chip does not show");
  if (!on.version) failures.push("with ?ha the version label does not show");

  // an example plan opens in memory (?example=), all its rooms in the 3D view (frontend/src/plans/examples.ts)
  await page.goto(url.replace("?fresh", "?example=peptide-lab"), { waitUntil: "networkidle0" });
  try {
    await page.waitForFunction(() => window.axonometra?.element?.shadowRoot?.querySelectorAll(".fp3d-room-chip").length === 13, { timeout: 15000 });
  } catch {
    failures.push("?example=peptide-lab does not open the lab's 13 rooms");
  }

  // a plan drawn in a vessel loads the vessel bundle (the hull) and shows its decks' rooms (frontend/src/vessel/)
  const vesselBundle = page.waitForResponse((r) => r.url().includes("axonometra-vessel.js") && r.status() === 200, { timeout: 15000 }).catch(() => null);
  await page.goto(url.replace("?fresh", "?example=fishing-boat-6.5m"), { waitUntil: "networkidle0" });
  if (!(await vesselBundle)) failures.push("?example=fishing-boat-6.5m does not load axonometra-vessel.js");
  try {
    await page.waitForFunction(() => window.axonometra?.element?.shadowRoot?.querySelectorAll(".fp3d-room-chip").length === 2, { timeout: 15000 });
  } catch {
    failures.push("?example=fishing-boat-6.5m does not open the boat's cockpit and motor well");
  }

  // the example boat, kept for the mass checks below (the wizard runs replace the page's plan)
  const boat = await page.evaluate(async () => (await window.axonometra.element.hass.callWS({ type: "axonometra/building/get" })).building);
  // she carries items of the marine library: a tank in her bilge, and on her sole's level her outboards and her battery
  const carried = boat.floors.map((f) => f.furniture.map((i) => i.type.split(":").pop()).join(",")).join(" / ");
  if (carried !== "fuel_tank_petrol / outboard_147kw,outboard_147kw,battery_agm_105ah") failures.push(`the example boat carries ${carried}`);
  // what tilts of her follows her plan's switch (frontend/src/vessel/draft.ts): her outboards have no reading, so with
  // the switch on the 3D view tilts them all the way up, 70 degrees, and with it off again they are down
  const tilts = (up) =>
    page.evaluate(
      async (boat, up) => {
        await window.axonometra.element.hass.callWS({ type: "axonometra/building/save", building: { ...boat, settings: { ...boat.settings, ...(up ? { outboards_up: true } : {}) } } });
        await new Promise((ok) => setTimeout(ok, 2500));
        const viewer = window.axonometra.element.shadowRoot.querySelector("axonometra-view3d").viewer;
        return [...viewer.packLive].filter(([, l]) => l.bind.slot === "tilt").map(([, l]) => Math.round((l.mesh.rotation.z * 180) / Math.PI) || 0).join(",");
      },
      boat,
      up,
    );
  const tilted = [await tilts(true), await tilts(false)].join(" / ");
  if (tilted !== "-70,-70 / 0,0") failures.push(`with her plan's switch on and then off, her outboards are tilted ${tilted} degrees`);
  // the first-run wizard (frontend/src/wizard/): an empty plan opens it by itself, on its start page; each kind has one
  // page of basics after it. A boat lands on the water with her decks and engines; a building and a caravan land in
  // the editor with their outline
  const wizard = async (kind, fields = {}) => {
    await page.goto(url, { waitUntil: "networkidle0" });
    try {
      await page.waitForFunction(() => window.axonometra?.element?.shadowRoot?.querySelector("axonometra-first-run")?.shadowRoot?.querySelector("[data-kind]"), { timeout: 15000 });
    } catch {
      failures.push("an empty plan does not open the first-run wizard");
      return null;
    }
    return page.evaluate(
      async (kind, fields) => {
        const settle = () => new Promise((ok) => setTimeout(ok, 150));
        const root = () => window.axonometra?.element?.shadowRoot?.querySelector("axonometra-first-run")?.shadowRoot;
        const seen = [];
        const click = async (sel) => {
          const b = root().querySelector(sel);
          if (!b || b.disabled) throw new Error(`${sel} is ${b ? "disabled" : "missing"} on ${seen.at(-1)}`);
          b.click();
          await settle();
        };
        const step = () => root().querySelector("section").dataset.body;
        seen.push(step());
        await click(`[data-kind="${kind}"]`);
        seen.push(step());
        const hulls = [...root().querySelectorAll('[data-field="hull"] option')].map((o) => o.textContent.trim() + (o.disabled ? " (off)" : ""));
        for (const [key, value] of Object.entries(fields)) {
          const field = root().querySelector(`[data-field="${key}"]`);
          if (field.type === "checkbox") field.checked = value;
          else field.value = String(value);
          field.dispatchEvent(new Event("change"));
          await settle();
        }
        await click("[data-finish]");
        // the planner saves an edit after a short pause
        let building;
        for (let i = 0; i < 40; i++) {
          ({ building } = await window.axonometra.element.hass.callWS({ type: "axonometra/building/get" }));
          if (building.floors.length) break;
          await settle();
        }
        const items = building.floors.flatMap((f) => f.furniture.map((i) => i.type.split(":").pop())).join(",");
        return { seen, hulls, open: !!root(), vessel: building.vessel ?? null, items, floors: building.floors.map((f) => f.name), rooms: building.floors.flatMap((f) => f.rooms.map((r) => r.name)) };
      },
      kind,
      fields,
    );
  };
  const boatRun = await wizard("vessel");
  if (boatRun) {
    if (boatRun.seen.join(",") !== "kind,basics") failures.push(`the wizard's pages for a boat were ${boatRun.seen}`);
    if (boatRun.open) failures.push("the wizard stays open after finishing");
    if (boatRun.hulls.length !== 7 || boatRun.hulls.some((h) => h.endsWith("(off)"))) failures.push(`the hull types on offer were ${boatRun.hulls.join(", ")}`);
    if (boatRun.vessel?.hull?.plate?.length !== 6.5 || boatRun.vessel?.outboards !== 2 || boatRun.items !== "outboard_147kw,outboard_147kw") failures.push(`the wizard's boat came out as ${JSON.stringify(boatRun.vessel)} with ${boatRun.items}`);
    try {
      await page.waitForFunction(() => window.axonometra.element.shadowRoot.querySelectorAll(".fp3d-room-chip").length === 2, { timeout: 15000 });
    } catch {
      failures.push("the wizard's boat does not land in 3D with her cockpit and motor well");
    }
    await new Promise((ok) => setTimeout(ok, 1500));
    await page.screenshot({ path: join(shots, "standalone-smoke-wizard-boat.png") });
  }
  const typed = await wizard("vessel", { length: 7.2, engine: "inboard", engines: 1 });
  if (typed && (typed.vessel?.hull?.plate?.length !== 7.2 || typed.vessel?.outboards !== 0 || typed.items !== "inboard_21kw")) failures.push(`a boat typed in at 7.2 m with one inboard came out as ${JSON.stringify(typed?.vessel)} with ${typed?.items}`);
  // every hull type builds: a catamaran asks the beam of a hull and has a sole in each under her bridge deck, a RIB sits inside her tube
  const cat = await wizard("vessel", { hull: "catamaran", hullBeam: 1.4 });
  if (cat && (cat.vessel?.hull?.parametric?.hullBeam !== 1.4 || cat.floors.join(",") !== "Bilge,Sole,Bridge Deck" || cat.rooms.join(",") !== "Port Hull,Starboard Hull,Bridge Deck" || cat.items !== "inboard_21kw,inboard_21kw")) failures.push(`the wizard's catamaran came out as ${JSON.stringify(cat)}`);
  const rib = await wizard("vessel", { hull: "rib", length: 5.8 });
  if (rib && (rib.vessel?.hull?.shipd?.[0] !== 5.8 || !rib.vessel?.tube || rib.vessel?.outboards !== 1 || rib.rooms.join(",") !== "Cockpit")) failures.push(`the wizard's RIB came out as ${JSON.stringify({ ...rib, vessel: { ...rib.vessel, hull: "…" } })}`);
  if (rib) {
    try {
      await page.waitForFunction(() => window.axonometra.element.shadowRoot.querySelectorAll(".fp3d-room-chip").length === 1, { timeout: 15000 });
      await new Promise((ok) => setTimeout(ok, 1500));
      await page.screenshot({ path: join(shots, "standalone-smoke-wizard-rib.png") });
    } catch {
      failures.push("the wizard's RIB does not land in 3D with her cockpit");
    }
  }
  const house = await wizard("building", { levels: 2, basement: true });
  if (house) {
    if (house.seen.join(",") !== "kind,basics" || house.vessel || house.floors.join(",") !== "Basement,Ground Floor,First Floor" || house.rooms.length !== 3) failures.push(`the wizard's building run was ${JSON.stringify(house)}`);
    try {
      await page.waitForFunction(() => window.axonometra.element.shadowRoot.querySelector("axonometra-editor"), { timeout: 15000 });
    } catch {
      failures.push("finishing the wizard with a building does not open the editor");
    }
  }
  const caravan = await wizard("caravan", { type: "rigid" });
  if (caravan && (caravan.floors.join(",") !== "Mobile Home" || caravan.rooms.join(",") !== "Cab,Living Area")) failures.push(`the wizard's rigid mobile home was ${JSON.stringify(caravan)}`);

  // the start page: with no plan named, a new boat is named and the address follows; back at the bare address
  // "Open Existing" lists her and opens her; a file from disk opens too, and a file that is no plan is refused
  const startPage = async (address) => {
    await page.goto(address, { waitUntil: "networkidle0" });
    await page.waitForFunction(() => window.axonometra?.element?.shadowRoot?.querySelector("axonometra-first-run")?.shadowRoot?.querySelector("[data-mode]"), { timeout: 15000 });
  };
  const inWizard = (fn, ...args) =>
    page.evaluate(
      async (fn, args) => {
        const root = () => window.axonometra?.element?.shadowRoot?.querySelector("axonometra-first-run")?.shadowRoot;
        const settle = (ms = 200) => new Promise((ok) => setTimeout(ok, ms));
        const click = async (sel) => (root().querySelector(sel).click(), settle());
        return new Function("root", "click", "settle", "args", `return (${fn})(root, click, settle, ...args)`)(root, click, settle, args);
      },
      fn.toString(),
      args,
    );
  const rooms = (n) => page.waitForFunction((n) => window.axonometra.element.shadowRoot.querySelectorAll(".fp3d-room-chip").length === n && !window.axonometra.element.shadowRoot.querySelector("axonometra-first-run"), { timeout: 15000 }, n);
  const bare = url.replace("?fresh&", "?");
  try {
    await startPage(bare);
    const start = await inWizard(async (root, click) => {
      const out = { modes: [...root().querySelectorAll("[data-mode]")].map((b) => b.textContent.trim()), examples: root().querySelector("[data-examples]")?.disabled, note: !!root().querySelector("[data-agents]") };
      await click('[data-kind="vessel"]');
      await click("[data-finish]");
      return out;
    });
    // the examples are still to come
    if (start.modes.join(",") !== "New,Open Existing" || start.examples !== true || !start.note) failures.push(`the start page came out as ${JSON.stringify(start)}`);
    await rooms(2);
    await page.waitForFunction(() => new URLSearchParams(location.search).get("plan") === "Plan", { timeout: 15000 });
    await startPage(bare);
    const listed = await inWizard(async (root, click, settle) => {
      await click('[data-mode="open"]');
      for (let i = 0; i < 40 && !root().querySelector('[data-saved="Plan"]'); i++) await settle();
      const names = [...root().querySelectorAll("[data-saved]")].map((b) => b.textContent.trim());
      if (names.includes("Plan")) await click('[data-saved="Plan"]');
      return names;
    });
    // the plans the checks above kept in this browser are listed with her
    if (!listed.includes("Plan")) failures.push(`"Open Existing" listed ${JSON.stringify(listed)}`);
    await rooms(2);
    if (new URL(page.url()).searchParams.get("plan") !== "Plan") failures.push(`an opened plan left the address at ${page.url()}`);

    const files = mkdtempSync(join(tmpdir(), "axonometra-smoke-"));
    writeFileSync(join(files, "boat.json"), JSON.stringify({ format: "neonplan3d", version: 1, exported_at: "2026-01-01T00:00:00.000Z", building: boat }));
    writeFileSync(join(files, "other.json"), JSON.stringify({ hello: "world" }));
    await startPage(url);
    const memory = await inWizard(async (root, click) => (await click('[data-mode="open"]'), root().querySelectorAll("[data-saved]").length));
    if (memory !== 0) failures.push(`a plan in memory offers ${memory} saved plans`);
    const input = await page.evaluateHandle(() => window.axonometra.element.shadowRoot.querySelector("axonometra-first-run").shadowRoot.querySelector("[data-file]"));
    await input.uploadFile(join(files, "other.json"));
    await page.waitForFunction(() => window.axonometra.element.shadowRoot.querySelector("axonometra-first-run")?.shadowRoot?.querySelector(".err"), { timeout: 15000 });
    await input.uploadFile(join(files, "boat.json"));
    await rooms(2);
    rmSync(files, { recursive: true, force: true });
  } catch (err) {
    failures.push(`the start page: ${err.message}`);
  }

  // mass calculation, off and on (frontend/src/vessel/mass.ts): the house settings show the switch as the plan has
  // it; with it on, an item on the deck has a mass field showing its default, and a mass typed in is saved with it
  for (const mass of [false, true]) {
    const label = `mass ${mass ? "on" : "off"}`;
    await page.goto(url.replace("?fresh", `?plan=smoke-mass-${mass}`), { waitUntil: "networkidle0" });
    await page.waitForFunction(() => window.axonometra?.element?.hass, { timeout: 15000 });
    await page.evaluate(async (boat, mass) => {
      const hass = window.axonometra.element.hass;
      const sideboard = { id: "smoke_item", type: "sideboard", x: 3, z: 0, rotation: 0, w: 0.6, d: 0.6, h: 0.5, variant: null, entity: null, power: null };
      const floors = boat.floors.map((f) => (f.id === "deck_sole" ? { ...f, furniture: [sideboard] } : f));
      await hass.callWS({ type: "axonometra/building/save", building: { ...boat, floors, settings: { ...boat.settings, mass } } });
    }, boat, mass);
    await page.reload({ waitUntil: "networkidle0" });
    await page.waitForFunction(() => window.axonometra?.element?.shadowRoot?.querySelector(".fp3d-seg button"), { timeout: 15000 });
    await page.evaluate(() => {
      const tabs = [...window.axonometra.element.shadowRoot.querySelectorAll(".fp3d-seg button")];
      tabs.find((b) => b.getAttribute("aria-pressed") === "false" && !b.classList.contains("fp3d-tab-ext"))?.click();
    });
    const editor = () => window.axonometra.element.shadowRoot.querySelector("axonometra-editor");
    await page.waitForFunction((editor) => new Function(`return (${editor})()`)()?.shadowRoot?.querySelector(".fp3d-seg-settings button"), { timeout: 15000 }, editor.toString());
    const shown = await page.evaluate(async (mass) => {
      const ed = window.axonometra.element.shadowRoot.querySelector("axonometra-editor");
      const settle = () => new Promise((ok) => setTimeout(ok, 200));
      ed.shadowRoot.querySelector(".fp3d-seg-settings button").click();
      await settle();
      [...ed.shadowRoot.querySelectorAll(".fp3d-set-item")].find((b) => b.textContent.includes("House"))?.click();
      await settle();
      ed.shadowRoot.querySelector(".fp3d-dialog details")?.setAttribute("open", "");
      await settle();
      const check = [...ed.shadowRoot.querySelectorAll(".fp3d-dialog label.fp3d-check")].find((l) => l.textContent.includes("Calculate masses"));
      const out = { check: check ? check.querySelector("input").checked : null };
      ed.shadowRoot.querySelector(".fp3d-dialog-head button")?.click();
      // the item's form: selected as a tap on it would
      ed._furnitureId = "smoke_item";
      ed.requestUpdate();
      await settle();
      const field = [...ed.shadowRoot.querySelectorAll("label.fp3d-field")].find((l) => l.textContent.includes("Mass (kg)"));
      out.field = field ? field.querySelector("input").placeholder : null;
      if (field && mass) {
        const input = field.querySelector("input");
        input.value = "42";
        input.dispatchEvent(new Event("change"));
        await settle();
        field.scrollIntoView({ block: "center" });
      }
      return out;
    }, mass);
    if (shown.check !== mass) failures.push(`${label}: the house settings' switch reads ${shown.check}`);
    if (mass ? shown.field !== "Default 40 kg" : shown.field !== null) failures.push(`${label}: the item's mass field is ${JSON.stringify(shown.field)}`);
    if (mass) {
      await new Promise((ok) => setTimeout(ok, 2500));
      const saved = await page.evaluate(async () => (await window.axonometra.element.hass.callWS({ type: "axonometra/building/get" })).building.floors.find((f) => f.id === "deck_sole").furniture[0].component);
      if (saved?.mass !== 42) failures.push(`${label}: the mass typed in was saved as ${JSON.stringify(saved)}`);
    }
    await page.screenshot({ path: join(shots, `standalone-smoke-mass-${mass ? "on" : "off"}.png`) });
  }
  // her gear (frontend/src/vessel/gear-fields.ts): the house settings say her draft as she is drawn, and asking for a
  // bow thruster there proposes her gear again with one, which is saved with the plan. Before her gear they say how
  // she lies, and the switch there has the plan draw her upright in 3D
  const gear = await page.evaluate(async () => {
    const ed = window.axonometra.element.shadowRoot.querySelector("axonometra-editor");
    const settle = (ms = 200) => new Promise((ok) => setTimeout(ok, ms));
    ed.shadowRoot.querySelector(".fp3d-seg-settings button").click();
    await settle();
    [...ed.shadowRoot.querySelectorAll(".fp3d-set-item")].find((b) => b.textContent.includes("House"))?.click();
    await settle();
    ed.shadowRoot.querySelector(".fp3d-dialog details")?.setAttribute("open", "");
    await settle(1500);
    const thrusters = () => [...ed.shadowRoot.querySelectorAll(".fp3d-dialog label.fp3d-field")].find((l) => l.textContent.trim().startsWith("Thrusters"))?.querySelector("select");
    const said = (start) => [...ed.shadowRoot.querySelectorAll(".fp3d-dialog p.fp3d-sub")].map((el) => el.textContent.trim()).find((t) => t.startsWith(start)) ?? null;
    const out = { draft: said("Draft as drawn"), lies: said("Heel: "), asked: !!thrusters() };
    // with no boat's data behind the host, reading it is not offered (frontend/src/vessel/in-editor.ts)
    out.reads = [...ed.shadowRoot.querySelectorAll(".fp3d-dialog button.fp3d-btn")].some((b) => b.textContent.trim() === "Read Her Data");
    const lie = () => [...ed.shadowRoot.querySelectorAll(".fp3d-dialog label.fp3d-check")].find((l) => l.textContent.includes("Show her heel and trim in 3D"))?.querySelector("input");
    out.heels = lie()?.checked ?? null;
    lie()?.click();
    await settle(1500);
    out.upright = lie() ? !lie().checked : null;
    if (thrusters()) {
      thrusters().value = "bow";
      thrusters().dispatchEvent(new Event("change"));
      await settle(2000);
    }
    out.shown = thrusters()?.value ?? null;
    ed.shadowRoot.querySelector(".fp3d-dialog-head button")?.click();
    return out;
  });
  await new Promise((ok) => setTimeout(ok, 2500));
  const geared = await page.evaluate(async () => (await window.axonometra.element.hass.callWS({ type: "axonometra/building/get" })).building);
  const fitted = geared.vessel.gear;
  if (!/^Heel: .+ Trim: .+/.test(gear.lies ?? "")) failures.push(`the house settings say of how she lies: ${JSON.stringify(gear.lies)}`);
  if (gear.heels !== true || gear.upright !== true || geared.settings.upright !== true) failures.push(`the switch for her heel and trim read ${gear.heels}, then ${gear.upright === null ? null : !gear.upright}, and the plan kept upright as ${JSON.stringify(geared.settings.upright)}`);
  if (gear.draft !== "Draft as drawn: 0.36 m, to her hull.") failures.push(`the house settings say of her draft: ${JSON.stringify(gear.draft)}`);
  if (gear.reads) failures.push("the house settings offer to read her data where the host has no boat's data");
  if (!gear.asked || gear.shown !== "bow" || fitted?.thrusters?.length !== 1) failures.push(`asking for a bow thruster in the house settings left her gear as ${JSON.stringify(fitted)} (the field reads ${JSON.stringify(gear.shown)})`);

  // the bilge level has no rooms: the editor draws the inside of the plating there, at its top and three heights below
  const lines = await page.evaluate(async () => {
    const ed = window.axonometra.element.shadowRoot.querySelector("axonometra-editor");
    ed._floorId = "deck_bilge";
    await new Promise((ok) => setTimeout(ok, 1500));
    return [...ed.shadowRoot.querySelectorAll('g[stroke="#37e0ff"] polygon')].map((p) => p.getAttribute("points").split(" ").length);
  });
  if (lines.length !== 4 || lines.some((n) => n < 8)) failures.push(`the bilge level shows the hull's lines as ${JSON.stringify(lines)}`);
  await page.screenshot({ path: join(shots, "standalone-smoke-bilge.png") });

  // the marine library (frontend/src/host/marine.ts): the page hands the planner its pack and the editor lists its
  // items. The check (frontend/src/vessel/check.ts) has nothing to say about the tank she comes with. A second tank
  // placed on the bilge level forward of it stands through her bottom until the check's fix beds it; moved out through
  // her side, it is named again and nothing is offered.
  const TANK = "pack:axonometra.marine:fuel_tank_diesel";
  const marine = await page.evaluate(async (TANK) => {
    const settle = (ms = 500) => new Promise((ok) => setTimeout(ok, ms));
    const ed = window.axonometra.element.shadowRoot.querySelector("axonometra-editor");
    const { packs } = await window.axonometra.element.hass.callWS({ type: "axonometra/packs/list" });
    const out = { packs: packs.map((p) => [p.id, p.items.length > 40]) };
    ed._tool = "furniture";
    await settle(1000);
    const lib = ed.shadowRoot.querySelector("axonometra-library");
    out.listed = lib.entries.filter((e) => e.type.startsWith("pack:axonometra.marine:")).length;
    out.label = lib.entries.find((e) => e.type === TANK)?.label ?? null;
    const rows = () => [...ed.shadowRoot.querySelectorAll('button.fp3d-btn[title="Show it in the plan"]')].map((b) => b.textContent.trim());
    const fixes = () => [...ed.shadowRoot.querySelectorAll("button.fp3d-btn.fp3d-primary")].filter((b) => b.textContent.trim() === "Stand It On Her Bottom");
    out.before = rows();
    lib.dispatchEvent(new CustomEvent("library-add", { detail: { type: TANK } }));
    await settle();
    ed.updateFurniture({ x: 3.4, z: 0 });
    await settle(1500);
    out.unbedded = [rows(), fixes().length];
    out.capacity = [...ed.shadowRoot.querySelectorAll("p.fp3d-sub")].some((p) => p.textContent.trim() === "Capacity 100 L");
    fixes()[0]?.click();
    await settle(1500);
    out.bedded = rows();
    out.lift = ed.furnitureItem?.mount_y ?? null;
    ed.updateFurniture({ z: 3 });
    await settle(1500);
    out.outside = [rows(), fixes().length];
    return out;
  }, TANK);
  await page.screenshot({ path: join(shots, "standalone-smoke-marine.png") });
  if (JSON.stringify(marine.packs) !== '[["axonometra.marine",true]]') failures.push(`the planner's packs are ${JSON.stringify(marine.packs)}`);
  if (marine.listed < 40 || marine.label !== "Fuel Tank") failures.push(`the library lists ${marine.listed} marine items, the diesel tank as ${JSON.stringify(marine.label)}`);
  if (marine.before.length) failures.push(`the placement check names ${JSON.stringify(marine.before)} on the example boat as she comes`);
  if (JSON.stringify(marine.unbedded) !== '[["Fuel Tank stands through the hull"],1]') failures.push(`a tank on the bilge level is reported as ${JSON.stringify(marine.unbedded)}`);
  if (!marine.capacity) failures.push("the tank's form does not show its capacity");
  if (marine.bedded.length || !(marine.lift > 0.05 && marine.lift < 0.15)) failures.push(`the fix left ${JSON.stringify(marine.bedded)} with the tank ${marine.lift} m off its level`);
  if (JSON.stringify(marine.outside) !== '[["Fuel Tank stands through the hull"],0]') failures.push(`a tank through her side is reported as ${JSON.stringify(marine.outside)}`);
  await new Promise((ok) => setTimeout(ok, 2500));
  const tank = await page.evaluate(async (TANK) => (await window.axonometra.element.hass.callWS({ type: "axonometra/building/get" })).building.floors.find((f) => f.id === "deck_bilge").furniture.map((f) => [f.type === TANK, f.z, f.mount_y > 0]), TANK);
  if (JSON.stringify(tank) !== "[[false,0,true],[true,3,true]]") failures.push(`the tank was saved as ${JSON.stringify(tank)}`);
  // back inside her, the 3D view draws it in her bilge on its two saddles (frontend/src/vessel/bearers.ts)
  await page.evaluate(async () => {
    window.axonometra.element.shadowRoot.querySelector("axonometra-editor").updateFurniture({ z: 0 });
    await new Promise((ok) => setTimeout(ok, 500));
    [...window.axonometra.element.shadowRoot.querySelectorAll(".fp3d-seg button")].find((b) => b.textContent.trim() === "3D")?.click();
  });
  await page.waitForFunction(() => window.axonometra.element.shadowRoot.querySelector("axonometra-view3d")?.shadowRoot?.querySelector("canvas"), { timeout: 15000 }).catch(() => failures.push("the 3D view did not open on the boat with a tank in her bilge"));
  // on its own level, so the sole over it does not hide it
  const level = await page.evaluate(() => {
    const roots = [window.axonometra.element.shadowRoot, window.axonometra.element.shadowRoot.querySelector("axonometra-view3d")?.shadowRoot].filter(Boolean);
    const chip = roots.flatMap((r) => [...r.querySelectorAll("button")]).find((b) => b.textContent.trim() === "Bilge");
    chip?.click();
    return !!chip;
  });
  if (!level) failures.push("the 3D view offers no Bilge level");
  await new Promise((ok) => setTimeout(ok, 4000));
  await page.screenshot({ path: join(shots, "standalone-smoke-marine-3d.png") });

  // her readings (frontend/src/host/vessel-signals.ts): ?signalk= follows a Signal K server's stream, here a made-up
  // one, and the planner has each path as a signal. A level that changes is told, a tank with no level of its own has
  // one worked out, an engine's state says whether it runs, and a reading the server times out is unavailable.
  const stream = await madeUpStream();
  try {
    const at = (seconds) => new Date(Date.UTC(2020, 0, 1, 0, 0, seconds)).toISOString();
    const delta = (seconds, values, meta) => ({ context: "vessels.self", updates: [{ timestamp: at(seconds), ...(meta ? { meta } : {}), values: Object.entries(values).map(([path, value]) => ({ path, value })) }] });
    stream.send(delta(0, { "tanks.fuel.0.currentLevel": 0.62, "tanks.freshWater.0.currentVolume": 0.05, "tanks.freshWater.0.capacity": 0.2, "propulsion.port.state": "started" }, [{ path: "tanks.fuel.0.currentLevel", value: { units: "ratio", displayName: "Fuel" } }]));
    await page.goto(url.replace("?fresh", `?example=planing-cruiser-12m&signalk=${encodeURIComponent(stream.url)}`), { waitUntil: "networkidle0" });
    const read = () => page.evaluate(() => ["sensor.sk_tanks_fuel_0_current_level", "sensor.sk_tanks_fresh_water_0_current_level", "binary_sensor.sk_propulsion_port_running"].map((id) => window.axonometra.element.hass.states[id]?.state ?? null));
    const becomes = (want) => page.waitForFunction((want) => window.axonometra?.element?.hass?.states["sensor.sk_tanks_fuel_0_current_level"]?.state === want, { timeout: 15000 }, want).then(() => true, () => false);
    if (!(await becomes("62"))) failures.push(`?signalk= gives the planner no fuel level: ${JSON.stringify(await read())}`);
    else if (JSON.stringify(await read()) !== '["62","25","on"]') failures.push(`her signals read ${JSON.stringify(await read())}`);
    // her fuel tank's contents in the 3D view (frontend/src/viewer/vessel.ts): the signal it reads, the share it is
    // filled to, and whether its glass and its contents are drawn. Nothing is drawn until its level is linked and read.
    const tank = () =>
      page.evaluate(() => {
        const f = window.axonometra.element.shadowRoot.querySelector("axonometra-view3d")?.viewer?.vessel.fills.find((x) => x.fill.along === "h");
        // how far up its box what is in it reaches, while it is drawn: it is cut level with the sea (frontend/src/vessel/live.ts)
        f?.inside.geometry.computeBoundingBox();
        return JSON.stringify(f ? [f.fill.link, f.share, f.glass.visible, f.inside.visible, f.inside.visible ? Math.round((f.inside.geometry.boundingBox.max.y / (f.fill.box.h - 0.004)) * 100) / 100 : null] : null);
      });
    const tankIs = async (want, what) => {
      for (let i = 0; i < 60 && (await tank()) !== JSON.stringify(want); i++) await new Promise((ok) => setTimeout(ok, 250));
      if ((await tank()) !== JSON.stringify(want)) failures.push(`${what}: her fuel tank in 3D is ${await tank()}`);
    };
    await tankIs([null, null, false, false, null], "before its level is linked");
    // her data linked to her items from the editor's furniture panel (frontend/src/vessel/link.ts): a row for each
    // choice, her port engine and her tank, since her data has one engine and says which; the button writes the
    // links as one change of the plan, which the planner keeps
    const linked = await page.evaluate(async () => {
      const settle = (ms = 250) => new Promise((ok) => setTimeout(ok, ms));
      const root = window.axonometra.element.shadowRoot;
      const tab = (text) => [...root.querySelectorAll(".fp3d-seg button")].find((b) => b.textContent.trim() === text)?.click();
      tab("Editor");
      for (let i = 0; i < 60 && !root.querySelector("axonometra-editor")?.shadowRoot?.querySelector("svg"); i++) await settle();
      const ed = root.querySelector("axonometra-editor");
      ed._tool = "furniture";
      const rows = () => [...ed.shadowRoot.querySelectorAll('button.fp3d-btn[title="Show it in the plan"]')].map((b) => b.textContent.trim().replace(/\s+/g, " "));
      const button = () => [...ed.shadowRoot.querySelectorAll("button.fp3d-btn.fp3d-primary")].find((b) => b.textContent.trim() === "Link Her Data");
      for (let i = 0; i < 60 && !button(); i++) await settle();
      const out = { offered: rows(), undo: ed.past.length };
      button()?.click();
      await settle(2500);
      out.undo = ed.past.length - out.undo;
      out.after = [rows(), !!button()];
      const { building } = await window.axonometra.element.hass.callWS({ type: "axonometra/building/get" });
      out.kept = building.floors.flatMap((f) => f.furniture.filter((i) => i.binds).map((i) => [i.type.split(":").pop(), i.z < 0, i.binds]));
      tab("3D");
      return out;
    });
    const OFFERED = '["Inboard Diesel: propulsion.port","Fuel Tank: tanks.fuel.0","Inboard Diesel","Battery Bank"]';
    if (JSON.stringify(linked.offered) !== OFFERED) failures.push(`her data is offered to her items as ${JSON.stringify(linked.offered)}`);
    if (linked.undo !== 1 || JSON.stringify(linked.after) !== `[${OFFERED},false]`) failures.push(`linking her data made ${linked.undo} changes and left the panel at ${JSON.stringify(linked.after)}`);
    if (JSON.stringify(linked.kept) !== '[["inboard_235kw",true,{"running":"binary_sensor.sk_propulsion_port_running"}],["fuel_tank_diesel",false,{"level":"sensor.sk_tanks_fuel_0_current_level"}]]') failures.push(`the links were kept as ${JSON.stringify(linked.kept)}`);
    await page.waitForFunction(() => window.axonometra.element.shadowRoot.querySelector("axonometra-view3d")?.shadowRoot?.querySelector("canvas"), { timeout: 15000 }).catch(() => failures.push("the 3D view did not open again after her data was linked"));
    await tankIs(["sensor.sk_tanks_fuel_0_current_level", 0.62, true, true, 0.62], "linked to a level of 62 %");
    stream.send(delta(5, { "tanks.fuel.0.currentLevel": 0.6, "propulsion.port.state": "stopped" }));
    if (!(await becomes("60"))) failures.push(`a new level does not reach the planner: ${JSON.stringify(await read())}`);
    await tankIs(["sensor.sk_tanks_fuel_0_current_level", 0.6, true, true, 0.6], "at a new level of 60 %");
    stream.send({ context: "vessels.self", updates: [{ timestamp: at(9), values: [{ path: "tanks.fuel.0.currentLevel", value: null, state: { timedOut: true } }] }] });
    if (!(await becomes("unavailable"))) failures.push(`a reading the server timed out is still told as ${JSON.stringify(await read())}`);
    else if (JSON.stringify(await read()) !== '["unavailable","25","off"]') failures.push(`after the changes her signals read ${JSON.stringify(await read())}`);
    await tankIs(["sensor.sk_tanks_fuel_0_current_level", null, false, false, null], "with its reading lost");

    // her readings over her items (frontend/src/host/marine-module.ts): the library's module, which the host hands the
    // engine as code, puts a card over each linked item; a notification that stands is a banner, red for an alarm and
    // amber for a warning, and the hint on the card of the item it concerns. Cleared, it is gone from both.
    const seen = () =>
      page.evaluate(() => {
        const root = window.axonometra.element.shadowRoot.querySelector("axonometra-view3d").shadowRoot;
        const text = (n) => n?.textContent.trim().replace(/\s+/g, " ") ?? "";
        return {
          cards: [...root.querySelectorAll(".fp3d-holo-mod")].filter((c) => c.offsetParent !== null).map((c) => [c.getAttribute("aria-label"), ...[".fp3d-holo-live", ".fp3d-holo-mod-main b", ".fp3d-holo-hint"].map((q) => text(c.querySelector(q)))].join(" | ")).sort(),
          banners: [...root.querySelectorAll(".fp3d-alert")].map((b) => `${b.className.replace("fp3d-alert ", "")}: ${text(b)} ${getComputedStyle(b).borderLeftColor}`),
        };
      });
    const sees = async (want, when) => {
      const wanted = JSON.stringify(want);
      for (let i = 0; i < 40 && JSON.stringify(await seen()) !== wanted; i++) await new Promise((ok) => setTimeout(ok, 200));
      const got = JSON.stringify(await seen());
      if (got !== wanted) failures.push(`${when}, the 3D view shows ${got}`);
    };
    await sees({ cards: ["propulsion.port | Stopped |  | ", "tanks.fuel.0 |  | No data | "], banners: [] }, "with her engine stopped and her fuel level lost");
    const note = (state, message) => ({ state, method: ["visual"], message });
    stream.send(delta(12, { "propulsion.port.state": "started", "propulsion.port.revolutions": 20, "tanks.fuel.0.currentLevel": 0.55, "notifications.propulsion.port.coolantTemperature": note("alarm", "Port engine coolant temperature high"), "notifications.tanks.fuel.0.currentLevel": note("warn", "Fuel low") }));
    await sees(
      { cards: ["propulsion.port | Running | 1,200 rpm | Port engine coolant temperature high", "tanks.fuel.0 |  | 55 % | Fuel low"], banners: ["fp3d-alert-sk_alarm: Port engine coolant temperature high rgb(255, 59, 79)", "fp3d-alert-alarm_pending: Fuel low rgb(255, 181, 71)"] },
      "with an alarm on her engine and a warning on her tank",
    );
    await page.screenshot({ path: join(shots, "standalone-smoke-marine-readings.png") });
    stream.send(delta(15, { "notifications.propulsion.port.coolantTemperature": note("normal", "Port engine coolant temperature high"), "notifications.tanks.fuel.0.currentLevel": note("normal", "Fuel low") }));
    await sees({ cards: ["propulsion.port | Running | 1,200 rpm | ", "tanks.fuel.0 |  | 55 % | "], banners: [] }, "with both notifications cleared");

    // what is fixed to her hull moves with her data (frontend/src/vessel/pose.ts): her port propeller, which is
    // left-handed, turns with its engine at 1,200 revolutions a minute and goes on turning with nothing else moving;
    // her starboard one, whose engine is linked to nothing, is still; her rudders are turned to her helm, which no
    // item is linked to; her bow thruster's tunnel is lit while it runs; in neutral her propeller stops.
    const gear = () =>
      page.evaluate(() => {
        const r = (v) => Math.round(v * 1000) / 1000;
        const layer = window.axonometra.element.shadowRoot.querySelector("axonometra-view3d").viewer.vessel;
        return Object.fromEntries(layer.movers.map((m) => [m.id, m.kind === "lit" ? m.meshes[0].mesh.material.color.getHexString() : m.kind === "spin" ? [r(m.value), r(m.angle)] : r(m.angle)]));
      });
    const gearIs = async (want, when) => {
      const fits = (got) => Object.entries(want).every(([id, v]) => JSON.stringify(Array.isArray(got[id]) ? got[id][0] : got[id]) === JSON.stringify(v));
      let got = await gear();
      for (let i = 0; i < 40 && !fits(got); i++) {
        await new Promise((ok) => setTimeout(ok, 200));
        got = await gear();
      }
      if (!fits(got)) failures.push(`${when}, her gear is ${JSON.stringify(got)}`);
      return got;
    };
    const STILL = { "shafts.1.0": 0 };
    await gearIs({ "shafts.0.0": -0.667, ...STILL, "rudders.0": 0, "rudders.1": 0, "thrusters.0": "a7b0bd" }, "with her port engine at 1,200 revolutions a minute");
    stream.send(delta(18, { "steering.rudderAngle": 0.3, "propulsion.bowThruster.state": "started" }));
    const first = await gearIs({ "shafts.0.0": -0.667, ...STILL, "rudders.0": 0.3, "rudders.1": 0.3, "thrusters.0": "3dff8a" }, "with her helm to starboard and her bow thruster running");
    await new Promise((ok) => setTimeout(ok, 700));
    const then = await gear();
    if (first["shafts.0.0"][1] === then["shafts.0.0"][1]) failures.push(`her port propeller does not go on turning: ${JSON.stringify(then)}`);
    if (then["shafts.1.0"][1] !== 0) failures.push(`her starboard propeller, whose engine is linked to nothing, has turned: ${JSON.stringify(then)}`);
    stream.send(delta(21, { "propulsion.port.transmission.gear": "Neutral", "steering.rudderAngle": -0.2, "propulsion.bowThruster.state": "stopped" }));
    const stopped = await gearIs({ "shafts.0.0": 0, ...STILL, "rudders.0": -0.2, "rudders.1": -0.2, "thrusters.0": "a7b0bd" }, "in neutral, with her helm to port and her thruster stopped");
    await new Promise((ok) => setTimeout(ok, 500));
    if ((await gear())["shafts.0.0"][1] !== stopped["shafts.0.0"][1]) failures.push("her port propeller turns on in neutral");

    // how she lies (frontend/src/vessel/load.ts): with a list of 0.2 rad to starboard in her data the water's up leans
    // to port in her frame and the camera's up is the water's, so the sea is level in the picture and she heels; what
    // is in her tank, 55 % of it, stands higher up one side; with her list gone the camera's up is the plan's again.
    const lies = () =>
      page.evaluate(() => {
        const r = (v) => Math.round(v * 1000) / 1000;
        const v = window.axonometra.element.shadowRoot.querySelector("axonometra-view3d").viewer;
        return JSON.stringify({ water: v.vessel.up.toArray().map(r), camera: v.camera.up.toArray().map(r) });
      });
    const liesAs = async (up, when) => {
      const want = JSON.stringify({ water: up, camera: up });
      for (let i = 0; i < 40 && (await lies()) !== want; i++) await new Promise((ok) => setTimeout(ok, 200));
      if ((await lies()) !== want) failures.push(`${when}, she lies as ${await lies()}`);
    };
    await liesAs([0, 1, 0], "with no attitude in her data");
    stream.send(delta(24, { "navigation.attitude": { roll: 0.2, pitch: 0 } }));
    await liesAs([0, 0.98, -0.199], "with a list of 0.2 rad to starboard");
    await tankIs(["sensor.sk_tanks_fuel_0_current_level", 0.55, true, true, 0.96], "with her list");
    stream.send(delta(27, { "navigation.attitude": { roll: 0, pitch: 0 } }));
    await liesAs([0, 1, 0], "with her list gone");
    await tankIs(["sensor.sk_tanks_fuel_0_current_level", 0.55, true, true, 0.55], "upright again");

    // what lowers of her follows her plan (frontend/src/vessel/draft.ts): a sonar her recipe has down is drawn down by
    // its stroke, and raised by a change of her plan it travels up no faster than its maker has it, 12.5 mm a second
    const sonar = (deployed) =>
      page.evaluate(async (deployed) => {
        const hass = window.axonometra.element.hass;
        const { building } = await hass.callWS({ type: "axonometra/building/get" });
        building.vessel.gear.sonars = [{ x: 8, off: 0, diameter: 0.152, stroke: 0.25, trunk: 1, ...(deployed ? { deployed } : {}) }];
        await hass.callWS({ type: "axonometra/building/save", building });
      }, deployed);
    const lowered = () => page.evaluate(() => window.axonometra.element.shadowRoot.querySelector("axonometra-view3d").viewer.vessel.movers.find((m) => m.id === "sonars.0")?.group.position.y ?? null);
    await sonar(1);
    await new Promise((ok) => setTimeout(ok, 3000));
    const down = await lowered();
    await sonar(0);
    await new Promise((ok) => setTimeout(ok, 4000));
    const rising = await lowered();
    if (down !== -0.25 || !(rising > -0.25 && rising < -0.15)) failures.push(`her sonar, lowered by her plan, is at ${down} m; 4 s after her plan raised it, at ${rising} m`);

    // her data read into her plan (frontend/src/vessel/place.ts): the house settings offer it, since this host has a
    // boat's data behind it. The report says what is to be added before anything changes: the fresh water tank her
    // data has and her plan has not, of the 200 L her data gives it. Her data's bow thruster asks for nothing, since
    // she has one. The button makes it one change of the plan: the tank on her bilge level, linked to its level, where
    // the placement check has nothing to say of it. Read again, there is nothing to add.
    const readIn = await page.evaluate(async () => {
      const settle = (ms = 250) => new Promise((ok) => setTimeout(ok, ms));
      const root = window.axonometra.element.shadowRoot;
      [...root.querySelectorAll(".fp3d-seg button")].find((b) => b.textContent.trim() === "Editor")?.click();
      for (let i = 0; i < 60 && !root.querySelector("axonometra-editor")?.shadowRoot?.querySelector("svg"); i++) await settle();
      const ed = root.querySelector("axonometra-editor");
      ed.shadowRoot.querySelector(".fp3d-seg-settings button").click();
      await settle();
      [...ed.shadowRoot.querySelectorAll(".fp3d-set-item")].find((b) => b.textContent.includes("House"))?.click();
      await settle();
      ed.shadowRoot.querySelector(".fp3d-dialog details")?.setAttribute("open", "");
      const button = (label) => [...ed.shadowRoot.querySelectorAll(".fp3d-dialog button.fp3d-btn")].find((b) => b.textContent.trim() === label);
      const said = () => [...ed.shadowRoot.querySelectorAll(".fp3d-dialog p.fp3d-sub")].map((el) => el.textContent.trim().replace(/\s+/g, " "));
      const report = () => said().filter((t) => /^(On her plan already|To be added|tanks\.|Her data has a thruster|Nothing to add)/.test(t));
      for (let i = 0; i < 60 && !button("Read Her Data"); i++) await settle();
      const out = { offered: !!button("Read Her Data"), undo: ed.past.length };
      button("Read Her Data")?.click();
      for (let i = 0; i < 60 && !button("Close"); i++) await settle();
      out.report = report();
      button("Add To Her Plan")?.click();
      await settle(2500);
      out.undo = ed.past.length - out.undo;
      out.after = [report(), !!button("Add To Her Plan")];
      button("Close")?.click();
      await settle();
      out.closed = !!button("Read Her Data") && !button("Close");
      ed.shadowRoot.querySelector(".fp3d-dialog-head button")?.click();
      ed._tool = "furniture";
      await settle(2500);
      out.placement = [...ed.shadowRoot.querySelectorAll("h3")].some((h) => h.textContent.trim() === "Placement");
      const { building } = await window.axonometra.element.hass.callWS({ type: "axonometra/building/get" });
      out.added = building.floors.flatMap((f) => f.furniture.filter((i) => i.id.startsWith("furniture_sk_")).map((i) => [f.name, i.id, i.type.split(":").pop(), Math.round(i.w * i.d * i.h * 1000), i.binds]));
      out.thrusters = building.vessel.gear?.thrusters?.length ?? 0;
      return out;
    });
    const READ = '["On her plan already: tanks.fuel.0, propulsion.port.","To be added:","tanks.freshWater.0: Fresh Water Tank for 200 L, on Bilge."]';
    if (!readIn.offered || JSON.stringify(readIn.report) !== READ) failures.push(`reading her data is ${readIn.offered ? "" : "not "}offered, and its report says ${JSON.stringify(readIn.report)}`);
    if (readIn.undo !== 1 || JSON.stringify(readIn.after) !== '[["On her plan already: tanks.fuel.0, tanks.freshWater.0, propulsion.port.","Nothing to add or to link."],false]' || !readIn.closed)
      failures.push(`reading her data made ${readIn.undo} changes, left its report at ${JSON.stringify(readIn.after)}, and ${readIn.closed ? "closed" : "did not close"}`);
    if (JSON.stringify(readIn.added) !== '[["Bilge","furniture_sk_tanks_freshWater_0","fresh_water_tank",200,{"level":"sensor.sk_tanks_fresh_water_0_current_level"}]]' || readIn.thrusters !== 1 || readIn.placement)
      failures.push(`her data was read into her plan as ${JSON.stringify(readIn.added)}, with ${readIn.thrusters} thrusters, and the placement list ${readIn.placement ? "has something to say" : "is empty"}`);
  } finally {
    stream.close();
  }
} finally {
  await browser.close();
  server.close();
}

if (failures.length) {
  console.error(failures.map((f) => `FAIL ${f}`).join("\n"));
  process.exit(1);
}
console.log(`ok   standalone planner mounts, opens the editor, keeps a saved plan, hides Home Assistant's parts unless asked, opens an example plan and an example vessel, walks the first-run wizard for a boat on three of its seven hull types, a building and a caravan, opens a saved plan and a file from the start page, takes masses with the switch off and on, proposes a boat's gear from the house settings, lists the marine library and checks a tank's placement, reads her signals from a Signal K stream, links her data to her items in the editor, fills a linked tank in 3D to its level, shows her readings and her notifications over her items, moves her propellers, her rudders and her thruster with her data, heels her in the picture with her list, tilts her outboards and moves her sonar as her plan has them, and reads her data into her plan from the house settings (${shots}/standalone-smoke*.png)`);
