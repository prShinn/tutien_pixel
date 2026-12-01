"use strict";

// Training ground: turns the first route map (Thanh Mộc Nguyên) into "Thao Trường Luyện Tập".
// - Draws pixel sprite sheets for two training dummies (người rơm, cọc gỗ), same 4x4 / 64 px grid as catalog monsters.
// - Upserts the dummy monster records (trainingDummy: true -> BE skips AI, loot and quest progress).
// - Replaces the map's monster packs with dummy rows, renames the map and every portal that points to it.
// - Opens PvP on every non-city map (rules.pvp = true); cities stay safe (BE pvpAllowedOn).
// Idempotent, audited. Usage: node scripts/seed-training-ground.js [--apply]
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");
const crypto = require("node:crypto");
const { createRequire } = require("node:module");
const root = path.resolve(__dirname, "..");
const backend = path.resolve(process.env.GAME_BACKEND_DIR || path.join(root, "../tutien_pixel_be"));
if (typeof process.loadEnvFile !== "function") throw new Error("Run this script with Node.js 24, matching the BE runtime.");
if (fs.existsSync(path.join(backend, ".env"))) process.loadEnvFile(path.join(backend, ".env"));
const req = createRequire(path.join(backend, "package.json"));
const mysql = req("mysql2/promise");
const { db } = req("./src/config");
const { validateWorld } = req("./src/admin/admin-world-service");
const { isMonsterSpawnTile } = req("./src/world/world-service");
const ACTOR = "training-ground";
const MAP_CODE = "lt_thanh_moc_nguyen";
const MAP_NAME = "Thao Trường Luyện Tập";
const ASSET_DIR = path.join(root, "public/assets/monsters/training");
const decode = (value) => (typeof value === "string" ? JSON.parse(value) : value);

// ---------- tiny PNG encoder ----------
const CRC = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc32 = (buf) => { let c = -1; for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
function png(width, height, rgba) {
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 6;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

// ---------- pixel canvas ----------
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), 255];
function canvas(size) {
  const px = new Array(size * size).fill(null);
  const set = (x, y, c) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < size && y < size) px[y * size + x] = c; };
  return {
    size, px, set,
    rect(x, y, w, h, c) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) set(x + i, y + j, typeof c === "function" ? c(i, j) : c); },
    ellipse(cx, cy, rx, ry, c) {
      for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
        const d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
        if (d <= 1) set(x, y, typeof c === "function" ? c(x, y, d) : c);
      }
    },
    outline(c) {
      const copy = px.slice();
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        if (copy[y * size + x]) continue;
        const n = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => copy[(y + dy) * size + x + dx] && x + dx >= 0 && x + dx < size);
        if (n) px[y * size + x] = c;
      }
    },
  };
}

// Straw training man: post, crossbar arms, rope-bound straw body, burlap head with stitched face.
function drawStrawMan(cv) {
  const wood = hex("#7a4f2c"), woodHi = hex("#a06a3c"), woodLo = hex("#4e3019");
  const straw = hex("#d9b452"), strawHi = hex("#f1d77e"), strawLo = hex("#a9822f"), rope = hex("#6b3e22");
  const sack = hex("#cdb48a"), sackLo = hex("#9e8460"), stitch = hex("#3a2616"), cloth = hex("#b8433a"), clothLo = hex("#7d2a24");
  cv.rect(30, 30, 4, 30, (i) => (i === 0 ? woodHi : i === 3 ? woodLo : wood)); // post
  cv.rect(26, 58, 12, 3, woodLo); // ground stake
  cv.rect(12, 27, 40, 3, (i, j) => (j === 0 ? woodHi : j === 2 ? woodLo : wood)); // crossbar
  for (const side of [-1, 1]) { // straw tufts at the arm ends
    for (let k = 0; k < 5; k++) cv.rect(side < 0 ? 8 + k % 2 : 52 - k % 2, 25 + k, 4, 1, k % 2 ? strawLo : straw);
    cv.rect(side < 0 ? 14 : 47, 26, 3, 5, rope);
  }
  cv.ellipse(32, 38, 10, 12, (x, y, d) => ((x + y) % 4 === 0 ? strawLo : d > 0.65 ? (x < 32 ? strawHi : strawLo) : straw)); // straw body
  cv.rect(23, 36, 18, 2, rope); cv.rect(24, 44, 16, 2, rope); // binding ropes
  cv.rect(22, 30, 20, 4, (i) => (i < 2 || i > 17 ? clothLo : cloth)); // red sash on shoulders
  for (let k = 0; k < 4; k++) cv.rect(26 + k * 3, 49 + (k % 2), 2, 3, strawLo); // straw skirt
  cv.ellipse(32, 18, 8, 8, (x, y, d) => (d > 0.7 && x > 32 ? sackLo : sack)); // burlap head
  cv.rect(29, 25, 6, 2, rope); // neck tie
  for (const [ex] of [[28], [35]]) { cv.set(ex, 16, stitch); cv.set(ex + 1, 17, stitch); cv.set(ex + 1, 16, stitch); cv.set(ex, 17, stitch); } // X eyes
  cv.rect(29, 21, 6, 1, stitch); cv.set(30, 22, stitch); cv.set(33, 22, stitch); // stitched mouth
  cv.rect(28, 9, 8, 2, strawHi); cv.set(27, 10, straw); cv.set(36, 10, straw); // straw hair
  cv.ellipse(32, 38, 4, 4, (x, y, d) => (d > 0.55 ? hex("#f4efe2") : hex("#c0392b"))); // target ring
  cv.set(32, 38, hex("#f4efe2"));
}

