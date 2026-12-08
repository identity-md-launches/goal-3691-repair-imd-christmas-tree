import { createHash } from "node:crypto";

function hash(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

function assetKind(response) {
  const url = new URL(response.url());
  const type = response.headers()["content-type"] ?? "";
  if (response.request().resourceType() === "document") return "document";
  if (/\.(glb|gltf)$/i.test(url.pathname) || /^model\/gltf/i.test(type)) return "model";
  if (/\.(ktx2?|basis|dds|png|webp|jpe?g|avif|gif|svg)$/i.test(url.pathname) || /^image\//.test(type)) return "image-or-texture";
  if (/\.(m?js|wasm|css|woff2?)$/i.test(url.pathname) || /javascript|text\/css|application\/wasm/.test(type)) return "runtime";
  if (/(imd-deployment|slots[^/]*)\.json$/i.test(url.pathname)) return "data";
  return null;
}

function modelImages(bytes) {
  const glb = bytes.length >= 20 && bytes.toString("ascii", 0, 4) === "glTF";
  const jsonEnd = glb ? 20 + bytes.readUInt32LE(12) : bytes.length;
  const model = JSON.parse(bytes.toString("utf8", glb ? 20 : 0, jsonEnd));
  const binStart = jsonEnd + 8;
  return (model.images ?? []).map(({ name, mimeType, uri, bufferView }) => {
    if (uri?.startsWith("data:")) {
      const comma = uri.indexOf(",");
      const metadata = uri.slice(5, comma);
      if (comma === -1) throw new Error("Missing data URI separator in model image");
      const payload = Buffer.from(uri.slice(comma + 1)).toString("latin1")
        .replace(/%([\da-f]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
      const data = Buffer.from(payload, metadata.toLowerCase().endsWith(";base64") ? "base64" : "latin1");
      return { name, mimeType: metadata.split(";")[0], source: "embedded-data-uri", bytes: data.length, sha256: hash(data) };
    }
    const view = model.bufferViews?.[bufferView];
    if (glb && view?.buffer === 0 && !model.buffers[0].uri) {
      const offset = binStart + (view.byteOffset ?? 0);
      const image = bytes.subarray(offset, offset + view.byteLength);
      if (image.length !== view.byteLength) throw new Error("Truncated GLB image buffer view");
      return { name, mimeType, source: "embedded-buffer-view", bytes: image.length, sha256: hash(image) };
    }
    return { name, mimeType, source: "external", uri: uri ?? model.buffers?.[view?.buffer]?.uri ?? null };
  });
}

export async function observePage(page, report) {
  const pending = new Set();
  await page.exposeFunction("__hostedCheckCsp", (violation) => report.cspEvents.push(violation));
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (event) => {
      void window.__hostedCheckCsp({
        documentURI: event.documentURI, blockedURI: event.blockedURI, effectiveDirective: event.effectiveDirective,
        disposition: event.disposition, sourceFile: event.sourceFile, lineNumber: event.lineNumber,
      });
    });
  });
  page.on("console", (message) => {
    if (["warning", "error"].includes(message.type())) {
      report.console.push({ type: message.type(), text: message.text(), location: message.location() });
    }
  });
  page.on("pageerror", (error) => report.pageErrors.push(error.message));
  page.on("requestfailed", (request) => {
    report.failedRequests.push({ url: request.url(), method: request.method(), reason: request.failure()?.errorText ?? null });
  });
  page.on("response", (response) => {
    const status = response.status();
    if (status >= 400) report.httpErrors.push({ url: response.url(), status });
    const kind = assetKind(response);
    if (!kind || status >= 300) return;
    const { pathname } = new URL(response.url());
    const asset = { url: response.url(), kind, status, mimeType: response.headers()["content-type"] ?? null };
    if (kind === "document") {
      asset.csp = response.headers()["content-security-policy"] ?? null;
      asset.cspReportOnly = response.headers()["content-security-policy-report-only"] ?? null;
    }
    report.assets.push(asset);
    const task = response.body().then((bytes) => {
      asset.bytes = bytes.length;
      asset.sha256 = hash(bytes);
      if (kind === "model" && /\.(glb|gltf)$/i.test(pathname)) asset.images = modelImages(bytes);
    }).catch((error) => { asset.error = error.message; });
    pending.add(task);
    void task.finally(() => pending.delete(task));
  });
  return async () => {
    let timer;
    try {
      await Promise.race([
        Promise.all(pending),
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("Response body capture timed out")), 8000); }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  };
}
