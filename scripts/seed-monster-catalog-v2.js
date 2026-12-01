"use strict";

// Monster bank v2: KPAH / Hiệp Sĩ Online -> MU-style level ladder for combat tier 21..117.
// Each realm zone = 4 normal + 1 golden (MU "quái vàng") + 1 elite + 1 zone boss; plus 3 world bosses.
// Persists catalog definitions + loot tables only (insert-if-absent, audited); map spawn placement stays an editor action.
// Usage: node scripts/seed-monster-catalog-v2.js            -> preview (no DB)
//        node scripts/seed-monster-catalog-v2.js --apply    -> persist to BE MySQL
const path = require("node:path");
const fs = require("node:fs");
const crypto = require("node:crypto");
const { createRequire } = require("node:module");
const backend = path.resolve(process.env.GAME_BACKEND_DIR || path.join(__dirname, "../../tutien_pixel_be"));
const beRequire = createRequire(path.join(backend, "package.json"));
if (typeof process.loadEnvFile !== "function") throw new Error("Run this seed with Node.js 24, matching the BE runtime.");
if (fs.existsSync(path.join(backend, ".env"))) process.loadEnvFile(path.join(backend, ".env"));
const seed = beRequire("./src/data/mock-data");
const ACTOR = "seed-monsters-v2";
const spriteManifest = JSON.parse(fs.readFileSync(path.resolve(__dirname, "../public/assets/monsters/catalog-v1/manifest.json"), "utf8")).assets;

// Reuse the dedicated catalog-v1 pixel sheets by (element, body family); no new art is generated here.
const SKIN = {
  KIM: { LANG: "BACH_NHAN_LANG", TRU: "THIET_GIAP_TRU", YEU: "NGAN_DIEP_YEU" },
  MOC: { LANG: "DOC_NHA_LANG", TRU: "THANH_MAO_TRU", YEU: "HUYEN_CAN_MOC_YEU" },
  THUY: { LANG: "HUYEN_THUY_LANG", TRU: "HAN_BANG_TRU", YEU: "SUONG_DIEP_YEU" },
  HOA: { LANG: "DUNG_NHAM_LANG", TRU: "VIEM_NHA_THU", YEU: "PHAN_DIEP_YEU" },
  THO: { LANG: "THACH_BI_LANG", TRU: "NHAM_GIAP_TRU", YEU: "HOANG_SA_MOC_YEU" },
  AM: { LANG: "HUYEN_DA_LANG", TRU: "DA_HANH_TRU", YEU: "TU_DANG_YEU" },
  PHONG: { LANG: "BAO_PHONG_LANG", TRU: "VAN_MAO_TRU", YEU: "THIEN_PHONG_YEU" },
  LOI: { LANG: "KINH_LOI_LANG", TRU: "TU_DIEN_TRU", YEU: "THIEN_DIEN_MOC_YEU" },
};
const FAMILY_BASE = { LANG: "HOANG_SOI", TRU: "THO_HEO", YEU: "DOC_THAO" };
const COLORS = { KIM: "#d7c687", MOC: "#71b96e", THUY: "#65b4d8", HOA: "#e87947", THO: "#b89a6a", AM: "#ab79ce", PHONG: "#7dd6c1", LOI: "#edcf67" };

