// Quest journal UI. Progress and rewards follow the API contract in live and mock modes.
const QUEST_CATEGORY_LABELS = { main: "CHÍNH TUYẾN", side: "PHỤ TUYẾN", daily: "HẰNG NGÀY", secret: "NHIỆM VỤ ẨN" };

const QuestUI = {
  filter: "all",
  selectedId: "first-journey",
  trackedId: null,
  dismissedTrackerQuestId: null,
  returnFocus: null,
  quests: [],
  revision: -1,
  status: "idle",
  message: (typeof MockBackend !== "undefined" && MockBackend?.enabled) ? "Dữ liệu nhiệm vụ mô phỏng được lưu trên trình duyệt." : "Nhiệm vụ được máy chủ xác nhận.",
  busy: false,
  _loadPromise: null,
  // Dấu trên đầu NPC: chỉ tính lại khi tiến độ đổi, vòng vẽ chỉ tra Map.
  npcMarks: new Map(),
  npcTalk: null,

  init() {
    if ((typeof MockBackend !== "undefined" && MockBackend?.enabled)) {
      window.addEventListener("mock-api:quest-state-changed", () => { void this.refresh(); });
    }
    document.querySelectorAll("[data-quest-filter]").forEach((button) => {
      button.addEventListener("click", () => this.setFilter(button.dataset.questFilter));
    });
    const modal = document.getElementById("quest-modal");
    modal?.addEventListener("keydown", (event) => {
      if (event.key !== "Tab") return;
      const focusable = [...modal.querySelectorAll("button:not(:disabled)")];
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    });
    modal?.addEventListener("click", (event) => {
      if (event.target === modal) this.close();
    });
    if (typeof window !== "undefined" && window.innerWidth <= 760) {
      const tracker = document.getElementById("quest-tracker");
      if (tracker && !tracker.classList.contains("collapsed")) {
        tracker.classList.add("collapsed");
        const btn = document.getElementById("btn-quest-collapse");
        if (btn) btn.textContent = "+";
      }
    }
  },

  toggle() {
    const modal = document.getElementById("quest-modal");
    if (!modal) return;
    const opening = modal.style.display !== "flex";
    if (!opening) {
      this.close();
      return;
    }
    this.returnFocus = document.activeElement;
    modal.style.display = "flex";
    Input.stopMovement();
    this.render();
    modal.querySelector(".kpah-close-btn")?.focus();
    void this.refresh();
  },

  openTrackerDetails() {
    const modal = document.getElementById("quest-modal");
    if (!modal) return;
    const quest = this.trackerQuest();
    if (quest) {
      this.selectedId = quest.id;
      this.filter = "all";
    }
    if (modal.style.display === "flex") {
      this.render();
      return;
    }
    this.toggle();
  },

  toggleCollapse() {
    const tracker = document.getElementById("quest-tracker");
    if (!tracker) return;
    const isCollapsed = tracker.classList.toggle("collapsed");
    const btn = document.getElementById("btn-quest-collapse");
    if (btn) btn.textContent = isCollapsed ? "+" : "−";
  },

  close() {
    const modal = document.getElementById("quest-modal");
    if (modal) modal.style.display = "none";
    if (this.returnFocus?.isConnected && !modal?.contains(this.returnFocus)) this.returnFocus.focus();
    this.returnFocus = null;
  },

  async refresh() {
    if (this._loadPromise) return this._loadPromise;
    this.status = "loading";
    this.message = "Đang tải nhiệm vụ…";
    this.render();
    this._loadPromise = (async () => {
      try {
        const snapshot = await Net.get(API.PATHS.quests.list);
        if (snapshot?.error) throw new Error(snapshot.error);
        this.applySnapshot(snapshot);
        this.message = (typeof MockBackend !== "undefined" && MockBackend?.enabled)
          ? "Tiến độ đã cập nhật trong dữ liệu mô phỏng trên trình duyệt."
          : "Tiến độ nhiệm vụ được cập nhật từ máy chủ.";
      } catch (error) {
        this.status = "error";
        this.message = error?.message || "Không tải được nhiệm vụ. Vui lòng thử lại.";
        this.render();
      } finally {
        this._loadPromise = null;
      }
    })();
    return this._loadPromise;
  },

  applySnapshot(snapshot) {
    if (!Array.isArray(snapshot?.quests)) return;
    const revision = Number(snapshot.revision);
    if (Number.isFinite(revision) && revision < this.revision) return;
    if (Number.isFinite(revision)) this.revision = revision;
    const dismissedId = this.dismissedTrackerQuestId;
    const previousDismissedQuest = this.quests.find((quest) => quest.id === dismissedId);
    this.quests = snapshot.quests.filter((quest) => quest && typeof quest.id === "string");
    this.trackedId = typeof snapshot.trackedId === "string" ? snapshot.trackedId : null;
    if (dismissedId) {
      const updatedDismissedQuest = this.quests.find((quest) => quest.id === dismissedId);
      if (!previousDismissedQuest || !updatedDismissedQuest
          || previousDismissedQuest.status !== updatedDismissedQuest.status
          || this.trackedId) {
        this.dismissedTrackerQuestId = null;
      }
    }
    if (!this.quests.some((quest) => quest.id === this.selectedId)) {
      this.selectedId = this.quests[0]?.id || null;
    }
    this.status = "ready";
    this.updateNpcMarks();
    this.render();
  },

  // NPC phải đến gặp cho bước kế tiếp: nhận (NPC giao) hoặc trả (NPC trả). Nhiệm vụ chưa gắn NPC trả về null.
  npcFor(quest) {
    if (quest?.status === "available") return quest.giverNpc || null;
    if (quest?.status === "ready") return quest.turnInNpc || null;
    return null;
  },

  updateNpcMarks() {
    const marks = new Map();
    this.quests.forEach((quest) => {
      const npc = this.npcFor(quest);
      if (!npc) return;
      if (quest.status === "ready") marks.set(npc.id, "?");
      else if (quest.category !== "secret" && !marks.has(npc.id)) marks.set(npc.id, "!");
    });
    this.npcMarks = marks;
  },

  // Nơi cần tới cho bước hiện tại: NPC để nhận/trả, hoặc khu vực làm nhiệm vụ máy chủ chỉ định.
  targetFor(quest) {
    const npc = this.npcFor(quest);
    if (npc) return { mapCode: npc.mapCode, mapName: npc.mapName, npcId: npc.id, label: npc.name };
    const area = quest?.status === "active" ? quest.destination : null;
    return area ? { mapCode: area.mapCode, mapName: area.mapName, x: area.x, y: area.y, label: area.label } : null;
  },

  areaText(area) {
    return area.label && area.label !== area.mapName ? `${area.mapName} · ${area.label}` : area.mapName;
  },

  guide(quest = this.trackerQuest()) {
    const target = this.targetFor(quest);
    if (!target) return UI.notify("Nhiệm vụ này không có điểm đến cố định.", "warning");
    this.close();
    World.travelTo(target);
  },

  // ── Nhiệm vụ trong hội thoại NPC ──
  async talk(npcId) {
    const host = document.getElementById("dialog-quests");
    if (!host) return;
    const session = { npcId, busy: false, quests: [] };
    this.npcTalk = session;
    host.hidden = false;
    this.renderTalk(session, "Đang hỏi chuyện…");
    await this.loadTalk(session);
  },

  endTalk() {
    this.npcTalk = null;
    const host = document.getElementById("dialog-quests");
    if (host) { host.hidden = true; host.replaceChildren(); }
  },

  async loadTalk(session, message = "") {
    const response = await Net.command("quest.talk", { npcId: session.npcId });
    if (this.npcTalk !== session) return;
    if (!response?.ok) return this.renderTalk(session, response?.error?.message || "Không hỏi được nhiệm vụ.");
    session.quests = Array.isArray(response.result?.quests) ? response.result.quests : [];
    this.renderTalk(session, message || (session.quests.length ? "" : "Hiện không có nhiệm vụ nào ở đây."));
  },

  async talkAction(session, quest, action) {
    if (session.busy || this.npcTalk !== session) return;
    session.busy = true;
    this.renderTalk(session, "Đang xử lý…");
    let message = action === "claim" ? `Đã trả nhiệm vụ “${quest.title}”.` : `Đã nhận nhiệm vụ “${quest.title}”.`;
    try {
      const response = await Net.command(`quest.${action}`, { questId: quest.id, npcId: session.npcId });
      if (response?.ok) {
        const result = response.result || {};
        this.applySnapshot(result);
        this.syncPlayer(result.player);
        UI.notify(message, "success");
      } else message = response?.error?.message || "Không thể cập nhật nhiệm vụ.";
    } finally {
      session.busy = false;
    }
    if (this.npcTalk === session) await this.loadTalk(session, message);
  },

  renderTalk(session, message) {
    const host = document.getElementById("dialog-quests");
    if (!host) return;
    const cards = session.quests.map((quest) => this.makeTalkCard(session, quest));
    if (message) {
      const note = document.createElement("p");
      note.className = "dialog-quest-note";
      note.setAttribute("role", "status");
      note.textContent = message;
      cards.unshift(note);
    }
    host.replaceChildren(...cards);
  },

  makeTalkCard(session, quest) {
    const card = document.createElement("article");
    card.className = "dialog-quest";
    const line = (tag, className, text) => {
      const node = document.createElement(tag);
      node.className = className;
      node.textContent = text;
      card.appendChild(node);
    };
    line("span", "quest-card-type", QUEST_CATEGORY_LABELS[quest.category] || "NHIỆM VỤ");
    line("strong", "dialog-quest-title", quest.title);
    line("p", "dialog-quest-text", quest.summary || "");
    line("p", "dialog-quest-text", `Mục tiêu: ${quest.objective} (${quest.progress}/${quest.target})`);
    if (quest.requirements?.length) card.appendChild(this.makeRequirements(quest.requirements));
    const rewards = (quest.rewards || []).map((reward) => reward.label).filter(Boolean).join(", ");
    if (rewards) line("p", "dialog-quest-text", `Thưởng: ${rewards}`);
    if (quest.status === "active") {
      line("p", "dialog-quest-text", "Đang thực hiện, hoàn thành mục tiêu rồi quay lại.");
      return card;
    }
    const claim = quest.status === "ready";
    const button = document.createElement("button");
    button.type = "button";
    button.className = "sbtn quest-action";
    button.disabled = session.busy;
    button.textContent = claim ? "Trả nhiệm vụ" : "Nhận nhiệm vụ";
    button.addEventListener("click", () => this.talkAction(session, quest, claim ? "claim" : "accept"));
    card.appendChild(button);
    return card;
  },

  syncPlayer(player) {
    if (!S.player || !player) return;
    if (typeof player.xu === "number") S.player.xu = player.xu;
    if (typeof player.tuViHienTai === "number") S.player.tuViHienTai = player.tuViHienTai;
    if (Array.isArray(player.inventory)) S.inventory = player.inventory;
    if (typeof UI !== "undefined") {
      UI.buildInv();
      UI.update();
    }
  },

  async mutate(action, questId) {
    if (this.busy || !questId) return;
    this.busy = true;
    this.message = "Đang cập nhật nhiệm vụ…";
    this.render();
    try {
      const path = action === "accept"
        ? API.PATHS.quests.accept(questId)
        : action === "claim"
          ? API.PATHS.quests.claim(questId)
          : API.PATHS.quests.track(questId);
      const result = await Net.mutate("POST", path, {});
      if (result?.error) throw new Error(result.error);
      const claimedQuest = action === "claim" ? this.quests.find((quest) => quest.id === questId) : null;
      this.applySnapshot(result);
      if (action === "claim" && claimedQuest?.category === "main") {
        const nextMainQuest = this.quests.find((quest) => quest.category === "main" && quest.status === "available");
        if (nextMainQuest) {
          this.selectedId = nextMainQuest.id;
          this.filter = "all";
        }
      }
      this.syncPlayer(result.player);
      if (action === "claim" && typeof Sound !== "undefined") Sound.play("levelUp");
      this.message = action === "claim"
        ? "Đã nhận phần thưởng nhiệm vụ."
        : action === "accept"
          ? "Đã nhận nhiệm vụ."
          : "Đã cập nhật nhiệm vụ theo dõi.";
    } catch (error) {
      this.message = error?.message || "Không thể cập nhật nhiệm vụ. Vui lòng thử lại.";
    } finally {
      this.busy = false;
      this.render();
    }
  },

  setFilter(filter) {
    if (!["all", "main", "side", "daily", "secret"].includes(filter)) return;
    this.filter = filter;
    this.render();
  },

  select(id) {
    if (!this.quests.some((quest) => quest.id === id)) return;
    this.selectedId = id;
    this.render();
    document.querySelector(".quest-card.is-selected")?.focus();
  },

  selectedQuest() {
    return this.quests.find((quest) => quest.id === this.selectedId) || null;
  },

  filteredQuests() {
    return this.filter === "all"
      ? this.quests
      : this.quests.filter((quest) => quest.category === this.filter);
  },

  render() {
    this.renderSummary();
    this.renderList();
    this.renderDetail();
    this.renderTracker();
    const note = document.getElementById("quest-demo-note");
    if (note) note.textContent = this.message;
    document.querySelectorAll("[data-quest-filter]").forEach((button) => {
      button.setAttribute("aria-selected", String(button.dataset.questFilter === this.filter));
    });
  },

  renderSummary() {
    const count = this.quests.filter((quest) => quest.status === "active" || quest.status === "ready").length;
    const countEl = document.getElementById("quest-active-count");
    if (countEl) countEl.textContent = String(count);
  },

  trackerQuest() {
    const visible = (quest) => quest && quest.id !== this.dismissedTrackerQuestId;
    const find = (predicate) => this.quests.find((quest) => visible(quest) && predicate(quest)) || null;
    const isTrackable = (quest) => quest.status === "active" || quest.status === "ready";

    return find((quest) => quest.category === "main" && quest.status === "ready")
      || find((quest) => quest.id === this.trackedId && quest.category === "main" && quest.status === "active")
      || find((quest) => quest.id === this.trackedId && isTrackable(quest))
      || find((quest) => quest.category === "main" && quest.status === "active")
      || find((quest) => quest.category === "main" && quest.status === "available")
      || find((quest) => quest.status === "ready")
      || find((quest) => quest.status === "active")
      || find((quest) => quest.status === "available");
  },

  renderTracker() {
    const tracker = document.getElementById("quest-tracker");
    const quest = this.trackerQuest();
    if (!tracker) return;
    if (!quest) {
      tracker.style.display = "none";
      return;
    }
    tracker.style.display = "flex";
    const title = document.getElementById("quest-tracker-title");
    const state = document.getElementById("quest-tracker-state");
    const objective = document.getElementById("quest-tracker-objective");
    const location = document.getElementById("quest-tracker-location");
    const guide = document.getElementById("quest-tracker-guide");
    const count = document.getElementById("quest-tracker-count");
    const fill = document.getElementById("quest-tracker-fill");
    const progressBar = tracker.querySelector(".quest-tracker-progress");
    const openButton = tracker.querySelector(".quest-tracker-open");
    const openLabel = document.getElementById("quest-tracker-open-label");
    const closeButton = tracker.querySelector(".quest-tracker-close");
    const progress = Math.max(0, Number(quest.progress) || 0);
    const target = Math.max(0, Number(quest.target) || 0);
    const isTrackedActive = quest.id === this.trackedId && quest.status === "active";
    const statusMessages = {
      active: "ĐANG THỰC HIỆN",
      ready: "HOÀN TẤT · MỞ SỔ ĐỂ NHẬN THƯỞNG",
      available: "NHIỆM VỤ MỚI · MỞ SỔ ĐỂ NHẬN",
    };
    const openLabels = {
      active: "CHI TIẾT",
      ready: "MỞ ĐỂ NHẬN THƯỞNG",
      available: "MỞ ĐỂ NHẬN NV",
    };
    const npc = this.npcFor(quest);
    if (npc) {
      statusMessages.ready = "HOÀN TẤT · ĐẾN TRẢ NHIỆM VỤ";
      statusMessages.available = "NHIỆM VỤ MỚI · ĐẾN GẶP NPC";
      openLabels.ready = openLabels.available = "XEM NƠI GẶP";
    }
    if (title) title.textContent = quest.title;
    if (state) {
      state.className = `quest-tracker-state quest-tracker-state--${quest.status}`;
      state.textContent = statusMessages[quest.status] || "NHIỆM VỤ";
    }
    if (objective) objective.textContent = quest.objective;
    const area = quest.status === "active" ? quest.destination : null;
    if (location) location.textContent = npc ? `GẶP ${npc.name} · ${npc.mapName}` : area ? `KHU VỰC · ${this.areaText(area)}` : quest.location ? `KHU VỰC · ${quest.location}` : "KHU VỰC · Chưa xác định";
    const go = document.getElementById("quest-tracker-go");
    if (go) go.hidden = !this.targetFor(quest);
    if (guide) {
      const giver = quest.giver ? `NPC giao: ${quest.giver}. ` : "";
      guide.textContent = `${giver}${quest.summary || "Thực hiện mục tiêu để tiếp tục hành trình."}`;
    }
    if (count) {
      count.textContent = quest.status === "available"
        ? "Chưa nhận nhiệm vụ"
        : quest.status === "ready"
          ? `${progress} / ${target} · Đã đủ mục tiêu`
          : `${progress} / ${target}`;
    }
    if (progressBar) progressBar.style.display = quest.status === "available" ? "none" : "block";
    if (fill) {
      const ratio = quest.status === "ready" ? 100 : Math.min(100, Math.round((progress / Math.max(1, target)) * 100));
      fill.style.width = `${ratio}%`;
    }
    if (openLabel) openLabel.textContent = openLabels[quest.status] || "MỞ SỔ";
    if (openButton) openButton.title = npc
      ? `Đến gặp ${npc.name} ở ${npc.mapName}`
      : quest.status === "ready"
        ? "Mở chi tiết quest để nhận thưởng"
        : quest.status === "available"
          ? "Mở chi tiết quest để nhận nhiệm vụ mới"
          : "Mở chi tiết nhiệm vụ đang làm";
    if (closeButton) closeButton.style.display = isTrackedActive ? "inline-flex" : "none";
  },

  renderList() {
    const host = document.getElementById("quest-list");
    if (!host) return;
    if (this.status === "loading" && !this.quests.length) {
      const loading = document.createElement("p");
      loading.className = "quest-empty";
      loading.textContent = "Đang tải nhật ký nhiệm vụ…";
      host.replaceChildren(loading);
      return;
    }
    if (this.status === "error" && !this.quests.length) {
      const empty = document.createElement("div");
      empty.className = "quest-empty";
      const retry = document.createElement("button");
      retry.type = "button";
      retry.className = "quest-action";
      retry.textContent = "Tải lại";
      retry.addEventListener("click", () => this.refresh());
      empty.append(document.createTextNode("Chưa thể tải nhiệm vụ. "), retry);
      host.replaceChildren(empty);
      return;
    }
    const statusLabels = { ready: "CÓ THỂ NHẬN", active: "ĐANG LÀM", available: "MỚI", locked: "CHƯA MỞ", completed: "HOÀN TẤT" };
    const quests = this.filteredQuests();
    if (!quests.length) {
      const empty = document.createElement("p");
      empty.className = "quest-empty";
      empty.textContent = this.quests.length ? "Chưa có nhiệm vụ trong mục này." : "Nhân vật chưa có nhiệm vụ.";
      host.replaceChildren(empty);
      return;
    }
    const cards = quests.map((quest) => {
      const card = document.createElement("button");
      card.type = "button";
      card.className = `quest-card quest-card--${quest.status}${quest.id === this.selectedId ? " is-selected" : ""}`;
      card.dataset.questId = quest.id;
      card.setAttribute("aria-pressed", String(quest.id === this.selectedId));
      card.addEventListener("click", () => this.select(quest.id));
      const eyebrow = document.createElement("span");
      eyebrow.className = "quest-card-type";
      eyebrow.textContent = QUEST_CATEGORY_LABELS[quest.category] || "NHIỆM VỤ";
      const title = document.createElement("strong");
      title.textContent = quest.title;
      const status = document.createElement("span");
      status.className = `quest-card-status quest-status--${quest.status}`;
      status.textContent = statusLabels[quest.status] || "NHIỆM VỤ";
      const progress = document.createElement("span");
      progress.className = "quest-card-progress";
      progress.textContent = `${quest.objective} · ${quest.progress}/${quest.target}`;
      card.append(eyebrow, title, status, progress);
      if (quest.id === this.trackedId) card.classList.add("is-tracked");
      return card;
    });
    host.replaceChildren(...cards);
  },

  renderDetail() {
    const host = document.getElementById("quest-detail");
    if (!host) return;
    const quest = this.selectedQuest();
    if (!quest) {
      const empty = document.createElement("div");
      empty.className = "quest-detail-empty";
      empty.textContent = this.status === "error" ? this.message : "Chọn một nhiệm vụ để xem chi tiết.";
      host.replaceChildren(empty);
      return;
    }
    const header = document.createElement("div");
    header.className = "quest-detail-heading";
    const category = document.createElement("span");
    category.className = "quest-card-type";
    category.textContent = QUEST_CATEGORY_LABELS[quest.category] || "NHIỆM VỤ";
    if (quest.chain) category.textContent += ` · ${quest.chain.name} · BƯỚC ${quest.chain.step}`;
    const title = document.createElement("h3");
    title.textContent = quest.title;
    const summary = document.createElement("p");
    summary.className = "quest-summary";
    summary.textContent = quest.summary;
    header.append(category, title, summary);

    const metadata = document.createElement("div");
    metadata.className = "quest-metadata";
    metadata.append(this.makeMeta("NGƯỜI GIAO", quest.giver), this.makeMeta("KHU VỰC", quest.location));
    if (quest.turnInNpc) metadata.append(this.makeMeta("NGƯỜI NHẬN TRẢ", `${quest.turnInNpc.name} · ${quest.turnInNpc.mapName}`));

    const objective = document.createElement("section");
    objective.className = "quest-objective";
    const objectiveHeading = document.createElement("div");
    objectiveHeading.className = "quest-section-heading";
    const objectiveTitle = document.createElement("strong");
    objectiveTitle.textContent = "MỤC TIÊU";
    const counter = document.createElement("span");
    counter.textContent = `${quest.progress} / ${quest.target}`;
    objectiveHeading.append(objectiveTitle, counter);
    const objectiveText = document.createElement("p");
    objectiveText.textContent = quest.objective;
    const progress = document.createElement("div");
    progress.className = "quest-progress-track";
    progress.setAttribute("role", "progressbar");
    progress.setAttribute("aria-label", quest.objective);
    progress.setAttribute("aria-valuemin", "0");
    progress.setAttribute("aria-valuemax", String(quest.target));
    progress.setAttribute("aria-valuenow", String(quest.progress));
    const fill = document.createElement("span");
    fill.className = "quest-progress-fill";
    fill.style.width = `${Math.min(100, Math.round((quest.progress / Math.max(1, quest.target)) * 100))}%`;
    progress.appendChild(fill);
    objective.append(objectiveHeading, objectiveText, progress);

    if (quest.status === "locked") {
      const lockedNote = document.createElement("p");
      lockedNote.className = "quest-locked-note";
      lockedNote.textContent = quest.requiresQuestTitle
        ? `Hoàn thành “${quest.requiresQuestTitle}” để mở nhiệm vụ này.`
        : "Hoàn thành nhiệm vụ trước để mở nhiệm vụ này.";
      objective.appendChild(lockedNote);
    }

    const requirements = quest.requirements?.length ? this.makeRequirements(quest.requirements) : null;

    const rewardSection = document.createElement("section");
    rewardSection.className = "quest-reward-section";
    const rewardHeading = document.createElement("div");
    rewardHeading.className = "quest-section-heading";
    rewardHeading.textContent = "PHẦN THƯỞNG";
    const rewards = document.createElement("div");
    rewards.className = "quest-rewards";
    (quest.rewards || []).forEach((reward) => {
      const item = document.createElement("div");
      item.className = "quest-reward";
      const icon = document.createElement("span");
      icon.className = `pixel-icon ${reward.icon || "icon-bag"}`;
      icon.setAttribute("aria-hidden", "true");
      const label = document.createElement("span");
      label.textContent = reward.label || "Phần thưởng";
      item.append(icon, label);
      rewards.appendChild(item);
    });
    rewardSection.append(rewardHeading, rewards);

    const action = document.createElement("button");
    action.type = "button";
    action.className = "quest-action";
    action.disabled = this.busy;
    const npc = this.npcFor(quest);
    if (this.busy) action.textContent = "Đang xử lý…";
    else if (npc) {
      const verb = quest.status === "ready" ? "trả" : "nhận";
      action.textContent = npc.mapCode === S.mapCode ? `Đi đến ${npc.name} để ${verb}` : `Đi đến ${npc.name} (${npc.mapName}) để ${verb}`;
      action.addEventListener("click", () => this.guide(quest));
    } else if (quest.status === "available") {
      action.textContent = "Nhận nhiệm vụ";
      action.addEventListener("click", () => this.acceptSelected());
    } else if (quest.status === "ready") {
      action.textContent = "Nhận thưởng";
      action.addEventListener("click", () => this.claimSelected());
    } else if (quest.status === "locked") {
      action.textContent = "Chưa mở khóa";
      action.disabled = true;
    } else if (quest.status === "active") {
      action.textContent = quest.id === this.trackedId ? "Bỏ theo dõi" : "Theo dõi nhiệm vụ";
      action.setAttribute("aria-pressed", String(quest.id === this.trackedId));
      action.addEventListener("click", () => this.toggleTrack());
    } else {
      action.textContent = "Đã hoàn tất";
      action.disabled = true;
    }

    const footer = document.createElement("div");
    footer.className = "quest-detail-footer";
    if (quest.status === "active" && quest.destination) {
      const go = document.createElement("button");
      go.type = "button";
      go.className = "quest-action";
      go.textContent = "Tự tìm đường";
      go.title = `Đi đến ${this.areaText(quest.destination)}`;
      go.addEventListener("click", () => this.guide(quest));
      footer.appendChild(go);
    }
    footer.appendChild(action);
    host.replaceChildren(header, metadata, ...(requirements ? [requirements] : []), objective, rewardSection, footer);
  },

  // Nút nhận vẫn bấm được: máy chủ kiểm lại điều kiện, tránh khóa nhầm khi số liệu trên màn đã cũ.
  makeRequirements(requirements) {
    const section = document.createElement("section");
    section.className = "quest-requirement-section";
    const heading = document.createElement("div");
    heading.className = "quest-section-heading";
    heading.textContent = "YÊU CẦU NHẬN (PHÍ BỊ TRỪ KHI NHẬN)";
    const list = document.createElement("ul");
    list.className = "quest-requirements";
    requirements.forEach((requirement) => {
      const row = document.createElement("li");
      row.className = requirement.met ? "is-met" : "is-unmet";
      row.textContent = `${requirement.met ? "✓" : "✗"} ${requirement.label}`;
      list.appendChild(row);
    });
    section.append(heading, list);
    return section;
  },

  makeMeta(label, value) {
    const block = document.createElement("div");
    block.className = "quest-meta-block";
    const labelEl = document.createElement("span");
    labelEl.textContent = label;
    const valueEl = document.createElement("strong");
    valueEl.textContent = value || "—";
    block.append(labelEl, valueEl);
    return block;
  },

  acceptSelected() {
    const quest = this.selectedQuest();
    if (!quest || quest.status !== "available") return;
    return this.mutate("accept", quest.id);
  },

  claimSelected() {
    const quest = this.selectedQuest();
    if (!quest || quest.status !== "ready") return;
    return this.mutate("claim", quest.id);
  },

  toggleTrack() {
    const quest = this.selectedQuest();
    if (!quest || quest.status !== "active") return;
    return this.mutate("track", quest.id);
  },

  async untrack() {
    const questId = this.trackedId;
    if (!questId || !this.quests.some((quest) => quest.id === questId && quest.status === "active")) return;
    this.dismissedTrackerQuestId = questId;
    await this.mutate("track", questId);
    if (this.trackedId === questId) this.dismissedTrackerQuestId = null;
    this.renderTracker();
  },
};

QuestUI.init();
