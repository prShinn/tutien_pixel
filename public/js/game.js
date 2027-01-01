// ════════════════════════════════════════════════════════════════════════════════════════
// FILE: public/js/game.js
// 1. DÙNG ĐỂ LÀM GÌ:
//    - Trục điều phối chính (Game Engine Core): Vòng lặp game loop (requestAnimationFrame),
//      cập nhật logic thời gian thực (update/dt), điều khiển nhân vật, màn hình tạo nhân vật,
//      chuyển đổi màn hình (Auth -> Create -> Game) và khởi tạo Bootloader.
// 2. CẤU HÌNH LIÊN QUAN:
//    - CFG.PLAYER_MOVE_SPEED, CFG.REMOTE_MOVE_SPEED, CFG.BASIC_ATTACK_RANGE, CFG.REGEN_HP/MP.
//    - Phụ thuộc: State (S), World, Render, Input, Combat, SkillSystem, UI, Net.
// 3. XỬ LÝ VẤN ĐỀ NÀO:
//    - Đảm bảo vòng lặp 60 FPS ổn định, nội suy di chuyển người chơi khác (Interpolation),
//      kiểm tra mở modal tránh di chuyển ngoài ý muốn, tích hợp auto-fight và auto-target quái.
// ════════════════════════════════════════════════════════════════════════════════════════

// ════════════════════════════════════════════════════════════
// §15 · GAME LOOP
// ════════════════════════════════════════════════════════════
const gameClock = FixedStepClock.createFixedStepClock({ maxFrameDeltaMs: 100, maxCatchUpSteps: 5 });