// [realmStt, zoneCode, zoneName, normals[4], elite, boss]; entry = [code, name, element, family]
const ZONES = [
  [3, "HAC_MO", "Hắc Mộc Cổ Mộ", [
    ["HAC_MO_THI_LANG", "Hắc Mộ Thi Lang", "AM", "LANG"], ["MO_DIA_THACH_TRU", "Mộ Địa Thạch Trư", "THO", "TRU"],
    ["THI_HOA_DANG_YEU", "Thi Hoa Đằng Yêu", "AM", "YEU"], ["CO_MO_SA_THU", "Cổ Mộ Sa Thú", "THO", "TRU"]],
    ["U_MINH_HO_LANG", "U Minh Hộ Lăng Lang", "AM", "LANG"], ["CO_MO_THI_VUONG", "Cổ Mộ Thi Vương", "AM", "TRU"]],
  [4, "BANG_NGUYEN", "Băng Nguyên Tuyết Vực", [
    ["TUYET_NGUYEN_LANG", "Tuyết Nguyên Lang", "THUY", "LANG"], ["HAN_PHONG_MAO_TRU", "Hàn Phong Mao Trư", "PHONG", "TRU"],
    ["BANG_TINH_THAO", "Băng Tinh Thảo", "THUY", "YEU"], ["TUYET_BAO_LANG", "Tuyết Bạo Lang", "PHONG", "LANG"]],
    ["HAN_BANG_CU_TRU", "Hàn Băng Cự Trư", "THUY", "TRU"], ["BANG_PHACH_YEU_HOANG", "Băng Phách Yêu Hoàng", "THUY", "YEU"]],
  [5, "THAN_THAP", "Thất Lạc Thần Tháp", [
    ["THAP_VE_THIET_LANG", "Tháp Vệ Thiết Lang", "KIM", "LANG"], ["LOI_VAN_TRU", "Lôi Văn Trư", "LOI", "TRU"],
    ["TAN_HON_DANG", "Tàn Hồn Đằng", "LOI", "YEU"], ["KIM_CUONG_THAP_THU", "Kim Cương Tháp Thú", "KIM", "TRU"]],
    ["THAP_TRAN_LOI_LANG", "Tháp Trấn Lôi Lang", "LOI", "LANG"], ["THAT_LAC_THAP_CHU", "Thất Lạc Tháp Chủ", "KIM", "YEU"]],
  [6, "LONG_CUNG", "Hải Uyên Long Cung", [
    ["HAI_UYEN_SA_LANG", "Hải Uyên Sa Lang", "THUY", "LANG"], ["LONG_CUNG_GIAP_TRU", "Long Cung Giáp Trư", "THUY", "TRU"],
    ["HAI_TAO_YEU", "Hải Tảo Yêu", "MOC", "YEU"], ["LOI_TRIEU_LANG", "Lôi Triều Lang", "LOI", "LANG"]],
    ["THAM_HAI_CU_THU", "Thâm Hải Cự Thú", "THUY", "TRU"], ["LONG_CUNG_HAI_VUONG", "Long Cung Hải Vương", "THUY", "LANG"]],
  [7, "XICH_SA", "Xích Sa Hoang Mạc", [
    ["XICH_SA_LANG", "Xích Sa Lang", "HOA", "LANG"], ["SA_MAC_THACH_TRU", "Sa Mạc Thạch Trư", "THO", "TRU"],
    ["HOA_LIEN_TU_YEU", "Hỏa Liên Tử Yêu", "HOA", "YEU"], ["DIA_HOA_THU", "Địa Hỏa Thú", "HOA", "TRU"]],
    ["SA_BAO_CUONG_LANG", "Sa Bạo Cuồng Lang", "THO", "LANG"], ["XICH_SA_VIEM_QUAN", "Xích Sa Viêm Quân", "HOA", "TRU"]],
  [8, "VAN_DAO", "Thiên Không Vân Đảo", [
    ["VAN_DAO_PHONG_LANG", "Vân Đảo Phong Lang", "PHONG", "LANG"], ["THIEN_VAN_TRU", "Thiên Vân Trư", "PHONG", "TRU"],
    ["VAN_LOI_DANG_YEU", "Vân Lôi Đằng Yêu", "LOI", "YEU"], ["CUONG_PHONG_THU", "Cuồng Phong Thú", "PHONG", "TRU"]],
    ["THIEN_LOI_UNG_LANG", "Thiên Lôi Ưng Lang", "LOI", "LANG"], ["VAN_DAO_PHONG_THAN", "Vân Đảo Phong Thần", "PHONG", "YEU"]],
  [9, "HU_KHONG", "Hư Không Liệt Cốc", [
    ["HU_KHONG_LANG", "Hư Không Lang", "AM", "LANG"], ["LIET_COC_THIET_TRU", "Liệt Cốc Thiết Trư", "KIM", "TRU"],
    ["HU_ANH_DANG_YEU", "Hư Ảnh Đằng Yêu", "AM", "YEU"], ["PHA_KHONG_THU", "Phá Không Thú", "KIM", "TRU"]],
    ["LIET_KHONG_KIM_LANG", "Liệt Không Kim Lang", "KIM", "LANG"], ["HU_KHONG_MA_TUONG", "Hư Không Ma Tướng", "AM", "TRU"]],
  [10, "HUYET_VUC", "U Minh Huyết Vực", [
    ["HUYET_VUC_MA_LANG", "Huyết Vực Ma Lang", "AM", "LANG"], ["U_MINH_HUYET_TRU", "U Minh Huyết Trư", "HOA", "TRU"],
    ["HUYET_LIEN_YEU", "Huyết Liên Yêu", "HOA", "YEU"], ["MINH_HOA_THU", "Minh Hỏa Thú", "AM", "TRU"]],
    ["HUYET_VUC_HO_PHAP", "Huyết Vực Hộ Pháp", "AM", "YEU"], ["U_MINH_HUYET_MA", "U Minh Huyết Ma", "AM", "LANG"]],
  [11, "CHIEN_TRUONG", "Cổ Thần Chiến Trường", [
    ["CHIEN_HON_LANG", "Chiến Hồn Lang", "KIM", "LANG"], ["CO_THAN_GIAP_TRU", "Cổ Thần Giáp Trư", "THO", "TRU"],
    ["CHIEN_TRUONG_DANG_YEU", "Chiến Trường Đằng Yêu", "MOC", "YEU"], ["THAN_BINH_THU", "Thần Binh Thú", "KIM", "TRU"]],
    ["CO_THAN_HO_VE", "Cổ Thần Hộ Vệ", "THO", "LANG"], ["CHIEN_TRUONG_THAN_TUONG", "Chiến Trường Thần Tướng", "KIM", "TRU"]],
  [12, "DE_DIEN", "Thiên Đế Điện", [
    ["DE_DIEN_LOI_LANG", "Đế Điện Lôi Lang", "LOI", "LANG"], ["THIEN_DE_KIM_TRU", "Thiên Đế Kim Trư", "KIM", "TRU"],
    ["DE_DIEN_LINH_DANG", "Đế Điện Linh Đằng", "MOC", "YEU"], ["THIEN_UY_THU", "Thiên Uy Thú", "LOI", "TRU"]],
    ["DE_DIEN_CAM_VE", "Đế Điện Cấm Vệ", "KIM", "LANG"], ["THIEN_DE_DIEN_CHU", "Thiên Đế Điện Chủ", "LOI", "YEU"]],
  [13, "HON_DON", "Hỗn Độn Khởi Nguyên", [
    ["HON_DON_LANG", "Hỗn Độn Lang", "AM", "LANG"], ["KHOI_NGUYEN_THO_TRU", "Khởi Nguyên Thổ Trư", "THO", "TRU"],
    ["HON_DON_THANH_LIEN", "Hỗn Độn Thanh Liên", "MOC", "YEU"], ["THAI_SO_LOI_THU", "Thái Sơ Lôi Thú", "LOI", "TRU"]],
    ["HON_DON_THU_VE", "Hỗn Độn Thủ Vệ", "KIM", "LANG"], ["HON_DON_MA_TO", "Hỗn Độn Ma Tổ", "AM", "YEU"]],
];
// World bosses: hourly respawn, shared-server objective (KPAH/MU world boss loop).
const WORLD_BOSSES = [
  ["TG_CUU_U_HUYET_LANG_VUONG", "Cửu U Huyết Lang Vương", "AM", "LANG", 45],
  ["TG_THAI_CO_VIEM_THU_HOANG", "Thái Cổ Viêm Thú Hoàng", "HOA", "TRU", 81],
  ["TG_HON_DON_THE_GIOI_THU", "Hỗn Độn Thế Giới Thụ", "MOC", "YEU", 117],
];

