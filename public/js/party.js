// ════════════════════════════════════════════════════════════════════════════════════════
// FILE: public/js/party.js
// Hệ thống Tổ Đội (Party UI) phía client: đồng bộ server-authoritative qua Net.command('party.*').
// Chỉ cập nhật DOM theo sự kiện (party_state / party_member_vitals / party_invite), không chạy trong loop render.
// ════════════════════════════════════════════════════════════════════════════════════════

const PartyUI = {
  _inviteTimer: null,
  _hudBound: false,

  reset() {
    clearTimeout(this._inviteTimer);
    this._inviteTimer = null;
    if (typeof S !== "undefined") {
      S.party = null;
      S.partyInvite = null;
    }
    this.render();
    this.renderInvite();
  },

  _bindHudEvents(el) {
    if (this._hudBound || !el || typeof el.addEventListener !== "function") return;
    this._hudBound = true;
    el.addEventListener("click", (event) => {
      const btn = event.target?.closest?.("[data-kick-user]");
      if (!btn) return;
      const uid = btn.getAttribute("data-kick-user");
      if (uid) this.kick(uid);
    });
  },

  _escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      "\"": "&quot;",
      "'": "&#39;",
    }[ch]));
  },

  _myUserId() {
    return S.session?.user?.id || S.player?.userId || null;
  },

  isTeammate(actor) {
    const members = S.party?.members;
    if (!actor || !Array.isArray(members) || !members.length) return false;
    const actorUid = actor.userId ? String(actor.userId) : "";
    const actorSid = actor.id || actor.socketId ? String(actor.id || actor.socketId) : "";
    for (let i = 0; i < members.length; i += 1) {
      const m = members[i];
      if (!m) continue;
      if (actorUid && m.userId && String(m.userId) === actorUid) return true;
      if (actorSid && m.socketId && String(m.socketId) === actorSid) return true;
    }
    return false;
  },

  isLeader() {
    const party = S.party;
    if (!party || !Array.isArray(party.members)) return false;
    const myUid = this._myUserId();
    const mySid = typeof Net !== "undefined" && typeof Net.socketId === "function" ? Net.socketId() : null;
    if (myUid && party.leaderUserId && String(party.leaderUserId) === String(myUid)) return true;
    for (let i = 0; i < party.members.length; i += 1) {
      const m = party.members[i];
      if (m?.isLeader && mySid && m.socketId && String(m.socketId) === String(mySid)) return true;
    }
    return false;
  },

  setParty(party) {
    S.party = party && Array.isArray(party.members) && party.members.length ? party : null;
    this.render();
    if (typeof UI !== "undefined" && typeof UI.updateTargetHud === "function") {
      UI.updateTargetHud(S.target);
    }
  },

  setInvite(invite) {
    clearTimeout(this._inviteTimer);
    this._inviteTimer = null;
    S.partyInvite = invite && invite.partyId ? invite : null;
    if (S.partyInvite) {
      const remainingMs = Math.max(1000, Number(S.partyInvite.expiresAt || (Date.now() + 30000)) - Date.now());
      this._inviteTimer = setTimeout(() => {
        S.partyInvite = null;
        this.renderInvite();
      }, remainingMs);
    }
    this.renderInvite();
  },

  updateMemberVitals({ userId, socketId, hp, maxHp, mapCode, mapName }) {
    const members = S.party?.members;
    if (!Array.isArray(members) || !members.length) return;
    let matched = null;
    for (let i = 0; i < members.length; i += 1) {
      const m = members[i];
      if ((userId && String(m.userId) === String(userId)) || (socketId && m.socketId && String(m.socketId) === String(socketId))) {
        matched = m;
        break;
      }
    }
    if (!matched) return;
    if (Number.isFinite(Number(hp))) matched.hp = Number(hp);
    if (Number.isFinite(Number(maxHp))) matched.maxHp = Math.max(1, Number(maxHp));
    if (mapCode !== undefined) matched.mapCode = mapCode;
    if (mapName !== undefined) matched.mapName = mapName;

    const row = document.querySelector(`.party-row[data-party-user="${CSS.escape(String(matched.userId))}"]`);
    if (!row) return;
    const pct = Math.min(100, Math.max(0, Math.round((Math.max(0, Number(matched.hp) || 0) / Math.max(1, Number(matched.maxHp) || 1)) * 100)));
    const fill = row.querySelector("[data-party-hp-fill]");
    if (fill) fill.style.width = `${pct}%`;
    const hpText = row.querySelector("[data-party-hp-text]");
    if (hpText) hpText.textContent = `${Math.max(0, Math.floor(Number(matched.hp) || 0))}/${Math.max(1, Math.floor(Number(matched.maxHp) || 1))}`;
    const mapEl = row.querySelector("[data-party-map]");
    if (mapEl) {
      const otherMap = matched.mapCode && S.mapCode && matched.mapCode !== S.mapCode;
      mapEl.textContent = otherMap ? (matched.mapName || matched.mapCode) : "";
      mapEl.hidden = !otherMap;
    }
  },

  async _run(command, payload = {}, okMsg = null) {
    if (typeof Net === "undefined" || typeof Net.command !== "function") return null;
    const res = await Net.command(command, payload);
    if (!res?.ok) {
      UI?.notify?.(res?.error?.message || "Thao tác tổ đội thất bại.", "error");
      return res;
    }
    if (okMsg) UI?.notify?.(okMsg, "success");
    return res;
  },

  async create() {
    const res = await this._run("party.create", {}, "Đã tạo tổ đội mới.");
    if (res?.ok && res.result?.party) this.setParty(res.result.party);
    return res;
  },

  async inviteTarget() {
    const target = S.target;
    if (!target || typeof Combat === "undefined" || !Combat.isPlayerTarget(target)) {
      UI?.notify?.("Hãy chọn một người chơi để mời vào tổ đội.", "warning");
      return null;
    }
    const payload = { targetSocketId: target.id || target.socketId };
    if (target.userId) payload.targetUserId = target.userId;
    const res = await this._run("party.invite", payload, `Đã gửi lời mời tổ đội tới ${target.name || "tu sĩ"}.`);
    if (res?.ok && res.result?.party) this.setParty(res.result.party);
    return res;
  },

  async acceptInvite() {
    const invite = S.partyInvite;
    if (!invite) return null;
    const res = await this._run("party.accept", { partyId: invite.partyId }, "Đã gia nhập tổ đội.");
    this.setInvite(null);
    if (res?.ok && res.result?.party) this.setParty(res.result.party);
    return res;
  },

  async declineInvite() {
    const invite = S.partyInvite;
    this.setInvite(null);
    if (!invite) return null;
    return this._run("party.decline", { partyId: invite.partyId });
  },

  async leave() {
    const res = await this._run("party.leave", {}, "Đã rời tổ đội.");
    if (res?.ok) this.setParty(null);
    return res;
  },

  async kick(userId) {
    if (!userId) return null;
    const res = await this._run("party.kick", { targetUserId: userId });
    if (res?.ok && res.result?.party) this.setParty(res.result.party);
    return res;
  },

  async disband() {
    const res = await this._run("party.disband", {}, "Đã giải tán tổ đội.");
    if (res?.ok) this.setParty(null);
    return res;
  },

  async sync() {
    const res = await Net.command("party.sync", {});
    if (res?.ok) this.setParty(res.result?.party || null);
    return res;
  },

  _profShort(prof) {
    if (prof === "MELEE") return "Cận";
    if (prof === "ARCHER") return "Cung";
    if (prof === "MAGE") return "Pháp";
    return "Tu";
  },

  render() {
    const el = document.getElementById("party-hud");
    if (!el) return;
    this._bindHudEvents(el);
    const party = S.party;
    if (!party || !Array.isArray(party.members) || !party.members.length) {
      el.classList?.add?.("is-solo");
      el.innerHTML = `<div class="party-head party-solo"><span>👥 Tổ đội</span><button class="party-btn" type="button" onclick="PartyUI.create()">+</button></div>`;
      return;
    }
    el.classList?.remove?.("is-solo");
    const leader = this.isLeader();
    const myUid = this._myUserId();
    const mySid = typeof Net !== "undefined" && typeof Net.socketId === "function" ? Net.socketId() : null;
    const maxSize = Number(party.maxSize) || 4;
    const rows = party.members.map((m) => {
      const isMe = (myUid && String(m.userId) === String(myUid)) || (mySid && m.socketId && String(m.socketId) === String(mySid));
      const hp = Math.max(0, Math.floor(Number(m.hp) || 0));
      const maxHp = Math.max(1, Math.floor(Number(m.maxHp) || 1));
      const pct = Math.min(100, Math.max(0, Math.round((hp / maxHp) * 100)));
      const otherMap = m.mapCode && S.mapCode && m.mapCode !== S.mapCode;
      const safeUid = this._escapeHtml(m.userId);
      const kickBtn = leader && !isMe
        ? `<button class="party-kick" type="button" title="Mời rời đội" aria-label="Mời rời đội" data-kick-user="${safeUid}">✕</button>`
        : "";
      return `<div class="party-row${isMe ? " is-me" : ""}" data-party-user="${safeUid}">`
        + `<div class="party-row-top">`
        + `<span class="party-name">${m.isLeader ? "👑 " : ""}${this._escapeHtml(m.name)}</span>`
        + `<span class="party-prof">${this._profShort(m.profession)}</span>`
        + kickBtn
        + `</div>`
        + `<div class="party-hp-bar"><div class="party-hp-fill" data-party-hp-fill style="width:${pct}%"></div><span class="party-hp-text" data-party-hp-text>${hp}/${maxHp}</span></div>`
        + `<span class="party-map" data-party-map${otherMap ? "" : " hidden"}>${otherMap ? this._escapeHtml(m.mapName || m.mapCode) : ""}</span>`
        + `</div>`;
    }).join("");
    const actions = leader
      ? `<button class="party-btn party-btn-danger" type="button" onclick="PartyUI.disband()">Giải tán</button>`
      : `<button class="party-btn" type="button" onclick="PartyUI.leave()">Rời</button>`;
    el.innerHTML = `<div class="party-head"><span>👥 Tổ đội (${party.members.length}/${maxSize})</span><div class="party-actions">${actions}</div></div><div class="party-list">${rows}</div>`;
  },

  renderInvite() {
    const el = document.getElementById("party-invite-banner");
    if (!el) return;
    const invite = S.partyInvite;
    if (!invite) {
      el.hidden = true;
      el.innerHTML = "";
      return;
    }
    el.hidden = false;
    el.innerHTML = `<span class="party-invite-text">👥 <b>${this._escapeHtml(invite.inviterName)}</b> mời bạn vào tổ đội (${Number(invite.memberCount) || 1}/${Number(invite.maxSize) || 4})</span>`
      + `<div class="party-invite-actions">`
      + `<button class="party-btn party-btn-accept" type="button" onclick="PartyUI.acceptInvite()">Chấp nhận</button>`
      + `<button class="party-btn" type="button" onclick="PartyUI.declineInvite()">Từ chối</button>`
      + `</div>`;
  },
};

if (typeof window !== "undefined") window.PartyUI = PartyUI;