function update(dt) {
  try {
    const p = S.player;
    if (!p || !Net._isOnline) return;
    if (!p.dead && Number(p.hp) <= 0) {
      p.hp = 0;
      p.dead = true;
      p.combatMove = false;
      p._spaceApproachTargetId = null;
      Input.stopMovement?.();
      UI.showDeathModal?.();
    }
    p.previousPx = Number.isFinite(Number(p.px)) ? Number(p.px) : Number(p.x) * CFG.TS + CFG.TS / 2;
    p.previousPy = Number.isFinite(Number(p.py)) ? Number(p.py) : Number(p.y) * CFG.TS + CFG.TS / 2;
    S.animT += dt;
    if (S.animT > 240) {
      S.animF ^= 1;
      S.animT = 0;
    }
    if (S.atkCd > 0) S.atkCd -= dt / 16;
    if (S.combatGcd > 0) S.combatGcd -= dt / 16;
    SkillSystem.tickCooldowns(dt);
    const active = document.activeElement;
    const isTyping = active && (active.tagName === "INPUT" || active.tagName === "TEXTAREA") && active.id === "chat-inp" && active.offsetParent !== null;
    // Hội thoại/cửa hàng NPC chặn hẳn mọi hành động; hành trang, nhiệm vụ, thư... chỉ chặn điều khiển tay
    // (di chuyển, Space) để chế độ tự động đánh vẫn chạy khi mở các bảng này.
    const blockingModalOpen =
      Boolean(document.getElementById("shop-modal")?.classList.contains("open")) ||
      Boolean(document.getElementById("dialog-modal")?.classList.contains("open"));
    const panelOpen =
      (document.getElementById("kpah-menu-modal")?.style.display === "flex") ||
      (document.getElementById("quest-modal")?.style.display === "flex") ||
      (document.getElementById("mail-modal")?.style.display === "flex") ||
      (document.getElementById("hub-modal")?.style.display === "flex");
    const modalOpen = blockingModalOpen || (panelOpen && !S.autoFight);
    const manualBlocked = panelOpen;
    if (!p.dead && !modalOpen && !isTyping) {
      const joyActive = Boolean(Input.joystick?.active) && Math.hypot(Input.joystick.dx || 0, Input.joystick.dy || 0) > 0.05;
      const movementInput = manualBlocked
        ? { dx: 0, dy: 0, active: false }
        : (joyActive ? { dx: Input.joystick.dx, dy: Input.joystick.dy, active: true } : World.movementVector(Input.keys));
      const spaceHeld = !manualBlocked && Boolean(Input.keys["Space"]);
      let dx = movementInput.dx;
      let dy = movementInput.dy;

      const manualInput = movementInput.active;
      if (manualInput) {
        World.clearPendingNpcInteraction?.();
        World.cancelPlayerMove(p);
        p.combatMove = false;
        p._spaceApproachTargetId = null;
        S.pursuit = null; // tự điều khiển thì hủy theo đuổi
      } else {
        // Client chỉ điều hướng; server vẫn quyết định phạm vi, hit và sát thương.
        Combat.validateTarget();
        if (S.pursuit && (!S.target || S.target.id !== S.pursuit.targetId)) S.pursuit = null;
        if (p.combatMove && (!S.target || S.target.dead)) p.combatMove = false;
        const autoTravelActive = Boolean(World.isAutoTraveling?.());
        const autoFightActive = Boolean(S.autoFight && !autoTravelActive);
        if (autoFightActive && (!S.target || S.target.dead || !Combat.canAttackTarget(S.target))) {
          // Auto chỉ săn trong bãi đã chốt lúc bật; bãi biến mất (đổi map) thì chốt lại bãi gần nhất.
          if (!S.autoPack || !S.monsters.some((m) => m && autoPackKey(m) === S.autoPack.key)) S.autoPack = pickNearestAutoPack(p);
          const packMonsters = S.monsters.filter((m) => m && !m.dead && S.autoPack && autoPackKey(m) === S.autoPack.key);
          // Quái ít máu nhất trong vùng quanh nhân vật; không có ai gần thì lấy con gần nhất cả bãi.
          const nearby = packMonsters.filter((m) => dist(m.px, m.py, p.px, p.py) <= 60);
          const nearest = nearby.length
            ? Combat.pickWeakest(nearby, p)
            : packMonsters.reduce((best, m) => (!best || dist(m.px, m.py, p.px, p.py) < dist(best.px, best.py, p.px, p.py) ? m : best), null);
          S.target = nearest;
          // Cả bãi đang chờ hồi sinh: về tâm bãi đứng chờ, không lang thang sang bãi khác.
          if (!nearest && S.autoPack && !p.movePath?.length && !p.targetMovePos
              && Date.now() >= (S.autoPack.nextReturnAt || 0)
              && Math.hypot(S.autoPack.x - p.x, S.autoPack.y - p.y) > 2) {
            S.autoPack.nextReturnAt = Date.now() + 1000; // tránh tìm đường mỗi frame khi không có lối về
            World.planPlayerMove(p, S.autoPack.x, S.autoPack.y);
          }
        }

        if (!S.target || S.target.dead || !Combat.canAttackTarget(S.target)) p._spaceApproachTargetId = null;
        if (spaceHeld && S.target && Combat.canAttackTarget(S.target)) {
          if (!Combat.canReachWithBasic(p, S.target)) {
            p._spaceApproachTargetId = S.target.id;
            if (World.shouldReplanCombatApproach(p, S.target, Date.now())) {
              World.planCombatApproach(p, S.target, Date.now());
            }
          }
        }

        const spaceApproachTarget = S.target && p._spaceApproachTargetId === S.target.id ? S.target : null;
        const combatTarget = S.target && Combat.canAttackTarget(S.target) && (autoFightActive || p.combatMove || spaceApproachTarget || S.pursuit) ? S.target : null;
        const pursuitSkill = S.pursuit?.kind === "skill" ? SkillSystem.slotSkill(p, S.pursuit.slot) : null;
        const stopRange = pursuitSkill ? Combat.skillRange(pursuitSkill, p) * 0.9 : Combat.basicRange(p) * 0.86;
        if (combatTarget) {
          if (!Combat.canReachWithBasic(p, combatTarget, stopRange)) {
            if (World.shouldReplanCombatApproach(p, combatTarget, Date.now())) {
              World.planCombatApproach(p, combatTarget, Date.now());
            }
            while (p.movePath?.length && Math.hypot(p.movePath[0].x - p.x, p.movePath[0].y - p.y) < 0.6) {
              p.movePath.shift();
            }
            const waypoint = p.movePath?.[0] || p.targetMovePos;
            if (waypoint) {
              const waypointDx = Number(waypoint.x) - p.x;
              const waypointDy = Number(waypoint.y) - p.y;
              const waypointDistance = Math.hypot(waypointDx, waypointDy);
              if (waypointDistance > 1e-6) {
                dx = waypointDx / waypointDistance;
                dy = waypointDy / waypointDistance;
              }
            }
          } else {
            World.cancelPlayerMove(p);
          }
        } else if (p.movePath?.length || p.targetMovePos) {
          while (p.movePath?.length && Math.hypot(p.movePath[0].x - p.x, p.movePath[0].y - p.y) < 0.6) {
            p.movePath.shift();
          }
          const waypoint = p.movePath?.[0] || p.targetMovePos;
          if (waypoint) {
            const toX = Number(waypoint.x);
            const toY = Number(waypoint.y);
            const distToTarget = Math.hypot(toX - p.x, toY - p.y);
            if (distToTarget < 0.6 && !p.movePath?.length) {
              World.cancelPlayerMove(p);
            } else if (distToTarget > 1e-6) {
              dx = (toX - p.x) / distToTarget;
              dy = (toY - p.y) / distToTarget;
            }
          }
        }
      }

      if (dx || dy) {
        if (Math.abs(dx) >= Math.abs(dy)) p.direction = dx < 0 ? "left" : "right";
        else p.direction = dy < 0 ? "up" : "down";
        const mag = Math.hypot(dx, dy);
        const dirX = dx / mag;
        const dirY = dy / mag;
        const speedBuff = p.buffs?.buff_spd || p.buffs?.speed;
        const speedActive = speedBuff && (!speedBuff.expiresAt || speedBuff.expiresAt > Date.now()) ? Number(speedBuff.value || 0) : 0;
        const equipSpeed = Math.min(35, Math.max(0, Number(p.derivedStats?.spd || 0)) * 0.35);
        const speedBonus = Number(p.stats?.agi || 0) * 0.08 + equipSpeed;
        const moveSpeed = (CFG.PLAYER_MOVE_SPEED + speedBonus) * (1 + Math.max(0, speedActive) / 100);
        const moveStep = moveSpeed * dt / 1000;
        const oldX = p.x;
        const oldY = p.y;
        const waypoint = !manualInput && (p.movePath?.[0] || p.targetMovePos);
        if (waypoint) World.moveTowards(p, waypoint.x, waypoint.y, moveStep);
        else World.moveWithCollision(p, dirX * moveStep, dirY * moveStep);
      
        // Cập nhật tọa độ di chuyển
        const movedDistance = Math.hypot(p.x - oldX, p.y - oldY);
        const moved = movedDistance > 0.0001;
        if (moved) {
          if (!p.isMoving) {
            p.isMoving = true;
            p.walkDistance = 0;
            Net.emitMove(); // Gửi ngay khi bắt đầu
          }
          // Movement coordinates are measured in tiles; the renderer's gait
          // cycle is measured in canvas pixels, so convert at the boundary.
          p.walkDistance = Number(p.walkDistance || 0) + movedDistance * Math.max(1, Number(CFG.TS) || 1);
          
          if (p.lastEmitX === undefined) p.lastEmitX = p.x;
          if (p.lastEmitY === undefined) p.lastEmitY = p.y;
          
          if (Math.hypot(p.x - p.lastEmitX, p.y - p.lastEmitY) > 0.1) {
            p.lastEmitX = p.x;
            p.lastEmitY = p.y;
            Net.emitMove();
          }
        } else {
          if (p.targetMovePos) World.cancelPlayerMove(p);
          if (p.isMoving) {
            p.isMoving = false;
            Net.emitMove(); // Gửi tọa độ cuối cùng khi dừng lại
          }
        }
      } else if (p.isMoving) {
        p.isMoving = false;
        Net.emitMove();
      }

      MovementFeedback.apply(p, CFG.TS);
      World.processPendingNpcInteraction?.();
      World.processJourney?.();
      Net.tickAutoLoot(dt);
      Inventory.tickAutoHeal(dt);

      let combatActionThisTick = false;
      // Theo đuổi mục tiêu: tới tầm thì tung kỹ năng đã chọn / đánh thường.
      if (S.pursuit && S.target && !S.target.dead) {
        const pursuit = S.pursuit;
        if (pursuit.kind === "skill") {
          const skill = SkillSystem.slotSkill(p, pursuit.slot);
          if (!skill) S.pursuit = null;
          else if (Combat.distanceTo(S.target) <= Combat.skillRange(skill, p) && !S.combatPending && !(S.combatGcd > 0)) {
            S.pursuit = pursuit.resume || null;
            SkillSystem.useSkill(pursuit.slot);
            combatActionThisTick = true;
          }
        } else if (Combat.canReachWithBasic(p, S.target) && S.atkCd <= 0 && Date.now() >= (S.atkReadyAt || 0)) {
          Combat.attackTarget(S.target);
          combatActionThisTick = true;
        }
      }
      if ((spaceHeld || p._spaceApproachTargetId) && S.atkCd <= 0) {
        const attackRange = Combat.basicRange(S.player);
        let best = (S.target && Combat.canAttackTarget(S.target) && Combat.canReachWithBasic(p, S.target)) ? S.target : null;
        const lockedPlayer = Combat.isPlayerTarget(S.target) && Combat.canAttackPlayer(S.target);
        if (!best && !p._spaceApproachTargetId && !lockedPlayer) {
          best = Combat.pickWeakest(S.monsters.filter((m) => !m.dead && dist(m.px, m.py, p.px, p.py) < attackRange && Combat.canReachWithBasic(p, m, attackRange)), p);
        }
        if (best) {
          S.target = best;
          const pendingBeforeAttack = S.combatPending;
          Combat.attackTarget(best);
          combatActionThisTick = S.atkCd > 0 || (!pendingBeforeAttack && S.combatPending);
          if (p._spaceApproachTargetId === best.id && (S.combatPending || S.atkCd > 0)) p._spaceApproachTargetId = null;
        }
      }
      if (S.autoFight && !World.isAutoTraveling?.()) {
        const attackRange = Combat.basicRange(S.player);
        let best = (S.target && Combat.canAttackTarget(S.target) && Combat.canReachWithBasic(p, S.target)) ? S.target : null;
        if (!best && !(Combat.isPlayerTarget(S.target) && Combat.canAttackPlayer(S.target))) {
          best = Combat.pickWeakest(S.monsters.filter((m) => !m.dead && dist(m.px, m.py, p.px, p.py) < attackRange && Combat.canReachWithBasic(p, m, attackRange)), p);
        }
        if (best && !combatActionThisTick) {
          S.target = best;
          const castSkill = SkillSystem.tryAutoSkill?.(best) || false;
          if (!castSkill && S.atkCd <= 0 && Date.now() >= (S.atkReadyAt || 0)) Combat.attackTarget(best);
        }
      }
      // p.px/p.py luôn được đồng bộ từ p.x/p.y ở ngay phía trên; gọi trực tiếp
      // để portalLocked vẫn được mở khóa khi người chơi đi ra xa cổng.
      World.checkPortals();
    } else if (p.isMoving || p.movePath?.length || p.targetMovePos || p.combatMove || Input.hasActiveKeys()) {
      Input.stopMovement();
    }
    
    for (const m of S.monsters) {
      if (m) Monster.update(m, dt);
    }

    // Cập nhật hiệu ứng FX và Floating Texts (nảy nhẹ lúc mới xuất hiện rồi trôi êm)
    S.floatingTexts = S.floatingTexts.filter((f) => {
      f.life -= dt;
      f.x += (f.vx || 0) * dt;
      if (f.vy !== undefined) {
        f.y += f.vy * dt;
        f.vy = Math.min(-0.006, f.vy + dt * 0.000045);
      } else {
        f.y -= dt * 0.02;
      }
      return f.life > 0;
    });
    S.combatFx = (S.combatFx || []).filter((fx) => {
      fx.life -= dt;
      fx.x += (fx.vx || 0) * dt * 0.06;
      fx.y += (fx.vy || 0) * dt * 0.06;
      return fx.life > 0;
    });

    if (!Net._isOnline) {
      p.hp = Math.min(p.maxHp, p.hp + CFG.REGEN_HP * dt);
      p.mp = Math.min(p.maxMp, p.mp + CFG.REGEN_MP * dt);
    }
    if (typeof StateBus !== "undefined") {
      StateBus.publishPlayerVitals(p);
      StateBus.publishPlayerPosition(p, S.mapCode);
      StateBus.publishTarget(S.target);
    }
    S._contextUiElapsed = (S._contextUiElapsed || 0) + dt;
    if (S._contextUiElapsed >= 250) {
      S._contextUiElapsed = 0;
      if (typeof UI !== "undefined") UI.updateContextControls?.();
    }
  } catch (e) {
    console.error("Game loop error:", e);
  }
}

