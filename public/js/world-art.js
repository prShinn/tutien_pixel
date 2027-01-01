// ════════════════════════════════════════════════════════════════════════════════════════
// FILE: public/js/world-art.js
// 1. DÙNG ĐỂ LÀM GÌ:
//    - Bộ sprite pixel 2D pre-bake cho cảnh quan thôn làng (nhà tranh mái vàng, cây thông
//      tầng, cây dừa, hàng rào gỗ, thùng gỗ, gốc cây, bụi cây, cỏ lau, đá, thú cưỡi ngựa pixel,
//      kiếm đeo lưng phát sáng), hoa văn mặt cỏ/hoa đỏ, cánh hoa rơi bay trong gió và diorama
//      nền cho màn đăng nhập / tạo nhân vật.
// 2. TỐI ƯU CẤU HÌNH THẤP (60 FPS):
//    - Toàn bộ sprite chỉ vẽ vào offscreen canvas 1 lần duy nhất (lazy init).
//    - Chi tiết mặt cỏ/hoa/tường đá bake thẳng 1 lần vào S.terrainCanvas.
//    - Prop thế giới được chia ô không gian (chunk 48×48) để Render.frame() chỉ duyệt ô nhìn thấy.
//    - Cánh hoa bay dùng mảng cố định (zero per-frame allocation).
//    - Dừng hẳn rAF nền menu khi vào gameplay để 0% CPU thừa.
// 3. GHI CHÚ:
//    - Thú cưỡi & kiếm đeo lưng chỉ là hiển thị thẩm mỹ ở client; va chạm/di chuyển/sát thương
//      vẫn do máy chủ quyết định.
// ════════════════════════════════════════════════════════════════════════════════════════

