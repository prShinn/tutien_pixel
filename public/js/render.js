// ════════════════════════════════════════════════════════════════════════════════════════
// FILE: public/js/render.js
// 1. DÙNG ĐỂ LÀM GÌ:
//    - Hệ thống đồ họa Canvas 2D (Graphics & Rendering Engine): Vẽ địa hình đa tầng (ground,
//      objects, elevation), người chơi, quái vật, NPC, cổng portal, hoạt ảnh di chuyển/tấn công,
//      hiệu ứng kỹ năng, sát thương số bay (Floating Damage/Crit), Minimap và la bàn dẫn đường.
// 2. CẤU HÌNH LIÊN QUAN:
//    - CFG.TS (Tile Size), CFG.DS (Display Scale), CFG.ACTOR_W/H, TC (Bảng màu Tile).
//    - Phụ thuộc: State (S), Canvas context (ctx).
// 3. XỬ LÝ VẤN ĐỀ NÀO:
//    - Viewport camera culling (chỉ vẽ đối tượng trong màn hình để tối đa FPS).
//    - Xóa nền ảnh tự động (_removeBg), cache địa hình (buildTerrainCache).
//    - Hit flash chớp trắng, Target lock indicator và vòng sáng mục tiêu.
// ════════════════════════════════════════════════════════════════════════════════════════

const TC = {
  [0]: ["#3a7d38", "#4b9445"],   // GRASS
  [1]: ["#7c786e", "#9b9689"],   // STONE
  [2]: ["#2b7da8", "#419ac6"],   // WATER
  [3]: ["#7c614f", "#b2957a"],   // WALL
  [4]: ["#9c8462", "#b49a74"],   // FLOOR
  [5]: ["#1f662d", "#2e8837"],   // TREE
  [6]: ["#8d7460", "#a89079"],   // MTN
  [7]: ["#b09770", "#c7af86"],   // PLAZA
};

const AUTOTILE_SIZE = 8;
const AUTOTILE_VARIANTS = 4;
// Trạng thái authoritative do BE gắn lên quái (monster.statusEffects); glyph + màu + tên để không chỉ dựa vào màu.
const MONSTER_STATUS_STYLE = {
  stun: { glyph: "!", color: "#ffe066", label: "Choáng" },
  freeze: { glyph: "*", color: "#9be7ff", label: "Đóng băng" },
  root: { glyph: "#", color: "#8fd16a", label: "Trói chân" },
  slow: { glyph: "~", color: "#7aa8ff", label: "Làm chậm" },
  burn: { glyph: "^", color: "#ff8a3d", label: "Thiêu đốt" },
  curse: { glyph: "x", color: "#c38bff", label: "Nguyền rủa" },
  armor_break: { glyph: "/", color: "#ff6b6b", label: "Phá giáp" },
};
const AUTOTILE_ATLAS_URL = "/assets/tilesets/temperate-47.svg";
const ITEM_ATLAS_URL = "./assets/items/item-icons-v2.png";
const NPC_ROLE_ATLAS_URL = "./assets/characters/npc-village-roles-v1.png";
const NPC_SPRITE_BY_ID = Object.freeze({
  npc_huong_dan: { src: "./assets/characters/npc-elder-guide-v2.png", row: 0 },
  npc_shop: { src: "./assets/characters/npc-town-merchant-v2.png", row: 0 },
  npc_truong_thon: { src: "./assets/characters/npc-elder-guide-v2.png", row: 0 },
  npc_tho_ren: { src: NPC_ROLE_ATLAS_URL, row: 0 },
  npc_duoc_su: { src: NPC_ROLE_ATLAS_URL, row: 1 },
  npc_thuong_nhan: { src: "./assets/characters/npc-town-merchant-v2.png", row: 0 },
  npc_giao_dau: { src: NPC_ROLE_ATLAS_URL, row: 2 },
  npc_tien_tram: { src: NPC_ROLE_ATLAS_URL, row: 3 },
  npc_lam_tuan_su: { src: NPC_ROLE_ATLAS_URL, row: 3 },
  npc_an_cu: { src: "./assets/characters/npc-elder-guide-v2.png", row: 0 },
});
const AUTOTILE_DIRECTIONS = [
  { bit: 1, dx: 0, dy: -1 }, { bit: 2, dx: 1, dy: 0 },
  { bit: 4, dx: 0, dy: 1 }, { bit: 8, dx: -1, dy: 0 },
  { bit: 16, dx: 1, dy: -1 }, { bit: 32, dx: 1, dy: 1 },
  { bit: 64, dx: -1, dy: 1 }, { bit: 128, dx: -1, dy: -1 },
];
const AUTOTILE_GROUND_TYPES = [0, 1, 2, 4, 7];

function normalizeAutotileMask(mask) {
  const north = Boolean(mask & 1), east = Boolean(mask & 2), south = Boolean(mask & 4), west = Boolean(mask & 8);
  if (!(north && east)) mask &= ~16;
  if (!(east && south)) mask &= ~32;
  if (!(south && west)) mask &= ~64;
  if (!(west && north)) mask &= ~128;
  return mask;
}

const AUTOTILE_MASKS = Array.from({ length: 256 }, (_, mask) => mask)
  .filter((mask) => normalizeAutotileMask(mask) === mask);
const AUTOTILE_MASK_INDEX = new Map(AUTOTILE_MASKS.map((mask, index) => [mask, index]));
const AUTOTILE_ATLAS_COLUMNS = AUTOTILE_MASKS.length * AUTOTILE_VARIANTS;

function autotileHash(x, y, seed = 0) {
  return (Math.imul(x + 31, 73856093) ^ Math.imul(y + 17, 19349663) ^ Math.imul(seed + 7, 83492791)) >>> 0;
}