// Tier multipliers over the v1 curve (hp = 60 + 28L + 2L², atk = 6 + 4L, def = 1 + 2L).
const TIERS = {
  NORMAL: { type: "NORMAL", hp: 1, atk: 1, def: 1, aggro: 40, respawn: (L) => Math.min(60000, 20000 + L * 400) },
  GOLDEN: { type: "ELITE", hp: 4, atk: 1.1, def: 1.3, aggro: 50, respawn: () => 600000 },
  ELITE: { type: "ELITE", hp: 2.5, atk: 1.3, def: 1.2, aggro: 60, respawn: (L) => 90000 + L * 500 },
  BOSS: { type: "BOSS", hp: 10, atk: 1.6, def: 1.5, aggro: 90, respawn: (L) => Math.min(1800000, 300000 + L * 6000) },
  WORLD: { type: "BOSS", hp: 40, atk: 2, def: 1.8, aggro: 120, respawn: () => 3600000 },
};
const TIER_LABEL = { NORMAL: "Quái thường", GOLDEN: "Quái Hoàng Kim (hiếm, rớt đồ quý)", ELITE: "Tinh anh", BOSS: "Boss khu vực", WORLD: "Boss thế giới" };

function buildMonster([code, name, element, family], level, tier, zone, lootTableId) {
  const base = seed.monsterDefs.find((m) => m.code === FAMILY_BASE[family]);
  const sprite = spriteManifest.find((entry) => entry.code === SKIN[element]?.[family]);
  if (!base || !sprite?.img || !sprite.animation) throw new Error(`Missing base/sprite for ${code}`);
  const t = TIERS[tier];
  const hp = Math.round((60 + level * 28 + level * level * 2) * t.hp);
  const mp = Math.round((20 + level * 5) * Math.min(3, t.hp));
  return {
    ...base, id: code, code, name, type: t.type, level, linhCan: element, nguHanh: [element],
    img: sprite.img, animation: sprite.animation,
    color: tier === "GOLDEN" ? "#ffd24a" : COLORS[element], hp, maxHp: hp, mp, maxMp: mp,
    atk: Math.round((6 + level * 4) * t.atk), def: Math.round((1 + level * 2) * t.def),
    speed: family === "YEU" ? 0.85 : (element === "PHONG" ? 1.35 : family === "LANG" ? 1.2 : 0.95),
    attackType: family === "YEU" ? "MAGIC" : "PHYSICAL",
    aggroRange: t.aggro, respawnMs: t.respawn(level), lootTableId,
    tier, zone: zone?.code || "WORLD",
    description: `${name} — ${TIER_LABEL[tier]} hệ ${element}, cấp ${level}${zone ? `, vùng ${zone.name}` : ""}. Dùng lại sprite ${sprite.code}.`,
  };
}

