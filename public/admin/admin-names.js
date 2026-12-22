/* Tra tên hiển thị cho Admin: dữ liệu lấy từ BE, mã chỉ hiện khi không tìm được tên. */
(() => {
  "use strict";

  const LABELS = {
    linhCan: { KIM: "Kim", MOC: "Mộc", THUY: "Thủy", HOA: "Hỏa", THO: "Thổ", QUANG: "Quang", AM: "Ám", PHONG: "Phong", LOI: "Lôi", COMMON: "Dùng chung", ANY: "Mọi hệ" },
    itemType: { EQUIPMENT: "Trang bị", POTION: "Đan dược", CONSUME: "Tiêu hao", MATERIAL: "Nguyên liệu", MAT: "Nguyên liệu", STONE: "Linh thạch", ELEMSTONE: "Đá linh căn", LINDAN: "Linh đan", BREAKTHROUGH_PILL: "Đan phá cảnh", BAG_EXPAND: "Mở rộng túi", ENHANCE_GEM: "Ngọc cường hóa", PROTECT_CHARM: "Bùa bảo vệ", STAT_RESET: "Tẩy điểm", EXCHANGE_XU: "Thẻ đổi Xu", BASIC: "Cơ bản" },
    rarity: { NORMAL: "Thường", COMMON: "Phổ thông", MAGIC: "Ma pháp", EXL: "Hoàn hảo", ANCIENT: "Thần thánh" },
    quality: { HA_PHAM: "Hạ phẩm", TRUNG_PHAM: "Trung phẩm", THUONG_PHAM: "Thượng phẩm", CUC_PHAM: "Cực phẩm" },
    monsterType: { NORMAL: "Quái thường", ELITE: "Tinh anh", BOSS: "Boss" },
    skillType: { COMMON: "Phổ thông", MAGIC: "Phép thuật", PHYS: "Vật lý", SUPPORT: "Hỗ trợ" },
    effect: { armor_break: "Phá giáp", buff_atk: "Tăng công", buff_cast: "Tăng thi pháp", buff_crit: "Tăng chí mạng", buff_def: "Tăng thủ", buff_hp_regen: "Hồi máu liên tục", buff_mp_regen: "Hồi MP liên tục", buff_spd: "Tăng tốc", buff_vitals: "Hồi HP và MP", burn: "Thiêu đốt", poison: "Trúng độc", cleanse: "Hóa giải", curse: "Nguyền rủa", heal: "Hồi phục", passive: "Nội tại", restore_mp: "Hồi MP", root: "Trói chân", shield: "Hộ thuẫn", slow: "Làm chậm", stun: "Làm choáng" },
    slot: { weapon: "Vũ khí", hat: "Nón", armor: "Giáp", pants: "Quần", boots: "Giày", gloves: "Găng", belt: "Đai lưng", ring: "Nhẫn", amulet: "Ngọc bội", gem: "Pháp bảo", mount: "Thú cưỡi" },
    weaponKind: { sword: "Kiếm", blade: "Đao", spear: "Thương", hammer: "Búa", mace: "Chùy", bow: "Cung", crossbow: "Nỏ", staff: "Pháp trượng" },
    shop: { ALL: "Tất cả tiệm", EQUIPMENT: "Tiệm trang bị", ALCHEMY: "Tiệm đan dược", PREMIUM: "Kỳ Trân Các" },
    currency: { XU: "Xu", LINH_THACH: "Bạc" },
    alchemyCategory: { BASIC: "Cơ bản", BREAKTHROUGH: "Phá cảnh", CULTIVATION: "Tu vi", SUPPORT: "Hỗ trợ", MID: "Trung cấp", HIGH: "Cao cấp", EXTREME: "Cực phẩm" },
    role: { PLAYER: "Người chơi", GM: "Quản trò", ADMIN: "Quản trị" },
    accountStatus: { ACTIVE: "Hoạt động", SUSPENDED: "Đã khóa" },
    mapStatus: { PUBLISHED: "Đã phát hành", DRAFT: "Bản nháp" },
    biome: { CITY: "Thành trì", VILLAGE: "Thôn làng", PLAIN: "Đồng bằng", PLAINS: "Thảo nguyên", FOREST: "Rừng cổ", FOREST_VALLEY: "Thung lũng rừng", RIVER_VALLEY: "Sơn thủy", MOUNTAIN: "Núi cao", MOUNTAINS: "Quần sơn", MOUNTAIN_FOOTHILL: "Chân núi", ICE_MOUNTAIN: "Núi tuyết", PLATEAU: "Cao nguyên", VOLCANO: "Núi lửa", DUNGEON: "Bí cảnh", WARZONE: "Chiến trường" },
    region: { UNASSIGNED: "Chưa phân vùng", ADMIN_PUBLISHED: "Vùng Admin phát hành", LUYEN_THU_ROUTE: "Tuyến luyện thú" },
    questCategory: { main: "Chính tuyến", side: "Phụ tuyến", daily: "Hằng ngày", secret: "Nhiệm vụ ẩn" },
    eventType: { monster_kill: "Diệt yêu thú", collect_item: "Thu thập vật phẩm", map_enter: "Khám phá bản đồ", reach_realm: "Đạt cảnh giới" },
    reward: { xu: "Xu", tuVi: "Tu Vi", item: "Vật phẩm" },
  };

  const data = { item: new Map(), monster: new Map(), skill: new Map(), realm: new Map(), map: new Map(), quest: new Map(), lootTable: new Map() };
  let monsters = [];
  let maps = [];
  let realms = [];
  let pending = null;
  let realmRequest = null;
  const loaded = new Set();

  function label(group, value) {
    if (value == null || value === "") return "";
    const table = LABELS[group] || {};
    const key = String(value);
    return table[key] ?? table[key.toUpperCase()] ?? table[key.toLowerCase()] ?? key;
  }

  function name(kind, code) {
    if (code == null || code === "") return "";
    return data[kind]?.get(String(code)) ?? String(code);
  }

  // Bảng rớt cũ chưa đặt tên: gọi theo quái đang dùng, không có thì theo vật phẩm bên trong.
  function lootTableName(table) {
    if (!table) return "";
    const record = typeof table === "string" ? { id: table } : table;
    if (record.name) return record.name;
    const users = monsters.filter((monster) => monster.lootTableId === record.id).map((monster) => monster.name);
    const short = (list) => list.slice(0, 2).join(", ") + (list.length > 2 ? ` +${list.length - 2}` : "");
    if (users.length) return `Rớt của ${short(users)}`;
    const items = (record.entries || []).map((entry) => name("item", entry.itemId || entry.itemCode));
    if (items.length) return `Rớt ${short(items)}`;
    return data.lootTable.get(record.id) || record.id || "";
  }

  async function json(response) {
    if (!response.ok) throw new Error("catalog");
    return response.json();
  }

  const rowsOf = (body) => (Array.isArray(body) ? body : Array.isArray(body?.data) ? body.data : []);
  const publicList = async (path) => rowsOf(await json(await fetch(API.BASE + path, { cache: "no-store" })));

  // Ô chọn cảnh giới (data-realm="stt" hoặc "code") lấy danh sách từ DB; giá trị đang có luôn được giữ.
  function option(value, text) {
    const node = document.createElement("option");
    node.value = String(value);
    node.textContent = text;
    return node;
  }

  function setRealm(control, value) {
    if (!control) return;
    const text = value == null ? "" : String(value);
    if (control.options && text && ![...control.options].some((entry) => entry.value === text)) {
      control.appendChild(option(text, name("realm", text)));
    }
    control.value = text;
  }

  function fillRealmSelects() {
    if (!realms.length || typeof document === "undefined") return;
    for (const select of document.querySelectorAll("select[data-realm]")) {
      const key = select.dataset.realm;
      const current = select.value;
      select.replaceChildren(...realms.map((row) => {
        const node = option(row[key], row.tenCanhGioi || row.name);
        node.defaultSelected = String(row[key]) === select.dataset.default;
        return node;
      }));
      setRealm(select, current);
    }
  }

  async function loadRealms() {
    realms = (await publicList(API.PATHS.data.realms)).slice().sort((a, b) => a.stt - b.stt);
    index("realm", realms, ["code", "stt"], (row) => row.tenCanhGioi || row.name);
    fillRealmSelects();
  }

  // Dùng chung một lượt tải; lỗi thì lần sau thử lại.
  function ensureRealms(force = false) {
    if (force || !realmRequest) realmRequest = loadRealms().catch((error) => { realmRequest = null; throw error; });
    return realmRequest;
  }

  async function adminList(collection) {
    const rows = [];
    for (let page = 1; page <= 10; page += 1) {
      const body = await json(await AdminAuth.fetch(`${API.BASE}${API.PATHS.admin.content(collection)}?page=${page}&limit=100`));
      rows.push(...rowsOf(body));
      if (!body?.pagination || rows.length >= body.pagination.total) break;
    }
    return rows;
  }

  function index(kind, rows, keys, title) {
    for (const row of rows) {
      const text = title(row);
      if (!text) continue;
      for (const key of keys) if (row[key] != null) data[kind].set(String(row[key]), String(text));
    }
  }

  // Mỗi nguồn tải độc lập; nguồn lỗi (ví dụ chưa đăng nhập) sẽ được thử lại ở lần gọi sau.
  function load({ force = false } = {}) {
    if (typeof API === "undefined") return Promise.resolve();
    if (pending) return pending;
    if (force) loaded.clear();
    const sources = {
      item: async () => index("item", await publicList(API.PATHS.data.items), ["id", "maDo", "code"], (row) => row.tenDo || row.name),
      monster: async () => {
        monsters = await publicList(API.PATHS.data.monsters);
        index("monster", monsters, ["id", "code"], (row) => row.name);
      },
      skill: async () => index("skill", await publicList(API.PATHS.data.skills), ["id", "code"], (row) => row.name),
      realm: () => ensureRealms(force),
      map: async () => {
        maps = await publicList(API.PATHS.worlds.list);
        index("map", maps, ["code"], (row) => row.tenMap || row.name);
      },
      quest: async () => index("quest", await adminList("quests"), ["id"], (row) => row.title),
      lootTable: async () => {
        const rows = await adminList("lootTables");
        index("lootTable", rows, ["id"], (row) => row.name);
      },
    };
    const wanted = Object.entries(sources).filter(([key]) => !loaded.has(key));
    pending = Promise.allSettled(wanted.map(([key, run]) => run().then(() => loaded.add(key))))
      .then(() => { pending = null; });
    return pending;
  }

  window.AdminNames = { load, label, name, lootTableName, setRealm, maps: () => maps, quests: () => [...data.quest] };

  // Ô cảnh giới hiện trên mọi form nên tải ngay, không chờ đăng nhập.
  if (typeof API !== "undefined" && typeof document !== "undefined" && document.querySelector?.("select[data-realm]")) {
    ensureRealms().catch(() => {});
  }
})();
