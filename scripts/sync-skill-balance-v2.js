"use strict";

// Skill balance v2: Admin skill records in MySQL override the BE seed, so copy only the new
// cost/heal scaling fields (mpPct, effectValPct) from the seed into records that lack them.
// Admin-tuned mpTieuHao / hoiChieu / satThuong are preserved. Usage: node scripts/sync-skill-balance-v2.js [--apply]
const path = require("node:path");
const fs = require("node:fs");
const crypto = require("node:crypto");
const { createRequire } = require("node:module");
const backend = path.resolve(process.env.GAME_BACKEND_DIR || path.join(__dirname, "../../tutien_pixel_be"));
const beRequire = createRequire(path.join(backend, "package.json"));
if (typeof process.loadEnvFile !== "function") throw new Error("Run this script with Node.js 24, matching the BE runtime.");
if (fs.existsSync(path.join(backend, ".env"))) process.loadEnvFile(path.join(backend, ".env"));
const { db } = beRequire("./src/config");
const seed = beRequire("./src/data/mock-data");
const mysql = beRequire("mysql2/promise");
const ACTOR = "seed-skill-balance-v2";
const FIELDS = ["mpPct", "effectValPct"];
// Thông số seed được phép ghi đè lên bản ghi do seed/hệ thống tạo (không đụng bản Admin đã chỉnh tay).
const SEED_TUNED = ["dienRong"];
const SEED_ACTOR = /^(system:|seed-)/;

async function main() {
  const apply = process.argv.includes("--apply");
  const bySeed = new Map(seed.skills.map((skill) => [skill.code, skill]));
  const connection = await mysql.createConnection({ host: db.host, port: db.port, user: db.user, password: db.password, database: db.database });
  const changed = [];
  try {
    await connection.beginTransaction();
    const [rows] = await connection.query("SELECT record_id AS id, document_json AS doc, updated_by AS actor FROM admin_content_records WHERE collection_name = 'skills' AND is_deleted = 0 FOR UPDATE");
    for (const row of rows) {
      const before = typeof row.doc === "string" ? JSON.parse(row.doc) : row.doc;
      const source = bySeed.get(row.id);
      if (!source) continue;
      const patch = Object.fromEntries(FIELDS.filter((key) => source[key] != null && before[key] == null).map((key) => [key, source[key]]));
      if (SEED_ACTOR.test(String(row.actor || ""))) {
        for (const key of SEED_TUNED) if (source[key] != null && before[key] !== source[key]) patch[key] = source[key];
      }
      if (!Object.keys(patch).length) continue;
      const after = { ...before, ...patch };
      changed.push({ code: row.id, ...patch });
      if (!apply) continue;
      await connection.execute("UPDATE admin_content_records SET document_json = ?, version = version + 1, updated_by = ? WHERE collection_name = 'skills' AND record_id = ?", [JSON.stringify(after), ACTOR, row.id]);
      await connection.execute("INSERT INTO admin_audit_logs (id, actor_id, action, resource, before_json, after_json, request_id) VALUES (?, ?, 'CONTENT_UPDATE', ?, ?, ?, ?)", [crypto.randomUUID(), ACTOR, `content:skills:${row.id}`, JSON.stringify(before), JSON.stringify(after), ACTOR]);
    }
    if (apply) await connection.commit(); else await connection.rollback();
    console.log(JSON.stringify({ mode: apply ? "apply" : "preview", updated: changed.length, changed }));
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally { await connection.end(); }
}
main().catch((error) => { console.error(`Skill balance sync failed: ${error.code || error.message}`); process.exitCode = 1; });