// Wooden training post (mộc nhân thung): ringed log with three peg arms and a leg peg.
function drawWoodPost(cv) {
  const log = hex("#8a5a32"), logHi = hex("#b37a46"), logLo = hex("#5a3720"), ring = hex("#4a2c18"), peg = hex("#6e4527"), pegHi = hex("#9a6538");
  cv.rect(24, 8, 16, 50, (i, j) => (j % 11 === 0 ? ring : i < 3 ? logHi : i > 12 ? logLo : (i + j) % 7 === 0 ? logLo : log));
  cv.ellipse(32, 8, 8, 3, (x, y, d) => (d > 0.6 ? ring : hex("#c79560"))); // cut top with rings
  cv.ellipse(32, 8, 3, 1.2, hex("#a87442"));
  cv.rect(14, 22, 10, 3, (i, j) => (j === 0 ? pegHi : peg)); cv.rect(40, 22, 10, 3, (i, j) => (j === 0 ? pegHi : peg)); // upper arms
  cv.rect(38, 32, 12, 3, (i, j) => (j === 0 ? pegHi : peg)); // middle arm
  cv.rect(40, 44, 6, 3, peg); cv.rect(45, 44, 3, 10, peg); // leg peg
  cv.rect(18, 56, 28, 4, (i, j) => (j === 0 ? hex("#6f6a62") : hex("#4c4842"))); // stone base
  cv.rect(28, 28, 8, 2, hex("#c0392b")); cv.rect(28, 30, 8, 1, hex("#7d2a24")); // red wrap
}

function sheet(draw) {
  const cell = 64, size = cell * 4;
  const base = canvas(cell);
  draw(base);
  base.outline(hex("#1c120b"));
  const out = Buffer.alloc(size * size * 4);
  // rows: idle / walk / attack / hit. Dummies stay planted; idle sways, hit row tilts + flashes.
  const poses = [
    [0, 0, 0, 0].map((t, c) => ({ tilt: [0, 0.03, 0, -0.03][c] })),
    [0, 0, 0, 0].map((t, c) => ({ tilt: [0, 0.03, 0, -0.03][c] })),
    [0, 0, 0, 0].map((t, c) => ({ tilt: [0, 0.05, 0.08, 0.03][c] })),
    [{ tilt: 0.16, flash: 0.75 }, { tilt: 0.1, flash: 0.35, red: true }, { tilt: -0.06 }, { tilt: 0.02 }],
  ];
  poses.forEach((row, r) => row.forEach(({ tilt = 0, flash = 0, red = false }, c) => {
    for (let y = 0; y < cell; y++) for (let x = 0; x < cell; x++) {
      const sx = Math.round(x - tilt * (60 - y)); // pivot at the ground
      const col = sx >= 0 && sx < cell ? base.px[y * cell + sx] : null;
      if (!col) continue;
      const mix = red ? [255, 70, 60] : [255, 255, 255];
      const o = ((r * cell + y) * size + c * cell + x) * 4;
      for (let k = 0; k < 3; k++) out[o + k] = Math.round(col[k] * (1 - flash) + mix[k] * flash);
      out[o + 3] = 255;
    }
  }));
  return png(size, size, out);
}