const WorldArt = {
  MOUNT_STORAGE_KEY: "tutien.mountVisual.v1",
  CHUNK_SIZE: 48,
  _sprites: null,
  _npcSprites: null,
  _weaponSprites: new Map(),
  _scenery: null,
  _petals: null,
  _mountEnabled: null,
  _menuBackdrop: { canvas: null, scene: null, rafId: 0, lastAt: 0, resizeHandler: null },

  _hash(x, y, seed = 0) {
    return (Math.imul(x + 37, 73856093) ^ Math.imul(y + 19, 19349663) ^ Math.imul(seed + 11, 83492791)) >>> 0;
  },

  _makeCanvas(w, h) {
    if (typeof document === "undefined" || typeof document.createElement !== "function") return null;
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const g = c.getContext("2d");
    if (!g) return null;
    g.imageSmoothingEnabled = false;
    return { canvas: c, ctx: g, w, h };
  },

  _px(g, x, y, w, h, color) {
    g.fillStyle = color;
    g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  },

  _ellipse(g, cx, cy, rx, ry, color) {
    g.fillStyle = color;
    g.beginPath();
    g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    g.fill();
  },

  // ── Pixel Sprite Builders (chạy 1 lần duy nhất) ─────────────────────────────────────────
  _buildPine(large = true) {
    const w = large ? 22 : 18;
    const h = large ? 30 : 24;
    const entry = this._makeCanvas(w, h);
    if (!entry) return null;
    const g = entry.ctx;
    const cx = Math.floor(w / 2);
    const baseY = h - 2;

    // Bóng đổ mềm dưới gốc cây
    this._ellipse(g, cx, baseY, large ? 8.5 : 6.5, large ? 2.4 : 2, "rgba(12, 28, 16, 0.38)");

    // Thân cây gỗ sẫm
    this._px(g, cx - 2, baseY - 6, 4, 6, "#28170b");
    this._px(g, cx - 1, baseY - 6, 2, 5, "#6b4527");
    this._px(g, cx - 1, baseY - 5, 1, 4, "#8a5a32");

    // Các tầng tán thông hình nón viền đậm giống ảnh minh họa
    const tiers = large
      ? [
          { y: 17, rw: 9, rh: 7 },
          { y: 12, rw: 8, rh: 7 },
          { y: 7, rw: 6, rh: 6 },
          { y: 2, rw: 4, rh: 6 },
        ]
      : [
          { y: 13, rw: 7, rh: 6 },
          { y: 8, rw: 6, rh: 6 },
          { y: 3, rw: 4, rh: 6 },
        ];

    for (let ti = 0; ti < tiers.length; ti += 1) {
      const { y, rw, rh } = tiers[ti];
      for (let row = 0; row < rh; row += 1) {
        const ratio = (row + 1) / rh;
        const half = Math.max(1, Math.round(rw * Math.pow(ratio, 0.72)));
        // Viền ngoài xanh đen
        this._px(g, cx - half - 1, y + row, (half + 1) * 2, 1, "#0c2416");
        // Khối bóng sâu bên phải / dưới
        this._px(g, cx - half, y + row, half * 2, 1, "#154524");
        // Lớp lá xanh lục chính
        if (row < rh - 1) {
          this._px(g, cx - half + 1, y + row, Math.max(1, half * 2 - 2), 1, "#1e652d");
          // Phía đón sáng (trên-trái)
          const litW = Math.max(1, Math.floor(half * 1.15));
          this._px(g, cx - half + 1, y + row, litW, 1, "#2e8837");
          if (row <= 2 && litW > 1) {
            this._px(g, cx - Math.max(1, half - 2), y + row, Math.max(1, Math.floor(litW * 0.6)), 1, "#48aa46");
          }
        }
      }
      // Răng cưa chân tán
      this._px(g, cx - rw + 1, y + rh - 1, 2, 1, "#1e652d");
      this._px(g, cx - 1, y + rh - 1, 2, 1, "#2e8837");
      this._px(g, cx + rw - 3, y + rh - 1, 2, 1, "#154524");
    }
    // Chóp ngọn sáng
    this._px(g, cx - 1, large ? 1 : 2, 2, 1, "#0c2416");
    this._px(g, cx - 1, large ? 2 : 3, 2, 1, "#62c258");

    // Điểm thêm 1-2 nụ hoa đỏ trên tán thông (tông hòa cùng cánh hoa rơi)
    if (large) {
      this._px(g, cx + 3, 14, 2, 2, "#b82020");
      this._px(g, cx + 3, 14, 1, 1, "#ff5c4b");
    }
    return { canvas: entry.canvas, w, h, anchorX: cx, anchorY: baseY };
  },

  _buildPalm() {
    const w = 22;
    const h = 28;
    const entry = this._makeCanvas(w, h);
    if (!entry) return null;
    const g = entry.ctx;
    this._ellipse(g, 10, 26, 6.5, 2, "rgba(12, 28, 16, 0.34)");

    // Thân dừa hơi cong có đốt
    for (let i = 0; i < 16; i += 1) {
      const y = 25 - i;
      const ox = Math.round(Math.sin((i / 16) * Math.PI * 0.72) * 2.2);
      const tx = 8 + ox;
      this._px(g, tx - 1, y, 5, 1, "#2b1c0e");
      this._px(g, tx, y, 3, 1, i % 2 === 0 ? "#9c7144" : "#6e4b28");
      this._px(g, tx, y, 1, 1, i % 2 === 0 ? "#bd905d" : "#8c6137");
    }

    // Chùm dừa vàng nâu
    this._px(g, 9, 10, 2, 2, "#735327");
    this._px(g, 12, 10, 2, 2, "#735327");
    this._px(g, 9, 10, 1, 1, "#c7a46b");
    this._px(g, 12, 10, 1, 1, "#c7a46b");

    // 5 tàu lá dừa xòe rộng
    const fronds = [
      [[10, 9], [7, 6], [4, 5], [1, 7], [0, 10]],
      [[10, 8], [8, 4], [5, 2], [2, 3]],
      [[11, 8], [11, 4], [12, 2], [14, 1]],
      [[12, 8], [15, 4], [18, 3], [20, 6]],
      [[12, 9], [16, 7], [19, 8], [21, 11]],
    ];
    for (const pts of fronds) {
      for (let i = 0; i < pts.length; i += 1) {
        const [fx, fy] = pts[i];
        this._px(g, fx - 1, fy - 1, 3, 3, "#143d1d");
      }
    }
    for (const pts of fronds) {
      for (let i = 0; i < pts.length; i += 1) {
        const [fx, fy] = pts[i];
        this._px(g, fx, fy, 2, 2, i === pts.length - 1 ? "#246e2f" : "#3e993f");
        if (i < pts.length - 1) this._px(g, fx, fy, 1, 1, "#66ba54");
      }
    }
    return { canvas: entry.canvas, w, h, anchorX: 10, anchorY: 26 };
  },

  _buildCottage(chimneySide = "left") {
    const w = 44;
    const h = 42;
    const entry = this._makeCanvas(w, h);
    if (!entry) return null;
    const g = entry.ctx;

    // Bóng đổ mềm quanh móng nhà
    this._ellipse(g, 22, 38, 19.5, 4.2, "rgba(18, 30, 16, 0.36)");

    // Móng đá xám + vách vữa trắng
    this._px(g, 5, 22, 34, 16, "#231c17");
    this._px(g, 6, 23, 32, 14, "#d9d4c9");
    this._px(g, 27, 23, 11, 14, "#b5afa4");
    // Viền chân móng đá
    this._px(g, 6, 35, 32, 2, "#7d776e");
    this._px(g, 6, 36, 32, 1, "#5c5750");
    // Cột gỗ nâu hai bên góc nhà
    this._px(g, 6, 23, 2, 14, "#6e4726");
    this._px(g, 36, 23, 2, 14, "#4f3219");
    // Bóng mái hắt lên tường
    this._px(g, 6, 23, 32, 3, "rgba(35, 28, 23, 0.24)");

    // Cửa chính gỗ vòm có bậc đá
    this._px(g, 17, 26, 10, 12, "#231c17");
    this._px(g, 18, 27, 8, 10, "#593315");
    this._px(g, 19, 28, 6, 8, "#9c5d2c");
    this._px(g, 20, 28, 2, 8, "#b5723c");
    this._px(g, 23, 32, 1, 1, "#e8c448");
    // Bậc thềm đá
    this._px(g, 16, 37, 12, 2, "#231c17");
    this._px(g, 17, 37, 10, 1, "#b8b3a8");

    // 2 cửa sổ kính tối hai bên
    for (const wx of [9, 29]) {
      this._px(g, wx, 28, 6, 6, "#231c17");
      this._px(g, wx + 1, 29, 4, 4, "#322d30");
      this._px(g, wx + 1, 29, 1, 1, "#5c6470");
      this._px(g, wx + 3, 29, 1, 4, "#706c70");
      this._px(g, wx + 1, 31, 4, 1, "#706c70");
      this._px(g, wx, 34, 6, 1, "#706c70");
    }

    // Mái tranh vàng rơm dày dặn (3/4 top-down)
    for (let row = 0; row < 18; row += 1) {
      const y = 7 + row;
      const half = row < 5 ? 12 + row : row < 13 ? 17 + (row % 2 === 0 ? 1 : 0) : 18 - (row - 13) * 0.4;
      const rx = Math.round(half);
      this._px(g, 22 - rx - 1, y, (rx + 1) * 2, 1, "#4a3010");
      this._px(g, 22 - rx, y, rx * 2, 1, row < 4 ? "#f0d365" : row < 11 ? "#cc9d2c" : "#b08220");
      // Điểm sáng nóc mái & vân rơm dọc
      if (row < 3) {
        this._px(g, 22 - rx + 2, y, rx * 2 - 4, 1, "#f7e288");
      } else if (row >= 4 && row <= 15) {
        for (let sx = 22 - rx + 1; sx < 22 + rx - 1; sx += 3) {
          this._px(g, sx, y, 1, 1, row % 2 === 0 ? "#e8c448" : "#9a6d1c");
        }
      }
    }
    // Diềm mái rơm lượn nhẹ
    for (let sx = 4; sx < 40; sx += 2) {
      const drop = (sx % 4 === 0) ? 1 : 0;
      this._px(g, sx, 24 + drop, 2, 2, "#4a3010");
      this._px(g, sx, 23 + drop, 2, 1, "#9a6d1c");
    }
    // 3 cửa sổ mái nhỏ (dormer)
    for (const dx of [10, 19, 28]) {
      this._px(g, dx, 14, 6, 5, "#4a3010");
      this._px(g, dx + 1, 15, 4, 3, "#e8c448");
      this._px(g, dx + 1, 17, 4, 1, "#6b4714");
    }

    // Ống khói đá trắng có lưới thông gió 4 ô
    const cx = chimneySide === "right" ? 31 : 6;
    this._px(g, cx, 4, 7, 11, "#231c17");
    this._px(g, cx + 1, 5, 5, 9, "#dcd7cc");
    this._px(g, cx + 4, 5, 2, 9, "#b3ada1");
    this._px(g, cx + 1, 5, 5, 4, "#3b3532");
    this._px(g, cx + 3, 5, 1, 4, "#dcd7cc");
    this._px(g, cx + 1, 7, 5, 1, "#dcd7cc");

    // 1 bông hoa đỏ nhỏ cài bên mái nhà
    const fx = chimneySide === "right" ? 9 : 34;
    this._px(g, fx, 19, 3, 3, "#781111");
    this._px(g, fx, 19, 2, 2, "#e02c2c");
    this._px(g, fx, 19, 1, 1, "#ff7b6b");

    return { canvas: entry.canvas, w, h, anchorX: 22, anchorY: 38 };
  },

  _buildFence() {
    const w = 14;
    const h = 10;
    const entry = this._makeCanvas(w, h);
    if (!entry) return null;
    const g = entry.ctx;
    this._ellipse(g, 7, 8.5, 6.5, 1.3, "rgba(18, 30, 16, 0.3)");
    // 2 thanh ngang
    this._px(g, 0, 2, 14, 3, "#2a1c10");
    this._px(g, 0, 5, 14, 3, "#2a1c10");
    this._px(g, 1, 3, 12, 1, "#d4b178");
    this._px(g, 1, 6, 12, 1, "#b89056");
    // 2 trụ dọc
    for (const px of [2, 9]) {
      this._px(g, px, 1, 3, 8, "#2a1c10");
      this._px(g, px + 1, 2, 1, 6, "#d4b178");
      this._px(g, px + 1, 5, 1, 3, "#8f6737");
    }
    return { canvas: entry.canvas, w, h, anchorX: 7, anchorY: 8 };
  },

  _buildBarrel() {
    const w = 10;
    const h = 11;
    const entry = this._makeCanvas(w, h);
    if (!entry) return null;
    const g = entry.ctx;
    this._ellipse(g, 5, 9.5, 4.2, 1.4, "rgba(16, 26, 14, 0.35)");
    this._px(g, 1, 2, 8, 8, "#2a1c10");
    this._px(g, 2, 3, 6, 6, "#9c6438");
    this._px(g, 2, 3, 2, 6, "#bf834c");
    this._px(g, 6, 3, 2, 6, "#754724");
    this._px(g, 2, 1, 6, 2, "#2a1c10");
    this._px(g, 3, 2, 4, 1, "#c7945e");
    // Đai sắt
    this._px(g, 1, 4, 8, 1, "#453b35");
    this._px(g, 1, 7, 8, 1, "#453b35");
    return { canvas: entry.canvas, w, h, anchorX: 5, anchorY: 9 };
  },

  _buildStump() {
    const w = 10;
    const h = 9;
    const entry = this._makeCanvas(w, h);
    if (!entry) return null;
    const g = entry.ctx;
    this._ellipse(g, 5, 7.2, 4.4, 1.4, "rgba(16, 26, 14, 0.32)");
    this._px(g, 1, 3, 8, 5, "#2a1c10");
    this._px(g, 2, 4, 6, 3, "#6b4728");
    this._px(g, 1, 7, 2, 1, "#4d311a");
    this._px(g, 7, 7, 2, 1, "#4d311a");
    this._px(g, 2, 2, 6, 3, "#2a1c10");
    this._px(g, 2, 2, 6, 2, "#c9a26d");
    this._px(g, 3, 3, 3, 1, "#a67e4c");
    return { canvas: entry.canvas, w, h, anchorX: 5, anchorY: 7 };
  },

  _buildBush() {
    const w = 12;
    const h = 11;
    const entry = this._makeCanvas(w, h);
    if (!entry) return null;
    const g = entry.ctx;
    this._ellipse(g, 6, 9, 5.2, 1.6, "rgba(12, 28, 16, 0.34)");
    this._px(g, 1, 3, 10, 6, "#103018");
    this._px(g, 2, 1, 8, 8, "#103018");
    this._px(g, 2, 3, 8, 5, "#184a24");
    this._px(g, 3, 2, 6, 6, "#2d7e34");
    this._px(g, 2, 4, 4, 3, "#54ab46");
    this._px(g, 5, 2, 3, 3, "#54ab46");
    this._px(g, 3, 3, 2, 1, "#7dcf5c");
    this._px(g, 6, 2, 1, 1, "#7dcf5c");
    return { canvas: entry.canvas, w, h, anchorX: 6, anchorY: 9 };
  },

  _buildReed() {
    const w = 10;
    const h = 11;
    const entry = this._makeCanvas(w, h);
    if (!entry) return null;
    const g = entry.ctx;
    this._px(g, 2, 4, 1, 6, "#2f6b29");
    this._px(g, 4, 2, 1, 8, "#4b8c3b");
    this._px(g, 6, 3, 1, 7, "#3a7d38");
    this._px(g, 8, 5, 1, 5, "#2f6b29");
    this._px(g, 3, 3, 2, 2, "#e0cf58");
    this._px(g, 6, 2, 2, 2, "#f5e272");
    this._px(g, 1, 5, 1, 2, "#e0cf58");
    return { canvas: entry.canvas, w, h, anchorX: 5, anchorY: 9 };
  },

  _buildRock() {
    const w = 9;
    const h = 7;
    const entry = this._makeCanvas(w, h);
    if (!entry) return null;
    const g = entry.ctx;
    this._ellipse(g, 4.5, 5.8, 3.8, 1.1, "rgba(16, 24, 14, 0.3)");
    this._px(g, 1, 2, 7, 4, "#2c2620");
    this._px(g, 2, 1, 5, 5, "#2c2620");
    this._px(g, 2, 2, 5, 3, "#8c7f70");
    this._px(g, 2, 2, 3, 2, "#b5a896");
    this._px(g, 5, 4, 2, 1, "#52483f");
    return { canvas: entry.canvas, w, h, anchorX: 4, anchorY: 6 };
  },

  _buildHorseFrame(pose = 0, coat = "chestnut") {
    const palettes = {
      chestnut: { body: "#d8b48c", light: "#f0d8b6", shade: "#b38961", mane: "#5e3820", saddle: "#9e442c", trim: "#e8c448", muzzle: "#e6c6a0", hoof: "#452916", outline: "#231811" },
      white: { body: "#eef3fa", light: "#ffffff", shade: "#c5d0e3", mane: "#7faae0", saddle: "#3c82c4", trim: "#f4d675", muzzle: "#dce5f2", hoof: "#61728f", outline: "#1a2433" },
      crimson: { body: "#b83a2d", light: "#e8664a", shade: "#852218", mane: "#ff9e44", saddle: "#2b2117", trim: "#ffd369", muzzle: "#e8785a", hoof: "#2b1612", outline: "#1f0d0a" },
    };
    const p = palettes[coat] || palettes.chestnut;
    const w = 18;
    const h = 14;
    const entry = this._makeCanvas(w, h);
    if (!entry) return null;
    const g = entry.ctx;
    const legs = [
      [11, 13, 4, 6, 0],
      [10, 14, 3, 6, 1],
      [11, 13, 4, 7, 0],
      [12, 14, 5, 7, 1],
    ][pose % 4];

    for (const lx of [legs[2], legs[3], legs[0], legs[1]]) {
      const lift = (pose % 2 === 1 && (lx === legs[0] || lx === legs[3])) ? -1 : 0;
      this._px(g, lx, 8 + lift, 2, 5, p.outline);
      this._px(g, lx, 9 + lift, 1, 3, p.shade);
      this._px(g, lx, 12 + lift, 1, 1, p.hoof);
    }

    this._px(g, 1, 5, 3, 4, p.outline);
    this._px(g, 2, 6, 1, 3, p.mane);

    this._px(g, 3, 4, 11, 6, p.outline);
    this._px(g, 4, 5, 9, 4, p.body);
    this._px(g, 4, 5, 8, 2, p.light);
    this._px(g, 4, 8, 9, 1, p.shade);

    this._px(g, 6, 4, 6, 4, p.saddle);
    this._px(g, 6, 7, 6, 1, p.trim);
    this._px(g, 7, 4, 4, 2, p.light);

    this._px(g, 11, 1, 5, 6, p.outline);
    this._px(g, 12, 2, 3, 5, p.body);
    this._px(g, 13, 2, 2, 2, p.light);
    this._px(g, 14, 3, 3, 3, p.outline);
    this._px(g, 15, 4, 1, 1, p.muzzle);

    this._px(g, 11, 1, 2, 4, p.mane);
    this._px(g, 12, 0, 2, 2, p.outline);
    this._px(g, 13, 1, 1, 1, p.body);
    this._px(g, 14, 3, 1, 1, "#120c08");

    return { canvas: entry.canvas, w, h, anchorX: 9, anchorY: 13 };
  },

  _buildBackSword() {
    const w = 13;
    const h = 13;
    const entry = this._makeCanvas(w, h);
    if (!entry) return null;
    const g = entry.ctx;
    // Lưỡi kiếm chéo phát sáng xanh băng - trắng từ vai phải xuống hông trái
    for (let i = 0; i < 8; i += 1) {
      this._px(g, 2 + i, 9 - i, 3, 3, "#211a14");
    }
    for (let i = 0; i < 8; i += 1) {
      this._px(g, 3 + i, 10 - i, 1, 1, "#70e8f5");
      this._px(g, 3 + i, 9 - i, 1, 1, "#f0f8ff");
    }
    // Chắn kiếm vàng + chuôi kiếm nâu
    this._px(g, 1, 8, 5, 2, "#211a14");
    this._px(g, 2, 8, 3, 1, "#e8c448");
    this._px(g, 1, 10, 2, 2, "#6b4222");
    this._px(g, 0, 11, 1, 1, "#e8c448");
    return { canvas: entry.canvas, w, h, anchorX: 6, anchorY: 6 };
  },

  initSprites() {
    if (this._sprites) return this._sprites;
    if (typeof document === "undefined") return null;
    this._sprites = {
      pine_lg: this._buildPine(true),
      pine_md: this._buildPine(false),
      palm: this._buildPalm(),
      cottage_l: this._buildCottage("left"),
      cottage_r: this._buildCottage("right"),
      fence: this._buildFence(),
      barrel: this._buildBarrel(),
      stump: this._buildStump(),
      bush: this._buildBush(),
      reed: this._buildReed(),
      rock: this._buildRock(),
      horse_chestnut_0: this._buildHorseFrame(0, "chestnut"),
      horse_chestnut_1: this._buildHorseFrame(1, "chestnut"),
      horse_chestnut_2: this._buildHorseFrame(2, "chestnut"),
      horse_chestnut_3: this._buildHorseFrame(3, "chestnut"),
      horse_white_0: this._buildHorseFrame(0, "white"),
      horse_white_1: this._buildHorseFrame(1, "white"),
      horse_white_2: this._buildHorseFrame(2, "white"),
      horse_white_3: this._buildHorseFrame(3, "white"),
      horse_crimson_0: this._buildHorseFrame(0, "crimson"),
      horse_crimson_1: this._buildHorseFrame(1, "crimson"),
      horse_crimson_2: this._buildHorseFrame(2, "crimson"),
      horse_crimson_3: this._buildHorseFrame(3, "crimson"),
      back_sword: this._buildBackSword(),
    };
    return this._sprites;
  },

  // ── Ground Detail Pass (bake 1 lần vào S.terrainCanvas) ─────────────────────────────────
  decorateTerrainCanvas(terrainCtx, state) {
    if (!terrainCtx || !state?.mapW || !state?.mapH) return;
    const W = state.mapW;
    const H = state.mapH;
    const groundAt = (x, y) => {
      const comp = Number(state.tiles?.[y]?.[x] ?? 0);
      return Number(state.groundTiles?.[y]?.[x] ?? ([3, 5, 6].includes(comp) ? 0 : comp));
    };
    const objAt = (x, y) => {
      const comp = Number(state.tiles?.[y]?.[x] ?? 0);
      return Number(state.objectTiles?.[y]?.[x] ?? ([3, 5, 6].includes(comp) ? comp : -1));
    };

    const overlay = terrainCtx.createImageData(W, H);
    const data = overlay.data;
    const setPx = (x, y, r, g, b, a = 255) => {
      if (x < 0 || y < 0 || x >= W || y >= H) return;
      const i = (y * W + x) * 4;
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = a;
    };

    for (let y = 0; y < H; y += 1) {
      for (let x = 0; x < W; x += 1) {
        if (Number(state.tiles?.[y]?.[x] ?? 0) === 2) continue;
        const obj = objAt(x, y);
        const g = groundAt(x, y);
        const elev = Math.max(0, Number(state.elevationTiles?.[y]?.[x] || 0));
        const h = this._hash(x, y, 101);

        if (obj === 3) {
          // Tường đá bậc thang màu đất ấm (top cap + mặt đứng + bóng chân)
          const sameSouth = objAt(x, y + 1) === 3;
          const sameNorth = objAt(x, y - 1) === 3;
          if (!sameSouth) {
            setPx(x, y, 98, 75, 60, 255);
            if (y + 1 < H && objAt(x, y + 1) !== 3) setPx(x, y + 1, 28, 42, 22, 110);
          } else if (!sameNorth) {
            setPx(x, y, 178, 149, 122, 255);
          } else if ((h % 7) === 0) {
            setPx(x, y, 143, 119, 98, 255);
          } else {
            setPx(x, y, 124, 97, 79, 255);
          }
        } else if (obj === 6) {
          // Vách núi/gò đất đá ấm
          const sameSouth = objAt(x, y + 1) === 6;
          if (!sameSouth) {
            setPx(x, y, 109, 89, 73, 255);
          } else if ((h % 5) === 0) {
            setPx(x, y, 168, 144, 121, 255);
          } else {
            setPx(x, y, 143, 119, 98, 255);
          }
        } else if (obj === 5) {
          // Nền rừng rậm dịu dưới tán cây thông Y-sorted
          setPx(x, y, 43, 97, 43, 150);
        } else if (g === 0) {
          // Dither viền mềm khi giáp đường đất / sân lát
          const nearDirt = groundAt(x - 1, y) === 4 || groundAt(x + 1, y) === 4 || groundAt(x, y - 1) === 4 || groundAt(x, y + 1) === 4
            || groundAt(x - 1, y) === 7 || groundAt(x + 1, y) === 7 || groundAt(x, y - 1) === 7 || groundAt(x, y + 1) === 7;
          if (nearDirt && (h % 3 === 0)) {
            setPx(x, y, 134, 118, 76, 170);
          } else if ((h % 29) === 0) {
            // Cụm ngọn cỏ nổi
            setPx(x, y, 78, 156, 71, 255);
            setPx(x + 1, y + 1, 42, 94, 42, 220);
          } else if ((h % 137) === 0) {
            // Hoa dại trắng / vàng nhỏ
            setPx(x, y, 244, 247, 236, 255);
            setPx(x + 2, y, 245, 226, 114, 255);
            setPx(x + 1, y + 1, 201, 222, 194, 230);
          } else if ((h % 199) === 0 && !nearDirt) {
            // Hoa đỏ rơi trên thảm cỏ (đúng phong cách ảnh minh họa)
            setPx(x, y, 201, 34, 34, 255);
            setPx(x + 1, y, 255, 74, 61, 255);
            setPx(x, y + 1, 120, 17, 17, 255);
            setPx(x + 1, y + 1, 201, 34, 34, 255);
          } else if (elev > 0) {
            setPx(x, y, 236, 228, 186, Math.min(54, Math.round(elev * 14)));
          }
        } else if (elev > 0) {
          setPx(x, y, 236, 228, 186, Math.min(54, Math.round(elev * 14)));
        }
      }
    }

    const tmp = this._makeCanvas(W, H);
    if (tmp) {
      tmp.ctx.putImageData(overlay, 0, 0);
      terrainCtx.drawImage(tmp.canvas, 0, 0);
    }
  },

  // ── Spatial Chunked Scenery Placement ───────────────────────────────────────────────────
  buildScenery(state) {
    if (!state?.mapW || !state?.mapH || !state?.tiles?.length) {
      this._scenery = null;
      return null;
    }
    this.initSprites();
    const mapKey = `${state.mapCode || ""}:${state.mapVersion || 0}:${state.mapW}x${state.mapH}`;
    const chunks = new Map();
    const chunkSize = this.CHUNK_SIZE;
    const addProp = (sprite, x, y, order = 1) => {
      if (!this._sprites?.[sprite]) return;
      const cx = Math.floor(x / chunkSize);
      const cy = Math.floor(y / chunkSize);
      const key = `${cx},${cy}`;
      let list = chunks.get(key);
      if (!list) { list = []; chunks.set(key, list); }
      list.push({ sprite, x: Math.round(x), y: Math.round(y), order });
    };

    const groundAt = (x, y) => {
      const ix = Math.floor(x), iy = Math.floor(y);
      if (ix < 0 || iy < 0 || ix >= state.mapW || iy >= state.mapH) return 2;
      const comp = Number(state.tiles?.[iy]?.[ix] ?? 0);
      return Number(state.groundTiles?.[iy]?.[ix] ?? ([3, 5, 6].includes(comp) ? 0 : comp));
    };
    const objAt = (x, y) => {
      const ix = Math.floor(x), iy = Math.floor(y);
      if (ix < 0 || iy < 0 || ix >= state.mapW || iy >= state.mapH) return -1;
      const comp = Number(state.tiles?.[iy]?.[ix] ?? 0);
      return Number(state.objectTiles?.[iy]?.[ix] ?? ([3, 5, 6].includes(comp) ? comp : -1));
    };

    // Vùng giữ thoáng cho NPC, cổng dịch chuyển và điểm xuất hiện
    const keepOut = [];
    for (const npc of state.npcs || []) {
      keepOut.push({ x: Number(npc.x || 0), y: Number(npc.y || 0), r: 15 });
    }
    for (const portal of state.portals || []) {
      keepOut.push({ x: Number(portal.x || 0), y: Number(portal.y || 0), r: 16 });
    }
    if (state.player && Number.isFinite(Number(state.player.x))) {
      keepOut.push({ x: Number(state.player.x), y: Number(state.player.y), r: 12 });
    }
    const isClear = (x, y, pad = 6) => {
      if (x < pad || y < pad || x >= state.mapW - pad || y >= state.mapH - pad) return false;
      if (groundAt(x, y) === 2) return false;
      for (const k of keepOut) {
        if (Math.hypot(x - k.x, y - k.y) < k.r + pad * 0.5) return false;
      }
      return true;
    };

    // 1. Nhà tranh mái vàng cạnh NPC trong làng/trấn
    const placedCottages = [];
    const tryPlaceCottage = (tx, ty, side) => {
      if (placedCottages.length >= 10) return false;
      if (tx < 24 || ty < 26 || tx >= state.mapW - 24 || ty >= state.mapH - 10) return false;
      if (groundAt(tx, ty) === 2 || groundAt(tx - 16, ty) === 2 || groundAt(tx + 16, ty) === 2) return false;
      for (const c of placedCottages) {
        if (Math.hypot(tx - c.x, ty - c.y) < 52) return false;
      }
      for (const portal of state.portals || []) {
        if (Math.hypot(tx - Number(portal.x || 0), ty - Number(portal.y || 0)) < 28) return false;
      }
      for (const npc of state.npcs || []) {
        if (Math.hypot(tx - Number(npc.x || 0), ty - Number(npc.y || 0)) < 16) return false;
      }
      placedCottages.push({ x: tx, y: ty });
      keepOut.push({ x: tx, y: ty - 10, r: 22 });
      addProp(side === "right" ? "cottage_r" : "cottage_l", tx, ty, 1);
      // Đồ trang trí quanh nhà tranh: thùng gỗ, gốc cây, bụi cây, hàng rào gỗ
      if (groundAt(tx - 24, ty - 2) !== 2) addProp("barrel", tx - 24, ty - 2, 1);
      if (groundAt(tx + 23, ty - 1) !== 2) addProp("bush", tx + 23, ty - 1, 1);
      if (groundAt(tx - 18, ty + 6) !== 2 && side === "left") addProp("stump", tx - 18, ty + 6, 1);
      if (groundAt(tx + 14, ty + 14) !== 2 && side === "right") {
        addProp("fence", tx + 8, ty + 14, 1);
        addProp("fence", tx + 22, ty + 14, 1);
      }
      return true;
    };

    const npcs = state.npcs || [];
    for (let i = 0; i < npcs.length; i += 1) {
      const nx = Number(npcs[i].x || 0);
      const ny = Number(npcs[i].y || 0);
      const side = i % 2 === 0 ? "left" : "right";
      const candidates = [
        [nx, ny - 26],
        [nx - 30, ny - 18],
        [nx + 30, ny - 18],
        [nx, ny + 32],
      ];
      for (const [cx, cy] of candidates) {
        if (tryPlaceCottage(cx, cy, side)) break;
      }
    }

    // Thêm tối đa 2 cụm nhà tranh gần sân lát / tường đá nếu map có làng nhưng ít NPC
    if (npcs.length > 0 && placedCottages.length < 4) {
      for (let y = 36; y < state.mapH - 36 && placedCottages.length < 4; y += 36) {
        for (let x = 36; x < state.mapW - 36 && placedCottages.length < 4; x += 48) {
          if (groundAt(x, y) === 7 || objAt(x, y - 4) === 3) {
            tryPlaceCottage(x, y - 14, (placedCottages.length % 2 === 0) ? "left" : "right");
          }
        }
      }
    }

    // 2. Cây thông & cây dừa ở các ô TREE (5) theo lưới thưa để Y-sort sắc nét và cực nhẹ
    const stepX = 14;
    const stepY = 12;
    for (let y = 8; y < state.mapH - 4; y += stepY) {
      for (let x = 8; x < state.mapW - 4; x += stepX) {
        const h = this._hash(x, y, 307);
        const jx = x + ((h % 7) - 3);
        const jy = y + (((h >> 3) % 5) - 2);
        if (objAt(jx, jy) !== 5) continue;
        if (!isClear(jx, jy, 4)) continue;
        const nearWater = groundAt(jx - 6, jy) === 2 || groundAt(jx + 6, jy) === 2 || groundAt(jx, jy + 6) === 2;
        const isPalm = (nearWater || jx < 52) && (h % 13 === 0);
        const sprite = isPalm ? "palm" : (h % 3 === 0 ? "pine_md" : "pine_lg");
        addProp(sprite, jx, jy, 1);
      }
    }

    // 3. Chi tiết đồng cỏ rải rác (bụi cây, gốc cây, cỏ lau, đá cuội, hàng rào)
    for (let y = 16; y < state.mapH - 12; y += 32) {
      for (let x = 16; x < state.mapW - 12; x += 36) {
        const h = this._hash(x, y, 911);
        if (h % 7 !== 0) continue;
        const px = x + ((h % 15) - 7);
        const py = y + (((h >> 4) % 13) - 6);
        if (groundAt(px, py) !== 0 || objAt(px, py) >= 0) continue;
        if (!isClear(px, py, 8)) continue;
        const nearRoad = groundAt(px, py - 6) === 4 || groundAt(px, py + 6) === 4;
        if (nearRoad && (h % 2 === 0)) {
          addProp("fence", px - 7, py, 1);
          addProp("fence", px + 7, py, 1);
        } else {
          const pick = ["bush", "stump", "reed", "rock"][h % 4];
          addProp(pick, px, py, 1);
        }
      }
    }

    this._scenery = { mapKey, chunkSize, chunks };
    return this._scenery;
  },

  drawProp(targetCtx, prop, cx, cy) {
    const sprite = this._sprites?.[prop.sprite];
    if (!sprite) return;
    targetCtx.drawImage(sprite.canvas, prop.x - sprite.anchorX - cx, prop.y - sprite.anchorY - cy);
  },

  collectVisibleProps(cx, cy, lcW, lcH, drawables, startSeq = 0) {
    if (!this._scenery?.chunks?.size) return startSeq;
    const cs = this._scenery.chunkSize;
    const minCx = Math.floor((cx - 40) / cs);
    const maxCx = Math.floor((cx + lcW + 40) / cs);
    const minCy = Math.floor((cy - 44) / cs);
    const maxCy = Math.floor((cy + lcH + 44) / cs);
    let seq = startSeq;
    const targetCtx = typeof ctx !== "undefined" ? ctx : null;
    if (!targetCtx) return startSeq;

    for (let chy = minCy; chy <= maxCy; chy += 1) {
      for (let chx = minCx; chx <= maxCx; chx += 1) {
        const list = this._scenery.chunks.get(`${chx},${chy}`);
        if (!list) continue;
        for (let i = 0; i < list.length; i += 1) {
          const prop = list[i];
          if (prop.x < cx - 36 || prop.x > cx + lcW + 36 || prop.y < cy - 16 || prop.y > cy + lcH + 48) continue;
          drawables.push({
            y: prop.y,
            order: prop.order,
            sequence: seq++,
            draw: () => WorldArt.drawProp(targetCtx, prop, cx, cy),
          });
        }
      }
    }
    return seq;
  },

  // ── Ambient Falling Red Petals (fixed pool, zero allocation) ────────────────────────────
  _ensurePetals() {
    if (this._petals) return this._petals;
    const list = [];
    for (let i = 0; i < 24; i += 1) {
      const h = this._hash(i, i * 3, 557);
      list.push({
        u: (h % 1000) / 1000,
        v: ((h >> 6) % 1000) / 1000,
        vx: 0.008 + ((h % 9) * 0.0014),
        vy: 0.012 + (((h >> 3) % 7) * 0.0018),
        phase: (h % 628) / 100,
        big: (h % 4) === 0,
      });
    }
    this._petals = list;
    return list;
  },

  drawAmbientPetals(targetCtx, lcW, lcH, timestamp = 0, reducedMotion = false) {
    if (!targetCtx || reducedMotion) return;
    const petals = this._ensurePetals();
    const t = Number(timestamp || 0) * 0.001;
    for (let i = 0; i < petals.length; i += 1) {
      const p = petals[i];
      const u = ((p.u + t * p.vx + Math.sin(t * 0.9 + p.phase) * 0.018) % 1 + 1) % 1;
      const v = ((p.v + t * p.vy) % 1 + 1) % 1;
      const x = Math.round(u * lcW);
      const y = Math.round(v * lcH);
      const sz = p.big ? 3 : 2;
      targetCtx.fillStyle = "#7d1010";
      targetCtx.fillRect(x, y + 1, sz, sz);
      targetCtx.fillStyle = "#d92626";
      targetCtx.fillRect(x, y, sz, sz);
      targetCtx.fillStyle = "#ff6b5b";
      targetCtx.fillRect(x, y, 1, 1);
    }
  },

  // ── Mount Visual (theo đúng trang bị thật ở slot mount) ───────────────────────────────
  mountCoat(mountItem) {
    const text = `${mountItem?.id || ""} ${mountItem?.itemCode || ""} ${mountItem?.name || ""} ${mountItem?.tenDo || ""}`.toLowerCase();
    if (/bach|white|snow|tuyet|ngoc/.test(text)) return "white";
    if (/xich|hoa|crimson|red|fire|viem/.test(text)) return "crimson";
    return "chestnut";
  },

  shouldShowMount(actor, activeAction, downed = false) {
    if (!actor || downed || activeAction === "attack" || activeAction === "cast") return false;
    return Boolean(actor?.equipment?.mount && typeof actor.equipment.mount === "object");
  },

  drawMount(targetCtx, sx, sy, actor, walking, walkPhase, facingScale) {
    const sprites = this.initSprites();
    if (!sprites) return;
    const coat = this.mountCoat(actor?.equipment?.mount);
    const frameIndex = walking ? (Math.floor((Math.max(0, walkPhase) / (Math.PI / 2))) % 4) : 0;
    const horse = sprites[`horse_${coat}_${frameIndex}`] || sprites[`horse_chestnut_${frameIndex}`];
    if (!horse) return;
    const gallopBob = walking ? Math.abs(Math.sin(walkPhase)) * 1.1 : 0;
    targetCtx.save();
    targetCtx.imageSmoothingEnabled = false;
    targetCtx.translate(sx, sy - gallopBob);
    targetCtx.scale(facingScale, 1);
    targetCtx.drawImage(horse.canvas, -horse.anchorX, -horse.anchorY + 2);
    targetCtx.restore();
  },

  drawBackWeapon(targetCtx, sx, sy, facingScale) {
    const sprites = this.initSprites();
    const sword = sprites?.back_sword;
    if (!sword) return;
    targetCtx.save();
    targetCtx.imageSmoothingEnabled = false;
    targetCtx.translate(sx - facingScale * 2, sy - 9);
    targetCtx.scale(facingScale, 1);
    targetCtx.drawImage(sword.canvas, -sword.anchorX, -sword.anchorY);
    targetCtx.restore();
  },

  // ── Pixel-Grid Pre-Bake Helper (runs once per sprite) ──────────────────────────────────
  _buildPixelGrid(rows, palette) {
    if (!Array.isArray(rows) || !rows.length) return null;
    const h = rows.length;
    const w = rows[0].length;
    const entry = this._makeCanvas(w, h);
    if (!entry) return null;
    const g = entry.ctx;
    for (let y = 0; y < h; y += 1) {
      const row = rows[y];
      for (let x = 0; x < row.length; x += 1) {
        const ch = row[x];
        if (ch === "." || ch === " ") continue;
        const color = palette[ch];
        if (!color) continue;
        g.fillStyle = color;
        g.fillRect(x, y, 1, 1);
      }
    }
    return { canvas: entry.canvas, w, h };
  },

  _cloneNpcSmile(rows) {
    return rows.map((row, idx) => {
      if (idx === 9) return row.replace(/e/g, "s");
      if (idx === 10) return row.replace(/e/g, "u");
      return row;
    });
  },

  // ── Pre-Baked 2D Pixel-Art NPC Sprites (24×27 art px -> 16×18 logical) ─────────────────
  _NPC_ROLE_BY_ID: Object.freeze({
    npc_truong_thon: "elder",
    npc_huong_dan: "elder",
    npc_tho_ren: "blacksmith",
    npc_duoc_su: "alchemist",
    npc_thuong_nhan: "merchant",
    npc_shop: "merchant",
    npc_giao_dau: "instructor",
    npc_tien_tram: "guard",
    npc_lam_tuan_su: "ranger",
    npc_an_cu: "hermit",
  }),

  resolveNpcRole(npc) {
    if (!npc || typeof npc !== "object") return "elder";
    const id = String(npc.id || "").toLowerCase();
    if (Object.hasOwn(this._NPC_ROLE_BY_ID, id)) return this._NPC_ROLE_BY_ID[id];
    const role = String(npc.role || "").toLowerCase();
    if (["elder", "blacksmith", "alchemist", "merchant", "instructor", "guard", "ranger", "hermit"].includes(role)) {
      return role;
    }
    if (String(npc.type || npc.loaiNpc || "").toLowerCase() === "shop") return "merchant";
    return "elder";
  },

  initNpcSprites() {
    if (this._npcSprites) return this._npcSprites;
    if (typeof document === "undefined") return null;
    const base = {
      "#": "#1a120b",
      s: "#f6c99e",
      d: "#d99f72",
      k: "#e89c8a",
      e: "#1a120b",
      u: "#3a2618",
      w: "#f6f3e8",
      g: "#e5b84b",
      G: "#f7de82",
      b: "#5c3a21",
      B: "#875832",
    };

    const defs = {
      elder: {
        palette: {
          ...base,
          h: "#7c8086",
          H: "#b6bcc4",
          r: "#ede4cc",
          R: "#fff8e8",
          m: "#356e57",
          M: "#4e9476",
          c: "#2d353c",
        },
        rows: [
          ".........######.........", // 0
          "........#hhhhhh#........", // 1
          ".......#gGhhhhGg#.......", // 2
          "......##hhhhhhhh##......", // 3
          ".....#HHHHHHHHHHHH#.....", // 4
          ".....#hhHhhhhhhHhh#.....", // 5
          "....#hh#ssssssss#hh#....", // 6
          "....#H#ssssssssss#H#....", // 7
          "....#h#ssHHssHHss#h#....", // 8
          "....#h#ssessssess#h#....", // 9
          "....#h#ssessssess#h#....", // 10
          ".....##skssddssks##.....", // 11
          "..###.#sswwwwwwss#......", // 12
          ".#BGB#.#swwwwwws#.......", // 13
          ".#bBb##mm#wwww#mm##.....", // 14
          ".#bBb#mMMm#ww#mMMm#.....", // 15
          "..#b##mM##gGGg##Mm#.....", // 16
          "..#b#rRRr#gGGg#rRRr#....", // 17
          "..#b#rRRr#rRRr#rRRr#....", // 18
          "..#b#r##r#cggc#r##r#....", // 19
          "..#b##rr#mccccm#rr##....", // 20
          "..#b#.#r#mccccm#r#.#....", // 21
          "..#b#..#mmccccmm#..#....", // 22
          "..#b#...#cccccc#........", // 23
          "..#b#...#bb##bb#........", // 24
          "..#b#...#BB##BB#........", // 25
          "...#.....##..##.........", // 26
        ],
      },
      blacksmith: {
        palette: {
          ...base,
          h: "#5c6066",
          H: "#949aa3",
          f: "#9e3328",
          F: "#c9493b",
          t: "#e8dac0",
          a: "#6e4226",
          A: "#945b36",
          i: "#7d8896",
          I: "#b8c4d4",
        },
        rows: [
          "........########........", // 0
          ".......#hHhHHhHh#.......", // 1
          "......#hHHHHHHHHh#......", // 2
          ".....#hHhHhhhhHhHh#.....", // 3
          ".....#hhHhhhhhhHhh#.....", // 4
          ".....#h#ssssssss#h#.....", // 5
          "....#hh#ssssssss#hh#....", // 6
          "....#h#sshhsshhss#h#....", // 7
          "....#h#ssssssssss#h#....", // 8
          "....#h#ssessssess#h#....", // 9
          "....#h#ssessssess#h#....", // 10
          ".....##skhssssshks#.....", // 11
          ".....#hhhhhhhhhhhh#.....", // 12
          "......#hhHHHHHHhh#......", // 13
          ".....##fffFFFFfff##.....", // 14
          "....#tt#a#ffff#a#tt#....", // 15
          "...#tTT#agAAAAga#TTt#...", // 16
          "...#bBB#aAAAAAAa#BBb#...", // 17
          "...#bBB#aAAAAAAa#BB###..", // 18
          "....#bb#aAA##AAa#bb#I#..", // 19
          "....###aAA#II#AAa##Ii#..", // 20
          ".....#aAAA#ii#AAAa#bI#..", // 21
          ".....#aAAA#ii#AAAa#b##..", // 22
          "......#aaa####aaa##b#...", // 23
          "......#bbb####bbb#.#....", // 24
          "......#BBB####BBB#......", // 25
          ".......###....###.......", // 26
        ],
      },
      alchemist: {
        palette: {
          ...base,
          h: "#e8e4da",
          H: "#ffffff",
          l: "#478a47",
          L: "#79c468",
          r: "#5c8c68",
          R: "#82b58b",
          t: "#f0e8d0",
          p: "#8c6239",
          P: "#c9975a",
        },
        rows: [
          ".........######.........", // 0
          "........#hHHHHh#.#......", // 1
          "........#hHHHHh#lL#.....", // 2
          "......###hhhhhh#Ll#.....", // 3
          ".....#hHHHHHHHHhh#......", // 4
          ".....#hHHHHHHHHhh#......", // 5
          "....#hh#ssssssss#hh#....", // 6
          "....#h#ssssssssss#h#....", // 7
          "....#h#ssHHssHHss#h#....", // 8
          "....#h#ssssssssss#h#....", // 9
          "....#h#ssessssess#h#....", // 10
          "....#h#ssessssess#h#....", // 11
          ".....##sksshhssks##.....", // 12
          ".......##hHHHh##........", // 13
          ".....##rr#ttt#rr##......", // 14
          "....#rRRr#ttt#rRRr#.....", // 15
          "...#rR#r#gGGGg#r#Rr#....", // 16
          "...#rR#r#pPPPp#r#Rr#....", // 17
          "..#Ll#r##pPlPp##r#gg#...", // 18
          "..#lL#rr#pLLPp#rr#GG#...", // 19
          "..#pp#rr#pPPPp#rr#gG#...", // 20
          "...##..#rrttttrr#.##....", // 21
          ".......#rrttttrr#.......", // 22
          "........#rrrrrr#........", // 23
          "........#bb##bb#........", // 24
          "........#BB##BB#........", // 25
          ".........##..##.........", // 26
        ],
      },
      merchant: {
        palette: {
          ...base,
          h: "#262030",
          H: "#3f364f",
          j: "#52d1a0",
          J: "#a0f0cc",
          r: "#7a2a36",
          R: "#a83e4d",
          t: "#f5ead6",
          c: "#357566",
        },
        rows: [
          ".........######.........", // 0
          "........#hHHHHh#g#......", // 1
          ".......#gGhhhhGg#j#.....", // 2
          "......##hhhhhhhh#J#.....", // 3
          ".....#hHHHHHHHHhh#......", // 4
          ".....#hHHhhhhHHhh#......", // 5
          "....#hh#ssssssss#hh#....", // 6
          "....#H#ssssssssss#H#....", // 7
          "....#h#ssssssssss#h#....", // 8
          "....#h#ssessssess#h#....", // 9
          "....#h#ssessssess#h#....", // 10
          ".....##skssddssks##.....", // 11
          "......#g#sdddds#g#......", // 12
          ".......##gggggg##.......", // 13
          ".....##rr#rrrr#rr##.....", // 14
          "....#rRRr#gJJg#rRRr#....", // 15
          "....#rRRr##jj##rRRr#....", // 16
          "....#r#g#tTTTTt#g#r#....", // 17
          "....#r#r#tTTTTt#r#b#....", // 18
          ".....###rtTTTTtr#bBB#...", // 19
          ".......#rtTTTTtr#bBb#...", // 20
          ".......#rRRRRRRr##b#....", // 21
          ".......#cggggggc#.#.....", // 22
          "........#cccccc#........", // 23
          "........#bb##bb#........", // 24
          "........#BB##BB#........", // 25
          ".........##..##.........", // 26
        ],
      },
      instructor: {
        palette: {
          ...base,
          h: "#2b2421",
          H: "#4d413b",
          f: "#9e2d2d",
          F: "#d94545",
          r: "#2e2b36",
          R: "#4c4657",
          a: "#6e2929",
        },
        rows: [
          ".........######.........", // 0
          "........#hHHHHh#........", // 1
          "........#hhhhhh#........", // 2
          "......###hhhhhh###......", // 3
          ".....#hHHHHHHHHhh#..#...", // 4
          ".....#fffffffffff##f#...", // 5
          ".....#FFfFFFFFfFF#F#....", // 6
          "....#h#ssssssssss#h#....", // 7
          "....#h#s##ssss##s#h#....", // 8
          "....#h#ssessssess#h#....", // 9
          "....#h#ssessssess#h#....", // 10
          ".....##skssddssks##.....", // 11
          "......#ssshhhhsss#......", // 12
          ".......##ssssss##.......", // 13
          ".....##rr#ssss#rr##.....", // 14
          "....#rRRr#aRRa#rRRr#....", // 15
          "....#rR##r#rr#r##Rr#....", // 16
          "....#rR#bbbbbbbb#Rr#....", // 17
          "....#rr#bB#gg#Bb#rr#....", // 18
          ".....##r#gGGGGg#r##.....", // 19
          "......#rRR#GG#RRr#......", // 20
          "......#rRR#gg#RRr#......", // 21
          ".......#rrr##rrr#.......", // 22
          ".......#rrr##rrr#.......", // 23
          ".......#bb#..#bb#.......", // 24
          ".......#BB#..#BB#.......", // 25
          "........##....##........", // 26
        ],
      },
      guard: {
        palette: {
          ...base,
          i: "#6d7885",
          I: "#b0bcc9",
          S: "#e2ebf2",
          f: "#9e2b25",
          F: "#de473c",
          r: "#284b59",
          R: "#3f7082",
        },
        rows: [
          "...........##........#..", // 0
          "..........#FF#......#S#.", // 1
          "..........#ff#......#I#.", // 2
          "........###ii###...#IiS#", // 3
          ".......#iIIISIIi#...#i#.", // 4
          "......#iIIIIIIIII#..#F#.", // 5
          "......#ii#gggg#ii#..#f#.", // 6
          "......#i#ssssss#i#..#b#.", // 7
          "......#i#s#ss#s#i#..#b#.", // 8
          "......#i#sesses#i#..#b#.", // 9
          "......#i#sesses#i#..#b#.", // 10
          ".......##skddks##...#b#.", // 11
          "........#ssssss#....#b#.", // 12
          "......##rr####rr##..#b#.", // 13
          ".....#iII#iSSi#IIi#.#b#.", // 14
          ".....#iIi#iIIi#iIi#.#b#.", // 15
          ".....#rr##iIIi##ss###b#.", // 16
          ".....#rR#gGGGGg#ss#b#b#.", // 17
          ".....#rR#rRRRRr#Rr#.#b#.", // 18
          "......###rRRRRr###..#b#.", // 19
          ".......#rrRRRRrr#...#b#.", // 20
          ".......#rrr##rrr#...#b#.", // 21
          ".......#iii##iii#...#b#.", // 22
          ".......#III##III#...#b#.", // 23
          ".......#bb#..#bb#...#b#.", // 24
          ".......#BB#..#BB#...#b#.", // 25
          "........##....##.....#..", // 26
        ],
      },
      ranger: {
        palette: {
          ...base,
          n: "#9c7236",
          N: "#d4a659",
          y: "#edd085",
          h: "#3b2c23",
          H: "#5e4738",
          c: "#3d6b58",
          C: "#599178",
          r: "#8c693a",
          R: "#ba9154",
          t: "#f0e6cc",
        },
        rows: [
          "...........##...........", // 0
          "..........#yy#..........", // 1
          "........##NyyN##........", // 2
          "......##nNNyyNNn##......", // 3
          "....##nnNNNyyNNNnn##....", // 4
          "..##nnNNNNNNNNNNNNnn##..", // 5
          ".#nnnnnnnnnnnnnnnnnnnn#.", // 6
          "..###hh#ssssssss#hh###..", // 7
          "....#h#sshhsshhss#h#..#.", // 8
          "....#h#ssessssess#h#.#t#", // 9
          "....#h#ssessssess#h#.#t#", // 10
          ".....##skssddssks##.#b##", // 11
          "......#ssddddddss#..#B#.", // 12
          "......##cCCCCCCc##..#b#.", // 13
          ".....#cC#rRRRRr#Cc#.#b#.", // 14
          "....#rRR#rRccRr#RRr##b#.", // 15
          "....#rR#b#gGGg#b#Rr#.#..", // 16
          "....#rr#bB#gg#Bb#rr#....", // 17
          "...#bb#rRRr##rRRr#......", // 18
          "...#BB#rRRr##rRRr#......", // 19
          "...#bb#rr#cccc#rr#......", // 20
          "....##.#r#cccc#r#.......", // 21
          "........#cc##cc#........", // 22
          "........#cc##cc#........", // 23
          "........#bb##bb#........", // 24
          "........#BB##BB#........", // 25
          ".........##..##.........", // 26
        ],
      },
      hermit: {
        palette: {
          ...base,
          h: "#bcc8d4",
          H: "#eef4fa",
          j: "#5cd1b2",
          r: "#4c7aa6",
          R: "#7aa8cf",
          t: "#f2f6fa",
          T: "#d8e4f0",
        },
        rows: [
          ".........######.........", // 0
          "........#hHHHHh#........", // 1
          ".......#jGhhhhGj#.......", // 2
          "......##hhhhhhhh##......", // 3
          ".....#hHHHHHHHHHHh#.....", // 4
          ".....#hHHhhhhhhHHh#.....", // 5
          "....#hh#ssssssss#hh#....", // 6
          "....#H#ssssssssss#H#....", // 7
          "....#h#ssHHssHHss#h#....", // 8
          "....#h#ssessssess#h#....", // 9
          "....#h#ssessssess#h#....", // 10
          ".....##skssddssks##..#..", // 11
          "....#H##ssHHHHss##H.#t#.", // 12
          "....#H#.#sHHHHs#.#H#tTt#", // 13
          "...#hH##rr#HH#rr##H#tTt#", // 14
          "...#h#rRRr#HH#rRRr#.#t#.", // 15
          "...#h#rR#t#jj#t#Rs###b#.", // 16
          "....##tTT#gGGg#Tss#b#b#.", // 17
          ".....#tTT#rRRr#TTt#.#b#.", // 18
          ".....#t##t#rr#t##t#.#b#.", // 19
          "......#tTTt##tTTt#..#b#.", // 20
          "......#tTTt##tTTt#..#b#.", // 21
          ".......#rRR##RRr#...#b#.", // 22
          ".......#rrr##rrr#...#b#.", // 23
          ".......#bb#..#bb#...#.#.", // 24
          ".......#BB#..#BB#.......", // 25
          "........##....##........", // 26
        ],
      },
    };

    const sprites = {};
    for (const [role, def] of Object.entries(defs)) {
      const idleRows = def.rows.map((row) => (row.length < 24 ? row.padEnd(24, ".") : row.slice(0, 24)));
      const smileRows = this._cloneNpcSmile(idleRows);
      sprites[role] = {
        idle: this._buildPixelGrid(idleRows, def.palette),
        smile: this._buildPixelGrid(smileRows, def.palette),
      };
    }
    this._npcSprites = sprites;
    return sprites;
  },

  drawNpc(targetCtx, sx, sy, npc, now = Date.now(), reduceMotion = false) {
    const sprites = this.initNpcSprites();
    if (!sprites) return false;
    const role = this.resolveNpcRole(npc);
    const set = sprites[role] || sprites.elder;
    if (!set?.idle) return false;
    const key = String(npc?.id || npc?.name || role);
    let seed = 0;
    for (let i = 0; i < key.length; i += 1) seed = (seed * 31 + key.charCodeAt(i)) & 0x7fff;
    const smiling = ((now + seed * 37) % 3200) > 2940;
    const frame = (smiling && set.smile) ? set.smile : set.idle;
    const bob = reduceMotion ? 0 : Math.sin(now * 0.0022 + seed * 0.01) * 0.35;
    targetCtx.drawImage(frame.canvas, Math.round(sx) - 8, Math.round((sy - 17 - bob) * 2) / 2, 16, 18);
    return true;
  },

  // ── Pre-Baked 2D Pixel-Art Held Weapons (ART_SCALE = 2/3 -> 2x2 screen px at DS=3) ─────
  _WEAPON_ART_SCALE: 2 / 3,

  resolveWeaponPalette(weapon, tint) {
    const raw = weapon && typeof weapon === "object"
      ? [weapon.id, weapon.itemCode, weapon.code, weapon.name, weapon.tenDo, weapon.nguHanh, weapon.element]
          .filter(Boolean)
          .join(" ")
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .toLowerCase()
          .replace(/đ/g, "d")
      : "";
    const defaultGem = (typeof tint === "string" && /^#[0-9a-f]{3,8}$/i.test(tint)) ? tint : "#7ce8eb";
    const base = { outline: "#1a120b", guard: "#e5b84b", grip: "#6b4222", tassel: "#d93b3b" };
    if (/hoa|viem|fire|xich/.test(raw)) {
      return { ...base, key: "fire", hi: "#ffe184", mid: "#ff7426", shade: "#b32c1e", guard: "#f5c451", gem: "#fff2a6" };
    }
    if (/thuy|hai_trieu|hai trieu|water|bang/.test(raw)) {
      return { ...base, key: "water", hi: "#d8faff", mid: "#4ec4e8", shade: "#256e9e", guard: "#b8dce8", gem: "#9ff3ff" };
    }
    if (/loi|thunder|lightning/.test(raw)) {
      return { ...base, key: "lightning", hi: "#f8f0ff", mid: "#a77bff", shade: "#5e36a8", guard: "#f0d669", gem: "#ffe875" };
    }
    if (/phong|wind|cuong/.test(raw)) {
      return { ...base, key: "wind", hi: "#e6fff4", mid: "#5ee0b2", shade: "#268a6d", guard: "#d8e6c8", gem: "#aaffdf" };
    }
    if (/tho|son_ha|son ha|dia_cui|earth/.test(raw)) {
      return { ...base, key: "earth", hi: "#f5d799", mid: "#c79144", shade: "#7d5324", guard: "#d4a659", gem: "#ffd670" };
    }
    if (/quang|bach_kim|bach kim|bach_tinh|bach tinh|light/.test(raw)) {
      return { ...base, key: "light", hi: "#ffffff", mid: "#fff1a8", shade: "#c99f3c", guard: "#fff4bd", gem: "#ffffff" };
    }
    if (/am_da|am da|u_minh|u minh|dark|huyet/.test(raw)) {
      return { ...base, key: "dark", hi: "#e0b3ff", mid: "#7d45a8", shade: "#391d54", guard: "#9e7db8", gem: "#ff4f7a" };
    }
    if (/truc|con_mu|con mu|moc|ngoc_truc|bamboo/.test(raw)) {
      return { ...base, key: "bamboo", hi: "#c2f09c", mid: "#63ab49", shade: "#35662b", guard: "#d9b85b", gem: "#a8ffcf" };
    }
    if (/(?:^|[\s_])(?:go|wood)(?:$|[\s_])/.test(raw)) {
      return { ...base, key: "wood", hi: "#e3b67a", mid: "#ad743e", shade: "#6e4624", guard: "#c9975a", gem: defaultGem };
    }
    if (/dong|bronze/.test(raw)) {
      return { ...base, key: "bronze", hi: "#f2c37c", mid: "#bd7c3e", shade: "#734620", guard: "#e8c468", gem: defaultGem };
    }
    return { ...base, key: `steel:${defaultGem}`, hi: "#f7f5ed", mid: "#c3cad4", shade: "#727b8a", guard: "#e5b84b", gem: defaultGem };
  },

  _WEAPON_DEFS: Object.freeze({
    sword_female: {
      gripX: 2,
      gripY: 10,
      rows: [
        "......##", // 0
        ".....#h#", // 1
        "....#hh#", // 2
        "....#hm#", // 3
        "...#hm#.", // 4
        "...#hm#.", // 5
        "..#hm#..", // 6
        "..#ms#..", // 7
        ".#gGg#..", // 8
        ".##r##..", // 9
        "..#r#...", // 10
        ".#g#....", // 11
        "..#.....", // 12
      ],
    },
    sword_male: {
      gripX: 3,
      gripY: 13,
      rows: [
        "........###", // 0
        ".......#hh#", // 1
        "......#hhh#", // 2
        "......#hmh#", // 3
        ".....#hmsh#", // 4
        ".....#hmsh#", // 5
        "....#hmsh#.", // 6
        "....#hmsh#.", // 7
        "...#hmsh#..", // 8
        "...#hmsh#..", // 9
        "..#gmsh#...", // 10
        ".#gGGg#....", // 11
        "..#rr#.....", // 12
        ".#rr#......", // 13
        ".#rr#......", // 14
        "#gG#.......", // 15
        ".##........", // 16
      ],
    },
    sword: {
      gripX: 3,
      gripY: 13,
      rows: [
        "........###", // 0
        ".......#hh#", // 1
        "......#hhh#", // 2
        "......#hmh#", // 3
        ".....#hmsh#", // 4
        ".....#hmsh#", // 5
        "....#hmsh#.", // 6
        "....#hmsh#.", // 7
        "...#hmsh#..", // 8
        "...#hmsh#..", // 9
        "..#gmsh#...", // 10
        ".#gGGg#....", // 11
        "..#rr#.....", // 12
        ".#rr#......", // 13
        ".#rr#......", // 14
        "#gG#.......", // 15
        ".##........", // 16
      ],
    },
    saber: {
      gripX: 3,
      gripY: 12,
      rows: [
        "........###", // 0
        ".......#hh#", // 1
        "......#hhh#", // 2
        ".....#hmmh#", // 3
        ".....#hmsh#", // 4
        "....#hmsh#.", // 5
        "....#hmsh#.", // 6
        "...#hmsh#..", // 7
        "...#msh#...", // 8
        "..#gsh#....", // 9
        ".#gGg#.....", // 10
        "..#r#......", // 11
        "..#r#......", // 12
        ".#tr#......", // 13
        "#t##.......", // 14
        ".#.........", // 15
      ],
    },
    staff: {
      gripX: 2,
      gripY: 11,
      rows: [
        "....###.", // 0
        "...#gGg#", // 1
        "...#eEe#", // 2
        "...#eme#", // 3
        "...#gGg#", // 4
        "...#g#..", // 5
        "...#r#..", // 6
        "...#r#..", // 7
        "..#r#...", // 8
        "..#g#...", // 9
        "..#r#...", // 10
        ".#r#....", // 11
        ".#r#....", // 12
        ".#r#....", // 13
        ".#g#....", // 14
        "#r#.....", // 15
        "#r#.....", // 16
        ".#......", // 17
      ],
    },
    spear: {
      gripX: 5,
      gripY: 13,
      rows: [
        "......#......", // 0
        ".....#h#.....", // 1
        "....#hhm#....", // 2
        "...#hhmms#...", // 3
        "...#hmmss#...", // 4
        "....#mms#....", // 5
        "....#gGg#....", // 6
        "...#t#r#t#...", // 7
        "..#t##r##t#..", // 8
        ".....#r#.....", // 9
        ".....#r#.....", // 10
        ".....#r#.....", // 11
        ".....#g#.....", // 12
        ".....#r#.....", // 13
        ".....#r#.....", // 14
        ".....#r#.....", // 15
        ".....#r#.....", // 16
        ".....#r#.....", // 17
        ".....#r#.....", // 18
        ".....#g#.....", // 19
        "......#......", // 20
      ],
    },
    bow: {
      gripX: 4,
      gripY: 8,
      idle: [
        "..##......", // 0
        ".#gg#.....", // 1
        "..#r#m....", // 2
        "...#r#m...", // 3
        "...#r#m...", // 4
        "....#r#m..", // 5
        "....#r#m..", // 6
        "...#gg#m..", // 7
        "...#rr#m..", // 8
        "...#gg#m..", // 9
        "....#r#m..", // 10
        "....#r#m..", // 11
        "...#r#m...", // 12
        "..#r#m....", // 13
        ".#gg#.....", // 14
        "..##......", // 15
      ],
      drawn: [
        "..##......", // 0
        ".#gg#.....", // 1
        "..#r#m....", // 2
        "...#r#m...", // 3
        "...#r#m...", // 4
        "....#r#m..", // 5
        "....#r#m.#", // 6
        ".m.#gg##hh", // 7
        "m##trr#hhh", // 8
        ".m.#gg##hh", // 9
        "....#r#m.#", // 10
        "....#r#m..", // 11
        "...#r#m...", // 12
        "..#r#m....", // 13
        ".#gg#.....", // 14
        "..##......", // 15
      ],
    },
    crossbow: {
      gripX: 3,
      gripY: 5,
      idle: [
        "......##.....", // 0
        ".....#m##....", // 1
        "....#m#..#...", // 2
        "...#g#m..#...", // 3
        ".##rrr#g#hh#.", // 4
        "#rrrrr#m#mm#.", // 5
        ".##rrr#g#hh#.", // 6
        "...#g#m..#...", // 7
        "....#m#..#...", // 8
        ".....#m##....", // 9
        "......##.....", // 10
      ],
      drawn: [
        "......##.....", // 0
        ".....#m##....", // 1
        "....#m#..#...", // 2
        "...#g#m..#...", // 3
        ".##trr#g#hhh#", // 4
        "#rrrrr#m#mmm#", // 5
        ".##trr#g#hhh#", // 6
        "...#g#m..#...", // 7
        "....#m#..#...", // 8
        ".....#m##....", // 9
        "......##.....", // 10
      ],
    },
    hammer: {
      gripX: 3,
      gripY: 10,
      rows: [
        "......###.....", // 0
        ".....#hhh#....", // 1
        "....#hhhhh#...", // 2
        "...#hhmmmhh#..", // 3
        "....#hmmmss#..", // 4
        ".....#mmsss#..", // 5
        "....#r#sss#...", // 6
        "...#r#.#s#....", // 7
        "..#r#...#.....", // 8
        ".#r#..........", // 9
        ".#r#..........", // 10
        "#g#...........", // 11
        ".#............", // 12
        "..............", // 13
      ],
    },
    mace: {
      gripX: 3,
      gripY: 10,
      rows: [
        "........#..#..", // 0
        ".......#h##h#.", // 1
        "......##hmmm#.", // 2
        ".....#hhmmms#.", // 3
        ".....#mmms##..", // 4
        ".....#g##s#h#.", // 5
        "....#r#.#.#.#.", // 6
        "...#r#........", // 7
        "..#r#.........", // 8
        ".#r#..........", // 9
        ".#r#..........", // 10
        "#g#...........", // 11
        ".#............", // 12
        "..............", // 13
      ],
    },
    wand: {
      gripX: 2,
      gripY: 7,
      rows: [
        "......###.", // 0
        ".....#eEe#", // 1
        ".....#eme#", // 2
        "....#g###.", // 3
        "...#r#g#..", // 4
        "..#r#.....", // 5
        ".#r#......", // 6
        "#g#.......", // 7
        ".#........", // 8
        "..........", // 9
      ],
    },
    book: {
      gripX: 4,
      gripY: 6,
      rows: [
        "..........", // 0
        ".###..###.", // 1
        "#rtt##ttr#", // 2
        "#rgt##tgr#", // 3
        "#rtt##ttr#", // 4
        "#rtg##gtr#", // 5
        "#rtt#g#tr#", // 6
        ".###gg###.", // 7
        "..######..", // 8
        "..........", // 9
      ],
    },
  }),

  getWeaponSprite(style, weapon, tint, variant = "idle", gender = "male") {
    const normStyle = style === "heavy" ? "hammer" : style === "blade" ? "saber" : style === "rod" ? "staff" : style;
    const defKey = normStyle === "sword"
      ? (gender === "female" ? "sword_female" : "sword_male")
      : normStyle;
    const def = this._WEAPON_DEFS[defKey] || this._WEAPON_DEFS[normStyle];
    if (!def) return null;
    const pal = this.resolveWeaponPalette(weapon, tint);
    const actualVariant = (normStyle === "bow" || normStyle === "crossbow")
      ? (variant === "drawn" ? "drawn" : "idle")
      : "idle";
    const key = `${defKey}:${pal.key}:${actualVariant}`;
    const cached = this._weaponSprites.get(key);
    if (cached) return cached;
    if (this._weaponSprites.size > 160) this._weaponSprites.clear();
    const rows = def[actualVariant] || def.rows;
    const charPalette = {
      "#": pal.outline,
      h: pal.hi,
      m: pal.mid,
      s: pal.shade,
      g: pal.guard,
      G: "#fff3b0",
      r: pal.grip,
      t: pal.tassel,
      e: pal.gem,
      E: "#ffffff",
    };
    if (normStyle === "bow" || normStyle === "crossbow") {
      // Crisp 1px bowstring in silver-cream.
      charPalette.m = "#e2dcc8";
      charPalette.t = "#c9bfa6";
    } else if (normStyle === "book") {
      charPalette.t = "#f5ecd4";
      charPalette.r = pal.shade;
    }
    const built = this._buildPixelGrid(rows, charPalette);
    if (!built) return null;
    const result = { ...built, gripX: def.gripX, gripY: def.gripY, palette: pal, style: normStyle, defKey };
    this._weaponSprites.set(key, result);
    return result;
  },

  drawHeldWeapon(targetCtx, pivotX, pivotY, actor, style, tint, attackProgress, reduceMotion, mirrored = false) {
    const attacking = attackProgress !== null;
    if (style === "fist" && !attacking) return;
    if (style === "fist") {
      const progress = reduceMotion ? 0.48 : attackProgress;
      const reach = progress < 0.28 ? -0.5 : (progress < 0.62 ? ((progress - 0.28) / 0.34) * 3.5 : 3.5 - ((progress - 0.62) / 0.38) * 4);
      targetCtx.save();
      targetCtx.imageSmoothingEnabled = false;
      targetCtx.translate(pivotX, pivotY);
      if (mirrored) targetCtx.scale(-1, 1);
      targetCtx.fillStyle = "#1a120b";
      targetCtx.fillRect(Math.round(reach), -1.5, 3.2, 2.8);
      targetCtx.fillStyle = "#f2c694";
      targetCtx.fillRect(Math.round(reach) + 0.6, -1, 2, 1.8);
      if (progress > 0.38 && progress < 0.72) {
        targetCtx.globalAlpha = (1 - Math.abs(progress - 0.55) / 0.17) * 0.85;
        targetCtx.fillStyle = "#fff0b2";
        targetCtx.fillRect(Math.round(reach) + 4, -2, 1.5, 1.5);
        targetCtx.fillRect(Math.round(reach) + 5, 1, 1.5, 1.5);
      }
      targetCtx.restore();
      return;
    }

    const weapon = actor?.equipment?.weapon;
    const gender = actor?.gender === "FEMALE" ? "female" : "male";
    const progress = attacking && reduceMotion ? 0.48 : (attackProgress ?? 0);
    const variant = (style === "bow" || style === "crossbow") && attacking && progress < 0.5 ? "drawn" : "idle";
    const sprite = this.getWeaponSprite(style, weapon, tint, variant, gender);
    if (!sprite) return;

    const unit = this._WEAPON_ART_SCALE;
    const drawW = sprite.w * unit;
    const drawH = sprite.h * unit;
    const ax = -sprite.gripX * unit;
    const ay = -sprite.gripY * unit;

    targetCtx.save();
    targetCtx.imageSmoothingEnabled = false;
    targetCtx.translate(Math.round(pivotX * 2) / 2, Math.round(pivotY * 2) / 2);
    if (mirrored) targetCtx.scale(-1, 1);

    if (!attacking) {
      // Idle & Walk: draw pixel weapon UNROTATED so every art pixel stays razor-sharp (2x2 screen px at DS=3).
      targetCtx.drawImage(sprite.canvas, ax, ay, drawW, drawH);
      const enhance = Math.max(0, Math.min(15, Math.floor(Number(weapon?.enhanceLevel || 0))));
      if (enhance >= 7 && !reduceMotion) {
        const phase = (Date.now() * 0.004) % 1;
        const sparkleX = Math.round((ax + drawW * (0.35 + phase * 0.5)) / unit) * unit;
        const sparkleY = Math.round((ay + drawH * (0.65 - phase * 0.5)) / unit) * unit;
        targetCtx.fillStyle = enhance >= 11 ? "#fff8c4" : sprite.palette.hi;
        targetCtx.globalAlpha = 0.45 + 0.45 * Math.sin(phase * Math.PI);
        targetCtx.fillRect(sparkleX, sparkleY, unit, unit);
      } else if ((sprite.style === "staff" || sprite.style === "wand") && !reduceMotion) {
        const pulse = Math.sin(Date.now() * 0.006);
        if (pulse > 0.25) {
          targetCtx.fillStyle = "#ffffff";
          targetCtx.globalAlpha = 0.55;
          const orbCol = sprite.style === "staff" ? 5 : Math.floor(sprite.w / 2);
          targetCtx.fillRect(ax + orbCol * unit, ay + 2 * unit, unit, unit);
        }
      }
      targetCtx.restore();
      return;
    }

    // Attacking animations kept crisp & snappy around the hand grip pivot (0, 0).
    const windupPhase = Math.min(1, progress / 0.22);
    const strikePhase = Math.min(1, Math.max(0, (progress - 0.22) / 0.36));
    const recoveryPhase = Math.max(0, (progress - 0.58) / 0.42);
    const windup = windupPhase * windupPhase * (3 - 2 * windupPhase);
    const eased = strikePhase * strikePhase * (3 - 2 * strikePhase);
    const recovery = recoveryPhase * recoveryPhase * (3 - 2 * recoveryPhase);

    if (["sword", "saber", "hammer", "mace"].includes(sprite.style)) {
      const start = sprite.style === "hammer" || sprite.style === "mace" ? -1.35 : -1.15;
      const finish = sprite.style === "saber" ? 1.55 : 1.35;
      const angle = progress < 0.22
        ? start * windup
        : (start + (finish - start) * eased) * (1 - recovery);
      if (!reduceMotion && progress > 0.24 && progress < 0.62) {
        const trailStart = Math.max(0, eased - 0.35);
        for (let i = 0; i < 5; i += 1) {
          const tp = trailStart + (eased - trailStart) * (i / 4);
          const ta = (start + (finish - start) * tp) - 0.72;
          const rad = sprite.defKey === "sword_female" ? 6.4 : (sprite.defKey === "sword_male" ? 9.2 : 8.2);
          targetCtx.globalAlpha = (0.2 + i * 0.14) * Math.min(1, (progress - 0.22) * 7);
          targetCtx.fillStyle = i % 2 ? sprite.palette.hi : sprite.palette.gem;
          targetCtx.fillRect(Math.round(Math.cos(ta) * rad), Math.round(Math.sin(ta) * rad), 1.3, 1.3);
        }
        targetCtx.globalAlpha = 1;
      }
      targetCtx.rotate(angle);
      targetCtx.drawImage(sprite.canvas, ax, ay, drawW, drawH);
    } else if (sprite.style === "spear") {
      const thrust = (-1.2 * windup + 5.2 * eased - 3.8 * recovery);
      targetCtx.translate(thrust, -thrust * 0.22);
      targetCtx.rotate(0.85);
      targetCtx.drawImage(sprite.canvas, ax, ay, drawW, drawH);
      if (!reduceMotion && progress > 0.32 && progress < 0.66) {
        targetCtx.globalAlpha = 0.85;
        targetCtx.fillStyle = sprite.palette.hi;
        targetCtx.fillRect(ax + drawW * 0.4, ay - 2, 1.6, 2.5);
      }
    } else if (sprite.style === "bow" || sprite.style === "crossbow") {
      targetCtx.drawImage(sprite.canvas, ax, ay, drawW, drawH);
      if (!reduceMotion && progress > 0.35 && progress < 0.68) {
        const boltX = 3 + ((progress - 0.35) / 0.33) * 10;
        targetCtx.fillStyle = "#1a120b";
        targetCtx.fillRect(boltX, -0.8, 5, 1.6);
        targetCtx.fillStyle = sprite.palette.hi;
        targetCtx.fillRect(boltX + 0.5, -0.4, 4, 0.8);
      }
    } else {
      // staff, wand, book
      const lift = -Math.sin(progress * Math.PI) * 1.4;
      targetCtx.translate(0, lift);
      targetCtx.drawImage(sprite.canvas, ax, ay, drawW, drawH);
      if (!reduceMotion && progress > 0.2 && progress < 0.82) {
        const alpha = Math.sin(progress * Math.PI) * 0.85;
        targetCtx.globalAlpha = alpha;
        for (let i = 0; i < 3; i += 1) {
          const ang = progress * Math.PI * 3 + (i * Math.PI * 2) / 3;
          targetCtx.fillStyle = i % 2 ? sprite.palette.gem : "#ffffff";
          targetCtx.fillRect(
            Math.round(Math.cos(ang) * 3.5),
            Math.round(ay + 1 + Math.sin(ang) * 2.5),
            unit,
            unit
          );
        }
      }
    }
    targetCtx.restore();
  },

  // ── Menu Village Diorama Backdrop (Auth / Create Screen) ────────────────────────────────
  _buildMenuScene() {
    if (this._menuBackdrop.scene) return this._menuBackdrop.scene;
    const sprites = this.initSprites();
    const entry = this._makeCanvas(280, 160);
    if (!entry || !sprites) return null;
    const g = entry.ctx;

    // Nền cỏ xanh ngọc bích tươi sáng
    this._px(g, 0, 0, 280, 160, "#3a7d38");
    for (let y = 0; y < 160; y += 8) {
      for (let x = 0; x < 280; x += 8) {
        const h = this._hash(x, y, 701);
        if (h % 3 === 0) this._px(g, x + 2, y + 3, 2, 1, "#4b9445");
        if (h % 5 === 0) this._px(g, x + 5, y + 1, 2, 2, "#2c632c");
        if (h % 11 === 0) this._px(g, x + 1, y + 6, 1, 1, "#60ad52");
      }
    }
    // Đường đất vàng ấm nối thôn làng
    this._px(g, 48, 0, 34, 24, "#9c8462");
    this._px(g, 198, 0, 42, 20, "#9c8462");
    this._px(g, 18, 108, 42, 22, "#9c8462");
    this._ellipse(g, 134, 86, 52, 20, "#8e7756");
    this._ellipse(g, 134, 86, 42, 14, "#a68e6a");

    // Hoa dại & cánh hoa đỏ rải khắp đồng cỏ
    for (let i = 0; i < 65; i += 1) {
      const h = this._hash(i, i * 7, 333);
      const fx = 6 + (h % 268);
      const fy = 6 + ((h >> 5) % 148);
      if (h % 3 === 0) {
        this._px(g, fx, fy, 2, 2, "#781111");
        this._px(g, fx, fy, 1, 1, "#ff4a3d");
      } else {
        this._px(g, fx, fy, 1, 1, "#f4f7ec");
        this._px(g, fx + 2, fy + 1, 1, 1, "#f5e272");
      }
    }

    // Dải gờ đất đá bậc thang phía sau làng
    this._px(g, 128, 36, 56, 10, "#7c614f");
    this._px(g, 128, 36, 56, 4, "#b2957a");
    this._px(g, 128, 46, 56, 2, "rgba(18,32,16,0.45)");
    this._px(g, 232, 42, 10, 32, "#7c614f");
    this._px(g, 232, 42, 4, 32, "#b2957a");

    // Sắp xếp Y các prop thôn làng
    const items = [
      ["pine_lg", 22, 44], ["pine_lg", 46, 52], ["pine_md", 82, 42], ["pine_lg", 156, 24],
      ["palm", 14, 92], ["pine_lg", 214, 58], ["pine_md", 232, 62], ["pine_lg", 54, 86],
      ["cottage_l", 118, 72], ["barrel", 92, 68], ["bush", 80, 96],
      ["pine_md", 258, 92], ["stump", 220, 74],
      ["cottage_r", 112, 134], ["bush", 144, 136], ["reed", 82, 120],
      ["fence", 136, 150], ["fence", 150, 150], ["fence", 174, 150], ["fence", 188, 150],
      ["pine_lg", 38, 136], ["pine_lg", 62, 148], ["pine_md", 264, 144],
    ];
    items.sort((a, b) => a[2] - b[2]);
    for (const [name, x, y] of items) {
      const sp = sprites[name];
      if (sp) g.drawImage(sp.canvas, x - sp.anchorX, y - sp.anchorY);
    }
    this._menuBackdrop.scene = entry.canvas;
    return entry.canvas;
  },

  attachMenuBackdrop(canvasEl) {
    this.stopMenuBackdrop();
    if (!canvasEl || typeof window === "undefined") return;
    const scene = this._buildMenuScene();
    if (!scene) return;
    const g = canvasEl.getContext("2d");
    if (!g) return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches || false;

    const resize = () => {
      canvasEl.width = Math.max(1, window.innerWidth);
      canvasEl.height = Math.max(1, window.innerHeight);
      g.imageSmoothingEnabled = false;
      this._renderMenuFrame(g, canvasEl.width, canvasEl.height, scene, 0, true);
    };
    this._menuBackdrop.canvas = canvasEl;
    this._menuBackdrop.resizeHandler = resize;
    resize();
    window.addEventListener("resize", resize);

    if (reduced) return;
    const tick = (now) => {
      if (this._menuBackdrop.canvas !== canvasEl) return;
      if (now - this._menuBackdrop.lastAt >= 33) {
        this._menuBackdrop.lastAt = now;
        this._renderMenuFrame(g, canvasEl.width, canvasEl.height, scene, now, false);
      }
      this._menuBackdrop.rafId = window.requestAnimationFrame(tick);
    };
    this._menuBackdrop.rafId = window.requestAnimationFrame(tick);
  },

  _renderMenuFrame(g, cw, ch, scene, now, reduced) {
    const scale = Math.max(cw / scene.width, ch / scene.height);
    const dw = scene.width * scale;
    const dh = scene.height * scale;
    const ox = (cw - dw) / 2;
    const oy = (ch - dh) / 2;
    g.imageSmoothingEnabled = false;
    g.drawImage(scene, ox, oy, dw, dh);
    g.save();
    g.scale(scale, scale);
    this.drawAmbientPetals(g, cw / scale, ch / scale, now, reduced);
    g.restore();
    // Phủ tối nhẹ để card đăng nhập / tạo nhân vật nổi bật & dễ đọc (contrast >= 4.5:1)
    g.fillStyle = "rgba(18, 28, 16, 0.28)";
    g.fillRect(0, 0, cw, ch);
  },

  stopMenuBackdrop() {
    if (this._menuBackdrop.rafId && typeof window !== "undefined") {
      window.cancelAnimationFrame(this._menuBackdrop.rafId);
    }
    if (this._menuBackdrop.resizeHandler && typeof window !== "undefined") {
      window.removeEventListener("resize", this._menuBackdrop.resizeHandler);
    }
    this._menuBackdrop.rafId = 0;
    this._menuBackdrop.resizeHandler = null;
    this._menuBackdrop.canvas = null;
  },
};

if (typeof window !== "undefined") window.WorldArt = WorldArt;
