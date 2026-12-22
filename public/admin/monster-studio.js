"use strict";

function mountMonsterStudio(options, maybeSaveMonster) {
  const form = options?.form || options;
  const saveMonster = typeof options?.saveMonster === "function" ? options.saveMonster : maybeSaveMonster;
  const saveLootTable = typeof options?.saveLootTable === "function" ? options.saveLootTable : null;
  const openMonsters = typeof options?.openMonsters === "function" ? options.openMonsters : null;

  const fields = form.elements;
  const status = form.querySelector("[data-monster-status]");
  const download = form.querySelector("[data-monster-download]");
  const mapLink = form.querySelector("[data-monster-map]");
  const save = form.querySelector("[type=submit]");
  const modeBanner = form.querySelector("#monster-studio-mode-banner");
  const modeLabel = form.querySelector("#monster-studio-mode-label");
  const resetModeBtn = form.querySelector("#monster-studio-new-mode");
  const listBtn = form.querySelector("#monster-studio-list");

  let customCode = false;
  let img = "";
  let saving = false;
  let savedCode = "";
  let editingId = null;
  let editingRecord = null;

  const value = (key) => fields.namedItem(key)?.value ?? "";
  const number = (key) => Number(value(key) || 0);

  const updateButton = () => {
    const code = value("code").trim();
    save.disabled = saving || (!img && !editingId) || !code || (savedCode === code && !editingId);
    save.textContent = editingId ? "Lưu thay đổi quái vật" : "Lưu vào ngân hàng quái";
    if (modeBanner) modeBanner.hidden = !editingId;
    if (modeLabel && editingId) {
      modeLabel.textContent = `Đang chỉnh sửa: ${editingRecord?.name || editingId}`;
    }
  };

  const ocrSuggestionEl = form.querySelector("[data-ocr-suggestion]");
  const imageControl = ItemStudio.mountImage(form, {
    pngOnly: false,
    monsterStyle: true,
    onChange(url) {
      img = url;
      if (download) {
        download.hidden = !img;
        if (img) download.href = img;
        else download.removeAttribute("href");
      }
      updateButton();
    },
  });

  // Drag & drop + preview backdrop controls + smart presets for Monster Studio UX.
  const dropZone = form.querySelector("[data-monster-dropzone]");
  const previewStage = form.querySelector(".monster-studio-preview");
  const bgModeSelect = fields.namedItem("monsterBgMode");
  const presetSelect = fields.namedItem("monsterPixelPreset");

  function syncPreviewBg() {
    if (!previewStage || !previewStage.classList) return;
    const mode = bgModeSelect?.value || "meadow";
    previewStage.classList.toggle("bg-meadow", mode === "meadow");
    previewStage.classList.toggle("bg-dark", mode === "dark");
    previewStage.classList.toggle("bg-checker", mode === "checker");
  }
  syncPreviewBg();
  bgModeSelect?.addEventListener("change", syncPreviewBg);

  const presets = {
    sharp_boss: { monsterArtStyle: "detail", colors: "32", faceBoost: true, focusSubject: true, removeBg: true, removeHoles: true, bgTolerance: "46", sharpness: "1.45", monsterAuraFx: "auto", outline: true },
    balanced: { monsterArtStyle: "detail", colors: "32", faceBoost: true, focusSubject: true, removeBg: true, removeHoles: true, bgTolerance: "44", sharpness: "1.3", monsterAuraFx: "auto", outline: true },
    aura_full: { monsterArtStyle: "detail", colors: "48", faceBoost: true, focusSubject: false, removeBg: true, removeHoles: true, bgTolerance: "38", sharpness: "1.3", monsterAuraFx: "auto", outline: true },
    retro_16: { monsterArtStyle: "pixel_block", colors: "16", faceBoost: true, focusSubject: true, removeBg: true, removeHoles: true, bgTolerance: "48", sharpness: "1.5", monsterAuraFx: "auto", outline: true },
  };
  presetSelect?.addEventListener("change", () => {
    const cfg = presets[presetSelect.value];
    if (!cfg) return;
    for (const [k, v] of Object.entries(cfg)) setField(k, v);
    fields.namedItem("colors")?.dispatchEvent?.(new Event("change"));
  });

  if (dropZone && typeof dropZone.addEventListener === "function") {
    const setDrag = (active) => dropZone.classList?.toggle("is-dragover", active);
    dropZone.addEventListener("dragover", (event) => {
      event.preventDefault();
      setDrag(true);
    });
    dropZone.addEventListener("dragleave", () => setDrag(false));
    dropZone.addEventListener("drop", (event) => {
      event.preventDefault();
      setDrag(false);
      const file = event.dataTransfer?.files?.[0];
      if (file && typeof imageControl.loadFile === "function") {
        void imageControl.loadFile(file);
      }
    });
  }

  // Pure local Canvas drop-zone & background-removal studio (no AI/CDN dependencies).

  // Live 4-action preview tabs (Idle / Walk / Attack / Hit / 4x4 Sheet).
  const actionTabs = form.querySelectorAll("[data-action-preview]");
  const actionSelect = fields.namedItem("monsterActionPreview");
  const viewSelect = fields.namedItem("monsterView");
  for (const tab of actionTabs) {
    tab.addEventListener("click", () => {
      const mode = tab.dataset?.actionPreview || "idle";
      for (const other of actionTabs) other.classList?.toggle("active", other === tab);
      if (mode === "sheet") {
        if (viewSelect) {
          viewSelect.value = "sheet";
          viewSelect.dispatchEvent?.(new Event("change"));
        }
      } else {
        if (viewSelect && viewSelect.value !== "frame") {
          viewSelect.value = "frame";
          viewSelect.dispatchEvent?.(new Event("change"));
        }
        if (actionSelect) {
          actionSelect.value = mode;
          actionSelect.dispatchEvent?.(new Event("change"));
        }
      }
    });
  }

  const lootSelect = fields.namedItem("lootTableId");
  const lootTablesBox = form.querySelector("[data-monster-loot-tables]");
  const customLootBox = form.querySelector("[data-monster-custom-loot]");
  const addCustomLootBtn = form.querySelector("[data-monster-add-loot]");
  let loadedLootTables = [];
  let loadedItems = [];
  let selectedTableIds = new Set();

  function escHtml(v) {
    return String(v ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[ch]));
  }

  function syncPrimaryLootSelect() {
    if (!lootSelect) return;
    const ids = [...selectedTableIds];
    lootSelect.value = ids[0] || "";
  }

  function renderLootTablesChecklist() {
    if (!lootTablesBox) return;
    if (!loadedLootTables.length) {
      lootTablesBox.innerHTML = "<small>Chưa có bảng rớt đồ nào trong MySQL.</small>";
      return;
    }
    lootTablesBox.innerHTML = loadedLootTables.map((table) => {
      const tid = String(table.id);
      const checked = selectedTableIds.has(tid) ? "checked" : "";
      const title = globalThis.AdminNames?.lootTableName(table) || table.name || tid;
      const count = (table.entries || []).length;
      return `<label class="monster-loot-chip"><input type="checkbox" value="${escHtml(tid)}" ${checked} /> <span>${escHtml(title)}</span> <small>(${count} món)</small></label>`;
    }).join("");
  }

  lootTablesBox?.addEventListener("change", (event) => {
    const cb = event.target;
    if (!cb || cb.type !== "checkbox") return;
    if (cb.checked) selectedTableIds.add(cb.value);
    else selectedTableIds.delete(cb.value);
    syncPrimaryLootSelect();
  });

  async function ensureLootItems() {
    if (loadedItems.length) return loadedItems;
    try {
      const res = await AdminAuth.fetch(API.BASE + API.PATHS.admin.content("items") + "?page=1&limit=100");
      const data = await res.json();
      if (res.ok && Array.isArray(data.data)) loadedItems = data.data;
    } catch { /* ignore when offline */ }
    return loadedItems;
  }

  function updateCustomLootShareBadges() {
    if (!customLootBox) return;
    const rows = [...customLootBox.querySelectorAll(".dynamic-row")];
    const total = rows.reduce((sum, r) => sum + Math.max(0, Number(r.querySelector('[name="mLootChance"]')?.value || 0)), 0);
    rows.forEach((r) => {
      const badge = r.querySelector("[data-share-pct]");
      const c = Math.max(0, Number(r.querySelector('[name="mLootChance"]')?.value || 0));
      if (badge) badge.textContent = total > 0 ? `${Math.round((c / total) * 1000) / 10}%` : "0%";
    });
  }

  function buildCustomItemOptions(selectedId = "") {
    const opts = ['<option value="">-- Chọn vật phẩm --</option>'];
    for (const item of loadedItems) {
      const id = String(item.id || item.maDo || "");
      const label = item.tenDo || item.name || id;
      opts.push(`<option value="${escHtml(id)}"${id === selectedId ? " selected" : ""}>${escHtml(label)} (${escHtml(id)})</option>`);
    }
    return opts.join("");
  }

  async function addCustomLootRow(itemId = "", chance = 0.25, min = 1, max = 1) {
    if (!customLootBox || customLootBox.children.length >= 25) return;
    await ensureLootItems();
    const row = document.createElement("div");
    row.className = "dynamic-row";
    row.innerHTML = `<select name="mLootItemId">${buildCustomItemOptions(itemId)}</select>`
      + `<input name="mLootChance" type="number" min="0.001" max="1" step="0.01" value="${Number(chance) || 0.25}" title="Trọng số / Tỷ lệ (0..1)" />`
      + `<input name="mLootMin" type="number" min="1" max="99" value="${Number(min) || 1}" title="Tối thiểu" />`
      + `<input name="mLootMax" type="number" min="1" max="99" value="${Number(max) || 1}" title="Tối đa" />`
      + `<span class="loot-share-pill" data-share-pct>—</span>`
      + `<button type="button" class="vfx-button danger dynamic-row-remove" aria-label="Xóa món">×</button>`;
    customLootBox.appendChild(row);
    updateCustomLootShareBadges();
  }

  customLootBox?.addEventListener("input", (event) => {
    if (event.target?.name === "mLootChance") updateCustomLootShareBadges();
  });
  customLootBox?.addEventListener("click", (event) => {
    const btn = event.target?.closest?.(".dynamic-row-remove");
    if (!btn) return;
    btn.closest(".dynamic-row")?.remove();
    updateCustomLootShareBadges();
  });
  addCustomLootBtn?.addEventListener("click", () => { void addCustomLootRow("", 0.2, 1, 1); });

  async function loadLootTables({ force = false } = {}) {
    if (!lootSelect || (lootSelect.dataset.loaded && !force)) return;
    try {
      const response = await AdminAuth.fetch(API.BASE + API.PATHS.admin.content("lootTables"));
      const data = await response.json();
      if (!response.ok || !Array.isArray(data.data)) return;
      if (globalThis.AdminNames) await globalThis.AdminNames.load();
      loadedLootTables = data.data;
      const chosen = lootSelect.value;
      lootSelect.replaceChildren(new Option("Không rớt đồ", ""), ...data.data.map(
        (table) => {
          const title = globalThis.AdminNames?.lootTableName(table) || table.name || table.id;
          return new Option(`${title} (${(table.entries || []).length} món)`, table.id);
        },
      ));
      lootSelect.value = chosen;
      lootSelect.dataset.loaded = "1";
      renderLootTablesChecklist();
    } catch { /* chưa đăng nhập hoặc BE tạm lỗi */ }
  }
  void loadLootTables();
  if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
    window.addEventListener("admin:authenticated", () => { void loadLootTables({ force: true }); });
  }
  lootSelect?.addEventListener("focus", () => { void loadLootTables(); });

  function setField(key, val) {
    const el = fields.namedItem(key) || form.querySelector(`[name="${key}"]`) || form.elements?.[key];
    if (!el) return;
    if (el.type === "checkbox") el.checked = Boolean(val);
    else el.value = val ?? "";
  }

  function applyRecordFields(record) {
    if (!record || typeof record !== "object") return;
    const id = String(record.code || record.id || "").trim();
    if (!id) return;
    const nameVal = record.name || record.tenQuai || record.title || "";
    setField("monsterName", nameVal);
    setField("code", id);
    const codeEl = fields.namedItem("code") || form.querySelector('[name="code"]');
    if (codeEl) {
      codeEl.value = id;
      codeEl.readOnly = true;
    }
    const nameEl = fields.namedItem("monsterName") || form.querySelector('[name="monsterName"]');
    if (nameEl) {
      nameEl.value = nameVal;
    }
    setField("type", String(record.type || "NORMAL").toUpperCase());
    setField("linhCan", String(record.linhCan || "KIM").toUpperCase());
    setField("level", record.level ?? 1);
    setField("hp", record.hp ?? record.maxHp ?? 90);
    setField("atk", record.atk ?? 9);
    setField("def", record.def ?? 2);
    setField("speed", record.speed ?? 1.25);
    setField("respawn", Math.max(1, Math.round(Number(record.respawnMs ?? 15000) / 1000)));
    if (record.animation?.width) setField("displaySize", Math.max(12, Math.min(40, Math.round(Number(record.animation.width)))));
    const defaultChance = record.type === "BOSS" ? 1 : record.type === "ELITE" ? 0.75 : 0.45;
    setField("dropChance", record.dropChance ?? defaultChance);
    setField("minDrops", record.minDrops ?? 1);
    setField("maxDrops", record.maxDrops ?? (record.type === "BOSS" ? 3 : 2));
    const tableList = Array.isArray(record.lootTableIds) && record.lootTableIds.length
      ? record.lootTableIds
      : (record.lootTableId ? [record.lootTableId] : []);
    selectedTableIds = new Set(tableList.map((x) => String(x)));
    if (customLootBox) customLootBox.replaceChildren();
    if (lootSelect) {
      void loadLootTables().then(() => {
        if (lootSelect) lootSelect.value = tableList[0] || "";
        renderLootTablesChecklist();
      });
    }
    imageControl.setExisting(record.img || "");
    img = record.img || "";
    if (status) status.textContent = "";
    if (listBtn) listBtn.hidden = false;
    updateButton();
  }

  function loadRecord(record) {
    if (!record || typeof record !== "object") return;
    const id = String(record.code || record.id || "").trim();
    if (!id) return;
    editingId = id;
    editingRecord = { ...record };
    savedCode = "";
    if (fields.source) fields.source.required = false;
    applyRecordFields(record);
    if (typeof setTimeout === "function") setTimeout(() => applyRecordFields(record), 50);
  }

  function resetToCreate() {
    editingId = null;
    editingRecord = null;
    savedCode = "";
    customCode = false;
    form.reset();
    const codeEl = fields.namedItem("code") || form.querySelector('[name="code"]');
    if (codeEl) {
      codeEl.value = "";
      codeEl.readOnly = false;
    }
    const nameEl = fields.namedItem("monsterName") || form.querySelector('[name="monsterName"]');
    if (nameEl) nameEl.value = "";
    if (fields.source) fields.source.required = true;
    imageControl();
    img = "";
    selectedTableIds = new Set();
    renderLootTablesChecklist();
    if (customLootBox) customLootBox.replaceChildren();
    if (ocrSuggestionEl) { ocrSuggestionEl.hidden = true; ocrSuggestionEl.textContent = ""; }
    for (const tab of actionTabs) tab.classList?.toggle("active", tab.dataset?.actionPreview === "idle");
    if (status) status.textContent = "";
    if (listBtn) listBtn.hidden = false;
    if (modeBanner) modeBanner.hidden = true;
    updateButton();
  }

  resetModeBtn?.addEventListener("click", resetToCreate);
  listBtn?.addEventListener("click", () => openMonsters?.());
  if (typeof document !== "undefined" && typeof document.getElementById === "function") {
    document.getElementById("monster-studio-back-top")?.addEventListener("click", () => openMonsters?.());
    document.getElementById("monster-studio-back-banner")?.addEventListener("click", () => openMonsters?.());
  }

  const codeInput = fields.namedItem("code") || form.querySelector('[name="code"]');
  codeInput?.addEventListener("input", () => {
    customCode = Boolean(codeInput.value.trim());
    if (download && codeInput.value) download.download = `${codeInput.value.replace(/[^A-Z0-9_]/g, "") || "monster"}.png`;
    updateButton();
  });
  const nameInput = fields.namedItem("monsterName") || form.querySelector('[name="monsterName"]');
  nameInput?.addEventListener("input", () => {
    if (!editingId && !customCode && codeInput) {
      codeInput.value = value("monsterName").toUpperCase().replace(/[Đđ]/g, "D")
        .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 64);
      if (download && codeInput.value) download.download = `${codeInput.value}.png`;
      updateButton();
    }
  });

  function markEdited() {
    if (saving) return;
    if (status) status.textContent = "";
    updateButton();
  }
  form.addEventListener("input", markEdited);
  form.addEventListener("change", markEdited);

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (save.disabled || !form.reportValidity()) return;
    const code = editingId || (fields.namedItem("code") || form.querySelector('[name="code"]'))?.value?.trim() || "";
    const nameInputEl = fields.namedItem("monsterName") || form.querySelector('[name="monsterName"]');
    const name = nameInputEl?.value?.trim() || "";
    if (!name) {
      if (status) status.textContent = "Hãy nhập tên quái.";
      nameInputEl?.focus?.();
      return;
    }
    const linhCan = (fields.namedItem("linhCan") || form.querySelector('[name="linhCan"]'))?.value || "KIM";
    const typeVal = (fields.namedItem("type") || form.querySelector('[name="type"]'))?.value || "NORMAL";
    const hp = number("hp");
    const monsterImage = img || editingRecord?.img || "";
    if (!monsterImage) {
      if (status) status.textContent = "Hãy chọn ảnh PNG cho quái vật.";
      const sourceInput = fields.namedItem("source") || form.querySelector('[name="source"]');
      sourceInput?.focus?.();
      return;
    }
    const displaySizeEl = fields.namedItem("displaySize");
    const displaySizeVal = displaySizeEl ? Math.max(12, Math.min(40, Math.round(Number(displaySizeEl.value) || 22))) : 0;
    const animationPayload = img
      ? (displaySizeVal ? { kind: "grid", cols: 4, rows: 4, width: displaySizeVal, height: displaySizeVal } : { ...ItemStudio.MONSTER_SHEET_ANIMATION })
      : editingRecord?.animation
        ? (displaySizeVal && editingRecord.animation.kind === "grid"
            ? { ...editingRecord.animation, width: displaySizeVal, height: displaySizeVal }
            : editingRecord.animation)
        : {};
    const dropChanceEl = fields.namedItem("dropChance");
    const minDropsEl = fields.namedItem("minDrops");
    const maxDropsEl = fields.namedItem("maxDrops");
    const customEntries = customLootBox
      ? [...customLootBox.querySelectorAll(".dynamic-row")].map((row) => ({
          itemId: row.querySelector('[name="mLootItemId"]')?.value?.trim() || "",
          chance: Number(row.querySelector('[name="mLootChance"]')?.value || 0.2),
          min: Math.max(1, Math.round(Number(row.querySelector('[name="mLootMin"]')?.value || 1))),
          max: Math.max(1, Math.round(Number(row.querySelector('[name="mLootMax"]')?.value || 1))),
        })).filter((e) => e.itemId)
      : [];

    saving = true;
    updateButton();
    const controls = [...form.querySelectorAll("input, select")];
    controls.forEach((control) => { control.disabled = true; });
    if (status) status.textContent = editingId ? "Đang cập nhật quái vật…" : "Đang lưu quái vật…";
    try {
      const mergedTableIds = [...selectedTableIds];
      if (!mergedTableIds.length && lootSelect?.value) mergedTableIds.push(lootSelect.value);
      if (customEntries.length) {
        const ownTableId = `loot_${code.toLowerCase()}`.slice(0, 64);
        const existingOwn = loadedLootTables.some((t) => String(t.id) === ownTableId);
        if (saveLootTable) {
          await saveLootTable({ id: ownTableId, name: `Rớt đồ: ${name}`, entries: customEntries }, existingOwn ? ownTableId : null);
          if (!mergedTableIds.includes(ownTableId)) mergedTableIds.unshift(ownTableId);
          await loadLootTables({ force: true });
        }
      }
      const primaryLootId = mergedTableIds[0] || "";
      const record = {
        id: code,
        code,
        name,
        img: monsterImage,
        // New studio art is a 4x4 sheet like catalog monsters; untouched edits keep or update scale cleanly.
        ...(Object.keys(animationPayload).length ? { animation: animationPayload } : {}),
        type: typeVal,
        linhCan,
        nguHanh: [linhCan],
        level: number("level"),
        hp,
        maxHp: hp,
        atk: number("atk"),
        def: number("def"),
        speed: number("speed"),
        respawnMs: number("respawn") * 1000,
        ...(primaryLootId ? { lootTableId: primaryLootId } : {}),
        ...(mergedTableIds.length ? { lootTableIds: mergedTableIds } : {}),
        ...(dropChanceEl ? { dropChance: Math.max(0, Math.min(1, Number(dropChanceEl.value || 0.45))) } : {}),
        ...(minDropsEl ? { minDrops: Math.max(0, Math.min(10, Math.round(Number(minDropsEl.value ?? 1)))) } : {}),
        ...(maxDropsEl ? { maxDrops: Math.max(1, Math.min(10, Math.round(Number(maxDropsEl.value || 2)))) } : {}),
      };
      await saveMonster(record, editingId);
      savedCode = code;
      if (mapLink) {
        const query = typeof URLSearchParams !== "undefined" ? new URLSearchParams({ monster: code }) : null;
        const apiBase = typeof window !== "undefined" && window.location?.search && typeof URLSearchParams !== "undefined"
          ? new URLSearchParams(window.location.search).get("apiBase")
          : null;
        if (query && apiBase) query.set("apiBase", apiBase);
        mapLink.href = `/admin/map-editor?${query ? query.toString() : `monster=${encodeURIComponent(code)}`}`;
        mapLink.hidden = false;
      }
      if (listBtn) listBtn.hidden = false;
      if (status) {
        status.textContent = editingId
          ? `Đã cập nhật ${name} (${code}) vào MySQL.`
          : `Đã lưu ${name} (${code}) vào MySQL. Có thể chọn quái này trong Map Editor.`;
      }
      if (typeof window !== "undefined" && typeof window.showToast === "function") {
        window.showToast(editingId ? `Đã cập nhật quái vật ${name} (${code}) vào MySQL!` : `Đã lưu quái vật mới ${name} (${code}) vào MySQL!`, "success");
      }
    } catch (error) {
      if (status) status.textContent = error.message || "Không lưu được quái vật.";
      if (typeof window !== "undefined" && typeof window.showToast === "function") {
        window.showToast(error.message || "Không lưu được quái vật.", "error");
      }
    } finally {
      controls.forEach((control) => { control.disabled = false; });
      if (fields.code) fields.code.readOnly = Boolean(editingId);
      saving = false;
      updateButton();
    }
  });

  return { loadRecord, resetToCreate, isEditing: () => Boolean(editingId) };
}

if (typeof module === "object" && module.exports) {
  module.exports = { mountMonsterStudio };
}
