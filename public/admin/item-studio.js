"use strict";

const ItemStudio = (() => {
  const MONSTER_FRAME_SIZE = 128;
  const MONSTER_SHEET_ANIMATION = Object.freeze({ kind: "grid", cols: 4, rows: 4, width: 22, height: 22 });
  const BAYER_2X2 = [0, 2, 3, 1];

  function collectBorderProfile(pixels, width, height) {
    const borderIndices = [];
    const stepX = Math.max(1, Math.floor(width / 16));
    const stepY = Math.max(1, Math.floor(height / 16));
    for (let x = 0; x < width; x += stepX) {
      borderIndices.push(x, (height - 1) * width + x);
    }
    for (let y = 0; y < height; y += stepY) {
      borderIndices.push(y * width, y * width + width - 1);
    }
    let transparentCount = 0;
    const samples = [];
    for (const idx of borderIndices) {
      const o = idx * 4;
      if (pixels[o + 3] < 128) transparentCount++;
      else samples.push([pixels[o], pixels[o + 1], pixels[o + 2]]);
    }
    if (!samples.length || transparentCount / borderIndices.length >= 0.2) {
      return { alreadyTransparent: true, colors: [], isLightBg: false, bgColor: [255, 255, 255] };
    }
    // Cluster up to 4 representative border tones (handles vignette/gradient studio backdrops).
    const buckets = [];
    for (const c of samples) {
      let found = false;
      for (const b of buckets) {
        if (Math.max(Math.abs(c[0] - b.r), Math.abs(c[1] - b.g), Math.abs(c[2] - b.b)) <= 22) {
          b.r = (b.r * b.n + c[0]) / (b.n + 1);
          b.g = (b.g * b.n + c[1]) / (b.n + 1);
          b.b = (b.b * b.n + c[2]) / (b.n + 1);
          b.n++;
          found = true;
          break;
        }
      }
      if (!found && buckets.length < 6) buckets.push({ r: c[0], g: c[1], b: c[2], n: 1 });
    }
    buckets.sort((a, b) => b.n - a.n);
    const colors = buckets.slice(0, 4).map((b) => [Math.round(b.r), Math.round(b.g), Math.round(b.b)]);
    const main = colors[0] || [255, 255, 255];
    const minC = Math.min(main[0], main[1], main[2]);
    const maxC = Math.max(main[0], main[1], main[2]);
    return {
      alreadyTransparent: false,
      colors,
      bgColor: main,
      isLightBg: minC >= 200 && maxC - minC <= 32,
    };
  }

  function colorDistMax(r, g, b, palette) {
    let best = Infinity;
    for (let i = 0; i < palette.length; i++) {
      const c = palette[i];
      const maxDiff = Math.max(Math.abs(c[0] - r), Math.abs(c[1] - g), Math.abs(c[2] - b));
      const avgDiff = (Math.abs(c[0] - r) + Math.abs(c[1] - g) + Math.abs(c[2] - b)) / 3;
      const d = maxDiff * 0.72 + avgDiff * 0.28;
      if (d < best) best = d;
    }
    return best;
  }

  // De-fringe semi-transparent boundary pixels against the backdrop so white/gray halos vanish cleanly.
  function despillBoundary(pixels, cleared, width, height, bgColor, isLightBg) {
    const [bgr, bgg, bgb] = bgColor;
    for (let idx = 0; idx < width * height; idx++) {
      if (cleared[idx]) continue;
      const x = idx % width;
      const y = (idx - x) / width;
      const touchesCleared = (x > 0 && cleared[idx - 1]) || (x < width - 1 && cleared[idx + 1])
        || (y > 0 && cleared[idx - width]) || (y < height - 1 && cleared[idx + width]);
      if (!touchesCleared) continue;
      const o = idx * 4;
      const a = pixels[o + 3];
      if (a <= 0) continue;
      if (a < 245) {
        const an = Math.max(0.26, a / 255);
        for (let c = 0; c < 3; c++) {
          const bg = bgColor[c];
          pixels[o + c] = Math.max(0, Math.min(255, Math.round((pixels[o + c] - (1 - an) * bg) / an)));
        }
      } else if (isLightBg) {
        const r = pixels[o], g = pixels[o + 1], b = pixels[o + 2];
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        const chroma = Math.max(r, g, b) - Math.min(r, g, b);
        if (lum > 188 && chroma < 34) {
          pixels[o + 3] = Math.round(a * Math.max(0.15, (235 - lum) / 55));
        } else {
          // Subtle backdrop subtraction on opaque border fur/chain AA pixels.
          pixels[o] = Math.max(0, Math.round(r - (bgr * 0.12)));
          pixels[o + 1] = Math.max(0, Math.round(g - (bgg * 0.12)));
          pixels[o + 2] = Math.max(0, Math.round(b - (bgb * 0.12)));
        }
      }
    }
  }

  function removeBackground(pixels, width, height, { tolerance = 46, removeHoles = true } = {}) {
    const profile = collectBorderProfile(pixels, width, height);
    if (profile.alreadyTransparent) return;
    const { colors, isLightBg, bgColor } = profile;
    const total = width * height;
    const tol = Math.max(16, Math.min(90, Number(tolerance) || 46));
    const hardCut = tol * 0.78;
    const softCut = tol * 1.48;
    const visited = new Uint8Array(total);
    const cleared = new Uint8Array(total);
    const queue = new Int32Array(total);
    let head = 0, tail = 0;

    const tryBorderVisit = (index) => {
      if (visited[index]) return;
      visited[index] = 1;
      const o = index * 4;
      const r = pixels[o], g = pixels[o + 1], b = pixels[o + 2];
      const d = colorDistMax(r, g, b, colors);
      const chroma = Math.max(r, g, b) - Math.min(r, g, b);
      // Treat pale desaturated white-blue outer lightning glow gently; clear neutral backdrop reliably.
      if (d > softCut || (isLightBg && chroma > tol * 0.9 && d > hardCut)) return;
      if (d <= hardCut) {
        pixels[o + 3] = 0;
        cleared[index] = 1;
      } else {
        const keepRatio = (d - hardCut) / Math.max(1, softCut - hardCut);
        pixels[o + 3] = Math.round(pixels[o + 3] * keepRatio * keepRatio);
        if (pixels[o + 3] < 48) {
          pixels[o + 3] = 0;
          cleared[index] = 1;
        }
      }
      queue[tail++] = index;
    };

    for (let x = 0; x < width; x++) {
      tryBorderVisit(x);
      tryBorderVisit((height - 1) * width + x);
    }
    for (let y = 0; y < height; y++) {
      tryBorderVisit(y * width);
      tryBorderVisit(y * width + width - 1);
    }
    while (head < tail) {
      const index = queue[head++];
      const x = index % width;
      if (x > 0) tryBorderVisit(index - 1);
      if (x < width - 1) tryBorderVisit(index + 1);
      if (index >= width) tryBorderVisit(index - width);
      if (index < total - width) tryBorderVisit(index + width);
    }

    // Pass 2: remove enclosed interior backdrop pockets (between chains, legs, mane, horns)
    // without touching tiny bright teeth/eyes glints inside the face.
    if (removeHoles) {
      const holeVisited = new Uint8Array(total);
      const stack = new Int32Array(total);
      const component = new Int32Array(total);
      const holeCut = tol * 0.72;
      const minPocketArea = Math.max(28, Math.round(total * 0.00022));
      for (let start = 0; start < total; start++) {
        if (cleared[start] || holeVisited[start] || pixels[start * 4 + 3] < 40) continue;
        const so = start * 4;
        const sr = pixels[so], sg = pixels[so + 1], sb = pixels[so + 2];
        const schroma = Math.max(sr, sg, sb) - Math.min(sr, sg, sb);
        if (colorDistMax(sr, sg, sb, colors) > holeCut || (isLightBg && schroma > 26)) continue;
        let sp = 0, cp = 0;
        let touchesSoftHalo = false;
        holeVisited[start] = 1;
        stack[sp++] = start;
        while (sp > 0) {
          const cur = stack[--sp];
          component[cp++] = cur;
          const x = cur % width;
          const nbs = [
            x > 0 ? cur - 1 : -1,
            x < width - 1 ? cur + 1 : -1,
            cur >= width ? cur - width : -1,
            cur < total - width ? cur + width : -1,
          ];
          for (let ni = 0; ni < 4; ni++) {
            const nb = nbs[ni];
            if (nb < 0) continue;
            if (pixels[nb * 4 + 3] > 0 && pixels[nb * 4 + 3] < 160 && !cleared[nb]) touchesSoftHalo = true;
            if (cleared[nb] || holeVisited[nb]) continue;
            const no = nb * 4;
            const nr = pixels[no], ng = pixels[no + 1], nbCol = pixels[no + 2];
            const nChroma = Math.max(nr, ng, nbCol) - Math.min(nr, ng, nbCol);
            if (colorDistMax(nr, ng, nbCol, colors) <= holeCut && (!isLightBg || nChroma <= 26)) {
              holeVisited[nb] = 1;
              stack[sp++] = nb;
            }
          }
        }
        if (cp >= minPocketArea || touchesSoftHalo) {
          for (let i = 0; i < cp; i++) {
            const idx = component[i];
            pixels[idx * 4 + 3] = 0;
            cleared[idx] = 1;
          }
        }
      }
    }

    despillBoundary(pixels, cleared, width, height, bgColor, isLightBg);
  }

  // Keep connected shapes >= minRatio of the largest component, optionally keeping near-body parts within maxGap.
  function keepMainShapes(solid, width, height, minRatio, { keepNearbyRatio = 0 } = {}) {
    const label = new Int32Array(width * height).fill(-1);
    const sizes = [];
    const bounds = [];
    const stack = [];
    for (let start = 0; start < solid.length; start++) {
      if (!solid[start] || label[start] >= 0) continue;
      const id = sizes.length;
      let count = 0;
      let minX = width, minY = height, maxX = -1, maxY = -1;
      label[start] = id;
      stack.push(start);
      while (stack.length) {
        const index = stack.pop();
        count++;
        const x = index % width;
        const y = (index - x) / width;
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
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
      bounds.push({ minX, minY, maxX, maxY });
    }
    let largestIdx = 0;
    for (let i = 1; i < sizes.length; i++) {
      if (sizes[i] > sizes[largestIdx]) largestIdx = i;
    }
    const largest = sizes[largestIdx] || 0;
    const mainBox = bounds[largestIdx];
    const padX = mainBox ? Math.round((mainBox.maxX - mainBox.minX + 1) * 0.14) : 0;
    const padY = mainBox ? Math.round((mainBox.maxY - mainBox.minY + 1) * 0.14) : 0;
    const kept = new Uint8Array(sizes.length);
    for (let id = 0; id < sizes.length; id++) {
      if (sizes[id] >= largest * minRatio) {
        kept[id] = 1;
      } else if (keepNearbyRatio > 0 && mainBox && sizes[id] >= largest * keepNearbyRatio) {
        const b = bounds[id];
        if (b.maxX >= mainBox.minX - padX && b.minX <= mainBox.maxX + padX
            && b.maxY >= mainBox.minY - padY && b.minY <= mainBox.maxY + padY) {
          kept[id] = 1;
        }
      }
    }
    for (let i = 0; i < solid.length; i++) {
      if (solid[i] && !kept[label[i]]) solid[i] = 0;
    }
  }

  // Compute fast local luminance and high-frequency contrast saliency over the opaque region.
  function computeSourceSaliency(src, sw, sh) {
    const n = sw * sh;
    const lum = new Float32Array(n);
    const chroma = new Float32Array(n);
    const localDiff = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const o = i * 4;
      if (src[o + 3] < 48) { lum[i] = -1; continue; }
      const r = src[o], g = src[o + 1], b = src[o + 2];
      lum[i] = 0.299 * r + 0.587 * g + 0.114 * b;
      chroma[i] = Math.max(r, g, b) - Math.min(r, g, b);
    }
    const radius = Math.max(2, Math.round(Math.min(sw, sh) * 0.012));
    for (let y = 0; y < sh; y++) {
      for (let x = 0; x < sw; x++) {
        const idx = y * sw + x;
        if (lum[idx] < 0) continue;
        let sum = 0, cnt = 0;
        const y0 = Math.max(0, y - radius), y1 = Math.min(sh - 1, y + radius);
        const x0 = Math.max(0, x - radius), x1 = Math.min(sw - 1, x + radius);
        // Sample sparse 3x3 taps inside radius for O(1) fast edge & eye contrast detection.
        for (let yy = y0; yy <= y1; yy += Math.max(1, radius)) {
          for (let xx = x0; xx <= x1; xx += Math.max(1, radius)) {
            const l = lum[yy * sw + xx];
            if (l >= 0) { sum += l; cnt++; }
          }
        }
        localDiff[idx] = cnt ? lum[idx] - sum / cnt : 0;
      }
    }
    return { lum, chroma, localDiff };
  }

  // Saliency-aware pixel downscaler: preserves glowing eyes, fangs, horns, chains, and crisp dark crevices.
  function downscale(src, sw, sh, left, top, cropW, cropH, w, h, { featurePreserve = 0.72, faceBoost = true, saliency = null } = {}) {
    const out = new Float32Array(w * h * 4);
    const fx = cropW / w, fy = cropH / h;
    const maps = featurePreserve > 0 ? (saliency || computeSourceSaliency(src, sw, sh)) : null;

    for (let y = 0; y < h; y++) {
      const y0 = top + Math.floor(y * fy), y1 = Math.max(y0 + 1, top + Math.floor((y + 1) * fy));
      const inHeadZone = faceBoost && y < h * 0.56;
      const inHornTipZone = faceBoost && y < h * 0.34;
      for (let x = 0; x < w; x++) {
        const x0 = left + Math.floor(x * fx), x1 = Math.max(x0 + 1, left + Math.floor((x + 1) * fx));
        let rSum = 0, gSum = 0, bSum = 0, aSum = 0, n = 0, solidCount = 0;
        let hiR = 0, hiG = 0, hiB = 0, hiW = 0, hiCount = 0;
        let dkR = 0, dkG = 0, dkB = 0, dkW = 0, dkCount = 0;

        for (let yy = y0; yy < y1 && yy < sh; yy++) {
          for (let xx = x0; xx < x1 && xx < sw; xx++) {
            const idx = yy * sw + xx;
            const o = idx * 4;
            const al = src[o + 3];
            n++;
            aSum += al;
            if (al < 32) continue;
            solidCount++;
            const r = src[o], g = src[o + 1], b = src[o + 2];
            rSum += r * al; gSum += g * al; bSum += b * al;

            if (maps) {
              const diff = maps.localDiff[idx];
              const chr = maps.chroma[idx];
              const lum = maps.lum[idx];
              // Only pull genuinely glowing eyes/gems/lightning or bright white teeth/fangs; keep fur texture smooth.
              const isBrightFeature = inHeadZone
                ? ((chr > 46 && lum > 105) || (lum > 202 && diff > 24))
                : ((chr > 58 && lum > 115) || (lum > 215 && diff > 28));
              const isDarkCrevice = inHeadZone
                ? (lum < 26 && diff < -22)
                : (lum < 22 && diff < -26);
              if (isBrightFeature) {
                const wHi = (al / 255) * (1 + Math.max(0, diff) * 0.08 + chr * 0.04 + (lum > 205 ? 1.5 : 0));
                hiR += r * wHi; hiG += g * wHi; hiB += b * wHi; hiW += wHi;
                hiCount++;
              } else if (isDarkCrevice) {
                const wDk = (al / 255) * (1 + Math.max(0, -diff) * 0.05);
                dkR += r * wDk; dkG += g * wDk; dkB += b * wDk; dkW += wDk;
                dkCount++;
              }
            }
          }
        }
        const outOff = (y * w + x) * 4;
        if (aSum > 0) {
          let r = rSum / aSum, g = gSum / aSum, b = bSum / aSum;
          if (maps && solidCount > 0 && featurePreserve > 0) {
            const hiRatio = hiCount / solidCount;
            const dkRatio = dkCount / solidCount;
            const minHiRatio = inHeadZone ? 0.025 : 0.08;
            const minDkRatio = inHeadZone ? 0.16 : 0.24;
            if (hiW > 0 && hiRatio >= minHiRatio && (hiRatio <= 0.72 || hiCount >= 1)) {
              const basePull = inHeadZone ? 0.56 : 0.38;
              const pull = Math.min(inHeadZone ? 0.88 : 0.78, featurePreserve * (basePull + hiRatio * 0.55));
              r = r * (1 - pull) + (hiR / hiW) * pull;
              g = g * (1 - pull) + (hiG / hiW) * pull;
              b = b * (1 - pull) + (hiB / hiW) * pull;
            } else if (dkW > 0 && dkRatio >= minDkRatio && dkRatio < 0.78) {
              const pull = Math.min(0.42, featurePreserve * (0.22 + dkRatio * 0.25));
              r = r * (1 - pull) + (dkR / dkW) * pull;
              g = g * (1 - pull) + (dkG / dkW) * pull;
              b = b * (1 - pull) + (dkB / dkW) * pull;
            }
          }
          out[outOff] = r; out[outOff + 1] = g; out[outOff + 2] = b;
        }
        let alphaOut = n ? aSum / n : 0;
        // Preserve slender pointed horn tips and spiky crests in upper silhouette from erosion.
        if (inHornTipZone && n > 0 && solidCount / n >= 0.22 && alphaOut >= 62) {
          alphaOut = Math.max(alphaOut, 128);
        }
        out[outOff + 3] = alphaOut;
      }
    }
    return out;
  }

  // Local clarity pass for eyes, fangs, mouth, and horn ridges without turning dark fur into static.
  function enhanceFaceAndHorns(pixels, solid, lum, size, { oy, h, strength = 1 }) {
    const headBottom = Math.min(size - 1, Math.round(oy + h * 0.54));
    const copyLum = lum.slice();
    const boostCap = Math.round(24 * Math.min(1.4, strength));
    for (let y = oy; y <= headBottom; y++) {
      for (let x = 0; x < size; x++) {
        const i = y * size + x;
        if (!solid[i]) continue;
        let sum = 0, cnt = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const ny = y + dy;
          if (ny < 0 || ny >= size) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx;
            if ((dx === 0 && dy === 0) || nx < 0 || nx >= size) continue;
            const nb = ny * size + nx;
            if (solid[nb]) { sum += copyLum[nb]; cnt++; }
          }
        }
        if (!cnt) continue;
        const avgN = sum / cnt;
        const diff = copyLum[i] - avgN;
        const o = i * 4;
        const mx = Math.max(pixels[o], pixels[o + 1], pixels[o + 2]);
        const mn = Math.min(pixels[o], pixels[o + 1], pixels[o + 2]);
        const sat = mx > 0 ? (mx - mn) / mx : 0;
        if ((sat > 0.35 && copyLum[i] > 115) || (copyLum[i] > 175 && diff > 24)) {
          const lift = Math.min(boostCap, Math.round(Math.max(8, diff * 0.45) * strength));
          for (let c = 0; c < 3; c++) pixels[o + c] = Math.min(255, pixels[o + c] + lift);
          lum[i] = 0.299 * pixels[o] + 0.587 * pixels[o + 1] + 0.114 * pixels[o + 2];
        } else if (copyLum[i] < 48 && diff < -16) {
          const drop = Math.min(Math.round(16 * strength), Math.round(-diff * 0.4));
          for (let c = 0; c < 3; c++) pixels[o + c] = Math.max(0, pixels[o + c] - drop);
          lum[i] = 0.299 * pixels[o] + 0.587 * pixels[o + 1] + 0.114 * pixels[o + 2];
        }
      }
    }
  }

  function enhanceSpriteDetails(pixels, solid, lum, size, strength = 1) {
    const weights = new Float32Array(solid.length);
    const adjustedLum = lum.slice();
    const boostScale = 0.16 * strength;
    const cap = Math.round(12 * strength);
    for (let i = 0; i < solid.length; i++) {
      if (!solid[i]) continue;
      const x = i % size;
      let sum = 0, count = 0;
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
      if (Math.abs(contrast) < 6) continue;
      weights[i] += Math.min(2.5, Math.abs(contrast) / 14);
      const offset = i * 4;
      const boost = Math.max(-cap, Math.min(cap, contrast * boostScale));
      for (let c = 0; c < 3; c++) pixels[offset + c] = Math.max(0, Math.min(255, pixels[offset + c] + boost));
      adjustedLum[i] = 0.299 * pixels[offset] + 0.587 * pixels[offset + 1] + 0.114 * pixels[offset + 2];
    }
    lum.set(adjustedLum);
    return weights;
  }

  // Median-Cut bucket splitting in weighted RGB space preserves both vibrant glowing accents and dark/mid shades.
  function medianCutPalette(pixels, indices, targetColors) {
    if (!indices.length) return [[20, 20, 24]];
    const boxes = [indices.slice()];
    while (boxes.length < targetColors) {
      let bestBoxIdx = -1;
      let bestScore = -1;
      let bestChannel = 0;
      for (let bi = 0; bi < boxes.length; bi++) {
        const box = boxes[bi];
        if (box.length < 2) continue;
        let minR = 255, maxR = 0, minG = 255, maxG = 0, minB = 255, maxB = 0;
        for (let k = 0; k < box.length; k++) {
          const o = box[k] * 4;
          const r = pixels[o], g = pixels[o + 1], b = pixels[o + 2];
          if (r < minR) minR = r; if (r > maxR) maxR = r;
          if (g < minG) minG = g; if (g > maxG) maxG = g;
          if (b < minB) minB = b; if (b > maxB) maxB = b;
        }
        const sr = (maxR - minR) * 1.05;
        const sg = (maxG - minG) * 1.15;
        const sb = (maxB - minB) * 0.95;
        const span = Math.max(sr, sg, sb);
        const score = span * Math.sqrt(box.length);
        if (span > 4 && score > bestScore) {
          bestScore = score;
          bestBoxIdx = bi;
          bestChannel = sg >= sr && sg >= sb ? 1 : (sr >= sb ? 0 : 2);
        }
      }
      if (bestBoxIdx < 0) break;
      const box = boxes.splice(bestBoxIdx, 1)[0];
      box.sort((a, b) => pixels[a * 4 + bestChannel] - pixels[b * 4 + bestChannel]);
      const mid = box.length >> 1;
      boxes.push(box.slice(0, mid), box.slice(mid));
    }
    return boxes.map((box) => {
      let r = 0, g = 0, b = 0;
      for (let k = 0; k < box.length; k++) {
        const o = box[k] * 4;
        r += pixels[o]; g += pixels[o + 1]; b += pixels[o + 2];
      }
      return [r / box.length, g / box.length, b / box.length];
    });
  }

  function colorDistancePerceptual(r1, g1, b1, r2, g2, b2) {
    const rmean = (r1 + r2) * 0.5;
    const dr = r1 - r2, dg = g1 - g2, db = b1 - b2;
    return (2 + rmean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rmean) / 256) * db * db;
  }

  function drawIcon(bitmap, preview, options = {}) {
    const {
      size = 48,
      colors = 24,
      removeBg = true,
      removeHoles = true,
      bgTolerance = 46,
      focusSubject = false,
      sharpness = 1,
      faceBoost = true,
      dither = false,
      outline = true,
      ramp = false,
      detail = false,
      flip = false,
    } = options;

    const work = document.createElement("canvas");
    const maxWorkDim = detail || ramp ? 640 : 512;
    const ratio = Math.min(1, maxWorkDim / Math.max(bitmap.width, bitmap.height));
    work.width = Math.max(1, Math.round(bitmap.width * ratio));
    work.height = Math.max(1, Math.round(bitmap.height * ratio));
    const source = work.getContext("2d", { willReadFrequently: true });
    const { width, height } = work;
    source.drawImage(bitmap, 0, 0, width, height);
    const image = source.getImageData(0, 0, width, height);
    if (removeBg) removeBackground(image.data, width, height, { tolerance: bgTolerance, removeHoles });

    const srcSolid = new Uint8Array(width * height);
    for (let i = 0; i < srcSolid.length; i++) srcSolid[i] = image.data[i * 4 + 3] >= 140;
    if (focusSubject) {
      keepMainShapes(srcSolid, width, height, 0.14, { keepNearbyRatio: 0.025 });
    } else {
      keepMainShapes(srcSolid, width, height, detail ? 0.008 : 0.018);
    }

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
    if (right < left) throw new Error("Ảnh kết quả đang trống. Hãy giảm ngưỡng tách nền hoặc tắt tách nền.");
    const cropW = right - left + 1;
    const cropH = bottom - top + 1;
    const pad = outline ? 3 : 2;
    // Monsters fill up to ~88% height cleanly so head, eyes, fangs, horns stay legible with room for aura FX.
    const maxW = size - pad * 2;
    const maxH = ramp ? Math.round(size * 0.8) : (detail ? size - pad * 2 : maxW);
    const scale = Math.min(1, maxW / cropW, maxH / cropH);
    const w = Math.max(1, Math.round(cropW * scale));
    const h = Math.max(1, Math.round(cropH * scale));
    const featurePreserve = detail ? Math.min(0.96, 0.58 + sharpness * 0.25) : ramp ? 0.55 : 0.45;
    const small = downscale(image.data, width, height, left, top, cropW, cropH, w, h, { featurePreserve, faceBoost: detail && faceBoost });
    const ox = Math.floor((size - w) / 2);
    const oy = (detail || ramp) ? Math.max(pad, size - pad - h) : Math.floor((size - h) / 2);

    preview.width = preview.height = size;
    const ctx = preview.getContext("2d", { willReadFrequently: true });
    const icon = ctx.createImageData(size, size);
    const pixels = icon.data;
    const solid = new Uint8Array(size * size);
    const alphaCut = detail ? 104 : 124;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const s = (y * w + x) * 4;
        if (small[s + 3] < alphaCut) continue;
        const index = (y + oy) * size + x + ox;
        solid[index] = 1;
        pixels.set([small[s], small[s + 1], small[s + 2], 255], index * 4);
      }
    }
    keepMainShapes(solid, size, size, focusSubject ? 0.08 : (detail ? 0.008 : 0.04));
    if (!detail) {
      for (let index = 0; index < solid.length; index++) {
        if (!solid[index]) continue;
        const x = index % size;
        const n = (x > 0 && solid[index - 1] ? 1 : 0) + (x < size - 1 && solid[index + 1] ? 1 : 0)
          + (index >= size && solid[index - size] ? 1 : 0) + (index < size * (size - 1) && solid[index + size] ? 1 : 0);
        if (n <= 1) solid[index] = 0;
      }
    }
    if (!solid.includes(1)) throw new Error("Chi tiết quá nhỏ. Hãy thử giảm ngưỡng tách nền hoặc chọn ảnh khác.");

    // Gentle auto-levels preserve crisp shadows without washing dark silhouettes out to mud.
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
    for (let acc = 0; lo < 255 && (acc += hist[lo]) < total * 0.015; lo++);
    for (let acc = 0; hi > 0 && (acc += hist[hi]) < total * 0.015; hi--);
    const span = Math.max(1, hi - lo);
    const targetLo = detail ? 14 : 20, targetHi = Math.max(hi, detail ? 228 : 208);
    for (let i = 0; i < solid.length; i++) {
      if (!solid[i]) continue;
      const o = i * 4;
      const t = Math.max(0, Math.min(1, (lum[i] - lo) / span));
      const leveled = targetLo + Math.pow(t, detail ? 0.9 : 0.85) * (targetHi - targetLo);
      if (detail) {
        const gain = (leveled + 6) / Math.max(12, lum[i] + 6);
        const clampedGain = Math.max(0.9, Math.min(1.16, gain));
        for (let c = 0; c < 3; c++) pixels[o + c] = Math.min(255, Math.round(pixels[o + c] * clampedGain));
      } else {
        const gain = leveled / Math.max(1, lum[i]);
        for (let c = 0; c < 3; c++) pixels[o + c] = Math.min(255, pixels[o + c] * gain);
      }
      lum[i] = 0.299 * pixels[o] + 0.587 * pixels[o + 1] + 0.114 * pixels[o + 2];
    }

    const detailWeights = detail ? enhanceSpriteDetails(pixels, solid, lum, size, sharpness) : null;
    if (detail && faceBoost) enhanceFaceAndHorns(pixels, solid, lum, size, { oy, h, strength: sharpness });
    const accentColor = ramp ? pixels.slice() : null;
    const accent = new Uint8Array(size * size);
    const salientIdx = [];
    const bodyIdx = [];
    if (ramp || detail) {
      for (let i = 0; i < solid.length; i++) {
        if (!solid[i]) continue;
        const o = i * 4;
        const mx = Math.max(pixels[o], pixels[o + 1], pixels[o + 2]);
        const mn = Math.min(pixels[o], pixels[o + 1], pixels[o + 2]);
        const isVividGlow = mx > 85 && (mx - mn) / mx > 0.32 && lum[i] >= 90;
        const isBrightFeature = lum[i] >= 188 || (detailWeights && detailWeights[i] >= 2.1);
        if (isVividGlow || isBrightFeature) {
          accent[i] = 1;
          salientIdx.push(i);
        } else {
          bodyIdx.push(i);
        }
      }
    }

    const idx = [];
    for (let i = 0; i < solid.length; i++) if (solid[i]) idx.push(i);
    const paletteSize = detail
      ? Math.max(8, Math.min(48, Math.round(Number(colors) || 24), idx.length))
      : ramp
        ? (colors >= 32 ? 12 : colors >= 24 ? 10 : 8)
        : (colors >= 32 ? 16 : colors >= 24 ? 12 : 9);

    // Reserve dedicated palette slots for eyes, fangs, horn tips, and glowing energy so dark fur never absorbs them.
    let palette;
    if (detail && salientIdx.length >= 2 && bodyIdx.length >= 4 && paletteSize >= 10) {
      const accentSlots = Math.min(6, Math.max(3, Math.round(paletteSize * 0.26)), salientIdx.length);
      const bodySlots = Math.max(4, paletteSize - accentSlots);
      palette = [
        ...medianCutPalette(pixels, bodyIdx, bodySlots),
        ...medianCutPalette(pixels, salientIdx, accentSlots),
      ];
    } else {
      palette = medianCutPalette(pixels, idx, paletteSize);
    }
    const assign = new Uint16Array(size * size);
    for (let iter = 0; iter < 6; iter++) {
      const sum = palette.map(() => [0, 0, 0, 0]);
      for (let ii = 0; ii < idx.length; ii++) {
        const i = idx[ii];
        const o = i * 4;
        const r = pixels[o], g = pixels[o + 1], b = pixels[o + 2];
        let best = 0, bestD = Infinity;
        for (let j = 0; j < palette.length; j++) {
          const p = palette[j];
          const d = colorDistancePerceptual(r, g, b, p[0], p[1], p[2]);
          if (d < bestD) { bestD = d; best = j; }
        }
        assign[i] = best;
        const s = sum[best];
        const weight = (detailWeights ? detailWeights[i] : 1) * (accent[i] ? 1.8 : 1);
        s[0] += r * weight; s[1] += g * weight; s[2] += b * weight; s[3] += weight;
      }
      for (let j = 0; j < palette.length; j++) {
        const s = sum[j];
        if (s[3] > 0) palette[j] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]];
      }
    }

    // Only apply gentle 1-pass noise cleanup for non-detail / catalog modes; never erase eyes or fangs in detail mode.
    const cleaned = assign.slice();
    if (!detail) {
      const votes = new Uint16Array(palette.length);
      for (let pass = 0; pass < (ramp ? 2 : 1); pass++) {
        const sourceAssign = pass ? cleaned.slice() : assign;
        for (let ii = 0; ii < idx.length; ii++) {
          const i = idx[ii];
          if (accent[i]) continue;
          const x = i % size;
          votes.fill(0);
          let n = 0, sumLum = 0;
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              if (!dx && !dy) continue;
              const nx = x + dx, j = i + dy * size + dx;
              if (nx < 0 || nx >= size || j < 0 || j >= solid.length || !solid[j]) continue;
              votes[sourceAssign[j]]++;
              sumLum += lum[j];
              n++;
            }
          }
          if (n && lum[i] > (sumLum / n) * 1.5 + 18) continue;
          let top = sourceAssign[i];
          for (let j = 0; j < palette.length; j++) if (votes[j] > votes[top]) top = j;
          if (votes[top] >= 5 && votes[sourceAssign[i]] <= 1) cleaned[i] = top;
        }
      }
    }

    for (let ii = 0; ii < idx.length; ii++) {
      const i = idx[ii];
      const o = i * 4;
      let chosen = cleaned[i];
      if (dither && detail && !accent[i]) {
        const x = i % size;
        const y = (i - x) / size;
        const bayer = (BAYER_2X2[(y & 1) * 2 + (x & 1)] - 1.5) * 9;
        const dr = Math.max(0, Math.min(255, pixels[o] + bayer));
        const dg = Math.max(0, Math.min(255, pixels[o + 1] + bayer));
        const db = Math.max(0, Math.min(255, pixels[o + 2] + bayer));
        let bestD = Infinity;
        for (let j = 0; j < palette.length; j++) {
          const d = colorDistancePerceptual(dr, dg, db, palette[j][0], palette[j][1], palette[j][2]);
          if (d < bestD) { bestD = d; chosen = j; }
        }
      }
      const p = palette[chosen];
      pixels[o] = Math.round(p[0]);
      pixels[o + 1] = Math.round(p[1]);
      pixels[o + 2] = Math.round(p[2]);
    }

    let outlineColor = [14, 12, 20, 255];
    if (ramp) {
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
      const counts = new Uint32Array(palette.length);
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
        const gap = ((h - baseHue + 540) % 360) - 180;
        const sat = Math.min(0.75, Math.max(0.25, s * 1.2));
        remapped[j] = toRgb(baseHue + gap * 0.7 + (t - 0.5) * -24, sat, 0.15 + Math.pow(t, 1.15) * (t > 0.85 ? 0.62 : 0.5));
      });
      for (const i of idx) {
        const p = remapped[cleaned[i]];
        pixels.set([Math.round(p[0]), Math.round(p[1]), Math.round(p[2])], i * 4);
      }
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
    } else if (detail && idx.length) {
      let avgR = 0, avgG = 0, avgB = 0;
      for (let ii = 0; ii < idx.length; ii++) {
        const o = idx[ii] * 4;
        avgR += pixels[o]; avgG += pixels[o + 1]; avgB += pixels[o + 2];
      }
      avgR /= idx.length; avgG /= idx.length; avgB /= idx.length;
      outlineColor = [
        Math.max(8, Math.min(28, Math.round(avgR * 0.18))),
        Math.max(8, Math.min(28, Math.round(avgG * 0.18))),
        Math.max(12, Math.min(34, Math.round(avgB * 0.2))),
        255,
      ];
    }

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const index = y * size + x;
        const offset = index * 4;
        if (solid[index]) {
          pixels[offset + 3] = 255;
          if (outline && ((y < size - 1 && !solid[index + size]) || (x < size - 1 && !solid[index + 1]))) {
            const shade = detail ? 0.86 : 0.78;
            for (let c = 0; c < 3; c++) pixels[offset + c] = Math.round(pixels[offset + c] * shade);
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

  // Optical Pixel Anatomy Analyzer: detects body parts (head, eyes/accent glow, front claw/strike point,
  // torso split, and front/back leg separation) so a single monster image synthesizes 4 vivid RPG actions.
  function analyzeMonsterAnatomy(frame) {
    const size = frame.width;
    const ctx = frame.getContext("2d", { willReadFrequently: true });
    const data = ctx.getImageData(0, 0, size, size).data;
    let minX = size, minY = size, maxX = -1, maxY = -1;
    const rowWidth = new Int32Array(size);
    const footColMass = new Int32Array(size);
    let accentR = 0, accentG = 0, accentB = 0, accentWeight = 0;
    let headGlowX = 0, headGlowY = 0, headGlowW = 0;

    for (let y = 0; y < size; y++) {
      let rowMin = size, rowMax = -1;
      for (let x = 0; x < size; x++) {
        const o = (y * size + x) * 4;
        if (data[o + 3] < 128) continue;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        if (x < rowMin) rowMin = x;
        if (x > rowMax) rowMax = x;
      }
      if (rowMax >= rowMin) rowWidth[y] = rowMax - rowMin + 1;
    }

    if (maxX < minX) {
      return {
        minX: 8, maxX: size - 8, minY: 8, maxY: size - 8,
        legY: Math.round(size * 0.64),
        neckY: Math.round(size * 0.42),
        legSplitX: Math.round(size * 0.5),
        headX: Math.round(size * 0.65),
        headY: Math.round(size * 0.28),
        strikeX: size - 10,
        strikeY: Math.round(size * 0.52),
        fxColor: [140, 210, 255],
      };
    }

    const bodyW = Math.max(1, maxX - minX + 1);
    const bodyH = Math.max(1, maxY - minY + 1);
    const legY = Math.min(maxY - 2, Math.max(minY + 4, Math.round(minY + bodyH * 0.64)));
    const neckY = Math.min(legY - 2, Math.max(minY + 3, Math.round(minY + bodyH * 0.42)));

    // Scan optical accents (eyes, rune crystal, lightning, fangs) + bottom foot column pillars.
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const o = (y * size + x) * 4;
        if (data[o + 3] < 128) continue;
        const r = data[o], g = data[o + 1], b = data[o + 2];
        const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        const sat = mx > 0 ? (mx - mn) / mx : 0;
        if (sat > 0.28 && lum > 90) {
          const w = sat * (lum / 255);
          accentR += r * w; accentG += g * w; accentB += b * w; accentWeight += w;
        }
        if (y <= minY + bodyH * 0.55 && x >= minX + bodyW * 0.25 && ((sat > 0.35 && lum > 110) || lum > 195)) {
          const gw = lum * (1 + sat * 2);
          headGlowX += x * gw; headGlowY += y * gw; headGlowW += gw;
        }
        if (y >= legY) footColMass[x] += 1;
      }
    }

    // Locate the valley between hind leg pillar (left) and front leg pillar (right) for alternating Walk steps.
    let legSplitX = Math.round(minX + bodyW * 0.52);
    const searchL = minX + Math.max(2, Math.floor(bodyW * 0.28));
    const searchR = maxX - Math.max(2, Math.floor(bodyW * 0.25));
    let bestValley = Infinity;
    for (let x = searchL; x <= searchR; x++) {
      const m = footColMass[x] + (footColMass[x - 1] || 0) * 0.5 + (footColMass[x + 1] || 0) * 0.5;
      if (m < bestValley) { bestValley = m; legSplitX = x; }
    }

    const fxColor = accentWeight > 0
      ? [
          Math.min(255, Math.round((accentR / accentWeight) * 1.15 + 24)),
          Math.min(255, Math.round((accentG / accentWeight) * 1.15 + 24)),
          Math.min(255, Math.round((accentB / accentWeight) * 1.15 + 24)),
        ]
      : [165, 222, 255];

    return {
      minX, maxX, minY, maxY, bodyW, bodyH,
      legY, neckY, legSplitX,
      headX: headGlowW > 0 ? Math.round(headGlowX / headGlowW) : Math.round(minX + bodyW * 0.68),
      headY: headGlowW > 0 ? Math.round(headGlowY / headGlowW) : Math.round(minY + bodyH * 0.28),
      strikeX: Math.min(size - 3, maxX + 1),
      strikeY: Math.max(minY + 4, Math.min(size - 6, Math.round(minY + bodyH * 0.52))),
      fxColor,
    };
  }

  function drawPixelAttackArc(ctx, cell, sx, sy, fxColor, phase, anatomy) {
    const [r, g, b] = fxColor;
    const core = `rgb(${Math.min(255, r + 55)},${Math.min(255, g + 55)},${Math.min(255, b + 55)})`;
    const glow = `rgba(${r},${g},${b},0.88)`;
    const deep = `rgba(${Math.round(r * 0.6)},${Math.round(g * 0.6)},${Math.round(b * 0.7)},0.92)`;
    const groundY = Math.min(cell - 3, anatomy?.maxY ?? (cell - 4));
    const midX = anatomy ? Math.round((anatomy.minX + anatomy.maxX) * 0.5) : Math.round(cell * 0.5);
    ctx.save();
    if (phase === "charge") {
      ctx.fillStyle = core;
      ctx.fillRect(Math.max(1, sx - 5), sy - 2, 2, 2);
      ctx.fillStyle = glow;
      ctx.fillRect(Math.max(1, sx - 7), sy, 2, 1);
    } else if (phase === "leap") {
      // Trailing dust/energy motes kicked up behind leaping paws (like ref row 2 col 2-3)
      for (const [ox, oy, sz] of [[-14, 0, 2], [-10, -2, 1], [-7, 1, 2], [-18, -3, 1], [3, 1, 2]]) {
        const px = Math.max(1, Math.min(cell - 3, midX + ox));
        const py = Math.max(1, Math.min(cell - 3, groundY + oy));
        ctx.fillStyle = sz === 2 ? glow : core;
        ctx.fillRect(px, py, sz, sz);
      }
    } else if (phase === "slam") {
      // Ground slam shockwave + outward bursting shards/bolts (like ref row 2 col 4!)
      const burstPts = [
        [-18, -3, 2], [-15, -6, 2], [-12, -1, 3], [-8, 1, 2],
        [8, 1, 2], [12, -1, 3], [15, -6, 2], [18, -3, 2],
        [-21, -8, 1], [-10, -9, 1], [10, -9, 1], [21, -8, 1],
      ];
      for (const [ox, oy, sz] of burstPts) {
        const px = Math.max(1, Math.min(cell - 4, midX + ox));
        const py = Math.max(1, Math.min(cell - 3, groundY + oy));
        ctx.fillStyle = sz >= 3 ? deep : sz === 2 ? glow : core;
        ctx.fillRect(px, py, sz, sz);
      }
      // Crisp slash crescent right in front of strike point
      const arcX = Math.min(cell - 3, sx);
      for (const [ox, oy] of [[-3, -7], [-1, -4], [1, -1], [1, 3], [-1, 6]]) {
        const px = Math.max(1, Math.min(cell - 2, arcX + ox));
        const py = Math.max(1, Math.min(cell - 2, sy + oy));
        ctx.fillStyle = core;
        ctx.fillRect(px, py, 2, 2);
      }
    } else if (phase === "spark") {
      ctx.fillStyle = glow;
      ctx.fillRect(Math.min(cell - 2, sx - 1), sy - 5, 1, 2);
      ctx.fillRect(Math.min(cell - 2, sx + 1), sy + 4, 1, 2);
    }
    ctx.restore();
  }

  // Pixel-art elemental aura synthesizer: crisp 1-2px animated lightning, flames, dark mist, or spirit motes
  // orbiting the detected monster silhouette across all 4 frames without bloating PNG size.
  function resolveAuraStyle(auraMode, linhCan, fxColor) {
    if (auraMode && auraMode !== "auto") return auraMode;
    const root = String(linhCan || "").toUpperCase();
    if (root === "LOI") return "lightning";
    if (root === "HOA") return "flame";
    if (root === "AM") return "dark_mist";
    if (root === "QUANG") return "holy_glow";
    if (root === "THUY" || root === "PHONG") return "frost_wind";
    if (fxColor && fxColor[2] > fxColor[0] + 18 && fxColor[2] > 140) return "lightning";
    return "spirit_sparks";
  }

  function drawElementalAura(pctx, cell, anatomy, auraMode, linhCan, frameIdx, rowIdx) {
    const style = resolveAuraStyle(auraMode, linhCan, anatomy.fxColor);
    if (style === "none") return;
    const { minX, maxX, minY, maxY, headX, headY, fxColor } = anatomy;
    const isAttack = rowIdx === 2;
    const isHit = rowIdx === 3;
    if (isHit && frameIdx <= 1) return;

    const paletteByStyle = {
      lightning: { core: "#eef6ff", glow: "#78aaff", deep: "#4d59cc" },
      flame: { core: "#fff3b0", glow: "#ff8c38", deep: "#cc2d1f" },
      dark_mist: { core: "#d896ff", glow: "#6d34a8", deep: "#211136" },
      holy_glow: { core: "#fffbe0", glow: "#ffd966", deep: "#d49b2a" },
      frost_wind: { core: "#ecffff", glow: "#72e3ff", deep: "#2b7eb3" },
      spirit_sparks: {
        core: "#f5fff8",
        glow: `rgb(${fxColor[0]},${fxColor[1]},${fxColor[2]})`,
        deep: `rgba(${Math.round(fxColor[0] * 0.65)},${Math.round(fxColor[1] * 0.65)},${Math.round(fxColor[2] * 0.7)},0.85)`,
      },
    };
    const pal = paletteByStyle[style] || paletteByStyle.spirit_sparks;
    const clamp = (v) => Math.max(1, Math.min(cell - 2, Math.round(v)));
    const dot = (x, y, col, w = 1, h = 1) => {
      const px = clamp(x), py = clamp(y);
      pctx.fillStyle = col;
      pctx.fillRect(px, py, w, h);
    };

    pctx.save();
    pctx.globalCompositeOperation = "source-over";
    if (style === "lightning") {
      // Crackling 1px pixel bolts near horns, shoulders, and ground paws alternating each frame.
      const boltSets = [
        [[minX - 1, minY + 6], [minX + 1, minY + 4], [minX + 2, minY + 7], [maxX, minY + 9], [maxX + 1, minY + 12], [maxX - 1, maxY - 4]],
        [[minX + 2, minY + 2], [minX + 4, minY + 4], [headX + 2, headY - 4], [headX + 4, headY - 2], [minX - 2, maxY - 7], [maxX + 1, minY + 15]],
        [[maxX - 3, minY + 1], [maxX - 1, minY + 3], [maxX + 1, minY + 5], [minX, minY + 11], [minX - 1, minY + 14], [maxX, maxY - 2]],
        [[headX - 3, minY + 2], [headX - 1, minY + 4], [minX + 1, maxY - 5], [minX + 3, maxY - 3], [maxX - 2, minY + 8], [maxX, minY + 10]],
      ];
      const pts = boltSets[frameIdx % 4];
      for (let i = 0; i < pts.length; i += 2) {
        const [x0, y0] = pts[i];
        const [x1, y1] = pts[i + 1] || [x0 + 2, y0 + 2];
        const xm = Math.round((x0 + x1) / 2) + ((frameIdx + i) % 2 ? 1 : -1);
        const ym = Math.round((y0 + y1) / 2);
        dot(x0, y0, pal.glow);
        dot(xm, ym, pal.core);
        dot(x1, y1, pal.glow);
        if (isAttack) dot(xm + 1, ym, pal.core);
      }
      dot(minX + ((frameIdx * 5) % Math.max(4, maxX - minX)), maxY, pal.core);
      dot(maxX - ((frameIdx * 3) % Math.max(4, maxX - minX)), maxY - 1, pal.glow);
    } else if (style === "flame") {
      const anchors = [
        [minX + 1, minY + 8],
        [headX - 2, minY + 2],
        [maxX - 1, minY + 10],
        [minX + 3, maxY - 3],
      ];
      anchors.forEach(([ax, ay], idx) => {
        const rise = (frameIdx + idx) % 4;
        dot(ax, ay - rise, pal.deep, 2, 2);
        dot(ax, ay - rise - 1, pal.glow, 1, 2);
        if (rise <= 2 || isAttack) dot(ax + (idx % 2), ay - rise - 2, pal.core, 1, 1);
      });
    } else if (style === "dark_mist") {
      for (let k = 0; k < (isAttack ? 6 : 4); k++) {
        const angle = (frameIdx * 0.9) + k * 1.55;
        const rx = (maxX - minX) * 0.56 + 2;
        const ry = (maxY - minY) * 0.45;
        const px = (minX + maxX) * 0.5 + Math.cos(angle) * rx;
        const py = (minY + maxY) * 0.52 + Math.sin(angle) * ry;
        dot(px, py, pal.deep, 2, 2);
        dot(px + (k % 2), py - 1, k % 2 ? pal.glow : pal.core, 1, 1);
      }
    } else {
      const count = isAttack ? 6 : 4;
      for (let k = 0; k < count; k++) {
        const t = (frameIdx + k * 1.7) % 4;
        const px = k % 2 === 0 ? minX - 1 + ((k * 7 + frameIdx * 2) % 6) : maxX + 1 - ((k * 5 + frameIdx * 2) % 6);
        const py = maxY - 3 - Math.round((t / 4) * Math.max(12, maxY - minY));
        dot(px, py, pal.glow, 1, 1);
        if ((frameIdx + k) % 2 === 0) {
          dot(px, py - 1, pal.core, 1, 1);
          dot(px - 1, py, pal.deep, 1, 1);
          dot(px + 1, py, pal.deep, 1, 1);
        }
      }
    }
    pctx.restore();
  }

  // Reference-grade 4x4 RPG sprite sheet synthesizer matching catalog sheets:
  // Row 0 Idle (breathing), Row 1 Walk (stride + lean), Row 2 Attack (rear -> leap -> pounce -> slam burst), Row 3 Hit/Defeat.
  function buildMonsterSheet(frame, sheet, customAnatomy = null, { auraMode = "auto", linhCan = "KIM" } = {}) {
    const cell = frame.width;
    sheet.width = sheet.height = cell * 4;
    const ctx = sheet.getContext("2d");
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, sheet.width, sheet.height);
    const a = customAnatomy || analyzeMonsterAnatomy(frame);
    const { minX, maxX, maxY, legY, legSplitX, headX, headY, strikeX, strikeY, fxColor } = a;
    const anchorX = Math.round((minX + maxX) * 0.5);
    const anchorY = Math.min(cell - 2, maxY);

    const rows = [
      // Row 0: Idle (gentle upright breath & eye power pulse)
      [
        { sx: 1, sy: 1, dy: 0 },
        { sx: 1, sy: 1.03, dy: 0, eyePulse: true },
        { sx: 1.02, sy: 1.04, dy: -1, eyePulse: true },
        { sx: 1, sy: 1.01, dy: 0 },
      ],
      // Row 1: Walk (alternating leg stride + dynamic lean)
      [
        { rot: 0.04, dy: 0, backLegDx: 2, frontLegDx: -2, frontLegDy: -1 },
        { rot: 0.06, dy: 1, backLegDx: 0, frontLegDx: 0 },
        { rot: -0.02, dy: -1, backLegDx: -2, backLegDy: -1, frontLegDx: 2 },
        { rot: 0.03, dy: 0, backLegDx: 0, frontLegDx: 0 },
      ],
      // Row 2: Attack (rear up -> mid-air leap -> pounce -> ground slam shockwave burst)
      [
        { rot: -0.16, dx: -2, dy: -1, arc: "charge" },
        { rot: 0.08, dx: 0, dy: -3, eyePulse: true, arc: "leap" },
        { rot: 0.14, dx: 3, dy: -2, arc: "leap" },
        { rot: 0.05, dx: 2, dy: 2, sx: 1.04, sy: 0.94, tint: "rgba(255,248,200,0.14)", arc: "slam" },
      ],
      // Row 3: Hit & Defeat (recoil rear + white flash -> crimson stagger -> slump -> collapsed)
      [
        { rot: -0.2, dx: -2, dy: -2, tint: "rgba(255,255,255,0.48)", arc: "spark" },
        { rot: -0.08, dx: -3, dy: 0, tint: "rgba(255,64,54,0.45)", arc: "spark" },
        { dx: -1, dy: 2, sx: 1.02, sy: 0.9, tint: "rgba(255,64,54,0.18)" },
        { dx: 0, dy: 4, sx: 1.06, sy: 0.78 },
      ],
    ];

    const pose = document.createElement("canvas");
    pose.width = pose.height = cell;
    const pctx = pose.getContext("2d");
    pctx.imageSmoothingEnabled = false;

    const strideCanvas = document.createElement("canvas");
    strideCanvas.width = strideCanvas.height = cell;
    const sctx = strideCanvas.getContext("2d");
    sctx.imageSmoothingEnabled = false;
    const safeSplitX = Math.max(2, Math.min(cell - 2, legSplitX));
    const legDrawY = Math.max(1, legY - 1);
    const legSrcH = Math.max(1, cell - legDrawY);

    rows.forEach((row, r) => row.forEach((step, c) => {
      const {
        dx = 0,
        dy = 0,
        rot = 0,
        sx = 1,
        sy = 1,
        backLegDx = 0,
        backLegDy = 0,
        frontLegDx = 0,
        frontLegDy = 0,
        eyePulse = false,
        tint = "",
        arc = "",
      } = step;

      // Compose whole creature cleanly on strideCanvas (with alternating leg strip ONLY when walking)
      sctx.clearRect(0, 0, cell, cell);
      if (backLegDx || backLegDy || frontLegDx || frontLegDy) {
        sctx.drawImage(frame, 0, legDrawY, safeSplitX, legSrcH, backLegDx, legDrawY + backLegDy, safeSplitX, legSrcH);
        sctx.drawImage(frame, safeSplitX, legDrawY, cell - safeSplitX, legSrcH, safeSplitX + frontLegDx, legDrawY + frontLegDy, cell - safeSplitX, legSrcH);
        sctx.drawImage(frame, 0, 0, cell, legY + 1, 0, 0, cell, legY + 1);
      } else {
        sctx.drawImage(frame, 0, 0);
      }

      pctx.globalCompositeOperation = "source-over";
      pctx.clearRect(0, 0, cell, cell);
      pctx.save();
      pctx.translate(anchorX + dx, anchorY + dy);
      if (rot) pctx.rotate(rot);
      if (sx !== 1 || sy !== 1) pctx.scale(sx, sy);
      pctx.drawImage(strideCanvas, -anchorX, -anchorY);
      pctx.restore();

      if (eyePulse) {
        pctx.fillStyle = `rgba(${fxColor[0]},${fxColor[1]},${fxColor[2]},0.75)`;
        pctx.fillRect(Math.max(1, Math.min(cell - 2, headX + dx)), Math.max(1, headY + dy), 2, 1);
      }
      if (tint) {
        pctx.globalCompositeOperation = "source-atop";
        pctx.fillStyle = tint;
        pctx.fillRect(0, 0, cell, cell);
      }
      if (arc) {
        pctx.globalCompositeOperation = "source-over";
        drawPixelAttackArc(pctx, cell, strikeX + dx, strikeY + dy, fxColor, arc, a);
      }
      if (!(r === 3 && c === 3)) {
        drawElementalAura(pctx, cell, a, auraMode, linhCan, c, r);
      }
      ctx.drawImage(pose, c * cell, r * cell);
    }));
    return sheet.toDataURL("image/png");
  }

  // Keep original monster artwork intact (clean local background removal + tight crop + high-quality fit into 128x128 frame)
  function drawDirectMonsterFrame(bitmap, preview, {
    size = 64,
    removeBg = true,
    removeHoles = true,
    bgTolerance = 46,
    focusSubject = true,
    flip = false,
  } = {}) {
    const work = document.createElement("canvas");
    const ratio = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
    work.width = Math.max(1, Math.round(bitmap.width * ratio));
    work.height = Math.max(1, Math.round(bitmap.height * ratio));
    const source = work.getContext("2d", { willReadFrequently: true });
    const { width, height } = work;
    source.drawImage(bitmap, 0, 0, width, height);
    const image = source.getImageData(0, 0, width, height);
    if (removeBg) removeBackground(image.data, width, height, { tolerance: bgTolerance, removeHoles });

    const srcSolid = new Uint8Array(width * height);
    for (let i = 0; i < srcSolid.length; i++) srcSolid[i] = image.data[i * 4 + 3] >= 64;
    if (focusSubject) {
      keepMainShapes(srcSolid, width, height, 0.14, { keepNearbyRatio: 0.025 });
    } else {
      keepMainShapes(srcSolid, width, height, 0.008);
    }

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
    if (right < left) throw new Error("Ảnh kết quả đang trống. Hãy giảm ngưỡng tách nền hoặc tắt tách nền.");
    source.putImageData(image, 0, 0);

    const cropW = right - left + 1;
    const cropH = bottom - top + 1;
    const pad = 3;
    const maxDim = size - pad * 2;
    const scale = Math.min(1, maxDim / cropW, maxDim / cropH);
    const w = Math.max(1, Math.round(cropW * scale));
    const h = Math.max(1, Math.round(cropH * scale));
    const ox = Math.floor((size - w) / 2);
    const oy = Math.max(pad, size - pad - h);

    // 2-step smooth downsample preserves facial features, eyes, horns, and original shading cleanly.
    let drawSource = work;
    let sx = left, sy = top, sw = cropW, sh = cropH;
    if (Math.max(cropW, cropH) > size * 2.5) {
      const mid = document.createElement("canvas");
      mid.width = Math.max(w * 2, Math.round(cropW * 0.5));
      mid.height = Math.max(h * 2, Math.round(cropH * 0.5));
      const mctx = mid.getContext("2d");
      mctx.imageSmoothingEnabled = true;
      mctx.imageSmoothingQuality = "high";
      mctx.drawImage(work, left, top, cropW, cropH, 0, 0, mid.width, mid.height);
      drawSource = mid;
      sx = 0; sy = 0; sw = mid.width; sh = mid.height;
    }

    preview.width = preview.height = size;
    const ctx = preview.getContext("2d");
    ctx.clearRect(0, 0, size, size);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    if (flip) {
      ctx.save();
      ctx.scale(-1, 1);
      ctx.drawImage(drawSource, sx, sy, sw, sh, -(ox + w), oy, w, h);
      ctx.restore();
    } else {
      ctx.drawImage(drawSource, sx, sy, sw, sh, ox, oy, w, h);
    }
  }

  function validatePngPayloadSize(dataUrl, size, limit = 24000) {
    if (!dataUrl) return dataUrl;
    if (dataUrl.length > limit) {
      throw new Error(`Ảnh ${size}×${size} (${Math.round(dataUrl.length / 1024)} KB) vượt giới hạn ${Math.round(limit / 1024)} KB. Hãy giảm số màu hoặc chọn kích thước nhỏ hơn.`);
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
    if (file.size > 10 * 1024 * 1024) throw new Error("Ảnh vượt quá 10 MB.");
    const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    const png = [137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => header[index] === byte);
    const jpeg = header[0] === 255 && header[1] === 216 && header[2] === 255;
    const webp = header[0] === 82 && header[1] === 73 && header[2] === 70 && header[3] === 70
      && header[8] === 87 && header[9] === 69 && header[10] === 66 && header[11] === 80;
    if (!png && (pngOnly || (!jpeg && !webp))) {
      throw new Error(pngOnly ? "Tệp phải là ảnh PNG." : "Tệp phải là ảnh PNG, JPG hoặc WEBP.");
    }
    let bitmap;
    try {
      bitmap = await createImageBitmap(file);
    } catch {
      throw new Error("Không đọc được ảnh. Hãy chọn tệp PNG, JPG hoặc WEBP khác.");
    }
    if (bitmap.width * bitmap.height > 24_000_000) {
      bitmap.close();
      throw new Error("Ảnh vượt quá 24 megapixel.");
    }
    return bitmap;
  }

  function mountImage(form, { onChange, onAiOcrResult = null, pngOnly = false, enableSparklePreview = false, monsterStyle = false }) {
    const fields = form.elements;
    const preview = form.querySelector("canvas");
    const artStatus = form.querySelector("[data-art-status]");
    const monsterView = monsterStyle ? fields.namedItem("monsterView") : null;
    const monsterAction = monsterStyle ? fields.namedItem("monsterActionPreview") : null;
    const showAnatomyCtrl = monsterStyle ? fields.namedItem("showAnatomy") : null;
    const monsterViewLabel = monsterView?.closest("label");
    const bakeCanvas = document.createElement("canvas");
    let sourceFile = null;
    let bitmap = null;
    let lastAnatomy = null;
    let bakedImg = "";
    let version = 0;
    let rafId = 0;

    function stopAnim() {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    }

    function drawAnatomyOverlay(ctx, cell, anatomy) {
      if (!anatomy) return;
      ctx.save();
      ctx.lineWidth = 1;
      ctx.strokeStyle = "rgba(116, 240, 148, 0.85)";
      ctx.strokeRect(anatomy.minX + 0.5, anatomy.minY + 0.5, Math.max(2, (anatomy.maxX - anatomy.minX)), Math.max(2, (anatomy.maxY - anatomy.minY)));
      ctx.strokeStyle = "rgba(255, 210, 90, 0.9)";
      ctx.beginPath();
      ctx.moveTo(anatomy.minX, anatomy.neckY + 0.5); ctx.lineTo(anatomy.maxX, anatomy.neckY + 0.5);
      ctx.moveTo(anatomy.minX, anatomy.legY + 0.5); ctx.lineTo(anatomy.maxX, anatomy.legY + 0.5);
      ctx.moveTo(anatomy.legSplitX + 0.5, anatomy.legY); ctx.lineTo(anatomy.legSplitX + 0.5, anatomy.maxY);
      ctx.stroke();
      ctx.fillStyle = "#5ef2ff";
      ctx.fillRect(anatomy.headX - 1, anatomy.headY - 1, 3, 3);
      ctx.fillStyle = "#ff6859";
      ctx.fillRect(anatomy.strikeX - 1, anatomy.strikeY - 1, 3, 3);
      ctx.restore();
    }

    function paintPreviewFrame(nowMs = performance.now()) {
      if (monsterStyle && bakedImg && bakeCanvas.width) {
        const isSheet = monsterView?.value === "sheet" || bakeCanvas.width < MONSTER_FRAME_SIZE * 2;
        if (isSheet) {
          const size = bakeCanvas.width;
          preview.width = preview.height = size;
          const ctx = preview.getContext("2d");
          ctx.clearRect(0, 0, size, size);
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(bakeCanvas, 0, 0, size, size, 0, 0, size, size);
          return;
        }
        const rowMap = { idle: 0, walk: 1, attack: 2, hit: 3 };
        const actionName = monsterAction?.value || "idle";
        const row = rowMap[actionName] ?? 0;
        const speedMs = actionName === "walk" ? 130 : actionName === "attack" ? 135 : actionName === "hit" ? 160 : 220;
        const col = Math.floor(nowMs / speedMs) % 4;
        const cell = bakeCanvas.width >= 512 ? 128 : 64;
        preview.width = preview.height = cell;
        const ctx = preview.getContext("2d");
        ctx.clearRect(0, 0, cell, cell);
        ctx.imageSmoothingEnabled = cell >= 128;
        ctx.imageSmoothingQuality = "high";
        ctx.fillStyle = "rgba(18, 28, 16, 0.34)";
        ctx.beginPath();
        ctx.ellipse(cell / 2, cell - Math.round(cell * 0.06), Math.round(cell * 0.28), Math.round(cell * 0.07), 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.drawImage(bakeCanvas, col * cell, row * cell, cell, cell, 0, 0, cell, cell);
        if (showAnatomyCtrl?.checked && actionName === "idle") {
          drawAnatomyOverlay(ctx, cell, lastAnatomy);
        }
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

    function shouldAnimateMonster() {
      return Boolean(
        monsterStyle
        && bakedImg
        && bakeCanvas.width >= MONSTER_FRAME_SIZE * 2
        && monsterView?.value !== "sheet"
        && monsterAction?.value !== "static"
      );
    }

    function syncAnimLoop() {
      stopAnim();
      const sparkleActive = enableSparklePreview && bakedImg && typeof ItemFX !== "undefined" && fields?.sparklePreset && sparkleFromForm(fields).enabled;
      const monsterActive = shouldAnimateMonster();
      if (!sparkleActive && !monsterActive) return;
      watchVisibility();
      if (!form.isConnected || form.closest("[hidden]")) return;
      let lastTick = 0;
      const tick = (nowMs) => {
        if (!form.isConnected || form.closest("[hidden]")) {
          rafId = 0;
          return;
        }
        if (sparkleActive || nowMs - lastTick >= 80) {
          lastTick = nowMs;
          paintPreviewFrame(nowMs);
        }
        rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);
    }

    function refreshPreview({ aiCutoutApplied = false } = {}) {
      stopAnim();
      bakedImg = "";
      lastAnatomy = null;
      preview.getContext("2d").clearRect(0, 0, preview.width, preview.height);
      if (bitmap) {
        try {
          const size = monsterStyle ? MONSTER_FRAME_SIZE : Number(fields.size.value);
          const target = monsterStyle ? document.createElement("canvas") : bakeCanvas;
          const styleMode = monsterStyle ? (fields.namedItem("monsterArtStyle")?.value || "detail") : "item";
          const catalogStyle = styleMode === "catalog";
          const pixelBlockStyle = styleMode === "pixel_block";
          const sharpness = Math.max(0.5, Math.min(2, Number(fields.namedItem("sharpness")?.value || 1.2)));
          const bgTolerance = Math.max(16, Math.min(90, Number(fields.namedItem("bgTolerance")?.value || 46)));
          const removeHoles = fields.namedItem("removeHoles") ? Boolean(fields.namedItem("removeHoles").checked) : true;
          const focusSubject = fields.namedItem("focusSubject") ? Boolean(fields.namedItem("focusSubject").checked) : monsterStyle;
          const faceBoost = fields.namedItem("faceBoost") ? Boolean(fields.namedItem("faceBoost").checked) : true;
          const auraMode = fields.namedItem("monsterAuraFx")?.value || "auto";
          const linhCanVal = fields.namedItem("linhCan")?.value || "KIM";

          let colorCap = Number(fields.colors?.value || 24);
          if (monsterStyle) {
            drawDirectMonsterFrame(bitmap, target, {
              size,
              removeBg: aiCutoutApplied ? false : fields.removeBg.checked,
              removeHoles: aiCutoutApplied ? false : removeHoles,
              bgTolerance,
              focusSubject,
              flip: Boolean(fields.faceRight?.checked),
            });
            lastAnatomy = analyzeMonsterAnatomy(target);
            const dataUrl = buildMonsterSheet(target, bakeCanvas, lastAnatomy, { auraMode, linhCan: linhCanVal });
            bakedImg = validatePngPayloadSize(dataUrl, size * 4, 950000);
          } else {
            drawIcon(bitmap, target, {
              size,
              colors: colorCap,
              removeBg: fields.removeBg.checked,
              removeHoles,
              bgTolerance,
              outline: fields.outline.checked,
              detail: true,
            });
            bakedImg = validatePngPayloadSize(target.toDataURL("image/png"), size);
          }

          preview.width = preview.height = monsterStyle ? MONSTER_FRAME_SIZE : enableSparklePreview ? Math.max(96, size * 2) : size;
          paintPreviewFrame(performance.now());
          const sparkleLabel = enableSparklePreview && fields?.sparklePreset?.value !== "NONE"
            ? ` · lấp lánh 2D (${fields.sparklePreset.value})`
            : "";
          artStatus.textContent = monsterStyle
            ? `Sheet 4×4 (Đứng/Đi/Đánh/Bị đánh) · ${size * 4}×${size * 4} px, khung ${size}px · ${Math.round(bakedImg.length / 1024)}/950 KB`
            : `${pngOnly ? "Sprite" : "Icon"} PNG · ${size} × ${size} px (${Math.round(bakedImg.length / 1024)} KB)${sparkleLabel}`;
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

    async function handleSourceFile(file) {
      const request = ++version;
      sourceFile = file || null;
      bitmap?.close();
      bitmap = null;
      refreshPreview();
      artStatus.textContent = file ? "Đang tách nền & dựng sheet 4×4 ảnh gốc…" : "Chọn hoặc kéo thả ảnh (PNG, JPG, WEBP) để giữ nguyên hình gốc & tạo sheet 4×4.";
      if (!file) return;
      try {
        const decoded = await loadBitmap(file, pngOnly);
        if (request !== version) return decoded.close();
        bitmap = decoded;
        refreshPreview();
      } catch (error) {
        if (request === version) artStatus.textContent = error.message;
      }
    }

    fields.source.addEventListener("change", () => {
      void handleSourceFile(fields.source.files[0]);
    });
    for (const key of ["size", "colors", "removeBg", "removeHoles", "bgTolerance", "focusSubject", "sharpness", "faceBoost", "monsterAuraFx", "linhCan", "outline", "faceRight", "monsterArtStyle"]) {
      const ctrl = fields.namedItem(key);
      if (!ctrl) continue;
      ctrl.addEventListener("change", () => {
        if (bitmap || !monsterStyle) refreshPreview();
      });
      if (ctrl.type === "range") {
        ctrl.addEventListener("input", () => {
          if (bitmap || !monsterStyle) refreshPreview();
        });
      }
    }
    monsterView?.addEventListener("change", () => {
      paintPreviewFrame(performance.now());
      syncAnimLoop();
    });
    monsterAction?.addEventListener("change", () => {
      paintPreviewFrame(performance.now());
      syncAnimLoop();
    });
    showAnatomyCtrl?.addEventListener("change", () => paintPreviewFrame(performance.now()));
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
      sourceFile = null;
      lastAnatomy = null;
      bitmap?.close();
      bitmap = null;
      fields.source.value = "";
      artStatus.textContent = monsterStyle
        ? "Chọn hoặc kéo thả ảnh PNG / JPG / WEBP để chuyển thành sprite pixel."
        : "Chọn ảnh để xem trước icon.";
      refreshPreview();
    }
    resetImage.loadFile = handleSourceFile;
    resetImage.hasSource = () => Boolean(sourceFile);
    resetImage.setExisting = function setExistingImage(url) {
      const request = ++version;
      stopAnim();
      bitmap?.close();
      bitmap = null;
      fields.source.value = "";
      bakedImg = url || "";
      if (monsterViewLabel) monsterViewLabel.hidden = !bakedImg;
      if (!bakedImg) {
        bakeCanvas.width = 0;
        bakeCanvas.height = 0;
        preview.getContext("2d").clearRect(0, 0, preview.width, preview.height);
        artStatus.textContent = "Chưa có ảnh sprite. Chọn ảnh nguồn mới nếu muốn tạo.";
        onChange("");
        return;
      }
      artStatus.textContent = "Đang hiển thị sprite hiện tại. Chọn ảnh mới để tạo lại.";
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
          preview.width = preview.height = monsterStyle ? (existing.width >= 512 ? 128 : 64) : enableSparklePreview ? Math.max(96, size * 2) : size;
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

  return { mount, mountImage, drawIcon, buildMonsterSheet, sparkleFromForm, validatePngPayloadSize, MONSTER_SHEET_ANIMATION };
})();
