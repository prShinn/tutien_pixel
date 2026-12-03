/* Quest Studio: NPC giao/trả, khu vực làm nhiệm vụ, chuỗi nhiệm vụ, yêu cầu nhận, phí, giới hạn bản đồ và tạm tắt nhiệm vụ. */
(() => {
  "use strict";

  const MAX_COST_ROWS = 5;
  const el = (id) => document.getElementById(id);
  const numberOrNull = (value) => {
    const number = Number(value);
    return Number.isFinite(number) && number > 0 ? number : null;
  };

  let helpers = null;
  let current = null;
  let catalogs = null;
  let npcs = null;
  let worlds = null;

  async function getList(path) {
    const response = await fetch(API.BASE + path, { cache: "no-store" });
    if (!response.ok) throw new Error("catalog");
    const body = await response.json();
    return Array.isArray(body) ? body : Array.isArray(body?.data) ? body.data : [];
  }

  const mapName = (code) => {
    const map = (catalogs?.maps || []).find((entry) => entry.code === code);
    return map?.tenMap || map?.name || globalThis.AdminNames?.name("map", code) || code;
  };

  // Bãi quái nằm trong dữ liệu bản đồ; bãi trùng quái được đánh số để phân biệt.
  function packOptions(mapCode) {
    const world = (worlds || []).find((entry) => entry.code === mapCode);
    const seen = new Map();
    return (world?.monsterSpawns || []).filter((pack) => pack.packId).map((pack) => {
      const local = (world.monsters || []).find((entry) => entry.id === pack.templateId || entry.code === pack.templateId);
      const known = globalThis.AdminNames?.name("monster", pack.templateId);
      const monster = known && known !== pack.templateId ? known : local?.name || pack.templateId;
      const order = (seen.get(monster) || 0) + 1;
      seen.set(monster, order);
      return { value: pack.packId, label: `Bãi ${monster}${order > 1 ? ` (${order})` : ""} · ${pack.count || 1} con` };
    });
  }

  function renderArea(mapCode, packId) {
    const mapOptions = (catalogs?.maps || []).map((entry) => ({ value: String(entry.code), label: entry.tenMap || entry.name || entry.code }));
    setOptions(el("quest-area-map"), [{ value: "", label: "Tự xác định theo mục tiêu" }, ...mapOptions], mapCode);
    const packs = packOptions(mapCode);
    const kept = packId && !packs.some((pack) => pack.value === packId) ? [{ value: packId, label: worlds ? "Bãi không còn trên bản đồ" : "Đang tải bãi quái…" }] : [];
    setOptions(el("quest-area-pack"), [{ value: "", label: "Bãi quái phù hợp đầu tiên" }, ...packs, ...kept], packId);
  }

  function setOptions(select, options, selected) {
    if (!select) return;
    const list = [...options];
    if (selected && !list.some((option) => option.value === String(selected))) {
      list.push({ value: String(selected), label: `${globalThis.AdminNames?.name("map", selected) ?? selected} (Hiện tại)` });
    }
    select.replaceChildren(...list.map((option) => {
      const node = document.createElement("option");
      node.value = option.value;
      node.textContent = option.label;
      return node;
    }));
    select.value = selected ? String(selected) : "";
  }

  function renderCatalogs(realm, map) {
    setOptions(el("quest-req-realm"), [
      { value: "", label: "Không yêu cầu" },
      ...(catalogs?.realms || []).map((entry) => ({ value: String(entry.stt), label: `${entry.stt}. ${entry.tenCanhGioi || entry.name || entry.code}` })),
    ], realm);
    setOptions(el("quest-target-map"), [
      { value: "", label: "Mọi bản đồ" },
      ...(catalogs?.maps || []).map((entry) => ({ value: String(entry.code), label: entry.tenMap || entry.name || entry.code })),
    ], map);
  }

  function renderNpcs(giver, turnIn) {
    const options = (npcs || []).map((npc) => ({ value: npc.id, label: `${npc.name} · ${npc.mapName}` }));
    setOptions(el("quest-giver-npc"), [{ value: "", label: "Không gắn NPC (nhận trong sổ)" }, ...options], giver);
    setOptions(el("quest-turnin-npc"), [{ value: "", label: "Giống NPC giao" }, ...options], turnIn);
    syncGiver();
  }

  // Đã chọn NPC giao thì tên người giao lấy theo NPC, không nhập tay.
  function syncGiver() {
    const input = el("quest-form")?.elements?.giver;
    const id = el("quest-giver-npc")?.value;
    if (!input) return;
    input.readOnly = Boolean(id);
    const npc = (npcs || []).find((entry) => entry.id === id);
    if (npc) input.value = npc.name;
  }

  // NPC và bãi quái nằm trong dữ liệu từng bản đồ đã publish.
  async function loadWorlds(maps) {
    return Promise.all(maps.map(async (map) => {
      const response = await fetch(API.BASE + API.PATHS.worlds.byCode(map.code), { cache: "no-store" });
      if (!response.ok) throw new Error("world");
      const body = await response.json();
      return body?.data || body;
    }));
  }

  function npcsOf(list) {
    return list.flatMap((world) => (world?.npcs || [])
      .filter((npc) => npc.enabled !== false && String(npc.loaiNpc || npc.type).toLowerCase() !== "chest")
      .map((npc) => ({ id: npc.id, name: npc.name || npc.id, mapName: world.tenMap || world.name || world.code })));
  }

  // Tải danh mục một lần; lỗi thì lần mở sau thử lại, giá trị đang sửa vẫn được giữ.
  async function loadCatalogs() {
    if (catalogs || typeof API === "undefined") return;
    try {
      const [realms, maps] = await Promise.all([getList(API.PATHS.data.realms), getList(API.PATHS.worlds.list)]);
      worlds = await loadWorlds(maps);
      npcs = npcsOf(worlds);
      catalogs = { realms: realms.filter((entry) => entry.stt <= 13), maps };
      renderCatalogs(el("quest-req-realm")?.value, el("quest-target-map")?.value);
      renderNpcs(el("quest-giver-npc")?.value, el("quest-turnin-npc")?.value);
      renderArea(el("quest-area-map")?.value, el("quest-area-pack")?.value);
    } catch {
      catalogs = null;
    }
  }

  function addCostRow(itemId = "", amount = 1) {
    const box = el("quest-cost-list");
    if (!box || box.children.length >= MAX_COST_ROWS) return;
    box.appendChild(helpers.createDynamicRow(
      `<select name="costItemId" aria-label="Vật phẩm phải nộp">${helpers.buildItemOptions(itemId)}</select>`
      + `<input name="costAmount" type="number" min="1" max="99" value="${Number(amount) || 1}" aria-label="Số lượng" required />`,
    ));
  }

  function syncMapField(eventType) {
    const objective = eventType === "monster_kill" || eventType === "collect_item";
    for (const id of ["quest-target-map-label", "quest-area-map-label", "quest-area-pack-label"]) {
      const label = el(id);
      if (label) label.hidden = !objective;
    }
  }

  function fill(quest) {
    if (!el("quest-chain-id")) return;
    const requirements = quest?.requirements || {};
    el("quest-chain-id").value = quest?.chainId || "";
    el("quest-chain-name").value = quest?.chainName || "";
    el("quest-chain-step").value = quest?.chainStep || "";
    el("quest-req-power").value = requirements.minCombatPower || "";
    el("quest-req-xu").value = requirements.xu || "";
    el("quest-hidden").checked = Boolean(quest?.hidden);
    el("quest-next-step").hidden = !quest?.chainId;
    el("quest-cost-list").replaceChildren();
    (requirements.items || []).forEach((cost) => addCostRow(cost.itemId, cost.amount));
    renderCatalogs(requirements.minRealm, quest?.targetMapCode);
    renderNpcs(quest?.giverNpcId, quest?.turnInNpcId);
    renderArea(quest?.area?.mapCode, quest?.area?.packId);
    const location = el("quest-form").elements?.location;
    if (location) location.value = quest?.location || "";
    syncMapField(quest?.eventType || "monster_kill");
    void loadCatalogs();
  }

  // null/false để BE bỏ trường cũ khi bản cập nhật được gộp vào bản ghi trước.
  function read(record) {
    if (!el("quest-chain-id")) return record;
    const chainId = el("quest-chain-id").value.trim();
    const requirements = {};
    const realm = numberOrNull(el("quest-req-realm").value);
    const power = numberOrNull(el("quest-req-power").value);
    const xu = numberOrNull(el("quest-req-xu").value);
    const items = [...el("quest-cost-list").querySelectorAll(".dynamic-row")]
      .map((row) => ({
        itemId: row.querySelector('[name="costItemId"]').value,
        amount: Number(row.querySelector('[name="costAmount"]').value),
      }))
      .filter((cost) => cost.itemId);
    if (realm) requirements.minRealm = realm;
    if (power) requirements.minCombatPower = power;
    if (xu) requirements.xu = xu;
    if (items.length) requirements.items = items;
    const next = {
      ...record,
      chainId: chainId || null,
      chainName: chainId ? el("quest-chain-name").value.trim() : null,
      chainStep: chainId ? Number(el("quest-chain-step").value || 1) : null,
      requirements: Object.keys(requirements).length ? requirements : null,
      hidden: el("quest-hidden").checked,
    };
    if (el("quest-giver-npc")) {
      next.giverNpcId = el("quest-giver-npc").value || null;
      next.turnInNpcId = el("quest-turnin-npc").value || null;
    }
    const objective = record.eventType === "monster_kill" || record.eventType === "collect_item";
    if (objective) next.targetMapCode = el("quest-target-map").value || null;
    if (el("quest-area-map")) {
      const mapCode = objective ? el("quest-area-map").value : "";
      const packId = el("quest-area-pack").value;
      next.area = mapCode ? (packId ? { mapCode, packId } : { mapCode }) : null;
      // Có khu vực thì nhãn theo tên bản đồ; vừa bỏ khu vực hoặc không còn nhãn thì để máy chủ tự đặt.
      if (mapCode) next.location = mapName(mapCode);
      else if (record.eventType === "map_enter" && record.targetMapCode) next.location = mapName(record.targetMapCode);
      else if (current?.()?.area) next.location = "";
    }
    return next;
  }

  // Gom nhiệm vụ cùng chuỗi đứng cạnh nhau theo số bước; nhiệm vụ lẻ giữ nguyên thứ tự máy chủ trả.
  function sort(quests) {
    const firstIndex = new Map();
    quests.forEach((quest, index) => {
      if (quest.chainId && !firstIndex.has(quest.chainId)) firstIndex.set(quest.chainId, index);
    });
    return quests
      .map((quest, index) => ({ quest, group: quest.chainId ? firstIndex.get(quest.chainId) : index }))
      .sort((a, b) => a.group - b.group || (a.quest.chainStep || 0) - (b.quest.chainStep || 0))
      .map((entry) => entry.quest);
  }

  function describe(quest) {
    return [
      quest.chainId ? `Chuỗi: ${quest.chainName} · Bước ${quest.chainStep}` : "",
      quest.requirements ? "Có điều kiện nhận" : "",
      quest.hidden ? "TẠM TẮT" : "",
    ].filter(Boolean).join(" · ");
  }

  // openNew mở form trống; current trả nhiệm vụ đang sửa.
  function init({ createDynamicRow, buildItemOptions, openNew, current: editing, selectParent }) {
    helpers = { createDynamicRow, buildItemOptions };
    current = editing;
    el("quest-area-map")?.addEventListener("change", () => renderArea(el("quest-area-map").value, ""));
    // Đã giới hạn tiến độ theo bản đồ thì khu vực phải cùng bản đồ đó.
    el("quest-target-map")?.addEventListener("change", () => {
      const limit = el("quest-target-map").value;
      const area = el("quest-area-map")?.value;
      if (limit && area && area !== limit) renderArea(limit, "");
    });
    el("quest-add-cost")?.addEventListener("click", () => addCostRow());
    const eventType = el("quest-form")?.elements?.eventType;
    eventType?.addEventListener?.("change", () => syncMapField(eventType.value));
    el("quest-giver-npc")?.addEventListener("change", syncGiver);
    el("quest-next-step")?.addEventListener("click", () => {
      const parent = editing();
      if (!parent?.chainId) return;
      openNew();
      el("quest-chain-id").value = parent.chainId;
      el("quest-chain-name").value = parent.chainName || "";
      el("quest-chain-step").value = Number(parent.chainStep || 0) + 1;
      selectParent(parent.id);
    });
  }

  window.QuestStudioExtras = { init, fill, read, sort, describe };
})();