const Render = {
  _remoteWalkState: new WeakMap(),
  _autotileAtlas: null,
  _autotileAtlasLoading: false,
  _autotileAtlasFailed: false,
  _cameraZoom: 1,
  MIN_CAMERA_ZOOM: 0.6,
  MAX_CAMERA_ZOOM: 2.0,
  CAMERA_ZOOM_STEP: 0.12,

  baseDisplayScale() {
    const base = Math.max(1, Math.floor(Number(CFG.DS) || 3));
    const width = Math.max(0, Number(cW) || 0);
    const height = Math.max(0, Number(cH) || 0);
    return width >= 640 && height >= 360
      ? base
      : (base >= 2 && width >= 360 && height >= 240 ? Math.min(base, 2) : 1);
  },

  displayScale() {
    const base = this.baseDisplayScale();
    const zoom = Number(this._cameraZoom);
    if (!Number.isFinite(zoom) || Math.abs(zoom - 1) < 0.001) return base;
    return Math.max(1, Math.min(6, Math.round(base * zoom * 100) / 100));
  },

  _syncZoomLabel() {
    if (typeof document === "undefined") return;
    const el = document.getElementById("hud-zoom-state");
    if (el) el.textContent = `${Math.round((Number(this._cameraZoom) || 1) * 100)}%`;
  },

  setCameraZoom(value, { sync = true } = {}) {
    const numeric = Number(value);
    const clamped = Number.isFinite(numeric)
      ? Math.max(this.MIN_CAMERA_ZOOM, Math.min(this.MAX_CAMERA_ZOOM, Math.round(numeric * 100) / 100))
      : 1;
    this._cameraZoom = Math.abs(clamped - 1) < 0.01 ? 1 : clamped;
    this._syncZoomLabel();
    if (sync && typeof Net !== "undefined") Net.syncPreferences?.({ cameraZoom: this._cameraZoom });
    return this._cameraZoom;
  },

  adjustCameraZoom(steps = 1) {
    const count = Number(steps) || 0;
    if (!count) return this._cameraZoom;
    return this.setCameraZoom((Number(this._cameraZoom) || 1) + count * this.CAMERA_ZOOM_STEP);
  },

  resetCameraZoom() {
    return this.setCameraZoom(1);
  },

  initCameraZoom(savedZoom = 1) {
    const parsed = Number(savedZoom);
    return this.setCameraZoom(Number.isFinite(parsed) ? parsed : 1, { sync: false });
  },

  interpolatePlayerPosition(player, alpha = 1) {
    const currentX = Number(player?.px) || 0;
    const currentY = Number(player?.py) || 0;
    const previousX = Number.isFinite(player?.previousPx) ? player.previousPx : currentX;
    const previousY = Number.isFinite(player?.previousPy) ? player.previousPy : currentY;
    const amount = Math.max(0, Math.min(1, Number(alpha) || 0));
    return {
      x: previousX + (currentX - previousX) * amount,
      y: previousY + (currentY - previousY) * amount,
    };
  },

  buildAutotileAtlas() {
    if (this._autotileAtlas) return this._autotileAtlas;
    if (!this._autotileAtlasLoading && !this._autotileAtlasFailed && typeof Image !== "undefined") {
      this._autotileAtlasLoading = true;
      const atlas = new Image();
      atlas.onload = () => {
        this._autotileAtlasLoading = false;
        if (atlas.naturalWidth !== AUTOTILE_ATLAS_COLUMNS * AUTOTILE_SIZE
          || atlas.naturalHeight !== AUTOTILE_GROUND_TYPES.length * AUTOTILE_SIZE) {
          this._autotileAtlasFailed = true;
          return;
        }
        this._autotileAtlas = atlas;
        if (S.tiles?.length && S.mapW && S.mapH) this.buildTerrainCache();
      };
      atlas.onerror = () => {
        this._autotileAtlasLoading = false;
        this._autotileAtlasFailed = true;
      };
      atlas.src = AUTOTILE_ATLAS_URL;
    }
    return this._autotileAtlas;
  },

  buildTerrainCache() {
    if (!S.tiles?.length || !S.mapW || !S.mapH) return;
    const terrain = document.createElement("canvas");
    terrain.width = S.mapW;
    terrain.height = S.mapH;
    const terrainCtx = terrain.getContext("2d");
    if (!terrainCtx) return;
    terrainCtx.imageSmoothingEnabled = false;
    terrainCtx.clearRect(0, 0, S.mapW, S.mapH);

    const atlas = this.buildAutotileAtlas();
    const cellSize = AUTOTILE_SIZE;
    const columns = Math.ceil(S.mapW / cellSize);
    const rows = Math.ceil(S.mapH / cellSize);
    const kinds = Array.from({ length: rows }, () => Array(columns).fill(0));
    const groundAt = (x, y) => {
      const composite = Number(S.tiles?.[y]?.[x] ?? 0);
      const value = Number(S.groundTiles?.[y]?.[x] ?? ([3, 5, 6].includes(composite) ? 0 : composite));
      return AUTOTILE_GROUND_TYPES.includes(value) ? value : 0;
    };

    const isWaterTile = (x, y) => x >= 0 && y >= 0 && x < S.mapW && y < S.mapH
      && Number(S.tiles?.[y]?.[x] ?? 0) === 2;
    const isSolidObj = (x, y) => {
      const comp = Number(S.tiles?.[y]?.[x] ?? 0);
      const rawObj = Number(S.objectTiles?.[y]?.[x] ?? ([3, 5, 6].includes(comp) ? comp : -1));
      return rawObj === 3 || rawObj === 5 || rawObj === 6;
    };
    let hasWater = false;

    // Keep the 1px map/collision grid intact; classify 8x8 regions for non-water ground rendering only.
    for (let tileY = 0; tileY < rows; tileY += 1) {
      for (let tileX = 0; tileX < columns; tileX += 1) {
        const counts = Array(8).fill(0);
        const endY = Math.min(S.mapH, (tileY + 1) * cellSize);
        const endX = Math.min(S.mapW, (tileX + 1) * cellSize);
        let waterPixels = 0;
        let cellPixels = 0;
        for (let y = tileY * cellSize; y < endY; y += 1) {
          for (let x = tileX * cellSize; x < endX; x += 1) {
            cellPixels += 1;
            if (isWaterTile(x, y)) {
              waterPixels += 1;
              hasWater = true;
            }
            const type = groundAt(x, y);
            counts[type] += 1;
          }
        }
        if (cellPixels > 0 && waterPixels === cellPixels) {
          kinds[tileY][tileX] = 2;
        } else {
          let dominant = 0, dominantCount = -1;
          for (const type of [0, 1, 4, 7]) {
            const count = counts[type];
            if (count > dominantCount) { dominant = type; dominantCount = count; }
          }
          kinds[tileY][tileX] = dominant;
        }
      }
    }

    if (atlas) {
      const typeRows = new Map(AUTOTILE_GROUND_TYPES.map((type, index) => [type, index]));
      for (let tileY = 0; tileY < rows; tileY += 1) {
        for (let tileX = 0; tileX < columns; tileX += 1) {
          const type = kinds[tileY][tileX];
          let mask = 0;
          for (const direction of AUTOTILE_DIRECTIONS) {
            if (kinds[tileY + direction.dy]?.[tileX + direction.dx] === type) mask |= direction.bit;
          }
          mask = normalizeAutotileMask(mask);
          const maskIndex = AUTOTILE_MASK_INDEX.get(mask) ?? 0;
          const variant = autotileHash(tileX, tileY, type) % AUTOTILE_VARIANTS;
          const sourceX = (maskIndex * AUTOTILE_VARIANTS + variant) * cellSize;
          const sourceY = typeRows.get(type) * cellSize;
          terrainCtx.drawImage(atlas, sourceX, sourceY, cellSize, cellSize, tileX * cellSize, tileY * cellSize, cellSize, cellSize);
        }
      }
    } else {
      const fallbackColors = {
        0: [58, 125, 56], 1: [124, 120, 110], 2: [43, 125, 168], 4: [156, 132, 98], 7: [176, 151, 112],
      };
      const fallback = terrainCtx.createImageData(S.mapW, S.mapH);
      for (let y = 0; y < S.mapH; y += 1) {
        for (let x = 0; x < S.mapW; x += 1) {
          const color = fallbackColors[groundAt(x, y)] || fallbackColors[0];
          const index = (y * S.mapW + x) * 4;
          fallback.data[index] = color[0];
          fallback.data[index + 1] = color[1];
          fallback.data[index + 2] = color[2];
          fallback.data[index + 3] = 255;
        }
      }
      terrainCtx.putImageData(fallback, 0, 0);
    }

    // Reapply ground tufts, wildflowers, terraced walls and pre-baked scenery chunks when WorldArt is present.
    if (typeof WorldArt !== "undefined") {
      WorldArt.decorateTerrainCanvas(terrainCtx, S);
      WorldArt.buildScenery(S);
    } else {
      const overlay = terrainCtx.createImageData(S.mapW, S.mapH);
      const objectColors = {
        3: [[98, 75, 60], [124, 97, 79], [178, 149, 122]],
        5: [[21, 69, 36], [30, 101, 45], [46, 136, 55]],
        6: [[109, 89, 73], [143, 119, 98], [168, 144, 121]],
      };
      for (let y = 0; y < S.mapH; y += 1) {
        for (let x = 0; x < S.mapW; x += 1) {
          const composite = Number(S.tiles?.[y]?.[x] ?? 0);
          const rawObject = Number(S.objectTiles?.[y]?.[x] ?? ([3, 5, 6].includes(composite) ? composite : -1));
          const elevation = Math.max(0, Number(S.elevationTiles?.[y]?.[x] || 0) || 0);
          const index = (y * S.mapW + x) * 4;
          if (objectColors[rawObject]) {
            const palette = objectColors[rawObject];
            const hash = autotileHash(x, y, rawObject) % 23;
            const color = palette[hash < 3 ? 0 : hash < 17 ? 1 : 2];
            const hasSameNeighbor = S.objectTiles?.[y - 1]?.[x] === rawObject
              || S.objectTiles?.[y + 1]?.[x] === rawObject
              || S.objectTiles?.[y]?.[x - 1] === rawObject
              || S.objectTiles?.[y]?.[x + 1] === rawObject;
            const shade = !hasSameNeighbor && rawObject !== 5 ? 0.76 : 1;
            const lift = Math.min(20, elevation * 5);
            overlay.data[index] = Math.min(255, Math.round(color[0] * shade + lift));
            overlay.data[index + 1] = Math.min(255, Math.round(color[1] * shade + lift));
            overlay.data[index + 2] = Math.min(255, Math.round(color[2] * shade + lift));
            overlay.data[index + 3] = 255;
          } else if (elevation) {
            overlay.data[index] = 235;
            overlay.data[index + 1] = 225;
            overlay.data[index + 2] = 190;
            overlay.data[index + 3] = Math.min(72, Math.round(elevation * 18));
          }
        }
      }
      const overlayCanvas = document.createElement("canvas");
      overlayCanvas.width = S.mapW;
      overlayCanvas.height = S.mapH;
      const overlayCtx = overlayCanvas.getContext("2d");
      if (overlayCtx) {
        overlayCtx.putImageData(overlay, 0, 0);
        terrainCtx.drawImage(overlayCanvas, 0, 0);
      }
    }
    // Exact 1x1 water & dry bank reconciliation so visuals match isSolid()/BE walkable() pixel-for-pixel.
    if (hasWater) {
      const waterImage = terrainCtx.createImageData(S.mapW, S.mapH);
      const wData = waterImage.data;
      for (let y = 0; y < S.mapH; y += 1) {
        for (let x = 0; x < S.mapW; x += 1) {
          const idx = (y * S.mapW + x) * 4;
          if (isWaterTile(x, y)) {
            const north = isWaterTile(x, y - 1);
            const south = isWaterTile(x, y + 1);
            const west = isWaterTile(x - 1, y);
            const east = isWaterTile(x + 1, y);
            if (!north) {
              wData[idx] = 28; wData[idx + 1] = 87; wData[idx + 2] = 122; wData[idx + 3] = 255;
            } else if (!south || !west || !east) {
              wData[idx] = 35; wData[idx + 1] = 107; wData[idx + 2] = 148; wData[idx + 3] = 255;
            } else {
              const h = autotileHash(x, y, 2) % 19;
              if (h < 2) {
                wData[idx] = 65; wData[idx + 1] = 154; wData[idx + 2] = 198; wData[idx + 3] = 255;
              } else if (h === 2) {
                wData[idx] = 31; wData[idx + 1] = 97; wData[idx + 2] = 136; wData[idx + 3] = 255;
              } else {
                wData[idx] = 43; wData[idx + 1] = 125; wData[idx + 2] = 168; wData[idx + 3] = 255;
              }
            }
          } else if (groundAt(x, y) === 0 && !isSolidObj(x, y)
            && (isWaterTile(x - 1, y) || isWaterTile(x + 1, y) || isWaterTile(x, y - 1) || isWaterTile(x, y + 1))) {
            wData[idx] = 198; wData[idx + 1] = 174; wData[idx + 2] = 125; wData[idx + 3] = 210;
          }
        }
      }
      const waterCanvas = document.createElement("canvas");
      waterCanvas.width = S.mapW;
      waterCanvas.height = S.mapH;
      const waterCtx = waterCanvas.getContext("2d");
      if (waterCtx) {
        waterCtx.putImageData(waterImage, 0, 0);
        terrainCtx.drawImage(waterCanvas, 0, 0);
      }
    }
    S.terrainCanvas = terrain;
    const mini = document.createElement("canvas");
    mini.width = 144; mini.height = 96;
    const miniCtx = mini.getContext("2d");
    miniCtx.imageSmoothingEnabled = false;
    miniCtx.drawImage(terrain, 0, 0, mini.width, mini.height);
    S.miniTerrainCanvas = mini;
  },

  frame(dt = 1000 / 60, alpha = 1, timestamp = performance.now()) {
    const p = S.player;
    if (!p) return;
    
    const ts = CFG.TS, ds = this.displayScale();
    const lcW = cW / ds, lcH = cH / ds; // Logical Canvas Size
    const localPosition = this.interpolatePlayerPosition(p, alpha);
    
    // Giữ cùng nhịp bám camera giữa màn hình 30, 60 và 120 FPS.
    const cameraFollow = 1 - Math.exp(-Math.max(0, Number(dt) || 0) / 80);
    // Camera bám cùng mẫu vị trí đang vẽ để không đuổi trước nhân vật một fixed tick.
    S.cam.x = lerp(S.cam.x, localPosition.x - lcW / 2, cameraFollow);
    S.cam.y = lerp(S.cam.y, localPosition.y - lcH / 2, cameraFollow);
    // Map nhỏ hơn khung nhìn (vd. map alpha 160×120 ở DS=3): căn giữa thay vì dồn về góc trên trái.
    const mapPxW = S.mapW * ts, mapPxH = S.mapH * ts;
    S.cam.x = mapPxW <= lcW ? (mapPxW - lcW) / 2 : Math.max(0, Math.min(mapPxW - lcW, S.cam.x));
    S.cam.y = mapPxH <= lcH ? (mapPxH - lcH) / 2 : Math.max(0, Math.min(mapPxH - lcH, S.cam.y));
    
    const shakePower = S.cameraShake?.until > Date.now() ? Number(S.cameraShake.power || 0) : 0;
    const cx = S.cam.x + (shakePower ? (Math.random() - 0.5) * shakePower : 0);
    const cy = S.cam.y + (shakePower ? (Math.random() - 0.5) * shakePower : 0);
    ctx.clearRect(0, 0, cW, cH);
    if (mapPxW < lcW || mapPxH < lcH) {
      ctx.fillStyle = "#1f3322";
      ctx.fillRect(0, 0, cW, cH);
    }

    if (!S.tiles || S.tiles.length === 0) {
      ctx.fillStyle = "#fff"; ctx.font = "12px monospace"; ctx.textAlign = "center";
      ctx.fillText("ĐANG NẠP THẾ GIỚI...", cW / 2, cH / 2);
      return;
    }
    
    ctx.save();
    ctx.scale(ds, ds);
    
    const tx0 = Math.max(0, Math.floor(cx / ts)),
          ty0 = Math.max(0, Math.floor(cy / ts));
    const tx1 = Math.min(S.mapW - 1, tx0 + Math.ceil(lcW / ts) + 1),
          ty1 = Math.min(S.mapH - 1, ty0 + Math.ceil(lcH / ts) + 1);
          
    if (!S.terrainCanvas) Render.buildTerrainCache();
    if (S.terrainCanvas) {
      const sourceX = Math.max(0, Math.floor(cx));
      const sourceY = Math.max(0, Math.floor(cy));
      const sourceW = Math.max(1, Math.min(Math.ceil(lcW) + 2, S.mapW - sourceX));
      const sourceH = Math.max(1, Math.min(Math.ceil(lcH) + 2, S.mapH - sourceY));
      ctx.drawImage(S.terrainCanvas, sourceX, sourceY, sourceW, sourceH, sourceX - cx, sourceY - cy, sourceW, sourceH);
    } else {
      for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
        if (S.tiles[ty] && S.tiles[ty][tx] !== undefined) Render.tile(S.tiles[ty][tx], tx * ts - cx, ty * ts - cy, tx, ty);
      }
    }
    
    // Draw entities
    if (p.targetMovePos) {
      const destX = p.targetMovePos.x * ts + ts / 2 - cx;
      const destY = p.targetMovePos.y * ts + ts / 2 - cy;
      const pulse = 0.5 + 0.5 * Math.sin(S.animT * 0.008);
      ctx.save();
      ctx.strokeStyle = `rgba(0, 210, 211, ${0.4 + pulse * 0.4})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(destX, destY, 4 + pulse * 2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = `rgba(0, 210, 211, ${0.2 + pulse * 0.2})`;
      ctx.fill();
      ctx.restore();
    }
    for (const portal of S.portals) if (portal.tenMapDen) Render.portal(portal, cx, cy);
    const renderTime = timestamp - (typeof EntitySnapshots !== "undefined" ? EntitySnapshots.delayMs : 100);
    const interpolated = (entity) => typeof EntitySnapshots !== "undefined"
      ? EntitySnapshots.sample(entity, renderTime)
      : { x: entity.px, y: entity.py };
    const positionForCaster = (actor) => actor === p ? localPosition : interpolated(actor);
    // Cast preparation, danger telegraphs, click-to-move marker and self support render beneath actors.
    Render.drawTelegraphs(cx, cy);
    if (!p.combatMove && p.isMoving && (p.movePath?.length || p.targetMovePos)) {
      const dest = p.movePath?.length ? p.movePath[p.movePath.length - 1] : p.targetMovePos;
      if (dest && Number.isFinite(Number(dest.x)) && Number.isFinite(Number(dest.y))) {
        const mx = (Number(dest.x) + 0.5) * ts - cx;
        const my = (Number(dest.y) + 0.5) * ts - cy;
        const pulse = 0.5 + 0.5 * Math.sin(S.animT * 0.012);
        ctx.save();
        ctx.strokeStyle = `rgba(126, 242, 154, ${(0.45 + pulse * 0.4).toFixed(2)})`;
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.ellipse(mx, my, 3.2 + pulse * 1.4, 1.5 + pulse * 0.6, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }
    if (typeof SkillVFX !== "undefined") SkillVFX.draw(cx, cy, "behind", positionForCaster, ds);
    const drawables = [];
    const cullPad = 56;
    const cullMinX = cx - cullPad, cullMaxX = cx + lcW + cullPad;
    const cullMinY = cy - cullPad, cullMaxY = cy + lcH + cullPad;
    let drawOrder = 0;
    for (const drop of S.groundItems || []) {
      const x = Number(drop.x || 0) * ts + ts / 2;
      const y = Number(drop.y || 0) * ts + ts / 2;
      if (x < cullMinX || x > cullMaxX || y < cullMinY || y > cullMaxY) continue;
      drawables.push({ y, order: 0, sequence: drawOrder++, draw: () => Render.groundLoot(drop, cx, cy) });
    }
    for (const npc of S.npcs) {
      const npx = Number(npc.px), npy = Number(npc.py);
      if (npx < cullMinX || npx > cullMaxX || npy < cullMinY || npy > cullMaxY) continue;
      drawables.push({ y: npy, order: 1, sequence: drawOrder++, draw: () => Render.npc(npc, cx, cy) });
    }
    const monsterRenderNow = Date.now();
    for (const monster of S.monsters) {
      if (monster.dead && !(Number(monster.deathUntil) > monsterRenderNow)) continue;
      const position = interpolated(monster);
      const mx = position?.x ?? monster.px, my = position?.y ?? monster.py;
      if (mx < cullMinX || mx > cullMaxX || my < cullMinY || my > cullMaxY) continue;
      const height = Number(monster.animation?.height || monster.size || 18);
      const view = { ...monster, px: mx, py: my };
      drawables.push({ y: my + height * 0.32, order: 2, sequence: drawOrder++, draw: () => Render.monster(view, cx, cy) });
    }
    for (const [, other] of S.players) {
      const position = interpolated(other);
      const px = position?.x ?? other.px, py = position?.y ?? other.py;
      const previous = this._remoteWalkState.get(other);
      const remoteMoving = Number(other.moveUntil || 0) > monsterRenderNow || (other.moveUntil === undefined && Boolean(other.isMoving));
      other.isMoving = remoteMoving;
      let walkDistance = 0;
      if (remoteMoving) {
        walkDistance = Number(previous?.walkDistance ?? other.walkDistance) || 0;
        if (previous) walkDistance += Math.hypot(px - previous.x, py - previous.y);
      }
      this._remoteWalkState.set(other, { x: px, y: py, walkDistance });
      if (px < cullMinX || px > cullMaxX || py < cullMinY || py > cullMaxY) continue;
      const view = { ...other, px, py, walkDistance };
      drawables.push({ y: py, order: 3, sequence: drawOrder++, draw: () => Render.otherPlayer(view, cx, cy) });
    }
    const tint = p.root ? p.root.color : "#f6e96b";
    drawables.push({ y: localPosition.y, order: 4, sequence: drawOrder++, draw: () => Render.player(localPosition.x - cx, localPosition.y - cy, tint, p) });
    if (typeof WorldArt !== "undefined") {
      drawOrder = WorldArt.collectVisibleProps(cx, cy, lcW, lcH, drawables, drawOrder);
    }
    Render.sortDrawables(drawables);
    for (const drawable of drawables) drawable.draw();
    Render.drawCombatFx(cx, cy);
    if (typeof SkillVFX !== "undefined") SkillVFX.draw(cx, cy, "front", positionForCaster, ds);
    if (typeof WorldArt !== "undefined" && (typeof VisualEffects === "undefined" || VisualEffects.arePersistentEffectsEnabled())) {
      WorldArt.drawAmbientPetals(ctx, lcW, lcH, timestamp, this._prefersReducedMotion);
    }

    // KPAH Name Tags & HP Bar (giữ thoáng như ảnh minh họa: chỉ hiện thanh máu khi bị mất máu hoặc Tàn sát)
    const localMounted = typeof WorldArt !== "undefined"
      && WorldArt.shouldShowMount(p, p.animUntil > Date.now() ? p.animState : (p.isMoving ? "walk" : "idle"), Number(p.hp) <= 0);
    Render.playerNameTag(localPosition.x - cx, localPosition.y - cy - (localMounted ? 5 : 0), p,
      S.pkMode === "TAN_SAT" ? "#ff5a4e" : "#f6e96b");

    // Vẽ thanh máu mini cho người chơi khi cần
    if (S.pkMode === "TAN_SAT" || Number(p.hp) < Number(p.maxHp || 1)) {
      const pw = CFG.ACTOR_W;
      const playerBarY = localPosition.y - cy - (Number(p.animation?.height) || CFG.ACTOR_H) - (localMounted ? 6 : 1);
      ctx.fillStyle = "#1a120b"; ctx.fillRect(localPosition.x - cx - pw/2 - 0.5, playerBarY - 0.5, pw + 1, 3);
      ctx.fillStyle = "#d9483b"; ctx.fillRect(localPosition.x - cx - pw/2, playerBarY, pw * (Math.max(0, p.hp)/Math.max(1, p.maxHp)), 2);
    }

    // Vẽ KPAH Floating Damage Text (căn giữa, pop-scale khi CRIT)
    for (const ft of S.floatingTexts) {
      const alpha = Math.max(0, ft.life / ft.maxLife);
      ctx.save();
      ctx.textAlign = "center";
      if (ft.kind === "breakthrough") {
        ctx.font = "bold 13px monospace";
        ctx.lineWidth = 2.5;
      } else if (ft.isCrit) {
        ctx.font = "bold 9px monospace";
        ctx.lineWidth = 2;
      } else if (ft.kind === "skill") {
        ctx.font = "bold 4px monospace";
        ctx.lineWidth = 0.8;
      } else {
        ctx.font = "bold 7.5px monospace";
        ctx.lineWidth = 1.8;
      }
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      ctx.strokeStyle = "#000000";
      const fx = ft.x - cx;
      const fy = ft.y - cy;
      if (ft.isCrit && !this._prefersReducedMotion) {
        const age = Math.max(0, (ft.maxLife || 1000) - ft.life);
        const pop = age < 130 ? (1.28 - (age / 130) * 0.28) : 1;
        if (pop > 1.01) {
          ctx.translate(fx, fy);
          ctx.scale(pop, pop);
          ctx.strokeText(ft.text, 0, 0);
          ctx.fillStyle = ft.color || "#ffffff";
          ctx.fillText(ft.text, 0, 0);
          ctx.restore();
          continue;
        }
      }
      ctx.strokeText(ft.text, fx, fy);
      ctx.fillStyle = ft.color || "#ffffff";
      ctx.fillText(ft.text, fx, fy);
      ctx.restore();
    }
    
    ctx.restore();

    // Portal hint (vẽ trên màn hình canvas thực tế sau restore để không bị scale 3x)
    if (Array.isArray(S.portals) && S.portals.length) {
      let nearest = null, bestDist = Infinity;
      const screenCenterX = cW / 2, screenCenterY = cH / 2;
      for (const portal of S.portals) {
        if (!portal.tenMapDen && !portal.denMap && !portal.toMap) continue;
        const screenPx = (portal.x * ts + ts / 2 - cx) * ds;
        const screenPy = (portal.y * ts + ts / 2 - cy) * ds;
        // Nếu cổng đã hiển thị trong màn hình, không cần vẽ la bàn chỉ hướng
        if (screenPx >= 35 && screenPx <= cW - 35 && screenPy >= 35 && screenPy <= cH - 35) continue;
        const dx = screenPx - screenCenterX;
        const dy = screenPy - screenCenterY;
        const d = dx * dx + dy * dy;
        if (d < bestDist) {
          bestDist = d;
          nearest = { portal, dx, dy, screenPx, screenPy };
        }
      }
      if (nearest) Render.portalHint(nearest, screenCenterX, screenCenterY, cW, cH);
    }

    Render.miniMap(timestamp);
  },

  miniMap(now = Date.now(), force = false) {
    let map = this._miniCanvas;
    if (!map || map.isConnected === false) {
      map = document.getElementById("mini-map");
      this._miniCanvas = map || null;
      this._miniCtx = map ? map.getContext("2d") : null;
      this._miniLastAt = 0;
      this._miniMapKey = "";
    }
    if (!map || !S.tiles?.length) return;
    const mapKey = `${S.mapCode}:${S.mapVersion}`;
    if (!force && this._miniMapKey === mapKey && now - (this._miniLastAt || 0) < 100) return;
    this._miniLastAt = now;
    this._miniMapKey = mapKey;
    const mini = this._miniCtx || map.getContext("2d");
    const w = map.width, h = map.height;
    const sx = w / Math.max(1, S.mapW), sy = h / Math.max(1, S.mapH);
    mini.clearRect(0, 0, w, h);
    if (S.miniTerrainCanvas) mini.drawImage(S.miniTerrainCanvas, 0, 0, w, h);

    // 1. Cổng không gian (hình thoi phát sáng bằng halo, không dùng shadowBlur)
    const portalPulse = Math.sin(S.animT * 0.005) * 1;
    for (const portal of S.portals || []) {
      const px = (portal.x + 0.5) * sx;
      const py = (portal.y + 0.5) * sy;
      const sz = Math.max(3, 4 + portalPulse);
      mini.beginPath();
      mini.moveTo(px, py - sz - 2);
      mini.lineTo(px + sz + 2, py);
      mini.lineTo(px, py + sz + 2);
      mini.lineTo(px - sz - 2, py);
      mini.closePath();
      mini.fillStyle = "rgba(0, 210, 211, 0.35)";
      mini.fill();

      mini.beginPath();
      mini.moveTo(px, py - sz);
      mini.lineTo(px + sz, py);
      mini.lineTo(px, py + sz);
      mini.lineTo(px - sz, py);
      mini.closePath();
      mini.fillStyle = "#48dbfb";
      mini.fill();
      mini.strokeStyle = "#ffffff";
      mini.lineWidth = 1;
      mini.stroke();
    }

    // 1.5. NPC thôn làng (chấm xanh ngọc kem sáng)
    for (const npc of S.npcs || []) {
      const nx = (Number(npc.x || 0) + 0.5) * sx;
      const ny = (Number(npc.y || 0) + 0.5) * sy;
      mini.fillStyle = "#1a120b";
      mini.fillRect(nx - 2, ny - 2, 4, 4);
      mini.fillStyle = npc.type === "shop" ? "#f4d675" : "#8be680";
      mini.fillRect(nx - 1, ny - 1, 2, 2);
    }

    // 2. Quái vật (chuẩn hóa tọa độ theo tile, vẽ vòng đỏ khi là mục tiêu được nhắm)
    for (const monster of S.monsters || []) {
      if (monster.dead) continue;
      const mx = (monster.px !== undefined ? monster.px / CFG.TS : monster.x) * sx;
      const my = (monster.py !== undefined ? monster.py / CFG.TS : monster.y) * sy;
      const isTarget = Boolean(S.target && (S.target === monster || S.target.id === monster.id));

      if (isTarget) {
        mini.strokeStyle = "#ff3838";
        mini.lineWidth = 1.5;
        mini.beginPath();
        mini.arc(mx, my, 4 + Math.sin(S.animT * 0.01) * 1.5, 0, Math.PI * 2);
        mini.stroke();
      } else if (monster.type === "BOSS") {
        mini.strokeStyle = "rgba(255, 204, 72, 0.85)";
        mini.lineWidth = 1.1;
        mini.beginPath();
        mini.arc(mx, my, 4.5 + Math.sin(S.animT * 0.008) * 1.1, 0, Math.PI * 2);
        mini.stroke();
      }

      mini.fillStyle = isTarget ? "#ff3838" : (monster.type === "BOSS" ? "#d43f72" : (monster.type === "ELITE" ? "#ff9f43" : "#ee5253"));
      const dotSz = monster.type === "BOSS" ? 4 : (monster.type === "ELITE" || isTarget ? 3 : 2);
      mini.fillRect(mx - dotSz / 2, my - dotSz / 2, dotSz, dotSz);
    }

    // 3. Người chơi khác (đồng đội tổ đội màu xanh lá ngọc, người chơi thường màu xanh lam)
    if (S.players && S.players.size > 0) {
      const hasParty = typeof PartyUI !== "undefined" && Boolean(S.party?.members?.length);
      for (const [, op] of S.players) {
        const opx = (op.px !== undefined ? op.px / CFG.TS : op.x) * sx;
        const opy = (op.py !== undefined ? op.py / CFG.TS : op.y) * sy;
        const isAlly = hasParty && PartyUI.isTeammate(op);
        mini.fillStyle = isAlly ? "rgba(46, 204, 113, 0.38)" : "rgba(84, 160, 255, 0.32)";
        mini.beginPath();
        mini.arc(opx, opy, isAlly ? 5 : 4.5, 0, Math.PI * 2);
        mini.fill();
        mini.fillStyle = isAlly ? "#2ecc71" : "#54a0ff";
        mini.beginPath();
        mini.arc(opx, opy, 2.5, 0, Math.PI * 2);
        mini.fill();
        mini.strokeStyle = "#ffffff";
        mini.lineWidth = 0.8;
        mini.stroke();
      }
    }

    // 3.5. Đường đích di chuyển trên minimap
    if (S.player && (S.player.movePath?.length || S.player.targetMovePos)) {
      const dest = S.player.movePath?.length ? S.player.movePath[S.player.movePath.length - 1] : S.player.targetMovePos;
      if (dest && Number.isFinite(Number(dest.x)) && Number.isFinite(Number(dest.y))) {
        const plx = (S.player.x + 0.5) * sx;
        const ply = (S.player.y + 0.5) * sy;
        const dx = (Number(dest.x) + 0.5) * sx;
        const dy = (Number(dest.y) + 0.5) * sy;
        mini.strokeStyle = "rgba(126, 242, 154, 0.65)";
        mini.lineWidth = 1;
        if (typeof mini.setLineDash === "function") mini.setLineDash([2, 2]);
        mini.beginPath();
        mini.moveTo(plx, ply);
        mini.lineTo(dx, dy);
        mini.stroke();
        if (typeof mini.setLineDash === "function") mini.setLineDash([]);
        mini.fillStyle = "#7ef29a";
        mini.beginPath();
        mini.arc(dx, dy, 2.2, 0, Math.PI * 2);
        mini.fill();
      }
    }

    // 4. Bản thân người chơi (chấm vàng kim có halo sắc nét)
    if (S.player) {
      const plx = (S.player.x + 0.5) * sx;
      const ply = (S.player.y + 0.5) * sy;
      mini.fillStyle = "rgba(243, 156, 18, 0.38)";
      mini.beginPath();
      mini.arc(plx, ply, 5.8, 0, Math.PI * 2);
      mini.fill();
      mini.fillStyle = "#fff3c4";
      mini.beginPath();
      mini.arc(plx, ply, 3.5, 0, Math.PI * 2);
      mini.fill();
      mini.strokeStyle = "#f39c12";
      mini.lineWidth = 1.2;
      mini.stroke();
    }
  },

  sortDrawables(drawables) {
    return drawables.sort((a, b) => (a.y - b.y) || (a.order - b.order) || (a.sequence - b.sequence));
  },

  tile(t, sx, sy, tx = 0, ty = 0) {
    const ts = CFG.TS;
    const fsx = Math.floor(sx), fsy = Math.floor(sy);
    const layered = Array.isArray(S.groundTiles?.[ty]);
    const ground = layered ? S.groundTiles[ty][tx] : ([3, 5, 6].includes(t) ? 0 : t);
    const object = layered ? Number(S.objectTiles?.[ty]?.[tx] ?? -1) : ([3, 5, 6].includes(t) ? t : -1);
    const c = TC[ground] || ["#333", "#444"];
    const hash = Math.abs(Math.imul(tx + 37, 73856093) ^ Math.imul(ty + 11, 19349663)) % 17;
    
    ctx.fillStyle = c[0];
    ctx.fillRect(fsx, fsy, ts, ts);

    const elevation = Number(S.elevationTiles?.[ty]?.[tx] || 0);
    if (elevation) {
      ctx.fillStyle = `rgba(235,225,190,${elevation * .045})`;
      ctx.fillRect(fsx, fsy, ts, ts);
    }

    ctx.fillStyle = c[1];
    if (ground === 0 && hash > 9) {
      ctx.fillRect(fsx + 2 + hash % 3, fsy + 3, 1, 2);
    } else if (ground === 2) {
      ctx.globalAlpha = 0.5;
      ctx.fillRect(fsx + hash % 3, fsy + 2 + Math.floor(Math.sin(S.animT * .002 + tx) * 1), 5, 1);
      if (hash > 8) ctx.fillRect(fsx + 3, fsy + 6, 3, 1);
      ctx.globalAlpha = 1.0;
    }

    const groundAt = (x, y) => S.groundTiles?.[y]?.[x] ?? S.tiles?.[y]?.[x];
    if (ground !== 2 && layered) {
      ctx.fillStyle = "rgba(190,168,99,.72)";
      if (groundAt(tx, ty - 1) === 2) ctx.fillRect(fsx, fsy, ts, 1);
      if (groundAt(tx, ty + 1) === 2) ctx.fillRect(fsx, fsy + ts - 1, ts, 1);
      if (groundAt(tx - 1, ty) === 2) ctx.fillRect(fsx, fsy, 1, ts);
      if (groundAt(tx + 1, ty) === 2) ctx.fillRect(fsx + ts - 1, fsy, 1, ts);
    }

    if (object === 3) {
      ctx.fillStyle = TC[3][0];
      ctx.fillRect(fsx, fsy, ts, ts);
      ctx.fillStyle = "rgba(0,0,0,0.2)";
      ctx.fillRect(fsx, fsy, ts, 1);
      ctx.fillRect(fsx, fsy, 1, ts);
    } else if (object === 5) {
      ctx.fillStyle = "#1a1208";
      ctx.fillRect(fsx + 3, fsy + 5, 2, 3);
      ctx.fillStyle = hash % 2 ? "#245222" : "#2d6029";
      ctx.fillRect(fsx + 1, fsy + 2, 6, 3);
      ctx.fillRect(fsx + 2, fsy + 1, 4, 5);
    } else if (object === 6) {
      ctx.fillStyle = TC[6][0];
      ctx.beginPath();
      ctx.moveTo(fsx, fsy + ts);
      ctx.lineTo(fsx + 4, fsy + 1);
      ctx.lineTo(fsx + ts, fsy + ts);
      ctx.fill();
      ctx.fillStyle = TC[6][1];
      ctx.beginPath();
      ctx.moveTo(fsx + 3, fsy + 3);
      ctx.lineTo(fsx + 4, fsy + 1);
      ctx.lineTo(fsx + 5, fsy + 4);
      ctx.fill();
    } else if (ground === 1 && hash > 6) {
      ctx.globalAlpha = .35;
      ctx.fillRect(fsx + 2, fsy + 3 + hash % 2, 4, 1);
      ctx.globalAlpha = 1;
    }
  },

  // Quãng đường (đơn vị world, TS=1) cho mỗi khung đi bộ. Nhân vật rộng ~14 đơn vị và đi ~44 đơn vị/s,
  // nên 5 đơn vị/khung ≈ 9 khung/s: một lần click ngắn vẫn thấy đủ vòng bước chân.
  walkFrameDistance: 5,
  // Nhịp đứng yên: thứ tự khung mở mắt của hàng idle và thời gian mỗi khung (quái dùng 220ms).
  idleCycle: [0, 1, 3, 1],
  idleFrameMs: 240,

  walkCycle(actor) {
    // Keep quarter-stride timing for the body motion and footfall effects.
    return Math.max(0, Number(actor?.walkDistance || 0)) / this.walkFrameDistance;
  },

  walkFrame(actor) {
    const columns = actor?.animation?.kind === "grid"
      ? Math.max(1, Math.floor(Number(actor.animation.cols) || 4))
      : 4;
    // Chạy đủ các khung của hàng đi bộ (0→1→2→3): khung 1 và 3 là hai bước chân dài,
    // mỗi khung ứng với 1/4 sải bước nên chân đổi đúng nhịp nhún của thân (walkPhase).
    return Math.floor(this.walkCycle(actor)) % columns;
  },

  walkPhase(actor) {
    return (this.walkCycle(actor) % 4) * (Math.PI / 2);
  },

  _weaponStyles: new WeakMap(),
  _weaponKinds: Object.freeze({
    sword: "sword", blade: "saber", saber: "saber", spear: "spear", staff: "staff",
    rod: "staff", wand: "wand", book: "book", bow: "bow", crossbow: "crossbow", hammer: "hammer", mace: "mace",
    club: "mace", fist: "fist",
  }),

  weaponAttackStyle(actor) {
    const weapon = actor?.equipment?.weapon;
    // No weapon equipped: hold the profession's symbolic weapon (visual only, damage stays server-side).
    if (!weapon || typeof weapon !== "object") return { MELEE: "sword", ARCHER: "bow", MAGE: "staff" }[actor?.profession] || "fist";
    const kind = String(weapon.weaponKind || weapon.basicAttack?.style || "").toLowerCase();
    if (Object.hasOwn(this._weaponKinds, kind)) return this._weaponKinds[kind];
    const cached = this._weaponStyles.get(weapon);
    if (cached) return cached;
    const normalize = (value) => String(value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
    const type = normalize([weapon.weaponType, weapon.kind].filter(Boolean).join(" "));
    const name = normalize([weapon.name, weapon.tenDo].filter(Boolean).join(" "));
    const code = normalize([weapon.itemCode, weapon.code, weapon.id].filter(Boolean).join(" "));
    const identity = `${type} ${name} ${code}`;
    let style = "sword";
    if (/crossbow|(?:^|[\s_])no(?:$|[\s_])/.test(identity)) style = "crossbow";
    else if (/cung|bow/.test(identity)) style = "bow";
    else if (/spear|qiang|(?:^|[\s_])thuong(?:$|[\s_])/.test(identity)) style = "spear";
    else if (/truong|staff|rod/.test(identity) || /(^|\s|_)con(_|\s|$)/.test(code)) style = "staff";
    else if (/chuy|gay_gai|mace|club|dia_cui/.test(identity)) style = "mace";
    else if (/bua|hammer/.test(identity)) style = "hammer";
    else if (/dao|saber|cleaver/.test(identity)) style = "saber";
    this._weaponStyles.set(weapon, style);
    return style;
  },

  // Hand centers measured on the built-in sheets, as fractions of each frame.
  _heldWeaponHands: {
    male: { idle: [0.68, 0.70], walk: [[0.67, 0.65], [0.65, 0.62], [0.67, 0.65], [0.65, 0.62]], strike: [0.78, 0.52] },
    female: { idle: [0.71, 0.71], walk: [[0.70, 0.64], [0.67, 0.61], [0.69, 0.64], [0.67, 0.61]], strike: [0.77, 0.52] },
  },

  // Nâng vũ khí so với tay nhân vật (px): sprite pixel đã căn đúng tâm tay cầm (gripX, gripY).
  weaponLift(style) {
    if (style === "bow" || style === "crossbow") return 0.5;
    return 0;
  },

  drawHeldWeapon(pivotX,pivotY, actor, style, tint, attackProgress, reduceMotion, mirrored = false) {
    if (typeof WorldArt !== "undefined" && typeof WorldArt.drawHeldWeapon === "function") {
      WorldArt.drawHeldWeapon(ctx, pivotX, pivotY, actor, style, tint, attackProgress, reduceMotion, mirrored);
      return;
    }
    const attacking = attackProgress !== null;
    if (style === "fist" && !attacking) return;
    const progress = attacking && reduceMotion ? 0.48 : (attackProgress ?? 0);
    const strike = Math.min(1, Math.max(0, (progress - 0.2) / 0.36));
    const eased = strike * strike * (3 - 2 * strike);
    const windupPhase = Math.min(1, progress / 0.2);
    const recoveryPhase = Math.max(0, (progress - 0.56) / 0.44);
    const windup = windupPhase * windupPhase * (3 - 2 * windupPhase);
    const recovery = recoveryPhase * recoveryPhase * (3 - 2 * recoveryPhase);
    // Giữ tư thế cầm vũ khí ổn định (chỉ lật trái/phải theo facingScale, không xoay lung tung khi đi lên/xuống).
    const colors = {
      dark: "#211d25",
      metal: "#d8d1b8",
      glow: tint || "#d8d1b8",
      trail: "#fff0b2",
    };
    const pointAt = (angle, length) => ({ x: Math.cos(angle) * length, y: Math.sin(angle) * length });

    ctx.save();
    ctx.translate(pivotX, pivotY);
    if (mirrored) ctx.scale(-1, 1);
    // Keep held gear legible at the game's small actor scale without overpowering the sprite.
    ctx.scale(0.68, 0.68);

    if (["sword", "saber", "heavy"].includes(style)) {
      const start = style === "heavy"
        ? -Math.PI / 2
        : style === "saber"
          ? -2.65
          : -2.35;
      const finish = style === "heavy"
        ? 1.05
        : style === "saber"
          ? 0.6
          : 0.35;
      const ready = -0.78;
      const angleAt = (amount) => start + (finish - start) * amount;
      const angle = progress < 0.2 ? ready + (start - ready) * windup : angleAt(eased) + (ready - finish) * recovery;
      const bladeLength = style === "heavy" ? 13 : style === "saber" ? 14 : 13;
      if (!reduceMotion && progress > 0.24 && progress < 0.64) {
        // A short stepped arc reads as a swing while keeping the effect crisp and inexpensive.
        const trailStart = Math.max(0, eased - 0.3);
        for (let index = 0; index < 7; index += 1) {
          const trailProgress = trailStart + (eased - trailStart) * (index / 6);
          const tip = pointAt(angleAt(trailProgress), bladeLength + 3);
          ctx.globalAlpha = (0.18 + index * 0.075) * Math.min(1, (progress - 0.2) * 8);
          ctx.fillStyle = index % 2 ? colors.glow : colors.trail;
          ctx.fillRect(Math.round(tip.x), Math.round(tip.y), 2, 2);
        }
      }
      ctx.globalAlpha = 1;
      ctx.rotate(angle);
      if (style !== "heavy") {
        // Pixel sword: pommel, wrapped grip, gold crossguard, two-tone blade with a pointed tip.
        const weapon = actor.equipment?.weapon;
        const wooden = /(?:^|[\s_])(?:g\u1ed7|go|wood)(?:$|[\s_])/i.test(weapon?.name || weapon?.tenDo || weapon?.itemCode || "");
        const L = bladeLength;
        const edge = wooden ? "#e2b47a" : "#f4f1e6", body = wooden ? "#b07a45" : colors.metal, shade = wooden ? "#7a4f2c" : "#8f8a80";
        ctx.fillStyle = colors.dark;
        ctx.translate(2, 0); // Center the wrapped grip on the hand.
        ctx.fillRect(-6, -2, 6, 4);
        ctx.fillRect(-1, -4, 3, 8);
        ctx.fillRect(1, -2, L, 4);
        ctx.fillRect(L + 1, -1, 2, 2);
        ctx.fillStyle = "#e0b84f"; ctx.fillRect(-5, -1, 1, 2);
        ctx.fillStyle = "#5a3520"; ctx.fillRect(-4, -1, 4, 2);
        ctx.fillStyle = "#c99a5b"; ctx.fillRect(-3, -1, 1, 2); ctx.fillRect(-1, -1, 1, 2);
        ctx.fillStyle = "#e0b84f"; ctx.fillRect(0, -3, 1, 6);
        ctx.fillStyle = "#fff0b2"; ctx.fillRect(0, -3, 1, 1);
        ctx.fillStyle = body; ctx.fillRect(1, -1, L, 2);
        ctx.fillStyle = edge; ctx.fillRect(1, -1, L, 1);
        ctx.fillStyle = shade; ctx.fillRect(2, 0, Math.max(1, L - 3), 1);
        ctx.fillStyle = edge; ctx.fillRect(L + 1, -1, 1, 1);
        if (tint) { ctx.globalAlpha = 0.55; ctx.fillStyle = colors.glow; ctx.fillRect(2, -1, L - 2, 1); ctx.globalAlpha = 1; }
        ctx.fillStyle = "#e2bd91";
        ctx.fillRect(-3, -1, 2, 2);
        ctx.restore();
        return;
      }
      ctx.fillStyle = colors.dark;
      ctx.fillRect(-3, -2, style === "heavy" ? 13 : bladeLength + 4, 4);
      if (style === "heavy") {
        ctx.fillRect(6, -3, 6, 6);
        ctx.fillStyle = "#9a8d73";
        ctx.fillRect(7, -2, 4, 4);
        ctx.fillStyle = colors.metal;
        ctx.fillRect(8, -2, 3, 1);
      } else {
        ctx.fillStyle = colors.metal;
        ctx.fillRect(2, -1, bladeLength - 1, 2);
        ctx.fillStyle = colors.trail;
        ctx.fillRect(3, -1, bladeLength - 3, 1);
        ctx.fillStyle = colors.glow;
        ctx.fillRect(1, -3, 1, 6);
      }
      ctx.fillStyle = "#9b7050";
      ctx.fillRect(-2, -1, style === "heavy" ? 9 : 3, 2);
      if (style === "heavy" && progress > 0.72 && progress < 0.9) {
        ctx.globalAlpha = (1 - (progress - 0.72) / 0.18) * 0.72;
        ctx.fillStyle = colors.glow;
        ctx.fillRect(bladeLength + 1, 3, 3, 2);
        ctx.fillRect(bladeLength + 5, 5, 2, 2);
      }
    } else if (style === "staff" || style === "spear" || style === "wand") {
      const aim = attacking ? -0.35 : -Math.PI / 2 + 0.42;
      const drawOffset = (-windup + 3 * eased - 2 * recovery) * (style === "wand" ? 0.5 : 1);
      const ready = style === "spear" ? -0.45 : (attacking ? -0.6 : 0);
      ctx.translate(2.5, 2);
      ctx.rotate(aim + ready * (1 - Math.sin(progress * Math.PI)));
      ctx.translate(drawOffset, 0);
      const length = style === "spear" ? 14 : style === "wand" ? 6 : 12;
      // Slim wooden shaft with gold bands.
      ctx.fillStyle = colors.dark;
      ctx.fillRect(-5, -2, length + 4, 3);
      ctx.fillStyle = "#8a5a32"; ctx.fillRect(-4, -1, length + 2, 1);
      ctx.fillStyle = "#e0b84f"; ctx.fillRect(-4, -1, 1, 1); ctx.fillRect(length - 3, -2, 1, 3);
      if (style === "spear") {
        // Leaf-shaped steel head with a red tassel.
        ctx.fillStyle = colors.dark; ctx.fillRect(length - 1, -3, 6, 5); ctx.fillRect(length + 5, -2, 2, 3);
        ctx.fillStyle = colors.metal; ctx.fillRect(length, -2, 5, 3); ctx.fillRect(length + 5, -1, 1, 1);
        ctx.fillStyle = "#f4f1e6"; ctx.fillRect(length, -2, 5, 1);
        ctx.fillStyle = "#c0392b"; ctx.fillRect(length - 3, 1, 1, 3); ctx.fillRect(length - 2, 1, 1, 2);
      } else {
        // Crystal orb cradled by gold prongs, with a soft pulsing aura.
        const orb = tint || "#7ce8eb";
        const pulse = 0.22 + 0.14 * Math.sin((S.animT || 0) * 0.006);
        ctx.globalAlpha = pulse; ctx.fillStyle = orb; ctx.fillRect(length - 2, -6, 8, 9);
        ctx.globalAlpha = 1;
        ctx.fillStyle = colors.dark; ctx.fillRect(length - 1, -5, 6, 7);
        ctx.fillStyle = "#e0b84f"; ctx.fillRect(length - 1, -5, 1, 2); ctx.fillRect(length - 1, 0, 1, 2); ctx.fillRect(length + 4, -5, 1, 1);
        ctx.fillStyle = orb; ctx.fillRect(length, -4, 4, 5);
        ctx.fillStyle = "#ffffff"; ctx.fillRect(length + 1, -3, 1, 1);
      }
      if (progress > 0.38 && progress < 0.7) {
        ctx.globalAlpha = (1 - Math.abs(progress - 0.52) / 0.18) * 0.8;
        ctx.fillStyle = colors.trail;
        ctx.fillRect(length + 3, -1, 3, 2);
      }
      ctx.translate(-drawOffset, 0);
    } else if (style === "bow" || style === "crossbow") {
      const span = style === "bow" ? 6 : 4;
      const pull = Math.round(4 * windup * (1 - eased));
      ctx.translate(-2, 0); // Giữ cung/nỏ sát tay theo hướng 2 bên, tránh bay xa khi đi lên/xuống.
      // Recurved limbs: each row bends forward toward the grip, outlined, with gold tips and leather grip.
      for (let i = -span; i <= span; i += 1) {
        const t = Math.abs(i) / span;
        const bend = Math.round(3 * (1 - t * t)) + (t > 0.85 ? -1 : 0);
        ctx.fillStyle = colors.dark; ctx.fillRect(2 + bend, i, 3, 1);
        ctx.fillStyle = t > 0.85 ? "#e0b84f" : Math.abs(i) < 2 ? "#5a3520" : "#bd8954";
        ctx.fillRect(3 + bend, i, 1, 1);
      }
      ctx.strokeStyle = colors.metal;
      ctx.lineWidth = 0.65;
      ctx.beginPath();
      ctx.moveTo(2, -span + 1);
      ctx.lineTo(1 - pull, 0);
      ctx.lineTo(2, span - 1);
      ctx.stroke();
      if (style === "crossbow") {
        ctx.fillStyle = "#76523d";
        ctx.fillRect(-2, -1, 9, 2);
      }
      if (attacking && progress < 0.56) {
        ctx.fillStyle = colors.metal;
        ctx.fillRect(1 - pull + Math.round(12 * eased), 0, 7, 1);
      }
      ctx.translate(5, 0);
    } else if (style === "book") {
      ctx.rotate(-0.3);
      ctx.fillStyle = colors.dark;
      ctx.fillRect(0, -4, 8, 8);
      ctx.fillStyle = "#b78855";
      ctx.fillRect(1, -3, 6, 6);
      ctx.fillStyle = colors.metal;
      ctx.fillRect(1, -2, 2 + Math.round(eased), 4);
      ctx.fillRect(5, -2, 2, 4);
      if (attacking && !reduceMotion && progress > 0.2 && progress < 0.85) {
        ctx.globalAlpha = Math.sin(progress * Math.PI);
        ctx.fillStyle = colors.glow;
        ctx.fillRect(8 + Math.round(eased * 3), -3, 1, 1);
        ctx.fillRect(9 + Math.round(eased * 4), 1, 1, 1);
      }
    } else {
      const reach = progress < 0.28 ? -1 : (progress < 0.62 ? (progress - 0.28) / 0.34 * 5 : 5 - (progress - 0.62) / 0.38 * 6);
      const vertical = 0;
      ctx.fillStyle = "#e2bd91";
      ctx.fillRect(1 + reach, vertical - 2, 5, 4);
      if (progress > 0.4 && progress < 0.72) {
        ctx.globalAlpha = (1 - Math.abs(progress - 0.56) / 0.16) * 0.9;
        ctx.fillStyle = colors.trail;
        ctx.fillRect(7 + reach, vertical - 3, 3, 2);
        ctx.fillRect(9 + reach, vertical + 2, 2, 2);
      }
    }
    if (style !== "fist") {
      ctx.globalAlpha = 1;
      ctx.fillStyle = "#e2bd91";
      ctx.fillRect(-1, -1, 2, 2);
    }
    ctx.restore();
  },

  player(sx, sy, tint, actor = S.player) {
    const gender = actor?.gender === "FEMALE" ? "female" : "male";
    const defaultImg = `./assets/characters/cultivator-${gender}.png`;
    const isBuiltInCharacter = /(?:char_(?:male|female)(?:_anim-source)?\.png|characters\/cultivator-(?:male|female)\.png)$/i.test(actor?.img || "");
    const imgToDraw = !actor?.img || isBuiltInCharacter ? defaultImg : actor.img;
    const moving = !!actor?.isMoving;
    const now = Date.now();
    const activeAction = actor?.animUntil > now
      ? actor.animState
      : (moving ? "walk" : "idle");
    const hurtRow = Number(actor?.animation?.rows || 4) > 4 ? 4 : 2;
    const animation = { idle: { row: 0, speed: 240 }, walk: { row: 1, speed: 115 }, attack: { row: 2, speed: 82 }, cast: { row: 3, speed: 125 }, hurt: { row: hurtRow, speed: 90 } }[activeAction] || { row: 0, speed: 240 };
    if (this._prefersReducedMotion === undefined) {
      this._prefersReducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches || false;
    }
    const reduceMotion = this._prefersReducedMotion;
    const actionElapsed = Math.max(0, now - Number(actor?.animStartedAt || now));
    // Chuyển khung sprite là phản hồi gameplay (giống quái), nên luôn chạy kể cả khi hệ điều hành
    // bật "giảm chuyển động"; thiết lập đó chỉ tắt các hiệu ứng phụ (lắc, co giãn, bụi chân, giật lùi).
    const rawFrame = activeAction === "walk"
      ? this.walkFrame(actor)
      : Math.floor(now / animation.speed) % 4;
    // Idle alternates the open-eye pose with a brief blink on the same sprite row.
    const defaultCharacterSheet = !actor?.img || isBuiltInCharacter;
    const weaponStyle = this.weaponAttackStyle(actor);
    const attackPose = 3; // Bare-handed strike frame; the held weapon supplies the silhouette.
    const attackDuration = Number(actor?.animUntil) - Number(actor?.animStartedAt);
    const attackProgress = activeAction === "attack"
      ? Math.max(0, Math.min(1, actionElapsed / (attackDuration > 0 ? attackDuration : 360)))
      : 0;
    const attackMotion = !reduceMotion && activeAction === "attack" ? Math.sin(attackProgress * Math.PI) : 0;
    const facingX = actor?.direction === "left" ? -1 : actor?.direction === "right" ? 1 : 0;
    const facingY = actor?.direction === "up" ? -1 : actor?.direction === "down" ? 1 : 0;
    const attackLean = { sword: 0.035, saber: 0.045, staff: -0.025, wand: -0.025, book: -0.025, heavy: 0.075, hammer: 0.075, mace: 0.07, spear: -0.035, bow: 0.02, crossbow: 0.02, fist: 0.06 }[weaponStyle] || 0;
    const idleBlinkPhase = now % 2800;
    const spriteColumns = actor?.animation?.kind === "grid"
      ? Math.max(1, Math.floor(Number(actor.animation.cols) || 4))
      : 4;
    const idleBlinkFrame = Math.min(2, spriteColumns - 1);
    // Đứng yên giống quái: lần lượt các khung mở mắt của hàng idle (nhịp thở, tay/chân nhích nhẹ);
    // khung 2 (nhắm mắt) chỉ dùng cho cú chớp mắt định kỳ.
    const idleCycle = this.idleCycle;
    const blinking = idleBlinkPhase >= 2480 && idleBlinkPhase < 2640;
    const idleFrame = blinking
      ? idleBlinkFrame
      : idleCycle[Math.floor(now / this.idleFrameMs) % idleCycle.length] % spriteColumns;
    const frameIndex = activeAction === "idle"
      ? idleFrame
      : (activeAction === "walk" ? rawFrame : activeAction === "attack" && defaultCharacterSheet ? attackPose : Math.min(3, Math.floor(actionElapsed / animation.speed)));
    // Hàng attack của sprite gốc chứa tư thế theo vũ khí, không phải bốn khung liên tiếp.
    const showingAttackPose = attackProgress >= 0.22 && attackProgress < 0.78;
    const hurtProgress = activeAction === "hurt"
      ? Math.max(0, Math.min(1, (260 - (Number(actor.animUntil || now) - now)) / 260))
      : 0;
    const hurtShift = reduceMotion ? 0 : Math.sin(hurtProgress * Math.PI) * 3 * Number(actor?.hurtDirection || -1);
    const walking = activeAction === "walk" && moving;
    const walkPhase = this.walkPhase(actor);
    const stride = walking ? Math.sin(walkPhase) : Math.sin(now * 0.0012);
    const idle = activeAction === "idle";
    // Continuous body movement bridges the discrete sprite poses and makes
    // the feet feel planted between frame changes.
    const idlePhase = now * 0.0022;
    // Nhún tại chỗ (thở khi đứng, nhấp nhô theo bước) giữ cả khi giảm chuyển động: biên độ chỉ vài pixel.
    const bob = walking
      ? 0.25 + (1 - Math.cos(walkPhase * 2)) * (reduceMotion ? 0.55 : 1.15)
      : (idle ? (1 - Math.cos(idlePhase)) * 0.4 : 0);
    const sway = reduceMotion ? 0 : idle
      ? Math.sin(idlePhase * 0.7) * 0.012
      : (walking ? Math.sin(walkPhase) * 0.05 : 0);
    const footfall = walking ? Math.max(0, Math.sin(walkPhase * 2)) : 0;
    const attackPulse = !reduceMotion && actor === S.player && activeAction === "attack" ? Math.min(1, Math.max(0, S.atkCd / CFG.ATK_CD)) : 0;
    const actorW = Number(actor?.animation?.width || CFG.ACTOR_W);
    const actorH = Number(actor?.animation?.height || CFG.ACTOR_H);
    const facingScale = actor?.direction === "left" ? -1 : 1;
    const isDowned = Number.isFinite(Number(actor?.hp)) && actor?.hp !== null && Number(actor?.hp) <= 0;
    const mounted = typeof WorldArt !== "undefined" && WorldArt.shouldShowMount(actor, activeAction, isDowned);
    const riderOffsetY = mounted ? -5 : 0;
    const bodyX = sx + facingX * attackMotion * 2.5;
    const bodyY = sy - bob + riderOffsetY + facingY * attackMotion * 2 + (CFG.ACTOR_FOOT_OFFSET || 0);
    const weaponProgress = activeAction === "attack" ? attackProgress : null;
    const weaponBehind = false; // vũ khí luôn vẽ phía trước nhân vật, kể cả khi quay lên
    
    // Nếu đạo hữu muốn dùng ảnh và tải thành công:
    if (imgToDraw) {
      if (walking && !reduceMotion && footfall > 0.04) {
        const footSide = stride >= 0 ? -1 : 1;
        const moveX = actor?.direction === "left" ? -1 : actor?.direction === "right" ? 1 : 0;
        const moveY = actor?.direction === "up" ? -1 : actor?.direction === "down" ? 1 : 0;
        const sideX = -moveY;
        const sideY = moveX;
        const trail = 4 + (1 - footfall) * 2;
        const dustX = Math.round((sx - moveX * trail + sideX * footSide * 2) / 2) * 2;
        const dustY = Math.round((sy - moveY * trail + sideY * footSide * 2 + 1 - footfall * 2) / 2) * 2;
        const shimmer = 0.55 + Math.sin(Number(S.animT || 0) * 0.035 + footSide) * 0.2;
        ctx.save();
        ctx.globalAlpha = footfall * 0.42;
        ctx.fillStyle = "#e6d8b5";
        ctx.fillRect(dustX, dustY, 2, 2);
        ctx.globalAlpha = footfall * shimmer * 0.5;
        ctx.fillStyle = tint || "#b7e8df";
        ctx.fillRect(dustX + sideX * 3, dustY + sideY * 3 - 2, 2, 2);
        if (footfall > 0.62) {
          ctx.globalAlpha = (footfall - 0.5) * 0.62;
          ctx.fillStyle = "#f2e9b4";
          ctx.fillRect(dustX + sideX * 2 - moveX * 2, dustY + sideY * 2 - moveY * 2, 2, 2);
        }
        ctx.restore();
      }
      // Bóng chân giữ nhân vật / thú cưỡi bám mặt đất.
      ctx.fillStyle = "rgba(12, 24, 14, 0.36)";
      ctx.beginPath();
      ctx.ellipse(sx, sy + 1.2, mounted ? 8.2 : (walking ? 5.1 + footfall * 1.3 : 5.8), mounted ? 2.1 : (walking ? 1.05 + footfall * 0.3 : 1.25), 0, 0, Math.PI * 2);
      ctx.fill();
      if (mounted) {
        WorldArt.drawMount(ctx, sx, sy, actor, walking, walkPhase, facingScale);
      }
      if (typeof ItemFX !== "undefined") {
        let glowTier = Number(actor?.glowTier ?? actor?.derivedStats?.glowTier);
        if (!Number.isFinite(glowTier)) {
          const eq = actor?.equipment || {};
          const weaponLvl = Math.max(0, Math.min(15, Math.floor(Number(eq.weapon?.enhanceLevel || 0))));
          const armorSlots = ["hat", "armor", "pants", "boots", "gloves"];
          let armorSum = 0;
          let armorCount = 0;
          for (const slot of armorSlots) {
            if (!eq[slot]) continue;
            armorSum += Math.max(0, Math.min(15, Math.floor(Number(eq[slot].enhanceLevel || 0))));
            armorCount += 1;
          }
          const avgArmor = armorCount > 0 ? Math.floor(armorSum / armorCount) : 0;
          glowTier = ItemFX.enhanceGlowTier(Math.max(weaponLvl, avgArmor));
        }
        if (glowTier > 0) {
          ItemFX.drawCharacterEnhanceAura(ctx, sx, sy - actorH * 0.35, glowTier, now, 12);
        }
      }
      ctx.save();
      // `sy` là điểm chạm đất/chân. Sprite được neo lên trên để mép nước
      // chạm đúng chân, trong khi collision vẫn dùng cùng tọa độ world.
      ctx.imageSmoothingEnabled = false;
      ctx.translate(bodyX, bodyY);
      ctx.rotate(sway - attackPulse * 0.035 + attackMotion * attackLean * (facingX < 0 ? -1 : 1));
      ctx.scale(1 + attackPulse * 0.035, 1 - attackPulse * 0.025);
      ctx.scale(1 + (walking && !reduceMotion ? Math.abs(stride) * 0.035 : 0), 1 - (walking && !reduceMotion ? Math.abs(stride) * 0.025 : 0));
      ctx.scale(facingScale, 1);
      const spriteFrame = defaultCharacterSheet && activeAction === "attack" && !showingAttackPose
        ? { col: 0, row: 0, cols: actor?.animation?.cols || 4, rows: actor?.animation?.rows || 4 }
        : actor?.animation?.kind === "grid"
        ? { col: frameIndex % Number(actor.animation.cols || 4), row: animation.row, cols: actor.animation.cols || 4, rows: actor.animation.rows || 4 }
        : (defaultCharacterSheet ? { col: frameIndex, row: animation.row, cols: 4, rows: 4 } : null);
      const grip = this._heldWeaponHands[gender];
      const hand = !defaultCharacterSheet || !spriteFrame ? grip.idle
        : spriteFrame.row === 1 ? grip.walk[spriteFrame.col % grip.walk.length]
          : spriteFrame.row === 2 && activeAction === "attack" ? grip.strike : grip.idle;
      const handX = (hand[0] - 0.5) * actorW + hurtShift * facingScale;
      const handY = (hand[1] - 1) * actorH - this.weaponLift(weaponStyle);
      if (weaponBehind) this.drawHeldWeapon(handX, handY, actor, weaponStyle, tint, weaponProgress, reduceMotion);
      const drawn = this.drawSprite(imgToDraw, hurtShift * facingScale, -actorH / 2 - 2, actorW, actorH, spriteFrame);
      if (drawn && !weaponBehind) this.drawHeldWeapon(handX, handY, actor, weaponStyle, tint, weaponProgress, reduceMotion);
      ctx.restore();
      if (drawn) {
        if (actor?.hitUntil > Date.now()) {
          ctx.save();
          const pulse = 0.58 + Math.sin(Date.now() * 0.045) * 0.18;
          ctx.globalAlpha = pulse;
          ctx.fillStyle = "#ff5268";
          const halfW = Math.ceil(actorW * 0.55);
          const topY = sy - actorH * 0.9;
          for (const [x, y] of [[sx - halfW, topY], [sx + halfW - 2, topY], [sx - halfW, sy - 3], [sx + halfW - 2, sy - 3]]) {
            ctx.fillRect(Math.round(x / 2) * 2, Math.round(y / 2) * 2, 3, 3);
          }
          ctx.restore();
        }
        return;
      }
    }

    const fallbackActionShift = activeAction === "hurt"
      ? hurtShift
      : (activeAction === "attack" ? Math.sin((frameIndex / 3) * Math.PI) * 2 : 0);
    const x = sx - 4 + fallbackActionShift, y = sy - 9 - bob;
    // Bóng đổ
    ctx.fillStyle = "rgba(0,0,0,.2)";
    ctx.beginPath(); ctx.ellipse(sx, sy + 1, 5, 2, 0, 0, Math.PI * 2); ctx.fill();

    // Thân/Áo
    ctx.fillStyle = "#1a2848";
    ctx.fillRect(x, y + 3, 8, 6);
    
    // Tóc/Mũ (Dựa trên tint/linh căn)
    ctx.fillStyle = tint;
    ctx.fillRect(x, y, 8, 3);
    
    // Mặt
    ctx.fillStyle = "#ffdbac";
    ctx.fillRect(x + 1, y + 2, 6, 4);
    
    // Mắt
    ctx.fillStyle = "#111";
    const eyeY = y + 3 + Math.sin(S.animT * 0.01) * 0.3; // Chớp mắt nhẹ
    ctx.fillRect(x + 2, eyeY, 1, 1);
    ctx.fillRect(x + 5, eyeY, 1, 1);
    
    // Chi tiết áo
    ctx.fillStyle = "rgba(255,255,255,0.1)";
    ctx.fillRect(x + 3, y + 4, 2, 4);
    if (!weaponBehind || !imgToDraw) {
      this.drawHeldWeapon(sx + fallbackActionShift + facingScale * 3, sy - bob - 3 - this.weaponLift(weaponStyle),
        actor, weaponStyle, tint, weaponProgress, reduceMotion, facingScale < 0);
    }

    if (actor?.hitUntil > Date.now()) {
      ctx.save();
      ctx.fillStyle = "#ff5268";
      for (const [x, y] of [[sx - 6, sy - 10], [sx + 4, sy - 10], [sx - 6, sy + 2], [sx + 4, sy + 2]]) {
        ctx.fillRect(Math.round(x / 2) * 2, Math.round(y / 2) * 2, 3, 3);
      }
      ctx.restore();
    }
  },

  // Rút gọn tên dài để nhãn không choán màn hình.
  shortName(name, max = 12) {
    const text = String(name || "Tu sĩ");
    return text.length > max ? text.slice(0, max - 1) + "…" : text;
  },

  playerNameTag(sx, sy, actor, color = "#f6e96b") {
    const actorHeight = Number(actor?.animation?.height) || CFG.ACTOR_H;
    const nameY = sy - actorHeight - 3;
    const level = Math.max(1, Number(actor?.level ?? actor?.canhGioi?.stt ?? 1));
    const baseName = this.shortName(actor?.name || actor?.username);
    const label = `[Lv.${level}] ${baseName}`;
    const rawTitle = String(actor?.imperialTitle || "");
    const isEmperor = rawTitle.endsWith("Đại Đế");
    const titleLabel = rawTitle ? (isEmperor ? `👑 ${rawTitle}` : rawTitle) : "";
    ctx.save();
    ctx.font = "bold 3.8px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.lineWidth = 1.1;
    ctx.strokeStyle = "#140e08";
    if (titleLabel) {
      ctx.font = "bold 3.3px monospace";
      ctx.strokeText(titleLabel, sx, nameY - 4.6);
      ctx.fillStyle = isEmperor ? "#ffd24a" : "#9aa5b4";
      ctx.fillText(titleLabel, sx, nameY - 4.6);
      ctx.font = "bold 3.8px monospace";
    }
    ctx.strokeText(label, sx, nameY);
    ctx.fillStyle = color;
    ctx.fillText(label, sx, nameY);
    ctx.restore();
    return nameY;
  },

  otherPlayer(op, cx, cy) {
    const sx = op.px - cx, sy = op.py - cy;
    const ds = this.displayScale();
    if (sx < -40 || sx > (cW / ds) + 40 || sy < -40 || sy > (cH / ds) + 40) return;
    const downed = Number.isFinite(Number(op.hp)) && op.hp !== null && Number(op.hp) <= 0; // bị hạ gục: hiển thị trạng thái trọng thương
    if (downed) ctx.globalAlpha = 0.45;
    this.player(sx, sy, op.color || "#888", op);
    ctx.globalAlpha = 1;
    if (S.target && S.target.id === op.id) {
      const isAlly = typeof PartyUI !== "undefined" && PartyUI.isTeammate(op);
      const canHit = typeof Combat !== "undefined" && Combat.canAttackPlayer?.(op);
      ctx.save();
      ctx.strokeStyle = isAlly ? "#2ecc71" : (canHit ? "#ff3b30" : "#67e8f9");
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(sx, sy + 1, 9 + Math.sin(S.animT * 0.006) * 1, 4, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    const slaughter = op.pkMode === "TAN_SAT";
    const isTeammate = typeof PartyUI !== "undefined" && PartyUI.isTeammate(op);
    const otherMounted = typeof WorldArt !== "undefined"
      && WorldArt.shouldShowMount(op, op.animUntil > Date.now() ? op.animState : (op.isMoving ? "walk" : "idle"), downed);
    ctx.font = "bold 3.8px monospace";
    ctx.textAlign = "center";
    ctx.lineWidth = 1.0;
    ctx.strokeStyle = "#140e08";
    const nameColor = downed ? "#b8b0a0" : (isTeammate ? "#7ef29a" : (slaughter ? "#ff5a4e" : "#f6e96b"));
    const nameY = this.playerNameTag(sx, sy - (otherMounted ? 5 : 0), op, nameColor);
    if (downed) {
      // Dấu hiệu đã hạ gục đối phương: chữ đỏ "TRỌNG THƯƠNG" + đầu lâu trên thân.
      ctx.font = "bold 3.5px monospace";
      ctx.strokeText("TRỌNG THƯƠNG", sx, nameY - 5);
      ctx.fillStyle = "#ff5a4e";
      ctx.fillText("TRỌNG THƯƠNG", sx, nameY - 5);
      ctx.font = "5px monospace";
      ctx.fillText("☠", sx, sy - CFG.ACTOR_H * 0.35);
    } else if (isTeammate || slaughter || Number(op.hp) < Number(op.maxHp)) {
      const bw = CFG.ACTOR_W;
      const barY = sy - (Number(op.animation?.height) || CFG.ACTOR_H) - (otherMounted ? 6 : 1);
      ctx.fillStyle = "#1a120b"; ctx.fillRect(sx - bw / 2 - 0.5, barY - 0.5, bw + 1, 3);
      ctx.fillStyle = isTeammate ? "#2ecc71" : "#d9483b"; ctx.fillRect(sx - bw / 2, barY, bw * (Math.max(0, op.hp) / Math.max(1, op.maxHp || 1)), 2);
    }
  },

  drawTelegraphs(cx, cy) {
    if (!Array.isArray(S.telegraphs) || !S.telegraphs.length) return;
    const now = Date.now();
    const alive = [];
    for (let i = 0; i < S.telegraphs.length; i += 1) {
      const tg = S.telegraphs[i];
      if (tg && now - tg.startsAt <= tg.duration + 180) alive.push(tg);
    }
    if (alive.length !== S.telegraphs.length) S.telegraphs = alive;
    if (!alive.length) return;

    ctx.save();
    for (let i = 0; i < alive.length; i += 1) {
      const tg = alive[i];
      const progress = Math.max(0, Math.min(1, (now - tg.startsAt) / Math.max(1, tg.duration)));
      const sx = tg.x - cx;
      const sy = tg.y - cy;
      const r = Math.max(10, Number(tg.radiusPx) || 24);
      const isBoss = tg.monsterType === "BOSS";

      ctx.globalAlpha = 1;
      ctx.fillStyle = isBoss ? "rgba(218, 42, 34, 0.16)" : "rgba(235, 118, 36, 0.14)";
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = isBoss
        ? `rgba(255, 68, 48, ${(0.22 + 0.22 * progress).toFixed(2)})`
        : `rgba(255, 150, 48, ${(0.2 + 0.2 * progress).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, r * progress, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = isBoss ? "rgba(255, 92, 76, 0.95)" : "rgba(255, 184, 72, 0.92)";
      ctx.lineWidth = isBoss ? 1.4 : 1.1;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.strokeStyle = "rgba(255, 240, 200, 0.75)";
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(sx - 3, sy); ctx.lineTo(sx + 3, sy);
      ctx.moveTo(sx, sy - 3); ctx.lineTo(sx, sy + 3);
      ctx.stroke();

      if (tg.label) {
        ctx.font = "bold 5px monospace";
        ctx.textAlign = "center";
        ctx.lineWidth = 1.4;
        ctx.strokeStyle = "rgba(18, 8, 8, 0.92)";
        ctx.fillStyle = isBoss ? "#ffb4a8" : "#ffe0a3";
        const text = `⚠ ${tg.label}`;
        ctx.strokeText(text, sx, sy - r - 3);
        ctx.fillText(text, sx, sy - r - 3);
      }
    }
    ctx.restore();
  },

  monster(m, cx, cy) {
    const now = Date.now();
    const windup = !m.dead && m.state === "windup";
    const isHit = !m.dead && m.hitUntil > now;
    const hitElapsed = isHit ? Math.max(0, now - Number(m.hitStartedAt || (m.hitUntil - 180))) : 0;
    const hitRatio = isHit ? Math.max(0, Math.min(1, (m.hitUntil - now) / 180)) : 0;
    const jitter = windup
      ? Math.sin(now * 0.045) * 0.6
      : (isHit && !this._prefersReducedMotion ? Math.sin(hitElapsed * 0.09) * hitRatio * 1.4 : 0);
    const sx = m.px - cx + jitter, sy = m.py - cy;
    const ds = this.displayScale();
    if (sx < -45 || sx > (cW / ds) + 45 || sy < -45 || sy > (cH / ds) + 45) return;

    if (this._prefersReducedMotion === undefined) {
      this._prefersReducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches || false;
    }
    const deathProgress = m.dead
      ? Math.min(1, Math.max(0, (now - Number(m.deathStartedAt || now)) / 420))
      : 0;
    const deathShift = this._prefersReducedMotion ? 0 : deathProgress * 3;
    const deathScaleY = this._prefersReducedMotion ? 1 : 1 - deathProgress * 0.55;
    if (m.dead && now >= Number(m.deathUntil || 0)) return;
    const moving = ["chase", "return", "patrol"].includes(m.state);
    const action = m.dead ? "hit" : (m.hitUntil > now ? "hit" : (m.attackUntil > now ? "attack" : (moving ? "walk" : "idle")));
    const animation = m.animation || { kind: "procedural", width: m.size || 18, height: m.size || 18 };
    const spriteW = Number(animation.width || m.size || 18);
    const spriteH = Number(animation.height || m.size || 18);

    if (windup) {
      const pulse = 0.5 + 0.5 * Math.sin(now * 0.02);
      ctx.save();
      ctx.strokeStyle = `rgba(255, 84, 64, ${(0.45 + pulse * 0.45).toFixed(2)})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(sx, sy + spriteH * 0.32, spriteW * 0.72 + pulse * 2.4, spriteH * 0.32 + pulse * 1.1, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    const isTarget = Boolean(!m.dead && S.target && (S.target === m || S.target.id === m.id));
    if (isTarget) {
      const t = S.animT * 0.006;
      ctx.save();
      ctx.strokeStyle = "#ff3b30";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(sx, sy + spriteH * 0.32, spriteW * 0.65 + Math.sin(t) * 1.2, spriteH * 0.28 + Math.sin(t) * 0.6, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = "#ff3b30";
      ctx.beginPath();
      const arrowY = sy - spriteH * 0.62 + Math.sin(t * 1.6) * 2;
      ctx.moveTo(sx, arrowY + 3.5);
      ctx.lineTo(sx - 3, arrowY);
      ctx.lineTo(sx + 3, arrowY);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    let useSprite = false;
    if (m.img && animation.kind === "grid") {
      const speed = { idle: 220, walk: 120, attack: 86, hit: 120 }[action] || 160;
      const columns = Math.max(1, Number(animation.cols) || 4);
      const attackProgress = Math.min(1, Math.max(0, (now - Number(m.attackStartedAt || now)) / 360));
      const hitProgress = Math.min(1, Math.max(0, (now - Number(m.hitStartedAt || now)) / 180));
      const frame = m.dead ? columns - 1
        : (action === "attack" ? Math.min(columns - 1, Math.floor(attackProgress * columns))
          : action === "hit" ? Math.min(columns - 1, Math.floor(hitProgress * columns))
            : (Math.floor(now / speed) + Number(m.animationPhase || 0)) % columns);
      const row = m.dead ? 3 : ({ idle: 0, walk: 1, attack: 2, hit: 3 }[action] || 0);
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      if (m.dead) {
        ctx.globalAlpha = 1 - deathProgress;
        ctx.translate(sx, sy + deathShift);
        ctx.scale(1 + (this._prefersReducedMotion ? 0 : deathProgress * 0.08), deathScaleY);
      } else if (m.direction === "left") {
        ctx.translate(sx, sy);
        ctx.scale(-1, 1);
      }
      useSprite = this.drawSprite(m.img, m.dead || m.direction === "left" ? 0 : sx,
        m.dead || m.direction === "left" ? 0 : sy, spriteW, spriteH,
        { col: frame, row, cols: columns, rows: animation.rows || 4 });
      ctx.restore();
    } else if (m.img) {
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      if (m.dead) {
        ctx.globalAlpha = 1 - deathProgress;
        ctx.translate(sx, sy + deathShift);
        ctx.scale(1 + (this._prefersReducedMotion ? 0 : deathProgress * 0.08), deathScaleY);
        useSprite = this.drawAnimatedImage(m.img, 0, 0, spriteW, spriteH, action, m);
      } else if (m.direction === "left") {
        ctx.translate(sx, sy);
        ctx.scale(-1, 1);
        useSprite = this.drawAnimatedImage(m.img, 0, 0, spriteW, spriteH, action, m);
      } else useSprite = this.drawAnimatedImage(m.img, sx, sy, spriteW, spriteH, action, m);
      ctx.restore();
    }
    
    if (!useSprite) {
      ctx.save();
      if (m.dead) ctx.globalAlpha = 1 - deathProgress;
      const attackProgress = action === "attack"
        ? Math.max(0, Math.min(1, (now - Number(m.attackStartedAt || now)) / 360))
        : 0;
      const attackDir = Number(m.attackDirection || 1);
      const lunge = action === "attack" ? Math.sin(attackProgress * Math.PI) * 3 : 0;
      const x = sx - spriteW / 2 + attackDir * lunge, y = sy - spriteH / 2;
      const wave = action === "attack" ? -Math.round(attackProgress * 2) : Math.sin(S.animT * 0.005) * 1;
      
      // Bóng
      ctx.fillStyle = "rgba(0,0,0,.15)";
      ctx.beginPath(); ctx.arc(sx, sy + 2, 5, 0, Math.PI * 2); ctx.fill();
      
      // Thân quái (dùng màu đơn sắc thay vì gradient để tránh lỗi mã màu lạ)
      try {
        ctx.fillStyle = m.color || "#aa1111";
      } catch (e) {
        ctx.fillStyle = "#aa1111";
      }
      
      // Vẽ hình khối hơi tròn cho quái
      ctx.beginPath();
      ctx.roundRect(x, y + wave, spriteW, spriteH * 0.72, 2);
      ctx.fill();
      
      // Mắt quái (Sáng lên)
      ctx.fillStyle = "#fff";
      ctx.fillRect(x + spriteW * 0.2, y + spriteH * 0.2 + wave, 2, 2);
      ctx.fillRect(x + spriteW * 0.65, y + spriteH * 0.2 + wave, 2, 2);
      ctx.fillStyle = "#f00";
      ctx.fillRect(x + spriteW * 0.22, y + spriteH * 0.24 + wave, 1, 1);
      ctx.fillRect(x + spriteW * 0.67, y + spriteH * 0.24 + wave, 1, 1);
      if (action === "attack") {
        const slashX = attackDir > 0 ? x + spriteW + 1 : x - 5;
        const slashY = y + spriteH * 0.42 + wave;
        ctx.fillStyle = m.color || "#aa1111";
        ctx.fillRect(slashX, slashY + 3, 4, 2);
        ctx.fillRect(slashX + attackDir, slashY, 3, 2);
        ctx.fillStyle = "#ffe7a0";
        ctx.fillRect(slashX + attackDir, slashY + 1, 3, 1);
      }
      ctx.restore();
    }

    if (!m.dead && m.hitUntil > now) {
      ctx.save();
      const pulse = 0.58 + Math.sin(now * 0.045) * 0.18;
      ctx.globalAlpha = pulse;
      ctx.fillStyle = "#ff5268";
      const halfW = Math.ceil(spriteW * 0.56);
      const topY = sy - spriteH * 0.62;
      for (const [x, y] of [[sx - halfW, topY], [sx + halfW - 2, topY], [sx - halfW, sy + 1], [sx + halfW - 2, sy + 1]]) {
        ctx.fillRect(Math.round(x / 2) * 2, Math.round(y / 2) * 2, 3, 3);
      }
      if (hitElapsed < 90) {
        ctx.globalAlpha = Math.max(0.25, 1 - hitElapsed / 90);
        ctx.strokeStyle = "#fff5b8";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(sx - halfW * 0.65, sy - spriteH * 0.45);
        ctx.lineTo(sx + halfW * 0.65, sy + spriteH * 0.05);
        ctx.stroke();
      }
      ctx.restore();
    }
    
    if (!m.dead && m.hp < m.maxHp && m.hp > 0) {
      const maxHp = Math.max(1, m.maxHp || 100);
      const hp = Math.max(0, m.hp || 0);
      const mType = String(m.type || "").toUpperCase();
      const barW = Math.max(mType === "BOSS" ? 28 : 20, spriteW + 4);
      const barY = sy - spriteH / 2 - 6;
      ctx.fillStyle = mType === "BOSS" ? "#f5c542" : (mType === "ELITE" ? "#d97724" : "#111");
      ctx.fillRect(sx - barW / 2 - 0.5, barY - 0.5, barW + 1, 4);
      ctx.fillStyle = "#181014";
      ctx.fillRect(sx - barW / 2, barY, barW, 3);
      ctx.fillStyle = "#d92b2b";
      ctx.fillRect(sx - barW / 2, barY, (barW * hp) / maxHp, 3);
    }

    const statuses = !m.dead && Array.isArray(m.statusEffects)
      ? m.statusEffects.filter((effect) => MONSTER_STATUS_STYLE[effect?.type])
      : [];
    if (statuses.length) {
      const iconY = sy - spriteH / 2 - 15;
      let iconX = sx - (statuses.length * 9 - 1) / 2;
      ctx.save();
      ctx.font = "bold 6px monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (const effect of statuses) {
        const style = MONSTER_STATUS_STYLE[effect.type];
        ctx.fillStyle = "#111"; ctx.fillRect(iconX, iconY, 8, 8);
        ctx.fillStyle = style.color; ctx.fillRect(iconX + 1, iconY + 1, 6, 6);
        ctx.fillStyle = "#111"; ctx.fillText(style.glyph, iconX + 4, iconY + 4.5);
        iconX += 9;
      }
      ctx.restore();
    }
  },

  itemAtlasCell(item = {}) {
    const values = [item.slot, item.type, item.loai, item.id, item.itemCode, item.name, item.effect, item.category]
      .filter(Boolean)
      .join(" ")
      .toLocaleLowerCase("vi")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
    if (/mpd|restore.?mp|mana|(^|\W)mp(\W|$)|linh khi/.test(values)) return { col: 1, row: 2 };
    if (/hpd|restore.?hp|heal|(^|\W)hp(\W|$)|sinh luc|hoi mau|potion|thuoc/.test(values)) return { col: 0, row: 2 };
    if (/herb|thao duoc|duoc thao/.test(values)) return { col: 2, row: 2 };
    if (/pill|linh dan|vien dan/.test(values)) return { col: 3, row: 2 };
    if (/coin|money|currency|(^|\W)xu(\W|$)/.test(values)) return { col: 0, row: 3 };
    if (/lightning.?gem|gem.?lightning|loi thach|loi tinh/.test(values)) return { col: 3, row: 3 };
    if (/spear|thong/.test(values)) return { col: 2, row: 3 };
    if (/pouch|bag|tui|hom/.test(values)) return { col: 1, row: 3 };
    if (/weapon|sword|kiem|vu khi/.test(values)) return { col: 0, row: 0 };
    if (/helmet|hat|mu|non/.test(values)) return { col: 2, row: 0 };
    if (/armor|robe|pants|giap|quan|ao/.test(values)) return { col: 1, row: 0 };
    if (/boot|giay/.test(values)) return { col: 3, row: 0 };
    if (/ring|nhan/.test(values)) return { col: 0, row: 1 };
    if (/mount|thu cuoi|ngua|toa ky|hoang ma|bach long|xich tho/.test(values)) return { col: 3, row: 0 };
    if (/stone|linh thach|spirit stone/.test(values)) return { col: 1, row: 1 };
    if (/shield|def|phong thu/.test(values)) return { col: 3, row: 1 };
    if (/amulet|talisman|belt|gem|tal|vong|dai|nguyen to/.test(values)) return { col: 2, row: 1 };
    return { col: 1, row: 3 };
  },

  // Icon đồ rơi: ảnh item catalog là thẻ vuông có khung + nền tối, không có alpha.
  // Cắt khung, xóa nền bằng flood-fill từ mép rồi thu về đúng cỡ hiển thị; mỗi ảnh/cỡ chỉ xử lý một lần (cache).
  _groundIconCache: new Map(),
  groundIcon(url, sizePx) {
    const key = `${url}|${sizePx}`;
    const entry = this._groundIconCache.get(key);
    if (entry) return entry.canvas || null;
    const pending = { canvas: null };
    this._groundIconCache.set(key, pending);
    const img = new Image();
    img.onload = () => { try { pending.canvas = this._buildGroundIcon(img, sizePx); } catch { /* giữ icon atlas dự phòng */ } };
    img.src = url;
    return null;
  },

  _buildGroundIcon(img, sizePx) {
    const W = 64;
    const iw = img.naturalWidth, ih = img.naturalHeight;
    const inset = Math.round(Math.min(iw, ih) * 0.035); // bỏ viền khung vàng của thẻ
    const work = document.createElement("canvas");
    work.width = W; work.height = W;
    const g = work.getContext("2d", { willReadFrequently: true });
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = "high";
    g.drawImage(img, inset, inset, iw - inset * 2, ih - inset * 2, 0, 0, W, W);
    const image = g.getImageData(0, 0, W, W);
    const d = image.data;
    let r = 0, gr = 0, b = 0, n = 0;
    for (let i = 0; i < W; i++) {
      for (const p of [i, (W - 1) * W + i, i * W, i * W + W - 1]) { r += d[p * 4]; gr += d[p * 4 + 1]; b += d[p * 4 + 2]; n++; }
    }
    r /= n; gr /= n; b /= n;
    const isBg = (k) => Math.abs(d[k] - r) + Math.abs(d[k + 1] - gr) + Math.abs(d[k + 2] - b) < 40;
    const seen = new Uint8Array(W * W);
    const stack = [];
    for (let i = 0; i < W; i++) stack.push(i, 0, i, W - 1, 0, i, W - 1, i);
    while (stack.length) {
      const y = stack.pop(), x = stack.pop();
      if (x < 0 || y < 0 || x >= W || y >= W) continue;
      const p = y * W + x;
      if (seen[p]) continue;
      seen[p] = 1;
      if (!isBg(p * 4)) continue;
      d[p * 4 + 3] = 0;
      stack.push(x + 1, y, x - 1, y, x, y + 1, x, y - 1);
    }
    g.putImageData(image, 0, 0);
    const out = document.createElement("canvas");
    out.width = sizePx; out.height = sizePx;
    const o = out.getContext("2d");
    o.imageSmoothingEnabled = true;
    o.imageSmoothingQuality = "high";
    o.drawImage(work, 0, 0, sizePx, sizePx);
    return out;
  },

  groundLoot(drop, cx, cy) {
    // Rải nhẹ các món rơi cùng ô theo id (ổn định giữa các frame) để không chồng lên nhau.
    let h = 0;
    for (const ch of String(drop.id ?? "")) h = (h * 31 + ch.charCodeAt(0)) | 0;
    const jx = ((h & 7) - 3.5) * 1.1, jy = (((h >> 3) & 7) - 3.5) * 0.8;
    const sx = Number(drop.x || 0) * CFG.TS + CFG.TS / 2 - cx + jx;
    const sy = Number(drop.y || 0) * CFG.TS + CFG.TS / 2 - cy + jy;
    const ds = this.displayScale();
    if (sx < -24 || sy < -24 || sx > cW / ds + 24 || sy > cH / ds + 24) return;
    const rawItem = drop.item || drop.itemData || {
      id: drop.itemId || drop.itemCode,
      itemCode: drop.itemCode || drop.itemId,
      name: drop.itemName || drop.name,
      type: drop.type || drop.loai,
      rarity: drop.rarity,
      hasLuck: drop.hasLuck,
      enhanceLevel: drop.enhanceLevel,
      sparkle: drop.sparkle,
    };
    const item = drop.kind !== "xu" && typeof GameData?.itemWithCurrentDetails === "function"
      ? GameData.itemWithCurrentDetails(rawItem)
      : rawItem;
    const ICON = 9; // đơn vị thế giới (~27px ở scale 3): nhỏ hơn đầu nhân vật
    const bob = Math.sin(S.animT * 0.004 + sx) * 0.6;
    ctx.save();
    // Bóng đổ mềm thay cho chấm tròn màu cũ.
    ctx.fillStyle = "rgba(0,0,0,.32)";
    ctx.beginPath();
    ctx.ellipse(sx, sy + 3.5, 3.6, 1.3, 0, 0, Math.PI * 2);
    ctx.fill();
    const itemImg = item.img || drop.img || (typeof UI !== "undefined" ? UI.resolveItemImage?.(item) : "");
    let drawn = false;
    if (itemImg && typeof itemImg === "string") {
      const icon = this.groundIcon(itemImg, Math.max(8, Math.round(ICON * ds)));
      if (icon) { ctx.drawImage(icon, sx - ICON / 2, sy - ICON / 2 - 1 + bob, ICON, ICON); drawn = true; }
    }
    if (!drawn) {
      const frame = drop.kind === "xu" ? { col: 0, row: 3 } : this.itemAtlasCell(item);
      if (!this.drawSprite(ITEM_ATLAS_URL, sx, sy - 1 + bob, ICON, ICON, { ...frame, cols: 4, rows: 4 })) {
        ctx.fillStyle = "#071018";
        ctx.font = "bold 7px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(drop.kind === "xu" ? "$" : "✦", sx, sy + 2.5);
      }
    }
    if (drop.kind !== "xu" && typeof ItemFX !== "undefined") {
      ItemFX.drawSparkleOverlayCanvas(ctx, sx - 5.5, sy - 6.5 + bob, 11, item, Number(S.animT) || Date.now());
    }
    const rawLabel = drop.kind === "xu"
      ? `${Math.max(0, Number(drop.xu || drop.amount || 0))} xu`
      : (item.name || drop.itemName || drop.name || item.itemCode || drop.itemCode || "Vật phẩm");
    const count = Number(drop.count || drop.quantity || 1);
    const suffix = drop.kind === "xu" || count <= 1 ? "" : ` x${count}`;
    const label = `${String(rawLabel).slice(0, 16)}${suffix}`;
    const rarityUpper = String(item.rarity || drop.rarity || "").toUpperCase();
    const rarityLower = rarityUpper.toLowerCase();
    const rarityColors = { common: "#d9d5c9", uncommon: "#8edc9a", rare: "#77c9ff", epic: "#d39cff", legendary: "#ffd46e" };
    const fxColor = typeof ItemFX !== "undefined" ? ItemFX.RARITY_META?.[rarityUpper]?.color : null;
    const labelColor = drop.kind === "xu" ? "#f4d982" : (fxColor || rarityColors[rarityLower] || "#d8eee6");
    // Chống rối mắt khi rơi cả đống: chỉ ghi tên đồ đáng chú ý (trang bị, phẩm chất cao, xu);
    // đồ thường giữ phím Alt để xem tên (giống MU). Số lượng vẫn hiện cạnh icon.
    const isEquipment = String(item.type || item.loai || drop.type || "").toUpperCase() === "EQUIPMENT";
    const notable = drop.kind === "xu" || isEquipment || (rarityUpper && !["NORMAL", "COMMON"].includes(rarityUpper));
    const showNames = Boolean(typeof Input !== "undefined" && (Input.keys?.AltLeft || Input.keys?.AltRight));
    if (!notable && !showNames) {
      if (count > 1) {
        ctx.font = "bold 4px monospace";
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.strokeStyle = "rgba(0,0,0,.9)";
        ctx.lineWidth = 1.5;
        ctx.strokeText(`x${count}`, sx + 2.5, sy + 3.5);
        ctx.fillStyle = "#f2efe2";
        ctx.fillText(`x${count}`, sx + 2.5, sy + 3.5);
      }
      ctx.restore();
      return;
    }
    ctx.font = "bold 5px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const labelWidth = Math.ceil(ctx.measureText(label).width) + 4;
    ctx.fillStyle = "rgba(8,12,15,.6)";
    ctx.fillRect(Math.round(sx - labelWidth / 2), Math.round(sy + 5), labelWidth, 6.5);
    ctx.strokeStyle = "rgba(0,0,0,.9)";
    ctx.lineWidth = 2;
    ctx.strokeText(label, sx, sy + 8.4);
    ctx.fillStyle = labelColor;
    ctx.fillText(label, sx, sy + 8.4);
    ctx.restore();
  },

  npc(npc, cx, cy) {
    const sx = npc.px - cx, sy = npc.py - cy;
    const ds = this.displayScale();
    if (sx < -50 || sx > (cW / ds) + 50 || sy < -50 || sy > (cH / ds) + 50) return;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = "rgba(12, 24, 14, 0.36)";
    ctx.beginPath();
    ctx.ellipse(Math.round(sx), Math.round(sy + 1.2), 6.2, 1.4, 0, 0, Math.PI * 2);
    ctx.fill();
    const sprite = NPC_SPRITE_BY_ID[String(npc.id || "").toLowerCase()] || NPC_SPRITE_BY_ID.npc_huong_dan;
    const customImage = typeof npc.img === "string"
      && /^(?:\.\/|\/)?assets\/(?:npcs\/|characters\/npc-)[a-zA-Z0-9_/-]+\.png$/.test(npc.img)
      ? npc.img : null;
    const frame = Math.floor(Date.now() / 620) % 4;
    let drawn = false;
    if (customImage) {
      drawn = this.drawSprite(customImage, sx, sy - 10, 16, 18, { col: frame, row: 0, cols: 4, rows: 4 });
    } else if (typeof WorldArt !== "undefined" && typeof WorldArt.drawNpc === "function") {
      drawn = WorldArt.drawNpc(ctx, sx, sy, npc, Date.now(), this._prefersReducedMotion);
    } else {
      drawn = this.drawSprite(sprite.src, sx, sy - 10, 16, 18, { col: frame, row: sprite.row, cols: 4, rows: 4 });
    }
    if (!drawn) {
      ctx.fillStyle = npc.color || "#88aacc";
      ctx.fillRect(Math.round(sx - 6), Math.round(sy - 16), 12, 17);
    }
    ctx.restore();
    const label = String(npc.name || "NPC");
    const parts = label.match(/^(Trưởng Thôn|Thợ Rèn|Dược Sư|Thương Nhân|Giáo Đầu|Vệ Sĩ|Lâm Tuần Sứ|Tu Sĩ|Tiên Trạm)\s+(.+)$/i);
    const lines = parts ? [parts[1], parts[2]] : [label];
    const scale = Math.max(1, Number(CFG.DS) || 1);
    const fontSize = (cW < 600 ? 10 : 11) / scale;
    const lineHeight = 14 / scale;
    const padding = 3 / scale;
    const maxWidth = Math.min(120, cW * .24) / scale;
    ctx.save();
    ctx.font = `600 ${fontSize}px "Segoe UI", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    let maxLabelW = 0;
    const labels = lines.map((line) => {
      let text = line;
      if (ctx.measureText(text).width > maxWidth) {
        while (text.length && ctx.measureText(text + "…").width > maxWidth) text = text.slice(0, -1);
        text += "…";
      }
      maxLabelW = Math.max(maxLabelW, ctx.measureText(text).width);
      return text;
    });
    const top = sy - 17 - labels.length * lineHeight;
    const boxW = maxLabelW + padding * 2.4;
    const boxH = labels.length * lineHeight + padding * 1.1;
    ctx.fillStyle = "rgba(14, 10, 8, 0.74)";
    ctx.strokeStyle = "rgba(215, 182, 90, 0.36)";
    ctx.lineWidth = 0.8 / scale;
    ctx.fillRect(sx - boxW / 2, top - padding * 0.5, boxW, boxH);
    ctx.strokeRect(sx - boxW / 2, top - padding * 0.5, boxW, boxH);
    ctx.lineJoin = "round";
    ctx.lineWidth = 2.4 / scale;
    ctx.strokeStyle = "#120c08";
    labels.forEach((text, index) => {
      const ly = top + index * lineHeight;
      ctx.strokeText(text, sx, ly);
      ctx.fillStyle = parts && index === 0 ? "#f6e96b" : "#fff7e2";
      ctx.fillText(text, sx, ly);
    });
    const mark = typeof QuestUI !== "undefined" ? QuestUI.npcMarks.get(npc.id) : null;
    if (mark) {
      ctx.font = `900 ${fontSize * 1.8}px "Segoe UI", sans-serif`;
      ctx.lineWidth = 3 / scale;
      ctx.strokeStyle = "#0a0d12";
      ctx.fillStyle = mark === "?" ? "#7fe0a0" : "#ffd24a";
      const markTop = top - padding - fontSize * 2;
      ctx.strokeText(mark, sx, markTop);
      ctx.fillText(mark, sx, markTop);
    }
    ctx.restore();
  },

  portal(portal, cx, cy) {
    const sx = portal.x * CFG.TS + CFG.TS / 2 - cx, sy = portal.y * CFG.TS + CFG.TS / 2 - cy;
    const a = S.animT * 0.002;
    const pulse = 5 + Math.sin(a) * 1;
    // Fade the portal decorations when the player stands close so they never hide the character.
    const near = S.player && Math.abs(S.player.x - portal.x) <= 2 && Math.abs(S.player.y - portal.y) <= 2;

    // 1. Cột sáng thiên thanh thẳng đứng chiếu lên trời (Light Beacon)
    ctx.save();
    if (near) ctx.globalAlpha = 0.35;
    const beamGrad = ctx.createLinearGradient(sx, sy + 3, sx, sy - 24);
    beamGrad.addColorStop(0, `rgba(0, 210, 211, ${0.35 + Math.sin(a) * 0.1})`);
    beamGrad.addColorStop(0.6, `rgba(124, 232, 235, ${0.15 + Math.sin(a) * 0.08})`);
    beamGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
    ctx.fillStyle = beamGrad;
    ctx.fillRect(sx - 5, sy - 24, 10, 27);
    ctx.restore();

    // 2. Vòng trận đồ hình thoi xoay tại mặt đất
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(Math.PI / 4 + a * 0.2);
    ctx.strokeStyle = `rgba(124,232,235,${0.7 + Math.sin(a) * 0.15})`;
    ctx.shadowColor = "#00d2d3";
    ctx.shadowBlur = 6;
    ctx.lineWidth = 1.2;
    ctx.strokeRect(-pulse, -pulse, pulse * 2, pulse * 2);
    ctx.restore();

    // 3. Biển tên nổi lơ lửng phía trên cổng [ ⛩ Tên Map Đến ]
    const mapName = portal.tenMapDen || portal.toMap;
    if (mapName) {
      ctx.save();
      const label = `⛩ ${mapName}`;
      if (near) ctx.globalAlpha = 0.3;
      ctx.font = "bold 5px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
      const tw = ctx.measureText(label).width;
      const bw = tw + 6;
      const bh = 8;
      const by = sy - 17;

      ctx.fillStyle = "#2b2117";
      ctx.strokeStyle = "#f2d16b";
      ctx.lineWidth = 0.9;
      ctx.fillRect(Math.round(sx - bw / 2), Math.round(by - bh / 2), Math.round(bw), bh);
      ctx.strokeRect(Math.round(sx - bw / 2), Math.round(by - bh / 2), Math.round(bw), bh);

      ctx.fillStyle = "#fff7e2";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, sx, by + 0.5);
      ctx.restore();
    }
  },

  portalRiftImage() {
    if (this._portalRift) return this._portalRift;
    const image = new Image();
    image.onload = () => { image.isReady = true; };
    image.onerror = () => { image.failed = true; };
    image.src = "./assets/portals/spatial-rift-source.png";
    this._portalRift = image;
    return image;
  },

  portalHint(nearest, centerX, centerY, cW, cH) {
    const { dx, dy, portal } = nearest;
    const ts = CFG.TS || 1;
    const ds = this.displayScale();
    const distPx = Math.hypot(dx / ds, dy / ds);
    const distMeters = Math.max(1, Math.round(distPx / ts));
    if (distMeters < 12) return; // Nếu đã gần cổng, không hiện chỉ dẫn để thoáng màn hình

    const angle = Math.atan2(dy, dx);
    const padX = 24;
    const padY = 22;
    const edgeX = Math.min(cW - padX, Math.max(padX, centerX + Math.cos(angle) * (cW / 2 - padX)));
    const edgeY = Math.min(cH - padY, Math.max(padY, centerY + Math.sin(angle) * (cH / 2 - padY)));

    const rift = this.portalRiftImage();
    if (rift.isReady && !rift.failed) {
      const horizontal = Math.abs(dx) > Math.abs(dy);
      const side = horizontal ? (dx < 0 ? "left" : "right") : (dy < 0 ? "top" : "bottom");
      const riftW = horizontal ? 54 : 148;
      const riftH = horizontal ? 148 : 54;
      ctx.save();
      ctx.translate(edgeX, edgeY);
      if (side === "right" || side === "bottom") ctx.scale(-1, 1);
      if (!horizontal) ctx.rotate(side === "top" ? -Math.PI / 2 : Math.PI / 2);
      ctx.globalAlpha = 0.92;
      ctx.globalCompositeOperation = "screen";
      ctx.drawImage(rift, -riftW / 2, -riftH / 2, riftW, riftH);
      ctx.restore();
      return;
    }

    ctx.save();
    // 1. Mũi tên nhỏ xoay hướng tới cổng
    ctx.translate(edgeX, edgeY);
    ctx.rotate(angle);
    ctx.fillStyle = "#7ce8eb";
    ctx.shadowColor = "#00d2d3";
    ctx.shadowBlur = 3;
    ctx.beginPath();
    ctx.moveTo(7, 0);
    ctx.lineTo(-5, -5);
    ctx.lineTo(-2, 0);
    ctx.lineTo(-5, 5);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.restore();

    // 2. Nhãn hiển thị nhỏ gọn thanh lịch (font 10px, cao 16px)
    ctx.save();
    const label = `${portal.tenMapDen || "Cổng"} (${distMeters}m)`;
    ctx.font = "10px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
    const compactLabel = `${distMeters}m`;
    ctx.font = "600 9px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
    const textW = ctx.measureText(compactLabel).width;
    const boxW = Math.round(textW + 10);
    const boxH = 14;
    const labelOffsetY = edgeY > cH - 30 ? -12 : 12;
    const boxX = Math.min(cW - boxW / 2 - 6, Math.max(boxW / 2 + 6, edgeX));
    const boxY = Math.min(cH - boxH / 2 - 4, Math.max(boxH / 2 + 4, edgeY + labelOffsetY));

    ctx.fillStyle = "rgba(7, 15, 24, 0.74)";
    ctx.strokeStyle = "rgba(124, 232, 235, 0.32)";
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.roundRect(boxX - boxW / 2, boxY - boxH / 2, boxW, boxH, 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#e0f7fa";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(compactLabel, boxX, boxY);
    ctx.restore();
  },

  floatDmg(wx, wy, offY, text, color, isCrit = false) {
    if (!S.floatingTexts) S.floatingTexts = [];
    S.floatingTexts.push({
      text: text,
      color: color,
      x: wx + Math.random() * 6 - 3,
      y: wy + offY,
      vx: (Math.random() - 0.5) * 0.012,
      vy: isCrit ? -0.042 : -0.032,
      life: isCrit ? 1000 : 800,
      maxLife: isCrit ? 1000 : 800,
      isCrit: Boolean(isCrit),
    });
  },

  combatFx(wx, wy, type = "hit", color = "#ff9f68", power = 1) {
    if (!S.combatFx) S.combatFx = [];
    const cfg = {
      hit: { count: 5, life: 230, radius: 5, spread: 1.7 },
      crit: { count: 9, life: 340, radius: 8, spread: 2.4 },
      hurt: { count: 6, life: 260, radius: 6, spread: 1.8 },
      miss: { count: 3, life: 220, radius: 4, spread: 1.2 },
      skill: { count: 8, life: 300, radius: 7, spread: 2.1 },
      breakthrough: { count: 18, life: 560, radius: 11, spread: 2.8 },
    }[type] || { count: 5, life: 230, radius: 5, spread: 1.7 };
    for (let i = 0; i < cfg.count; i += 1) {
      const angle = (Math.PI * 2 * i) / cfg.count + Math.random() * 0.35;
      const speed = (0.35 + Math.random() * cfg.spread) * Math.max(0.6, power);
      S.combatFx.push({
        x: wx, y: wy, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
        life: cfg.life + Math.random() * 80, maxLife: cfg.life + 80,
        radius: cfg.radius * (0.6 + Math.random() * 0.7), color, type,
      });
    }
    S.combatFx.push({ x: wx, y: wy, life: cfg.life, maxLife: cfg.life, radius: cfg.radius, color, type, ring: true });
  },

  breakthroughEffect(wx, wy, label) {
    if (!Number.isFinite(Number(wx)) || !Number.isFinite(Number(wy))) return;
    this.combatFx(wx, wy, "breakthrough", "#ffdc72", 1.2);
    if (!S.floatingTexts) S.floatingTexts = [];
    S.floatingTexts.push({
      text: `✦ ${String(label || "ĐỘT PHÁ THÀNH CÔNG")} ✦`,
      color: "#ffe58a",
      x: Number(wx),
      y: Number(wy) - 30,
      life: 1600,
      maxLife: 1600,
      kind: "breakthrough",
    });
  },

  drawCombatFx(cx, cy) {
    if (!S.combatFx?.length) return;
    for (const fx of S.combatFx) {
      const alpha = Math.max(0, fx.life / fx.maxLife);
      const x = fx.x - cx, y = fx.y - cy;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = fx.color;
      ctx.fillStyle = fx.color;
      ctx.lineWidth = fx.type === "crit" ? 1.5 : 1;
      if (fx.ring) {
        const progress = 1 - alpha;
        ctx.beginPath();
        ctx.arc(x, y, fx.radius * (0.5 + progress * 1.4), 0, Math.PI * 2);
        ctx.stroke();
      } else {
        const length = fx.type === "crit" ? 3.8 : 2.8;
        const angle = Math.atan2(fx.vy || 0, fx.vx || 1);
        ctx.translate(x, y);
        ctx.rotate(angle);
        ctx.beginPath();
        ctx.moveTo(-length, 0);
        ctx.lineTo(length, 0);
        ctx.stroke();
      }
      ctx.restore();
    }
  },

  floatSkill(wx, wy, name, color = "#ffd166") {
    if (!name) return;
    if (!S.floatingTexts) S.floatingTexts = [];
    const now = Date.now();
    const label = String(name).trim().slice(0, 18);
    if (!label) return;
    const previous = S.floatingTexts.find((entry) => entry.kind === "skill"
      && entry.text.endsWith(label) && now - Number(entry.createdAt || 0) < 700);
    if (previous) return;
    S.floatingTexts.push({
      text: `✦ ${label}`,
      color,
      x: wx,
      y: wy - 12,
      life: 760,
      maxLife: 760,
      createdAt: now,
      kind: "skill",
    });
  },

  // Helper để vẽ ảnh/sprite
  drawSprite(imgSource, x, y, w, h, frame = null) {
    if (!imgSource) return false;
    let img = S.imageCache?.[imgSource];
    if (!img) {
      if (!S.imageCache) S.imageCache = {};
      img = new Image();
      img.crossOrigin = "Anonymous"; // Cần thiết để xử lý Canvas pixel
      // Icon PNG được xuất với alpha từ Item Studio, giữ nguyên các pixel sáng.
      if (typeof imgSource === "string" && !imgSource.startsWith("data:image/png;base64,")) {
        img.onload = () => {
          S.imageCache[imgSource] = Render._removeBg(img);
        };
      }
      img.hasError = false;
      img.onerror = () => { img.hasError = true; };
      img.src = imgSource;
      S.imageCache[imgSource] = img;
    }
    if (img.hasError) return false;
    if (img.isReady && img !== S.imageCache[imgSource]) {
       img = S.imageCache[imgSource];
    }
    // Canvas không có thuộc tính complete, dùng isReady
    if (img.isReady || (img.complete && img.naturalWidth > 0)) {
      const wDraw = img.naturalWidth || img.width;
      if (wDraw > 0) {
        const hDraw = img.naturalHeight || img.height;
        if (frame) {
          const cols = frame.cols || 1, rows = frame.rows || 1;
          const cellW = Math.floor(wDraw / cols), cellH = Math.floor(hDraw / rows);
          const sourceX = cellW * frame.col, sourceY = cellH * frame.row;
          const sourceW = frame.col === cols - 1 ? wDraw - sourceX : cellW;
          const sourceH = frame.row === rows - 1 ? hDraw - sourceY : cellH;
          ctx.drawImage(img, sourceX, sourceY, sourceW, sourceH, x - w / 2, y - h / 2 + 2, w, h);
        } else {
          ctx.drawImage(img, x - w / 2, y - h / 2 + 2, w, h);
        }
        return true;
      }
    }
    return true; // Đang tải
  },

  drawAnimatedImage(imgSource, x, y, w, h, action = "idle", actor = {}) {
    const now = Date.now();
    const moving = action === "walk";
    const speed = { idle: 260, walk: 120, attack: 90, hit: 110 }[action] || 180;
    const phase = now / speed;
    const swing = Math.sin(phase * Math.PI * 2);
    const bob = moving ? Math.abs(swing) * 0.7 : Math.sin(phase * 0.7) * 0.08;
    const tilt = action === "attack" ? swing * 0.08 : (moving ? swing * 0.025 : 0);
    ctx.save();
    ctx.translate(x, y + bob);
    ctx.rotate(tilt);
    ctx.scale(1 + (action === "attack" ? 0.04 : 0), 1 - (action === "attack" ? 0.025 : 0));
    ctx.scale(actor.direction === "left" ? -1 : 1, 1);
    const drawn = this.drawSprite(imgSource, 0, 0, w, h);
    ctx.restore();
    return drawn;
  },

  // Thuật toán Flood Fill để xóa nền giả (checkerboard) của ảnh AI
  _removeBg(img) {
    const cvs = document.createElement("canvas");
    cvs.width = img.naturalWidth;
    cvs.height = img.naturalHeight;
    const ctxC = cvs.getContext("2d");
    ctxC.drawImage(img, 0, 0);
    const imgData = ctxC.getImageData(0, 0, cvs.width, cvs.height);
    const data = imgData.data;
    
    // Lấy màu mẫu từ góc trên bên trái
    const bgR1 = data[0], bgG1 = data[1], bgB1 = data[2];
    // Lấy màu mẫu thứ 2 (dành cho checkerboard) cách vài pixel
    const bgR2 = data[16] || bgR1, bgG2 = data[17] || bgG1, bgB2 = data[18] || bgB1;
    
    const stack = [[0, 0], [cvs.width - 1, 0], [0, cvs.height - 1], [cvs.width - 1, cvs.height - 1]];
    const visited = new Uint8Array(cvs.width * cvs.height);
    const getIdx = (x, y) => (y * cvs.width + x) * 4;
    
    while(stack.length) {
      const [x, y] = stack.pop();
      if (x < 0 || x >= cvs.width || y < 0 || y >= cvs.height) continue;
      
      const vIdx = y * cvs.width + x;
      if (visited[vIdx]) continue;
      visited[vIdx] = 1;
      
      const idx = getIdx(x, y);
      const r = data[idx], g = data[idx+1], b = data[idx+2], a = data[idx+3];
      if (a === 0) continue;
      
      const match1 = Math.abs(r-bgR1) < 40 && Math.abs(g-bgG1) < 40 && Math.abs(b-bgB1) < 40;
      const match2 = Math.abs(r-bgR2) < 40 && Math.abs(g-bgG2) < 40 && Math.abs(b-bgB2) < 40;
      const isWhiteGrey = r > 150 && Math.abs(r-g) < 25 && Math.abs(g-b) < 25;
      
      if (match1 || match2 || isWhiteGrey) {
        data[idx+3] = 0; // Transparent
        stack.push([x+1, y], [x-1, y], [x, y+1], [x, y-1]);
      }
    }
    
    ctxC.putImageData(imgData, 0, 0);
    // Trả về trực tiếp thẻ canvas để vẽ luôn, không cần khởi tạo lại Image
    cvs.isReady = true;
    return cvs;
  },
};