function loop(ts) {
  const timing = gameClock.advance(ts);
  S.lastTs = ts;
  for (let step = 0; step < timing.steps; step += 1) update(gameClock.stepMs);
  Render.frame(timing.frameDelta, timing.alpha, ts);
  requestAnimationFrame(loop);
}

// Chuyển sang tab khác: trình duyệt dừng requestAnimationFrame nên game loop (kể cả tự động đánh) bị đứng.
// Khi tab ẩn, dùng bộ đếm giờ để chạy logic (không vẽ) với thời gian thực đã trôi qua.
let hiddenTickTimer = null;
let hiddenTickAt = 0;
function hiddenTick() {
  const now = performance.now();
  const elapsed = Math.min(2000, Math.max(0, now - hiddenTickAt));
  hiddenTickAt = now;
  const steps = Math.min(125, Math.floor(elapsed / gameClock.stepMs));
  for (let step = 0; step < steps; step += 1) update(gameClock.stepMs);
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    if (hiddenTickTimer === null) {
      hiddenTickAt = performance.now();
      hiddenTickTimer = setInterval(hiddenTick, 250);
    }
  } else if (hiddenTickTimer !== null) {
    clearInterval(hiddenTickTimer);
    hiddenTickTimer = null;
    gameClock.reset(performance.now());
  }
});

