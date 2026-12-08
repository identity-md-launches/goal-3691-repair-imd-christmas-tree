// Called by csp-export.mjs. These are isolated assets and controls checks, with no live RPC.
import assert from "node:assert/strict";
import { extname } from "node:path";
import { parseArgs } from "node:util";
import { chromium } from "@playwright/test";
import { controlEvidence, initialCamera, interact } from "../../tools/hosted-check/interactions.mjs";
import { correctFixture, measureFrames, sceneEvidence, sceneReady } from "../../tools/hosted-check/measurement.mjs";

const base = new URL(process.argv[2]);
const { values } = parseArgs({
  args: process.argv.slice(3),
  options: {
    "fixtures-only": { type: "boolean" },
    measure: { type: "boolean" },
    viewport: { type: "string", default: "both" },
    fixture: { type: "string" },
  },
});
assert.ok(["both", "desktop", "mobile"].includes(values.viewport), "viewport must be both, desktop or mobile");
assert.ok(values.fixture === undefined || ["0", "100", "10000"].includes(values.fixture), "fixture must be 0, 100 or 10000");
const fixtures = values.fixture === undefined ? [0, 100, 10000] : [Number(values.fixture)];
const animate = values.measure === true;
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
try {
  for (const [profile, viewport, touch] of [
    ["desktop", { width: 1440, height: 900 }, false],
    ["mobile", { width: 390, height: 844 }, true],
  ]) {
    if (values.viewport !== "both" && values.viewport !== profile) continue;
    for (const fixture of fixtures) {
      const context = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch, deviceScaleFactor: touch ? 3 : 1, reducedMotion: animate ? "no-preference" : "reduce", serviceWorkers: "block" });
      try {
        const page = await context.newPage();
        page.setDefaultTimeout(15000);
        const hits = new Set(), errors = [];
        await page.exposeFunction("recordCsp", (error) => errors.push(error));
        await page.addInitScript(() => {
          document.addEventListener("securitypolicyviolation", (e) => void window.recordCsp(`${e.effectiveDirective} blocked ${e.blockedURI}`));
        });
        await page.route("**/*", (route) => {
          const request = route.request();
          if (new URL(request.url()).origin === base.origin && request.method() === "GET") return route.continue();
          errors.push(`Unexpected fixture request: ${request.method()} ${new URL(request.url()).origin}`);
          return route.abort();
        });
        page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
        page.on("pageerror", (error) => errors.push(error.message));
        page.on("requestfailed", (request) => errors.push(`Failed: ${new URL(request.url()).pathname}`));
        page.on("response", (response) => {
          const path = new URL(response.url()).pathname;
          if (response.status() >= 400 || path.startsWith("/basis/")) errors.push(`Unexpected response ${response.status()}: ${path}`);
          if ([".gltf", ".bin", ".webp"].includes(extname(path))) hits.add(path);
        });
        const url = new URL(base);
        url.searchParams.set("fixture", String(fixture));
        const response = await page.goto(url.href, { waitUntil: "domcontentloaded" });
        assert.ok(response?.headers()["content-security-policy"]);
        await page.waitForFunction(() => document.querySelector('[data-testid="rendered-count"]')?.textContent !== "…"
          && !document.querySelector(".scene-msg") && window.__tree?.treeLod.levels.length === 2, null, { timeout: 60000 });
        await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        const row = await page.evaluate(sceneEvidence);
        assert.ok(sceneReady(row), JSON.stringify(row));
        assert.ok(correctFixture(row, fixture), JSON.stringify(row));
        assert.equal(row.autoRotate, animate);
        const canopy = await page.evaluate(() => window.__tree.treeLod.levels.map(({ object }) => {
          let count = 0;
          object.traverse(mesh => { if (mesh.name === "Needles") count += mesh.triangles; });
          return count;
        }));
        assert.equal(canopy[0], 23680, "both needle whorls are present");
        assert.deepEqual(canopy, [23680, 23680], "overview retains needle coverage");
        assert.equal(hits.size, 7, [...hits].join(", "));
        const camera = page.getByRole("group", { name: "Camera view" });
        let interactions = [];
        if (fixture === 100 && !animate) {
          for (const name of ["Side", "Rear", "Close", "Front"]) {
            const preset = camera.getByRole("button", { name, exact: true });
            await preset.click();
            assert.equal(await preset.getAttribute("aria-pressed"), "true");
          }
          await camera.getByRole("button", { name: "Reset view" }).click();
          assert.ok(await page.evaluate(() => {
            const { project } = window.__tree;
            const top = project(0, 11.5, 0), base = project(0, 0, 0);
            const panel = document.querySelector(".panel").getBoundingClientRect();
            const labelBottom = document.querySelector(".fixture").getBoundingClientRect().bottom;
            return top.y > labelBottom && base.y < innerHeight && (base.x < panel.left || base.y < panel.top)
              && document.documentElement.scrollWidth === innerWidth;
          }), "initial full tree fits in the visible stage");
          const controls = await controlEvidence(page);
          assert.ok(controls.every(({ passed }) => passed), JSON.stringify(controls));
          interactions = await interact(page, context, touch, await initialCamera(page));
          assert.ok(interactions.every(({ passed }) => passed), JSON.stringify(interactions));
          const selectedInput = page.getByLabel("Slot", { exact: true });
          const beforePanel = await selectedInput.inputValue();
          await page.locator(".panel h2").first().dispatchEvent("pointerup", { pointerId: 1, pointerType: "touch" });
          assert.equal(await selectedInput.inputValue(), beforePanel);
          await page.emulateMedia({ reducedMotion: "no-preference" });
          const positions = () => window.__tree.frogFeet().map(({ x, z }) => [x, z]);
          const start = await page.evaluate(positions);
          await page.waitForFunction(([x]) => Math.abs(window.__tree.frogFeet()[0].x - x) > 0.001, start[0]);
          await page.emulateMedia({ reducedMotion: "reduce" });
          await page.waitForFunction(() => !window.__tree.controls.autoRotate && Math.abs(window.__tree.frogFeet()[0].x) < 1e-6);
          const frozen = await page.evaluate(positions);
          await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
          assert.deepEqual(await page.evaluate(positions), frozen);
        }
        let frames = null, measurementError = null;
        if (animate) {
          try {
            frames = await page.evaluate(measureFrames, { warmupMs: 2000, sampleMs: 30000 });
            const end = await page.evaluate(sceneEvidence);
            assert.ok(sceneReady(end) && correctFixture(end, fixture) && end.autoRotate, "scene and population stable after sampling");
          } catch (error) {
            measurementError = error.message.split("\n")[0];
            process.exitCode = 1;
          }
        }
        assert.deepEqual(errors, []);
        console.log(JSON.stringify({ profile, fixture, renderer: row.renderer, rendererClass: row.rendererClass, browser: browser.version(), lods: row.lods,
          ornaments: row.ornaments, distinctSlots: row.distinctSlots, fixtureLabel: row.fixtureLabel, viewport: row.viewport,
          files: hits.size, stats: row.stats, interactions: interactions.map(({ name }) => name), frames, measurementError, errors }));
      } finally {
        await context.close();
      }
    }
  }
} finally {
  await browser.close();
}
