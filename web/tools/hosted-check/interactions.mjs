async function camera(page) {
  return page.evaluate(() => {
    const { camera, controls } = window.__tree ?? {};
    if (!camera || !controls) return null;
    return { azimuth: controls.getAzimuthalAngle(), distance: camera.position.distanceTo(controls.target) };
  });
}

function angleDelta(a, b) {
  return Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
}

async function stagePoint(page) {
  return page.evaluate(() => {
    const canvas = document.querySelector("canvas");
    const box = canvas?.getBoundingClientRect();
    if (!box) return null;
    const right = Math.min(box.right, innerWidth);
    const bottom = Math.min(box.bottom, innerHeight);
    for (const ratio of [0.36, 0.25, 0.2, 0.45, 0.55, 0.65]) {
      const y = Math.round(box.top + (bottom - box.top) * ratio);
      const x = Math.round(box.left + (right - box.left) * 0.65);
      const span = Math.round((right - box.left) * 0.3);
      if ([x, x - span, x - 60, x + 62].every((px) => document.elementFromPoint(px, y) === canvas)) return { x, y, span };
    }
    return null;
  });
}

async function touch(client, type, points = []) {
  await client.send("Input.dispatchTouchEvent", {
    type, touchPoints: points.map(([x, y], id) => ({ x, y, id })),
  });
}

export async function controlEvidence(page) {
  const groups = [];
  const controls = /^(buy(?:\b|$)|hang ornament|enter (?:free )?wish|submit (?:free )?wish|claim\b|request refund|launch and freeze|settle\b|declare shortfall|accept ownership|offer ownership|set (?:deadline|judge|shares|window|judging policy)|commit this site|approve refund|freeze settings)/i;
  async function inspect(tab, required) {
    const buttons = page.getByRole("button", { name: controls });
    const observed = [];
    for (const button of await buttons.all()) {
      if (await button.isVisible()) observed.push({ name: await button.innerText(), disabled: await button.isDisabled() });
    }
    return { tab, observed, passed: (!required || observed.some(({ name }) => required.test(name)))
      && observed.every(({ disabled }) => disabled) };
  }
  groups.push(await inspect("Hang", /^buy\b|^hang ornament/i));
  for (const name of ["Wish", "Account"]) {
    const tab = page.getByRole("navigation", { name: "Sections" }).getByRole("button", { name, exact: true });
    if (await tab.count() !== 1) {
      groups.push({ tab: name, observed: [], passed: false });
      continue;
    }
    await tab.click();
    const group = await inspect(name, name === "Wish" ? /^(enter|submit)\b/i : null);
    if (name === "Account" && !group.observed.length) {
      group.signedOut = await page.getByText(/connect a wallet to see claimable credit and refunds/i).isVisible();
      group.passed = group.signedOut;
    }
    groups.push(group);
  }
  const hang = page.getByRole("navigation", { name: "Sections" }).getByRole("button", { name: "Hang", exact: true });
  if (await hang.count() === 1) await hang.click();
  return groups;
}

export async function interact(page, context, mobile, initial) {
  const checks = [];
  const record = (name, passed, evidence) => checks.push({ name, passed, evidence });
  const start = await camera(page);
  const point = await stagePoint(page);
  if (!start || !point) return [{ name: "interactive camera and unobstructed canvas", passed: false }];
  const { x, y, span } = point;
  const client = mobile ? await context.newCDPSession(page) : null;
  try {
    if (client) {
      await touch(client, "touchStart", [[x, y]]);
      for (let step = 1; step <= 8; step++) await touch(client, "touchMove", [[Math.round(x - span * step / 8), y]]);
      await touch(client, "touchEnd");
    } else {
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x - span, y, { steps: 8 });
      await page.mouse.up();
    }
    await page.waitForFunction((azimuth) => Math.abs(Math.sin(window.__tree.controls.getAzimuthalAngle() - azimuth)) > 0.15,
      start.azimuth, { timeout: 3500 }).catch(() => {});
    const orbited = await camera(page);
    record("orbit", angleDelta(orbited.azimuth, start.azimuth) > 0.15, { start, orbited });
    if (client) {
      await touch(client, "touchStart", [[x - 17, y], [x + 17, y]]);
      for (let spread = 24; spread <= 59; spread += 7) await touch(client, "touchMove", [[x - spread, y], [x + spread, y]]);
      await touch(client, "touchEnd");
    } else {
      await page.mouse.move(x, y);
      await page.mouse.wheel(0, -360);
    }
    await page.waitForFunction((distance) => {
      const { camera, controls } = window.__tree;
      return camera.position.distanceTo(controls.target) < distance * 0.97;
    }, orbited.distance, { timeout: 3500 }).catch(() => {});
    const zoomed = await camera(page);
    record("zoom in", zoomed.distance < orbited.distance * 0.97, { before: orbited.distance, after: zoomed.distance });

    const reset = page.getByRole("button", { name: /^(?:reset (?:view|camera)|reset)$/i });
    let resetCamera = null;
    if (await reset.count() === 1 && await reset.isVisible()) {
      await reset.click();
      await page.waitForFunction((distance) => {
        const { camera, controls } = window.__tree;
        return Math.abs(camera.position.distanceTo(controls.target) - distance) < distance * 0.08;
      }, initial.distance, { timeout: 3500 }).catch(() => {});
      resetCamera = await camera(page);
    }
    record("reset view", !!resetCamera && Math.abs(resetCamera.distance - initial.distance) < initial.distance * 0.08
      && angleDelta(resetCamera.azimuth, initial.azimuth) < 0.35, { initial, resetCamera });

    const pick = page.getByRole("button", { name: /pick a free slot/i });
    const input = page.getByLabel("Slot", { exact: true });
    if (await pick.count() === 1 && await pick.isEnabled()) await pick.click();
    const previousSlot = await input.count() === 1 ? await input.inputValue() : null;
    const candidates = await page.evaluate(() => {
      const scene = window.__tree;
      const canvas = document.querySelector("canvas");
      const { camera } = scene;
      const sold = new Set(scene.soldSlots);
      return (scene.slots?.slots ?? []).map((row, slot) => {
        if (sold.size < 10000 && !scene.pickEmpty && !sold.has(slot)) return null;
        const point = scene.project(row[3], row[4], row[5]);
        const x = Math.round(point.x);
        const y = Math.round(point.y);
        if (document.elementFromPoint(x, y) !== canvas) return null;
        return { x, y, depth: (camera.position.x - row[3]) ** 2 + (camera.position.y - row[4]) ** 2 + (camera.position.z - row[5]) ** 2 };
      }).filter(Boolean).sort((a, b) => a.depth - b.depth).slice(0, 10);
    });
    let picked = null;
    for (const candidate of candidates) {
      if (client) {
        await touch(client, "touchStart", [[candidate.x, candidate.y]]);
        await touch(client, "touchEnd");
      } else {
        await page.mouse.click(candidate.x, candidate.y);
      }
      if (await input.count() !== 1) break;
      const value = await input.inputValue();
      if (value !== previousSlot && /^\d{1,4}$/.test(value)) {
        picked = Number(value);
        break;
      }
    }
    record("canvas slot pick updates visible control", picked !== null, { candidates: candidates.length, picked });
  } finally {
    await client?.detach();
  }
  return checks;
}

export async function initialCamera(page) {
  return camera(page);
}
