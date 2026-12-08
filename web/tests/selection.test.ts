import { describe, expect, it } from "vitest";
import { CylinderGeometry, Mesh, PerspectiveCamera } from "three";
import { screenSlots } from "../src/scene/selection";

const rect = new DOMRect(10, 30, 400, 400);
const camera = new PerspectiveCamera(60, 1, 0.05, 100);
camera.position.z = 6;
const trunk = new Mesh(new CylinderGeometry(0.45, 0.45, 5, 24));
const slots = [[0, 0, 0, 0, 0, 1], [0, 0, 0, 0, 0, -1], [0, 0, 0, 0.05, 0, 1]];
const hit = (x: number, ids: number[], radius = 22, onCanvas = (_x: number, _y: number) => true) =>
  screenSlots(camera, rect, slots, ids, trunk, x, 230, radius, onCanvas);

describe("screen-space selection", () => {
  it("accepts a finger 20 CSS pixels from the centre while rejecting a mouse miss", () => {
    expect(hit(230, [0])).toEqual([0]);
    expect(hit(230, [0], 8)).toEqual([]);
    expect(hit(233, [0])).toEqual([]);
  });
  it("rejects a slot occluded by the woody mesh even if it is the only candidate", () => {
    expect(hit(210, [1])).toEqual([]);
    expect(hit(210, [1, 0])).toEqual([0]);
  });
  it("returns close visible alternatives in pixel-distance order for explicit choice", () => {
    expect(hit(210, [2, 1, 0])).toEqual([0, 2]);
    expect(hit(215, [0, 1, 2])).toEqual([2, 0]);
  });
  it("requires both the pointer and the slot centre to hit the canvas", () => {
    expect(hit(225, [0], 22, x => x < 220)).toEqual([]);
    expect(hit(225, [0], 22, x => x > 220)).toEqual([]);
  });
});