// ════════════════════════════════════════════════════════════
// §16 · CHARACTER CREATE
// ════════════════════════════════════════════════════════════
function selectGender(g) {
  const gender = g === "FEMALE" ? "FEMALE" : "MALE";
  S.creation.gender = gender;
  const male = document.getElementById("btn-gender-male");
  const female = document.getElementById("btn-gender-female");
  const preview = document.getElementById("creation-gender-preview");
  const previewName = document.getElementById("creation-gender-name");
  const previewDescription = document.getElementById("creation-gender-description");
  male?.classList.toggle("active", gender === "MALE");
  female?.classList.toggle("active", gender === "FEMALE");
  male?.setAttribute("aria-pressed", String(gender === "MALE"));
  female?.setAttribute("aria-pressed", String(gender === "FEMALE"));
  if (preview) {
    preview.src = `./assets/characters/cultivator-${gender.toLowerCase()}.png`;
    preview.alt = gender === "FEMALE" ? "Nhân vật nữ, áo trắng hồng" : "Nhân vật nam, áo xanh lam";
  }
  if (previewName) previewName.textContent = gender === "FEMALE" ? "Nữ hiệp thanh nhã" : "Kiếm khách trẻ";
  if (previewDescription) previewDescription.textContent = gender === "FEMALE"
    ? "Áo trắng hồng điểm vàng, mang theo linh lực dịu dàng mà mạnh mẽ."
    : "Áo xanh thanh nhã, sẵn sàng bước vào hành trình tu luyện.";
}

