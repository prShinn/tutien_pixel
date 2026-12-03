"use strict";

const ItemStudio = (() => {
  function removeBackground(pixels, width, height) {
    // A transparent PNG already carries its own silhouette.
    const corners = [0, width - 1, width * (height - 1), width * height - 1];
    if (corners.some((index) => pixels[index * 4 + 3] < 128)) return;
    const colors = corners.map((index) => pixels.slice(index * 4, index * 4 + 3));
    const distance = (offset) => Math.min(...colors.map((color) =>
      Math.max(Math.abs(color[0] - pixels[offset]), Math.abs(color[1] - pixels[offset + 1]), Math.abs(color[2] - pixels[offset + 2]))));
    const visited = new Uint8Array(width * height);
    const queue = [];
    // Flood from the border; soft edges (smoke, anti-aliasing) fade instead of leaving a halo.
    function visit(index) {
      if (visited[index]) return;
      visited[index] = 1;
      const offset = index * 4;
      const d = distance(offset);
      if (d > 72) return;
      pixels[offset + 3] = d <= 40 ? 0 : Math.round(pixels[offset + 3] * (d - 40) / 32);
      queue.push(index);
    }
    for (let x = 0; x < width; x++) {
      visit(x);
      visit((height - 1) * width + x);
    }
    for (let y = 0; y < height; y++) {
      visit(y * width);
      visit(y * width + width - 1);
    }
    for (let i = 0; i < queue.length; i++) {
      const index = queue[i];
      const x = index % width;
      if (x > 0) visit(index - 1);
      if (x < width - 1) visit(index + 1);
      if (index >= width) visit(index - width);
      if (index < (height - 1) * width) visit(index + width);
    }
  }

  // Keep only blobs that matter, dropping stray wisps and specks.
  function keepMainShapes(solid, width, height, minRatio) {
    const label = new Int32Array(width * height).fill(-1);
    const sizes = [];
    const stack = [];
    for (let start = 0; start < solid.length; start++) {
      if (!solid[start] || label[start] >= 0) continue;
      const id = sizes.length;
      let count = 0;
      label[start] = id;
      stack.push(start);
      while (stack.length) {
        const index = stack.pop();
        count++;
        const x = index % width;
        const y = (index - x) / width;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx, ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
            const n = ny * width + nx;
            if (solid[n] && label[n] < 0) { label[n] = id; stack.push(n); }
          }
        }
      }
      sizes.push(count);
    }
    let largest = 0;
    for (const count of sizes) largest = Math.max(largest, count);
    for (let i = 0; i < solid.length; i++) {
      if (solid[i] && sizes[label[i]] < largest * minRatio) solid[i] = 0;
    }
  }

  // Alpha-weighted area average: true colors, no browser blur.
  function downscale(src, sw, sh, left, top, cropW, cropH, w, h) {
    const out = new Float32Array(w * h * 4);
    const fx = cropW / w, fy = cropH / h;
    for (let y = 0; y < h; y++) {
      const y0 = top + Math.floor(y * fy), y1 = Math.max(y0 + 1, top + Math.floor((y + 1) * fy));
      for (let x = 0; x < w; x++) {
        const x0 = left + Math.floor(x * fx), x1 = Math.max(x0 + 1, left + Math.floor((x + 1) * fx));
        let r = 0, g = 0, b = 0, a = 0, n = 0;
        for (let yy = y0; yy < y1 && yy < sh; yy++) {
          for (let xx = x0; xx < x1 && xx < sw; xx++) {
            const o = (yy * sw + xx) * 4;
            const al = src[o + 3];
            r += src[o] * al; g += src[o + 1] * al; b += src[o + 2] * al; a += al; n++;
          }
        }
        const o = (y * w + x) * 4;
        if (a > 0) { out[o] = r / a; out[o + 1] = g / a; out[o + 2] = b / a; }
        out[o + 3] = n ? a / n : 0;
      }
    }
    return out;
  }

  function enhanceSpriteDetails(pixels, solid, lum, size) {
    const weights = new Float32Array(solid.length);
    const adjustedLum = lum.slice();
    for (let i = 0; i < solid.length; i++) {
      if (!solid[i]) continue;
      const x = i % size;
      let sum = 0, count = 0;
      // Ignore transparent neighbors so the contrast boost stays inside the silhouette.
      for (let dx = -1; dx <= 1; dx++) {
        if (x + dx < 0 || x + dx >= size) continue;
        for (let dy = -1; dy <= 1; dy++) {
          const neighbor = i + dy * size + dx;
          if (neighbor === i || !solid[neighbor]) continue;
          sum += lum[neighbor];
          count++;
        }
      }
      const contrast = count ? lum[i] - sum / count : 0;
      weights[i] = 1;
      if (Math.abs(contrast) < 8) continue;
      weights[i] += Math.min(2, Math.abs(contrast) / 16);
      const offset = i * 4;
      const boost = Math.max(-22, Math.min(22, contrast * 0.45));
      for (let c = 0; c < 3; c++) pixels[offset + c] += boost;
      adjustedLum[i] = 0.299 * pixels[offset] + 0.587 * pixels[offset + 1] + 0.114 * pixels[offset + 2];
    }
    lum.set(adjustedLum);
    return weights;
  }

  function drawIcon(bitmap, preview, { size, colors, removeBg, outline, ramp = false, detail = false, flip = false }) {
    const work = document.createElement("canvas");
    const ratio = Math.min(1, 512 / Math.max(bitmap.width, bitmap.height));
    work.width = Math.max(1, Math.round(bitmap.width * ratio));
    work.height = Math.max(1, Math.round(bitmap.height * ratio));
    const source = work.getContext("2d", { willReadFrequently: true });
    const { width, height } = work;
    source.drawImage(bitmap, 0, 0, width, height);
    const image = source.getImageData(0, 0, width, height);
    if (removeBg) removeBackground(image.data, width, height);
    const srcSolid = new Uint8Array(width * height);
    for (let i = 0; i < srcSolid.length; i++) srcSolid[i] = image.data[i * 4 + 3] >= 160;
    keepMainShapes(srcSolid, width, height, detail ? 0.01 : 0.02);
    let left = width, top = height, right = -1, bottom = -1;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const index = y * width + x;
        if (!srcSolid[index]) { image.data[index * 4 + 3] = 0; continue; }
        left = Math.min(left, x);
        top = Math.min(top, y);
        right = Math.max(right, x);
        bottom = Math.max(bottom, y);
      }
    }
    if (right < left) throw new Error("Ảnh kết quả đang trống. Hãy bỏ tách nền hoặc chọn ảnh khác.");
    const cropW = right - left + 1;
    const cropH = bottom - top + 1;
    const pad = outline ? 2 : 1;
    // Monsters: body ~3/4 of the frame height like catalog sheets; wide art is limited by width.
    const scale = ramp || detail
      ? Math.min(1, (size - pad * 2) / cropW, (size * 0.76) / cropH)
      : Math.min(1, (size - pad * 2) / Math.max(cropW, cropH));
    const w = Math.max(1, Math.round(cropW * scale));
    const h = Math.max(1, Math.round(cropH * scale));
    const small = downscale(image.data, width, height, left, top, cropW, cropH, w, h);
    const ox = Math.floor((size - w) / 2), oy = Math.floor((size - h) / 2);
    preview.width = preview.height = size;
    const ctx = preview.getContext("2d", { willReadFrequently: true });
    const icon = ctx.createImageData(size, size);
    const pixels = icon.data;
    const solid = new Uint8Array(size * size);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const s = (y * w + x) * 4;
        if (small[s + 3] < (detail ? 112 : 128)) continue;
        const index = (y + oy) * size + x + ox;
        solid[index] = 1;
        pixels.set([small[s], small[s + 1], small[s + 2], 255], index * 4);
      }
    }
    keepMainShapes(solid, size, size, detail ? 0.01 : 0.04);
    // Drop single-pixel spurs that read as noise at sprite scale.
    if (!detail) {
      for (let index = 0; index < solid.length; index++) {
        if (!solid[index]) continue;
        const x = index % size;
        const n = (x > 0 && solid[index - 1] ? 1 : 0) + (x < size - 1 && solid[index + 1] ? 1 : 0)
          + (index >= size && solid[index - size] ? 1 : 0) + (index < size * (size - 1) && solid[index + size] ? 1 : 0);
        if (n <= 1) solid[index] = 0;
      }
    }
    if (!solid.includes(1)) throw new Error("Chi tiết quá nhỏ. Hãy thử kích thước lớn hơn hoặc ảnh khác.");
    // Gentle auto-levels: dark art loses contrast once shrunk, but keep hue/saturation as drawn.
    const lum = new Float32Array(size * size);
    const hist = new Uint32Array(256);
    let total = 0;
    for (let i = 0; i < solid.length; i++) {
      if (!solid[i]) continue;
      const o = i * 4;
      lum[i] = 0.299 * pixels[o] + 0.587 * pixels[o + 1] + 0.114 * pixels[o + 2];
      hist[Math.min(255, Math.round(lum[i]))]++;
      total++;
    }
    let lo = 0, hi = 255;
    for (let acc = 0; lo < 255 && (acc += hist[lo]) < total * 0.02; lo++);
    for (let acc = 0; hi > 0 && (acc += hist[hi]) < total * 0.02; hi--);
    const span = Math.max(1, hi - lo);
    const targetLo = 24, targetHi = Math.max(hi, 200);
    for (let i = 0; i < solid.length; i++) {
      if (!solid[i]) continue;
      const o = i * 4;
      const t = Math.max(0, Math.min(1, (lum[i] - lo) / span));
      const leveled = targetLo + Math.pow(t, 0.85) * (targetHi - targetLo);
      if (detail) {
        // Lift dark features while retaining the source's color differences.
        const lift = Math.max(0, (leveled - lum[i]) * 0.55);
        for (let c = 0; c < 3; c++) pixels[o + c] += lift * (1 - pixels[o + c] / 255);
      } else {
        const gain = leveled / Math.max(1, lum[i]);
        for (let c = 0; c < 3; c++) pixels[o + c] = Math.min(255, pixels[o + c] * gain);
      }
      lum[i] = 0.299 * pixels[o] + 0.587 * pixels[o + 1] + 0.114 * pixels[o + 2];
    }
    const detailWeights = detail ? enhanceSpriteDetails(pixels, solid, lum, size) : null;
    // Catalog accents (glowing eyes, runes): vivid + bright pixels survive palette reduction untouched.
    const accentColor = ramp ? pixels.slice() : null;
    const accent = new Uint8Array(size * size);
    if (ramp) {
      const lums = [];
      for (let i = 0; i < solid.length; i++) if (solid[i]) lums.push(lum[i]);
      lums.sort((a, b) => a - b);
      const bright = lums[Math.floor(lums.length * 0.75)] || 255;
      for (let i = 0; i < solid.length; i++) {
        if (!solid[i]) continue;
        const o = i * 4;
        const mx = Math.max(pixels[o], pixels[o + 1], pixels[o + 2]), mn = Math.min(pixels[o], pixels[o + 1], pixels[o + 2]);
        if (mx > 70 && (mx - mn) / mx > 0.4 && lum[i] >= bright * 0.7) accent[i] = 1;
      }
    }
    // Small k-means palette: flat color areas read as shapes; per-channel rounding only made speckle.
    const idx = [];
    for (let i = 0; i < solid.length; i++) if (solid[i]) idx.push(i);
    idx.sort((a, b) => lum[a] - lum[b]);
    const paletteSize = detail ? (colors >= 32 ? 8 : colors >= 24 ? 14 : 20)
      : ramp ? (colors >= 32 ? 6 : colors >= 24 ? 8 : 11) : colors >= 32 ? 6 : colors >= 24 ? 9 : 14;
    const k = detail ? Math.min(paletteSize, idx.length) : paletteSize;
    const palette = [];
    for (let j = 0; j < k; j++) {
      const rank = detail && k > 1
        ? Math.round(j * (idx.length - 1) / (k - 1))
        : Math.floor((j + 0.5) * idx.length / k);
      const o = idx[rank] * 4;
      palette.push([pixels[o], pixels[o + 1], pixels[o + 2]]);
    }
    const assign = new Uint8Array(size * size);
    for (let iter = 0; iter < 8; iter++) {
      const sum = palette.map(() => [0, 0, 0, 0]);
      for (const i of idx) {
        const o = i * 4;
        let best = 0, bestD = Infinity;
        for (let j = 0; j < palette.length; j++) {
          const p = palette[j];
          const dr = pixels[o] - p[0], dg = pixels[o + 1] - p[1], db = pixels[o + 2] - p[2];
          const d = dr * dr * 0.3 + dg * dg * 0.59 + db * db * 0.11 + (dr - db) * (dr - db) * 0.15;
          if (d < bestD) { bestD = d; best = j; }
        }
        assign[i] = best;
        const s = sum[best];
        const weight = detailWeights ? detailWeights[i] : 1;
        s[0] += pixels[o] * weight; s[1] += pixels[o + 1] * weight; s[2] += pixels[o + 2] * weight; s[3] += weight;
      }
      sum.forEach((s, j) => { if (s[3]) palette[j] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]]; });
    }
    // Majority filter removes texture noise; bright accents (eyes, runes) are kept.
    const cleaned = assign.slice();
    const votes = new Uint8Array(k);
    for (let pass = 0; pass < (ramp ? 2 : 1); pass++) {
      const source = pass ? cleaned.slice() : assign;
      for (const i of idx) {
        if (detailWeights && detailWeights[i] >= 1.75) continue;
        const x = i % size;
        votes.fill(0);
        let n = 0, sumLum = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (!dx && !dy) continue;
            const nx = x + dx, j = i + dy * size + dx;
            if (nx < 0 || nx >= size || j < 0 || j >= solid.length || !solid[j]) continue;
            votes[source[j]]++;
            sumLum += lum[j];
            n++;
          }
        }
        if (n && lum[i] > (sumLum / n) * 1.6 + 20) continue;
        let top = source[i];
        for (let j = 0; j < k; j++) if (votes[j] > votes[top]) top = j;
        if (votes[top] >= 5 && votes[source[i]] <= 1) cleaned[i] = top;
      }
    }
    for (const i of idx) {
      const p = palette[cleaned[i]];
      pixels[i * 4] = Math.round(p[0]);
      pixels[i * 4 + 1] = Math.round(p[1]);
      pixels[i * 4 + 2] = Math.round(p[2]);
    }
    let outlineColor = [12, 10, 16, 255];
    if (ramp) {
      // Match the catalog monster look: one dominant hue ramp (cool shadows -> warm highlights),
      // saturated accents kept, outline is a deep tint of the body hue instead of flat black.
      const toHsl = ([r, g, b]) => {
        r /= 255; g /= 255; b /= 255;
        const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
        if (!d) return [0, 0, l];
        const s = d / (1 - Math.abs(2 * l - 1));
        const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
        return [h * 60, s, l];
      };
      const toRgb = (h, s, l) => {
        h = ((h % 360) + 360) % 360;
        const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = l - c / 2;
        const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
        return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
      };
      const counts = new Uint32Array(k);
      for (const i of idx) counts[cleaned[i]]++;
      let hx = 0, hy = 0, sw = 0;
      const hsl = palette.map(toHsl);
      hsl.forEach(([h, s], j) => {
        const wgt = counts[j] * s;
        hx += Math.cos(h * Math.PI / 180) * wgt;
        hy += Math.sin(h * Math.PI / 180) * wgt;
        sw += wgt;
      });
      const baseHue = sw > 0 ? Math.atan2(hy, hx) * 180 / Math.PI : 260;
      const order = palette.map((_, j) => j).sort((a, b) => hsl[a][2] - hsl[b][2]);
      const remapped = palette.slice();
      order.forEach((j, rank) => {
        const [h, s] = hsl[j];
        const hueGap = Math.abs(((h - baseHue + 540) % 360) - 180);
        const t = order.length > 1 ? rank / (order.length - 1) : 0.5;
        if (s > 0.45 && hueGap > 40 && counts[j] < idx.length * 0.12) {
          remapped[j] = toRgb(h, Math.min(1, s * 1.15), Math.max(0.45, Math.min(0.7, hsl[j][2])));
          return;
        }
        // Keep each color's own hue (nudged toward the body hue), spread shades from deep shadow to bright highlight.
        const gap = ((h - baseHue + 540) % 360) - 180;
        const sat = Math.min(0.75, Math.max(0.25, s * 1.2));
        remapped[j] = toRgb(baseHue + gap * 0.7 + (t - 0.5) * -24, sat, 0.15 + Math.pow(t, 1.15) * (t > 0.85 ? 0.62 : 0.5));
      });
      for (const i of idx) {
        const p = remapped[cleaned[i]];
        pixels.set([Math.round(p[0]), Math.round(p[1]), Math.round(p[2])], i * 4);
      }
      // Top-lit volume like hand-made sprites: light the upper rim, keep accents vivid.
      const lit = pixels.slice();
      for (const i of idx) {
        const o = i * 4;
        if (accent[i]) {
          for (let c = 0; c < 3; c++) pixels[o + c] = Math.min(255, accentColor[o + c] * 1.25 + 20);
          continue;
        }
        const up = i >= size ? solid[i - size] : 0;
        const up2 = i >= size * 2 ? solid[i - size * 2] : 0;
        if (!up || !up2) for (let c = 0; c < 3; c++) pixels[o + c] = Math.min(255, lit[o + c] * 1.35 + 18);
      }
      const deep = toRgb(baseHue + 18, 0.45, 0.07);
      outlineColor = [Math.round(deep[0]), Math.round(deep[1]), Math.round(deep[2]), 255];
    }
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const index = y * size + x;
        const offset = index * 4;
        if (solid[index]) {
          pixels[offset + 3] = 255;
          // Shade the lower/right rim for depth.
          if (outline && !detail && ((y < size - 1 && !solid[index + size]) || (x < size - 1 && !solid[index + 1]))) {
            for (let c = 0; c < 3; c++) pixels[offset + c] = Math.round(pixels[offset + c] * 0.78);
          }
        } else if (outline && ((x > 0 && solid[index - 1]) || (x < size - 1 && solid[index + 1])
          || (y > 0 && solid[index - size]) || (y < size - 1 && solid[index + size]))) {
          pixels.set(outlineColor, offset);
        } else {
          pixels[offset + 3] = 0;
        }
      }
    }
    ctx.putImageData(icon, 0, 0);
    if (flip) {
      const copy = document.createElement("canvas");
      copy.width = copy.height = size;
      copy.getContext("2d").drawImage(preview, 0, 0);
      ctx.clearRect(0, 0, size, size);
      ctx.save();
      ctx.scale(-1, 1);
      ctx.drawImage(copy, -size, 0);
      ctx.restore();
    }
  }

  // Same layout as catalog monster sheets: 4x4 cells of 64 px, rows idle/walk/attack/hit, facing right.
  const MONSTER_FRAME_SIZE = 64;
  const MONSTER_SHEET_ANIMATION = Object.freeze({ kind: "grid", cols: 4, rows: 4, width: 22, height: 22 });
  function buildMonsterSheet(frame, sheet) {
    const cell = frame.width;
    sheet.width = sheet.height = cell * 4;
    const ctx = sheet.getContext("2d");
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, sheet.width, sheet.height);
    const legTop = Math.round(cell * 0.62);
    // Each pose: whole-body offset (dx, dy), leg-strip shift (legs), tint overlay.
    const rows = [
      [{ dy: 0 }, { dy: -1 }, { dy: -1 }, { dy: 0 }],
      [{ dy: 0, legs: 1 }, { dy: -1, legs: 0 }, { dy: 0, legs: -1 }, { dy: -1, legs: 0 }],
      [{ dx: -2, dy: 0 }, { dx: -3, dy: -1 }, { dx: 4, dy: -1 }, { dx: 2, dy: 0 }],
      [{ dx: -2, tint: "rgba(255,255,255,0.35)" }, { dx: -3, tint: "rgba(255,60,48,0.45)" }, { dx: -1, tint: "rgba(255,60,48,0.2)" }, { dx: 0 }],
    ];
    const pose = document.createElement("canvas");
    pose.width = pose.height = cell;
    const pctx = pose.getContext("2d");
    pctx.imageSmoothingEnabled = false;
    rows.forEach((row, r) => row.forEach(({ dx = 0, dy = 0, legs = 0, tint }, c) => {
      pctx.globalCompositeOperation = "source-over";
      pctx.clearRect(0, 0, cell, cell);
      pctx.drawImage(frame, 0, 0, cell, legTop, dx, dy, cell, legTop);
      pctx.drawImage(frame, 0, legTop, cell, cell - legTop, dx + legs, legTop + dy, cell, cell - legTop);
      if (tint) {
        pctx.globalCompositeOperation = "source-atop";
        pctx.fillStyle = tint;
        pctx.fillRect(0, 0, cell, cell);
      }
      ctx.drawImage(pose, c * cell, r * cell);
    }));
    return sheet.toDataURL("image/png");
  }

  function validatePngPayloadSize(dataUrl, size, limit = 24000) {
    if (!dataUrl) return dataUrl;
    if (dataUrl.length > limit) {
      throw new Error(`Ảnh ${size}×${size} (${dataUrl.length} ký tự) vượt giới hạn 24.000 ký tự. Hãy chọn kích thước 32×32 hoặc ít màu hơn.`);
    }
    return dataUrl;
  }

  function sparkleFromForm(fields) {
    const preset = String(fields?.sparklePreset?.value || "NONE").toUpperCase();
    const color = fields?.sparkleColor?.value || "#ffd966";
    const intensity = Math.max(1, Math.min(3, Math.floor(Number(fields?.sparkleIntensity?.value || 2))));
    return { enabled: preset !== "NONE", preset, color, intensity };
  }

  async function loadBitmap(file, pngOnly) {
    if (file.size > 8 * 1024 * 1024) throw new Error("Ảnh vượt quá 8 MB.");
    const header = new Uint8Array(await file.slice(0, 8).arrayBuffer());
    const png = [137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => header[index] === byte);
    const jpeg = header[0] === 255 && header[1] === 216 && header[2] === 255;
    if (!png && (pngOnly || !jpeg)) throw new Error(pngOnly ? "Tệp phải là ảnh PNG." : "Tệp phải là ảnh PNG hoặc JPG.");
    let bitmap;
    try {
      bitmap = await createImageBitmap(file);
    } catch {
      throw new Error("Không đọc được ảnh. Hãy chọn một tệp PNG hoặc JPG khác.");
    }
    if (bitmap.width * bitmap.height > 24_000_000) {
      bitmap.close();
      throw new Error("Ảnh vượt quá 24 megapixel.");
    }
    return bitmap;
  }

  function mountImage(form, { onChange, pngOnly = false, enableSparklePreview = false, monsterStyle = false }) {
    const fields = form.elements;
    const preview = form.querySelector("canvas");
    const artStatus = form.querySelector("[data-art-status]");
    const monsterView = monsterStyle ? fields.namedItem("monsterView") : null;
    const monsterViewLabel = monsterView?.closest("label");
    const bakeCanvas = document.createElement("canvas");
    let bitmap = null;
    let bakedImg = "";
    let version = 0;
    let rafId = 0;

    function stopAnim() {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    }

    function paintPreviewFrame(nowMs = performance.now()) {
      if (monsterView && bitmap && bakedImg) {
        const wholeSheet = monsterView.value === "sheet";
        const size = wholeSheet ? bakeCanvas.width : MONSTER_FRAME_SIZE;
        preview.width = preview.height = size;
        const ctx = preview.getContext("2d");
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(bakeCanvas, 0, 0, size, size, 0, 0, size, size);
        return;
      }
      const ctx = preview.getContext("2d");
      ctx.clearRect(0, 0, preview.width, preview.height);
      if (!bakedImg || !bakeCanvas.width) return;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(bakeCanvas, 0, 0, preview.width, preview.height);
      if (enableSparklePreview && typeof ItemFX !== "undefined" && fields?.sparklePreset) {
        const sparkle = sparkleFromForm(fields);
        const rarity = fields?.rarity?.value || "NORMAL";
        const linhCan = fields?.linhCan?.value || "COMMON";
        ItemFX.drawSparkleOverlayCanvas(
          ctx,
          0,
          0,
          preview.width,
          { rarity, linhCan, sparkle, hasLuck: Boolean(fields?.hasLuck?.checked) },
          nowMs,
          { forceAnimate: true },
        );
      }
    }

    let hiddenObserver = null;
    function watchVisibility() {
      if (hiddenObserver || typeof MutationObserver === "undefined") return;
      const hiddenHost = form.closest("[hidden]")?.parentElement || form.parentElement;
      if (!hiddenHost) return;
      hiddenObserver = new MutationObserver(() => {
        if (!form.isConnected) {
          hiddenObserver.disconnect();
          hiddenObserver = null;
          return;
        }
        if (form.closest("[hidden]")) {
          stopAnim();
        } else {
          syncAnimLoop();
        }
      });
      hiddenObserver.observe(hiddenHost, { attributes: true, subtree: true, attributeFilter: ["hidden", "class", "style"] });
    }

    function syncAnimLoop() {
      stopAnim();
      if (!enableSparklePreview || !bakedImg || typeof ItemFX === "undefined" || !fields?.sparklePreset) return;
      const sparkle = sparkleFromForm(fields);
      if (!sparkle.enabled) return;
      watchVisibility();
      if (!form.isConnected || form.closest("[hidden]")) return;
      const tick = (nowMs) => {
        if (!form.isConnected || form.closest("[hidden]")) {
          rafId = 0;
          return;
        }
        paintPreviewFrame(nowMs);
        rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);
    }

    function refreshPreview() {
      stopAnim();
      bakedImg = "";
      preview.getContext("2d").clearRect(0, 0, preview.width, preview.height);
      if (bitmap) {
        try {
          const size = monsterStyle ? MONSTER_FRAME_SIZE : Number(fields.size.value);
          const target = monsterStyle ? document.createElement("canvas") : bakeCanvas;
          const catalogStyle = monsterStyle && fields.namedItem("monsterArtStyle")?.value === "catalog";
          drawIcon(bitmap, target, {
            size, colors: Number(fields.colors.value), removeBg: fields.removeBg.checked, outline: fields.outline.checked,
            ramp: catalogStyle, detail: monsterStyle && !catalogStyle, flip: monsterStyle && Boolean(fields.faceRight?.checked),
          });
          bakedImg = monsterStyle
            ? validatePngPayloadSize(buildMonsterSheet(target, bakeCanvas), 256, 220000)
            : validatePngPayloadSize(target.toDataURL("image/png"), size);
          preview.width = preview.height = monsterStyle ? 256 : enableSparklePreview ? Math.max(96, size * 2) : size;
          paintPreviewFrame(performance.now());
          const sparkleLabel = enableSparklePreview && fields?.sparklePreset?.value !== "NONE"
            ? ` · lấp lánh 2D (${fields.sparklePreset.value})`
            : "";
          artStatus.textContent = monsterStyle ? `Sheet 4×4 (đứng/đi/đánh/bị đánh) · 256 × 256 px, khung ${size} px (${Math.round(bakedImg.length / 1024)} KB)` : `${pngOnly ? "Sprite" : "Icon"} PNG · ${size} × ${size} px (${Math.round(bakedImg.length / 1024)} KB)${sparkleLabel}`;
          syncAnimLoop();
        } catch (error) {
          bakedImg = "";
          preview.getContext("2d").clearRect(0, 0, preview.width, preview.height);
          artStatus.textContent = error.message;
        }
      }
      if (monsterViewLabel) monsterViewLabel.hidden = !bakedImg;
      onChange(bakedImg);
    }

    fields.source.addEventListener("change", async () => {
      const request = ++version;
      bitmap?.close();
      bitmap = null;
      refreshPreview();
      const file = fields.source.files[0];
      artStatus.textContent = file ? "Đang đọc ảnh…" : "Chọn ảnh để xem trước icon.";
      if (!file) return;
      try {
        const decoded = await loadBitmap(file, pngOnly);
        if (request !== version) return decoded.close();
        bitmap = decoded;
        refreshPreview();
      } catch (error) {
        if (request === version) artStatus.textContent = error.message;
      }
    });
    for (const key of ["size", "colors", "removeBg", "outline", "faceRight", "monsterArtStyle"]) {
      fields.namedItem(key)?.addEventListener("change", () => {
        if (bitmap || !monsterStyle) refreshPreview();
      });
    }
    monsterView?.addEventListener("change", () => paintPreviewFrame());
    if (enableSparklePreview) {
      for (const key of ["sparklePreset", "sparkleColor", "sparkleIntensity", "rarity", "linhCan", "hasLuck"]) {
        fields.namedItem(key)?.addEventListener("change", () => {
          paintPreviewFrame(performance.now());
          syncAnimLoop();
        });
      }
    }
    function resetImage() {
      version += 1;
      stopAnim();
      bitmap?.close();
      bitmap = null;
      fields.source.value = "";
      artStatus.textContent = "Chọn ảnh để xem trước icon.";
      refreshPreview();
    }
    resetImage.setExisting = function setExistingImage(url) {
      const request = ++version;
      stopAnim();
      bitmap?.close();
      bitmap = null;
      fields.source.value = "";
      bakedImg = url || "";
      if (monsterViewLabel) monsterViewLabel.hidden = true;
      if (!bakedImg) {
        bakeCanvas.width = 0;
        bakeCanvas.height = 0;
        preview.getContext("2d").clearRect(0, 0, preview.width, preview.height);
        artStatus.textContent = "Chưa có ảnh PNG (đang dùng icon chữ). Chọn ảnh mới nếu muốn thay.";
        onChange("");
        return;
      }
      artStatus.textContent = "Đang dùng ảnh hiện tại. Chọn ảnh nguồn mới nếu muốn thay.";
      onChange(bakedImg);
      const previewSrc = /^(?:\.\/|\/)?assets\//i.test(bakedImg)
        ? "/" + bakedImg.replace(/^(?:\.\/|\/)/, "")
        : bakedImg;
      if (typeof Image === "function") {
        const existing = new Image();
        existing.onload = () => {
          if (request !== version) return;
          const size = existing.width || 48;
          bakeCanvas.width = size;
          bakeCanvas.height = existing.height || size;
          bakeCanvas.getContext("2d").drawImage(existing, 0, 0);
          preview.width = preview.height = enableSparklePreview ? Math.max(96, size * 2) : size;
          paintPreviewFrame(performance.now());
          syncAnimLoop();
        };
        existing.src = previewSrc;
      }
    };
    return resetImage;
  }

  function mount({ form, saveItem, openItems }) {
    const fields = form.elements;
    const saveStatus = form.querySelector("#item-save-status");
    const save = form.querySelector("[type=submit]");
    const list = form.querySelector("#item-studio-list");
    const modeBanner = form.querySelector("#item-studio-mode-banner");
    const modeLabel = form.querySelector("#item-studio-mode-label");
    const resetModeBtn = form.querySelector("#item-studio-new-mode");
    const typeGroups = form.querySelectorAll("[data-item-type]");
    let img = "";
    let saving = false;
    let saved = false;
    let customCode = false;
    let editingId = null;
    let editingRecord = null;
    const value = (key) => fields.namedItem(key)?.value ?? "";
    const number = (key) => Number(value(key) || 0);
    const updateButton = () => {
      save.disabled = saving || saved || (!img && !editingId);
      save.textContent = editingId ? "Lưu thay đổi vật phẩm" : "Lưu vào kho vật phẩm";
      if (modeBanner) modeBanner.hidden = !editingId;
      if (modeLabel && editingId) modeLabel.textContent = `Đang chỉnh sửa: ${editingRecord?.tenDo || editingRecord?.name || editingId}`;
    };
    const imageControl = mountImage(form, { onChange: (url) => { img = url; updateButton(); }, enableSparklePreview: true });

    function syncTypeGroups() {
      const currentType = value("type");
      for (const group of typeGroups) {
        group.hidden = group.disabled = group.dataset.itemType !== currentType;
      }
      if (fields.weaponKind) {
        const isWeapon = currentType === "EQUIPMENT" && value("slot") === "weapon";
        fields.weaponKind.disabled = !isWeapon;
      }
    }
    syncTypeGroups();

    function setField(key, val) {
      const el = fields.namedItem(key);
      if (!el) return;
      if (el.type === "checkbox") el.checked = Boolean(val);
      else if (el.dataset?.realm && globalThis.AdminNames?.setRealm) globalThis.AdminNames.setRealm(el, val);
      else el.value = val ?? "";
    }

    function loadRecord(record) {
      if (!record || typeof record !== "object") return;
      const id = String(record.id || record.maDo || "").trim();
      if (!id) return;
      editingId = id;
      editingRecord = { ...record };
      saved = false;
      customCode = true;
      if (fields.source) fields.source.required = false;
      setField("itemName", record.tenDo || record.name || "");
      setField("code", id);
      if (fields.code) fields.code.readOnly = true;
      setField("type", String(record.type || record.loai || "MATERIAL").toUpperCase());
      setField("rarity", String(record.rarity || "NORMAL").toUpperCase());
      setField("requiredRealmStt", record.requiredRealmStt ?? 1);
      setField("itemLevel", record.itemLevel ?? 10);
      setField("linhCan", record.linhCan || "");
      setField("currency", String(record.currency || "XU").toUpperCase());
      setField("shopCategory", record.shopCategory || "");
      setField("shopTab", record.shopTab || "");
      setField("giaMua", record.giaMua ?? 0);
      setField("giaBan", record.giaBan ?? 0);
      setField("hasLuck", Boolean(record.hasLuck));
      setField("moTa", record.moTa || "");
      const sparkle = record.sparkle || {};
      setField("sparklePreset", record.sparkle
        ? (sparkle.preset || (sparkle.enabled === false ? "NONE" : "SHIMMER"))
        : "NONE");
      setField("sparkleColor", /^#[0-9a-f]{6}$/i.test(sparkle.color || "") ? sparkle.color : "#ffd966");
      setField("sparkleIntensity", String(sparkle.intensity || 2));
      const stats = record.stats || {};
      setField("slot", record.slot || "weapon");
      setField("weaponKind", String(record.weaponKind || "sword").toLowerCase());
      for (const statKey of ["pAtk", "mAtk", "pDef", "mDef", "maxHp", "maxMp", "spd", "crit", "str", "agi", "vit", "ene"]) {
        setField(statKey, stats[statKey] ?? (statKey === "maxHp" ? stats.maxHP ?? 0 : statKey === "maxMp" ? stats.maxMP ?? 0 : 0));
      }
      setField("gemTier", record.gemTier || "BLESS");
      setField("healHp", record.healHp ?? 0);
      setField("healMp", record.healMp ?? 0);
      setField("giaTriTuVi", record.giaTriTuVi ?? 120);
      setField("elemTuVi", record.giaTriTuVi ?? 80);
      setField("tuViLinhCanVal", record.tuViLinhCanVal ?? 120);
      setField("bagSlots", record.bagSlots ?? 6);
      setField("xuAmount", record.xuAmount ?? 1000);
      setField("realmCode", record.realmCode || "KHI_DONG");
      setField("quality", record.quality || "HA_PHAM");
      setField("qualityLabel", record.qualityLabel || "Hạ phẩm");
      setField("breakthroughRate", record.breakthroughRate ?? 0.7);
      syncTypeGroups();
      imageControl.setExisting(record.img || "");
      saveStatus.textContent = "";
      if (list) list.hidden = false;
      updateButton();
    }

    function resetToCreate() {
      editingId = null;
      editingRecord = null;
      saved = false;
      customCode = false;
      form.reset();
      setField("shopCategory", "");
      setField("shopTab", "");
      if (fields.code) fields.code.readOnly = false;
      if (fields.source) fields.source.required = true;
      syncTypeGroups();
      imageControl();
      saveStatus.textContent = "";
      if (list) list.hidden = false;
      updateButton();
    }

    resetModeBtn?.addEventListener("click", resetToCreate);
    if (typeof document !== "undefined" && typeof document.getElementById === "function") {
      document.getElementById("item-studio-back-top")?.addEventListener("click", () => openItems?.());
      document.getElementById("item-studio-back-banner")?.addEventListener("click", () => openItems?.());
    }
    list?.addEventListener("click", () => openItems?.());
    fields.type.addEventListener("change", syncTypeGroups);
    fields.slot?.addEventListener("change", syncTypeGroups);
    fields.shopTab?.addEventListener?.("change", () => {
      if (value("shopTab") === "PREMIUM") {
        setField("currency", "LINH_THACH");
        if (number("giaBan") > 0) setField("giaBan", 0);
      }
    });
    fields.code.addEventListener("input", () => { customCode = Boolean(value("code")); });
    fields.itemName.addEventListener("input", () => {
      if (customCode || editingId) return;
      fields.code.value = value("itemName").toUpperCase().replace(/Đ/g, "D")
        .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 64);
    });
    function markEdited() {
      if (saving) return;
      saved = false;
      list.hidden = true;
      saveStatus.textContent = "";
      updateButton();
    }
    form.addEventListener("input", markEdited);
    form.addEventListener("change", markEdited);
    list.addEventListener("click", openItems);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (saving || saved || (!img && !editingId) || !form.reportValidity()) return;
      const id = editingId || value("code").trim();
      const name = value("itemName").trim();
      const type = value("type");
      if (!name) {
        saveStatus.textContent = "Hãy nhập tên vật phẩm.";
        fields.itemName.focus();
        return;
      }
      const sparkle = sparkleFromForm(fields);
      const record = {
        id,
        maDo: id,
        name,
        tenDo: name,
        loai: type,
        type,
        icon: editingRecord?.icon || "◇",
        rarity: value("rarity") || "NORMAL",
        requiredRealmStt: Math.max(1, number("requiredRealmStt") || 1),
        itemLevel: Math.max(1, number("itemLevel") || 10),
        currency: value("currency") || "XU",
        hasLuck: Boolean(fields.hasLuck?.checked),
        sparkle,
        moTa: value("moTa").trim(),
        giaMua: number("giaMua"),
        giaBan: number("giaBan"),
      };
      if (img) record.img = img;
      const linhCan = value("linhCan").trim();
      if (linhCan) record.linhCan = linhCan;
      const shopCategory = value("shopCategory").trim();
      if (shopCategory) record.shopCategory = shopCategory;
      const shopTab = value("shopTab").trim();
      if (shopTab) record.shopTab = shopTab;
      if (record.giaMua > 0 && record.giaBan > record.giaMua) {
        saveStatus.textContent = "Giá bán lại phải nhỏ hơn hoặc bằng giá mua.";
        fields.giaBan.focus();
        return;
      }
      if (type === "EQUIPMENT") {
        record.slot = value("slot") || "weapon";
        if (record.slot === "weapon" && value("weaponKind")) {
          record.weaponKind = value("weaponKind");
        }
        record.stats = {
          pAtk: number("pAtk"),
          mAtk: number("mAtk"),
          pDef: number("pDef"),
          mDef: number("mDef"),
          maxHp: number("maxHp"),
          maxMp: number("maxMp"),
          spd: number("spd"),
          crit: Math.round(number("crit") * 10000) / 10000,
          str: number("str"),
          agi: number("agi"),
          vit: number("vit"),
          ene: number("ene"),
        };
      } else if (type === "ENHANCE_GEM") {
        record.gemTier = value("gemTier") || "BLESS";
      } else if (type === "PROTECT_CHARM") {
        record.gemTier = "PROTECT";
      } else if (type === "POTION") {
        record.healHp = number("healHp");
        record.healMp = number("healMp");
        if (!record.healHp && !record.healMp) {
          saveStatus.textContent = "Thuốc cần hồi ít nhất 1 HP hoặc 1 MP.";
          fields.healHp.focus();
          return;
        }
      } else if (type === "STONE") {
        record.giaTriTuVi = number("giaTriTuVi");
      } else if (type === "ELEMSTONE") {
        record.giaTriTuVi = number("elemTuVi");
      } else if (type === "LINDAN") {
        record.tuViLinhCanVal = number("tuViLinhCanVal");
      } else if (type === "BAG_EXPAND") {
        record.bagSlots = Math.max(1, number("bagSlots") || 6);
      } else if (type === "EXCHANGE_XU") {
        record.xuAmount = Math.max(1, number("xuAmount") || 1000);
      } else if (type === "BREAKTHROUGH_PILL") {
        record.realmCode = value("realmCode").trim() || "KHI_DONG";
        record.quality = value("quality") || "HA";
        if (value("qualityLabel").trim()) record.qualityLabel = value("qualityLabel").trim();
        record.breakthroughRate = Math.max(0.01, Math.min(1, number("breakthroughRate") || 0.55));
      }
      saving = true;
      const controls = [...form.querySelectorAll("input, select, textarea")].filter((control) => !control.disabled);
      controls.forEach((control) => { control.disabled = true; });
      updateButton();
      saveStatus.textContent = editingId ? "Đang cập nhật vật phẩm…" : "Đang lưu vật phẩm…";
      try {
        await saveItem(record, editingId);
        saved = true;
        saveStatus.textContent = editingId
          ? `Đã cập nhật ${name} (${id}) vào kho vật phẩm MySQL.`
          : `Đã lưu ${name} (${id}) vào kho vật phẩm MySQL.`;
        if (typeof window !== "undefined" && typeof window.showToast === "function") {
          window.showToast(editingId ? `Đã cập nhật vật phẩm ${name} (${id}) vào MySQL!` : `Đã lưu vật phẩm mới ${name} (${id}) vào MySQL!`, "success");
        }
        list.hidden = false;
      } catch (error) {
        saveStatus.textContent = error.message || "Không lưu được vật phẩm.";
        if (typeof window !== "undefined" && typeof window.showToast === "function") {
          window.showToast(error.message || "Không lưu được vật phẩm.", "error");
        }
      } finally {
        controls.forEach((control) => { control.disabled = false; });
        if (fields.code) fields.code.readOnly = Boolean(editingId);
        syncTypeGroups();
        saving = false;
        updateButton();
      }
    });

    return { loadRecord, resetToCreate, isEditing: () => Boolean(editingId) };
  }

  return { mount, mountImage, sparkleFromForm, validatePngPayloadSize, MONSTER_SHEET_ANIMATION };
})();
