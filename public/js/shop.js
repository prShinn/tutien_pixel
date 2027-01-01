// ════════════════════════════════════════════════════════════════════════════════════════
// FILE: public/js/shop.js
// 1. DÙNG ĐỂ LÀM GÌ:
//    - Quản lý cửa hàng NPC & hội thoại (Shop, Dialog & Chest UI): Hiển thị modal mua/bán
//      vật phẩm bằng Xu, hội thoại NPC hướng dẫn tân thủ, và mở rương kho báu trên bản đồ.
// 2. CẤU HÌNH LIÊN QUAN:
//    - CFG.SHOP_ITEMS, CFG.INV_MAX.
//    - Phụ thuộc: State (S), UI, Net, Inventory.
// 3. XỬ LÝ VẤN ĐỀ NÀO:
//    - Kiểm tra số lượng Xu và stack trước khi mua/bán; gọi mutation API có quantity
//      (/api/player/shop/buy, /api/player/shop/sell) hoặc xử lý local khi offline.
// ════════════════════════════════════════════════════════════════════════════════════════

const Shop = {
  _currentNpc: null,
  _activeCategory: "ALL",

  normalizeCategory(rawCategory, npc = null) {
    const val = String(rawCategory || npc?.shopCategory || "").trim().toUpperCase();
    if (["EQUIPMENT", "ALCHEMY", "ALL"].includes(val)) return val;
    const role = String(npc?.role || "").trim().toLowerCase();
    if (role === "blacksmith") return "EQUIPMENT";
    if (role === "alchemist") return "ALCHEMY";
    return "ALL";
  },

  matchesCategory(item, category = this._activeCategory) {
    if (!item || !category || category === "ALL") return true;
    const explicit = String(item.shopCategory || "").trim().toUpperCase();
    if (explicit) return explicit === category || explicit === "ALL";
    const type = String(item.type || item.loai || "").toUpperCase();
    if (category === "EQUIPMENT") return type === "EQUIPMENT";
    if (category === "ALCHEMY") {
      return ["POTION", "CONSUME", "MATERIAL", "MAT", "STONE", "ELEMSTONE", "LINDAN", "BREAKTHROUGH_PILL"].includes(type);
    }
    return true;
  },

  setCategory(category) {
    this._activeCategory = this.normalizeCategory(category, this._currentNpc);
    this.render();
  },

  open(npc) {
    this._currentNpc = npc || null;
    this._activeCategory = this.normalizeCategory(npc?.shopCategory, npc);
    const titleEl = document.getElementById("shop-title");
    if (titleEl) titleEl.textContent = `Cửa hàng · ${npc?.name || "Thương Nhân"}`;
    const greetEl = document.getElementById("shop-greeting");
    if (greetEl) {
      greetEl.textContent = npc?.dialog || "";
      greetEl.hidden = !npc?.dialog;
    }
    this.render();
    const modal = document.getElementById("shop-modal");
    if (modal) {
      if (!modal._backdropBound && typeof modal.addEventListener === "function") {
        modal._backdropBound = true;
        modal.addEventListener("click", (event) => {
          if (event.target === modal) Shop.close();
        });
      }
      modal.classList.add("open");
    }
  },

  // Nhiệm vụ ẩn không có dấu báo nên NPC bán hàng luôn có lối vào hội thoại nhiệm vụ.
  openQuests() {
    const npc = this._currentNpc;
    if (!npc) return;
    this.close();
    DialogUI.open(npc);
  },

  close() {
    document.getElementById("shop-modal")?.classList.remove("open");
  },

  quantityControl(max = 99) {
    const label = document.createElement("label");
    label.className = "shop-qty";
    label.append(document.createTextNode("SL"));
    const input = document.createElement("input");
    input.className = "shop-quantity";
    input.type = "number";
    input.min = "1";
    input.max = String(max);
    input.step = "1";
    input.value = "1";
    input.inputMode = "numeric";
    input.setAttribute("aria-label", `Số lượng, tối đa ${max}`);
    label.appendChild(input);
    return input;
  },

  readQuantity(input, max = 99) {
    const quantity = Number(input?.value);
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > max) {
      UI.notify(`Số lượng phải từ 1 đến ${max}.`, "warning");
      input?.focus();
      return null;
    }
    return quantity;
  },

  render() {
    const xuEl = document.getElementById("shop-xu");
    if (xuEl) xuEl.textContent = Math.floor(Number(S.player?.xu || 0)).toLocaleString("vi-VN");

    const modal = document.getElementById("shop-modal");
    modal?.querySelectorAll("[data-shop-cat]").forEach((btn) => {
      const active = btn.dataset.shopCat === this._activeCategory;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", String(active));
    });
    // Lò Rèn và Lò Luyện Đan chỉ mở được qua NPC chuyên trách ở thành.
    const role = String(this._currentNpc?.role || "").toLowerCase();
    const forgeBtn = document.getElementById("shop-forge-shortcut");
    if (forgeBtn) forgeBtn.hidden = role !== "blacksmith";
    const furnaceBtn = document.getElementById("shop-alchemy-shortcut");
    if (furnaceBtn) furnaceBtn.hidden = role !== "alchemist";

    // ── Cột MUA ──
    const buy = document.getElementById("shop-buy-list");
    if (!buy) return;
    buy.innerHTML = '<div class="shop-col-head">MUA VẬT PHẨM</div>';
    let buyCount = 0;
    for (const id of CFG.SHOP_SELL || []) {
      const item = CFG.ITEMS[id];
      // Búa/chùy đã ngừng sử dụng (BE gắn `retired`): không bày bán.
      if (!item || !item.giaMua || item.currency === "LINH_THACH" || item.retired) continue;
      if (!this.matchesCategory(item, this._activeCategory)) continue;
      buyCount += 1;
      const div = document.createElement("div");
      div.className = "shop-item";
      const icon = UI.createPixelIcon(item, "", "si-emoji");
      if (typeof ItemFX !== "undefined") ItemFX.decorateSlotElement(icon, item);
      const info = document.createElement("div");
      info.className = "si-info";
      const name = document.createElement("div");
      name.className = "si-name";
      const rarityMeta = typeof ItemFX !== "undefined" ? ItemFX.RARITY_META[item.rarity] : null;
      if (rarityMeta && item.rarity && item.rarity !== "NORMAL") name.style.color = rarityMeta.color;
      name.textContent = item.qualityLabel ? `${item.name || id} (${item.qualityLabel})` : (item.name || id);
      const desc = document.createElement("div");
      desc.className = "si-desc";
      desc.textContent = item.desc || "";
      info.append(name, desc);
      const effects = document.createElement("div");
      effects.className = "si-effects";
      effects.textContent = UI.itemEffectSummary(item);
      if (effects.textContent) info.appendChild(effects);
      div.onmouseenter = (event) => UI.showTip(item, event);
      div.onmousemove = (event) => UI.moveTip(event);
      div.onmouseleave = () => UI.hideTip();
      const price = document.createElement("span");
      price.className = "si-price";
      price.textContent = `${item.giaMua} xu`;
      div.append(icon, info, price);
      const quantity = this.quantityControl(99);
      div.appendChild(quantity.parentElement);
      const btn = document.createElement("button");
      btn.className = "sbtn";
      btn.textContent = "Mua";
      btn.onclick = async () => {
        const amount = Shop.readQuantity(quantity, 99);
        if (amount == null) return;
        btn.disabled = true;
        try { await Shop.buy(id, amount); } finally { btn.disabled = false; }
      };
      div.appendChild(btn);
      buy.appendChild(div);
    }
    if (!buyCount) {
      const emptyBuy = document.createElement("div");
      emptyBuy.className = "shop-empty";
      emptyBuy.textContent = "Chưa có vật phẩm thuộc danh mục này.";
      buy.appendChild(emptyBuy);
    }

    // ── Cột BÁN ──
    const sell = document.getElementById("shop-sell-list");
    if (!sell) return;
    sell.innerHTML = '<div class="shop-col-head">BÁN VẬT PHẨM</div>';
    // Bán nhiều: tick chọn từng dòng (mặc định bán cả chồng, chỉnh được SL) rồi bấm "Bán đã chọn".
    const picks = this._sellPicks || (this._sellPicks = new Map());
    const liveKeys = new Set(S.inventory.map((entry) => String(entry.instanceId || entry.itemCode || entry.id)));
    for (const key of [...picks.keys()]) if (!liveKeys.has(key)) picks.delete(key);
    const bulkBar = document.createElement("div");
    bulkBar.className = "shop-bulk-bar";
    const allLabel = document.createElement("label");
    const allBox = document.createElement("input");
    allBox.type = "checkbox";
    allLabel.append(allBox, document.createTextNode(" Chọn hết"));
    const bulkBtn = document.createElement("button");
    bulkBtn.type = "button";
    bulkBtn.className = "sbtn ssell";
    bulkBar.append(allLabel, bulkBtn);
    sell.appendChild(bulkBar);
    const rowControls = [];
    const refreshBulk = () => {
      let lines = 0, xu = 0;
      for (const row of rowControls) {
        if (!row.box.checked) continue;
        lines += 1;
        xu += row.unitPrice * Math.max(0, Math.min(row.max, Number(row.quantity.value) || 0));
      }
      bulkBtn.disabled = lines === 0;
      bulkBtn.textContent = lines ? `Bán đã chọn (${lines}) · +${xu.toLocaleString("vi-VN")} xu` : "Bán đã chọn";
      allBox.checked = rowControls.length > 0 && lines === rowControls.length;
    };
    allBox.onchange = () => {
      for (const row of rowControls) {
        row.box.checked = allBox.checked;
        if (allBox.checked) { picks.set(row.key, true); row.quantity.value = String(row.max); } else picks.delete(row.key);
      }
      refreshBulk();
    };
    bulkBtn.onclick = async () => {
      const chosen = rowControls.filter((row) => row.box.checked);
      const items = [];
      for (const row of chosen) {
        const amount = Shop.readQuantity(row.quantity, row.max);
        if (amount == null) return;
        items.push({ itemCode: row.itemCode, quantity: amount, ...(row.instanceId ? { instanceId: row.instanceId } : {}) });
      }
      if (!items.length) return;
      if (items.length > 25) return UI.notify("Mỗi lần bán tối đa 25 dòng vật phẩm.", "warning");
      bulkBtn.disabled = true;
      try {
        const accepted = await UI.askConfirm({
          title: "Xác nhận bán",
          message: `Bán ${items.length} dòng vật phẩm đã chọn? Thao tác không hoàn tác.`,
          confirmText: "Bán",
          danger: true,
        });
        if (accepted) await Shop.sellMany(items);
      } finally { bulkBtn.disabled = false; }
    };
    if (!S.inventory.length) {
      const empty = document.createElement("div");
      empty.className = "shop-empty";
      empty.textContent = "Túi đồ trống";
      sell.appendChild(empty);
    }
    let sellableCount = 0;
    S.inventory.forEach((entry, idx) => {
      const item = GameData.itemWithCurrentDetails(entry);
      if (!item || item.currency === "LINH_THACH" || !(Number(item.giaBan) > 0)) return;
      sellableCount += 1;
      const div = document.createElement("div");
      div.className = "shop-item";
      const icon = UI.createPixelIcon(item, "", "si-emoji");
      if (typeof ItemFX !== "undefined") ItemFX.decorateSlotElement(icon, item);
      const info = document.createElement("div");
      info.className = "si-info";
      const name = document.createElement("div");
      name.className = "si-name";
      const rarityMeta = typeof ItemFX !== "undefined" ? ItemFX.RARITY_META[item.rarity] : null;
      if (rarityMeta && item.rarity && item.rarity !== "NORMAL") name.style.color = rarityMeta.color;
      const enhTag = Number(item.enhanceLevel || 0) > 0 ? ` +${Number(item.enhanceLevel)}` : "";
      name.textContent = `${item.name || item.id}${enhTag} x${item.count || 1}`;
      info.appendChild(name);
      const effects = document.createElement("div");
      effects.className = "si-effects";
      effects.textContent = UI.itemEffectSummary(item);
      if (effects.textContent) info.appendChild(effects);
      div.onmouseenter = (event) => UI.showTip(item, event);
      div.onmousemove = (event) => UI.moveTip(event);
      div.onmouseleave = () => UI.hideTip();
      const price = document.createElement("span");
      price.className = "si-sell";
      const isEqSell = String(item.type || item.loai || "").toUpperCase() === "EQUIPMENT";
      const unitSellPrice = isEqSell && typeof GAME_BALANCE?.calcEquipmentSellPrice === "function"
        ? GAME_BALANCE.calcEquipmentSellPrice(item.giaBan || 0, item.enhanceLevel || 0, item.rarity || "NORMAL")
        : (Number(item.giaBan) || 0);
      price.textContent = `${unitSellPrice} xu/cái`;
      div.append(icon, info, price);
      const quantity = this.quantityControl(Math.max(1, Number(item.count || 1)));
      div.appendChild(quantity.parentElement);
      const rowKey = String(entry.instanceId || entry.itemCode || entry.id);
      const pick = document.createElement("input");
      pick.type = "checkbox";
      pick.className = "shop-pick";
      pick.setAttribute("aria-label", `Chọn bán ${item.name || item.id}`);
      pick.checked = picks.has(rowKey);
      if (pick.checked) quantity.value = String(Math.max(1, Number(item.count || 1)));
      const row = { key: rowKey, box: pick, quantity, max: Math.max(1, Number(item.count || 1)), unitPrice: unitSellPrice,
        itemCode: item.itemCode || item.id, instanceId: item.isInstance && item.instanceId ? item.instanceId : null };
      rowControls.push(row);
      pick.onchange = () => {
        if (pick.checked) { picks.set(rowKey, true); quantity.value = String(row.max); } else picks.delete(rowKey);
        refreshBulk();
      };
      quantity.addEventListener("input", refreshBulk);
      div.prepend(pick);
      const btn = document.createElement("button");
      btn.className = "sbtn ssell";
      btn.textContent = "Bán";
      btn.onclick = async () => {
        const amount = Shop.readQuantity(quantity, Math.max(1, Number(item.count || 1)));
        if (amount == null) return;
        btn.disabled = true;
        try { await Shop.sell(idx, amount); } finally { btn.disabled = false; }
      };
      div.appendChild(btn);
      sell.appendChild(div);
    });
    refreshBulk();
    bulkBar.hidden = sellableCount === 0;
    if (S.inventory.length && !sellableCount) {
      const empty = document.createElement("div");
      empty.className = "shop-empty";
      empty.textContent = "Không có vật phẩm nào có thể bán lại.";
      sell.appendChild(empty);
    }
  },

  async buy(id, quantity = 1) {
    if (!authToken) return UI.notify("Hãy đăng nhập BE.", "warning");
    const item = CFG.ITEMS[id];
    if (!item) return;
    const amount = Number(quantity);
    if (!Number.isSafeInteger(amount) || amount < 1 || amount > 99) return UI.notify("Số lượng mua phải từ 1 đến 99.", "warning");
    if (authToken) {
      try {
        const result = await Net.mutate("POST", API.PATHS.player.buy, { itemCode: id, quantity: amount });
        if (!result?.player) return UI.notify(result?.error || result?.message || "Không thể mua vật phẩm.", "error");
        Net.applyPlayerSnapshot(result.player, { render: false });
        if (typeof Sound !== "undefined") Sound.play("buy");
        UI.log(`Mua: ${item.icon || "📦"} ${item.name} x${amount} (-${result.result?.price ?? item.giaMua * amount} xu)`, "loot");
        UI.notify(`Đã mua ${item.name} x${amount}.`, "success");
        UI.buildInv(); UI.update(); this.render();
      } catch (error) {
        UI.notify(error.message || "Không thể mua vật phẩm.", "error");
      }
      return;
    }
    const unitPrice = Math.max(0, Number(item.giaMua) || 0);
    const totalPrice = unitPrice * amount;
    if (S.player.xu < totalPrice) {
      UI.log("Không đủ xu!", "system");
      return;
    }
    const stack = S.inventory.find((entry) => String(entry.itemCode || entry.id) === String(item.id));
    if (stack && Number(stack.count || 1) + amount > 99) return UI.log("Số lượng vượt giới hạn một chồng đồ.", "system");
    const invBase = CFG.INV_BASE || 40;
    const invMax = CFG.INV_MAX || 80;
    const maxSlots = Math.min(invMax, Math.max(invBase, Number(S.player?.inventoryCapacity || invBase)));
    if (!stack && S.inventory.length >= maxSlots) return UI.log("Túi đồ đầy!", "system");
    S.player.xu -= totalPrice;
    if (stack) stack.count = Number(stack.count || 1) + amount;
    else S.inventory.push({ ...item, count: amount });
    UI.log(`Mua: ${item.icon} ${item.name} x${amount} (-${totalPrice} xu)`, "loot");
    UI.buildInv(); UI.update();
    this.render();
  },

  // ── Khay bán nhanh trong Hành Trang: kéo thả (hoặc bấm) vật phẩm vào khung rồi bán cả khung ──
  TRAY_SIZE: 24, // không vượt giới hạn 25 dòng/lần của BE
  _tray: [],
  trayOpen: false,

  trayKey(entry) {
    return String(entry?.instanceId || entry?.itemCode || entry?.id || "");
  },

  // Thông tin bán của một ô túi đồ; null nếu vật phẩm không bán được.
  sellInfo(entry) {
    const item = entry && GameData.itemWithCurrentDetails(entry);
    if (!item || item.currency === "LINH_THACH" || !(Number(item.giaBan) > 0)) return null;
    const isEquipment = String(item.type || item.loai || "").toUpperCase() === "EQUIPMENT";
    const unitPrice = isEquipment && typeof GAME_BALANCE?.calcEquipmentSellPrice === "function"
      ? GAME_BALANCE.calcEquipmentSellPrice(item.giaBan || 0, item.enhanceLevel || 0, item.rarity || "NORMAL")
      : Number(item.giaBan) || 0;
    const quantity = Math.max(1, Number(item.count || 1));
    // "Đồ thường": trang bị phẩm Thường, chưa cường hóa, không May Mắn, không dòng phụ.
    const isJunk = isEquipment && String(item.rarity || "NORMAL").toUpperCase() === "NORMAL"
      && !(Number(item.enhanceLevel || 0) > 0) && !item.hasLuck && !item.exlOptions?.length;
    return {
      key: this.trayKey(entry), item, quantity, xu: unitPrice * quantity, isJunk,
      line: {
        itemCode: item.itemCode || item.id,
        quantity,
        ...(entry.isInstance && entry.instanceId ? { instanceId: entry.instanceId } : {}),
      },
    };
  },

  // Dòng đang nằm trong khay, đã bỏ những món không còn trong túi.
  trayRows() {
    const byKey = new Map(S.inventory.map((entry) => [this.trayKey(entry), entry]));
    const rows = this._tray.map((key) => this.sellInfo(byKey.get(key))).filter(Boolean);
    this._tray = rows.map((row) => row.key);
    return rows;
  },

  toggleQuickSell(open = !this.trayOpen) {
    if (this._quickSelling) return;
    this.trayOpen = Boolean(open);
    this._tray = [];
    UI.hideTip();
    UI.buildInv();
  },

  addToTray(index, { silent = false } = {}) {
    if (!this.trayOpen || this._quickSelling) return false;
    const info = this.sellInfo(S.inventory[index]);
    if (!info) {
      if (!silent) UI.notify("Vật phẩm này không thể bán.", "warning");
      return false;
    }
    if (this._tray.includes(info.key)) return false;
    if (this._tray.length >= this.TRAY_SIZE) {
      if (!silent) UI.notify(`Khung bán đã đầy (${this.TRAY_SIZE} ô).`, "warning");
      return false;
    }
    this._tray.push(info.key);
    if (!silent) UI.buildInv();
    return true;
  },

  removeFromTray(key) {
    if (this._quickSelling) return;
    this._tray = this._tray.filter((entry) => entry !== key);
    UI.hideTip();
    UI.buildInv();
  },

  addJunkToTray() {
    let added = 0;
    S.inventory.forEach((entry, index) => {
      if (this.sellInfo(entry)?.isJunk && this.addToTray(index, { silent: true })) added += 1;
    });
    if (!added) UI.notify("Không còn trang bị thường nào để thêm.", "warning");
    UI.buildInv();
  },

  // Gắn hành vi cho một ô túi đồ khi khay đang mở: kéo hoặc bấm để bỏ vào khung.
  bindTraySource(element, index) {
    if (this._tray.includes(this.trayKey(S.inventory[index]))) element.classList.add("in-sell-tray");
    element.draggable = true;
    element.ondragstart = (event) => {
      UI.hideTip();
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("text/plain", `inv:${index}`);
    };
    element.onclick = () => { UI.hideTip(); this.addToTray(index); };
    element.ondblclick = null; // đang bán thì nhấp đúp không được trang bị/dùng nhầm
  },

  bindTrayDropZones() {
    if (this._trayBound) return;
    const panel = document.getElementById("quick-sell-panel");
    const bag = document.getElementById("inv-grid");
    if (!panel || !bag) return;
    this._trayBound = true;
    const payload = (event) => String(event.dataTransfer?.getData("text/plain") || "");
    panel.addEventListener("dragover", (event) => { event.preventDefault(); panel.classList.add("drag-over"); });
    panel.addEventListener("dragleave", (event) => { if (!panel.contains(event.relatedTarget)) panel.classList.remove("drag-over"); });
    panel.addEventListener("drop", (event) => {
      event.preventDefault();
      panel.classList.remove("drag-over");
      const match = payload(event).match(/^inv:(\d+)$/);
      if (match) this.addToTray(Number(match[1]));
    });
    // Kéo ngược từ khung về túi để lấy ra.
    bag.addEventListener("dragover", (event) => { if (this.trayOpen) event.preventDefault(); });
    bag.addEventListener("drop", (event) => {
      if (!this.trayOpen) return;
      event.preventDefault();
      const data = payload(event);
      if (data.startsWith("tray:")) this.removeFromTray(data.slice(5));
    });
  },

  renderTray() {
    const panel = document.getElementById("quick-sell-panel");
    const grid = document.getElementById("quick-sell-grid");
    if (!panel || !grid) return;
    this.bindTrayDropZones();
    panel.hidden = !this.trayOpen;
    document.getElementById("inv-quicksell-btn")?.classList.toggle("active", this.trayOpen);
    if (!this.trayOpen) return;
    const rows = this.trayRows();
    const cells = Array.from({ length: this.TRAY_SIZE }, (_, slot) => {
      const row = rows[slot];
      const cell = document.createElement("div");
      cell.className = row ? "isl" : "isl empty";
      if (!row) return cell;
      const icon = UI.createPixelIcon(row.item, "", "inventory-pixel-icon");
      const count = document.createElement("span");
      count.className = "icnt";
      count.textContent = `x${row.quantity}`;
      cell.replaceChildren(icon, count);
      if (typeof ItemFX !== "undefined") ItemFX.decorateSlotElement(cell, row.item);
      cell.draggable = true;
      cell.ondragstart = (event) => {
        UI.hideTip();
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", `tray:${row.key}`);
      };
      cell.onclick = () => this.removeFromTray(row.key);
      cell.onmouseenter = (event) => UI.showTip(row.item, event);
      cell.onmousemove = (event) => UI.moveTip(event);
      cell.onmouseleave = () => UI.hideTip();
      return cell;
    });
    grid.replaceChildren(...cells);
    const total = rows.reduce((sum, row) => sum + row.xu, 0);
    const summary = document.getElementById("quick-sell-total");
    if (summary) summary.textContent = rows.length
      ? `${rows.length} ô · +${total.toLocaleString("vi-VN")} xu`
      : "Kéo vật phẩm từ túi thả vào đây";
    const sellButton = document.getElementById("quick-sell-confirm");
    if (sellButton) sellButton.disabled = !rows.length || Boolean(this._quickSelling);
  },

  async sellTray() {
    if (this._quickSelling) return;
    const rows = this.trayRows();
    if (!rows.length) return;
    const total = rows.reduce((sum, row) => sum + row.xu, 0);
    this._quickSelling = true; // khóa ngay để không mở hai hộp thoại hoặc đổi khung khi đang chờ xác nhận
    this.renderTray();
    const accepted = await UI.askConfirm({
      title: "Xác nhận bán",
      message: `Bán ${rows.length} ô trong khung? Thao tác không hoàn tác.`,
      rows: rows.map((row) => ({ label: `${row.item.name || row.item.id} x${row.quantity}`, value: `+${row.xu.toLocaleString("vi-VN")} xu` })),
      total: `Nhận khoảng +${total.toLocaleString("vi-VN")} xu`,
      confirmText: "Bán",
      danger: true,
    });
    if (!accepted) {
      this._quickSelling = false;
      this.renderTray();
      return;
    }
    this._quickSelling = true;
    this.renderTray();
    try {
      await this.sellMany(rows.map((row) => row.line)); // bán xong, món không còn trong túi tự rời khung
    } finally {
      this._quickSelling = false;
      this.renderTray();
    }
  },

  // Bán hàng loạt: server xử lý trong một transaction (thiếu món nào thì không bán món nào).
  async sellMany(items) {
    if (!authToken) return UI.notify("Hãy đăng nhập BE.", "warning");
    try {
      const result = await Net.mutate("POST", API.PATHS.player.sellBatch, { items });
      if (!result?.player) return UI.notify(result?.error || result?.message || "Không thể bán vật phẩm.", "error");
      Net.applyPlayerSnapshot(result.player, { render: false });
      this._sellPicks?.clear();
      if (typeof Sound !== "undefined") Sound.play("coin");
      const qty = result.result?.quantity || 0, xu = result.result?.price || 0;
      UI.log(`Bán ${items.length} dòng (${qty} vật phẩm): +${xu} xu`, "loot");
      UI.notify(`Đã bán ${qty} vật phẩm (+${xu} xu).`, "success");
      UI.buildInv(); UI.update(); this.render();
    } catch (error) {
      UI.notify(error.message || "Không thể bán vật phẩm.", "error");
    }
  },

  async sell(idx, quantity = 1) {
    if (!authToken) return UI.notify("Hãy đăng nhập BE.", "warning");
    const item = S.inventory[idx];
    if (!item) return;
    const amount = Number(quantity);
    const available = Math.max(1, Number(item.count || 1));
    if (!Number.isSafeInteger(amount) || amount < 1 || amount > available) return UI.notify(`Số lượng bán phải từ 1 đến ${available}.`, "warning");
    if (authToken) {
      try {
        const result = await Net.mutate("POST", API.PATHS.player.sell, {
          itemCode: item.itemCode || item.id,
          ...(item.isInstance && item.instanceId ? { instanceId: item.instanceId } : {}),
          quantity: amount,
        });
        if (!result?.player) return UI.notify(result?.error || result?.message || "Không thể bán vật phẩm.", "error");
        Net.applyPlayerSnapshot(result.player, { render: false });
        if (typeof Sound !== "undefined") Sound.play("coin");
        UI.log(`Bán: ${item.name} x${amount} (+${result.result?.price || 0} xu)`, "loot");
        UI.notify(`Đã bán ${item.name} x${amount} (+${result.result?.price || 0} xu).`, "success");
        UI.buildInv(); UI.update(); this.render();
      } catch (error) {
        UI.notify(error.message || "Không thể bán vật phẩm.", "error");
      }
      return;
    }
    const unitPrice = Math.max(0, Number(item.giaBan) || 0);
    if (unitPrice <= 0) return UI.log("Vật phẩm này không thể bán.", "system");
    const totalPrice = unitPrice * amount;
    S.player.xu += totalPrice;
    item.count = available - amount;
    if (item.count <= 0) S.inventory.splice(idx, 1);
    UI.log(`Bán: ${item.name} x${amount} (+${totalPrice} xu)`, "loot");
    UI.buildInv(); UI.update();
    this.render();
  },
};