const e = (itemId, chance, min, max = min) => ({ itemId, chance: Math.min(1, Math.round(chance * 1000) / 1000), min: Math.min(99, min), max: Math.min(99, Math.max(min, max)) });
function buildLoot(i) { // i = zone index 1..11
  const elixir = i < 6 ? "ELIXIR_TU_VI_HA" : "ELIXIR_TU_VI_TRUNG";
  const potion = i < 4 ? "POTION_TIEU_HOAN" : "POTION_DAI_HOAN";
  return {
    NORMAL: [e("STONE_LINH_NHO", 0.8, 1 + Math.floor(i / 3), 2 + Math.floor(i / 2)), e("MAT_YEU_DAN_SO", 0.35, 1), e("MAT_LINH_CHI", 0.3, 1),
      e(potion, 0.3, 1), e("GEM_BLESS", 0.06 + i * 0.01, 1), e("GEM_SOUL", 0.03 + i * 0.008, 1)],
    GOLDEN: [e("STONE_LINH_NHO", 1, 5 + i, 10 + 2 * i), e("GEM_BLESS", 0.6, 1, 2), e("GEM_SOUL", 0.45, 1, 2), e("GEM_CHAOS", 0.25, 1),
      e("THIEN_TAI_DIA_BAO", 0.3, 1), e(elixir, 0.5, 1), e("CHARM_BAO_VE", 0.1, 1)],
    ELITE: [e("STONE_LINH_NHO", 0.9, 2 + i, 4 + i), e("MAT_YEU_DAN_SO", 0.6, 1, 2), e("MAT_HOA_TINH", 0.4, 1, 2), e(elixir, 0.25, 1),
      e("GEM_BLESS", 0.25, 1), e("GEM_SOUL", 0.15, 1), e("GEM_CHAOS", 0.05 + i * 0.005, 1), e("LINH_CAN_NGOC_TUY", 0.15, 1)],
    BOSS: [e("STONE_LINH_NHO", 1, 8 + i, 15 + 2 * i), e("MAT_HUYET_NGUYET_TINH", 0.7, 1, 2), e("THIEN_TAI_DIA_BAO", 0.6, 1), e("GEM_BLESS", 0.8, 2, 3),
      e("GEM_SOUL", 0.6, 1, 2), e("GEM_CHAOS", 0.35, 1), e("ELIXIR_TU_VI_TRUNG", 0.5, 1), e("POTION_TAY_TUY", 0.3, 1),
      e("LINH_CAN_NGOC_TUY", 0.4, 1), e("CHARM_BAO_VE", 0.2, 1)],
  };
}
const WORLD_LOOT = [e("STONE_LINH_NHO", 1, 40, 80), e("THIEN_TAI_DIA_BAO", 1, 1, 3), e("GEM_BLESS", 1, 3, 6), e("GEM_SOUL", 1, 2, 4),
  e("GEM_CHAOS", 0.7, 1, 2), e("ELIXIR_TU_VI_TRUNG", 0.9, 1, 2), e("POTION_TAY_TUY", 0.6, 1), e("LINH_CAN_NGOC_TUY", 0.8, 1, 2), e("CHARM_BAO_VE", 0.5, 1)];

