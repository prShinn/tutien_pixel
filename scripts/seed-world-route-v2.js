"use strict";

// World route v2: 15 hunting maps chained from the starting town, laid out MU / KPAH style.
// - 4 band maps (lv 2–20) for the catalog-v1 normals, 11 zone maps (lv 21–117) for monster bank v2.
// - Each map: safe camp + NPCs at the west spawn, one east-west road, packs placed off-road with
//   level rising west -> east; zone maps add a golden pack mid-map, an elite camp and a boss arena at the far end.
// - Uses rules.monsterPacksOnly so pack counts are exact (1–20) and spawn tiles are validated.
// Insert-if-absent (admin edits preserved), audited. Usage: node scripts/seed-world-route-v2.js [--apply]
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { createRequire } = require("node:module");
const root = path.resolve(__dirname, "..");
const backend = path.resolve(process.env.GAME_BACKEND_DIR || path.join(root, "../tutien_pixel_be"));
if (typeof process.loadEnvFile !== "function") throw new Error("Run this script with Node.js 24, matching the BE runtime.");
if (fs.existsSync(path.join(backend, ".env"))) process.loadEnvFile(path.join(backend, ".env"));
const req = createRequire(path.join(backend, "package.json"));
const mysql = req("mysql2/promise");
const { db } = req("./src/config");
const seed = req("./src/data/mock-data");
const { validateWorld } = req("./src/admin/admin-world-service");
const { isMonsterSpawnTile } = req("./src/world/world-service");
const ACTOR = "world-route-v2";
const ENTRY_PORTAL = "route_v2_entry";
const decode = (value) => (typeof value === "string" ? JSON.parse(value) : value);
const W = 240, H = 160, ROAD_Y = 80;

// [code, name, biome, levelMin, levelMax] for v1 normals (picked by level from the catalog-v1 sprite manifest).
const BANDS = [
  ["lt_thanh_moc_nguyen", "Thanh Mộc Nguyên", "FOREST_VALLEY", 2, 5],
  ["lt_han_thuy_dam", "Hàn Thủy Đầm", "RIVER_VALLEY", 6, 10],
  ["lt_xich_nham_linh", "Xích Nham Lĩnh", "MOUNTAIN_FOOTHILL", 11, 15],
  ["lt_loi_phong_dinh", "Lôi Phong Đỉnh", "MOUNTAIN", 16, 20],
];
// zone code (monster bank v2 `zone` field) -> [map code, biome]
const ZONE_MAPS = {
  HAC_MO: ["lt_hac_moc_co_mo", "FOREST"], BANG_NGUYEN: ["lt_bang_nguyen_tuyet_vuc", "RIVER_VALLEY"],
  THAN_THAP: ["lt_that_lac_than_thap", "MOUNTAIN"], LONG_CUNG: ["lt_hai_uyen_long_cung", "RIVER_VALLEY"],
  XICH_SA: ["lt_xich_sa_hoang_mac", "MOUNTAIN_FOOTHILL"], VAN_DAO: ["lt_thien_khong_van_dao", "MOUNTAIN"],
  HU_KHONG: ["lt_hu_khong_liet_coc", "MOUNTAIN_FOOTHILL"], HUYET_VUC: ["lt_u_minh_huyet_vuc", "FOREST"],
  CHIEN_TRUONG: ["lt_co_than_chien_truong", "MOUNTAIN_FOOTHILL"], DE_DIEN: ["lt_thien_de_dien", "MOUNTAIN"],
  HON_DON: ["lt_hon_don_khoi_nguyen", "FOREST_VALLEY"],
};
const ZONE_ORDER = Object.keys(ZONE_MAPS);
const ZONE_NAMES = { HAC_MO: "Hắc Mộc Cổ Mộ", BANG_NGUYEN: "Băng Nguyên Tuyết Vực", THAN_THAP: "Thất Lạc Thần Tháp", LONG_CUNG: "Hải Uyên Long Cung",
  XICH_SA: "Xích Sa Hoang Mạc", VAN_DAO: "Thiên Không Vân Đảo", HU_KHONG: "Hư Không Liệt Cốc", HUYET_VUC: "U Minh Huyết Vực",
  CHIEN_TRUONG: "Cổ Thần Chiến Trường", DE_DIEN: "Thiên Đế Điện", HON_DON: "Hỗn Độn Khởi Nguyên" };
