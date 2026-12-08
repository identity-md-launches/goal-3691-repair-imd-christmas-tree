import { Camera, Mesh, Raycaster, Vector3 } from "three";

/** Rank slot centres in CSS pixels. Test visibility along each candidate's own sightline. */
export function screenSlots(
  camera: Camera, rect: DOMRect, rows: number[][], candidates: Iterable<number>, trunk: Mesh,
  x: number, y: number, radius: number, onCanvas: (x: number, y: number) => boolean,
): number[] {
  if (!onCanvas(x, y)) return [];
  camera.updateMatrixWorld();
  trunk.updateWorldMatrix(true, false);
  const hits: { id: number; x: number; y: number; pixels: number; depth: number }[] = [];
  const point = new Vector3();
  for (const id of candidates) {
    point.fromArray(rows[id], 3);
    const depth = point.distanceTo(camera.position);
    point.project(camera);
    if (point.z < -1 || point.z > 1) continue;
    const px = rect.left + (point.x + 1) * rect.width / 2;
    const py = rect.top + (1 - point.y) * rect.height / 2;
    const pixels = Math.hypot(px - x, py - y);
    if (pixels <= radius) hits.push({ id, x: px, y: py, pixels, depth });
  }
  hits.sort((a, b) => a.pixels - b.pixels || a.depth - b.depth || a.id - b.id);

  const ray = new Raycaster();
  const visible: number[] = [];
  let cutoff = radius;
  for (const hit of hits) {
    if (hit.pixels > cutoff || visible.length === 8) break;
    if (!onCanvas(hit.x, hit.y)) continue;
    point.fromArray(rows[hit.id], 3).sub(camera.position).normalize();
    ray.set(camera.position, point);
    ray.far = hit.depth - 0.001;
    if (ray.intersectObject(trunk, false).length) continue;
    if (!visible.length) cutoff = Math.min(radius, hit.pixels + 8);
    visible.push(hit.id);
  }
  return visible;
}