window.selectGender = selectGender;

function selectProfession(code) {
  const profession = professionOf(code);
  if (!profession) return;
  S.creation.profession = code;
  document.querySelectorAll("[data-profession]").forEach((button) => {
    const active = button.dataset.profession === code;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  const hint = document.getElementById("profession-hint");
  if (hint) {
    hint.textContent = profession.hint;
    hint.style.color = profession.color;
  }
}
window.selectProfession = selectProfession;

function randomProfession() {
  const others = Object.keys(PROFESSIONS).filter((code) => code !== S.creation.profession);
  selectProfession(others[Math.floor(Math.random() * others.length)]);
}
window.randomProfession = randomProfession;

function randomizeDemoCreation() {
  randomProfession();
  selectGender(Math.random() < 0.5 ? "MALE" : "FEMALE");
  const roots = Array.isArray(CFG.ROOTS) ? CFG.ROOTS : [];
  if (roots.length) selectRoot(roots[Math.floor(Math.random() * roots.length)].id);
  const demoTitles = [
    "Tiêu Dao Tử", "Bạch Vân Cư Sĩ", "Huyền Thiên Đạo Hữu",
    "Thanh Phong Kiếm Khách", "Cửu U Đạo Nhân", "Bắc Minh Chân Nhân",
    "Lạc Hà Tiên Tử", "Vân Du Tu Sĩ", "Thuần Dương Đạo Giả"
  ];
  const charInp = document.getElementById("inp-charname");
  if (charInp) charInp.value = `${demoTitles[Math.floor(Math.random() * demoTitles.length)].slice(0, 20).trim()}_${Math.floor(Math.random() * 899 + 100)}`;
  const points = S.creation.points;
  points.str = 5; points.agi = 5; points.vit = 5; points.ene = 5; points.remaining = 10;
  const stats = ["str", "agi", "vit", "ene"];
  while (points.remaining > 0) {
    points[stats[Math.floor(Math.random() * stats.length)]] += 1;
    points.remaining -= 1;
  }
  for (const stat of stats) {
    const el = document.getElementById("cs-" + stat);
    if (el) el.textContent = points[stat];
  }
  const ptsLeft = document.getElementById("pts-left");
  if (ptsLeft) ptsLeft.textContent = points.remaining;
}

function syncCreationPointsUI() {
  const titles = document.querySelectorAll("#screen-create .sec-title");
  if (titles.length) titles[titles.length - 1].textContent = "✦ PHÂN BỔ THUỘC TÍNH (10 điểm)";
  const left = document.getElementById("pts-left");
  if (left) left.textContent = S.creation.points.remaining;
}

function selectRoot(rootId) {
  const r = CFG.ROOTS.find((item) => item.id === rootId);
  if (!r) return;
  S.creation.root = { ...r };
  const orb = document.getElementById("spirit-orb");
  orb.textContent = r.emoji;
  orb.style.background = r.bg;
  orb.style.color = r.color;
  orb.style.borderColor = r.color;
  orb.style.boxShadow = `0 0 14px ${r.color}66`;
  document.getElementById("spirit-name").textContent = r.name;
  document.getElementById("spirit-name").style.color = r.color;
  document.getElementById("spirit-grade").textContent = "Linh căn đã chọn";
}

function adj(s, d) {
  const points = S.creation.points;
  const nv = points[s] + d;
  if (nv < 1) return;
  const nr = points.remaining - d;
  if (nr < 0) return;
  points[s] = nv;
  points.remaining = nr;
  document.getElementById("cs-" + s).textContent = nv;
  document.getElementById("pts-left").textContent = nr;
}

async function createCharacter() {
  const name = document.getElementById("inp-charname").value.trim();
  if (!name) {
    UI.showAlert("Hãy nhập pháp danh!");
    return;
  }
  if (!professionOf(S.creation.profession)) {
    UI.showAlert("Vui lòng chọn một nghề trước khi tạo nhân vật.");
    return;
  }
  if (!S.creation.root) {
    UI.showAlert("Vui lòng chọn một linh căn trước khi tạo nhân vật.");
    return;
  }
  if (S.creation.points.remaining !== 0) {
    UI.showAlert("Phân bổ đủ 10 điểm thuộc tính trước khi tiếp tục.");
    return;
  }
  const { str, agi, vit, ene } = S.creation.points;

  const defaultRealm = CFG.REALMS.find((realm) => Number(realm.stt) === 1)
    || await Net.get(`${API.PATHS.data.realms}/stt/1`);
  if (!defaultRealm?.code) {
    UI.showAlert("Không tải được cảnh giới khởi đầu từ máy chủ. Vui lòng thử lại sau.");
    return;
  }

  // Khi có phiên BE, chỉ gửi dữ liệu tạo nhân vật được server cho phép.
  // Map, spawn, chỉ số dẫn xuất, tiền và inventory do BE quyết định.
  if (authToken) {
    try {
      const response = await Net.post(API.PATHS.player.create, {
        name,
        gender: S.creation.gender,
        linhCan: S.creation.root.id,
        profession: S.creation.profession,
        stats: { str, agi, vit, ene },
      });
      const player = response?.player || response;
      if (!player?.id || response?.error) {
        const status = Number(response?.httpStatus || 0);
        const outcomeMayHaveCommitted = response?.code === "NETWORK_ERROR" || status === 409 || status >= 500;
        if (outcomeMayHaveCommitted && S.session.user?.id) {
          const existing = await Net.get(API.PATHS.player.byUser(S.session.user.id));
          if (existing?.id && !existing.error) {
            await Auth._startGameWithData(existing);
            return;
          }
        }
        UI.showAlert(response?.error || "Máy chủ chưa tạo được nhân vật. Vui lòng thử lại.");
        return;
      }
      await Auth._startGameWithData(player);
      return;
    } catch (error) {
      UI.showAlert(error?.message || "Không thể kết nối máy chủ để tạo nhân vật.");
      return;
    }
  }

  Auth._err("Hãy đăng nhập BE trước khi tạo nhân vật.");
  showScreen("auth");
}

// ════════════════════════════════════════════════════════════
// §16b · Enter Game
// ════════════════════════════════════════════════════════════
function enterGame(map, x, y) {
  if (document.activeElement && typeof document.activeElement.blur === "function") {
    document.activeElement.blur();
  }
  showScreen("game");
  canvas = document.getElementById("game-canvas");
  const area = document.getElementById("canvas-area");
  cW = area.clientWidth;
  cH = area.clientHeight;
  canvas.width = cW;
  canvas.height = cH;
  ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = false;

  Input.init();
  if (map) {
    World.loadMap(map, x, y);
    UI.hideLoading();
  } else {
    UI.log("Đang chờ dữ liệu thế giới từ máy chủ...", "chat");
  }
  
  UI.buildInv();
  UI.update();
  Net.initializeAutoLoot();
  UI.initializeBuffEffectsToggle();
  UI.updateAutoHealToggle?.(Inventory.autoHealEnabled());
  UI.initializeHudLayout();
  if (typeof Render !== "undefined") Render.initCameraZoom?.();
  if (typeof Sound !== "undefined") {
    UI.updateSoundToggle(!Sound.isSfxMuted());
    if (!Sound.isBgmMuted()) Sound.startBgm();
  }
  UI.log("Bắt đầu hành trình...", "chat");
  UI.log("💡 Đánh quái → rơi xu/đồ. Hấp thu linh thạch → tu vi tăng.", "chat");
  UI.log("💡 Đủ tu vi → Phá cảnh giới. F → Tương tác NPC.", "chat");
  Net.connectSocket();
  if (S.session?.user?.id && typeof QuestUI !== "undefined") void QuestUI.refresh();
  if (authToken && typeof GameHub !== "undefined") void GameHub.refreshSummary();
  Net.startAutoSave();

  // Chỉ snapshot cho demo mock; BE lưu qua mutation/API gameplay authority.
  if (!Net._beforeUnloadBound) {
    Net._beforeUnloadBound = true;
    window.addEventListener("beforeunload", () => Net.saveNow({ type: "browser_close" }));
  }

  requestAnimationFrame((ts) => {
    S.lastTs = ts;
    gameClock.reset(ts);
    requestAnimationFrame(loop);
  });
}

// Bãi quái = packId do BE gán (quái lẻ không có pack thì tự thành một bãi).
function autoPackKey(m) {
  return m.packId || `solo_${m.id}`;
}

// Chọn bãi có tâm gần người chơi nhất (tọa độ ô); ưu tiên bãi còn quái sống.
function pickNearestAutoPack(p) {
  if (!p) return null;
  let best = null;
  let bestScore = Infinity;
  for (const m of S.monsters || []) {
    if (!m) continue;
    const x = Number(m.packCenterX ?? m.spawnX);
    const y = Number(m.packCenterY ?? m.spawnY);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const score = Math.hypot(x - p.x, y - p.y) + (m.dead ? 1e6 : 0);
    if (score < bestScore) {
      bestScore = score;
      best = { key: autoPackKey(m), x, y };
    }
  }
  return best;
}

function toggleAuto() {
  S.autoFight = !S.autoFight;
  S.autoPack = S.autoFight ? pickNearestAutoPack(S.player) : null;
  document
    .getElementById("btn-auto")
    .classList.toggle("active", S.autoFight);
  UI.log(
    S.autoFight ? "⚔ Tự động đánh: BẬT" : "⚔ Tự động đánh: TẮT",
    "system",
  );
}

// ════════════════════════════════════════════════════════════
// §17 · SCREEN MANAGEMENT
// ════════════════════════════════════════════════════════════
function showScreen(name) {
  if (document.activeElement && typeof document.activeElement.blur === "function") {
    document.activeElement.blur();
  }
  document.getElementById("screen-auth").classList.add("hidden");
  document.getElementById("screen-create").classList.add("hidden");
  document.getElementById("screen-game").style.display = "none";
  if (name === "auth") {
    document.getElementById("screen-auth").classList.remove("hidden");
    if (typeof WorldArt !== "undefined") WorldArt.attachMenuBackdrop?.(document.getElementById("auth-bg-canvas"));
  } else if (name === "create") {
    document.getElementById("screen-create").classList.remove("hidden");
    if (typeof WorldArt !== "undefined") WorldArt.attachMenuBackdrop?.(document.getElementById("create-bg-canvas"));
  } else if (name === "game") {
    if (typeof WorldArt !== "undefined") WorldArt.stopMenuBackdrop?.();
    // Gameplay HUD is an absolute overlay, not the legacy three-column grid.
    document.getElementById("screen-game").style.display = "block";
  }
}

// ════════════════════════════════════════════════════════════
// §18 · BOOT — Load game data → auto-login → show screen
// ════════════════════════════════════════════════════════════
(async () => {
  // 1. Load tất cả game data từ API trước
  await GameData.load();

  // 2. Cập nhật UI chọn linh căn theo ROOTS từ API
  _buildRootButtons();
  bindGenderButtons();
  syncCreationPointsUI();

  // 3. Auto-login hoặc hiện màn hình đăng nhập
  const ok = await Auth.tryAutoLogin().catch(() => false);
  if (!ok) showScreen("auth");

  const health = await Net._fetch(API.HEALTH, { signal: AbortSignal.timeout(5000) }).catch(() => null);
  // The label must describe the active data source accurately.
  const authStatus = document.getElementById("auth-status");
  if (authStatus) {
    authStatus.textContent = (!API.REAL_BACKEND_ONLY && typeof MockBackend !== "undefined" && MockBackend?.enabled)
      ? "🧪 Đang dùng API mô phỏng trên trình duyệt"
      : health?.ok
        ? "✓ Đã kết nối máy chủ game"
        : "⚠ Chưa kết nối được máy chủ game";
    authStatus.title = API.BASE;
  }
})().catch((error) => {
  const panel = document.getElementById("client-boot-error");
  const detail = document.getElementById("client-boot-error-detail");
  if (detail) detail.textContent = error.message;
  if (panel) panel.hidden = false;
});
function bindGenderButtons() {
  const male = document.getElementById("btn-gender-male");
  const female = document.getElementById("btn-gender-female");
  male?.setAttribute("type", "button");
  female?.setAttribute("type", "button");
  male?.addEventListener("click", (event) => { event.preventDefault(); selectGender("MALE"); });
  female?.addEventListener("click", (event) => { event.preventDefault(); selectGender("FEMALE"); });
  selectGender(S.creation.gender);
  // Luôn có sẵn một nghề; người chơi đổi hoặc bấm ngẫu nhiên trước khi tạo.
  if (S.creation.profession) selectProfession(S.creation.profession);
  else randomProfession();
}

// ── Helper: Render dynamic root buttons từ API data ──
function _buildRootButtons() {
  if (!CFG.ROOTS || CFG.ROOTS.length === 0) return;
  // Tìm container grid các nút linh căn
  const btns = document.querySelectorAll(".sbtn[onclick^='selectRoot']");
  if (btns.length > 0) {
    // Buttons đã hardcode trong HTML, chỉ cần enable/disable theo data
    // Nút nào không có trong CFG.ROOTS thì disable
    const validIds = new Set(CFG.ROOTS.map((r) => r.id));
    btns.forEach((btn) => {
      const match = btn.getAttribute("onclick").match(/selectRoot\('(.+)'\)/);
      if (match && !validIds.has(match[1])) {
        btn.disabled = true;
        btn.style.opacity = "0.3";
        btn.title = "Linh căn chưa khả dụng";
      }
    });
  }
}