// World bosses get an arena on the zone map whose level band contains them.
const WORLD_BOSS_ZONE = { TG_CUU_U_HUYET_LANG_VUONG: "THAN_THAP", TG_THAI_CO_VIEM_THU_HOANG: "HU_KHONG", TG_HON_DON_THE_GIOI_THU: "HON_DON" };

// Off-road normal slots, ordered west -> east so levels rise with distance from the safe camp (>= 45 tiles apart per row).
const NORMAL_SLOTS = [[55, 35], [55, 125], [78, 57], [78, 103], [100, 35], [100, 125], [145, 35], [145, 125], [168, 57], [168, 103], [190, 35], [190, 125]];
const ZONE_NORMAL_SLOTS = [[55, 35], [55, 125], [100, 35], [100, 125], [145, 35], [145, 125], [190, 35], [190, 125]];
const GOLDEN_SLOT = [122, 57], ELITE_SLOT = [214, 40], BOSS_SLOT = [214, 124], WORLD_BOSS_SLOT = [122, 112];
// Pack tuning (map units): normals barely pull neighbours; boss stays in its arena (short leash).
const PACK = {
  NORMAL: { count: 5, radius: 5, aggroRange: 22, leashDistance: 34, chaseDurationMs: 4500 },
  GOLDEN: { count: 1, radius: 3, aggroRange: 20, leashDistance: 40, chaseDurationMs: 5000 },
  ELITE: { count: 3, radius: 4, aggroRange: 28, leashDistance: 40, chaseDurationMs: 6000 },
  BOSS: { count: 1, radius: 2, aggroRange: 32, leashDistance: 30, chaseDurationMs: 8000 },
  WORLD: { count: 1, radius: 2, aggroRange: 36, leashDistance: 30, chaseDurationMs: 10000 },
};

function makeMap(code, tenMap, biome, index, packs, defs, levelMin, levelMax, extraNote) {
  const mountain = biome.startsWith("MOUNTAIN");
  const ground = Array.from({ length: H }, () => Array(W).fill(mountain ? 1 : 0));
  const objects = Array.from({ length: H }, () => Array(W).fill(-1));
  const elevation = Array.from({ length: H }, () => Array(W).fill(0));
  const collision = Array.from({ length: H }, () => Array(W).fill(0));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const river = biome === "RIVER_VALLEY" ? 120 + Math.round(Math.sin(y * 0.09 + index) * 7) : -99;
    if (Math.abs(x - river) < 4) { ground[y][x] = 2; collision[y][x] = 2; }
    if (x < 3 || y < 3 || x > W - 4 || y > H - 4) { objects[y][x] = 6; collision[y][x] = 2; }
    else if ((x * 31 + y * 17 + index * 19) % 89 === 0 && Math.abs(x - river) > 7) { objects[y][x] = mountain ? 6 : 5; collision[y][x] = 2; }
    if (mountain) elevation[y][x] = Math.floor(y / 54);
  }
  const clear = (cx, cy, r) => {
    for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) {
      if (x > 2 && y > 2 && x < W - 3 && y < H - 3) { ground[y][x] = 4; objects[y][x] = -1; collision[y][x] = 0; }
    }
  };
  for (let x = 6; x < W - 5; x++) clear(x, ROAD_Y, 3); // main road (bridges any river)
  for (const lane of [55, 100, 145, 190]) for (let y = 18; y < H - 17; y++) clear(lane, y, 2);
  for (let x = 55; x <= 190; x++) { clear(x, 35, 1); clear(x, 125, 1); }
  clear(214, 40, 9); clear(214, 124, 12); for (let y = ROAD_Y; y <= 124; y++) clear(214, y, 2); for (let y = 40; y <= ROAD_Y; y++) clear(214, y, 2);
  for (const p of packs) clear(p.centerX, p.centerY, p.tier === "BOSS" || p.tier === "WORLD" ? 10 : 8);
  clear(16, ROAD_Y, 9); // safe camp
  const npcs = [
    { id: `${code}_guide`, name: "Dẫn Lộ Tu Sĩ", role: "Dẫn đường", x: 14, y: 72, type: "dialog", img: "./assets/characters/npc-elder-guide-v2.png",
      dialog: `${tenMap}: yêu thú cấp ${levelMin}–${levelMax}. Càng đi về phía đông quái càng mạnh${extraNote}. Đi giữa đường chính để tránh kéo nhầm bãi.` },
    { id: `${code}_herbalist`, name: "Dược Sư Du Phương", role: "Bán thuốc", x: 18, y: 88, type: "shop", shopCategory: "ALCHEMY", dialog: "Mua thuốc hồi phục trước khi tiến sâu vào bãi quái." },
  ];
  return {
    id: code, code, tenMap, type: "PLAIN", biome, status: "PUBLISHED", version: 1, isDefault: false, regionId: "LUYEN_THU_ROUTE",
    tier: index + 1, recommendedLevelMin: levelMin, recommendedLevelMax: levelMax,
    recommendedRealmMin: Math.max(1, Math.ceil(levelMin / 9)), recommendedRealmMax: Math.min(13, Math.ceil(levelMax / 9)),
    w: W, h: H, spawnX: 16, spawnY: ROAD_Y, jsonMap: collision, layers: { ground, objects, elevation }, npcs,
    monsters: defs, monsterSpawns: packs.map(({ tier, ...pack }) => pack), portals: [],
    tags: ["route-v2", "hunting"], rules: { pvp: false, monsterPacksOnly: true },
  };
}

