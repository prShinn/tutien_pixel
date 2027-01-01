// ════════════════════════════════════════════════════════════════════════════════════════
// FILE: public/js/input.js
// 1. DÙNG ĐỂ LÀM GÌ:
//    - Xử lý tương tác đầu vào (Input Handler): Bắt sự kiện bàn phím (WASD / mũi tên di chuyển,
//      Space đánh thường, phím 1-4 dùng kỹ năng), click chuột vào quái để nhắm mục tiêu (Target Lock),
//      click vào NPC để trò chuyện, và xử lý co giãn màn hình (resize window).
// 2. CẤU HÌNH LIÊN QUAN:
//    - Input.keys dictionary.
//    - Phụ thuộc: State (S), SkillSystem, Shop, Net.
// 3. XỬ LÝ VẤN ĐỀ NÀO:
//    - Chuyển đổi tọa độ click chuột trên màn hình thành tọa độ thế giới (world coordinates)
//      theo vị trí Camera và Display Scale để chọn đúng quái vật hoặc NPC.
// ════════════════════════════════════════════════════════════════════════════════════════

const Input = {
  keys: {},
  joystick: { dx: 0, dy: 0, active: false, pointerId: null },
  _lastMoveEmit: 0,
  _initialized: false,
  _resizeHandler: null,

  hasActiveKeys() {
    if (Input.joystick?.active) return true;
    for (const key in Input.keys) if (Input.keys[key]) return true;
    return false;
  },

  _resetJoystick() {
    Input.joystick.dx = 0;
    Input.joystick.dy = 0;
    Input.joystick.active = false;
    Input.joystick.pointerId = null;
    if (typeof document === "undefined") return;
    const joy = document.getElementById("touch-joystick");
    if (joy?.classList?.remove) joy.classList.remove("is-active");
    const knob = document.getElementById("touch-joystick-knob");
    if (knob?.style) knob.style.transform = "";
  },

  stopMovement() {
    for (const key of Object.keys(Input.keys)) delete Input.keys[key];
    Input._resetJoystick();
    if (!S.player) return;
    World.clearPendingNpcInteraction?.();
    World.cancelPlayerMove(S.player);
    S.player.combatMove = false;
    S.player._spaceApproachTargetId = null;
    if (S.player.isMoving) {
      S.player.isMoving = false;
      Net.emitMove();
    }
  },

  cycleTarget() {
    const player = S.player;
    if (!player) return null;
    let pool = (S.monsters || [])
      .filter((monster) => monster && !monster.dead && Number(monster.hp) > 0)
      .sort((a, b) => dist(a.px, a.py, player.px, player.py) - dist(b.px, b.py, player.px, player.py));
    if (!pool.length && S.players?.values) {
      pool = [...S.players.values()]
        .filter((other) => other && Number(other.hp) > 0)
        .sort((a, b) => dist(a.px, a.py, player.px, player.py) - dist(b.px, b.py, player.px, player.py));
    }
    if (!pool.length) return null;
    const currentIndex = pool.indexOf(S.target);
    S.target = pool[(currentIndex + 1) % pool.length];
    player._spaceApproachTargetId = null;
    player.combatMove = false;
    if (typeof Sound !== "undefined") Sound.play("click");
    UI.updateTargetHud?.(S.target);
    return S.target;
  },

  _hasBlockingModal() {
    const mailOpen = typeof GameHub !== "undefined" && Boolean(GameHub.isMailOpen?.());
    const hubOpen = typeof GameHub !== "undefined" && Boolean(GameHub.isHubOpen?.());
    const shopOpen = Boolean(document.getElementById("shop-modal")?.classList.contains("open"));
    const alchemyOpen = Boolean(document.getElementById("alchemy-modal")?.classList.contains("open"));
    const breakthroughOpen = Boolean(document.getElementById("breakthrough-modal")?.classList.contains("open"));
    const dialogOpen = Boolean(document.getElementById("dialog-modal")?.classList.contains("open"));
    const kpahOpen = document.getElementById("kpah-menu-modal")?.style.display === "flex";
    const continentOpen = document.getElementById("continent-modal")?.style.display === "flex";
    return mailOpen || hubOpen || shopOpen || alchemyOpen || breakthroughOpen || dialogOpen || kpahOpen || continentOpen;
  },

  init() {
    if (Input._initialized) return;
    Input._initialized = true;

    Input._resizeHandler = () => {
      const area = document.getElementById("canvas-area");
      if (!canvas || !ctx || !area) return;
      cW = area.clientWidth;
      cH = area.clientHeight;
      canvas.width = cW;
      canvas.height = cH;
      ctx.imageSmoothingEnabled = false;
      if (typeof UI !== "undefined") UI.applyHudScale?.();
    };

    window.addEventListener("keydown", (e) => {
      const active = document.activeElement;
      const isInput = active && (active.tagName === "INPUT" || active.tagName === "TEXTAREA") && active.id === "chat-inp" && active.offsetParent !== null;
      const isFormControl = active?.matches?.("input, textarea, select, [contenteditable='true']");
      if (e.code === "Escape") {
        if (isInput) {
          e.preventDefault();
          if (typeof UI !== "undefined" && typeof UI.toggleChat === "function") UI.toggleChat(false);
          active.blur();
          Input.stopMovement();
          return;
        }
        if (document.querySelector?.("dialog.game-dialog[open]")) return;
        const questModal = document.getElementById("quest-modal");
        const questOpen = questModal && questModal.style.display === "flex";
        const anyModalOpen = Input._hasBlockingModal() || questOpen;
        if (anyModalOpen) {
          e.preventDefault();
          if (typeof GameHub !== "undefined") {
            GameHub.closeMail?.();
            GameHub.closeHub?.();
            GameHub.closeAll?.();
          }
          if (typeof Shop !== "undefined") Shop.close?.();
          if (typeof AlchemyUI !== "undefined") AlchemyUI.close?.();
          if (typeof Cultivation !== "undefined") Cultivation.closeBreakthroughModal?.();
          if (typeof DialogUI !== "undefined") DialogUI.close?.();
          const menu = document.getElementById("kpah-menu-modal");
          if (menu) menu.style.display = "none";
          const continent = document.getElementById("continent-modal");
          if (continent) continent.style.display = "none";
          if (typeof QuestUI !== "undefined") QuestUI.close?.();
          UI.toggleHudSettings?.(false);
          if (active && typeof active.blur === "function" && active !== document.body) active.blur();
          Input.stopMovement();
          return;
        }
        e.preventDefault();
        Input.stopMovement();
        UI.toggleHudSettings?.();
        return;
      }
      if (isInput) return;
      if (Input._hasBlockingModal()) return;
      Input.keys[e.code] = true;
      if (e.key) Input.keys[e.key.toLowerCase()] = true;
      if (["ArrowUp", "ArrowDown", "ArrowRight", "ArrowLeft", "Space"].includes(e.code)) {
        e.preventDefault();
      }
      if (e.code === "KeyQ" && !e.repeat && !isFormControl) {
        e.preventDefault();
        QuestUI.toggle();
      }
      if (e.code === "KeyF" || e.key === "f" || e.key === "F") World.checkNpcInteract();
      if (!e.repeat && !isFormControl && ["KeyB", "KeyC"].includes(e.code)) {
        e.preventDefault();
        UI.toggleKpahMenu();
      }
      if (!e.repeat && e.code === "Tab" && !isFormControl) {
        e.preventDefault();
        Input.cycleTarget();
      }
      if (!e.repeat && e.code === "KeyH" && !isFormControl) {
        if (typeof Inventory !== "undefined") Inventory.useQuickHeal?.();
      }
      if (!e.repeat && (e.code === "Enter" || e.code === "NumpadEnter") && !isFormControl) {
        e.preventDefault();
        Input.stopMovement();
        if (typeof UI !== "undefined" && typeof UI.toggleChat === "function") {
          UI.toggleChat(true);
        } else {
          const bar = document.getElementById("chat-bar");
          if (bar) bar.style.display = "flex";
          document.getElementById("chat-inp")?.focus?.();
        }
      }
      if (!e.repeat && !isFormControl && (e.code === "Digit1" || e.key === "1")) SkillSystem.useSkill(0);
      if (!e.repeat && !isFormControl && (e.code === "Digit2" || e.key === "2")) SkillSystem.useSkill(1);
      if (!e.repeat && !isFormControl && (e.code === "Digit3" || e.key === "3")) SkillSystem.useSkill(2);
      if (!e.repeat && !isFormControl && (e.code === "Digit4" || e.key === "4")) SkillSystem.useSkill(3);
      if (!e.repeat && !isFormControl && (e.code === "Digit5" || e.key === "5")) SkillSystem.useSkill(4);
    });

    window.addEventListener("keyup", (e) => {
      Input.keys[e.code] = false;
      if (e.key) Input.keys[e.key.toLowerCase()] = false;
    });
    window.addEventListener("blur", () => {
      // Tránh nhân vật tiếp tục chạy sau khi người chơi Alt-Tab hoặc mất focus cửa sổ.
      Input.stopMovement();
    });
    window.addEventListener("resize", Input._resizeHandler);

    const gameCanvas = document.getElementById("game-canvas");
    gameCanvas.addEventListener("click", Input.onClick);
    gameCanvas.addEventListener("wheel", (e) => {
      if (!S.player || Input._hasBlockingModal() || document.querySelector?.("dialog.game-dialog[open]")) return;
      e.preventDefault();
      const delta = Number(e.deltaY || 0);
      if (!delta) return;
      if (typeof Render !== "undefined") Render.adjustCameraZoom?.(delta < 0 ? 1 : -1);
    }, { passive: false });

    const miniMap = document.getElementById("mini-map");
    if (miniMap && typeof miniMap.addEventListener === "function") {
      miniMap.title = "Nhấp vào bản đồ nhỏ để tự di chuyển tới vị trí đó";
      miniMap.addEventListener("click", (ev) => {
        if (!S.player || S.player.dead || Input._hasBlockingModal() || !S.mapW || !S.mapH) return;
        if (typeof miniMap.getBoundingClientRect !== "function") return;
        const rect = miniMap.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const tx = Math.max(0, Math.min(S.mapW - 1, Math.floor(((ev.clientX - rect.left) / rect.width) * S.mapW)));
        const ty = Math.max(0, Math.min(S.mapH - 1, Math.floor(((ev.clientY - rect.top) / rect.height) * S.mapH)));
        const safe = typeof World !== "undefined" && typeof World.nearestWalkable === "function"
          ? World.nearestWalkable(tx, ty)
          : { tx, ty };
        if (typeof World !== "undefined") World.clearPendingNpcInteraction?.();
        S.target = null;
        S.pursuit = null;
        S.player.combatMove = false;
        S.player._spaceApproachTargetId = null;
        if (typeof World !== "undefined" && typeof World.planPlayerMove === "function" && !World.planPlayerMove(S.player, safe.tx, safe.ty)) {
          UI?.notify?.("Không tìm được đường đến vị trí này.", "warning");
          return;
        }
        if (typeof Sound !== "undefined") Sound.play("click");
        if (typeof Render !== "undefined") Render.miniMap?.(Date.now(), true);
      });
    }

    document.getElementById("chat-inp").addEventListener("keydown", (e) => {
      if (e.code === "Enter" || e.code === "NumpadEnter") {
        e.preventDefault();
        e.stopPropagation();
        if (String(e.currentTarget.value || "").trim()) Net.sendChat();
        if (typeof UI !== "undefined" && typeof UI.toggleChat === "function") UI.toggleChat(false);
        e.currentTarget.blur();
      } else if (e.code === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        if (typeof UI !== "undefined" && typeof UI.toggleChat === "function") UI.toggleChat(false);
        e.currentTarget.blur();
        Input.stopMovement();
      }
    });

    const joy = document.getElementById("touch-joystick");
    const knob = document.getElementById("touch-joystick-knob");
    if (joy && typeof joy.addEventListener === "function") {
      const MAX_RADIUS = 36;
      const updateFromPointer = (ev) => {
        if (typeof joy.getBoundingClientRect !== "function") return;
        const rect = joy.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const rawX = ev.clientX - cx;
        const rawY = ev.clientY - cy;
        const len = Math.hypot(rawX, rawY);
        const clamped = Math.min(MAX_RADIUS, len);
        const ratio = clamped / MAX_RADIUS;
        if (ratio < 0.12 || len < 0.001) {
          Input.joystick.dx = 0;
          Input.joystick.dy = 0;
          if (knob?.style) knob.style.transform = "";
          return;
        }
        const nx = rawX / len;
        const ny = rawY / len;
        Input.joystick.dx = nx * ratio;
        Input.joystick.dy = ny * ratio;
        if (knob?.style) {
          const kx = Math.round(nx * clamped);
          const ky = Math.round(ny * clamped);
          knob.style.transform = `translate3d(${kx}px, ${ky}px, 0)`;
        }
      };
      const release = (ev) => {
        if (!Input.joystick.active) return;
        if (Input.joystick.pointerId !== null && ev.pointerId !== undefined && ev.pointerId !== Input.joystick.pointerId) return;
        Input._resetJoystick();
        if (S.player?.isMoving) {
          S.player.isMoving = false;
          Net.emitMove?.();
        }
      };
      joy.addEventListener("pointerdown", (ev) => {
        if (!S.player || S.player.dead || Input._hasBlockingModal()) return;
        ev.preventDefault?.();
        Input.joystick.active = true;
        Input.joystick.pointerId = ev.pointerId ?? null;
        joy.classList?.add?.("is-active");
        joy.setPointerCapture?.(ev.pointerId);
        updateFromPointer(ev);
      });
      joy.addEventListener("pointermove", (ev) => {
        if (!Input.joystick.active) return;
        if (Input.joystick.pointerId !== null && ev.pointerId !== undefined && ev.pointerId !== Input.joystick.pointerId) return;
        ev.preventDefault?.();
        updateFromPointer(ev);
      });
      joy.addEventListener("pointerup", release);
      joy.addEventListener("pointercancel", release);
    }
  },

  onClick(e) {
    if (document.activeElement && typeof document.activeElement.blur === "function" && document.activeElement !== canvas) {
      document.activeElement.blur();
    }
    if (Input._hasBlockingModal())
      return;
    if (!canvas) return;
    const r = canvas.getBoundingClientRect();
    const displayScale = typeof Render !== "undefined" && typeof Render.displayScale === "function"
      ? Render.displayScale()
      : CFG.DS;
    const wx = (e.clientX - r.left) / displayScale + S.cam.x;
    const wy = (e.clientY - r.top) / displayScale + S.cam.y;
    let selectedDrop = null;
    let dropDistance = 22;
    for (const drop of S.groundItems || []) {
      const dx = Number(drop.x || 0) * CFG.TS + CFG.TS / 2;
      const dy = Number(drop.y || 0) * CFG.TS + CFG.TS / 2;
      const distance = dist(dx, dy, wx, wy);
      if (distance < dropDistance) {
        selectedDrop = drop;
        dropDistance = distance;
      }
    }
    if (selectedDrop) {
      World.clearPendingNpcInteraction?.();
      if (S.player) {
        World.cancelPlayerMove(S.player);
        S.player.combatMove = false;
      }
      void Net.pickupLoot(selectedDrop.id);
      return;
    }
    // Click another player: always allow targeting (for Party invite); only engage combat when PK is allowed.
    for (const p of S.players?.values?.() || []) {
      if (!(Number(p.hp) > 0) || dist(p.px, p.py, wx, wy) >= 20) continue;
      World.clearPendingNpcInteraction?.();
      S.target = p;
      UI.updateTargetHud?.(p);
      if (S.player) {
        S.player._spaceApproachTargetId = null;
        if (Combat.canAttackPlayer(p)) {
          World.cancelPlayerMove(S.player);
          const inRange = Combat.canReachWithBasic(S.player, p);
          S.player.combatMove = !inRange;
          if (inRange) Combat.attackPlayer(p);
          else World.planCombatApproach(S.player, p, Date.now());
        } else {
          S.pursuit = null;
          S.player.combatMove = false;
        }
      }
      return;
    }
    for (const m of S.monsters) {
      if (!m.dead && dist(m.px, m.py, wx, wy) < 26) {
        S.target = m;
        World.clearPendingNpcInteraction?.();
        if (S.player) {
          S.player._spaceApproachTargetId = null;
          World.cancelPlayerMove(S.player);
          const inRange = Combat.canReachWithBasic(S.player, m);
          S.player.combatMove = !inRange;
          if (inRange) World.cancelPlayerMove(S.player);
          else World.planCombatApproach(S.player, m, Date.now());
        }
        return;
      }
    }
    for (const npc of S.npcs) {
      if (dist(npc.px, npc.py, wx, wy) < 26) {
        World.clearPendingNpcInteraction?.();
        if (!World.approachNpc(npc)) UI.notify("Không tìm được đường đến nhân vật này.", "warning");
        return;
      }
    }
    // Click vào nền đất: Di chuyển tới điểm chỉ định
    if (S.player) {
      const clickTx = Math.floor(wx);
      const clickTy = Math.floor(wy);
      if (clickTx >= 0 && clickTy >= 0 && clickTx < S.mapW && clickTy < S.mapH) {
        World.clearPendingNpcInteraction?.();
        S.target = null;
        S.pursuit = null;
        S.player.combatMove = false;
        S.player._spaceApproachTargetId = null;
        if (!World.planPlayerMove(S.player, wx, wy)) {
          UI.notify("Không tìm được đường đến vị trí này.", "warning");
          return;
        }
      }
    }
  },
};
