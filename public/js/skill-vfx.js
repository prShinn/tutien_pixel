// Pixel 2D skill animation layer. This is presentation-only: gameplay success,
// damage, status duration and rewards still come from the existing combat flow.
const SkillVFX = {
  maxActive: 32,
  active: [],
  customProfiles: {},
  storageKey: "tutien.skillVfxProfiles.v1",
  allowedForms: null,
  ownedBuffAuras: [],
  auraPauseMs: 850,
  projectileHitAt: 0.68,
  elementalImpactAtlas: "/assets/effects/elemental-impact-atlas-v3.png",
  // The atlas is hand-packed. Each row has its own baseline and each frame its own center.
  impactColumns: [0, 305, 601, 945, 1254],
  impactRows: {
    LOI: { top: 0, bottom: 292, baseline: 280, centers: [152, 463, 779, 1089] },
    HOA: { top: 292, bottom: 529, baseline: 516, centers: [151, 458, 771, 1086] },
    THUY: { top: 529, bottom: 763, baseline: 749, centers: [149, 453, 772, 1088] },
    THO: { top: 763, bottom: 996, baseline: 984, centers: [151, 453, 765, 1078] },
    MOC: { top: 996, bottom: 1254, baseline: 1218, centers: [154, 449, 760, 1084] },
  },
  fiveElementRoots: ["KIM", "MOC", "THUY", "HOA", "THO"],

  loadCustomProfiles() {
    try {
      const value = JSON.parse(localStorage.getItem(this.storageKey) || "{}");
      this.customProfiles = value && typeof value === "object" && !Array.isArray(value) ? value : {};
    } catch {
      this.customProfiles = {};
    }
    return this.customProfiles;
  },

  async loadRemoteProfiles() {
    const path = typeof API !== "undefined" ? API.PATHS?.data?.skillVfx : null;
    if (!path || typeof fetch !== "function") return false;
    try {
      const response = await fetch(API.BASE + path, { cache: "no-store" });
      if (!response.ok) return false;
      const data = await response.json();
      if (!data?.profiles || typeof data.profiles !== "object" || Array.isArray(data.profiles)) return false;
      this.customProfiles = data.profiles;
      return true;
    } catch {
      return false;
    }
  },

  saveCustomProfiles(profiles) {
    const nextProfiles = profiles && typeof profiles === "object" && !Array.isArray(profiles) ? profiles : {};
    try {
      localStorage.setItem(this.storageKey, JSON.stringify(nextProfiles));
      this.customProfiles = nextProfiles;
      return true;
    } catch (error) {
      console.warn("Không thể lưu cấu hình VFX trên trình duyệt:", error.message);
      return false;
    }
  },

  // Weapon skills keep their visual forms alongside the existing catalog mappings.
  forms: {
    LINH_QUANG_DAN: "fireball", XUYEN_PHONG_TIEN: "arrow",
    BUA_SON_TACH: "mountain-slam", CHUY_THIET_COT: "shatter",
    DAO_LIET_NGUYET: "crescent", THUONG_BACH_BO: "piercing-thrust",
    CUNG_LIEN_CHAU: "arrow-volley", NO_PHA_GIAP: "crossbow-bolt",
    CB_VAN_KIEM: "blade-rain", CB_THIET_HO: "shield", CB_CHIEN_Y: "solar-mark", CB_LUOT_BO: "leaf-speed",
    CT_TAN_HOA: "arrow-fan", CT_THIEN_TIEN: "arrow-rain", CT_PHONG_HANH: "leaf-speed",
    PS_KET_GIOI: "water-shield", PS_TU_KHI: "meditate", PS_NGUNG_LINH: "orbit", PS_THIEN_DIA: "five-elements",
    KIM_KICH: "slash", THIET_HO: "shield", PHA_GIAP: "shatter", KIM_LUAN: "orbit",
    VAN_KIM_TRAM: "blade-rain", KIM_SAT_THANH: "crescent",
    MOC_DUONG: "heal", RE_MOC: "root", SINH_TRUONG: "growth", MOC_LAO: "branch",
    VAN_MOC_THANH: "forest", MOC_HON_DON: "wood-spirit",
    BANG_TIEN: "ice-arrow", THUY_KHIEN: "water-shield", HAN_TRI: "ice-pool",
    THUY_LUU: "water-current", CUU_THIEN_BANG: "snowfall", THUYET_HAI: "tide",
    HOA_CAU: "fireball", HOA_YEM: "flame-field", LIEN_HOA: "fire-lotus",
    PHAN_THIEN: "solar-mark", THIEN_HOA_LIEN: "volcanic-lotus", HOA_VUC: "flame-field",
    THO_KICH: "stone-strike", THO_GIAP: "stone-armor", SON_CHAN: "quake",
    DIA_MACH: "earth-rune", SON_HA_DAI_THAN: "mountain-slam", THACH_LUYEN: "stone-cage",
    QUANG_DAO: "light-blade", TINH_LOC: "star-heal", THANH_TAY: "purify",
    QUANG_TOC: "light-speed", THIEN_QUANG: "sun-column", NHAT_DIEM: "starburst",
    AM_THICH: "shadow-needles", AM_CHU: "curse-web", THUC_HON: "dark-eye",
    U_MINH: "ghost-hand", CỬU_U_AM_GIOI: "void-field", AM_THUC: "soul-drain",
    PHONG_NHAN: "wind-blade", THANH_PHONG: "leaf-speed", PHONG_BO: "vortex",
    LOAN_PHONG: "cyclone-cage", CUU_TANG_PHONG: "nine-gales", PHONG_LIEU: "wind-wave",
    LOI_KICH: "thunder-strike", LOI_HO: "thunder-shield", DIEN_LIEN: "lightning-chain",
    THIEN_LOI: "sky-bolt", VAN_LOI_THIEN_PHAT: "lightning-rain", LOI_VUC: "storm-field",
    THIEN_CANH: "meditate", NGU_HANH_KICH: "five-elements", THANH_TAM: "clear-heart",
    KIM_TAM_PHAP: "passive-metal", MOC_TAM_PHAP: "passive-leaf", THUY_TAM_PHAP: "passive-water",
    HOA_TAM_PHAP: "passive-flame", THO_TAM_PHAP: "passive-stone", QUANG_TAM_PHAP: "passive-sun",
    AM_TAM_PHAP: "passive-shadow", PHONG_TAM_PHAP: "passive-wind", LOI_TAM_PHAP: "passive-lightning",
    // Older saved characters can still play their familiar starter skills.
    KIM_TRAM: "slash", THUYEN_BANG: "ice-arrow",
  },

  palette: {
    KIM: { main: "#e6c66d", light: "#fff0b2", dark: "#7b6132", accent: "#d7e0e9" },
    MOC: { main: "#71b96e", light: "#c8f29b", dark: "#315b3e", accent: "#e0d17a" },
    THUY: { main: "#4fa6d8", light: "#b9efff", dark: "#315a91", accent: "#e8f5ff" },
    HOA: { main: "#e56a3e", light: "#ffd16b", dark: "#873746", accent: "#fff0ae" },
    THO: { main: "#ae8551", light: "#e4c37a", dark: "#584538", accent: "#c9b9a0" },
    QUANG: { main: "#e8dc8a", light: "#fffbe0", dark: "#a18c4a", accent: "#fff4af" },
    AM: { main: "#9565c6", light: "#d7a6ed", dark: "#4c376f", accent: "#f1c8e7" },
    PHONG: { main: "#62c5b5", light: "#c6f6d2", dark: "#347a81", accent: "#e6f6c4" },
    LOI: { main: "#efcf4f", light: "#fff4a2", dark: "#5570a1", accent: "#a8e7ff" },
    COMMON: { main: "#91c9ba", light: "#e0f8d9", dark: "#456b73", accent: "#f3e4a4" },
  },

  passiveGroundMarks: [
    [-10, 2, 1], [-8, 4, 0.78], [-6, 5, 0.58],
    [6, 5, 0.58], [8, 4, 0.78], [10, 2, 1],
  ],

  passiveGlyphs: {
    COMMON: [[0, -3, 2, "accent"], [-2, 0, 3, "main"], [0, 0, 2, "light"], [2, 0, 3, "main"], [0, 3, 2, "accent"]],
    KIM: [[0, -4, 2, "light"], [2, -1, 3, "main"], [0, 2, 3, "accent"], [-2, 5, 2, "light"]],
    MOC: [[0, 4, 2, "dark"], [2, 2, 3, "main"], [4, -1, 3, "light"], [2, -4, 2, "accent"]],
    THUY: [[0, -4, 2, "light"], [1, -1, 3, "accent"], [0, 2, 4, "main"], [0, 5, 2, "light"]],
    HOA: [[0, 4, 3, "dark"], [1, 1, 4, "main"], [-1, -2, 3, "light"], [1, -5, 2, "accent"]],
    THO: [[0, 3, 4, "dark"], [2, 0, 4, "main"], [-1, -3, 3, "light"], [2, -5, 2, "accent"]],
    QUANG: [[0, -5, 2, "light"], [0, -2, 3, "accent"], [0, 1, 4, "main"], [0, 5, 2, "light"], [3, -1, 2, "light"], [-3, 1, 2, "light"]],
    AM: [[0, 4, 3, "dark"], [2, 1, 4, "dark"], [0, -2, 3, "main"], [3, -4, 2, "accent"]],
    PHONG: [[0, 4, 2, "main"], [2, 1, 3, "light"], [4, -2, 3, "accent"], [6, -4, 2, "main"]],
    LOI: [[0, -5, 2, "light"], [2, -2, 2, "main"], [-1, 1, 3, "accent"], [2, 4, 2, "main"], [0, 7, 2, "light"]],
  },

  lightningBolt: [[0, -8], [2, -5], [-1, -2], [2, 1], [0, 5]],

  ringPoints: [
    [0, -1], [0.5, -0.87], [0.87, -0.5], [1, 0], [0.87, 0.5], [0.5, 0.87],
    [0, 1], [-0.5, 0.87], [-0.87, 0.5], [-1, 0], [-0.87, -0.5], [-0.5, -0.87],
  ],

  labels: {
    slash: "Kiếm quang pixel",
    shield: "Khiên hộ thể",
    shatter: "Phá giáp",
    orbit: "Linh luân",
    "blade-rain": "Mưa kim nhận",
    crescent: "Trảm nguyệt",
    heal: "Hồi sinh lực",
    root: "Trói rễ",
    growth: "Sinh trưởng",
    branch: "Mộc lao",
    forest: "Lâm trận",
    "wood-spirit": "Mộc hồn",
    "ice-arrow": "Băng tiễn",
    "water-shield": "Thủy khiên",
    "ice-pool": "Hàn trì",
    "water-current": "Thủy lưu",
    snowfall: "Tuyết giáng",
    tide: "Tuyết hải",
    fireball: "Hỏa cầu",
    "candle-flame": "U hỏa",
    "fire-lotus": "Liên hoa hỏa",
    "solar-mark": "Dương ấn",
    "volcanic-lotus": "Hỏa sơn liên",
    "flame-field": "Hỏa vực",
    "stone-strike": "Thạch quyền",
    "stone-armor": "Thổ giáp",
    quake: "Địa chấn",
    "earth-rune": "Địa mạch",
    "mountain-slam": "Sơn hà giáng",
    "piercing-thrust": "Bách bộ xuyên vân",
    "arrow-volley": "Liên châu",
    "arrow-fan": "Tán hoa tiễn",
    "arrow-rain": "Thiên tiễn vũ",
    "crossbow-bolt": "Phá giáp nỏ",
    "stone-cage": "Thạch lao",
    "light-blade": "Quang đao",
    "star-heal": "Tinh lộc",
    purify: "Thanh tẩy",
    "light-speed": "Quang tốc",
    "sun-column": "Thiên quang",
    starburst: "Tinh bạo",
    "shadow-needles": "Ám thích",
    "curse-web": "Ám chú",
    "dark-eye": "Thực hồn",
    "ghost-hand": "U minh",
    "void-field": "Cửu u",
    "soul-drain": "Ám thực",
    "wind-blade": "Phong nhận",
    "leaf-speed": "Thanh phong",
    vortex: "Phong bộ",
    "cyclone-cage": "Loạn phong",
    "nine-gales": "Cửu tầng phong",
    "wind-wave": "Phong liêu",
    "thunder-strike": "Lôi kích",
    "thunder-shield": "Lôi hộ",
    "lightning-chain": "Điện liên",
    "sky-bolt": "Thiên lôi",
    "lightning-rain": "Vạn lôi",
    "storm-field": "Lôi vực",
    meditate: "Thiền cảnh",
    "five-elements": "Ngũ hành kích",
    "clear-heart": "Thanh tâm",
    "passive-metal": "Kim thể",
    "passive-leaf": "Mộc linh",
    "passive-water": "Thủy đức",
    "passive-flame": "Hỏa tâm",
    "passive-stone": "Hậu thổ",
    "passive-sun": "Quang minh",
    "passive-shadow": "U ám",
    "passive-wind": "Phong hành",
    "passive-lightning": "Lôi thể",
  },

  findSkill(skillRef, actor = S.player) {
    const code = String(skillRef?.code || skillRef?.id || skillRef || "");
    if (!code) return null;
    const matches = (skill) => String(skill?.code || skill?.id || "") === code;
    const equipped = (actor?.skills || []).find(matches);
    if (equipped) return this.normalize(equipped);
    const catalog = Object.values(CFG.SKILLS || {}).flatMap((tiers) =>
      Array.isArray(tiers) ? tiers.flat() : [],
    );
    const found = catalog.find(matches);
    return found ? this.normalize(found) : null;
  },

  normalize(skill) {
    if (!skill) return null;
    if (skill.damageType || skill.effectDur !== undefined) {
      return { ...skill, code: skill.code || skill.id, damageType: skill.damageType || skill.type || "PHYS" };
    }
    return typeof mapBESkillToFE === "function" ? mapBESkillToFE(skill) : skill;
  },

  profile(skill, { useDefaults = false } = {}) {
    const normalized = this.normalize(skill);
    const code = String(normalized?.code || normalized?.id || "");
    const root = String(normalized?.linhCan || "COMMON").toUpperCase();
    const custom = useDefaults ? {} : this.customProfiles[code] || {};
    const baseRoot = this.palette[root] ? root : "COMMON";
    const customRoot = this.palette[String(custom.root || "").toUpperCase()] ? String(custom.root).toUpperCase() : baseRoot;
    const effect = String(normalized?.effect || "").toLowerCase();
    const skillName = String(normalized?.name || normalized?.tenNangLuc || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    const isLightningShield = (root === "LOI" && ["shield", "buff_def", "buff_vitals"].includes(effect))
      || /than loi ho the|loi ho/.test(skillName);
    if (!this.allowedForms) this.allowedForms = new Set(Object.values(this.forms));
    const form = this.allowedForms.has(custom.form)
      ? custom.form
      : (this.allowedForms.has(normalized?.vfxForm) ? normalized.vfxForm : (this.forms[code] || (isLightningShield ? "thunder-shield" : this.fallbackForm(normalized))));
    const tier = Math.max(1, Number(normalized?.tier || 1));
    // The Admin catalog has the raw BE radius, while gameplay uses the mapped field.
    const areaUnits = Number(normalized?.aoeR ?? normalized?.dienRong ?? 0);
    const areaRadiusPx = Number(normalized?.aoeRadius || 0);
    const basePalette = this.palette[customRoot] || this.palette.COMMON;
    const colors = custom.colors && typeof custom.colors === "object" ? custom.colors : {};
    const requestedDuration = Number(custom.durationMs);
    return {
      code,
      root: customRoot,
      form,
      effect,
      tier,
      aoe: Boolean(normalized?.aoe || areaUnits > 0 || areaRadiusPx > 0),
      aoeR: areaUnits,
      aoeRadius: areaRadiusPx,
      category: String(normalized?.category || "ACTIVE").toUpperCase(),
      label: String(custom.label || this.labels[form] || normalized?.name || "Thần thông").slice(0, 60),
      durationMs: Number.isFinite(requestedDuration) && requestedDuration > 0
        ? Math.max(300, Math.min(1200, requestedDuration))
        : null,
      palette: {
        main: this.validColor(colors.main) ? colors.main : basePalette.main,
        light: this.validColor(colors.light) ? colors.light : basePalette.light,
        dark: this.validColor(colors.dark) ? colors.dark : basePalette.dark,
        accent: this.validColor(colors.accent) ? colors.accent : basePalette.accent,
      },
    };
  },

  validColor(value) { return /^#[0-9a-f]{6}$/i.test(String(value || "")); },

  fallbackForm(skill) {
    const effect = String(skill?.effect || "");
    if (effect === "heal") return "heal";
    if (effect === "restore_mp") return "meditate";
    if (effect === "cleanse") return "clear-heart";
    if (effect === "root") return "root";
    if (effect === "stun") return "lightning-chain";
    if (effect === "slow" || effect === "freeze") return "ice-pool";
    if (effect === "burn") return "flame-field";
    if (effect === "curse" || effect === "weaken" || effect === "drain") return "ghost-hand";
    if (effect === "shield" || effect === "buff_def" || effect === "buff_vitals") return "shield";
    if (effect.startsWith("buff_")) return "orbit";
    if (skill?.aoe || Number(skill?.aoeR || 0) > 0) return "field";
    return skill?.damageType === "PHYS" ? "slash" : "projectile";
  },

  point(actor) {
    return { x: Number(actor?.px ?? actor?.x ?? 0), y: Number(actor?.py ?? actor?.y ?? 0) };
  },

  castTiming(profile) {
    return { charge: 230, effect: profile.durationMs || (profile.tier >= 3 ? 760 : 580) };
  },

  phaseProgress(elapsed, duration) {
    return elapsed >= 0 && elapsed < duration ? elapsed / duration : null;
  },

  castMode(skillData) {
    const skill = this.normalize(skillData);
    if (String(skill?.category).toUpperCase() === "PASSIVE") return "passive";
    return Number(skill?.satThuong || 0) > 0 && !["heal", "shield", "cleanse", "speed"].includes(String(skill?.effect || ""))
      ? "impact"
      : "support";
  },

  isCasterPhase(mode) {
    return mode === "charge" || mode === "support" || mode === "passive";
  },

  spawn(skill, source, targets, mode = "impact", startedAt = Date.now(), profile = this.profile(skill)) {
    if (!skill || !source) return;
    const from = this.point(source);
    const points = (targets || []).slice(0, 12).map((target) => ({
      ...this.point(target),
      groundOffset: (Number(target?.animation?.height || target?.size) || 18) * 0.32,
      miss: Boolean(target?.miss),
      critical: Boolean(target?.critical),
    }));
    if (!points.length) points.push({ ...from, miss: false, critical: false });
    const timing = this.castTiming(profile);
    const duration = mode === "charge" ? timing.charge : timing.effect;
    const entry = { profile, from, targets: points, mode, startedAt, duration };
    if (this.isCasterPhase(mode)) entry.caster = source;
    this.active.push(entry);
    if (this.active.length > this.maxActive) this.active.splice(0, this.active.length - this.maxActive);
    return entry;
  },

  playCast(skill, source, targets, mode) {
    if (!skill || !source) return;
    const now = Date.now();
    const profile = this.profile(skill);
    const charge = this.spawn(skill, source, targets, "charge", now, profile);
    const effect = this.spawn(skill, source, targets, mode, now + charge.duration, profile);
    if (mode === "impact") effect.caster = source;
  },

  impact(skill, source, targets) {
    this.playCast(skill, source, targets, "impact");
  },

  support(skill, source) {
    this.playCast(skill, source, [source], "support");
  },

  activateBuff(skillData, durationMs) {
    const skill = this.normalize(skillData);
    if (!skill) return false;
    const effect = String(skill.effect || "").toLowerCase();
    if (!["shield", "speed", "buff_atk", "buff_def", "buff_crit", "buff_spd", "buff_cast", "buff_hp_regen", "buff_mp_regen", "buff_vitals"].includes(effect)) return false;
    const duration = Number(durationMs) > 0
      ? Number(durationMs)
      : Number(skill.effectDur || 0) * (1000 / 60);
    if (!(duration > 0)) return false;
    const code = String(skill.code || skill.id || effect);
    const now = Date.now();
    this.ownedBuffAuras = this.ownedBuffAuras.filter((entry) => entry.code !== code && entry.expiresAt > now);
    this.ownedBuffAuras.push({ skill, code, effect, expiresAt: now + duration });
    return true;
  },

  basicAttack(source, target, outcome = {}) {
    if (!source || !target) return;
    const root = String(source.linhCan || "COMMON").toUpperCase();
    const profile = {
      code: "BASIC_ATTACK",
      root: this.palette[root] ? root : "COMMON",
      form: ({
        sword: "sword-swing", blade: "slash", mace: "mace-crush",
        hammer: "mountain-slam", spear: "piercing-thrust", staff: "projectile",
        bow: "arrow", crossbow: "crossbow-bolt",
      })[outcome.attackStyle] || "slash",
      tier: 1,
      category: "ACTIVE",
      aoeR: 0,
    };
    this.active.push({
      profile,
      from: this.point(source),
      targets: [{ ...this.point(target), miss: Boolean(outcome.miss), critical: Boolean(outcome.critical) }],
      mode: "basic-attack",
      startedAt: Date.now(),
      duration: 300,
    });
    if (this.active.length > this.maxActive) this.active.splice(0, this.active.length - this.maxActive);
  },

  monsterAttack(monster, target, outcome = {}) {
    if (!monster || !target) return;
    const element = String(monster.linhCan || monster.element || monster.nguHanh?.[0] || "COMMON").toUpperCase();
    const attackType = String(monster.attackType || "PHYSICAL").toUpperCase();
    const forms = {
      KIM: "slash", MOC: "root", THUY: "ice-arrow", HOA: "fireball", THO: "stone-strike",
      QUANG: "light-blade", AM: "shadow-needles", PHONG: "wind-wave", LOI: "thunder-strike",
    };
    const root = this.palette[element] ? element : "COMMON";
    const profile = {
      code: `MONSTER_${root}_ATTACK`,
      root,
      form: attackType === "MAGIC" ? (forms[root] || "projectile") : "claw",
      tier: Math.max(1, Number(monster.tier || 1)),
      category: "ACTIVE",
      aoeR: 0,
    };
    this.active.push({
      profile,
      from: this.point(monster),
      targets: [{ ...this.point(target), miss: Boolean(outcome.miss), critical: false }],
      mode: "monster-attack",
      startedAt: Date.now(),
      duration: profile.form === "claw" ? 340 : 520,
    });
    if (this.active.length > this.maxActive) this.active.splice(0, this.active.length - this.maxActive);
  },

  telegraphImpact(x, y, radiusPx, element = "COMMON") {
    const key = String(element || "COMMON").toUpperCase();
    const root = this.palette[key] ? key : "COMMON";
    const form = ({
      KIM: "shatter",
      MOC: "root",
      THUY: "ice-pool",
      HOA: "flame-field",
      THO: "quake",
      QUANG: "sun-column",
      AM: "void-field",
      PHONG: "vortex",
      LOI: "lightning-rain",
    })[root] || "starburst";
    const profile = {
      code: `TELEGRAPH_${root}`,
      root,
      form,
      effect: "",
      tier: 3,
      aoe: true,
      aoeR: 0,
      aoeRadius: Math.max(12, Number(radiusPx) || 24),
      category: "ACTIVE",
      label: "",
      durationMs: 560,
      palette: this.palette[root] || this.palette.COMMON,
    };
    const pt = { x: Number(x) || 0, y: Number(y) || 0, miss: false, critical: false, groundOffset: 6 };
    this.active.push({
      profile,
      from: pt,
      targets: [pt],
      mode: "impact",
      startedAt: Date.now(),
      duration: 560,
    });
    if (this.active.length > this.maxActive) this.active.splice(0, this.active.length - this.maxActive);
  },

  preview(skillData) {
    const skill = this.normalize(skillData);
    if (!S.player || !skill) return;
    const source = S.player;
    const mode = this.castMode(skill);
    if (mode !== "impact") {
      this.playCast(skill, source, [source], mode);
      return;
    }
    const maxRange = Combat.skillRange(skill, source);
    const target = (S.target && !S.target.dead && dist(S.target.px, S.target.py, source.px, source.py) <= maxRange)
      ? S.target
      : (S.monsters || [])
          .filter((monster) => !monster.dead)
          .sort((a, b) => dist(a.px, a.py, source.px, source.py) - dist(b.px, b.py, source.px, source.py))
          .find((monster) => dist(monster.px, monster.py, source.px, source.py) <= maxRange);
    const previewTarget = target || { px: source.px + (source.direction === "left" ? -36 : 36), py: source.py };
    this.playCast(skill, source, [previewTarget], mode);
  },

  rendersOnLayer(mode, profile, layer) {
    const casterPhase = this.isCasterPhase(mode);
    if (layer === "behind") return casterPhase;
    if (layer !== "front" || !casterPhase) return true;
    return mode === "passive" || (mode === "support" && profile.form === "thunder-shield");
  },

  drawCastPhase(mode, origin, targets, profile, progress, layer = "all") {
    if (!this.rendersOnLayer(mode, profile, layer)) return;
    const palette = profile.palette || this.palette[profile.root] || this.palette.COMMON;
    if (this.isCasterPhase(mode)) {
      // Compact self effects around the caster's feet. Projectiles and target effects keep their scale.
      const scale = 0.63;
      ctx.save();
      try {
        ctx.translate(origin.x * (1 - scale), origin.y * (1 - scale));
        ctx.scale(scale, scale);
        if (mode === "charge") this.drawCharge(origin, profile, palette, progress);
        else if (mode === "support") this.drawSupport(origin, profile, palette, progress, layer);
        else this.drawPassive(origin, profile, palette, progress, layer);
      } finally {
        ctx.restore();
      }
    } else {
      // Area damage can hit multiple enemies but the cast has one visual center.
      const visualTargets = mode === "impact" && profile.aoe ? targets.slice(0, 1) : targets;
      if (mode === "impact" && profile.aoe && targets[0]) {
        const hitRadius = this.areaRadius(profile.aoeR, profile.aoeRadius);
        if (hitRadius > 0 && !this.customImpactForms.has(profile.form)) {
          this.drawAreaRing(targets[0], hitRadius, palette, progress);
        }
        // Always show impact bursts on every secondary target damaged by the AOE.
        for (const extra of targets.slice(1)) this.drawBurst(extra, palette, progress, 1, 0, 0.78);
      }
      for (const target of visualTargets) {
        if (mode === "basic-attack" && profile.form === "slash") this.drawMelee(origin, target, palette, progress, target, profile.tier);
        else if (mode === "monster-attack") this.drawMonsterAttack(origin, target, profile, palette, progress, target);
        else this.drawImpact(origin, target, profile, palette, progress, target);
      }
    }
  },

  getPixelLayer(worldContext, displayScale) {
    if (!this.pixelLayer) this.pixelLayer = document.createElement("canvas").getContext("2d");
    const pixels = this.pixelLayer;
    if (!pixels) return null;
    const width = Math.ceil(worldContext.canvas.width / displayScale);
    const height = Math.ceil(worldContext.canvas.height / displayScale);
    if (pixels.canvas.width !== width) pixels.canvas.width = width;
    if (pixels.canvas.height !== height) pixels.canvas.height = height;
    pixels.clearRect(0, 0, width, height);
    return pixels;
  },

  draw(cameraX, cameraY, layer = "all", positionForCaster, displayScale = 1) {
    if (!ctx || !this.active.length) return;
    const now = Date.now();
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true;
    const showCasterEffects = typeof VisualEffects === "undefined" || VisualEffects.arePersistentEffectsEnabled();
    this.active = this.active.filter((entry) => now - entry.startedAt < (reduceMotion ? Math.min(entry.duration, 360) : entry.duration));
    const worldContext = ctx;
    let pixels;
    try {
      for (const entry of this.active) {
        if (!this.rendersOnLayer(entry.mode, entry.profile, layer)) continue;
        if (!showCasterEffects && this.isCasterPhase(entry.mode)) continue;
        const elapsed = now - entry.startedAt;
        const phase = this.phaseProgress(elapsed, entry.duration);
        if (phase === null) continue;
        const progress = reduceMotion
          ? (entry.mode === "impact" && entry.profile.form === "fireball" ? 0.76 : 0.55)
          : phase;
        const from = entry.caster ? positionForCaster?.(entry.caster) ?? this.point(entry.caster) : entry.from;
        if (entry.mode === "impact" && entry.caster) {
          // Release the projectile from the caster's rendered position, then keep its path stable.
          entry.from = from;
          delete entry.caster;
        }
        const origin = { x: Math.round(from.x - cameraX), y: Math.round(from.y - cameraY) };
        const targets = entry.targets.map((target) => ({
          ...target, x: Math.round(target.x - cameraX), y: Math.round(target.y - cameraY),
        }));
        // Render at the preview's logical pixel density, then magnify the finished layer.
        if (displayScale > 1 && pixels === undefined) {
          pixels = this.getPixelLayer(worldContext, displayScale);
          if (pixels) ctx = pixels;
        }
        ctx.save();
        try {
          ctx.globalAlpha = 1;
          ctx.globalCompositeOperation = "source-over";
          ctx.imageSmoothingEnabled = false;
          this.drawCastPhase(entry.mode, origin, targets, entry.profile, progress, layer);
        } finally {
          ctx.restore();
        }
      }
    } finally {
      if (pixels) ctx = worldContext;
    }
    if (pixels) {
      worldContext.save();
      try {
        worldContext.globalAlpha = 1;
        worldContext.globalCompositeOperation = "source-over";
        worldContext.imageSmoothingEnabled = false;
        worldContext.drawImage(pixels.canvas, 0, 0);
      } finally {
        worldContext.restore();
      }
    }
  },

  colorStamp(x, y, size, color, alpha = 1) {
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.fillStyle = color;
    const width = Math.max(1, Math.round(size * 0.78));
    ctx.fillRect(Math.round(x - width / 2), Math.round(y - width / 2), width, width);
  },

  drawCharge(origin, profile, palette, progress) {
    const pulse = progress < 0.55 ? 1 : 0.62;
    const lift = progress * 5;
    const forms = {
      KIM: [[-8, 1], [-4, -5], [4, -4], [8, 2]],
      MOC: [[-8, -2], [-4, -7], [3, -5], [8, 0]],
      THUY: [[-7, 1], [-4, -6], [4, -6], [7, 1]],
      HOA: [[-7, 1], [-3, -5], [3, -7], [7, 0]],
      THO: [[-8, 2], [-4, -4], [4, -4], [8, 2]],
      QUANG: [[-8, 0], [-4, -5], [0, -8], [5, -5], [8, 0]],
      AM: [[-8, 2], [-4, -4], [4, -4], [8, 2]],
      PHONG: [[-9, -1], [-5, -5], [2, -3], [8, 1]],
      LOI: [[-7, 2], [-3, -5], [3, 1], [7, -6]],
      COMMON: [[-7, 0], [-3, -6], [3, -6], [7, 0]],
    }[profile.root] || [];
    for (let i = 0; i < forms.length; i += 1) {
      const [x, y] = forms[i];
      const drift = Math.sin(progress * Math.PI * 2 + i * Math.PI / 2) * 2;
      this.colorStamp(origin.x + x + drift, origin.y + y - lift, i % 2 ? 3 : 4, i % 2 ? palette.main : palette.light, pulse);
    }
    this.colorStamp(origin.x, origin.y - 3 - lift, 3, palette.accent, pulse);
    this.drawPixelRing(origin.x, origin.y + 3, 7 + progress * 3, palette.dark, pulse * 0.5, 1);
  },

  drawImpact(origin, target, profile, palette, progress, outcome) {
    const form = profile.form;
    const isSelf = form.startsWith("passive-") || ["heal", "growth", "shield", "water-shield", "stone-armor", "thunder-shield", "meditate", "clear-heart", "solar-mark", "light-speed", "leaf-speed", "earth-rune"].includes(form);
    const missOffset = outcome.miss ? 6 : 0;
    const point = isSelf
      ? origin
      : { x: target.x + missOffset, y: target.y - missOffset * 0.5 };
    if (form === "shatter") {
      this.drawShatter(point, palette, progress, profile.tier);
    } else if (form === "sword-swing") {
      this.drawSwordSwing(origin, point, palette, progress);
    } else if (form === "piercing-thrust") {
      this.drawSpearThrust(origin, point, palette, progress);
    } else if (form === "arrow-volley") {
      for (const offset of [-7, 0, 7]) {
        this.drawProjectile(origin, { x: point.x, y: point.y + offset }, palette, progress, "arrow", profile.tier);
      }
    } else if (form === "arrow-fan") {
      this.drawArrowFan(origin, point, palette, progress, profile.tier);
    } else if (form === "arrow-rain") {
      this.drawArrowRain(point, palette, progress, profile.tier);
    } else if (form === "crossbow-bolt") {
      this.drawProjectile(origin, point, palette, progress, "bolt", profile.tier);
    } else if (form === "mace-crush") {
      this.drawShatter(point, palette, progress, profile.tier);
    } else if (["slash", "crescent", "light-blade", "wind-blade", "stone-strike"].includes(form)) {
      this.drawSlash(origin, point, palette, progress, profile.tier, form);
    } else if (["projectile", "fireball", "arrow", "bolt", "ice-arrow", "wood-spirit", "shadow-needles", "candle-flame"].includes(form)) {
      this.drawProjectile(origin, point, palette, progress, form, profile.tier);
    } else if (form === "forest") {
      this.drawForest(point, palette, progress, profile.tier);
    } else if (form === "stone-cage") {
      this.drawStoneCage(point, palette, progress, profile.tier);
    } else if (form === "cyclone-cage") {
      this.drawCycloneCage(point, palette, progress, profile.tier);
    } else if (["root", "branch", "curse-web"].includes(form)) {
      this.drawRoot(point, palette, progress, form, profile.tier);
    } else if (form === "growth") {
      this.drawGrowth(point, palette, progress, form, profile.tier);
    } else if (["shield", "water-shield", "stone-armor", "thunder-shield"].includes(form)) {
      this.drawShield(origin, palette, progress, profile.tier, form);
    } else if (form === "mountain-slam") {
      this.drawMountainSlam(point, palette, progress, profile.tier);
    } else if (["quake", "earth-rune"].includes(form)) {
      this.drawQuake(point, palette, progress, profile.tier);
    } else if (["lightning-chain", "sky-bolt", "thunder-strike", "lightning-rain"].includes(form)) {
      this.drawLightning(origin, point, palette, progress, form, profile.tier);
    } else if (["tide", "water-current", "wind-wave", "vortex", "nine-gales"].includes(form)) {
      this.drawWave(origin, point, palette, progress, form, profile.tier);
    } else if (["snowfall", "blade-rain", "sun-column", "volcanic-lotus"].includes(form)) {
      this.drawRain(point, palette, progress, form, profile.tier);
    } else if (form === "fire-lotus") {
      this.drawLotus(point, palette, progress, profile.tier);
    } else if (form === "starburst") {
      this.drawStarburst(point, palette, progress, profile.tier);
    } else if (form === "dark-eye") {
      this.drawDarkEye(point, palette, progress, profile.tier);
    } else if (form === "ghost-hand") {
      this.drawGhostHand(point, palette, progress, profile.tier);
    } else if (["soul-drain", "am-thuc"].includes(form)) {
      this.drawSoulDrain(origin, point, palette, progress, form);
    } else if (["ice-pool", "flame-field", "void-field", "storm-field", "field"].includes(form)) {
      this.drawField(point, palette, progress, profile, form);
    } else if (["curse-web", "ghost-hand", "dark-eye", "soul-drain", "void-field", "am-thuc"].includes(form)) {
      this.drawCurse(point, palette, progress, form, profile.tier);
    } else if (["heal", "growth", "star-heal", "purify", "clear-heart", "solar-mark", "light-speed", "leaf-speed", "meditate", "five-elements", "fivefold", "fire-lotus", "starburst", "thien-quang"].includes(form)) {
      this.drawSupport(point, profile, palette, progress);
    } else if (["orbit", "five-elements", "meditate", "clear-heart", "solar-mark", "light-speed", "leaf-speed", "purify", "star-heal", "heal"].includes(form)) {
      this.drawOrbit(point, palette, progress, form, profile.tier);
    } else {
      this.drawBurst(point, palette, progress, profile.tier, profile.aoeR);
    }
    if (outcome.miss) {
      this.colorStamp(target.x + 7, target.y - 8, 3, palette.accent, 0.86);
      this.colorStamp(target.x + 12, target.y - 12, 2, palette.light, 0.76);
    }
    if (!isSelf) this.drawElementalImpact(point, profile, progress, outcome);
    if (outcome.critical && progress > 0.55) this.drawBurst(point, { ...palette, main: palette.light }, progress, profile.tier + 1, profile.aoeR);
  },

  customImpactForms: new Set(["fireball", "flame-field", "volcanic-lotus"]),
  projectileForms: new Set(["projectile", "fireball", "arrow", "bolt", "ice-arrow", "wood-spirit", "shadow-needles", "candle-flame", "crossbow-bolt", "arrow-volley"]),

  // Hỏa Cầu: cầu lửa nhỏ phát sáng + vệt tàn lửa, bay tới mục tiêu rồi nổ gọn (tia lửa văng + khói).
  // Vài arc/gradient mỗi frame, blend "lighter" cho cảm giác cháy sáng mà vẫn nhẹ máy.
  drawFireball(origin, point, palette, progress, tier = 1) {
    const HIT = 0.62;
    const dx = point.x - origin.x, dy = point.y - origin.y;
    const length = Math.hypot(dx, dy) || 1;
    const ux = dx / length, uy = dy / length;
    const big = tier >= 3 ? 1.15 : 0.85;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    if (progress < HIT) {
      const t = progress / HIT;
      const travel = t * t * (3 - 2 * t);
      const arc = Math.sin(travel * Math.PI) * Math.min(10, length * 0.12);
      const hx = origin.x + dx * travel, hy = origin.y + dy * travel - arc;
      for (let i = 1; i <= 9; i += 1) {
        const back = i * 1.45;
        const wob = Math.sin(progress * 40 + i * 1.7) * (0.4 + i * 0.12);
        const ex = hx - ux * back - uy * wob, ey = hy - uy * back + ux * wob + i * 0.15;
        const color = i < 3 ? "#ffd25a" : (i < 6 ? "#ff7a1c" : "#c2361a");
        this.colorStamp(ex, ey, i < 3 ? 3 * big : 1, color, 0.78 - i * 0.075);
      }
      const flick = 1 + Math.sin(progress * 60) * 0.12;
      const glow = ctx.createRadialGradient(hx, hy, 0, hx, hy, 5.5 * big * flick);
      glow.addColorStop(0, "rgba(255,230,160,0.95)");
      glow.addColorStop(0.35, "rgba(255,120,30,0.8)");
      glow.addColorStop(1, "rgba(255,70,10,0)");
      ctx.globalAlpha = 1;
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(hx, hy, 5.5 * big * flick, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#fff6d8";
      ctx.beginPath(); ctx.arc(hx, hy, 1.6 * big, 0, Math.PI * 2); ctx.fill();
    } else {
      const b = (progress - HIT) / (1 - HIT);
      const fade = 1 - b;
      const r = (4 + b * 7) * big;
      const flash = ctx.createRadialGradient(point.x, point.y, 0, point.x, point.y, r);
      flash.addColorStop(0, "rgba(255,245,200," + (0.95 * fade) + ")");
      flash.addColorStop(0.45, "rgba(255,140,30," + (0.7 * fade) + ")");
      flash.addColorStop(1, "rgba(200,40,10,0)");
      ctx.fillStyle = flash;
      ctx.beginPath(); ctx.arc(point.x, point.y, r, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 0.85 * fade;
      ctx.strokeStyle = "#ffb347";
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(point.x, point.y, (3 + b * 9) * big, 0, Math.PI * 2); ctx.stroke();
      for (let i = 0; i < 12; i += 1) {
        const a = (i / 12) * Math.PI * 2 + (i % 3) * 0.13;
        const d = (2 + b * (8 + (i % 3) * 2)) * big;
        this.colorStamp(point.x + Math.cos(a) * d, point.y + Math.sin(a) * d * 0.8 - b * 3,
          i % 3 ? 1 : 2, i % 2 ? "#ffd25a" : "#ff6a1a", fade);
      }
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 0.35 * fade;
      ctx.fillStyle = "#3a2a24";
      ctx.beginPath(); ctx.arc(point.x, point.y - 3 - b * 6, (2 + b * 4) * big, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  },

  // Hỏa Yểm / Hỏa Vực: thiêu cháy cả vùng (đúng bán kính trúng BE): đất cháy xém + nhiều lưỡi lửa bập bùng
  // phân bố đều trong vùng + tàn lửa bay lên. Số lưỡi lửa có giới hạn để máy yếu vẫn 60 FPS.
  drawFlameField(point, palette, progress, profile) {
    const R = Math.max(8, this.areaRadius(profile.aoeR || 1.5, profile.aoeRadius));
    const ignite = Math.min(1, progress / 0.22);
    const fade = progress < 0.75 ? 1 : Math.max(0, (1 - progress) / 0.25);
    ctx.save();
    const scorch = ctx.createRadialGradient(point.x, point.y, 0, point.x, point.y, Math.max(1, R * ignite));
    scorch.addColorStop(0, "rgba(90,20,8," + (0.42 * fade) + ")");
    scorch.addColorStop(0.7, "rgba(150,40,10," + (0.25 * fade) + ")");
    scorch.addColorStop(1, "rgba(150,40,10,0)");
    ctx.fillStyle = scorch;
    ctx.beginPath(); ctx.arc(point.x, point.y, R * ignite, 0, Math.PI * 2); ctx.fill();
    const tongues = Math.min(16, 7 + Math.round(R * 0.45) + (profile.tier >= 3 ? 3 : 0));
    const golden = 2.39996;
    for (let i = 0; i < tongues; i += 1) {
      const rr = R * 0.92 * Math.sqrt((i + 0.5) / tongues);
      const front = Math.max(0, Math.min(1, (ignite - rr / R) * 9));
      if (front === 0) continue;
      const a = i * golden;
      const x = point.x + Math.cos(a) * rr, y = point.y + Math.sin(a) * rr;
      const start = (i % 5) * 0.03;
      const local = Math.max(0, Math.min(1, (progress - start) / 0.25));
      const flick = 0.7 + 0.3 * Math.sin(progress * 34 + i * 2.1);
      const rise = local * local * (3 - 2 * local) * front;
      const h = (3.6 + (i % 3) * 1.35) * rise * flick * fade * (profile.tier >= 3 ? 1.3 : 1);
      if (h < 0.6) continue;
      const w = 0.9 + (i % 2) * 0.35;
      const sway = Math.sin(progress * 22 + i) * 0.8;
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 0.8 * rise * fade;
      ctx.fillStyle = i % 3 ? "#e8461a" : "#c92e14";
      ctx.beginPath();
      ctx.moveTo(x - w, y);
      ctx.quadraticCurveTo(x - w * 0.9, y - h * 0.55, x + sway, y - h);
      ctx.quadraticCurveTo(x + w * 0.9, y - h * 0.55, x + w, y);
      ctx.closePath(); ctx.fill();
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = 0.85 * rise * fade;
      ctx.fillStyle = "#ffb43c";
      ctx.beginPath();
      ctx.moveTo(x - w * 0.5, y);
      ctx.quadraticCurveTo(x - w * 0.4, y - h * 0.4, x + sway * 0.6, y - h * 0.68);
      ctx.quadraticCurveTo(x + w * 0.4, y - h * 0.4, x + w * 0.5, y);
      ctx.closePath(); ctx.fill();
    }
    for (let i = 0; i < 12; i += 1) {
      const a = i * golden * 1.7;
      const rr = R * 0.8 * (((i * 37) % 12) / 12);
      const rise = ((progress * 1.6 + i * 0.13) % 1);
      this.colorStamp(point.x + Math.cos(a) * rr, point.y + Math.sin(a) * rr - rise * 12,
        1, i % 2 ? "#ffd25a" : "#ff8a2a", (1 - rise) * 0.9 * fade);
    }
    ctx.globalAlpha = 0.3 * fade * (1 - Math.max(0, progress - 0.5));
    ctx.strokeStyle = "#ff7a2c";
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(point.x, point.y, R * ignite, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  },

  loadImpactAtlas() {
    if (!this.impactAtlasImage && typeof Image !== "undefined") {
      this.impactAtlasImage = new Image();
      this.impactAtlasImage.src = this.elementalImpactAtlas;
    }
  },

  drawElementalImpact(point, profile, progress, outcome = {}) {
    if (outcome.miss || !ctx) return;
    // Sprite nổ chung theo hệ: chỉ là điểm nhấn nhỏ khi trúng. Skill có hiệu ứng riêng hoặc diện rộng tự vẽ phần nổ.
    if (profile.aoe || profile.form === "five-elements" || this.customImpactForms.has(profile.form)) return;
    const hitAt = this.projectileForms.has(profile.form) ? this.projectileHitAt : 0;
    if (progress < hitAt) return;
    progress = (progress - hitAt) / (1 - hitAt);
    const row = this.impactRows[profile.root];
    if (!row) return;
    const atlas = this.impactAtlasImage;
    if (!atlas?.complete || !atlas.naturalWidth || !atlas.naturalHeight) return;
    const tier = Math.max(1, Number(profile.tier || 1));
    const blendFrames = profile.root === "HOA" || profile.root === "THUY";
    const framePosition = blendFrames ? Math.min(3, progress * 3.5) : Math.min(3, Math.floor(progress * 4));
    const firstFrame = Math.floor(framePosition);
    const mix = framePosition - firstFrame;
    const alpha = Math.min(1, (1 - progress) * 4) * (blendFrames ? Math.min(1, progress * 12) : 1);
    if (alpha <= 0) return;
    const breath = blendFrames ? 0.92 + Math.sin(progress * Math.PI) * 0.08 : 1;
    const scale = Math.min(25, 17 + (tier - 1) * 3) * breath / 314;
    const height = row.bottom - row.top;
    const groundY = point.y + (outcome.groundOffset ?? 6);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    try {
      for (let frame = firstFrame; frame <= Math.ceil(framePosition); frame += 1) {
        const left = this.impactColumns[frame];
        const width = this.impactColumns[frame + 1] - left;
        ctx.globalAlpha = alpha * (frame === firstFrame ? 1 - mix : mix);
        ctx.drawImage(atlas, left, row.top, width, height,
          point.x - (row.centers[frame] - left) * scale, groundY - (row.baseline - row.top) * scale,
          width * scale, height * scale);
      }
    } finally {
      ctx.restore();
    }
  },

  drawMonsterAttack(origin, target, profile, palette, progress, outcome) {
    if (profile.form === "claw") {
      this.drawMelee(origin, target, palette, progress, outcome, profile.tier);
      return;
    }
    if (profile.form === "root") this.drawRoot(target, palette, progress, profile.form, profile.tier);
    else if (profile.form === "stone-strike") this.drawQuake(target, palette, progress, profile.tier);
    else this.drawProjectile(origin, target, palette, progress, profile.form, profile.tier);
    if (outcome.miss && progress > 0.72) this.drawPixelRing(target.x + 8, target.y - 5, 4, palette.accent, 0.75, 2);
  },

  drawMelee(origin, point, palette, progress, outcome, tier) {
    const dx = point.x - origin.x;
    const dy = point.y - origin.y;
    const length = Math.hypot(dx, dy) || 1;
    const ux = dx / length;
    const uy = dy / length;
    const sideX = -uy;
    const sideY = ux;
    const reach = Math.min(length, 13 + Math.sin(Math.min(1, progress * 1.2) * Math.PI) * (tier >= 3 ? 22 : 17));
    const endX = origin.x + ux * reach;
    const endY = origin.y + uy * reach - 5;
    if (progress > 0.08 && progress < 0.92) {
      for (let i = -3; i <= 3; i += 1) {
        const x = endX + sideX * i * 2.2;
        const y = endY + sideY * i * 2.2;
        this.colorStamp(x, y, Math.abs(i) === 3 ? 2 : 3, i % 2 ? palette.main : palette.light, 1 - progress * 0.55);
      }
    }
    if (progress > 0.55) {
      if (outcome.miss) this.drawPixelRing(point.x + ux * 7, point.y - 5, 5, palette.accent, 0.7, 1);
      else this.drawBurst(point, palette, (progress - 0.55) / 0.45, tier, 0);
    }
  },

  drawArrowFan(origin, point, palette, progress, tier) {
    const baseAngle = Math.atan2(point.y - origin.y, point.x - origin.x);
    const distance = Math.max(18, Math.hypot(point.x - origin.x, point.y - origin.y));
    const angles = [-0.36, -0.18, 0, 0.18, 0.36];
    for (let i = 0; i < angles.length; i += 1) {
      const a = baseAngle + angles[i];
      const target = { x: origin.x + Math.cos(a) * distance, y: origin.y + Math.sin(a) * distance };
      this.drawProjectile(origin, target, palette, progress, "arrow", tier);
    }
  },

  drawArrowRain(point, palette, progress, tier) {
    const radius = 14 + (tier >= 3 ? 6 : 0);
    this.drawPixelRing(point.x, point.y + 4, radius, palette.main, Math.max(0.25, 0.78 - progress * 0.4), 1);
    const offsets = [
      [-10, -4, 0], [8, -6, 0.1], [-3, 2, 0.18], [12, 3, 0.24],
      [-13, 5, 0.3], [3, -8, 0.36], [0, 0, 0.42],
    ];
    for (let i = 0; i < offsets.length; i += 1) {
      const [ox, oy, delay] = offsets[i];
      const local = (progress - delay) / 0.56;
      if (local <= 0 || local >= 1) continue;
      const x = point.x + ox;
      const landY = point.y + oy;
      if (local < 0.72) {
        const drop = local / 0.72;
        const y = landY - 34 + drop * 34;
        this.colorStamp(x, y - 5, 2, palette.dark, 0.9);
        this.colorStamp(x, y - 2, 2, palette.main, 0.95);
        this.colorStamp(x, y + 1, 3, palette.light, 1);
      } else {
        this.drawBurst({ x, y: landY }, palette, (local - 0.72) / 0.28, 1, 0);
      }
    }
  },

  drawShatter(point, palette, progress, tier) {
    const shards = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
    const scatter = 3 + progress * (9 + (tier >= 3 ? 6 : 0));
    for (let i = 0; i < shards.length; i += 1) {
      const [dx, dy] = shards[i];
      const distance = scatter + (i % 3) * 2;
      this.colorStamp(point.x + dx * distance, point.y - 4 + dy * distance, i % 2 ? 3 : 4, i % 3 ? palette.main : palette.light, 1 - progress * 0.58);
    }
    this.colorStamp(point.x, point.y - 5, 5, palette.accent, Math.max(0.3, 1 - progress));
  },

  drawGrowth(point, palette, progress, form, tier) {
    const height = 4 + progress * (14 + (tier >= 3 ? 7 : 0));
    for (let stem = -1; stem <= 1; stem += 1) {
      const x = point.x + stem * 6;
      this.colorStamp(x, point.y + 2 - height * 0.45, 2, palette.dark, 0.95);
      this.colorStamp(x, point.y + 1 - height, 2, palette.main, 0.95);
      this.colorStamp(x - 3, point.y - height * 0.62, 3, palette.light, 0.9);
      this.colorStamp(x + 3, point.y - height * 0.82, 3, palette.main, 0.9);
    }
  },

  drawForest(point, palette, progress, tier) {
    const height = 9 + progress * (10 + (tier >= 3 ? 6 : 0));
    for (let tree = -1; tree <= 1; tree += 1) {
      const x = point.x + tree * 12;
      const canopy = height * (tree === 0 ? 1 : 0.72);
      for (let row = 0; row < 3; row += 1) {
        const width = 3 - row;
        for (let column = -width; column <= width; column += 1) {
          this.colorStamp(x + column * 3, point.y - canopy + row * 4, row === 1 ? 4 : 3, column % 2 ? palette.main : palette.light, 0.92);
        }
      }
      this.colorStamp(x, point.y + 1, 3, palette.dark, 0.92);
    }
    this.drawPixelRing(point.x, point.y + 5, 14 + progress * 7, palette.main, 0.65, 2);
  },

  drawStoneCage(point, palette, progress, tier) {
    const height = 7 + progress * (12 + (tier >= 3 ? 6 : 0));
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i += 1) {
        const x = point.x + side * (9 + (i % 2) * 5);
        const y = point.y + 4 - height + i * 3;
        this.colorStamp(x, y, 4, i === 1 ? palette.light : palette.main, 0.95);
        this.colorStamp(x, y + 5, 3, palette.dark, 0.9);
      }
    }
    this.drawPixelRing(point.x, point.y + 5, 12 + progress * 5, palette.dark, 0.58, 2);
  },

  drawCycloneCage(point, palette, progress, tier) {
    const height = 8 + progress * (14 + (tier >= 3 ? 5 : 0));
    for (let i = 0; i < 6; i += 1) {
      const phase = progress * Math.PI * 2 + i * Math.PI / 3;
      const x = point.x + Math.round(Math.cos(phase) * (9 + i % 2 * 3));
      const y = point.y - height + i * 3;
      this.colorStamp(x, y, 4, i % 2 ? palette.main : palette.light, 0.92);
      this.colorStamp(x - 3, y + 4, 2, palette.accent, 0.78);
    }
    this.colorStamp(point.x, point.y - 6, 3, palette.light, 0.86);
  },

  drawMountainSlam(point, palette, progress, tier) {
    const fall = Math.min(1, progress * 1.6);
    const boulderY = point.y - 28 + fall * 27;
    for (let row = 0; row < 3; row += 1) {
      for (let col = -row; col <= row; col += 1) {
        this.colorStamp(point.x + col * 4, boulderY + row * 3, 4, row === 0 ? palette.light : palette.main, 0.95);
      }
    }
    if (progress > 0.48) this.drawQuake(point, palette, (progress - 0.48) / 0.52, tier);
  },

  drawDarkEye(point, palette, progress, tier) {
    const open = Math.min(1, progress * 2.2);
    for (let i = -5; i <= 5; i += 1) {
      const height = Math.max(1, Math.round((5 - Math.abs(i)) * open * 0.5));
      this.colorStamp(point.x + i * 2, point.y - 7 - height, 2, palette.main, 0.92);
      this.colorStamp(point.x + i * 2, point.y - 7 + height, 2, palette.main, 0.92);
    }
    this.colorStamp(point.x, point.y - 7, tier >= 3 ? 5 : 4, palette.dark, 0.98);
    this.colorStamp(point.x, point.y - 7, 2, palette.light, 1);
    if (progress > 0.4) this.colorStamp(point.x + (progress > 0.7 ? 1 : 0), point.y - 7, 1, palette.accent, 1);
  },

  drawGhostHand(point, palette, progress, tier) {
    const rise = progress * (12 + (tier >= 3 ? 5 : 0));
    const palmY = point.y + 2 - rise;
    this.colorStamp(point.x, palmY, 6, palette.main, 0.86);
    for (let finger = -2; finger <= 2; finger += 1) {
      const height = 5 + (2 - Math.abs(finger)) * 2;
      this.colorStamp(point.x + finger * 3, palmY - height, 2, palette.light, 0.92);
    }
    this.colorStamp(point.x - 7, palmY - 3, 2, palette.accent, 0.82);
    this.colorStamp(point.x + 7, palmY - 3, 2, palette.accent, 0.82);
  },

  drawSoulDrain(origin, point, palette, progress, form) {
    const steps = 7;
    for (let i = 0; i < steps; i += 1) {
      const t = Math.max(0, 1 - progress) * (i / (steps - 1));
      const x = point.x + (origin.x - point.x) * t;
      const y = point.y - 7 + (origin.y - point.y) * t + Math.sin(progress * 9 + i * 1.4) * 3;
      this.colorStamp(x, y, i % 2 ? 2 : 3, i % 2 ? palette.main : palette.light, 0.9 - i * 0.06);
    }
    this.colorStamp(point.x, point.y - 6, 5, form === "am-thuc" ? palette.accent : palette.dark, 0.94);
    this.colorStamp(point.x, point.y - 6, 2, palette.light, 1);
  },

  drawLotus(point, palette, progress, tier) {
    const spread = 4 + progress * (8 + (tier >= 3 ? 5 : 0));
    for (let i = 0; i < 8; i += 1) {
      const angle = (Math.PI * 2 * i) / 8;
      const x = point.x + Math.round(Math.cos(angle) * spread);
      const y = point.y - 5 + Math.round(Math.sin(angle) * spread * 0.58);
      this.colorStamp(x, y, i % 2 ? 3 : 4, i % 2 ? palette.main : palette.light, 0.95);
      this.colorStamp(x, y + 4, 2, palette.accent, 0.88);
    }
    this.colorStamp(point.x, point.y - 5, 4, palette.light, 1);
    this.drawBurst(point, palette, progress, tier, 0);
  },

  drawStarburst(point, palette, progress, tier) {
    const rays = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]];
    const reach = 4 + progress * (11 + (tier >= 3 ? 6 : 0));
    for (let i = 0; i < rays.length; i += 1) {
      const [dx, dy] = rays[i];
      for (let step = 1; step <= 3; step += 1) {
        this.colorStamp(point.x + dx * reach * step / 3, point.y - 5 + dy * reach * step / 3, step === 2 ? 3 : 2, i % 2 ? palette.main : palette.light, 1 - progress * 0.52);
      }
    }
    this.colorStamp(point.x, point.y - 5, 5, palette.accent, 0.95);
  },

  // Khớp SKILL_AOE_BASE_RADIUS / SKILL_AOE_STEP ở BE (src/realtime/gameplay-service.js):
  // bán kính trúng = 12 + dienRong × 10 ô.
  areaBaseRadius: 12,
  areaRadiusStep: 10,
  areaRadiusScale: 10,

  areaRadius(aoeR, overrideRadius = 0) {
    const exact = Number(overrideRadius || 0);
    if (Number.isFinite(exact) && exact > 0) return exact;
    const units = Number(aoeR || 0);
    if (Number.isFinite(units) && units > 0) return this.areaBaseRadius + units * this.areaRadiusStep;
    return 0;
  },

  drawAreaRing(point, radius, palette, progress) {
    if (!point || !(radius > 0)) return;
    const grow = Math.min(1, progress / 0.35);
    const r = radius * grow;
    const alpha = Math.max(0.18, 0.85 - progress * 0.6);
    // Vùng ảnh hưởng rõ ràng (đúng bán kính trúng ở BE): nền mờ + viền sáng + sóng chấn lan từ tâm.
    // Chỉ vài lệnh arc mỗi frame/đòn → nhẹ cho máy yếu.
    const fade = Math.max(0, 1 - Math.max(0, progress - 0.35) / 0.65);
    ctx.save();
    ctx.globalAlpha = 0.2 * fade;
    ctx.fillStyle = palette.main;
    ctx.beginPath(); ctx.arc(point.x, point.y, r, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 0.9 * fade;
    ctx.strokeStyle = palette.light;
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(point.x, point.y, r, 0, Math.PI * 2); ctx.stroke();
    const wave = radius * Math.min(1, progress / 0.6);
    ctx.globalAlpha = 0.55 * fade;
    ctx.strokeStyle = palette.main;
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(point.x, point.y, wave * 0.6, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
    const count = Math.min(48, Math.max(16, Math.round(r * 1.6)));
    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * Math.PI * 2;
      this.colorStamp(point.x + Math.cos(angle) * r, point.y + Math.sin(angle) * r, 1, i % 2 ? palette.main : palette.light, alpha);
    }
  },

  drawPixelRing(x, y, radius, color, alpha, size) {
    const points = this.ringPoints;
    const step = radius < 4 ? 2 : 1;
    for (let i = 0; i < points.length; i += step) {
      const [dx, dy] = points[i];
      this.colorStamp(x + dx * radius, y + dy * radius, size, color, alpha);
    }
  },

  drawBurst(point, palette, progress, tier, aoeR = 0, opacity = 1) {
    const radius = 3.5 + progress * (7 + Math.min(aoeR, 3) * 3) * (tier >= 3 ? 1.3 : 1);
    const alpha = Math.max(0.22, 1 - progress * 0.72) * opacity;
    this.drawPixelRing(point.x, point.y, radius, palette.main, alpha, 3);
    this.drawPixelRing(point.x, point.y, radius * 0.62, palette.light, alpha, 2);
    const sparks = [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, -2], [2, 0], [0, 2], [-2, 0]];
    for (let i = 0; i < sparks.length; i += 1) {
      const [dx, dy] = sparks[i];
      const travel = 4.5 + progress * (7 + (i % 3) * 2);
      this.colorStamp(point.x + dx * travel, point.y + dy * travel, i % 2 ? 2 : 3, i % 3 ? palette.accent : palette.light, alpha);
    }
  },

  drawSwordSwing(origin, point, palette, progress) {
    const aim = Math.atan2(point.y - origin.y, point.x - origin.x);
    const angle = aim + (progress - 0.5) * 2.5;
    const x = origin.x + Math.cos(aim) * 4;
    const y = origin.y - 7 + Math.sin(aim) * 3;
    const alpha = Math.min(1, (1 - progress) * 3);
    for (let trail = 1; trail <= 5; trail += 1) {
      const previous = angle - trail * 0.14;
      this.colorStamp(x + Math.cos(previous) * 17, y + Math.sin(previous) * 17, 3, palette.main, alpha * (1 - trail / 6));
    }
    for (let reach = 3; reach <= 17; reach += 2) {
      this.colorStamp(x + Math.cos(angle) * reach, y + Math.sin(angle) * reach, 3, reach < 7 ? palette.accent : palette.light, alpha);
    }
  },

  drawSpearThrust(origin, point, palette, progress) {
    if (progress < 0.12 || progress > 0.88) return;
    const dx = point.x - origin.x;
    const dy = point.y - origin.y;
    const length = Math.hypot(dx, dy) || 1;
    const travel = Math.min(1, progress * 1.4);
    const tipX = origin.x + dx * travel;
    const tipY = origin.y + dy * travel;
    const trailX = -dy / length;
    const trailY = dx / length;
    for (let step = 0; step < 6; step += 1) {
      const x = tipX - dx / length * step * 3;
      const y = tipY - dy / length * step * 3;
      this.colorStamp(x, y, step < 2 ? 4 : 2, step % 2 ? palette.main : palette.light, 0.9);
    }
    this.colorStamp(tipX + trailX * 3, tipY + trailY * 3, 2, palette.accent, 0.9);
    this.colorStamp(tipX - trailX * 3, tipY - trailY * 3, 2, palette.accent, 0.9);
  },

  drawSlash(origin, point, palette, progress, tier, form = "slash") {
    if (progress < 0.18 || progress > 0.9) return;
    if (form === "crescent") {
      const spread = 5 + progress * (12 + (tier >= 3 ? 7 : 0));
      for (let i = -4; i <= 4; i += 1) {
        const x = point.x + i * 2.4;
        const y = point.y - 8 - Math.sqrt(Math.max(0, 16 - i * i)) * spread * 0.48;
        this.colorStamp(x, y, Math.abs(i) < 2 ? 3 : 2, i % 2 ? palette.main : palette.light, 0.95);
      }
      this.drawBurst(point, palette, Math.max(0, progress - 0.5), tier, 0);
      return;
    }
    if (form === "wind-blade") {
      for (let blade = -1; blade <= 1; blade += 1) {
        for (let step = 0; step < 6; step += 1) {
          this.colorStamp(point.x - 10 + step * 4, point.y - 10 + blade * 5 + step * 2, 3, step % 2 ? palette.main : palette.light, 0.9 - progress * 0.35);
        }
      }
      return;
    }
    if (form === "light-blade") {
      for (let step = -4; step <= 4; step += 1) {
        this.colorStamp(point.x + step * 2, point.y - 8 + step * 2, 3, palette.light, 0.95);
        this.colorStamp(point.x + step * 2, point.y + 8 - step * 2, 2, palette.main, 0.86);
      }
      this.colorStamp(point.x, point.y - 5, 4, palette.accent, 1);
      return;
    }
    if (form === "stone-strike") {
      this.drawStoneStrike(origin, point, palette, progress, tier);
      return;
    }
    const amount = Math.min(7, Math.floor((progress - 0.12) * 12));
    const horizontal = Math.abs(point.x - origin.x) >= Math.abs(point.y - origin.y);
    const alpha = Math.max(0.28, 1 - progress * 0.7);
    for (let i = -amount; i <= amount; i += 1) {
      const offset = i * 3;
      const x = horizontal ? point.x + offset : point.x + Math.sign(point.x - origin.x || 1) * 4;
      const y = horizontal ? point.y - offset - 5 : point.y + offset;
      this.colorStamp(x, y, i % 2 ? 3 : 4, palette.light, alpha);
      this.colorStamp(x + (horizontal ? 0 : 2), y + (horizontal ? 2 : 0), 2, palette.main, alpha * 0.85);
    }
    this.drawBurst(point, palette, Math.max(0, progress - 0.45), tier, 0);
  },

  drawStoneStrike(origin, point, palette, progress, tier) {
    const dx = point.x - origin.x;
    const dy = point.y - origin.y;
    const length = Math.hypot(dx, dy) || 1;
    const travel = Math.min(1, progress / 0.55);
    const fistX = origin.x + dx * travel;
    const fistY = origin.y + dy * travel - 3;
    for (let i = -2; i <= 2; i += 1) {
      this.colorStamp(fistX + i * 3, fistY + Math.abs(i), i % 2 ? 4 : 5, i === 0 ? palette.light : palette.main, 1 - progress * 0.45);
    }
    this.colorStamp(fistX - dy / length * 5, fistY + dx / length * 5, 3, palette.dark, 0.9);
    if (progress > 0.5) this.drawQuake(point, palette, (progress - 0.5) / 0.5, tier);
  },

  drawProjectile(origin, point, palette, progress, form, tier) {
    if (form === "fireball") return this.drawFireball(origin, point, palette, progress, tier);
    if (form === "fireball" && progress >= 0.62) {
      const burst = (progress - 0.62) / 0.38;
      this.drawBurst(point, palette, burst, tier, 0, 1 - burst);
      return;
    }
    const hitAt = this.projectileHitAt;
    const travel = Math.min(1, progress / hitAt);
    const headX = origin.x + (point.x - origin.x) * travel;
    const headY = origin.y + (point.y - origin.y) * travel;
    const dx = point.x - origin.x, dy = point.y - origin.y;
    const length = Math.hypot(dx, dy) || 1;
    const trailX = -dx / length, trailY = -dy / length;
    if (form === "arrow" || form === "bolt") {
      for (let i = 1; i <= 6; i += 1) {
        const color = form === "bolt" ? (i > 3 ? palette.accent : palette.light) : (i > 4 ? palette.accent : palette.light);
        this.colorStamp(headX + trailX * i * (form === "bolt" ? 2.5 : 2), headY + trailY * i * 2, form === "bolt" ? 3 : 2, color, 1);
      }
      this.colorStamp(headX, headY, form === "bolt" ? 5 : 4, palette.light, 1);
      if (progress > hitAt) this.drawBurst(point, palette, (progress - hitAt) / (1 - hitAt), tier, 0);
      return;
    }
    const count = form === "shadow-needles" ? 5 : 4;
    for (let i = count; i >= 0; i -= 1) {
      const size = Math.max(2, 5 - i * 0.7);
      this.colorStamp(headX + trailX * i * 3, headY + trailY * i * 3, size, i < 2 ? palette.light : palette.main, (1 - progress * 0.55) * (1 - i * 0.1));
    }
    if (form === "fireball" || form === "candle-flame") {
      this.colorStamp(headX - 3, headY + 4, 3, palette.accent, 0.8);
      this.colorStamp(headX + 4, headY - 3, 2, palette.light, 0.9);
    } else if (form === "ice-arrow") {
      this.colorStamp(headX - 4, headY - 3, 2, palette.accent, 0.9);
      this.colorStamp(headX + 3, headY + 4, 2, palette.accent, 0.9);
    } else if (form === "wood-spirit") {
      this.colorStamp(headX - 3, headY - 4, 3, palette.accent, 0.92);
      this.colorStamp(headX + 4, headY + 2, 2, palette.light, 0.92);
    }
    if (progress > hitAt) this.drawBurst(point, palette, (progress - hitAt) / (1 - hitAt), tier, 0);
  },

  drawRoot(point, palette, progress, form, tier) {
    const height = 6 + progress * (14 + (tier >= 3 ? 6 : 0));
    const alpha = Math.max(0.35, 1 - progress * 0.5);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 5; i += 1) {
        const rise = Math.min(height, i * 4 + progress * 7);
        this.colorStamp(point.x + side * (7 + (i % 2) * 2), point.y - rise, 3, i % 2 ? palette.dark : palette.main, alpha);
        if (form === "curse-web" && i < 3) this.colorStamp(point.x + side * (4 + i * 4), point.y - 8, 2, palette.light, alpha * 0.65);
      }
    }
    if (progress > 0.35) {
      this.drawPixelRing(point.x, point.y - 5, 11 + progress * 2, palette.main, alpha, 2);
      this.colorStamp(point.x, point.y - 12, 3, palette.light, alpha);
    }
  },

  drawShield(point, palette, progress, tier, form = "shield") {
    const points = [[0, -14], [7, -11], [11, -5], [10, 4], [5, 11], [0, 15], [-5, 11], [-10, 4], [-11, -5], [-7, -11]];
    const alpha = 0.45 + Math.sin(progress * Math.PI * 4) * 0.25;
    const size = tier >= 3 ? 3 : 2;
    for (let i = 0; i < points.length; i += 1) {
      const [x, y] = points[i];
      this.colorStamp(point.x + x, point.y - 8 + y, size, i % 2 ? palette.main : palette.light, alpha);
    }
    this.drawPixelRing(point.x, point.y, 18 + (tier >= 3 ? 3 : 0), palette.accent, alpha * 0.55, 1);
    if (form === "water-shield") {
      for (const side of [-1, 1]) this.colorStamp(point.x + side * 7, point.y - 3, 3, palette.accent, alpha);
    } else if (form === "stone-armor") {
      for (const side of [-1, 1]) {
        this.colorStamp(point.x + side * 12, point.y - 2, 4, palette.dark, alpha);
        this.colorStamp(point.x + side * 7, point.y + 6, 3, palette.main, alpha);
      }
    } else if (form === "thunder-shield") {
      this.colorStamp(point.x - 5, point.y - 10, 3, palette.accent, 0.95);
      this.colorStamp(point.x + 4, point.y + 2, 3, palette.accent, 0.95);
    }
  },

  drawQuake(point, palette, progress, tier) {
    const radius = 5 + progress * (17 + (tier >= 3 ? 7 : 0));
    for (const side of [-1, 1]) {
      for (let i = 0; i < 4; i += 1) {
        const x = point.x + side * (radius * (0.35 + i * 0.16));
        const y = point.y + 5 - i * (2 + progress * 4);
        this.colorStamp(x, y, i % 2 ? 3 : 4, i === 3 ? palette.light : palette.main, 1 - progress * 0.55);
      }
    }
    this.drawPixelRing(point.x, point.y + 5, radius, palette.dark, 0.72, 2);
  },

  drawLightning(origin, point, palette, progress, form, tier) {
    if (form === "lightning-chain") {
      const dx = point.x - origin.x;
      const dy = point.y - origin.y;
      const length = Math.hypot(dx, dy) || 1;
      const sideX = -dy / length;
      const sideY = dx / length;
      for (let i = 0; i <= 8; i += 1) {
        const t = i / 8;
        const jitter = i === 0 || i === 8 ? 0 : (i % 2 ? 4 : -4);
        this.colorStamp(origin.x + dx * t + sideX * jitter, origin.y + dy * t + sideY * jitter, i % 2 ? 3 : 4, i % 2 ? palette.light : palette.main, 0.96);
      }
      if (progress > 0.58) this.drawBurst(point, palette, (progress - 0.58) / 0.42, tier, 0);
      return;
    }
    const bolts = form === "lightning-rain" ? 5 : (form === "lightning-chain" ? 3 : 1);
    const startY = point.y - (25 + (tier >= 3 ? 8 : 0)) * (1 - Math.min(1, progress * 1.4));
    for (let bolt = 0; bolt < bolts; bolt += 1) {
      const shift = (bolt - (bolts - 1) / 2) * 8;
      const zig = [0, 3, -2, 4, -3, 1, 0];
      for (let i = 0; i < zig.length; i += 1) {
        const x = point.x + shift + zig[i];
        const y = startY + i * 5;
        this.colorStamp(x, y, i % 2 ? 3 : 4, i % 3 ? palette.light : palette.main, 0.95);
      }
    }
    if (progress > 0.45) this.drawBurst(point, palette, (progress - 0.45) / 0.55, tier, 0);
  },

  drawWave(origin, point, palette, progress, form, tier) {
    const direction = Math.sign(point.x - origin.x || 1);
    const span = 8 + progress * (24 + (tier >= 3 ? 12 : 0));
    const yOffset = form === "tide" ? 5 : 2;
    const count = form === "nine-gales" ? 9 : (form === "vortex" ? 5 : 7);
    for (let i = 0; i < count; i += 1) {
      const x = point.x - direction * (span - i * 4);
      const wave = Math.sin(i * 1.8 + progress * 8) * (form === "tide" ? 7 : 4);
      const y = point.y + yOffset + wave;
      const size = form === "tide" ? (i % 2 ? 5 : 7) : (i % 2 ? 3 : 5);
      this.colorStamp(x, y, size, i % 2 ? palette.main : palette.light, 0.9 - i * 0.045);
      this.colorStamp(x, y + (form === "wind-wave" ? -4 : 5), 2, palette.accent, 0.7 - i * 0.04);
      if (form === "nine-gales" && i % 2 === 0) this.colorStamp(x + direction * 2, y - 7, 2, palette.accent, 0.75);
      if (form === "vortex" && i < 5) this.colorStamp(point.x + Math.cos(progress * 7 + i) * (4 + i * 2), point.y + Math.sin(progress * 7 + i) * (3 + i * 2), 3, palette.accent, 0.8);
    }
    if (progress > 0.55) this.drawPixelRing(point.x, point.y, 8 + progress * 6, palette.light, 0.7, 2);
  },

  drawRain(point, palette, progress, form, tier) {
    if (form === "sun-column") {
      const height = 12 + progress * (22 + (tier >= 3 ? 8 : 0));
      for (let y = 0; y < 7; y += 1) {
        const offset = y * 3;
        this.colorStamp(point.x, point.y - height + offset, y % 2 ? 4 : 6, y % 2 ? palette.main : palette.light, 0.9);
        if (y % 2 === 0) {
          this.colorStamp(point.x - 6, point.y - height + offset + 1, 2, palette.accent, 0.75);
          this.colorStamp(point.x + 6, point.y - height + offset + 1, 2, palette.accent, 0.75);
        }
      }
      return;
    }
    const count = form === "blade-rain" || form === "snowfall" ? 5 : 3;
    for (let i = 0; i < count; i += 1) {
      const side = (i - (count - 1) / 2) * 8;
      const fall = Math.min(1, progress * 1.5 + i * 0.08);
      const y = point.y - 22 + fall * 24;
      this.colorStamp(point.x + side, y, form === "blade-rain" ? 4 : 3, i % 2 ? palette.main : palette.light, 0.95);
      this.colorStamp(point.x + side + 2, y - 5, 2, palette.accent, 0.75);
      if (form === "snowfall") {
        this.colorStamp(point.x + side - 2, y, 2, palette.accent, 0.85);
        this.colorStamp(point.x + side, y - 2, 2, palette.light, 0.9);
      } else if (form === "volcanic-lotus") {
        this.colorStamp(point.x + side + 3, y + 3, 3, palette.dark, 0.86);
      } else if (form === "blade-rain") {
        this.colorStamp(point.x + side - 2, y + 3, 2, palette.dark, 0.85);
        this.colorStamp(point.x + side + 2, y - 3, 2, palette.light, 0.92);
      }
    }
    if (form === "volcanic-lotus" && progress > 0.55) this.drawLotus(point, palette, (progress - 0.55) / 0.45, tier);
    else if (progress > 0.55) this.drawBurst(point, palette, (progress - 0.55) / 0.45, tier, 0);
  },

  drawField(point, palette, progress, profile, form) {
    if (form === "flame-field") return this.drawFlameField(point, palette, progress, profile);
    const maxRadius = 12 + Math.min(profile.aoeR || 0, 3) * 5 + (profile.tier >= 3 ? 8 : 0);
    const expand = Math.min(1, progress * 1.6);
    const radius = 5 + expand * maxRadius;
    const alpha = progress < 0.72 ? 0.78 : Math.max(0.2, (1 - progress) * 2.5);
    this.drawPixelRing(point.x, point.y + 5, radius, palette.main, alpha, 3);
    this.drawPixelRing(point.x, point.y + 5, radius * 0.72, palette.dark, alpha * 0.8, 2);
    for (let i = 0; i < 4; i += 1) {
      const side = i % 2 ? 1 : -1;
      const x = point.x + side * (4 + i * 4);
      const y = point.y - (progress * 10 + i * 2);
      this.colorStamp(x, y, 3, i % 2 ? palette.light : palette.accent, alpha);
    }
    if (form === "ice-pool") {
      for (let i = -2; i <= 2; i += 1) this.colorStamp(point.x + i * 5, point.y + 1 - Math.abs(i) * 2, 3, i % 2 ? palette.light : palette.accent, alpha);
    } else if (form === "flame-field") {
      for (let i = -1; i <= 1; i += 1) {
        this.colorStamp(point.x + i * 9, point.y - 8 - progress * 7, 4, palette.main, alpha);
        this.colorStamp(point.x + i * 9 + 2, point.y - 14 - progress * 5, 2, palette.light, alpha);
      }
    } else if (form === "storm-field") {
      for (let i = -1; i <= 1; i += 1) {
        this.colorStamp(point.x + i * 8, point.y - 9, 3, palette.light, alpha);
        this.colorStamp(point.x + i * 8 - 3, point.y - 4, 3, palette.main, alpha);
        this.colorStamp(point.x + i * 8 + 1, point.y + 1, 2, palette.accent, alpha);
      }
    } else if (form === "void-field") {
      this.drawDarkEye(point, palette, progress, profile.tier);
    }
    if (form === "flame-field" || form === "volcanic-lotus") this.drawBurst(point, palette, progress, profile.tier, profile.aoeR);
  },

  drawSupport(point, profile, palette, progress, layer = "all") {
    const form = profile.form;
    const progressValue = Math.max(0, Math.min(1, Number(progress) || 0));
    const pulse = 0.06 + Math.sin(progressValue * Math.PI) * 0.18;
    if (form === "five-elements") {
      this.drawFiveElements(point, palette, progressValue);
      return;
    }
    if (form === "thunder-shield") {
      this.drawLightningAura(point, palette, progressValue, progressValue, layer);
      return;
    }
    if (["shield", "water-shield", "stone-armor"].includes(form)) {
      const radius = 5.5 + progressValue * 4;
      this.drawPixelRing(point.x, point.y + 1.2, radius, palette.main, pulse, 1);
      if (progressValue > 0.2 && progressValue < 0.8) {
        const angle = progressValue * Math.PI * 2;
        this.colorStamp(point.x + Math.cos(angle) * radius, point.y + 1.2, 2, palette.light, pulse);
      }
      return;
    }
    if (form === "growth") this.drawGrowth(point, palette, progress, form, profile.tier);
    if (form === "orbit") this.drawOrbit(point, palette, progress, form, profile.tier);
    if (form === "dark-eye") this.drawDarkEye(point, palette, progress, profile.tier);
    if (form === "starburst") this.drawStarburst(point, palette, progress, profile.tier);
    this.drawPixelRing(point.x, point.y + 1.2, 6 + progress * 8, palette.main, pulse, 1);
    this.drawPixelRing(point.x, point.y + 1.2, 9 + progress * 4, palette.accent, pulse * 0.55, 1);
    if (form === "meditate") {
      this.colorStamp(point.x - 4, point.y - 6, 4, palette.light, pulse);
      this.colorStamp(point.x + 4, point.y - 6, 4, palette.main, pulse);
      this.colorStamp(point.x - 3, point.y - 6, 1, palette.dark, 1);
      this.colorStamp(point.x + 3, point.y - 6, 1, palette.light, 1);
      this.colorStamp(point.x, point.y - 12, 2, palette.accent, pulse);
    } else if (form === "clear-heart") {
      for (const [x, y, size] of [[-4, -11, 3], [4, -11, 3], [-6, -7, 3], [0, -5, 4], [6, -7, 3], [0, -1, 3]]) {
        this.colorStamp(point.x + x, point.y + y, size, palette.light, pulse);
      }
      this.colorStamp(point.x, point.y - 6, 2, palette.accent, 1);
    } else if (form === "purify") {
      for (let i = -2; i <= 2; i += 1) {
        this.colorStamp(point.x + i * 4, point.y - 12 + Math.abs(i) * 2, 2, i === 0 ? palette.light : palette.accent, pulse);
        this.colorStamp(point.x + i * 4, point.y + 3, 2, palette.main, pulse * 0.85);
      }
    } else if (form === "solar-mark") {
      for (let i = 0; i < 8; i += 1) {
        const angle = i * Math.PI / 4;
        this.colorStamp(point.x + Math.cos(angle) * 12, point.y - 5 + Math.sin(angle) * 9, 3, palette.light, pulse);
      }
      this.colorStamp(point.x, point.y - 5, 5, palette.accent, 1);
    } else if (form === "earth-rune") {
      for (let i = -1; i <= 1; i += 1) {
        this.colorStamp(point.x + i * 6, point.y - 9, 3, palette.light, pulse);
        this.colorStamp(point.x + i * 6, point.y + 2, 3, palette.accent, pulse);
      }
      this.colorStamp(point.x - 7, point.y - 3, 2, palette.main, pulse);
      this.colorStamp(point.x + 7, point.y - 3, 2, palette.main, pulse);
    }
    if (form === "heal" || form === "star-heal" || form === "growth" || form === "clear-heart" || form === "meditate") {
      for (const side of [-1, 1]) {
        this.colorStamp(point.x + side * (5 + progress * 5), point.y - 15 - progress * 8, 3, palette.light, pulse);
        this.colorStamp(point.x + side * (9 + progress * 4), point.y - 8 - progress * 5, 2, palette.main, pulse * 0.8);
      }
      this.colorStamp(point.x, point.y - 19 - progress * 6, 3, palette.light, pulse);
      if (form === "heal" || form === "star-heal") {
        this.colorStamp(point.x, point.y - 10, 2, palette.light, pulse);
        this.colorStamp(point.x - 4, point.y - 6, 2, palette.light, pulse);
        this.colorStamp(point.x + 4, point.y - 6, 2, palette.light, pulse);
        if (form === "star-heal") this.drawStarburst({ x: point.x, y: point.y - 7 }, palette, progress, profile.tier);
      }
    } else if (form === "light-speed" || form === "leaf-speed") {
      for (let i = 0; i < 5; i += 1) {
        const side = i % 2 ? -1 : 1;
        const slide = progress * (8 + i * 2);
        const y = point.y - 10 + i * 4;
        this.colorStamp(point.x - side * slide, y, form === "leaf-speed" ? 3 : 2, i % 2 ? palette.main : palette.light, pulse);
        this.colorStamp(point.x + side * (slide + 5), y - 2, 2, palette.accent, pulse * 0.8);
      }
    }
    if (["fire-lotus", "solar-mark", "thien-quang"].includes(form)) {
      this.drawBurst(point, palette, progress, profile.tier, profile.aoeR);
    }
  },

  drawFiveElements(point, palette, progress) {
    const alpha = Math.min(1, progress * 8, (1 - progress) * 4);
    const radius = 7 + Math.sin(progress * Math.PI) * 3;
    const centerY = point.y - 3;
    for (let i = 0; i < this.fiveElementRoots.length; i += 1) {
      const colors = this.palette[this.fiveElementRoots[i]];
      const angle = -Math.PI / 2 + i * Math.PI * 2 / this.fiveElementRoots.length + progress * 1.8;
      for (let trail = 2; trail >= 0; trail -= 1) {
        const phase = angle - trail * 0.21;
        this.colorStamp(point.x + Math.cos(phase) * radius, centerY + Math.sin(phase) * radius * 0.72,
          trail ? 1 : 3, trail ? colors.main : colors.light, alpha * (1 - trail * 0.3));
      }
    }
    this.colorStamp(point.x, centerY, 2, palette.light, alpha * 0.82);
  },

  drawOrbit(point, palette, progress, form, tier) {
    const radius = 8 + (tier >= 3 ? 5 : 0);
    for (let i = 0; i < 4; i += 1) {
      const phase = progress * Math.PI * 2 + i * Math.PI / 2;
      const x = point.x + Math.round(Math.cos(phase) * radius);
      const y = point.y - 6 + Math.round(Math.sin(phase) * radius * 0.6);
      this.colorStamp(x, y, form === "dark-eye" ? 4 : 3, i % 2 ? palette.light : palette.main, 0.9);
    }
    if (form === "dark-eye") {
      this.colorStamp(point.x, point.y - 8, 5, palette.dark, 0.9);
      this.colorStamp(point.x, point.y - 8, 2, palette.light, 1);
    }
    this.drawPixelRing(point.x, point.y - 5, radius + 3, palette.accent, 0.48, 1);
  },

  drawCurse(point, palette, progress, form, tier) {
    const radius = 6 + progress * (12 + (tier >= 3 ? 6 : 0));
    this.drawPixelRing(point.x, point.y - 4, radius, palette.dark, 0.8, 3);
    this.drawPixelRing(point.x, point.y - 4, radius * 0.65, palette.main, 0.75, 2);
    this.colorStamp(point.x, point.y - 7, 4, palette.light, 0.8);
    this.colorStamp(point.x - 5, point.y - 7, 2, palette.accent, 0.8);
    this.colorStamp(point.x + 5, point.y - 7, 2, palette.accent, 0.8);
    if (form === "soul-drain") {
      for (let i = 0; i < 4; i += 1) this.colorStamp(point.x + (i - 1.5) * 5, point.y - 16 - progress * 8, 2, palette.main, 0.8);
    }
  },

  drawLightningAura(point, palette, phase, lifecycle = null, layer = "all") {
    const cycle = Number(phase);
    if (!(cycle > 0 && cycle < 1)) return;
    const pulseAt = (center) => {
      const distance = Math.min(Math.abs(cycle - center), 1 - Math.abs(cycle - center));
      return Math.max(0, 1 - distance / 0.12);
    };
    const envelope = Number.isFinite(lifecycle)
      ? Math.max(0, Math.min(1, Math.min(lifecycle * 5, (1 - lifecycle) * 5)))
      : 1;
    const pulse = Math.max(pulseAt(0.12), pulseAt(0.62));
    const side = cycle < 0.5 ? -1 : 1;
    const halfWidth = Math.max(8, Number(CFG.ACTOR_W || 16) / 2 + 6);
    if (pulse <= 0.01 || envelope <= 0) return;
    if (layer !== "front") this.drawPassiveGroundMark(point, palette, cycle, pulse * envelope * 0.85);

    if (layer === "behind") return;
    const localPulse = cycle < 0.5 ? pulseAt(0.12) : pulseAt(0.62);
    const x = point.x + side * halfWidth;
    const y = point.y - 6 + Math.sin(cycle * Math.PI * 2) * 1.5;
    const bolt = this.lightningBolt;
    for (let index = 0; index < bolt.length; index += 1) {
      const [baseX, dy] = bolt[index];
      const dx = baseX * side;
      const color = index === 0 || index === bolt.length - 1 ? palette.light : (index % 2 ? palette.main : palette.accent);
      this.colorStamp(x + dx, y + dy, index === 2 ? 3 : 2, color, (0.16 + localPulse * 0.84) * envelope);
    }
    this.colorStamp(x + side * 3, y - 7, 2, palette.accent, localPulse * envelope);
    this.colorStamp(x + side * 2, y + 7, 2, palette.light, localPulse * envelope);
  },

  drawPassive(point, profile, palette, progress, layer = "all") {
    const cycle = Number(progress);
    if (!(cycle > 0 && cycle < 1)) return;
    if (["passive-lightning", "thunder-shield"].includes(profile.form)) {
      this.drawLightningAura(point, palette, cycle, null, layer);
      return;
    }
    const pulse = Math.min(cycle / 0.16, (1 - cycle) / 0.64, 1);
    if (pulse <= 0.04) return;
    if (layer !== "front") this.drawPassiveGroundMark(point, palette, cycle, pulse * 0.85);
    if (layer === "behind") return;

    const halfWidth = Math.max(10, Number(CFG.ACTOR_W || 16) / 2 + 7);
    const root = String(profile.root || "COMMON").toUpperCase();
    for (const side of [-1, 1]) {
      const x = point.x + side * (halfWidth + cycle * 9);
      const y = point.y - 4 - cycle * 18;
      this.drawElementalGlyph(x, y, root, palette, side, pulse);
      this.colorStamp(x + side * 4, y + 5, 2, palette.accent, pulse * 0.75);
      this.colorStamp(x + side * 2, y + 9, 2, palette.light, pulse * 0.55);
    }
  },

  drawPassiveGroundMark(point, palette, phase, alpha) {
    const drift = Math.sin(Number(phase || 0) * Math.PI * 2) * 0.8;
    for (const [offsetX, offsetY, strength] of this.passiveGroundMarks) {
      this.colorStamp(point.x + offsetX, point.y + offsetY + drift, 2, strength > 0.9 ? palette.light : palette.main, alpha * strength);
    }
    this.colorStamp(point.x - 12, point.y + 1, 2, palette.accent, alpha * 0.55);
    this.colorStamp(point.x + 12, point.y + 1, 2, palette.accent, alpha * 0.55);
  },

  drawElementalGlyph(x, y, root, palette, side, intensity) {
    const stamp = (dx, dy, size, color, strength = 1) => {
      this.colorStamp(x + dx * side, y + dy, size, color, Math.max(0, Math.min(1, intensity * strength)));
    };
    for (const [dx, dy, size, colorKey] of this.passiveGlyphs[root] || this.passiveGlyphs.COMMON) {
      stamp(dx, dy, size, palette[colorKey] || palette.main, colorKey === "light" ? 0.92 : 0.82);
    }
  },

};

SkillVFX.loadCustomProfiles();
SkillVFX.loadImpactAtlas();
if (typeof window !== "undefined") {
  window.SkillVFX = SkillVFX;
  window.addEventListener("storage", (event) => {
    if (event.key === SkillVFX.storageKey) SkillVFX.loadCustomProfiles();
  });
}
if (typeof API !== "undefined") void SkillVFX.loadRemoteProfiles();
