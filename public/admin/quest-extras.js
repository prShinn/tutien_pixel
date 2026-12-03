/* Quest Studio: chuỗi nhiệm vụ, yêu cầu nhận, phí, giới hạn bản đồ và ẩn nhiệm vụ. */
(() => {
  "use strict";

  const MAX_COST_ROWS = 5;
  const el = (id) => document.getElementById(id);
  const numberOrNull = (value) => {
    const number = Number(value);
    return Number.isFinite(number) && number > 0 ? number : null;
  };

  let helpers = null;
  let catalogs = null;

  async function getList(path) {
    const response = await fetch(window.API.BASE + path, { cache: "no-store" });
    if (!response.ok) throw new Error("catalog");
    const body = await response.json();
    return Array.isArray(body) ? body : Array.isArray(body?.data) ? body.data : [];
  }

  function setOptions(select, options, selected) {
    if (!select) return;
    const list = [...options];
    if (selected && !list.some((option) => option.value === String(selected))) {
      list.push({ value: String(selected), label: `${selected} (Hiện tại)` });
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
      ...(catalogs?.maps || []).map((entry) => ({ value: String(entry.code), label: `${entry.tenMap || entry.name || entry.code} [${entry.code}]` })),
    ], map);
  }

  // Tải danh mục một lần; lỗi thì lần mở sau thử lại, giá trị đang sửa vẫn được giữ.
  async function loadCatalogs() {
    if (catalogs || !window.API) return;
    try {
      const [realms, maps] = await Promise.all([getList(window.API.PATHS.data.realms), getList(window.API.PATHS.worlds.list)]);
      catalogs = { realms: realms.filter((entry) => entry.stt <= 13), maps };
      renderCatalogs(el("quest-req-realm")?.value, el("quest-target-map")?.value);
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
    const label = el("quest-target-map-label");
    if (label) label.hidden = eventType !== "monster_kill" && eventType !== "collect_item";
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
    if (record.eventType === "monster_kill" || record.eventType === "collect_item") {
      next.targetMapCode = el("quest-target-map").value || null;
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
      quest.hidden ? "ĐANG ẨN" : "",
    ].filter(Boolean).join(" · ");
  }

  // openNew mở form trống; current trả nhiệm vụ đang sửa.
  function init({ createDynamicRow, buildItemOptions, openNew, current, selectParent }) {
    helpers = { createDynamicRow, buildItemOptions };
    el("quest-add-cost")?.addEventListener("click", () => addCostRow());
    const eventType = el("quest-form")?.elements?.eventType;
    eventType?.addEventListener?.("change", () => syncMapField(eventType.value));
    el("quest-next-step")?.addEventListener("click", () => {
      const parent = current();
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