const DialogUI = {
  open(npc) {
    document.getElementById("dialog-npc-n").textContent = String(npc?.name || "");
    document.getElementById("dialog-text").textContent = String(npc?.dialog || "");
    document.getElementById("dialog-modal").classList.add("open");
    if (typeof QuestUI !== "undefined") {
      if (npc?.id) void QuestUI.talk(npc.id);
      else QuestUI.endTalk();
    }
  },
  close() {
    document.getElementById("dialog-modal").classList.remove("open");
    if (typeof QuestUI !== "undefined") QuestUI.endTalk();
  },
};

const Chest = {
  open(npc) {
    if (npc.used) {
      UI.log("Rương đã trống.", "system");
      return;
    }
    npc.used = true;
    UI.log("🎁 Mở Rương Kho Báu!", "level");
    // Phần thưởng ngẫu nhiên từ CFG.ITEMS nếu có
    const _add = (id, count) => {
      const it = CFG.ITEMS[id];
      if (!it) return;
      for (let i = 0; i < count; i++) Inventory.add(it);
      UI.log(`  + ${it.icon} ${it.name} x${count}`, "loot");
    };
    // Thử dùng key chuẩn; nếu không tồn tại trong ITEMS thì skip
    _add("slo", randInt(2, 4));
    _add("smi", randInt(1, 2));
    _add("hpd", randInt(1, 3));
    _add("mpd", randInt(1, 2));
    const xu = randInt(50, 150);
    S.player.xu += xu;
    UI.log(`  + 💰 ${xu} Xu`, "loot");
  },
};
