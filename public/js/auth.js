// ════════════════════════════════════════════════════════════════════════════════════════
// FILE: public/js/auth.js
// 1. DÙNG ĐỂ LÀM GÌ:
//    - Quản lý đăng nhập & xác thực phía Client (Client Auth & Session Controller): Điều khiển
//      tab Đăng nhập / Đăng ký, lưu trữ và xóa JWT token trong sessionStorage, chế độ chơi thử
//      (Demo / Offline Mode), kiểm tra session phiên làm việc hiện tại (/api/auth/me).
// 2. CẤU HÌNH LIÊN QUAN:
//    - sessionStorage("tu_tien_token").
//    - Phụ thuộc: Net, State (S), UI, Game.
// 3. XỬ LÝ VẤN ĐỀ NÀO:
//    - Cho phép người chơi trải nghiệm ngay không cần tài khoản (chế độ Demo tạo tài khoản test),
//      tự động chuyển màn hình (Auth Screen -> Create Char Screen -> Game Screen) dựa trên trạng thái nhân vật.
// ════════════════════════════════════════════════════════════════════════════════════════

const Auth = {
  _mode: "login",
  _demoPending: false,
  _demoMode: false,

  showTab(mode) {
    Auth._mode = mode;
    document.getElementById("tab-login").className =
      "auth-tab" + (mode === "login" ? " active" : "");
    document.getElementById("tab-reg").className =
      "auth-tab" + (mode === "register" ? " active" : "");
    document.getElementById("reg-confirm-wrap").style.display =
      mode === "register" ? "" : "none";
    document.getElementById("auth-btn").textContent =
      mode === "login" ? "ĐĂNG NHẬP" : "ĐĂNG KÝ";
    document.getElementById("auth-alt").innerHTML =
      mode === "login"
        ? "Chưa có tài khoản? <a onclick=\"Auth.showTab('register')\">Đăng ký ngay</a>"
        : "Đã có tài khoản? <a onclick=\"Auth.showTab('login')\">Đăng nhập</a>";
    Auth._clearErr();
  },

  async submit() {
    const username = document.getElementById("inp-user").value.trim();
    const password = document.getElementById("inp-pass").value;
    Auth._clearErr();
    if (!username || !password)
      return Auth._err("Vui lòng điền đầy đủ thông tin");

    if (Auth._mode === "register") {
      const confirm = document.getElementById("inp-confirm").value;
      if (password !== confirm)
        return Auth._err("Mật khẩu xác nhận không khớp");
    }

    const btn = document.getElementById("auth-btn");
    btn.disabled = true;
    btn.textContent = "Đang xử lý...";

    try {
      const path =
        Auth._mode === "login" ? API.PATHS.auth.login : API.PATHS.auth.register;
      const data = await Net.post(path, { username, password });
      if (data?.error || !(data?.accessToken || data?.token)) {
        Auth._err(data?.error || "Lỗi không xác định");
        return;
      }

      Net.setSession(data);
      Auth._demoMode = false;
      S.session.user = data.user;

      if (Auth._mode === "register") {
        showScreen("create");
      } else {
        await Auth._afterLogin();
      }
    } catch {
      Auth._err("Không thể kết nối máy chủ. Thử lại sau?");
    } finally {
      btn.disabled = false;
      btn.textContent = Auth._mode === "login" ? "ĐĂNG NHẬP" : "ĐĂNG KÝ";
    }
  },

  async playDemo() {
    if (Auth._demoPending) return;
    Auth._demoPending = true;
    try {
      const data = await Net.post(API.PATHS.auth.demo, {});
      if (data?.error || !(data?.accessToken || data?.token)) throw new Error(data?.error || "Máy chủ không trả phiên demo hợp lệ.");
      Net.setSession(data);
      Auth._demoMode = true;
      S.session.user = data.user;
      await Auth._afterLogin();
    } catch (error) {
      Auth._err(error?.message || "Không thể vào demo. Hãy kiểm tra server.");
    } finally {
      Auth._demoPending = false;
    }
  },

  async _afterLogin() {
    // Try to load existing character
    try {
      const data = await Net.get(API.PATHS.player.byUser(S.session.user.id));
      if (data?.id && !data.error) {
        await Auth._startGameWithData(data);
        return;
      }
      if ((data?.error && data.httpStatus !== 404) || (data?.httpStatus && data.httpStatus !== 404)) {
        throw new Error(data?.error || "Không tải được nhân vật từ máy chủ.");
      }
    } catch (error) {
      Auth._err(error?.message || "Không thể tải nhân vật từ máy chủ.");
      showScreen("auth");
      return;
    }
    // No character → create screen
    if (Auth._demoMode && typeof randomizeDemoCreation === "function") {
      randomizeDemoCreation();
      if (typeof createCharacter === "function") {
        createCharacter();
        return;
      }
    }
    showScreen("create");
  },

  async _startGameWithData(playerData) {
    const parsedTrangBi =
      typeof playerData.trangBi === "string"
        ? (() => {
            try {
              return JSON.parse(playerData.trangBi);
            } catch {
              return null;
            }
          })()
        : playerData.trangBi || null;
    const equipSource =
      parsedTrangBi ||
      (typeof playerData.equip_slot === "string"
        ? (() => {
            try {
              return JSON.parse(playerData.equip_slot);
            } catch {
              return null;
            }
          })()
        : playerData.equip_slot || null);
    const rawEq = playerData.equipment && typeof playerData.equipment === "object" ? playerData.equipment : {};
    const equipment = {
      weapon: rawEq.weapon ?? parseEquipSlot(equipSource?.vuKhi || null),
      armor: rawEq.armor ?? parseEquipSlot(equipSource?.ao || null),
      pants: rawEq.pants ?? parseEquipSlot(equipSource?.quan || null),
      boots: rawEq.boots ?? parseEquipSlot(equipSource?.giay || null),
      hat: rawEq.hat ?? parseEquipSlot(equipSource?.mu || null),
      gloves: rawEq.gloves ?? parseEquipSlot(equipSource?.tay || null),
      ring: rawEq.ring ?? parseEquipSlot(equipSource?.nhan || null),
      amulet: rawEq.amulet ?? parseEquipSlot(equipSource?.vong || null),
      belt: rawEq.belt ?? parseEquipSlot(equipSource?.dai || null),
      gem: rawEq.gem ?? parseEquipSlot(equipSource?.linhThach || null),
      mount: rawEq.mount ?? parseEquipSlot(equipSource?.thuCuoi || null),
    };
    const rootObject = CFG.ROOTS.find((r) => r.id === playerData.linhCan);
    const rawSkills = (() => {
      try {
        return typeof playerData.skills === "string"
          ? JSON.parse(playerData.skills)
          : playerData.skills;
      } catch {
        return null;
      }
    })();
    // Luôn dùng mapBESkillToFE để đảm bảo damageType + satThuong luôn có
    const savedSkills =
      Array.isArray(rawSkills) && rawSkills.length
        ? rawSkills.map((sk) => {
            // Nếu skill đã có damageType (FE format cũ) → map lại để cập nhật format
            // Nếu có mpTieuHao/hoiChieu (BE format) → map từ BE
            // Trường hợp còn lại: giữ nguyên nhưng đảm bảo có cdLeft
            if (sk.mpTieuHao != null || sk.hoiChieu != null) return mapBESkillToFE(sk);
            if (!sk.damageType) return mapBESkillToFE(sk); // Force re-map nếu thiếu field
            return { ...sk, cdLeft: sk.cdLeft ?? 0 };
          })
        : null;
    const learnedSkillCodes = Array.isArray(playerData.learnedSkills) ? new Set(playerData.learnedSkills.map(String)) : null;
    const equippedSkillCodes = Array.isArray(playerData.equippedSkills) ? new Set(playerData.equippedSkills.map(String)) : null;
    const visibleSkills = (savedSkills || []).filter((skill) => {
      const code = String(skill.code || skill.id || "");
      const passiveSkill = String(skill.category || "ACTIVE").toUpperCase() === "PASSIVE";
      if (passiveSkill) return false;
      if (skill.autoAssigned || (playerData.autoSkill != null && code === String(playerData.autoSkill))) return true;
      const learned = !learnedSkillCodes || learnedSkillCodes.has(code);
      const equipped = !equippedSkillCodes || equippedSkillCodes.has(code);
      return learned && equipped;
    });
    S.player = {
      ...playerData,
      name: playerData.name,
      root: rootObject || S.creation.root || null,
      linhCan: playerData.linhCan,
      realm: playerData.canhGioi?.stt || 0,
      stage: playerData.tangTuVi || 1,
      stats: playerData.stats || { str: 0, agi: 0, vit: 0, ene: 0 },
      hp: playerData.hp,
      maxHp: playerData.maxHp,
      mp: playerData.mp,
      maxMp: playerData.maxMp,
      xu: playerData.xu,
      linhThach: Number(playerData.linhThach || 0),
      inventoryCapacity: Math.min(CFG.INV_MAX || 80, Math.max(CFG.INV_BASE || 40, Number(playerData.inventoryCapacity || CFG.INV_BASE || 40))),
      tuViHienTai: playerData.tuViHienTai || 0,
      tuViLenCap:
        playerData.tuViLenCap ||
        Cultivation.calcTuNeeded(
          playerData.canhGioi,
          playerData.tangTuVi || 1,
        ),
      tuViLinhCan: playerData.tuViLinhCan || 0,
      x: Number.isFinite(Number(playerData.x)) ? Number(playerData.x) : 300,
      y: Number.isFinite(Number(playerData.y)) ? Number(playerData.y) : 200,
      px: (Number.isFinite(Number(playerData.x)) ? Number(playerData.x) : 300) * CFG.TS + CFG.TS / 2,
      py: (Number.isFinite(Number(playerData.y)) ? Number(playerData.y) : 200) * CFG.TS + CFG.TS / 2,
      trangBi: parsedTrangBi,
      equipment,
      // Chỉ load những skill đã học và đang nằm trong loadout; ô còn lại để trống.
      skills: visibleSkills,
      buffs: {},
    };
    if (typeof SkillSystem !== "undefined" && typeof SkillSystem.syncPlayerSkills === "function") {
      SkillSystem.syncPlayerSkills(S.player, playerData);
    }
    const rawInventory = (() => {
      if (Array.isArray(playerData.inventory)) return playerData.inventory;
      if (typeof playerData.jsonIventory !== "string") return [];
      try { return JSON.parse(playerData.jsonIventory); } catch { return []; }
    })();
    S.inventory = Array.isArray(rawInventory) ? rawInventory : [];
    // Nạp map theo DTO nhân vật để hiển thị ngay, trước khi Socket đồng bộ world_init.
    let initialMap = null;
    const mapCode = playerData.mapCode || playerData.mapId || "";
    let worldDto = mapCode ? await Net.get(API.PATHS.worlds.byCode(mapCode)) : null;
    initialMap = normalizeWorldDto(worldDto);
    if (!initialMap) {
      worldDto = await Net.get(API.PATHS.worlds.default);
      initialMap = normalizeWorldDto(worldDto);
    }
    if (!initialMap) console.warn("[Auth] Không tải được map hợp lệ; chờ world_init từ Socket.IO.", worldDto?.error || "Map response thiếu dữ liệu ô.");
    enterGame(initialMap, S.player.x, S.player.y);
    // Nhân vật cũ chưa có nghề: mời chọn nghề 1 lần khi máy chủ đã hỗ trợ.
    if (API.professionsReady && !S.player.profession && typeof ProfessionPicker !== "undefined") ProfessionPicker.open();
  },

  // Tài khoản demo có username dạng demo_xxx (BE tạo); chỉ tài khoản này mới được "Đăng ký" từ phần cài đặt.
  isDemoAccount() {
    return /^demo_/.test(String(S.session?.user?.username || ""));
  },

  refreshDemoControls() {
    const button = document.getElementById("btn-hud-register");
    if (button) button.hidden = !Auth.isDemoAccount();
  },

  // Đăng ký ngay trong game: BE đổi tên + mật khẩu của chính tài khoản demo nên nhân vật đang chơi được giữ nguyên.
  openUpgradeDemo() {
    if (!Auth.isDemoAccount() || document.querySelector("dialog.game-dialog[open]")) return;
    UI.toggleHudSettings?.(false);
    const make = (tag, className, text) => {
      const node = document.createElement(tag);
      if (className) node.className = className;
      if (text !== undefined) node.textContent = text;
      return node;
    };
    const dialog = make("dialog", "game-dialog");
    const body = make("div", "game-dialog-body");
    body.appendChild(make("p", "", "Gắn nhân vật đang chơi demo vào tài khoản của bạn để giữ lại tiến trình."));
    const field = (label, type, placeholder, maxLength, autocomplete) => {
      const wrap = make("div", "field-group");
      wrap.appendChild(make("div", "field-label", label));
      const input = make("input", "inp");
      Object.assign(input, { type, placeholder, maxLength, autocomplete });
      wrap.appendChild(input);
      body.appendChild(wrap);
      return input;
    };
    const user = field("TÊN ĐĂNG NHẬP", "text", "3-20 ký tự...", 20, "username");
    const pass = field("MẬT KHẨU", "password", "Tối thiểu 8 ký tự...", 72, "new-password");
    const confirm = field("XÁC NHẬN MẬT KHẨU", "password", "Nhập lại mật khẩu...", 72, "new-password");
    const err = make("div", "demo-register-err");
    err.setAttribute("role", "alert");
    body.appendChild(err);
    const actions = make("div", "game-dialog-actions");
    const cancel = make("button", "sbtn", "Để sau");
    const accept = make("button", "sbtn game-dialog-accept", "Đăng ký");
    cancel.type = accept.type = "button";
    actions.append(cancel, accept);
    dialog.append(make("h3", "game-dialog-title", "Đăng ký tài khoản"), body, actions);

    let pending = false;
    const submit = async () => {
      if (pending) return;
      const username = user.value.trim().normalize("NFKC").toLowerCase();
      err.textContent = "";
      if (!/^[\p{L}\p{N}_-]{3,20}$/u.test(username)) return void (err.textContent = "Tên đăng nhập dài 3-20 ký tự (chữ, số, _ hoặc -).");
      if (username.startsWith("demo_")) return void (err.textContent = "Tên đăng nhập không được bắt đầu bằng demo_.");
      if (new TextEncoder().encode(pass.value).length < 8) return void (err.textContent = "Mật khẩu tối thiểu 8 ký tự.");
      if (pass.value !== confirm.value) return void (err.textContent = "Mật khẩu xác nhận không khớp.");
      pending = true;
      accept.disabled = true;
      accept.textContent = "Đang xử lý...";
      try {
        const data = await Net.post(API.PATHS.auth.upgradeDemo, { username, password: pass.value });
        if (data?.error || !(data?.accessToken || data?.token)) throw new Error(data?.error || data?.message || "Không thể đăng ký tài khoản.");
        Net.setSession(data, { preservePendingMutations: true });
        S.session.user = data.user;
        Auth._demoMode = false;
        Auth.refreshDemoControls();
        dialog.close();
        UI.notify(`Đã đăng ký tài khoản "${username}". Lần sau hãy đăng nhập bằng tài khoản này.`, "success");
      } catch (error) {
        err.textContent = error?.message || "Không thể đăng ký tài khoản.";
      } finally {
        pending = false;
        accept.disabled = false;
        accept.textContent = "Đăng ký";
      }
    };
    cancel.addEventListener("click", () => dialog.close());
    accept.addEventListener("click", submit);
    dialog.addEventListener("keydown", (event) => {
      event.stopPropagation(); // không lọt phím tắt vào game
      if (event.key === "Enter" && event.target?.tagName === "INPUT") submit();
    });
    dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); });
    dialog.addEventListener("close", () => dialog.remove(), { once: true });
    UI.hideTip?.();
    if (typeof Input !== "undefined") Input.stopMovement?.();
    document.body.appendChild(dialog);
    dialog.showModal();
    user.focus();
  },

  playOffline() {
    Net.clearSession();
    S.session.user = null;
    showScreen("create");
  },

  logout() {
    const refreshToken = sessionStorage.getItem("tu_tien_refresh_token");
    const revoke = refreshToken
      ? Net.post(API.PATHS.auth.logout, { refreshToken }).catch(() => null)
      : Promise.resolve();
    revoke.finally(() => {
      Net.clearSession();
      S.session.user = null;
      S.player = null;
      S.inventory = [];
      if (typeof ForgeUI !== "undefined") ForgeUI.reset?.();
      if (socket) {
        socket.disconnect();
        socket = null;
      }
      clearInterval(Net._saveTimer);
      location.reload();
    });
  },

  _err(msg) {
    const el = document.getElementById("auth-err");
    el.textContent = msg;
    el.classList.add("show");
  },
  _clearErr() {
    document.getElementById("auth-err").classList.remove("show");
  },

  // Auto-login if token exists
  async tryAutoLogin() {
    if (!authToken) return false;
    try {
      const data = await Net.get(API.PATHS.auth.me);
      if (data?.error || !data?.user?.id) return false;
      S.session.user = { id: data.user.id, username: data.user.username };
      document.getElementById("auth-status").textContent =
        `Chào lại, ${data.user.username}!`;
      await Auth._afterLogin();
      return true;
    } catch {
      return false;
    }
  },
};
