// ════════════════════════════════════════════════════════════════════════════════════════
// FILE: public/js/ui.js
// 1. DÙNG ĐỂ LÀM GÌ:
//    - Quản lý giao diện người dùng (HUD/UI Controller): Cập nhật thông số nhân vật (HP, MP,
//      tu vi, cảnh giới, linh căn, OVR), hiển thị Target HUD mục tiêu, quản lý các modal menu
//      hành trang (KPAH Modal), tooltip vật phẩm, thanh chat và màn hình loading.
// 2. CẤU HÌNH LIÊN QUAN:
//    - CFG.INV_MAX, CFG.REALMS, Linh_CAN, TC.
//    - Phụ thuộc: State (S), Combat, SkillSystem, Net.
// 3. XỬ LÝ VẤN ĐỀ NÀO:
//    - Đồng bộ mượt mà trạng thái từ S.player và S.target lên DOM.
//    - Tối ưu DOM repaint: Cache hash trang bị, chỉ vẽ lại trang bị khi mở modal hoặc có thay đổi.
// ════════════════════════════════════════════════════════════════════════════════════════

// Bộ tranh kỹ năng bank-v1: mỗi chiêu một tranh riêng (64×64). Chiêu chưa có tranh dùng ô icon theo hệ ở dưới.
const SKILL_ART_CODES = new Set([
  "am_chu", "am_tam_phap", "am_thich", "am_thuc", "bac_hai_trieu_sinh", "bach_hoa_lao",
  "bach_kiem_tran", "bang_lien_tran", "bang_tien", "bao_phong_tuyet_vuc", "cam_lo_hoi_sinh", "chan_hoa_chien_tam",
  "co_moc_long_nha", "cuu_diem_phan_khong", "cuu_tang_phong", "cuu_thien_bang", "cuu_tieu_loi_kiep", "cuu_u_am_gioi",
  "da_anh_tram", "dia_chan_lien_hoan", "dia_mach", "dien_lien", "han_tinh_thich", "han_tri",
  "hoa_cau", "hoa_tam_phap", "hoa_vu_luu_tinh", "hoa_vuc", "hoa_yem", "huyen_am_ngung_than",
  "huyen_nham_ho_the", "huyen_thuy_ho_mach", "kim_cuong_chien_y", "kim_kich", "kim_luan", "kim_sat_thanh",
  "kim_tam_phap", "kim_tien_lien_xa", "lien_hoa", "loan_phong", "loi_dinh_ket_tran", "loi_ho",
  "loi_kich", "loi_tam_phap", "loi_vuc", "luu_van_khinh_bo", "moc_duong", "moc_hon_don",
  "moc_lao", "moc_tam_phap", "ngu_hanh_kich", "nham_thach_quyen", "nhat_diem", "nhat_quang_hoi_menh",
  "pha_giap", "phan_thien", "phong_bo", "phong_liet_tram", "phong_lieu", "phong_nhan",
  "phong_tam_phap", "quang_dao", "quang_tam_phap", "quang_toc", "re_moc", "sinh_truong",
  "son_chan", "son_ha_dai_than", "thach_luyen", "thanh_dang_thich", "thanh_phong", "thanh_quang_tran",
  "thanh_tam", "thanh_tay", "thien_canh", "thien_hoa_lien", "thien_loi", "thien_loi_kim_giap",
  "thien_nhan_pha_khong", "thien_phong_truyen", "thien_quang", "thien_son_tran_nguc", "thien_tinh_giang_the", "thiet_ho",
  "tho_giap", "tho_kich", "tho_tam_phap", "thuc_hon", "thuy_khien", "thuy_luu",
  "thuy_tam_phap", "thuyet_hai", "tinh_loc", "tinh_quang_thich", "tu_dien_xuyen_tam", "u_hon_ket_gioi",
  "u_minh", "van_hon_phe_tam", "van_kim_tram", "van_loi_thien_phat", "van_moc_thanh", "xich_diem_chi",
]);

// Preserve the BE skill ID; this alias only selects its existing artwork filename.
const SKILL_ART_CODE_ALIASES = Object.freeze({ "cửu_u_am_gioi": "cuu_u_am_gioi" });

// ── Icon kỹ năng ────────────────────────────────────────────────────────────
// Ô nền phẳng theo hệ (linh căn) + một biểu tượng đơn giản cho biết chiêu thức thuộc loại nào
// (chém, tên, búa, thương, cầu phép, nổ diện rộng, hồi phục, lá chắn, khống chế...).
// Mỗi hệ chỉ dùng 3 tông màu dịu để nhìn rõ ở cỡ nhỏ; tên và mô tả đầy đủ nằm ở thẻ chi tiết kỹ năng.
const SKILL_ICON_TONES = Object.freeze({
  KIM: { bg: "#272a33", mid: "#8f98aa", light: "#e6eaf2" },
  MOC: { bg: "#1d2d20", mid: "#58935a", light: "#d2ebc2" },
  THUY: { bg: "#1a2b39", mid: "#4a8db3", light: "#c4e4f3" },
  HOA: { bg: "#34211f", mid: "#c0644c", light: "#f6d2b4" },
  THO: { bg: "#30261a", mid: "#a07f45", light: "#efdcae" },
  PHONG: { bg: "#1b302f", mid: "#4aa596", light: "#c8f0e6" },
  LOI: { bg: "#292641", mid: "#8670d0", light: "#e3dafb" },
  QUANG: { bg: "#38311c", mid: "#c9a73a", light: "#fff0b9" },
  AM: { bg: "#231f2d", mid: "#7b629d", light: "#d4c6ea" },
  COMMON: { bg: "#26272b", mid: "#8c8e98", light: "#e8e6df" },
});

const SKILL_ICON_GLYPHS = Object.freeze({
  blade: (t) => `<path d="M10 18L23 5L28 4L27 9L14 22Z" fill="${t.light}"/><path d="M9 15L17 23L15 25L7 17Z" fill="${t.mid}"/><path d="M10 22L12 24L7 29L5 27Z" fill="${t.mid}"/>`,
  crescent: (t) => `<path d="M24 4C14 5 7 12 7 20C7 25 11 29 17 29C12 26 11 20 14 15C16 11 20 8 24 4Z" fill="${t.light}"/><path d="M26 9C21 12 18 16 18 20C18 23 19 25 21 27C25 26 28 22 28 17C28 14 27 11 26 9Z" fill="${t.mid}"/>`,
  orb: (t) => `<circle cx="17" cy="15" r="9.5" fill="${t.mid}"/><circle cx="17" cy="15" r="6" fill="${t.light}"/><circle cx="14.5" cy="12.5" r="2" fill="${t.mid}" opacity=".55"/><path d="M4 28L9 22L11 24Z" fill="${t.mid}"/><path d="M8 29L12 25L13.5 26.5Z" fill="${t.mid}" opacity=".7"/>`,
  arrow: (t) => `<path d="M5 25L7 27L22 12L20 10Z" fill="${t.mid}"/><path d="M28 4L17 7L25 15Z" fill="${t.light}"/><path d="M4 20L12 28L4 28Z" fill="${t.mid}"/>`,
  hammer: (t) => `<g transform="rotate(35 16 16)"><rect x="14" y="12" width="4" height="17" fill="${t.mid}"/><rect x="7" y="4" width="18" height="10" fill="${t.light}"/><rect x="7" y="11" width="18" height="3" fill="${t.mid}"/></g>`,
  spear: (t) => `<path d="M4 26L6 28L23 11L21 9Z" fill="${t.mid}"/><path d="M29 3L17 7L25 15Z" fill="${t.light}"/><path d="M12 22L9 17L7 19Z" fill="${t.mid}"/>`,
  burst: (t) => `<path d="M27 16L20.6 17.9L23.8 23.8L17.9 20.6L16 27L14.1 20.6L8.2 23.8L11.4 17.9L5 16L11.4 14.1L8.2 8.2L14.1 11.4L16 5L17.9 11.4L23.8 8.2L20.6 14.1Z" fill="${t.mid}"/><circle cx="16" cy="16" r="4" fill="${t.light}"/>`,
  flame: (t) => `<path d="M16 4C20 10 25 13 25 19C25 24 21 28 16 28C11 28 7 24 7 19C7 15 10 13 11 10C13 12 14 13 15 13C15 10 15 7 16 4Z" fill="${t.mid}"/><path d="M16 15C18 18 21 19 21 22C21 25 19 26 16 26C13 26 11 25 11 22C11 19 14 18 16 15Z" fill="${t.light}"/>`,
  heal: (t) => `<path d="M13 5h6v8h8v6h-8v8h-6v-8H5v-6h8z" fill="${t.light}"/><rect x="24" y="5" width="3" height="3" fill="${t.mid}"/><rect x="5" y="24" width="3" height="3" fill="${t.mid}"/>`,
  shield: (t) => `<path d="M16 4L26 8V16C26 21 21 25 16 28C11 25 6 21 6 16V8Z" fill="${t.mid}"/><path d="M16 8L22 10.5V16C22 19 19.5 21.5 16 24C12.5 21.5 10 19 10 16V10.5Z" fill="${t.light}"/>`,
  buff: (t) => `<path d="M16 5L26 14L22 18L16 12.5L10 18L6 14Z" fill="${t.light}"/><path d="M16 14L26 23L22 27L16 21.5L10 27L6 23Z" fill="${t.mid}"/>`,
  curse: (t) => `<path d="M7 14A9 9 0 0 1 25 14V18A3 3 0 0 1 22 21V26H10V21A3 3 0 0 1 7 18Z" fill="${t.light}"/><rect x="11" y="12" width="4" height="5" fill="${t.bg}"/><rect x="17" y="12" width="4" height="5" fill="${t.bg}"/><path d="M16 18L14.5 21H17.5Z" fill="${t.bg}"/><rect x="13" y="23" width="1.2" height="3" fill="${t.bg}"/><rect x="17.8" y="23" width="1.2" height="3" fill="${t.bg}"/>`,
  stun: (t) => `<path d="M18 3L8 17H15L13 29L24 13H17Z" fill="${t.light}"/><rect x="5" y="6" width="3" height="3" fill="${t.mid}"/><rect x="24" y="22" width="3" height="3" fill="${t.mid}"/>`,
  chain: (t) => `<g fill="none" stroke-width="3.2"><rect x="3.5" y="16" width="16" height="9" rx="4.5" transform="rotate(-45 11.5 20.5)" stroke="${t.mid}"/><rect x="12.5" y="7" width="16" height="9" rx="4.5" transform="rotate(-45 20.5 11.5)" stroke="${t.light}"/></g>`,
  slow: (t) => `<path d="M8 4H24V7C24 12 19 14 16 16C19 18 24 20 24 25V28H8V25C8 20 13 18 16 16C13 14 8 12 8 7Z" fill="${t.mid}"/><path d="M11 7H21C21 10 18 12 16 13C14 12 11 10 11 7Z" fill="${t.light}"/><path d="M11 25H21C21 22 18 20 16 19C14 20 11 22 11 25Z" fill="${t.light}"/>`,
  breakArmor: (t) => `<path d="M16 4L26 8V16C26 21 21 25 16 28C11 25 6 21 6 16V8Z" fill="${t.mid}"/><path d="M17.5 5L13 13L18 15L12.5 25" fill="none" stroke="${t.bg}" stroke-width="2.4"/><path d="M17.5 5L13 13L18 15L12.5 25" fill="none" stroke="${t.light}" stroke-width=".8"/>`,
  drop: (t) => `<path d="M16 4C20 10 24 14 24 19C24 24 20 28 16 28C12 28 8 24 8 19C8 14 12 10 16 4Z" fill="${t.mid}"/><ellipse cx="12.6" cy="19.5" rx="1.8" ry="3.4" fill="${t.light}"/>`,
  ring: (t) => `<path d="M16 5A11 11 0 1 1 8.2 8.2" fill="none" stroke="${t.mid}" stroke-width="3.2"/><circle cx="16" cy="16" r="4" fill="${t.light}"/><rect x="5" y="4" width="3" height="3" fill="${t.mid}"/>`,
});