const pack = (mapCode, i, monster, [centerX, centerY], tier) => ({ packId: `PACK_${mapCode}_${i}`, templateId: monster.code, centerX, centerY, tier, ...PACK[tier] });

function reachable(map) {
  const seen = new Uint8Array(map.w * map.h), queue = [[map.spawnX, map.spawnY]];
  for (let head = 0; head < queue.length; head++) {
    const [x, y] = queue[head];
    if (x < 0 || y < 0 || x >= map.w || y >= map.h || seen[y * map.w + x] || map.jsonMap[y][x] === 2) continue;
    seen[y * map.w + x] = 1;
    queue.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }
  for (const p of [...map.npcs, ...map.portals, ...map.monsterSpawns.map((s) => ({ x: s.centerX, y: s.centerY }))]) {
    if (!seen[p.y * map.w + p.x]) throw new Error(`Unreachable point (${p.x},${p.y}) in ${map.code}`);
  }
  for (const s of map.monsterSpawns) if (!isMonsterSpawnTile(map, s.centerX, s.centerY)) throw new Error(`Pack on blocked tile: ${s.packId}`);
}

async function main() {
  const apply = process.argv.includes("--apply");
  const c = await mysql.createConnection({ host: db.host, port: db.port, user: db.user, password: db.password, database: db.database });
  try {
    const [records] = await c.query("SELECT record_id AS id, document_json AS doc, is_deleted AS deleted FROM admin_content_records WHERE collection_name = 'monsters'");
    const monsters = new Map(seed.monsterDefs.map((m) => [m.code, m]));
    for (const r of records) if (r.deleted) monsters.delete(r.id); else monsters.set(r.id, decode(r.doc));
    const all = [...monsters.values()];
    const v1Codes = new Set(JSON.parse(fs.readFileSync(path.join(root, "public/assets/monsters/catalog-v1/manifest.json"), "utf8")).assets.map((a) => a.code));

    const maps = [];
    BANDS.forEach(([code, name, biome, min, max], i) => {
      const roster = all.filter((m) => v1Codes.has(m.code) && m.type === "NORMAL" && m.level >= min && m.level <= max).sort((a, b) => a.level - b.level);
      if (!roster.length || roster.length > NORMAL_SLOTS.length) throw new Error(`Band ${code} roster size ${roster.length}`);
      const slots = NORMAL_SLOTS.slice(0, roster.length);
      const packs = roster.map((m, n) => pack(code, n, m, slots[n], "NORMAL"));
      maps.push(makeMap(code, name, biome, i, packs, roster, min, max, ""));
    });
    ZONE_ORDER.forEach((zone, z) => {
      const [code, biome] = ZONE_MAPS[zone];
      const inZone = all.filter((m) => m.zone === zone);
      const normals = inZone.filter((m) => m.tier === "NORMAL").sort((a, b) => a.level - b.level);
      const golden = inZone.find((m) => m.tier === "GOLDEN"), elite = inZone.find((m) => m.tier === "ELITE"), boss = inZone.find((m) => m.tier === "BOSS");
      if (normals.length !== 4 || !golden || !elite || !boss) throw new Error(`Zone ${zone} is incomplete in the monster catalog; run seed-monster-catalog-v2 first`);
      const packs = [];
      normals.forEach((m, n) => { packs.push(pack(code, n * 2, m, ZONE_NORMAL_SLOTS[n * 2], "NORMAL")); packs.push(pack(code, n * 2 + 1, m, ZONE_NORMAL_SLOTS[n * 2 + 1], "NORMAL")); });
      packs.push(pack(code, 8, golden, GOLDEN_SLOT, "GOLDEN"), pack(code, 9, elite, ELITE_SLOT, "ELITE"), pack(code, 10, boss, BOSS_SLOT, "BOSS"));
      const worldBoss = all.find((m) => WORLD_BOSS_ZONE[m.code] === zone);
      if (worldBoss) packs.push(pack(code, 11, worldBoss, WORLD_BOSS_SLOT, "WORLD"));
      const defs = [...normals, golden, elite, boss, ...(worldBoss ? [worldBoss] : [])];
      const levels = defs.filter((m) => m.tier !== "WORLD").map((m) => m.level);
      const note = `; Hoàng Kim ${golden.name} hiếm ở giữa map, tinh anh ở đông bắc, boss ${boss.name} ở đông nam${worldBoss ? `, boss thế giới ${worldBoss.name} ở trung tâm nam (hồi sinh 1 giờ)` : ""}`;
      maps.push(makeMap(code, ZONE_NAMES[zone], biome, BANDS.length + z, packs, defs, Math.min(...levels), Math.max(...levels), note));
    });

    // Load current worlds (DB overrides seed) to link the entry portal from the starting town.
    const [stored] = await c.query("SELECT code, status, version, document_json AS doc FROM admin_worlds");
    const worldMap = new Map(seed.worlds.map((w) => [w.code, w]));
    for (const row of stored) if (row.status === "DELETED") worldMap.delete(row.code); else worldMap.set(row.code, { ...decode(row.doc), status: row.status, version: Number(row.version) });
    const anchor = worldMap.get("thanh_van_tran") || [...worldMap.values()].find((w) => w.isDefault);
    if (!anchor) throw new Error("No starting town");
    const ax = Number(anchor.spawnX), ay = Number(anchor.spawnY);
    let gate = (anchor.portals || []).find((p) => p.id === ENTRY_PORTAL);
    for (let r = 10; r <= 24 && !gate; r++) for (const [dx, dy] of [[0, r], [-r, 0], [0, -r], [r, 0]]) {
      const x = ax + dx, y = ay + dy;
      if (anchor.jsonMap?.[y]?.[x] != null && anchor.jsonMap[y][x] !== 2 && !(anchor.portals || []).some((p) => Math.hypot(p.x - x, p.y - y) < 8) && !(anchor.npcs || []).some((n) => Math.hypot(n.x - x, n.y - y) < 4)) { gate = { x, y }; break; }
    }
    if (!gate) throw new Error("No free walkable gate tile near the town spawn");
    const portal = (id, x, y, target, toX, toY) => ({ id, x, y, toMap: target.code, denMap: target.code, toX, toY, tenMapDen: target.tenMap });
    maps.forEach((map, i) => {
      const prev = i ? maps[i - 1] : anchor;
      map.portals.push(portal(`${map.code}_return`, 6, ROAD_Y, prev, i ? W - 12 : ax, i ? ROAD_Y : ay));
      if (i < maps.length - 1) map.portals.push(portal(`${map.code}_forward`, W - 6, ROAD_Y, maps[i + 1], 12, ROAD_Y));
    });
    const linkedAnchor = { ...anchor, portals: [...(anchor.portals || []).filter((p) => p.id !== ENTRY_PORTAL), portal(ENTRY_PORTAL, gate.x, gate.y, maps[0], 12, ROAD_Y)] };
    const catalog = [...[...worldMap.values()].filter((w) => w.code !== anchor.code && !maps.some((m) => m.code === w.code)), linkedAnchor, ...maps];
    for (const map of [...maps, linkedAnchor]) {
      const v = validateWorld(map, catalog);
      if (!v.valid || v.warnings.length) throw new Error(`${map.code}: ${JSON.stringify({ errors: v.errors, warnings: v.warnings })}`);
    }
    maps.forEach(reachable);
    const [[packet]] = await c.query("SELECT @@max_allowed_packet AS bytes");
    const sizes = [linkedAnchor, ...maps].map((m) => Buffer.byteLength(JSON.stringify(m)));
    const report = {
      mode: apply ? "apply" : "preview", anchor: anchor.code, gate, maxDocBytes: Math.max(...sizes), mysqlPacket: Number(packet.bytes),
      maps: maps.map((m) => `${m.code} lv${m.recommendedLevelMin}-${m.recommendedLevelMax} packs=${m.monsterSpawns.length} mobs=${m.monsterSpawns.reduce((s, p) => s + p.count, 0)}`),
    };
    if (!apply) { console.log(JSON.stringify(report, null, 2)); return; }
    if (report.mysqlPacket < report.maxDocBytes * 2.5) throw new Error("MySQL max_allowed_packet too small for world + audit documents");

    await c.beginTransaction();
    const audit = (action, resource, before, after) => c.execute("INSERT INTO admin_audit_logs (id, actor_id, action, resource, before_json, after_json, request_id) VALUES (?, ?, ?, ?, ?, ?, ?)",
      [crypto.randomUUID(), ACTOR, action, resource, before ? JSON.stringify(before) : null, JSON.stringify(after), ACTOR]);
    let created = 0;
    for (const map of maps) {
      const [[old]] = await c.execute("SELECT code FROM admin_worlds WHERE code = ? FOR UPDATE", [map.code]);
      if (old) continue; // preserve editor changes on rerun
      await c.execute("INSERT INTO admin_worlds (code, status, version, document_json, updated_by) VALUES (?, 'PUBLISHED', 1, ?, ?)", [map.code, JSON.stringify(map), ACTOR]);
      await audit("WORLD_CREATE", `world:${map.code}`, null, map);
      created++;
    }
    const [[anchorRow]] = await c.execute("SELECT document_json AS doc, version, status FROM admin_worlds WHERE code = ? FOR UPDATE", [anchor.code]);
    const current = anchorRow ? { ...decode(anchorRow.doc), version: Number(anchorRow.version), status: anchorRow.status } : anchor;
    let anchorLinked = false;
    if (!(current.portals || []).some((p) => p.id === ENTRY_PORTAL)) {
      const next = { ...current, portals: [...(current.portals || []), linkedAnchor.portals.find((p) => p.id === ENTRY_PORTAL)], version: Number(current.version || 0) + 1 };
      await c.execute("INSERT INTO admin_worlds (code, status, version, document_json, updated_by) VALUES (?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE document_json = VALUES(document_json), version = VALUES(version), updated_by = VALUES(updated_by)",
        [next.code, next.status === "DRAFT" ? "DRAFT" : "PUBLISHED", next.version, JSON.stringify(next), ACTOR]);
      await audit("WORLD_UPDATE", `world:${next.code}`, anchorRow ? current : null, next);
      anchorLinked = true;
    }
    await c.commit();
    console.log(JSON.stringify({ persisted: true, created, anchorLinked, anchor: anchor.code, gate }));
  } catch (error) {
    await c.rollback().catch(() => {});
    throw error;
  } finally { await c.end(); }
}
main().catch((error) => { console.error(`World route v2 failed: ${error.code || error.message}`); process.exitCode = 1; });