const lootTables = [{ id: "V2_WORLD_BOSS_LOOT", entries: WORLD_LOOT }];
const monsters = [];
ZONES.forEach(([realm, code, name, normals, elite, boss], index) => {
  const zone = { code, name };
  const L0 = (realm - 1) * 9;
  const loot = buildLoot(index + 1);
  for (const tier of Object.keys(loot)) lootTables.push({ id: `V2_${code}_${tier}_LOOT`, entries: loot[tier] });
  const ids = (tier) => `V2_${code}_${tier}_LOOT`;
  [3, 4, 6, 8].forEach((offset, n) => monsters.push(buildMonster(normals[n], L0 + offset, "NORMAL", zone, ids("NORMAL"))));
  const g = normals[2];
  monsters.push(buildMonster([`HOANG_KIM_${g[0]}`, `Hoàng Kim ${g[1]}`, g[2], g[3]], L0 + 5, "GOLDEN", zone, ids("GOLDEN")));
  monsters.push(buildMonster(elite, L0 + 7, "ELITE", zone, ids("ELITE")));
  monsters.push(buildMonster(boss, L0 + 9, "BOSS", zone, ids("BOSS")));
});
for (const [code, name, element, family, level] of WORLD_BOSSES) monsters.push(buildMonster([code, name, element, family], level, "WORLD", null, "V2_WORLD_BOSS_LOOT"));

