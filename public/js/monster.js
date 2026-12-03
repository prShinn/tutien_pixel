// ════════════════════════════════════════════════════════════════════════════════════════
// FILE: public/js/monster.js
// 1. DÙNG ĐỂ LÀM GÌ:
//    - Quản lý thực thể quái vật (Monster AI & Client State): Khởi tạo đối tượng quái vật từ template,
//      chạy AI di chuyển/truy đuổi/hồi sinh khi ở chế độ Offline (demo), và nội suy vị trí mượt mà
//      (linear interpolation) từ tọa độ gói tin server gửi về khi ở chế độ Online.
// 2. CẤU HÌNH LIÊN QUAN:
//    - CFG.TS, monsterDefs.
//    - Phụ thuộc: State (S), Net, SkillSystem, World.
// 3. XỬ LÝ VẤN ĐỀ NÀO:
//    - Hỗ trợ trải nghiệm chơi mượt cả 2 chế độ: Offline độc lập (chạy AI local) và Online (chỉ Host/Server
//      tính toán AI, Client nội suy chống giật lag).
// ════════════════════════════════════════════════════════════════════════════════════════

const Monster = {
  // Tạo quái vật từ template hoặc data server
  make(data, tx, ty, id = null) {
    const tmpl = data;
    const monsterId = id || `mon_${Math.random().toString(36).substr(2, 9)}`;
    const animationPhase = Array.from(String(monsterId)).reduce(
      (phase, character) => (phase * 31 + character.charCodeAt(0)) >>> 0, 0,
    ) % 4;
    // Đảm bảo các giá trị số luôn hợp lệ
    const hp = Number(data.hp || (tmpl.hp + randInt(0, Math.floor(tmpl.hp * 0.2))));
    const maxHp = Number(data.maxHp || hp);
    const atk = Number(tmpl.atk + randInt(0, 3));
    const def = Number(tmpl.def || 2);
    const vit = Number(tmpl.vit || 2);
    
    return {
      ...tmpl,
      id: monsterId,
      animationPhase,
      hp,
      maxHp,
      atk,
      def,
      vit,
      px: tx * CFG.TS + CFG.TS / 2,
      py: ty * CFG.TS + CFG.TS / 2,
      hx: tx * CFG.TS + CFG.TS / 2,
      hy: ty * CFG.TS + CFG.TS / 2,
      state: data.state || "idle",
      tpx: tx * CFG.TS + CFG.TS / 2,
      tpy: ty * CFG.TS + CFG.TS / 2,
      moveTimer: randInt(60, 180),
      atkCd: 0,
      dead: !!data.dead,
      respawnT: data.spawnCD || 10,
      targetId: data.targetId || null,
    };
  },

  update(m, dt) {
    if (API.REAL_BACKEND_ONLY) return;
    if (m.dead) {
      if (!Net._isOnline) {
        m.respawnT -= dt / 16;
        if (m.respawnT <= 0) Monster.respawn(m);
      }
      return;
    }

    const player = S.player;
    if (!player || player.dead || Number(player.hp) <= 0) return;

    SkillSystem.updateMonsterStatus(m, dt);

    if (Net._isOnline) {
      return;
    }
    if (m.dead) return;

    // ── MONSTER SYNC (CHỈ HOST MỚI CHẠY AI) ──
    if (Net._isOnline && !S.isHost) {
      // Nội suy vị trí quái vật từ dữ liệu của Host
      if (m.tpx !== undefined && m.tpy !== undefined) {
        const dx = m.tpx - m.px;
        const dy = m.tpy - m.py;
        const d = Math.hypot(dx, dy);
        if (d > 1) {
          const step = 1.0 * (dt / 16); // Tốc độ nội suy quái giảm đi 1 nửa
          m.px += (dx / d) * Math.min(d, step);
          m.py += (dy / d) * Math.min(d, step);
        }
      }
      return; // Không chạy AI logic nếu không phải Host
    }

    const p = S.player;
    if (!p) return;

    // ── LOCAL AI (Luôn chạy để tránh đơ quái) ──
    const speedMult = SkillSystem.getSpeedMult(m);
    const tmpl = m;
    const speed = (tmpl.speed || 1) * 0.5 * (dt / 16) * speedMult; // Giảm 1 nửa tốc độ
    const aggroRange = Number(tmpl.aggroRange || CFG.MON_AGGRO);
    const leashDistance = Number(tmpl.leashDistance || CFG.MON_LEASH);
    const dp = dist(m.px, m.py, p.px, p.py);
    const dh = dist(m.px, m.py, m.hx, m.hy);

    if (m.state === "idle" || m.state === "patrol") {
      if (dp < aggroRange * CFG.TS) m.state = "chase";
      else {
        m.moveTimer -= dt / 16;
        if (m.moveTimer <= 0) {
          m.moveTimer = randInt(80, 220);
          if (m.state === "idle" && Math.random() < 0.45) {
            m.state = "patrol";
            Monster._patrol(m);
          } else m.state = "idle";
        }
      }
    }

    if (m.state === "chase") {
      if (dh > leashDistance * CFG.TS) {
        m.state = "return";
      } else {
        const targetX = Number.isFinite(Number(p.x)) ? Number(p.x) : Number(p.px) / CFG.TS - 0.5;
        const targetY = Number.isFinite(Number(p.y)) ? Number(p.y) : Number(p.py) / CFG.TS - 0.5;
        const waypoint = Monster._pathTarget(m, targetX, targetY, "player", Date.now());
        if (waypoint) {
          m.tpx = (waypoint.x + 0.5) * CFG.TS;
          m.tpy = (waypoint.y + 0.5) * CFG.TS;
        } else {
          m.tpx = m.px;
          m.tpy = m.py;
        }
      }
    }

    if (m.state === "return") {
      if (dh < CFG.TS) {
        m.state = "idle";
        m.tpx = m.hx;
        m.tpy = m.hy;
      }
      if (dp < aggroRange * CFG.TS * 0.6) m.state = "chase";
      if (m.state === "return") {
        const homeX = Number(m.hx) / CFG.TS - 0.5;
        const homeY = Number(m.hy) / CFG.TS - 0.5;
        const waypoint = Monster._pathTarget(m, homeX, homeY, "home", Date.now());
        if (waypoint) {
          m.tpx = (waypoint.x + 0.5) * CFG.TS;
          m.tpy = (waypoint.y + 0.5) * CFG.TS;
        } else {
          m.tpx = m.px;
          m.tpy = m.py;
        }
      }
    }

    Monster._moveTowardsTarget(m, speed);

    // Monster Attack Player
    const lineOfSight = World.hasClearPath(
      Number(m.px) / CFG.TS - 0.5,
      Number(m.py) / CFG.TS - 0.5,
      Number.isFinite(Number(p.x)) ? Number(p.x) : Number(p.px) / CFG.TS - 0.5,
      Number.isFinite(Number(p.y)) ? Number(p.y) : Number(p.py) / CFG.TS - 0.5,
    );
    if (dist(m.px, m.py, p.px, p.py) < CFG.MON_ATTACK_RANGE && lineOfSight && m.state === "chase" && !SkillSystem.isFrozenOrStunned(m)) {
      m.atkCd -= dt / 16;
      if (m.atkCd <= 0) {
        m.atkCd = 65;
        Monster._performAttack(m, p);
      }
    }
  },

  _pathTarget(m, targetX, targetY, targetId, now = Date.now()) {
    const sourceX = Number(m.px) / CFG.TS - 0.5;
    const sourceY = Number(m.py) / CFG.TS - 0.5;
    const targetTileX = Math.floor(Number(targetX));
    const targetTileY = Math.floor(Number(targetY));
    const elapsed = now - Number(m._localPathPlannedAt || 0);
    const targetChanged = m._localPathTargetId !== targetId;
    const targetMoved = m._localPathTargetX !== targetTileX || m._localPathTargetY !== targetTileY;
    const routeExhausted = Array.isArray(m._localPath) && m._localPath.length === 0
      && Math.hypot(Number(targetX) - sourceX, Number(targetY) - sourceY) > 1.5;
    const shouldReplan = targetChanged
      || m._localPath === undefined
      || (elapsed >= 500 && (targetMoved || m._localPathFailed || routeExhausted));

    if (shouldReplan) {
      const route = World.findPath(sourceX, sourceY, targetX, targetY);
      m._localPath = route?.waypoints || (route ? [] : null);
      m._localPathDestination = route?.destination || null;
      m._localPathFailed = !route;
      m._localPathTargetId = targetId;
      m._localPathTargetX = targetTileX;
      m._localPathTargetY = targetTileY;
      m._localPathPlannedAt = now;
    }
    if (!Array.isArray(m._localPath)) return null;
    while (m._localPath.length && Math.hypot(m._localPath[0].x - sourceX, m._localPath[0].y - sourceY) <= 0.2) {
      m._localPath.shift();
    }
    return m._localPath[0] || m._localPathDestination;
  },

  playAttack(m, target, outcome = {}) {
    if (!m || !target) return;
    const now = Date.now();
    const targetKey = outcome.targetId || target.socketId || target.id || null;
    const alreadyAnimating = Number(m.attackUntil || 0) > now && m.attackTargetId === targetKey;
    m.attackStartedAt = alreadyAnimating ? m.attackStartedAt : now;
    m.attackUntil = Math.max(Number(m.attackUntil || 0), now + 360);
    m.attackTargetId = targetKey;
    const dx = Number(target.px ?? target.x ?? 0) - Number(m.px || 0);
    const dy = Number(target.py ?? target.y ?? 0) - Number(m.py || 0);
    m.attackDirection = dx < 0 ? -1 : 1;
    if (Math.abs(dx) >= Math.abs(dy)) m.direction = dx < 0 ? "left" : "right";
    else m.direction = dy < 0 ? "up" : "down";
    if (!alreadyAnimating && typeof SkillVFX !== "undefined") SkillVFX.monsterAttack(m, target, outcome);
  },

  playDeath(m) {
    if (!m) return;
    const now = Date.now();
    if (Number(m.deathUntil) > now) return;
    m.deathStartedAt = now;
    m.deathUntil = now + 420;
  },

  _moveTowardsTarget(m, speed) {
    const tdx = m.tpx - m.px,
      tdy = m.tpy - m.py,
      td = Math.hypot(tdx, tdy);
    if (td > 3 && m.state !== "idle") {
      if (Math.abs(tdx) >= Math.abs(tdy)) m.direction = tdx < 0 ? "left" : "right";
      else m.direction = tdy < 0 ? "up" : "down";
      const vx = (tdx / td) * speed,
        vy = (tdy / td) * speed;
      const nx = m.px + vx,
        ny = m.py + vy;
      const ntx = Math.floor(nx / CFG.TS),
        nty = Math.floor(ny / CFG.TS),
        ctx2 = Math.floor(m.px / CFG.TS),
        cty2 = Math.floor(m.py / CFG.TS);

      if (!isSolid(ntx, nty)) {
        m.px = nx;
        m.py = ny;
      } else if (!isSolid(ntx, cty2)) {
        m.px = nx;
      } else if (!isSolid(ctx2, nty)) {
        m.py = ny;
      }
    }
  },

  _performAttack(m, p) {
    if (!p || p.dead || Number(p.hp) <= 0) return;
    const weakenEff = m.statusEffects?.find((e) => e.type === "weaken");
    const weakenMult = weakenEff ? weakenEff.value : 1;
    const derived = deriveCombatStats(p.stats, p.equipment, p.profession);
    const threat = monsterPressure(p, m, derived);
    if (Math.random() < Math.min(0.32, Combat.evasion() + Math.max(0, threat) * 0.16)) {
      Monster.playAttack(m, p, { miss: true });
      if (typeof SkillVFX === "undefined") Render.combatFx(p.px, p.py, "miss", "#a8ff8a", 0.7);
      Render.floatDmg(p.px, p.py, -36, "MISS", "#88ff88");
    } else {
      const defense = Number(derived.pDef || 0) * (1 + Math.max(0, threat) * 0.05);
      const monsterElement = m.linhCan || m.element || m.nguHanh?.[0];
      const affinity = affinityProfile(monsterElement, p.linhCan, elementalStrength(m), elementalStrength(p));
      const dmg = Math.max(1, Math.floor(((Number(m.atk || 1) * (1 + Math.max(0, threat) * 0.7) * affinity.multiplier + randInt(0, 2)) * weakenMult) * 100 / (100 + defense)));
      Monster.playAttack(m, p, { damage: dmg });
      p.hp = Math.max(0, p.hp - dmg);
      p.animStartedAt = Date.now();
      p.hitUntil = p.animStartedAt + 220;
      p.animState = "hurt";
      p.animUntil = p.animStartedAt + 260;
      p.hurtDirection = m.px < p.px ? 1 : -1;
      if (typeof SkillVFX === "undefined") Render.combatFx(p.px, p.py, "hurt", "#ff5268");
      S.cameraShake = { until: Date.now() + 90, power: 1.8 };
      Render.floatDmg(p.px, p.py, -36, "-" + dmg, "#ffaa44");
      if (p.hp <= 0) {
        p.hp = 0;
        p.dead = true;
        p.combatMove = false;
        p._spaceApproachTargetId = null;
        p.movePath = [];
        p.targetMovePos = null;
        p.isMoving = false;
        S.autoFight = false;
        S.combatPending = false;
        Input.stopMovement?.();
        UI.showDeathModal?.();
        UI.updateVitals?.(p);
      }
    }
  },

  respawn(m) {
    const tmpl = m;
    const hp = tmpl.hp + randInt(0, Math.floor(tmpl.hp * 0.2));
    m.hp = hp;
    m.maxHp = hp;
    m.atk = tmpl.atk + randInt(0, 3);
    m.def = tmpl.def;
    m.dead = false;
    m.deathStartedAt = 0;
    m.deathUntil = 0;
    m.state = "idle";
    m.atkCd = 0;
    m.px = m.hx;
    m.py = m.hy;
    m.tpx = m.hx;
    m.tpy = m.hy;
  },

  _patrol(m) {
    const r = randInt(18, 32),
      ang = Math.random() * Math.PI * 2;
    m.tpx = Math.max(
      CFG.TS,
      Math.min((S.mapW - 2) * CFG.TS, m.hx + Math.cos(ang) * r),
    );
    m.tpy = Math.max(
      CFG.TS,
      Math.min((S.mapH - 2) * CFG.TS, m.hy + Math.sin(ang) * r),
    );
  },
};
