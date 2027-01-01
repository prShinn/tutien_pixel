// ════════════════════════════════════════════════════════════════════════════════════════
// FILE: public/js/inventory.js
// 1. DÙNG ĐỂ LÀM GÌ:
//    - Quản lý túi đồ & trang bị (Inventory & Equipment): Thêm vật phẩm vào túi (stack tối đa 99),
//      sử dụng vật phẩm (đan dược hồi phục, đá tu vi), trang bị vũ khí/giáp/pháp bảo vào ô trang bị,
//      tháo trang bị, và đồng bộ với REST API /api/player/inventory.
// 2. CẤU HÌNH LIÊN QUAN:
//    - CFG.INV_MAX, CFG.SLOTS (weapon, hat, armor, pants, boots, ring, amulet, belt, gem).
//    - Phụ thuộc: State (S), UI, Net.
// 3. XỬ LÝ VẤN ĐỀ NÀO:
//    - Tự động cộng dồn (stackable) vật phẩm trùng ID, tính toán lại thuộc tính nhân vật khi mặc/tháo đồ,
//      hỗ trợ cả cập nhật local và gọi server API.
// ════════════════════════════════════════════════════════════════════════════════════════

const Inventory = {
  selectedIndex: -1,
  add(item) {
    if (!S.inventory) S.inventory = [];
    for (const iv of S.inventory) {
      if (iv && iv.id === item.id && iv.count < 99) {
        iv.count++;
        UI.buildInv();
        UI.update();
        return true;
      }
    }
    const invBase = CFG.INV_BASE || 40;
    const invMax = CFG.INV_MAX || 80;
    const maxSlots = Math.min(invMax, Math.max(invBase, Number(S.player?.inventoryCapacity || invBase)));
    if (S.inventory.length < maxSlots) {
      S.inventory.push({ ...item, count: 1 });
      UI.buildInv();
      UI.update();
      return true;
    }
    UI.log("Túi đồ đầy!", "system");
    return false;
  },

  remove(idx) {
    const iv = S.inventory[idx];
    if (!iv) return;
    iv.count--;
    if (iv.count <= 0) S.inventory.splice(idx, 1);
    UI.buildInv();
    UI.update();
  },

  // Sắp xếp túi theo nhóm/phẩm chất; server ghi lại vị trí ô vào MySQL.
  async sort() {
    if (!authToken) return UI.notify("Hãy đăng nhập BE.", "warning");
    const btn = document.getElementById("inv-sort-btn");
    if (btn?.disabled) return;
    if (btn) btn.disabled = true;
    try {
      const result = await Net.mutate("POST", API.PATHS.player.sortInventory, {});
      if (!result?.player) return UI.notify(result?.error || result?.message || "Không thể sắp xếp túi đồ.", "error");
      Net.applyPlayerSnapshot(result.player, { render: false });
      UI.hideTip();
      UI.selectedInventoryIndex = -1;
      this.selectedIndex = -1;
      UI.buildInv(); UI.update();
      UI.notify(result.result?.moved ? "Đã sắp xếp túi đồ." : "Túi đồ đã gọn gàng.", "success");
    } catch (error) {
      UI.notify(error.message || "Không thể sắp xếp túi đồ.", "error");
    } finally {
      setTimeout(() => { if (btn) btn.disabled = false; }, 800); // chống bấm liên tục ghi DB
    }
  },

  // Tự hồi máu: HP < 50% thì dùng thuốc hồi HP có trong túi qua API thật (cách nhau ≥ 3s để không spam DB).
  // Bật/tắt đồng bộ qua BE/Socket (không lưu localStorage); máy chủ vẫn quyết định lượng hồi.
  AUTO_HEAL_PCT: 0.5,
  _autoHeal: true,
  _autoHealElapsed: 0,
  _autoHealNextAt: 0,
  _autoHealWarnAt: 0,
  _autoHealBusy: false,

  autoHealEnabled() {
    return this._autoHeal !== false;
  },

  setAutoHealEnabled(enabled, { sync = false } = {}) {
    this._autoHeal = Boolean(enabled);
    UI.updateAutoHealToggle?.(this._autoHeal);
    if (sync && typeof Net !== "undefined") Net.syncPreferences?.({ autoHeal: this._autoHeal });
    return this._autoHeal;
  },

  toggleAutoHeal() {
    const next = this.setAutoHealEnabled(!this.autoHealEnabled(), { sync: true });
    UI.notify(next ? `Tự hồi máu đã bật (HP < ${Math.round(this.AUTO_HEAL_PCT * 100)}%).` : "Tự hồi máu đã tắt.", next ? "success" : "info");
  },

  // Chọn viên nhỏ nhất đủ bù lượng HP thiếu; nếu không viên nào đủ thì lấy viên hồi nhiều nhất.
  pickHealPotion(missing) {
    let best = -1, bestHeal = 0;
    S.inventory.forEach((entry, idx) => {
      const item = GameData.itemWithCurrentDetails(entry);
      const heal = Number(item?.healHp) || 0;
      if (heal <= 0 || String(item.type || item.loai || "").toUpperCase() === "EQUIPMENT") return;
      const better = best < 0
        || (heal >= missing ? (bestHeal < missing || heal < bestHeal) : (bestHeal < missing && heal > bestHeal));
      if (better) { best = idx; bestHeal = heal; }
    });
    return best;
  },

  countHealPotions() {
    let total = 0;
    for (const entry of (Array.isArray(S.inventory) ? S.inventory : [])) {
      const item = typeof GameData !== "undefined" ? GameData.itemWithCurrentDetails(entry) : entry;
      if (!item) continue;
      if (Number(item.healHp) > 0 && String(item.type || item.loai || "").toUpperCase() !== "EQUIPMENT") {
        total += Math.max(1, Math.floor(Number(entry.count ?? item.count ?? 1) || 1));
      }
    }
    return total;
  },

  useQuickHeal() {
    const p = S.player;
    if (!p || p.dead) return null;
    const maxHp = Math.max(1, Number(p.maxHp) || 1);
    const hp = Math.max(0, Number(p.hp) || 0);
    if (hp >= maxHp) {
      UI?.notify?.("Sinh lực đã đầy.", "info");
      return null;
    }
    const idx = this.pickHealPotion(maxHp - hp);
    if (idx < 0) {
      UI?.notify?.("Trong túi không còn thuốc hồi HP.", "warning");
      return null;
    }
    return this.use(idx);
  },

  tickAutoHeal(dt) {
    this._autoHealElapsed += Math.max(0, Number(dt) || 0);
    if (this._autoHealElapsed < 250) return;
    this._autoHealElapsed = 0;
    const p = S.player;
    if (!authToken || !p || p.dead || this._autoHealBusy || !this.autoHealEnabled() || Date.now() < this._autoHealNextAt) return;
    const maxHp = Number(p.maxHp) || 0, hp = Number(p.hp) || 0;
    if (!maxHp || hp <= 0 || hp >= maxHp * this.AUTO_HEAL_PCT) return;
    const idx = this.pickHealPotion(maxHp - hp);
    if (idx < 0) {
      if (Date.now() >= this._autoHealWarnAt) {
        this._autoHealWarnAt = Date.now() + 30000;
        UI.notify("Tự hồi máu: trong túi không còn thuốc hồi HP.", "warning");
      }
      return;
    }
    this._autoHealBusy = true;
    this._autoHealNextAt = Date.now() + 3000;
    Promise.resolve(this.use(idx)).catch(() => {}).finally(() => { this._autoHealBusy = false; });
  },

  async use(idx) {
    if (!authToken) return UI.notify("Hãy đăng nhập BE.", "warning");
    const entry = S.inventory[idx];
    const item = authToken ? GameData.itemWithCurrentDetails(entry) : entry;
    if (!item) return;
    if ((item.type || item.loai) === "BREAKTHROUGH_PILL") {
      return UI.notify("Giữ đan trong túi và bấm Đột phá khi đủ tu vi, OVR và tầng cuối. Máy chủ tự tiêu hao 1 viên khi phá đại cảnh giới.", "info");
    }
    if (authToken && (item.type || item.loai) === "EQUIPMENT") {
      const targetSlot = item.slot === "helmet" ? "hat" : (item.slot || "weapon");
      const result = await Net.mutate("POST", API.PATHS.player.equipItem, {
        itemId: item.id || item.itemCode,
        itemCode: item.itemCode || item.id,
        ...(item.isInstance && item.instanceId ? { instanceId: item.instanceId } : {}),
        index: idx,
        slot: targetSlot,
      });
      if (!result?.player) return UI.log(result?.error || "Không thể trang bị vật phẩm.", "system");
      Net.applyPlayerSnapshot(result.player, { render: false });
      UI.hideTip();
      UI.log(`${item.icon || "⚔️"} Đã trang bị ${item.name}`, "loot");
      UI.renderEquipment(true);
      UI.buildInv();
      UI.update();
      if (typeof Sound !== "undefined") Sound.play("click");
      void Net.command("world.resync");
      return;
    }
    // Linh thạch: dùng một lần là hấp thụ cả chồng (không phải bấm từng viên).
    if (authToken && Cultivation.isStone(entry) && !Cultivation._absorbPending) {
      Cultivation._absorbPending = true;
      try {
        const absorbed = await Cultivation.absorbStack(entry);
        UI.notify(`Hấp thu ${absorbed.count} viên ${absorbed.name} → Tu vi +${absorbed.amount.toLocaleString("vi-VN")}`, "success");
        if (typeof Sound !== "undefined") Sound.play("item");
      } catch (error) {
        UI.notify(error.message || "Không thể hấp thụ tu vi.", "error");
      } finally {
        Cultivation._absorbPending = false;
        UI.buildInv();
        UI.update();
      }
      return;
    }
    if (authToken) {
      const result = await Net.mutate("POST", API.PATHS.player.useItem, {
        itemId: item.id || item.itemCode,
        itemCode: item.itemCode || item.id,
        index: idx,
      });
      if (!result?.player) return UI.log(result?.error || "Không thể sử dụng vật phẩm.", "system");
      Net.applyPlayerSnapshot(result.player, { render: false });
      UI.hideTip();
      const effectRes = result.result || {};
      if (effectRes.type === "inventory_expanded") {
        UI.log(`🎒 Mở rộng túi đồ: +${effectRes.addedSlots} ô (${effectRes.inventoryCapacity}/80 ô).`, "loot");
      } else if (effectRes.type === "stats_reset") {
        UI.log(`📜 Đã hoàn trả ${effectRes.refundedPoints} điểm tiềm năng về quỹ chưa phân bổ.`, "loot");
      } else if (effectRes.type === "xu_exchanged") {
        UI.log(`🪙 Quy đổi thành công: +${effectRes.xuAdded} Xu.`, "loot");
      } else {
        UI.log(`${item.icon || "✦"} Đã sử dụng ${item.name}`, "system");
      }
      if (typeof Sound !== "undefined") Sound.play("item");
      UI.renderEquipment(true);
      UI.buildInv();
      UI.update();
      if (typeof Sound !== "undefined") Sound.play("click");
      void Net.command("world.resync");
      return;
    }
    if (item.type === "LINDAN") {
      Cultivation.absorbLinDan(idx);
      return;
    }
    if (item.type === "STONE" || item.type === "ELEMSTONE") {
      Cultivation.absorbStone();
      return;
    }
    if (item.type === "CONSUME") {
      const p = S.player;
      if (item.healHp) {
        p.hp = Math.min(p.maxHp, p.hp + item.healHp);
        UI.log(`Dùng ${item.icon} → Hồi ${item.healHp} HP`, "system");
      }
      if (item.healMp) {
        p.mp = Math.min(p.maxMp, p.mp + item.healMp);
        UI.log(`Dùng ${item.icon} → Hồi ${item.healMp} MP`, "system");
      }
      if (item.statBoost) {
        const ss = ["str", "agi", "vit", "ene"];
        const s = ss[randInt(0, 3)];
        S.player.stats[s] += item.statBoost;
        UI.log(`Dùng ${item.icon} → +${item.statBoost} ${s.toUpperCase()}`, "level");
      }
      Inventory.remove(idx);
      UI.update();
    } else
      UI.log(`${item.icon} ${item.name}: ${item.desc || ""}`, "system");
  },

  async unequip(item, slotKey) {
    if (!item || !authToken) return UI.log("Chưa kết nối máy chủ.", "system");
    const slotMap = { weapon: "weapon", helmet: "hat", armor: "armor", gloves: "gloves", pants: "pants", boots: "boots", ring: "ring", amulet: "amulet", belt: "belt", gem: "gem", mount: "mount" };
    const result = await Net.mutate("POST", API.PATHS.player.unequipItem, { slot: slotMap[slotKey] || slotKey });
    if (!result?.player) return UI.log(result?.error || "Không thể tháo trang bị.", "system");
    Net.applyPlayerSnapshot(result.player, { render: false });
    UI.hideTip();
    UI.log(`Đã tháo ${item.name || "trang bị"} vào túi đồ.`, "loot");
    if (typeof Sound !== "undefined") Sound.play("click");
    UI.buildInv(); UI.renderEquipment(true); UI.update();
    void Net.command("world.resync");
  },
};