function validate() {
  const itemIds = new Set(seed.items.map((item) => item.id));
  const roots = new Set(Object.keys(COLORS));
  const existing = new Set(seed.monsterDefs.map((m) => m.code).concat(spriteManifest.map((a) => a.code)));
  const tableIds = new Set(lootTables.map((t) => t.id));
  const int = (v, min, max) => Number.isSafeInteger(v) && v >= min && v <= max;
  const codes = new Set();
  for (const t of lootTables) {
    if (!/^[A-Za-z0-9_-]{2,64}$/.test(t.id) || t.entries.length > 50) throw new Error(`Invalid loot table ${t.id}`);
    for (const r of t.entries) if (!itemIds.has(r.itemId) || !(r.chance > 0 && r.chance <= 1) || !int(r.min, 1, 99) || !int(r.max, r.min, 99)) throw new Error(`Invalid loot ${t.id}:${r.itemId}`);
  }
  for (const m of monsters) {
    if (codes.has(m.code) || existing.has(m.code)) throw new Error(`Duplicate code ${m.code}`);
    codes.add(m.code);
    if (!/^[A-Z0-9_]{1,64}$/.test(m.code) || !roots.has(m.linhCan) || !int(m.level, 1, 1000) || !int(m.hp, 1, 1e7) || !int(m.atk, 1, 1e5)
        || !int(m.def, 0, 1e5) || !(m.speed >= 0.1 && m.speed <= 10) || !int(m.respawnMs, 1000, 3600000) || !tableIds.has(m.lootTableId)
        || !fs.existsSync(path.resolve(__dirname, "../public", m.img))) throw new Error(`Invalid monster ${m.code}`);
  }
}

async function insertIfAbsent(connection, collection, id, doc) {
  const [existing] = await connection.execute("SELECT record_id FROM admin_content_records WHERE collection_name = ? AND record_id = ? FOR UPDATE", [collection, id]);
  if (existing.length) return 0; // Preserve Admin edits and tombstones on rerun.
  const json = JSON.stringify(doc);
  await connection.execute("INSERT INTO admin_content_records (collection_name, record_id, document_json, is_deleted, version, updated_by) VALUES (?, ?, ?, 0, 1, ?)", [collection, id, json, ACTOR]);
  await connection.execute("INSERT INTO admin_audit_logs (id, actor_id, action, resource, before_json, after_json, request_id) VALUES (?, ?, 'CONTENT_CREATE', ?, NULL, ?, ?)", [crypto.randomUUID(), ACTOR, `content:${collection}:${id}`, json, ACTOR]);
  return 1;
}

async function main() {
  validate();
  const count = (tier) => monsters.filter((m) => m.tier === tier).length;
  const summary = { monsters: monsters.length, normal: count("NORMAL"), golden: count("GOLDEN"), elite: count("ELITE"), zoneBoss: count("BOSS"), worldBoss: count("WORLD"),
    lootTables: lootTables.length, levelRange: [Math.min(...monsters.map((m) => m.level)), Math.max(...monsters.map((m) => m.level))] };
  if (!process.argv.includes("--apply")) {
    console.log(JSON.stringify({ mode: "preview", ...summary, zones: ZONES.map(([realm, code, name]) => `${realm}:${code}:${name}`) }, null, 2));
    return;
  }
  const { db } = beRequire("./src/config");
  const mysql = beRequire("mysql2/promise");
  const connection = await mysql.createConnection({ host: db.host, port: db.port, user: db.user, password: db.password, database: db.database });
  const inserted = { lootTables: 0, monsters: 0 };
  try {
    await connection.beginTransaction();
    for (const table of lootTables) inserted.lootTables += await insertIfAbsent(connection, "lootTables", table.id, table);
    for (const monster of monsters) inserted.monsters += await insertIfAbsent(connection, "monsters", monster.code, monster);
    await connection.commit();
    const [rows] = await connection.query("SELECT JSON_UNQUOTE(JSON_EXTRACT(document_json, '$.type')) AS type, COUNT(*) AS total FROM admin_content_records WHERE collection_name = 'monsters' AND is_deleted = 0 GROUP BY type");
    console.log(JSON.stringify({ persisted: true, inserted, counts: rows }));
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally { await connection.end(); }
}
main().catch((error) => { console.error(`Monster seed v2 failed: ${error.code || error.message}`); process.exitCode = 1; });
