import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { Box3, PerspectiveCamera, Vector3 } from "three";
import type { FrogTroupe } from "../src/scene/frogs";

let troupe: FrogTroupe;
const camera = new PerspectiveCamera();
beforeAll(async () => {
  const canvas: { getContext(type: "2d"): CanvasRenderingContext2D | null } = HTMLCanvasElement.prototype;
  vi.spyOn(canvas, "getContext").mockImplementation(() => ({
    createRadialGradient: () => ({ addColorStop() {} }), fillRect() {}, fillText() {},
  }) as unknown as CanvasRenderingContext2D);
  const { FrogTroupe } = await import("../src/scene/frogs");
  troupe = new FrogTroupe([new Vector3(3.2, 0, -3.2)]);
});
afterAll(() => vi.restoreAllMocks());

it("gives each character its own LOD and retains a face, legs and activity props", () => {
  camera.position.set(0, 1, 19);
  camera.updateMatrixWorld();
  troupe.update(7, camera);
  expect(new Set(troupe.frogs.map(f => f.lod.getCurrentLevel())).size).toBe(2);
  for (const f of troupe.frogs) {
    expect(f.lod.getCurrentLevel()).toBe(camera.position.distanceTo(f.lod.position) < 16 ? 0 : 1);
    expect(f.far.head.children).toHaveLength(1);
    expect(f.far.legL.children).toHaveLength(1);
    expect(f.far.legR.children).toHaveLength(1);
    if (f.activity === "lantern" || f.activity === "read") expect(f.far.prop?.children.length).toBeGreaterThan(0);
  }
});

it("keeps standing feet and carried props clear of the paving through complete loops", () => {
  const box = new Box3();
  for (let frame = 0; frame < 160; frame++) {
    troupe.update(frame * 0.197, camera);
    troupe.group.updateMatrixWorld(true);
    for (const f of troupe.frogs) {
      const foot = Math.min(...[f.rig.legL, f.rig.legR].map(leg => box.setFromObject(leg, true).min.y));
      if (f.activity === "read") {
        expect(foot).toBeGreaterThan(0.38);
        expect(foot).toBeLessThan(0.49);
      } else {
        expect(foot).toBeGreaterThanOrEqual(0.01);
        expect(foot).toBeLessThan(0.019);
      }
      if (f.rig.prop) expect(box.setFromObject(f.rig.prop, true).min.y).toBeGreaterThanOrEqual(0.01);
    }
  }
});

it("locks a walker's supporting foot through stance and plants both feet in still poses", () => {
  const walker = troupe.frogs[0];
  const pos = new Vector3();
  troupe.update(0.02, camera);
  walker.rig.legL.getWorldPosition(pos);
  troupe.update(0.12, camera);
  expect(pos.distanceTo(walker.rig.legL.getWorldPosition(new Vector3()))).toBeLessThan(0.003);
  troupe.update(0, camera, true);
  const feet = troupe.feet();
  troupe.update(12.9, camera, true);
  expect(troupe.feet()).toEqual(feet);
  for (const f of troupe.frogs.filter(f => f.activity !== "read")) {
    expect(f.rig.legL.position.y).toBe(f.rig.legR.position.y);
  }
});