const DUMMIES = [
  { code: "TRAINING_NGUOI_ROM", name: "Người Rơm Luyện Công", icon: "🎯", file: "nguoi_rom_sheet.png", draw: drawStrawMan, color: "#d9b452",
    description: "Người rơm bó dây gai, không phản công. Dùng để thử sát thương và kỹ năng." },
  { code: "TRAINING_COC_GO", name: "Mộc Nhân Thung", icon: "🪵", file: "coc_go_sheet.png", draw: drawWoodPost, color: "#8a5a32",
    description: "Cọc gỗ luyện quyền cước, rất bền, không phản công. Dùng để thử chuỗi kỹ năng." },
];
const dummyDoc = (d) => ({
  id: d.code, code: d.code, name: d.name, icon: d.icon, img: `./assets/monsters/training/${d.file}`,
  animation: { kind: "grid", cols: 4, rows: 4, width: 22, height: 22 },
  type: "NORMAL", level: 1, linhCan: "THO", nguHanh: ["THO"], color: d.color,
  hp: 500000, maxHp: 500000, mp: 0, maxMp: 0, atk: 0, def: 0, speed: 0, attackType: "PHYSICAL",
  lootTableId: null, respawnMs: 3000, trainingDummy: true, description: d.description,
});

async function main() {
  const apply = process.argv.includes("--apply");
  const sheets = DUMMIES.map((d) => ({ d, bytes: sheet(d.draw) }));
  const c = await mysql.createConnection({ host: db.host, port: db.port, user: db.user, password: db.password, database: db.database });
  try {
    const [rows] = await c.query("SELECT code, status, version, document_json AS doc FROM admin_worlds WHERE status <> 'DELETED'");
    const worlds = rows.map((r) => ({ ...decode(r.doc), status: r.status, version: Number(r.version) }));
    const target = worlds.find((w) => w.code === MAP_CODE);
    if (!target) throw new Error(`${MAP_CODE} not found; run seed-world-route-v2 first`);

    // Dummy rows laid out around the safe camp road: straw men on the north side, wooden posts on the south side.
    const spawns = [];
    const ROAD_Y = Number(target.spawnY);
    [[40, ROAD_Y - 14], [70, ROAD_Y - 14], [100, ROAD_Y - 14], [130, ROAD_Y - 14]].forEach(([x, y], i) => spawns.push({ packId: `PACK_${MAP_CODE}_ROM_${i}`, templateId: DUMMIES[0].code, centerX: x, centerY: y }));
    [[40, ROAD_Y + 14], [70, ROAD_Y + 14], [100, ROAD_Y + 14], [130, ROAD_Y + 14]].forEach(([x, y], i) => spawns.push({ packId: `PACK_${MAP_CODE}_GO_${i}`, templateId: DUMMIES[1].code, centerX: x, centerY: y }));
    const ground = target.layers?.ground, objects = target.layers?.objects, jsonMap = target.jsonMap;
    for (const s of spawns) for (let y = s.centerY - 6; y <= s.centerY + 6; y++) for (let x = s.centerX - 8; x <= s.centerX + 8; x++) {
      if (x > 2 && y > 2 && x < target.w - 3 && y < target.h - 3) { ground[y][x] = 4; objects[y][x] = -1; jsonMap[y][x] = 0; }
    }
    for (const s of spawns) Object.assign(s, { count: 3, radius: 4, aggroRange: 0.01, leashDistance: 0.01, chaseDurationMs: 1 });
    const portalsTo = (w) => (w.portals || []).filter((p) => p.toMap === MAP_CODE || p.denMap === MAP_CODE);
    const next = {
      ...target,
      tenMap: MAP_NAME,
      recommendedLevelMin: 1, recommendedLevelMax: 999, recommendedRealmMin: 1, recommendedRealmMax: 13,
      monsters: DUMMIES.map(dummyDoc),
      monsterSpawns: spawns,
      tags: ["training", "pvp"],
      rules: { ...(target.rules || {}), pvp: true, monsterPacksOnly: true },
      npcs: (target.npcs || []).map((n) => (n.id === `${MAP_CODE}_guide`
        ? { ...n, name: "Giáo Đầu Thao Trường", role: "Huấn luyện", dialog: "Thao trường luyện tập: người rơm phía bắc, mộc nhân thung phía nam, không phản công, hồi sinh nhanh. Bật Tàn sát để tỷ thí với đạo hữu khác." }
        : n)),
      version: target.version + 1,
    };
    const renamed = worlds.filter((w) => w.code !== MAP_CODE && portalsTo(w).length).map((w) => ({
      ...w, portals: w.portals.map((p) => (portalsTo(w).includes(p) ? { ...p, tenMapDen: MAP_NAME } : p)), version: w.version + 1,
    }));
    const pvpOpened = worlds.filter((w) => w.code !== MAP_CODE && !["CITY", "TOWN", "VILLAGE"].includes(String(w.type).toUpperCase()) && w.rules?.pvp === false)
      .map((w) => renamed.find((r) => r.code === w.code) || { ...w, version: w.version + 1 })
      .map((w) => ({ ...w, rules: { ...w.rules, pvp: true } }));
    const changed = new Map([[next.code, next], ...renamed.map((w) => [w.code, w]), ...pvpOpened.map((w) => [w.code, w])]);
    const catalog = worlds.map((w) => changed.get(w.code) || w);
    for (const w of changed.values()) {
      const v = validateWorld(w, catalog);
      if (!v.valid) throw new Error(`${w.code}: ${JSON.stringify(v.errors)}`);
    }
    for (const s of spawns) if (!isMonsterSpawnTile(next, s.centerX, s.centerY)) throw new Error(`Blocked dummy spawn ${s.packId}`);
    const report = { mode: apply ? "apply" : "preview", map: `${MAP_CODE} -> ${MAP_NAME}`, dummies: spawns.length * 3, portalsRenamed: renamed.map((w) => w.code), pvpOpened: pvpOpened.map((w) => w.code), sheets: sheets.map((s) => `${s.d.file} ${s.bytes.length}B`) };
    if (!apply) { console.log(JSON.stringify(report, null, 2)); return; }

    fs.mkdirSync(ASSET_DIR, { recursive: true });
    for (const { d, bytes } of sheets) fs.writeFileSync(path.join(ASSET_DIR, d.file), bytes);
    await c.beginTransaction();
    const audit = (action, resource, before, after) => c.execute("INSERT INTO admin_audit_logs (id, actor_id, action, resource, before_json, after_json, request_id) VALUES (?, ?, ?, ?, ?, ?, ?)",
      [crypto.randomUUID(), ACTOR, action, resource, before ? JSON.stringify(before) : null, JSON.stringify(after), ACTOR]);
    for (const d of DUMMIES) {
      const doc = dummyDoc(d);
      const [[old]] = await c.execute("SELECT document_json AS doc, version FROM admin_content_records WHERE collection_name = 'monsters' AND record_id = ? FOR UPDATE", [d.code]);
      if (old) await c.execute("UPDATE admin_content_records SET document_json = ?, is_deleted = 0, version = version + 1, updated_by = ? WHERE collection_name = 'monsters' AND record_id = ?", [JSON.stringify(doc), ACTOR, d.code]);
      else await c.execute("INSERT INTO admin_content_records (collection_name, record_id, document_json, is_deleted, version, updated_by) VALUES ('monsters', ?, ?, 0, 1, ?)", [d.code, JSON.stringify(doc), ACTOR]);
      await audit(old ? "CONTENT_UPDATE" : "CONTENT_CREATE", `monsters:${d.code}`, old ? decode(old.doc) : null, doc);
    }
    for (const w of changed.values()) {
      const before = worlds.find((x) => x.code === w.code);
      const { status, ...doc } = w;
      await c.execute("UPDATE admin_worlds SET document_json = ?, version = ?, updated_by = ? WHERE code = ?", [JSON.stringify(doc), w.version, ACTOR, w.code]);
      await audit("WORLD_UPDATE", `world:${w.code}`, before, doc);
    }
    await c.commit();
    console.log(JSON.stringify({ persisted: true, ...report }));
  } catch (error) {
    await c.rollback().catch(() => {});
    throw error;
  } finally { await c.end(); }
}
main().catch((error) => { console.error(`Training ground failed: ${error.code || error.message}`); process.exitCode = 1; });