// Hiệu ứng đặc trưng của chiêu → biểu tượng. Chiêu có dạng vũ khí/VFX riêng (tên, búa, thương...) ưu tiên dạng đó.
const SKILL_EFFECT_GLYPHS = Object.freeze({
  heal: "heal", buff_hp_regen: "heal", buff_vitals: "heal", shield: "shield", cleanse: "drop", restore_mp: "drop",
  stun: "stun", root: "chain", slow: "slow", armor_break: "breakArmor", burn: "flame", curse: "curse",
});
const SKILL_FORM_GLYPHS = Object.freeze({
  arrow: "arrow", "arrow-volley": "arrow", "crossbow-bolt": "arrow", bow: "arrow", crossbow: "arrow",
  "piercing-thrust": "spear", spear: "spear", "mountain-slam": "hammer", hammer: "hammer", mace: "hammer",
  crescent: "crescent", blade: "blade", shatter: "burst", fireball: "orb",
});

const UI = {
  _lastEqHash: "",
  selectedInventoryIndex: -1,
  _lastLog: { msg: "", at: 0, node: null, count: 0 },
  inventoryCapacity(player = S.player) {
    const invBase = CFG.INV_BASE || 40;
    const invMax = CFG.INV_MAX || 80;
    return Math.min(invMax, Math.max(invBase, Number(player?.inventoryCapacity || invBase)));
  },
  pixelIconClass(item = {}, slotHint = "") {
    if (slotHint === "skill") return "skill-art-icon";
    // Classify only canonical fields. Names such as "thao" must never match "ao".
    const slot = String(item.slot || slotHint).replace(/^slot-/, "").toLowerCase();
    const slots = {
      weapon: "icon-sword", hat: "icon-helmet", helmet: "icon-helmet",
      armor: "icon-armor", pants: "icon-unknown", boots: "icon-boots",
      ring: "icon-ring", amulet: "icon-talisman", belt: "icon-unknown", gem: "icon-spirit-stone", mount: "icon-boots",
    };
    if (slots[slot]) return slots[slot];
    const type = String(item.type || item.loai || "").toUpperCase();
    if (type === "STONE" || type === "ELEMSTONE") return "icon-spirit-stone";
    if (type === "MATERIAL" || type === "HERB") return "icon-herb";
    if (type === "LINDAN" || type === "BREAKTHROUGH_PILL") return "icon-pill";
    if (type === "POTION" || type === "CONSUME") {
      if (Number(item.healHp) > 0 || Number(item.regenHpPerSec) > 0) return "icon-potion-hp";
      if (Number(item.healMp) > 0) return "icon-potion-mp";
      return "icon-pill";
    }
    return "icon-unknown";
  },
  itemImageSource(source) {
    if (typeof source !== "string") return "";
    const trimmed = source.trim();
    if (!trimmed) return "";
    if (/^(?:\.\/|\/)?assets\/[A-Za-z0-9_/-]+\.(?:png|svg|webp)$/.test(trimmed)) return trimmed;
    if (trimmed.length <= 24000 && /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(trimmed)) return trimmed;
    return "";
  },
  createPixelIcon(item, slotHint = "", extraClass = "") {
    const icon = document.createElement("span");
    if (slotHint === "skill") {
      icon.className = `pixel-icon ${this.pixelIconClass(item, slotHint)}${extraClass ? ` ${extraClass}` : ""}`;
      icon.setAttribute("aria-hidden", "true");
      this.applySkillIcon(icon, item);
      return icon;
    }
    const rawCustom = item && (item.img || (typeof item.icon === "string" && (item.icon.includes("/") || item.icon.endsWith(".png") || item.icon.endsWith(".svg")) ? item.icon : ""));
    const catalogCode = item?.itemCode || item?.id;
    const customImg = this.itemImageSource(rawCustom)
      || this.itemImageSource(catalogCode ? `./assets/items/catalog-v2/${String(catalogCode).toLowerCase()}.png` : "");
    const artClass = customImg ? "item-image-icon" : `${this.pixelIconClass(item, slotHint)} item-art-icon`;
    icon.className = `pixel-icon ${artClass}${extraClass ? ` ${extraClass}` : ""}`;
    icon.setAttribute("aria-hidden", "true");
    if (customImg) {
      icon.style.backgroundImage = `url("${customImg}")`;
      icon.style.backgroundPosition = "center center";
      icon.style.backgroundSize = "contain";
      icon.style.backgroundRepeat = "no-repeat";
    }
    return icon;
  },
  skillImageSource(skill) {
    const source = skill?.img;
    const isAsset = typeof source === "string" && /^(?:\.\/|\/)?assets\/skills\/[a-zA-Z0-9_/-]+\.(?:png|svg)$/.test(source);
    const isGenerated = typeof source === "string" && source.length <= 24000 && /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(source);
    if (isAsset || isGenerated) return source;
    const sourceCode = String(skill?.code || skill?.id || skill?.maNangLuc || "").toLowerCase();
    const code = SKILL_ART_CODE_ALIASES[sourceCode] || sourceCode;
    if (SKILL_ART_CODES.has(code)) return `./assets/skills/bank-v1/${code}.png`;
    // Chưa có tranh riêng: không mượn tranh của chiêu khác (dễ nhầm lẫn), dùng ô icon theo hệ + loại chiêu (skillGlyphUri).
    return "";
  },
  // Tông màu theo hệ của chiêu: dùng làm màu nhấn (viền, ánh sáng, tia lửa) trên thanh kỹ năng.
  skillTone(skill) {
    const element = String(skill?.linhCan || skill?.element || "").toUpperCase();
    return SKILL_ICON_TONES[element] || SKILL_ICON_TONES.COMMON;
  },
  // Chọn biểu tượng theo cách chiêu thức hoạt động: dạng vũ khí/VFX → hiệu ứng đặc trưng → cầu phép/chém, đơn/diện rộng.
  skillGlyphKey(skill = {}) {
    const category = String(skill.category || "").toUpperCase();
    const effect = String(skill.effect || skill.sfx_code || "").toLowerCase();
    if (category === "PASSIVE" || effect === "passive") return "ring";
    const weapon = Array.isArray(skill.weaponKinds) ? String(skill.weaponKinds[0] || "").toLowerCase() : "";
    const form = SKILL_FORM_GLYPHS[String(skill.vfxForm || "").toLowerCase()] || SKILL_FORM_GLYPHS[weapon];
    if (form) return form;
    if (SKILL_EFFECT_GLYPHS[effect]) return SKILL_EFFECT_GLYPHS[effect];
    if (effect.startsWith("buff_")) return "buff";
    const magic = String(skill.damageType || skill.type || "").toUpperCase() === "MAGIC";
    const aoe = Number(skill.aoeR ?? skill.dienRong ?? 0) > 0 || skill.aoe === true;
    if (aoe) return magic ? "burst" : "crescent";
    return magic ? "orb" : "blade";
  },
  skillGlyphUri(skill) {
    const element = String(skill?.linhCan || skill?.element || "").toUpperCase();
    const toneKey = SKILL_ICON_TONES[element] ? element : "COMMON";
    const glyphKey = this.skillGlyphKey(skill);
    const cacheKey = `${toneKey}:${glyphKey}`;
    this._skillGlyphCache ||= new Map();
    let uri = this._skillGlyphCache.get(cacheKey);
    if (!uri) {
      const tone = SKILL_ICON_TONES[toneKey];
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect x="1" y="1" width="30" height="30" rx="3" fill="${tone.bg}" stroke="${tone.mid}" stroke-opacity=".5"/>${SKILL_ICON_GLYPHS[glyphKey](tone)}</svg>`;
      uri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
      this._skillGlyphCache.set(cacheKey, uri);
    }
    return uri;
  },
  applySkillIcon(element, skill) {
    const img = skill ? (this.skillImageSource(skill) || this.skillGlyphUri(skill)) : "";
    element.classList.toggle("skill-art-icon", Boolean(img));
    element.style.backgroundImage = img ? `url("${img}")` : "";
    element.style.backgroundPosition = img ? "center" : "";
    element.style.backgroundSize = img ? "contain" : "";
    element.style.backgroundRepeat = img ? "no-repeat" : "";
  },
  toggleKpahMenu() {
    if (typeof Sound !== "undefined") Sound.play("click");
    const el = document.getElementById("kpah-menu-modal");
    if (el) el.style.display = (el.style.display === "none") ? "flex" : "none";
    if (el?.style.display === "flex") {
      SkillSystem.loadBook();
      UI.renderEquipment(true);
    } else {
      this.hideTip();
    }
  },
  showDeathModal() {
    const modal = document.getElementById("death-modal");
    if (!modal) return;
    modal.style.display = "flex";
    const button = document.getElementById("death-respawn-btn");
    if (button) {
      button.disabled = false;
      button.focus();
    }
    const currentPlayer = typeof S !== "undefined" ? S?.player : null;
    const currentXu = Math.max(0, Math.floor(Number(currentPlayer?.xu || 0)));
    const realmStt = Math.max(1, Math.floor(Number(currentPlayer?.canhGioi?.stt || currentPlayer?.realm || 1)));
    const fee = typeof calcDeathXuPenalty === "function"
      ? calcDeathXuPenalty(currentXu, realmStt)
      : Math.min(currentXu, Math.min(500, 20 * realmStt));
    const msg = currentPlayer
      ? (fee > 0
        ? `Lộ phí hồi sinh dự kiến: -${fee} xu (giữ nguyên tu vi). Bấm Hồi Sinh khi sẵn sàng.`
        : "Hành trang đang 0 xu — hồi sinh miễn phí, giữ nguyên tu vi. Bấm Hồi Sinh khi sẵn sàng.")
      : "Bấm Hồi Sinh khi sẵn sàng.";
    this.setDeathMessage(msg);
  },
  hideDeathModal() {
    const modal = document.getElementById("death-modal");
    if (modal) modal.style.display = "none";
  },
  setDeathMessage(message) {
    const text = document.getElementById("death-message");
    if (text) text.textContent = String(message || "");
  },
  toggleChat() {
    if (typeof Sound !== "undefined") Sound.play("click");
    const el = document.getElementById("chat-bar");
    if (el) {
      el.style.display = (el.style.display === "none") ? "flex" : "none";
      if (el.style.display === "flex") {
        document.getElementById("chat-inp").focus();
      }
    }
  },
  async toggleContinent() {
    if (typeof Sound !== "undefined") Sound.play("click");
    const el = document.getElementById("continent-modal");
    if (!el) return;
    const opening = el.style.display === "none";
    el.style.display = opening ? "flex" : "none";
    if (!opening || this._continentLoaded) return;
    try {
      const data = await Net.get(API.PATHS.worlds.structure);
      const regions = document.getElementById("continent-regions");
      document.getElementById("continent-name").textContent = data.name || "Đại lục";
      document.getElementById("continent-summary").textContent = data.description || "Địa đồ đang được cập nhật.";
      const regionNodes = (data.regions || []).map((region) => {
        const sec = document.createElement("section");
        sec.className = "continent-region";
        const titleDiv = document.createElement("div");
        titleDiv.className = "region-title";
        const titleBold = document.createElement("b");
        titleBold.textContent = String(region?.name || "");
        const titleDesc = document.createElement("span");
        titleDesc.textContent = String(region?.description || "");
        titleDiv.append(titleBold, titleDesc);

        const mapsDiv = document.createElement("div");
        mapsDiv.className = "continent-maps";
        for (const map of region?.maps || []) {
          const mapCard = document.createElement("div");
          mapCard.className = `continent-map ${map?.playable ? "playable" : "planned"}`;
          const badge = document.createElement("span");
          badge.className = "map-status";
          badge.textContent = map?.playable ? "Đang mở" : "Quy hoạch";
          const mapName = document.createElement("b");
          mapName.textContent = String(map?.name || "");
          const mapMeta = document.createElement("small");
          mapMeta.textContent = `${String(map?.type || "")} · Lv ${Number(map?.level || 1)}`;
          mapCard.append(badge, mapName, mapMeta);
          mapsDiv.appendChild(mapCard);
        }
        sec.append(titleDiv, mapsDiv);
        return sec;
      });
      regions.replaceChildren(...regionNodes);
      this._continentLoaded = true;
    } catch (error) {
      document.getElementById("continent-summary").textContent = "Không tải được địa đồ máy chủ.";
    }
  },
  showLoading() {
    const el = document.getElementById("loading-screen");
    if (el) el.style.display = "flex";
    clearTimeout(this._loadingTimer);
    this._loadingTimer = setTimeout(() => {
      this.hideLoading();
    }, 2500);
  },
  hideLoading() {
    clearTimeout(this._loadingTimer);
    const el = document.getElementById("loading-screen");
    if (el) el.style.display = "none";
  },
  updateVitals(values = null) {
    const p = values || S.player;
    if (!p) return;
    const hp = Math.floor(Number(p.hp) || 0);
    const maxHp = Math.max(1, Math.floor(Number(p.maxHp) || 100));
    const hpText = document.getElementById("ui-hp");
    const hpBar = document.getElementById("b-hp");
    if (hpText) hpText.textContent = `${hp}/${maxHp}`;
    if (hpBar) hpBar.style.width = `${Math.min(100, Math.max(0, Math.floor((hp / maxHp) * 100)))}%`;

    const mp = Math.floor(Number(p.mp) || 0);
    const maxMp = Math.max(1, Math.floor(Number(p.maxMp) || 100));
    const mpText = document.getElementById("ui-mp");
    const mpBar = document.getElementById("b-mp");
    if (mpText) mpText.textContent = `${mp}/${maxMp}`;
    if (mpBar) mpBar.style.width = `${Math.min(100, Math.max(0, Math.floor((mp / maxMp) * 100)))}%`;

    const cultivation = Number(p.tuViHienTai ?? p.tuVi ?? p.cultivation) || 0;
    const cultivationMax = Math.max(1, Number(p.tuViLenCap ?? p.cultivationMax) || 100);
    const cultivationText = document.getElementById("ui-tu");
    const cultivationBar = document.getElementById("b-tu");
    if (cultivationText) cultivationText.textContent = `${Math.floor(cultivation)}/${Math.floor(cultivationMax)}`;
    if (cultivationBar) cultivationBar.style.width = `${Math.min(100, Math.max(0, Math.floor((cultivation / cultivationMax) * 100)))}%`;
    const xu = document.getElementById("ui-xu");
    if (xu) xu.textContent = Math.floor(Number(p.xu) || 0).toLocaleString();
    const linhThach = document.getElementById("ui-linh-thach");
    if (linhThach) linhThach.textContent = Math.floor(Number(p.linhThach) || 0).toLocaleString();
  },
  updatePosition(values = null) {
    const p = values || S.player;
    if (!p) return;
    const mapName = document.getElementById("mini-map-name");
    if (mapName) mapName.textContent = S.mapName || S.mapCode || "Bản đồ";
    const coords = document.getElementById("map-coords");
    if (coords) coords.textContent = `${Math.floor(Number(p.x) || 0)},${Math.floor(Number(p.y) || 0)}`;
  },
  updateTargetHud(target = S.target) {
    const targetEl = document.getElementById("target-hud");
    if (!targetEl) return;
    if (!target || target.dead || Number(target.hp) <= 0) {
      targetEl.style.display = "none";
      if (target && S.target === target) S.target = null;
      return;
    }
    targetEl.style.display = "block";
    const nameEl = document.getElementById("target-name");
    if (nameEl) nameEl.textContent = target.name || "Mục tiêu";
    const levelEl = document.getElementById("target-level");
    if (levelEl) levelEl.textContent = `Lv.${target.level || 1}`;
    const elemEl = document.getElementById("target-elem");
    if (elemEl) {
      const elem = target.element || (Array.isArray(target.nguHanh) ? (target.nguHanh[0] || "VÔ") : (target.nguHanh || "VÔ"));
      elemEl.textContent = elem;
      elemEl.className = `target-badge elem elem-${String(elem).toLowerCase()}`;
    }
    const avatar = document.getElementById("target-avatar");
    if (avatar) avatar.textContent = target.icon || (Combat.isPlayerTarget(target) ? "🧑" : "👾");
    const hp = Math.max(0, Math.floor(Number(target.hp ?? target.maxHp ?? 100)));
    const maxHp = Math.max(1, Math.floor(Number(target.maxHp) || 100));
    const hpBar = document.getElementById("target-hp-bar");
    if (hpBar) hpBar.style.width = `${Math.min(100, Math.max(0, Math.round((hp / maxHp) * 100)))}%`;
    const hpText = document.getElementById("target-hp-text");
    if (hpText) hpText.textContent = `${hp} / ${maxHp}`;
    const statusEl = document.getElementById("target-status");
    if (statusEl) {
      const styles = typeof MONSTER_STATUS_STYLE !== "undefined" ? MONSTER_STATUS_STYLE : {};
      const labels = (Array.isArray(target.statusEffects) ? target.statusEffects : [])
        .map((effect) => styles[effect?.type]?.label)
        .filter(Boolean);
      const text = labels.join(" · ");
      if (statusEl.textContent !== text) statusEl.textContent = text;
      statusEl.hidden = !text;
    }
  },
  update() {
    if (!S.player) return;
    const p = S.player;
    document.getElementById("ui-name").textContent = p.name;
    const profileName = document.getElementById("ui-profile-name");
    if (profileName) profileName.textContent = p.name || "Tu sĩ";
    const profileAvatar = document.getElementById("ui-profile-avatar");
    const hudAvatar = document.getElementById("ui-avatar");
    const characterSprite = `./assets/characters/cultivator-${p.gender === "FEMALE" ? "female" : "male"}.png`;
    if (hudAvatar) {
      hudAvatar.src = characterSprite;
      hudAvatar.alt = p.gender === "FEMALE" ? "Nhân vật nữ" : "Nhân vật nam";
    }
    if (profileAvatar) {
      profileAvatar.src = characterSprite;
      profileAvatar.alt = p.gender === "FEMALE" ? "Nhân vật nữ" : "Nhân vật nam";
    }
    const rootEl = document.getElementById("ui-root");
    if (rootEl) {
      rootEl.textContent = p.linhCan || p.root?.name || "Chưa định linh căn";
      rootEl.style.color = Linh_CAN[p.linhCan]?.color || p.root?.color || "#a8a4b8";
    }
    const profileRoot = document.getElementById("ui-profile-root");
    if (profileRoot) profileRoot.textContent = p.linhCan || p.root?.name || "Chưa định linh căn";
    const ovrEl = document.getElementById("ui-ovr");
    if (ovrEl) ovrEl.textContent = calcCombatPower(p).toLocaleString();
    const profileOvr = document.getElementById("ui-profile-ovr");
    if (profileOvr) profileOvr.textContent = calcCombatPower(p).toLocaleString();

    const st = document.getElementById("ui-spirit-tag");
    if (st) {
      st.textContent = `${p.linhCan} thuộc tính`;
      st.style.color = Linh_CAN[p.linhCan]?.color || "#aaa";
    }

    const role = professionOf(p.profession) || { name: "Chưa có nghề", color: "#aaaaaa" };
    for (const roleEl of [document.getElementById("ui-role"), document.getElementById("ui-profile-role")]) {
      if (!roleEl) continue;
      roleEl.textContent = role.name;
      roleEl.style.color = role.color;
      roleEl.style.textShadow = `0 0 8px ${role.color}88`;
    }

    // Realm name: ưu tiên từ canhGioi object, fallback sang CFG.REALMS
    const realmName =
      p.tenCanhGioi ||
      p.canhGioi?.tenCanhGioi ||
      (CFG.REALMS[p.realm || 0]?.tenCanhGioi) ||
      "Luyện Thể";
    
    const uiStage = document.getElementById("ui-stage");
    if (uiStage) {
      document.getElementById("ui-realm").textContent = realmName;
      uiStage.textContent = `Tầng ${p.tangTuVi}`;
    } else {
      // Nếu không có ui-stage (KPAH HUD), gộp chung vào ui-realm
      const uiRealm = document.getElementById("ui-realm");
      if (uiRealm) uiRealm.textContent = `${realmName} - Tầng ${p.tangTuVi}`;
    }
    const profileRealm = document.getElementById("ui-profile-realm");
    if (profileRealm) profileRealm.textContent = `${realmName} · Tầng ${p.tangTuVi || 1}`;
    document.getElementById("ui-cp").textContent = calcCombatPower(p).toLocaleString();

    this.updateVitals(p);
    this.updatePosition(p);
    this.renderSkillEffects();

    const s = p.stats;
    const _i = (v) => Math.floor(Number(v) || 0);
    const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };

    Cultivation.clampDraft();
    const draft = Cultivation._draft;
    for (const key of ["str", "agi", "vit", "ene"]) {
      setTxt("r-" + key, _i(s[key]) + (draft[key] ? ` (+${draft[key]})` : ""));
    }
    const draftTotal = Cultivation.draftTotal();
    const unspentPoints = Math.max(0, _i(p.unspentStatPoints) - draftTotal);
    setTxt("ui-unspent-points", unspentPoints);
    const allocationPending = Boolean(Cultivation?._pendingStatAllocations?.size);
    for (const button of document.querySelectorAll("[data-allocate-stat]")) {
      button.disabled = unspentPoints < 1 || allocationPending;
      button.title = allocationPending ? "Đang lưu…" : (unspentPoints < 1 ? "Không còn điểm tiềm năng" : "Cộng 1 điểm (bấm Lưu để áp dụng)");
    }
    for (const button of document.querySelectorAll("[data-deallocate-stat]")) {
      button.disabled = !draft[button.dataset.deallocateStat] || allocationPending;
      button.title = "Trừ 1 điểm đã chọn";
    }
    const saveBar = document.getElementById("stat-save-bar");
    if (saveBar) saveBar.hidden = draftTotal < 1;
    Auth.refreshDemoControls();
    setTxt("r-patk", _i(Combat.pAtk()));
    setTxt("r-matk", _i(Combat.mAtk()));
    setTxt("r-def", _i(Combat.pDef()));
    setTxt("r-spd", _i(3 + _i(s.agi) * 0.5));
    setTxt("r-eva", (Combat.evasion() * 100).toFixed(1) + "%");
    setTxt("r-tvlc", p.tuViLinhCan || 0);
    setTxt("inv-head", `✦ TÚI ĐỒ (${S.inventory.length}/${this.inventoryCapacity(p)})`);

    this.updateTargetHud();

    this.renderEquipment();
    SkillSystem.renderSkillBar();
    if (typeof AlchemyUI !== "undefined") AlchemyUI.onPlayerSync?.();
  },

  renderEquipment(force = false) {
    const modal = document.getElementById("kpah-menu-modal");
    if (!force && (!modal || modal.style.display === "none")) return;
    const eq = Object.fromEntries(Object.entries(S.player?.equipment || {}).map(([slot, item]) => [slot, GameData.itemWithCurrentDetails(item)]));
    const eqHash = JSON.stringify(eq);
    if (!force && this._lastEqHash === eqHash) return;
    this._lastEqHash = eqHash;
    const slots = [
      { id: "slot-weapon", label: "Vũ Khí", item: eq.weapon },
      { id: "slot-helmet", label: "Mũ", item: eq.hat },
      { id: "slot-armor", label: "Giáp", item: eq.armor },
      { id: "slot-gloves", label: "Găng Tay", item: eq.gloves || null },
      { id: "slot-pants", label: "Quần", item: eq.pants || null },
      { id: "slot-boots", label: "Giày", item: eq.boots },
      { id: "slot-ring", label: "Nhẫn", item: eq.ring },
      { id: "slot-amulet", label: "Vòng", item: eq.amulet },
      { id: "slot-belt", label: "Đai", item: eq.belt || null },
      { id: "slot-gem", label: "Linh Thạch", item: eq.gem || null },
      { id: "slot-mount", label: "Thú Cưỡi", item: eq.mount || null },
    ];
    for (const slot of slots) {
      const el = document.getElementById(slot.id);
      if (!el) continue;
      const isEquipped = Boolean(slot.item);
      el.classList.toggle("equipped", isEquipped);
      el.classList.toggle("empty", !isEquipped);

      const iconWrap = document.createElement("div");
      iconWrap.className = isEquipped ? "eicon eicon-equipped" : "eicon eicon-empty";
      iconWrap.appendChild(this.createPixelIcon(slot.item || {}, slot.id));
      if (isEquipped && typeof ItemFX !== "undefined") {
        ItemFX.decorateSlotElement(iconWrap, slot.item);
      }

      const labelWrap = document.createElement("div");
      labelWrap.className = "esl-info";
      if (isEquipped) {
        const nameSpan = document.createElement("strong");
        nameSpan.className = "esl-name";
        const enhLevel = Math.max(0, Number(slot.item.enhanceLevel || 0));
        const rarityMeta = typeof ItemFX !== "undefined" ? ItemFX.RARITY_META[slot.item.rarity] : null;
        if (rarityMeta && slot.item.rarity && slot.item.rarity !== "NORMAL") nameSpan.style.color = rarityMeta.color;
        nameSpan.textContent = `${slot.item.name || slot.label}${enhLevel > 0 ? ` +${enhLevel}` : ""}`;
        const tag = document.createElement("span");
        tag.className = "esl-badge";
        tag.textContent = "ĐANG MẶC";
        labelWrap.replaceChildren(nameSpan, tag);
      } else {
        const slotName = document.createElement("span");
        slotName.className = "esl-slot-type";
        slotName.textContent = slot.label;
        const emptyHint = document.createElement("small");
        emptyHint.className = "esl-empty-hint";
        emptyHint.textContent = "[Trống]";
        labelWrap.replaceChildren(slotName, emptyHint);
      }

      el.replaceChildren(iconWrap, labelWrap);
      el.title = isEquipped
        ? `${slot.item.name} (${slot.label})\nĐang trang bị · Nhấp để tháo vào túi đồ`
        : `${slot.label}\nChưa trang bị (Ô trống)`;
      el.onclick = isEquipped ? () => Inventory.unequip(slot.item, slot.id.replace("slot-", "")) : null;
      el.onmouseenter = isEquipped ? (event) => this.showTip(slot.item, event) : null;
      el.onmousemove = isEquipped ? (event) => this.moveTip(event) : null;
      el.onmouseleave = () => this.hideTip();
    }
  },

  itemTypeLabel(item) {
    const slots = { weapon: "Vũ khí", armor: "Giáp", pants: "Quần", boots: "Giày", hat: "Mũ / Khăn", gloves: "Găng tay", ring: "Nhẫn", amulet: "Vòng", belt: "Đai", gem: "Linh thạch", mount: "Thú cưỡi" };
    const type = item.type || item.loai;
    if (type === "EQUIPMENT") return `Trang bị · ${slots[item.slot] || item.slot || "Chưa xác định vị trí"}`;
    return {
      STONE: "Linh thạch",
      ELEMSTONE: "Đá nguyên tố",
      ENHANCE_GEM: "Ngọc cường hóa",
      PROTECT_CHARM: "Bùa bảo vệ",
      MAT: "Nguyên liệu",
      MATERIAL: "Nguyên liệu",
      CONSUME: "Đan dược",
      POTION: "Đan dược",
      LINDAN: "Linh đan",
      CULTIVATION: "Đan tu luyện",
      BREAKTHROUGH_PILL: "Đan đột phá",
      BAG_EXPAND: "Pháp bảo mở túi",
      STAT_RESET: "Đan tẩy điểm",
      EXCHANGE_XU: "Ngân phiếu",
    }[type] || "Vật phẩm";
  },

  itemFacts(item) {
    const labels = { pAtk: "Công vật lý", mAtk: "Công phép", pDef: "Thủ vật lý", mDef: "Thủ phép", maxHp: "HP tối đa", maxHP: "HP tối đa", maxMp: "MP tối đa", maxMP: "MP tối đa", str: "Sức mạnh", agi: "Nhanh nhẹn", vit: "Thể lực", ene: "Năng lượng", spd: "Tốc độ", crit: "Chí mạng", evasion: "Tránh né" };
    const signed = (value) => `${Number(value) >= 0 ? "+" : ""}${Number(value).toLocaleString("vi-VN", { maximumFractionDigits: 2 })}`;
    const rows = [];
    const notes = [];
    const add = (label, value, kind = "stat") => rows.push({ label, value, kind });
    if ((item.type || item.loai) === "EQUIPMENT") {
      if (Number(item.enhanceLevel || 0) > 0) add("Cường hóa", `+${Number(item.enhanceLevel)} / 15`, "quality");
      if (item.itemLevel) add("Cấp trang bị", `iLvl ${Number(item.itemLevel)}`, "requirement");
      if (item.linhCan) add("Ngũ hành", String(item.linhCan), "requirement");
      const attack = item.basicAttack;
      if (attack) {
        const style = { sword: "Kiếm cận chiến", staff: "Trượng tầm xa", bow: "Cung tầm xa", melee: "Cận chiến" }[attack.style];
        if (style) add("Đòn thường", `${style} · ${attack.range} ô · ${attack.damageType === "MAGIC" ? "Phép" : "Vật lý"}`, "requirement");
      }
      const info = item.equipmentInfo;
      if (info) {
        for (const [key, value] of Object.entries(info.bonuses || {})) add(labels[key] || key, signed(value));
        for (const [key, value] of Object.entries(info.ratingOnly || {})) add(`${labels[key] || key} · OVR`, signed(value));
        add("Điểm trang bị", `${signed(info.ovr)} OVR`, "rating");
        const current = GameData.itemWithCurrentDetails(S.player?.equipment?.[item.slot]);
        if (!current || current.equipmentInfo) {
          const difference = Number(info.ovr) - Number(current?.equipmentInfo?.ovr || 0);
          add(current ? `So với ${current.name || "món đang mặc"}` : "So với ô trống", `${signed(difference)} OVR`, difference < 0 ? "lower" : "comparison");
        }
        notes.push(`OVR trang bị = ${signed(info.combatOvr)} từ chỉ số chiến đấu và ${signed(info.itemOvr)} từ thuộc tính. OVR tổng được làm tròn xuống.`);
        if (Object.keys(info.ratingOnly || {}).length) notes.push("Dòng đánh dấu OVR hiện chỉ cộng lực chiến, chưa tăng chỉ số chiến đấu.");
      } else {
        for (const [key, value] of Object.entries(item.stats || {})) add(labels[key] || key, signed(value));
        notes.push("Chưa tải được phân tích lực chiến. Các dòng trên là thuộc tính ghi trên vật phẩm.");
      }
      const realm = CFG.REALMS.find((entry) => Number(entry.stt) === Number(item.requiredRealmStt));
      add("Yêu cầu", realm?.tenCanhGioi || realm?.name || `Cảnh giới bậc ${item.requiredRealmStt || 1}`, "requirement");
    } else {
      const type = item.type || item.loai;
      if (["STONE", "ELEMSTONE", "CULTIVATION"].includes(type) && item.giaTriTuVi > 0) add("Tu vi khi hấp thụ", signed(Math.floor(item.giaTriTuVi)));
      if (type === "LINDAN" && item.tuViLinhCanVal > 0) add("Tu vi linh căn", signed(Math.floor(item.tuViLinhCanVal)));
      if (["POTION", "CONSUME"].includes(type)) {
        if (item.healHp > 0) add("Hồi HP", signed(Math.floor(item.healHp)));
        if (item.regenHpPerSec > 0) add("Hồi HP dần", `${Math.floor(item.regenHpPerSec)}/giây × ${Math.floor(item.regenDurationSec || 10)}s`);
        if (item.healMp > 0) add("Hồi MP", signed(Math.floor(item.healMp)));
        if (item.statBoost > 0) add(`${labels[item.statKey || "str"] || item.statKey} vĩnh viễn`, signed(Math.floor(item.statBoost)));
      }
      if (type === "BAG_EXPAND" && item.bagSlots > 0) add("Mở rộng túi", `+${Math.floor(item.bagSlots)} ô (tối đa 80)`);
      if (type === "STAT_RESET") notes.push("Hoàn trả toàn bộ điểm tiềm năng đã cộng vượt mức 5 về điểm chưa phân bổ.");
      if (type === "EXCHANGE_XU" && item.xuAmount > 0) add("Quy đổi", `+${Math.floor(item.xuAmount)} Xu`);
      if (type === "BREAKTHROUGH_PILL") {
        const ratePct = item.breakthroughRate != null ? Math.round(Number(item.breakthroughRate) * 100) : null;
        if (ratePct != null) add("Tỷ lệ phá cảnh", `${ratePct}%`, "quality");
        notes.push("Tiêu hao khi phá đại cảnh giới. Nếu thất bại sẽ lùi 1 tiểu tầng và mất đan + Xu/Bạc.");
      }
      if (type === "ENHANCE_GEM") notes.push("Dùng tại Lò Rèn để cường hóa trang bị (+0 → +15).");
      if (type === "PROTECT_CHARM") notes.push("Dùng kèm khi cường hóa để giữ nguyên cấp nếu thất bại từ +4 trở lên.");
    }
    const rarityLabel = typeof ItemFX !== "undefined" && item.rarity && ItemFX.RARITY_META[item.rarity] ? ItemFX.RARITY_META[item.rarity].label : null;
    const quality = item.qualityLabel || rarityLabel || item.rarity || item.quality;
    if (typeof quality === "string" && quality) add("Phẩm chất", quality, "quality");
    return { rows, notes };
  },

  itemEffectSummary(item) {
    return this.itemFacts(item).rows.filter((row) => row.kind === "stat" || row.kind === "rating")
      .map((row) => `${row.label} ${row.value}`).join(" · ");
  },

  itemDetailsContent(item) {
    const content = document.createDocumentFragment();
    const rarityMeta = typeof ItemFX !== "undefined" ? ItemFX.RARITY_META[item.rarity] : null;
    if (rarityMeta && ((item.type || item.loai) === "EQUIPMENT" || (item.rarity && item.rarity !== "NORMAL"))) {
      const badgeWrap = document.createElement("div");
      const rBadge = document.createElement("span");
      rBadge.className = "tip-badge";
      rBadge.style.color = rarityMeta.color;
      rBadge.textContent = rarityMeta.label;
      badgeWrap.appendChild(rBadge);
      if (Number(item.enhanceLevel || 0) > 0) {
        const eBadge = document.createElement("span");
        eBadge.className = "tip-badge";
        eBadge.style.color = "#ffe27a";
        eBadge.textContent = `+${Number(item.enhanceLevel)}`;
        badgeWrap.appendChild(eBadge);
      }
      content.appendChild(badgeWrap);
    }
    const description = document.createElement("p");
    description.className = "item-description";
    description.textContent = item.description || item.desc || item.moTa || "";
    if (description.textContent) content.appendChild(description);
    const { rows, notes } = this.itemFacts(item);
    const facts = document.createElement("dl");
    facts.className = "item-facts";
    for (const row of rows) {
      const line = document.createElement("div");
      line.className = `item-fact item-fact-${row.kind}`;
      const label = document.createElement("dt");
      label.textContent = row.label;
      const value = document.createElement("dd");
      value.textContent = row.value;
      line.append(label, value);
      facts.appendChild(line);
    }
    content.appendChild(facts);
    if (item.hasLuck) {
      const luck = document.createElement("p");
      luck.className = "tip-luck";
      luck.textContent = "✦ Dòng May Mắn (+5% Chí mạng · +15% tỷ lệ cường hóa)";
      content.appendChild(luck);
    }
    const exlList = Array.isArray(item.exlOptions) ? item.exlOptions : [];
    if (exlList.length) {
      const exlDict = typeof GAME_BALANCE !== "undefined" && GAME_BALANCE?.exlOptions ? GAME_BALANCE.exlOptions : {};
      for (const opt of exlList) {
        const code = typeof opt === "string" ? opt : opt?.code;
        const def = exlDict[code];
        const val = (typeof opt === "object" ? (opt?.val ?? opt?.value) : null) ?? def?.val ?? "";
        const rawLabel = def?.label || code || "Tùy chọn Hoàn Hảo";
        const line = document.createElement("div");
        line.className = "tip-exl";
        line.textContent = `❖ ${rawLabel.replace("{val}", String(val))}`;
        content.appendChild(line);
      }
    }
    for (const text of notes) {
      const note = document.createElement("p");
      note.className = "item-detail-note";
      note.textContent = text;
      content.appendChild(note);
    }
    const price = document.createElement("p");
    price.className = "item-detail-price";
    price.textContent = item.currency === "LINH_THACH"
      ? `Kỳ Trân Các · ${Number(item.giaMua || 0).toLocaleString("vi-VN")} Bạc (không bán lại)`
      : `Giá bán ${Number(item.giaBan || 0).toLocaleString("vi-VN")} xu`;
    content.appendChild(price);
    return content;
  },

  showTip(item, e) {
    const tip = document.getElementById("tip");
    const tipName = document.getElementById("tip-name");
    const enhLevel = Math.max(0, Number(item.enhanceLevel || 0));
    const rarityMeta = typeof ItemFX !== "undefined" ? ItemFX.RARITY_META[item.rarity] : null;
    tipName.style.color = rarityMeta && item.rarity && item.rarity !== "NORMAL" ? rarityMeta.color : "";
    tipName.replaceChildren(
      this.createPixelIcon(item, "", "tip-pixel-icon"),
      document.createTextNode(` ${item.name || item.id || "Vật phẩm"}${enhLevel > 0 ? ` +${enhLevel}` : ""}`),
    );
    document.getElementById("tip-type").textContent = this.itemTypeLabel(item);
    document.getElementById("tip-body").replaceChildren(this.itemDetailsContent(item));
    tip.style.display = "block";
    this.moveTip(e);
  },

  moveTip(e) {
    const tip = document.getElementById("tip");
    if (!tip || tip.style.display === "none") return;
    const bounds = tip.getBoundingClientRect();
    const x = Number(e.clientX ?? e.pageX ?? 0);
    const y = Number(e.clientY ?? e.pageY ?? 0);
    tip.style.left = `${Math.max(8, Math.min(x + 14, window.innerWidth - bounds.width - 8))}px`;
    tip.style.top = `${Math.max(8, Math.min(y + 12, window.innerHeight - bounds.height - 8))}px`;
  },

  hideTip() {
    const tip = document.getElementById("tip");
    if (!tip) return;
    tip.style.display = "none";
  },

  buildInv() {
    const grid = document.getElementById("inv-grid");
    if (!grid) return;
    grid.innerHTML = "";
    const capacity = this.inventoryCapacity();
    for (let i = 0; i < capacity; i++) {
      const it = GameData.itemWithCurrentDetails(S.inventory[i]);
      const el = document.createElement("div");
      el.className = it ? "isl" : "isl empty";
      if (it) {
        el.title = (it.name || it.id) + (it.desc ? "\n" + it.desc : "");
        const isEqItem = (it.type || it.loai) === "EQUIPMENT";
        if (isEqItem) el.classList.add("isl-equipment");
        const icon = this.createPixelIcon(it, "", "inventory-pixel-icon");
        const count = document.createElement("span");
        count.className = "icnt";
        count.textContent = `x${it.count || 1}`;
        el.replaceChildren(icon, count);
        if (typeof ItemFX !== "undefined") ItemFX.decorateSlotElement(el, it);
        el.classList.toggle("selected", this.selectedInventoryIndex === i);
        el.onclick = () => this.selectInventoryItem(i);
        el.ondblclick = () => Inventory.use(i);
        el.onmouseenter = (e) => this.showTip(it, e);
        el.onmousemove = (e) => this.moveTip(e);
        el.onmouseleave = () => this.hideTip();
        if (typeof Shop !== "undefined" && Shop.trayOpen) Shop.bindTraySource(el, i);
      } else {
        el.textContent = "";
      }
      grid.appendChild(el);
    }
    if (typeof Shop !== "undefined") Shop.renderTray();
    const selected = GameData.itemWithCurrentDetails(S.inventory[this.selectedInventoryIndex]);
    const detail = document.getElementById("inv-detail");
    if (detail) {
      detail.hidden = !selected;
      detail.replaceChildren(...(selected ? [this.itemDetailsContent(selected)] : []));
      if (selected && (selected.type || selected.loai) === "EQUIPMENT" && selected.instanceId) {
        const forgeHint = document.createElement("small");
        forgeHint.className = "inv-forge-hint";
        forgeHint.style.cssText = "display:block;margin-top:6px;opacity:.75";
        forgeHint.textContent = "⚒️ Cường hóa trang bị tại Thợ Rèn ở thành.";
        detail.appendChild(forgeHint);
      }
      if (selected && selected.currency !== "LINH_THACH" && Number(selected.giaBan) > 0) {
        const sellBtn = document.createElement("button");
        sellBtn.type = "button";
        sellBtn.className = "sbtn";
        sellBtn.textContent = "Bán nhanh cả chồng";
        const index = this.selectedInventoryIndex;
        const entry = S.inventory[index];
        const quantity = Math.max(1, Number(entry.count || 1));
        sellBtn.disabled = !!this.quickSellPending;
        sellBtn.onclick = async () => {
          if (this.quickSellPending || S.inventory[index] !== entry) return;
          if (!window.confirm(`Bán ${selected.name || selected.id} ×${quantity}?`)) return;
          this.quickSellPending = sellBtn.disabled = true;
          try { await Shop.sell(index, quantity); }
          finally {
            this.quickSellPending = false;
            this.buildInv();
          }
        };
        detail.appendChild(sellBtn);
      }
    }
    const selection = document.getElementById("inv-selection");
    const useBtn = document.getElementById("inv-use-btn");
    if (selection) {
      if (selected) {
        const isEq = (selected.type || selected.loai) === "EQUIPMENT";
        const tag = isEq ? `[Trang bị: ${selected.slot || "Vũ khí"}]` : "[Vật phẩm]";
        selection.textContent = `${selected.name || selected.id} · ${tag} · Nhấp đúp để ${isEq ? "trang bị" : "dùng"}`;
      } else {
        selection.textContent = "Chọn vật phẩm để xem thao tác";
      }
    }
    if (useBtn) {
      useBtn.disabled = !selected;
      useBtn.textContent = selected && (selected.type || selected.loai) === "EQUIPMENT" ? "⚔️ Trang bị" : "✦ Dùng";
    }
  },

  selectInventoryItem(index) {
    if (typeof Sound !== "undefined") Sound.play("click");
    this.selectedInventoryIndex = Number(index);
    Inventory.selectedIndex = this.selectedInventoryIndex;
    this.buildInv();
    const item = GameData.itemWithCurrentDetails(S.inventory[this.selectedInventoryIndex]);
    if (item && window.matchMedia?.("(hover: hover)").matches) {
      this.showTip(item, { clientX: window.innerWidth - 330, clientY: window.innerHeight - 190 });
    } else {
      this.hideTip();
    }
  },

  useSelectedItem() {
    if (this.selectedInventoryIndex >= 0) Inventory.use(this.selectedInventoryIndex);
  },

  pushLoot(loot, action = "") {
    if (!loot) return [];
    const entries = [];
    const prefix = action ? `${action}: ` : "";
    if (Number(loot.xu || 0) > 0) entries.push(`${prefix}💰 +${loot.xu} xu`);
    for (const item of loot.items || []) entries.push(`${prefix}${item.icon || "📦"} ${item.name || item.id} x${item.count || 1}`);
    return entries.map((text) => this.log(text, "loot"));
  },

  updateAutoLootToggle(enabled) {
    const button = document.getElementById("btn-auto-loot");
    const state = document.getElementById("auto-loot-state");
    if (!button) return;
    const isEnabled = Boolean(enabled);
    button.setAttribute("aria-pressed", String(isEnabled));
    button.setAttribute("aria-label", `Tự nhặt vật phẩm gần: đang ${isEnabled ? "bật" : "tắt"}`);
    button.title = isEnabled ? "Tắt tự nhặt vật phẩm gần" : "Bật tự nhặt vật phẩm gần";
    button.classList.toggle("active", isEnabled);
    if (state) state.textContent = isEnabled ? "Nhặt: BẬT" : "Nhặt: TẮT";
  },

  updateAutoHealToggle(enabled) {
    const button = document.getElementById("btn-auto-heal");
    const state = document.getElementById("auto-heal-state");
    if (!button) return;
    const isEnabled = Boolean(enabled);
    button.setAttribute("aria-pressed", String(isEnabled));
    button.setAttribute("aria-label", `Tự hồi máu khi HP dưới 50%: đang ${isEnabled ? "bật" : "tắt"}`);
    button.title = isEnabled ? "Tắt tự dùng thuốc hồi HP" : "Bật tự dùng thuốc hồi HP khi HP dưới 50%";
    button.classList.toggle("active", isEnabled);
    if (state) state.textContent = isEnabled ? "Máu: BẬT" : "Máu: TẮT";
  },

  initializeBuffEffectsToggle() {
    this.updateBuffEffectsToggle(VisualEffects.arePersistentEffectsEnabled());
  },

  toggleBuffEffects() {
    const enabled = VisualEffects.setPersistentEffectsEnabled(!VisualEffects.arePersistentEffectsEnabled());
    this.updateBuffEffectsToggle(enabled);
    return enabled;
  },

  toggleSound() {
    if (typeof Sound === "undefined") return;
    const sfxOn = Sound.toggleSfx();
    const bgmOn = Sound.toggleBgm();
    const isMuted = !sfxOn && !bgmOn;
    this.updateSoundToggle(!isMuted);
    UI.notify(isMuted ? "Đã tắt âm thanh" : "Đã bật âm thanh", "info");
  },

  updateSoundToggle(enabled) {
    const isEnabled = Boolean(enabled);
    const icon = document.getElementById("sound-icon");
    const label = document.getElementById("sound-label");
    const button = document.getElementById("btn-sound-toggle");
    if (icon) icon.textContent = isEnabled ? "🔊" : "🔇";
    if (label) label.textContent = isEnabled ? "Âm thanh" : "Tắt âm";
    if (button) button.classList.toggle("muted", !isEnabled);

    const barBtn = document.getElementById("btn-sound-bar");
    const barIcon = document.getElementById("sound-bar-icon");
    const barState = document.getElementById("sound-bar-state");
    if (barBtn) {
      barBtn.classList.toggle("active", isEnabled);
      barBtn.setAttribute("aria-pressed", String(isEnabled));
      barBtn.setAttribute("aria-label", `Âm thanh game: đang ${isEnabled ? "bật" : "tắt"}`);
      barBtn.title = isEnabled ? "Tắt âm thanh game" : "Bật âm thanh game";
    }
    if (barIcon) barIcon.textContent = isEnabled ? "🔊" : "🔇";
    if (barState) barState.textContent = isEnabled ? "Âm: BẬT" : "Âm: TẮT";
  },

  updateBuffEffectsToggle(enabled) {
    const button = document.getElementById("btn-buff-effects");
    const state = document.getElementById("buff-effects-state");
    if (!button) return;
    const isEnabled = Boolean(enabled);
    button.setAttribute("aria-pressed", String(isEnabled));
    button.setAttribute("aria-label", `Hiệu ứng khi tung chiêu quanh nhân vật: đang ${isEnabled ? "hiện" : "ẩn"}`);
    button.title = isEnabled ? "Ẩn hiệu ứng khi tung chiêu quanh nhân vật" : "Bật hiệu ứng khi tung chiêu quanh nhân vật";
    button.classList.toggle("active", isEnabled);
    if (state) state.textContent = isEnabled ? "FX: HIỆN" : "FX: ẨN";
  },

  renderSkillEffects() {
    const host = document.getElementById("hud-skill-effects");
    if (!host) return;
    const player = S.player;
    const skillVfx = typeof SkillVFX !== "undefined" ? SkillVFX : null;
    if (!player) {
      host.replaceChildren();
      host.hidden = true;
      return;
    }

    const now = Date.now();
    const effects = new Map();
    const addEffect = (skillData, kind, expiresAt = 0) => {
      const skill = skillVfx?.normalize?.(skillData) || skillData;
      if (!skill) return;
      const code = String(skill.code || skill.id || skillData.skillCode || "");
      const name = String(skill.name || skill.tenNangLuc || code || "Hiệu ứng");
      const endAt = Number(expiresAt) || 0;
      if (endAt > 0 && endAt <= now) return;
      const key = code || name;
      const current = effects.get(key);
      if (!current || kind === "buff") effects.set(key, { skill, kind, name, endAt });
    };

    for (const [buffKey, buff] of Object.entries(player.buffs || {})) {
      if (!buff || (Number(buff.expiresAt) > 0 && Number(buff.expiresAt) <= now)) continue;
      const skillCode = String(buff.skillCode || buff.code || "");
      const skill = (skillCode && skillVfx?.findSkill?.(skillCode, player))
        || (player.skills || []).find((entry) => String(entry.effect || "") === buffKey);
      if (skill) addEffect(skill, "buff", buff.expiresAt);
    }
    for (const entry of skillVfx?.ownedBuffAuras || []) addEffect(entry.skill, "buff", entry.expiresAt);

    const learnedCodes = (player.learnedSkills || []).map((entry) => String(entry?.code || entry?.id || entry?.skillCode || entry));
    const passiveCodes = new Set(learnedCodes);
    for (const code of passiveCodes) {
      const skill = skillVfx?.findSkill?.(code, player);
      if (skill && String(skill.category || "").toUpperCase() === "PASSIVE") addEffect(skill, "passive");
    }
    for (const skill of player.skills || []) {
      if (String(skill.category || "").toUpperCase() === "PASSIVE") addEffect(skill, "passive");
    }

    const entries = [...effects.values()].slice(0, 3);
    const badges = entries.map(({ skill, kind, name, endAt }) => {
      const badge = document.createElement("span");
      badge.className = `hud-skill-effect hud-skill-effect-${kind}`;
      const icon = document.createElement("span");
      icon.className = "hud-skill-effect-icon";
      icon.setAttribute("aria-hidden", "true");
      this.applySkillIcon(icon, skill);
      const label = document.createElement("span");
      label.className = "hud-skill-effect-name";
      label.textContent = name;
      badge.append(icon, label);
      const typeLabel = kind === "passive" ? "Kỹ năng bị động" : "Hiệu ứng đang duy trì";
      if (endAt > now) badge.title = `${name} · còn ${Math.ceil((endAt - now) / 1000)} giây`;
      else badge.title = `${typeLabel}: ${name}`;
      badge.setAttribute("aria-label", badge.title);
      return badge;
    });
    host.replaceChildren(...badges);
    host.hidden = entries.length === 0;
  },

  initializeChatAutoFade() {
    const chatLogBox = document.getElementById("kpah-chat-log");
    if (!chatLogBox || typeof chatLogBox.addEventListener !== "function") return;
    const scheduleFade = () => {
      clearTimeout(this._logFadeTimer);
      this._logFadeTimer = setTimeout(() => {
        chatLogBox.classList.add("idle-faded");
      }, 6000);
    };
    chatLogBox.addEventListener("mouseenter", () => {
      chatLogBox.classList.remove("idle-faded");
      clearTimeout(this._logFadeTimer);
    });
    chatLogBox.addEventListener("mouseleave", () => {
      scheduleFade();
    });
    scheduleFade();
  },

  initializeHudLayout() {
    let saved = null;
    try { saved = localStorage.getItem("tutien.hud-layout.v1"); } catch { }
    const compact = saved === null
      ? window.matchMedia?.("(orientation: landscape) and (max-height: 520px)")?.matches === true
      : saved === "compact";
    this.setHudLayout(compact, false);
    this.initializeChatAutoFade();
    return compact;
  },

  toggleHudSettings(force) {
    const panel = document.getElementById("hud-settings");
    const button = document.getElementById("btn-hud-settings");
    if (!panel || !button) return false;
    const open = typeof force === "boolean" ? force : panel.hidden;
    panel.hidden = !open;
    button.setAttribute("aria-expanded", String(open));
    button.classList.toggle("active", open);
    if (open && !this._hudSettingsOutside) {
      this._hudSettingsOutside = (event) => {
        if (!panel.contains(event.target) && !button.contains(event.target)) this.toggleHudSettings(false);
      };
      document.addEventListener("pointerdown", this._hudSettingsOutside);
    } else if (!open && this._hudSettingsOutside) {
      document.removeEventListener("pointerdown", this._hudSettingsOutside);
      this._hudSettingsOutside = null;
    }
    return open;
  },

  pressAttack(down, event) {
    if (typeof Input === "undefined") return;
    clearTimeout(this._attackReleaseTimer);
    if (down) {
      this._attackHeldAt = Date.now();
      this._attackPointerDown = true;
      Input.keys["Space"] = true;
      if (event?.currentTarget?.setPointerCapture && event.pointerId != null) {
        try { event.currentTarget.setPointerCapture(event.pointerId); } catch (_) { /* ignore */ }
      }
      return;
    }
    if (!this._attackPointerDown) return; // pointerleave khi chỉ rê chuột: không đụng phím Space thật
    this._attackPointerDown = false;
    // Giữ tối thiểu 100ms để vòng lặp game kịp đọc một cú chạm ngắn.
    const remain = 100 - (Date.now() - (this._attackHeldAt || 0));
    if (remain > 0) this._attackReleaseTimer = setTimeout(() => { Input.keys["Space"] = false; }, remain);
    else Input.keys["Space"] = false;
  },

  tapAttack(event) {
    // Click từ chuột/chạm đã xử lý qua pointer; chỉ bàn phím (detail = 0) mới nhấn ngắn 100ms.
    if (typeof Input === "undefined" || event?.detail > 0) return;
    Input.keys["Space"] = true;
    setTimeout(() => { Input.keys["Space"] = false; }, 100);
  },

  toggleHudLayout() {
    const screen = document.getElementById("screen-game");
    const compact = !screen?.classList.contains("hud-compact");
    this.setHudLayout(compact);
    return compact;
  },

  setHudLayout(compact, persist = true) {
    const screen = document.getElementById("screen-game");
    if (!screen) return false;
    const isCompact = Boolean(compact);
    screen.classList.toggle("hud-compact", isCompact);
    const button = document.getElementById("btn-hud-layout");
    if (button) {
      button.setAttribute("aria-expanded", String(!isCompact));
      button.setAttribute("aria-label", isCompact ? "Mở rộng giao diện" : "Thu gọn giao diện");
      button.title = isCompact ? "Mở rộng giao diện" : "Thu gọn giao diện";
      button.textContent = isCompact ? "HUD +" : "HUD −";
    }
    if (persist) {
      try { localStorage.setItem("tutien.hud-layout.v1", isCompact ? "compact" : "expanded"); } catch { }
    }
    return isCompact;
  },

  // Hộp thoại trong game, thay cho confirm()/alert() của trình duyệt. Trả Promise<boolean>.
  // <dialog> tự giữ focus, đóng bằng Esc và luôn nằm trên mọi bảng đang mở.
  openDialog({ title = "Thông báo", message = "", rows = [], total = "", confirmText = "Đồng ý", cancelText = "", danger = false } = {}) {
    if (document.querySelector("dialog.game-dialog[open]")) return Promise.resolve(false);
    const make = (tag, className, text) => {
      const node = document.createElement(tag);
      if (className) node.className = className;
      if (text !== undefined) node.textContent = text;
      return node;
    };
    const dialog = make("dialog", danger ? "game-dialog danger" : "game-dialog");
    const heading = make("h3", "game-dialog-title", title);
    heading.id = "game-dialog-title";
    dialog.setAttribute("aria-labelledby", heading.id);
    const body = make("div", "game-dialog-body");
    if (message) body.appendChild(make("p", "", message));
    if (rows.length) {
      const list = make("ul", "game-dialog-list");
      for (const row of rows) {
        const line = make("li");
        line.append(make("span", "", row.label), make("b", "", row.value || ""));
        list.appendChild(line);
      }
      body.appendChild(list);
    }
    if (total) body.appendChild(make("div", "game-dialog-total", total));
    const actions = make("div", "game-dialog-actions");
    const cancel = cancelText ? make("button", "sbtn", cancelText) : null;
    const accept = make("button", "sbtn game-dialog-accept", confirmText);
    for (const button of [cancel, accept]) {
      if (!button) continue;
      button.type = "button";
      actions.appendChild(button);
    }
    dialog.append(heading, body, actions);

    return new Promise((resolve) => {
      let answer = false;
      cancel?.addEventListener("click", () => dialog.close());
      accept.addEventListener("click", () => { answer = true; dialog.close(); });
      dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); }); // bấm ra ngoài = hủy
      dialog.addEventListener("keydown", (event) => event.stopPropagation()); // không lọt phím tắt vào game
      dialog.addEventListener("close", () => { dialog.remove(); resolve(answer); }, { once: true });
      this.hideTip?.();
      if (typeof Input !== "undefined") Input.stopMovement?.();
      document.body.appendChild(dialog);
      dialog.showModal();
      (cancel || accept).focus(); // thao tác không hoàn tác thì Enter mặc định là Hủy
    });
  },

  askConfirm(options) {
    return this.openDialog({ cancelText: "Hủy", ...options });
  },

  showAlert(message, title = "Thông báo") {
    return this.openDialog({ title, message, confirmText: "Đã hiểu" });
  },

  notify(message, type = "info") {
    if (message === undefined || message === null || String(message).trim() === "") return null;
    const text = String(message).trim();
    const kind = ["success", "warning", "error", "info"].includes(type) ? type : "info";
    const styles = { success: "level", warning: "system", error: "combat", info: "system" };
    const markers = { success: "✓", warning: "⚠", error: "✕", info: "ℹ" };
    return this.log(`${markers[kind]} ${text}`, styles[kind]);
  },

  log(msg, cls = "") {
    const area = document.getElementById("log-area");
    if (!area) return;
    const now = Date.now();
    const messageClass = ["chat", "combat", "loot", "system", "level"].includes(cls) ? cls : "chat";
    if (this._lastLog.msg === msg && this._lastLog.cls === messageClass && now - this._lastLog.at < 1400 && this._lastLog.node?.isConnected) {
      this._lastLog.at = now;
      this._lastLog.count += 1;
      this._lastLog.node.textContent = `${this._lastLog.node.dataset.base} ×${this._lastLog.count}`;
      return this._lastLog.node;
    }
    const p = document.createElement("p");
    p.className = `lc lc-${messageClass}`;
    const t = new Date().toLocaleTimeString("vi-VN", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    const base = `[${t}] ${msg}`;
    p.dataset.base = base;
    p.textContent = base;
    area.appendChild(p);
    this._lastLog = { msg, cls: messageClass, at: now, node: p, count: 1 };
    area.scrollTop = area.scrollHeight;
    while (area.children.length > 150) area.removeChild(area.firstChild);
    const chatLogBox = document.getElementById("kpah-chat-log");
    if (chatLogBox) {
      chatLogBox.classList.remove("idle-faded");
      clearTimeout(this._logFadeTimer);
      this._logFadeTimer = setTimeout(() => {
        chatLogBox.classList.add("idle-faded");
      }, 6000);
    }
    return p;
  },
};

if (typeof StateBus !== "undefined") {
  StateBus.on("player:vitals_changed", (vitals) => UI.updateVitals(vitals));
  StateBus.on("player:position_changed", (position) => UI.updatePosition(position));
  StateBus.on("target:changed", (target) => UI.updateTargetHud(target));
}
