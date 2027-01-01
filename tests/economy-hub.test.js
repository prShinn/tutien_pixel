const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');

function createFakeElement(tagName = 'div', id = '') {
  const attrs = new Map();
  const classes = new Set();
  const el = {
    tagName: tagName.toUpperCase(),
    id,
    children: [],
    style: {},
    dataset: {},
    disabled: false,
    hidden: false,
    value: '',
    onclick: null,
    _text: '',
    set textContent(v) {
      this._text = String(v ?? '');
      this.children = [];
    },
    get textContent() { return this._text; },
    set innerHTML(_v) {
      throw new Error('Unsafe innerHTML assignment detected in Hub/Ad test');
    },
    setAttribute(name, val) {
      attrs.set(name, String(val));
      if (name === 'class') {
        classes.clear();
        String(val).split(/\s+/).filter(Boolean).forEach((c) => classes.add(c));
      }
    },
    getAttribute(name) {
      if (name === 'class') return [...classes].join(' ');
      return attrs.get(name) ?? null;
    },
    appendChild(child) {
      this.children.push(child);
      return child;
    },
    append(...nodes) {
      for (const n of nodes) this.children.push(n);
    },
    replaceChildren(...nodes) {
      this.children = [...nodes];
    },
    removeChild(child) {
      const idx = this.children.indexOf(child);
      if (idx >= 0) this.children.splice(idx, 1);
    },
    classList: {
      add(...names) { names.forEach((n) => classes.add(n)); },
      remove(...names) { names.forEach((n) => classes.delete(n)); },
      toggle(name, force) {
        if (force === undefined) {
          if (classes.has(name)) classes.delete(name);
          else classes.add(name);
          return classes.has(name);
        }
        if (force) classes.add(name);
        else classes.delete(name);
        return Boolean(force);
      },
      contains(name) { return classes.has(name); },
    },
  };
  return el;
}

function createFakeDocument(ids = []) {
  const byId = new Map();
  for (const id of ids) byId.set(id, createFakeElement('div', id));
  const queryElements = [];
  return {
    _byId: byId,
    _queryElements: queryElements,
    getElementById(id) { return byId.get(id) || null; },
    createElement(tag) { return createFakeElement(tag); },
    querySelectorAll(selector) {
      const attrMatch = selector.match(/^\[([a-zA-Z0-9_-]+)\]$/);
      if (!attrMatch) return [];
      const attr = attrMatch[1];
      return queryElements.filter((el) => el.getAttribute(attr) !== null);
    },
  };
}

function runScript(relPath, sandbox, exportName) {
  const filePath = path.join(ROOT, relPath);
  const code = fs.readFileSync(filePath, 'utf8');
  vm.runInContext(code, sandbox, { filename: relPath });
  return exportName ? vm.runInContext(exportName, sandbox) : undefined;
}

function collectText(node) {
  if (!node) return '';
  if (node.children?.length) return node.children.map(collectText).join(' ');
  return node.textContent || '';
}

test('API paths, index.html modals, and bootstrap script load order include Economy/Mail/Retention', () => {
  const sandbox = vm.createContext({
    URL,
    AbortSignal,
    fetch: async () => ({ ok: true, json: async () => ({}) }),
    window: { TuTienConfig: { dataMode: 'real', apiBase: 'http://localhost:3800' } },
  });
  const API = runScript('public/js/api.js', sandbox, 'API');

  assert.equal(API.PATHS.player.walletLedger, '/api/player/wallet/ledger');
  assert.equal(API.PATHS.shop.premium, '/api/shop/premium');
  assert.equal(API.PATHS.mail.list, '/api/mail');
  assert.equal(API.PATHS.mail.claim('m_1'), '/api/mail/m_1/claim');
  assert.equal(API.PATHS.retention.status, '/api/retention/status');
  assert.equal(API.PATHS.retention.checkinClaim, '/api/retention/checkin/claim');
  assert.equal(API.PATHS.retention.offlineClaim, undefined);
  assert.equal(API.PATHS.retention.adStart, undefined);

  const html = fs.readFileSync(path.join(ROOT, 'public/index.html'), 'utf8');
  for (const requiredId of ['ui-linh-thach', 'mail-modal', 'hub-modal', 'checkin-grid', 'premium-shop-list', 'ledger-list']) {
    assert.ok(html.includes(`id="${requiredId}"`), `index.html missing #${requiredId}`);
  }
  assert.equal(html.includes('ad-preview-modal'), false);
  assert.equal(html.includes('offline-claim-normal-btn'), false);

  const bootstrap = fs.readFileSync(path.join(ROOT, 'public/js/bootstrap.js'), 'utf8');
  assert.equal(bootstrap.includes('js/ad-bridge.js'), false);
  assert.ok(bootstrap.includes('js/hub.js'));
  assert.ok(bootstrap.indexOf('js/hub.js') < bootstrap.indexOf('js/game.js'));
});

test('GameData.normalizeItem and refreshShopCatalog keep Ky Tran Cac isolated from NPC Xu shop', () => {
  const sandbox = vm.createContext({
    CFG: { ITEMS: {}, SHOP_BUY: [], SHOP_SELL: [], SKILLS: {}, REALMS: [], ROOTS: [], MONSTERS: [], BALANCE: {} },
    Linh_CAN: {},
    API: { BASE: 'http://localhost:3800', PATHS: { data: { realms: '/api/canh-gioi', roots: '/api/linh-can', items: '/api/items', skills: '/api/skills', monsters: '/api/monsters', balance: '/api/balance' } } },
    AbortSignal,
    fetch: async () => ({ ok: true, json: async () => ({}) }),
    console: { info() {} },
  });
  const GameData = runScript('public/js/gamedata.js', sandbox, 'GameData');

  const xuItem = GameData.normalizeItem({
    id: 'POTION_TIEU_HOAN',
    name: 'Tiểu Hoàn Đan',
    type: 'POTION',
    currency: 'XU',
    giaMua: 20,
    giaBan: 10,
  });
  const premiumItem = GameData.normalizeItem({
    id: 'TUI_CAN_KHON_10',
    name: 'Túi Càn Khôn (+10 Ô)',
    type: 'BAG_EXPAND',
    currency: 'LINH_THACH',
    shopTab: 'PREMIUM',
    bagSlots: 10,
    giaMua: 12,
    giaBan: 0,
  });
  assert.equal(premiumItem.currency, 'LINH_THACH');
  assert.equal(premiumItem.shopTab, 'PREMIUM');
  assert.equal(premiumItem.bagSlots, 10);

  sandbox.CFG.ITEMS = {
    [xuItem.id]: xuItem,
    [premiumItem.id]: premiumItem,
  };
  GameData.refreshShopCatalog();

  assert.deepEqual(structuredClone(sandbox.CFG.SHOP_SELL), ['POTION_TIEU_HOAN']);
});

test('UI.inventoryCapacity clamps [INV_BASE, INV_MAX], UI.itemTypeLabel handles MATERIAL, and UI.updateVitals updates #ui-linh-thach & #b-hp/#b-mp/#ui-tu/#b-tu', () => {
  const doc = createFakeDocument(['ui-linh-thach', 'ui-xu', 'ui-hp', 'b-hp', 'ui-mp', 'b-mp', 'ui-tu', 'b-tu']);
  const sandbox = vm.createContext({
    document: doc,
    window: {},
    localStorage: { getItem: () => null, setItem: () => {} },
    CFG: { INV_BASE: 40, INV_MAX: 80, ITEMS: {}, REALMS: [{ stt: 1, code: 'LUYEN_KHI', tenCanhGioi: 'Luyện Khí', tuViTienCap: 1000 }], ROOTS: {} },
    S: {
      player: {
        name: 'HanLap',
        realmCode: 'LUYEN_KHI',
        realmStage: 1,
        tuVi: 100,
        tuViHienTai: 100,
        tuViLenCap: 1000,
        hp: 80,
        maxHp: 100,
        mp: 25,
        maxMp: 50,
        xu: 500,
        linhThach: 42,
        inventoryCapacity: 50,
        stats: { str: 5, agi: 5, vit: 5, ene: 5 },
      },
      inventory: [],
      equipment: {},
      learnedSkills: [],
      equippedSkills: [],
      targets: {},
    },
    Auth: { isGmOrAdmin: () => false },
    Sound: { play() {} },
    SkillSystem: { loadBook() {}, canBreakthrough: () => false },
    Chat: { render() {} },
    calcTuViNeed: () => 1000,
    setTimeout,
    clearTimeout,
    console,
  });
  const UI = runScript('public/js/ui.js', sandbox, 'UI');

  assert.equal(UI.inventoryCapacity({}), 40);
  assert.equal(UI.inventoryCapacity({ inventoryCapacity: 10 }), 40);
  assert.equal(UI.inventoryCapacity({ inventoryCapacity: 60 }), 60);
  assert.equal(UI.inventoryCapacity({ inventoryCapacity: 120 }), 80);
  assert.equal(UI.itemTypeLabel({ type: 'MATERIAL' }), 'Nguyên liệu');

  UI.updateVitals(sandbox.S.player);
  assert.ok(doc.getElementById('ui-linh-thach').textContent.includes('42'));
  assert.ok(doc.getElementById('ui-xu').textContent.includes('500'));
  assert.equal(doc.getElementById('b-hp').style.width, '80%');
  assert.equal(doc.getElementById('b-mp').style.width, '50%');
  assert.ok(doc.getElementById('ui-tu').textContent.includes('100'));
  assert.equal(doc.getElementById('b-tu').style.width, '10%');
});

test('GameHub renders mail safely without innerHTML, claims daily check-in, and guards stale ledger requests', async () => {
  const doc = createFakeDocument([
    'mail-modal', 'mail-list', 'mail-load-more', 'mail-unclaimed-label', 'mail-badge',
    'hub-modal', 'hub-badge', 'checkin-grid', 'checkin-cycle-label', 'checkin-claim-btn',
    'premium-shop-list', 'premium-wallet-lt', 'ledger-list', 'ledger-load-more', 'ledger-wallet-summary',
  ]);

  const netCalls = [];
  let canClaimToday = true;
  const sandbox = vm.createContext({
    document: doc,
    authToken: 'jwt-token',
    URLSearchParams,
    S: { player: { linhThach: 20 } },
    CFG: { ITEMS: {} },
    API: {
      PATHS: {
        mail: { list: '/api/mail', claim: (id) => `/api/mail/${id}/claim` },
        retention: { status: '/api/retention/status', checkinClaim: '/api/retention/checkin/claim' },
        shop: { premium: '/api/shop/premium' },
        player: { buy: '/api/player/shop/buy', walletLedger: '/api/player/wallet/ledger' },
      },
    },
    Net: {
      async get(pathUrl) {
        netCalls.push({ method: 'GET', path: pathUrl });
        if (pathUrl.startsWith('/api/retention/status')) {
          return {
            ok: true,
            checkin: {
              cycleNo: 1,
              streakDay: canClaimToday ? 0 : 1,
              canClaimToday,
              nextDay: canClaimToday ? 1 : null,
              days: [{ day: 1, label: '80 Xu', claimed: !canClaimToday }],
            },
          };
        }
        if (pathUrl.startsWith('/api/player/wallet/ledger')) return { ok: true, items: [], wallet: { xu: 100, linhThach: 20 } };
        return { ok: true, items: [] };
      },
      async mutate(method, pathUrl, body) {
        netCalls.push({ method, path: pathUrl, body });
        canClaimToday = false;
        return {
          ok: true,
          player: { linhThach: 20 },
          result: { type: 'daily_checkin_claimed', day: 1 },
        };
      },
      applyPlayerSnapshot() {},
    },
    UI: {
      buildInv() {},
      update() {},
      log() {},
      notify() {},
    },
    Sound: { play() {} },
    setInterval,
    clearInterval,
  });
  const GameHub = runScript('public/js/hub.js', sandbox, 'GameHub');

  GameHub._mailItems = [{
    id: 'mail_xss',
    title: '<img src=x onerror=alert(1)>',
    body: '<script>evil()</script>',
    sourceType: 'SYSTEM',
    attachments: { xu: 100, linhThach: 5 },
    createdAt: '2026-11-12T00:00:00.000Z',
  }];
  GameHub._unclaimedMailCount = 1;
  GameHub.renderMail();

  const mailListText = collectText(doc.getElementById('mail-list'));
  assert.ok(mailListText.includes('<img src=x onerror=alert(1)>'));
  assert.ok(mailListText.includes('<script>evil()</script>'));

  await GameHub.loadRetention();
  assert.equal(doc.getElementById('hub-badge').hidden, false);
  assert.equal(doc.getElementById('checkin-claim-btn').disabled, false);

  await GameHub.claimCheckin();
  const postCalls = netCalls.filter((c) => c.method === 'POST');
  assert.equal(postCalls.length, 1);
  assert.equal(postCalls[0].path, '/api/retention/checkin/claim');
  assert.equal(doc.getElementById('hub-badge').hidden, true);
  assert.equal(doc.getElementById('checkin-claim-btn').disabled, true);

  // Stale loadLedger response does not override newer filter selection
  let resolveSlowLedger;
  const origGet = sandbox.Net.get;
  sandbox.Net.get = (pathUrl) => {
    netCalls.push({ method: 'GET', path: pathUrl });
    if (pathUrl.includes('currency=XU')) {
      return new Promise((resolve) => { resolveSlowLedger = resolve; });
    }
    if (pathUrl.includes('currency=LINH_THACH')) {
      return Promise.resolve({
        ok: true,
        items: [{ id: 'lt_1', reason: 'BUY_ITEM', currencyType: 'LINH_THACH', amount: -10, balanceAfter: 10 }],
        wallet: { xu: 100, linhThach: 10 },
      });
    }
    return origGet(pathUrl);
  };
  const slowLoad = GameHub.loadLedger(true, 'XU');
  const fastLoad = GameHub.loadLedger(true, 'LINH_THACH');
  await fastLoad;
  resolveSlowLedger({
    ok: true,
    items: [{ id: 'xu_stale', reason: 'BUY_ITEM', currencyType: 'XU', amount: -5, balanceAfter: 95 }],
    wallet: { xu: 95, linhThach: 20 },
  });
  await slowLoad;
  assert.equal(GameHub._ledgerItems.length, 1);
  assert.equal(GameHub._ledgerItems[0].id, 'lt_1');

  // Switching tab clears stale view state cleanly
  sandbox.Net.get = origGet;
  await GameHub.switchTab('ledger');
  assert.equal(GameHub._activeTab, 'ledger');
});

test('Input blocks gameplay hotkeys while Hub/Mail modals are open and handles Escape cleanly', () => {
  const windowListeners = new Map();
  const doc = createFakeDocument([
    'hub-modal', 'mail-modal', 'shop-modal', 'dialog-modal',
    'kpah-menu-modal', 'continent-modal', 'game-canvas', 'chat-inp', 'canvas-area',
  ]);
  doc.activeElement = null;
  doc.getElementById('canvas-area').clientWidth = 800;
  doc.getElementById('canvas-area').clientHeight = 600;
  for (const id of ['game-canvas', 'chat-inp']) {
    doc.getElementById(id).addEventListener = () => {};
  }
  const skillCalls = [];
  let hubClosed = 0;
  const sandbox = vm.createContext({
    document: doc,
    window: { addEventListener(ev, fn) { windowListeners.set(ev, fn); } },
    canvas: { width: 800, height: 600 },
    ctx: { imageSmoothingEnabled: true },
    cW: 800,
    cH: 600,
    S: { player: { px: 10, py: 10, isMoving: false }, monsters: [], npcs: [] },
    GameHub: {
      isMailOpen: () => doc.getElementById('mail-modal').style.display === 'flex',
      isHubOpen: () => doc.getElementById('hub-modal').style.display === 'flex',
      closeMail() { doc.getElementById('mail-modal').style.display = 'none'; hubClosed += 1; },
      closeHub() { doc.getElementById('hub-modal').style.display = 'none'; hubClosed += 1; },
      closeAll() {},
    },
    SkillSystem: { useSkill(idx) { skillCalls.push(idx); } },
    World: { clearPendingNpcInteraction() {}, cancelPlayerMove() {}, checkNpcInteract() { skillCalls.push('F'); } },
    QuestUI: { toggle() { skillCalls.push('Q'); }, close() {} },
    Shop: { close() {} },
    DialogUI: { close() {} },
    UI: { toggleKpahMenu() { skillCalls.push('B'); }, toggleHudSettings() {}, updateTargetHud() {} },
    Net: { emitMove() {}, sendChat() {} },
  });
  const Input = runScript('public/js/input.js', sandbox, 'Input');
  Input.init();
  const keydown = windowListeners.get('keydown');
  const mkEvent = (code, key) => ({ code, key, repeat: false, preventDefault() {} });

  doc.getElementById('hub-modal').style.display = 'flex';
  keydown(mkEvent('Digit1', '1'));
  keydown(mkEvent('KeyQ', 'q'));
  keydown(mkEvent('KeyW', 'w'));
  assert.equal(skillCalls.length, 0);
  assert.equal(Boolean(Input.keys.KeyW), false);

  keydown(mkEvent('Escape', 'Escape'));
  assert.equal(doc.getElementById('hub-modal').style.display, 'none');
  assert.ok(hubClosed >= 1);

  keydown(mkEvent('Digit1', '1'));
  assert.deepEqual(skillCalls, [0]);
});

test('Enter opens chat bar, Escape toggles settings when idle, and wheel zooms game canvas', () => {
  const windowListeners = new Map();
  const canvasListeners = new Map();
  const chatListeners = new Map();
  const doc = createFakeDocument([
    'hub-modal', 'mail-modal', 'shop-modal', 'dialog-modal',
    'kpah-menu-modal', 'continent-modal', 'game-canvas', 'chat-bar', 'chat-inp', 'canvas-area', 'kpah-chat-log',
  ]);
  doc.activeElement = null;
  doc.querySelector = () => null;
  const chatBar = doc.getElementById('chat-bar');
  const chatInp = doc.getElementById('chat-inp');
  chatBar.style.display = 'none';
  chatInp.value = '';
  chatInp.focus = () => { doc.activeElement = chatInp; };
  chatInp.blur = () => { if (doc.activeElement === chatInp) doc.activeElement = null; };
  chatInp.addEventListener = (ev, fn) => chatListeners.set(ev, fn);
  Object.defineProperty(chatInp, 'offsetParent', { get: () => (chatBar.style.display === 'flex' ? {} : null) });
  doc.getElementById('game-canvas').addEventListener = (ev, fn) => canvasListeners.set(ev, fn);
  const events = [];
  const zoomSteps = [];
  let settingsOpen = false;
  const sandbox = vm.createContext({
    document: doc,
    window: { addEventListener(ev, fn) { windowListeners.set(ev, fn); } },
    canvas: { width: 1280, height: 720 },
    ctx: { imageSmoothingEnabled: true },
    cW: 1280,
    cH: 720,
    S: { player: { px: 10, py: 10, isMoving: false }, monsters: [], npcs: [] },
    GameHub: { isMailOpen: () => false, isHubOpen: () => false, closeMail() {}, closeHub() {}, closeAll() {} },
    SkillSystem: { useSkill() {} },
    World: { clearPendingNpcInteraction() {}, cancelPlayerMove() {}, checkNpcInteract() {} },
    QuestUI: { toggle() {}, close() {} },
    Shop: { close() {} },
    DialogUI: { close() {} },
    Render: { adjustCameraZoom(step) { zoomSteps.push(step); } },
    UI: {
      toggleKpahMenu() {},
      updateTargetHud() {},
      applyHudScale() {},
      toggleChat(force) {
        const next = typeof force === 'boolean' ? force : chatBar.style.display !== 'flex';
        chatBar.style.display = next ? 'flex' : 'none';
        if (next) chatInp.focus();
        else chatInp.blur();
        events.push(`chat:${next}`);
        return next;
      },
      toggleHudSettings(force) {
        settingsOpen = typeof force === 'boolean' ? force : !settingsOpen;
        events.push(`settings:${settingsOpen}`);
        return settingsOpen;
      },
    },
    Net: { emitMove() {}, sendChat() { events.push(`send:${chatInp.value}`); } },
  });
  const Input = runScript('public/js/input.js', sandbox, 'Input');
  Input.init();
  const keydown = windowListeners.get('keydown');
  const mkEvent = (code, key) => ({ code, key, repeat: false, preventDefault() {}, stopPropagation() {} });

  // Enter opens chat bar and focuses input
  keydown(mkEvent('Enter', 'Enter'));
  assert.equal(chatBar.style.display, 'flex');
  assert.equal(doc.activeElement, chatInp);

  // Escape inside chat input closes chat without toggling settings
  chatListeners.get('keydown')({ ...mkEvent('Escape', 'Escape'), currentTarget: chatInp });
  assert.equal(chatBar.style.display, 'none');
  assert.equal(settingsOpen, false);

  // Enter opens chat, typing + Enter sends and closes chat bar
  keydown(mkEvent('Enter', 'Enter'));
  chatInp.value = 'Xin chào';
  chatListeners.get('keydown')({ ...mkEvent('Enter', 'Enter'), currentTarget: chatInp });
  assert.equal(chatBar.style.display, 'none');
  assert.ok(events.includes('send:Xin chào'));

  // Escape with no modal toggles settings open then closed
  keydown(mkEvent('Escape', 'Escape'));
  assert.equal(settingsOpen, true);
  keydown(mkEvent('Escape', 'Escape'));
  assert.equal(settingsOpen, false);

  // Mouse wheel zooms in/out and ignores wheel when modal is open
  const wheel = canvasListeners.get('wheel');
  wheel({ deltaY: -120, preventDefault() {} });
  wheel({ deltaY: 120, preventDefault() {} });
  assert.deepEqual(zoomSteps, [1, -1]);
  doc.getElementById('hub-modal').style.display = 'flex';
  sandbox.GameHub.isHubOpen = () => true;
  wheel({ deltaY: -120, preventDefault() {} });
  assert.deepEqual(zoomSteps, [1, -1]);
});

test('Render camera zoom clamps cleanly and UI auto HUD scale adapts across viewports', () => {
  const renderSandbox = vm.createContext({
    CFG: { DS: 3 },
    cW: 1280,
    cH: 720,
    localStorage: { getItem: () => null, setItem() {} },
    document: { getElementById: () => null },
  });
  const Render = runScript('public/js/render.js', renderSandbox, 'Render');
  assert.equal(Render.displayScale(), 3);
  assert.equal(Render.setCameraZoom(0.1), 0.6);
  assert.equal(Render.displayScale(), 1.8);
  assert.equal(Render.setCameraZoom(9), 2.0);
  assert.equal(Render.displayScale(), 6);
  assert.equal(Render.resetCameraZoom(), 1);
  assert.equal(Render.displayScale(), 3);

  const uiSandbox = vm.createContext({
    document: { getElementById: () => null },
    window: { innerWidth: 1920, innerHeight: 1080 },
    localStorage: { getItem: () => null, setItem() {} },
    S: { player: null },
    CFG: {},
  });
  const UI = runScript('public/js/ui.js', uiSandbox, 'UI');
  assert.equal(UI.computeAutoHudScale(390, 844), 1);
  assert.ok(UI.computeAutoHudScale(1024, 640) < 0.85, 'compact laptop should shrink HUD');
  assert.equal(UI.computeAutoHudScale(1440, 860), 1);
  assert.ok(UI.computeAutoHudScale(1920, 1080) > 1.1, 'large 1080p monitor should scale HUD up');
  assert.ok(UI.computeAutoHudScale(2560, 1440) > UI.computeAutoHudScale(1920, 1080));
});

test('Demo sessions are never persisted and tryAutoLogin rejects demo accounts', async () => {
  const storage = new Map();
  const fakeSessionStorage = {
    getItem: (k) => (storage.has(k) ? storage.get(k) : null),
    setItem: (k, v) => storage.set(k, String(v)),
    removeItem: (k) => storage.delete(k),
  };
  const netSandbox = vm.createContext({
    sessionStorage: fakeSessionStorage,
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    AutoLoot: { isEnabled: () => true },
    API: { BASE: 'http://localhost:3800', PATHS: {} },
    S: { session: {}, player: null, inventory: [] },
    window: { addEventListener() {} },
    document: { getElementById: () => null },
    console,
  });
  const Net = runScript('public/js/net.js', netSandbox, 'Net');
  Net.setSession({ accessToken: 'tok_demo', refreshToken: 'ref_demo' }, { persist: false });
  assert.equal(storage.has('tu_tien_token'), false);
  assert.equal(storage.has('tu_tien_refresh_token'), false);
  Net.setSession({ accessToken: 'tok_real', refreshToken: 'ref_real' }, { persist: true });
  assert.equal(storage.get('tu_tien_token'), 'tok_real');

  let cleared = 0;
  const authSandbox = vm.createContext({
    authToken: 'tok_demo',
    sessionStorage: fakeSessionStorage,
    document: { getElementById: () => ({ textContent: '', classList: { add() {}, remove() {} } }) },
    API: { PATHS: { auth: { me: '/api/auth/me', demo: '/api/auth/demo' } } },
    S: { session: { user: null } },
    Net: {
      async get() { return { user: { id: 'u1', username: 'demo_12345' } }; },
      clearSession() { cleared += 1; },
    },
    UI: { notify() {} },
  });
  const Auth = runScript('public/js/auth.js', authSandbox, 'Auth');
  const resumed = await Auth.tryAutoLogin();
  assert.equal(resumed, false);
  assert.equal(cleared, 1);
});

test('Net syncs player preferences via BE socket and applies server preferences cleanly', async () => {
  const storage = new Map();
  const sent = [];
  let appliedZoom = null;
  let appliedHudScale = null;
  let appliedCompact = null;
  let appliedAutoHeal = null;
  let timerFn = null;
  const fakeSessionStorage = {
    getItem: (k) => (storage.has(k) ? storage.get(k) : null),
    setItem: (k, v) => storage.set(k, String(v)),
    removeItem: (k) => storage.delete(k),
  };
  const netSandbox = vm.createContext({
    sessionStorage: fakeSessionStorage,
    AutoLoot: {
      _enabled: true,
      isEnabled() { return this._enabled; },
      setEnabled(v) { this._enabled = Boolean(v); return this._enabled; },
    },
    Inventory: {
      setAutoHealEnabled(v) { appliedAutoHeal = Boolean(v); return appliedAutoHeal; },
    },
    VisualEffects: {
      _enabled: true,
      setPersistentEffectsEnabled(v) { this._enabled = Boolean(v); return this._enabled; },
    },
    Sound: {
      _sfx: false,
      _bgm: false,
      setMuted({ sfxMuted, bgmMuted }) {
        if (typeof sfxMuted === 'boolean') this._sfx = sfxMuted;
        if (typeof bgmMuted === 'boolean') this._bgm = bgmMuted;
      },
      isSfxMuted() { return this._sfx; },
      isBgmMuted() { return this._bgm; },
    },
    Render: { setCameraZoom(v) { appliedZoom = v; } },
    UI: {
      updateAutoLootToggle() {},
      updateBuffEffectsToggle() {},
      updateSoundToggle() {},
      applyHudScale(v) { appliedHudScale = v; },
      setHudLayout(v) { appliedCompact = v; },
    },
    API: { BASE: 'http://localhost:3800', PATHS: { player: { preferences: '/api/player/preferences' } } },
    S: { session: {}, player: null, inventory: [] },
    window: { addEventListener() {} },
    document: { getElementById: () => null },
    setTimeout(fn) { timerFn = fn; return 1; },
    clearTimeout() {},
    console,
  });
  const Net = runScript('public/js/net.js', netSandbox, 'Net');
  netSandbox.__setConnected = vm.runInContext('((v) => { socket = v ? { connected: true } : null; })', netSandbox);
  netSandbox.__setConnected(true);
  Net.command = async (type, payload) => { sent.push({ type, payload }); return { ok: true }; };

  Net.applyPreferencesFromServer({
    autoLoot: false,
    autoHeal: false,
    cameraZoom: 1.48,
    hudScale: 'large',
    hudCompact: true,
    sfxMuted: true,
  });
  assert.equal(netSandbox.AutoLoot.isEnabled(), false);
  assert.equal(appliedAutoHeal, false);
  assert.equal(appliedZoom, 1.48);
  assert.equal(appliedHudScale, 'large');
  assert.equal(appliedCompact, true);
  assert.equal(netSandbox.Sound.isSfxMuted(), true);

  Net.syncPreferences({ cameraZoom: 1.24 });
  Net.syncPreferences({ hudScale: 'small' });
  assert.ok(typeof timerFn === 'function');
  timerFn();
  assert.equal(sent.length, 1);
  assert.equal(sent[0].type, 'player.preferences');
  assert.deepEqual({ ...sent[0].payload }, { cameraZoom: 1.24, hudScale: 'small' });
});

test('GameHub leaderboard renders rankings and UI.whisperTarget opens whisper chat', async () => {
  const doc = createFakeDocument([
    'leaderboard-list', 'leaderboard-my-rank', 'hub-modal', 'chat-bar', 'chat-inp', 'kpah-chat-log', 'log-area',
  ]);
  const calls = [];
  const sandbox = vm.createContext({
    document: doc,
    authToken: 'tok_user',
    S: { player: { linhThach: 10, name: 'Me' } },
    API: { PATHS: { player: { leaderboard: '/api/player/leaderboard' } } },
    Net: {
      async get(path) {
        calls.push(path);
        return {
          ok: true,
          by: 'power',
          myRank: 11,
          myPowerRank: 11,
          myTitle: 'Ngụy Đế',
          myEntry: { tenCanhGioi: 'Khí Động' },
          entries: [
            { rank: 1, name: 'TopOne', tenCanhGioi: 'Ly Hợp', realmStage: 2, profession: 'MAGE', rootName: 'Hỏa', combatPower: 5200, tuVi: 900, imperialTitle: 'Đại Đế', isMe: false },
            { rank: 11, name: 'Me', tenCanhGioi: 'Khí Động', realmStage: 1, profession: 'MELEE', rootName: 'Kim', combatPower: 1200, tuVi: 250, imperialTitle: 'Ngụy Đế', isMe: true },
          ],
        };
      },
    },
    UI: {
      notify() {},
      update() {},
      whisperTarget(name) { calls.push(`whisper:${name}`); },
    },
  });
  const GameHub = runScript('public/js/hub.js', sandbox, 'GameHub');
  await GameHub.loadLeaderboard();
  assert.ok(calls.includes('/api/player/leaderboard?limit=20&by=realm'));
  await GameHub.loadLeaderboard('power');
  assert.ok(calls.includes('/api/player/leaderboard?limit=20&by=power'));
  assert.match(doc.getElementById('leaderboard-my-rank').textContent, /Chiến Lực.*#11.*Ngụy Đế/);
  assert.equal(doc.getElementById('leaderboard-list').children.length, 2);
  assert.equal(sandbox.S.player.imperialTitle, 'Ngụy Đế');

  sandbox.Net.get = async () => ({
    ok: true,
    by: 'realm',
    myRank: 15,
    myPowerRank: 15,
    myTitle: null,
    myEntry: { tenCanhGioi: 'Khí Động' },
    entries: [
      { rank: 15, name: 'Me', tenCanhGioi: 'Khí Động', realmStage: 1, profession: 'MELEE', rootName: 'Kim', combatPower: 1200, tuVi: 250, imperialTitle: null, isMe: true },
    ],
  });
  await GameHub.loadLeaderboard('realm');
  assert.equal(sandbox.S.player.imperialTitle, null);
  assert.match(doc.getElementById('leaderboard-my-rank').textContent, /Chưa đạt Đế Cảnh/);
});

test('GameHub challengeThrone claims Top 10 seat and prompts custom Phong Hào Đại Đế', async () => {
  const doc = createFakeDocument(['leaderboard-list', 'leaderboard-my-rank', 'leaderboard-edit-title-btn']);
  const openedModals = [];
  const notifications = [];
  const commands = [];
  const sandbox = vm.createContext({
    document: doc,
    authToken: 'tok_real',
    socket: { connected: true },
    S: { player: { linhThach: 0, name: 'Challenger11', realmCode: 'DAI_DE', throneSeat: null, imperialTitle: 'Ngụy Đế' } },
    Auth: { isDemoAccount: () => false },
    API: { PATHS: { player: { leaderboard: '/api/player/leaderboard', challengeThrone: '/api/player/leaderboard/challenge' } } },
    Net: {
      async command(type, payload) {
        commands.push({ type, payload });
        return {
          ok: true,
          result: {
            won: true,
            claimedSeat: 10,
            powerRank: 10,
            imperialTitle: 'Đại Đế',
            loserName: 'DeTen',
            summary: 'Chiến thắng DeTen!',
          },
        };
      },
      async get() {
        return {
          ok: true,
          by: 'realm',
          myRank: 10,
          myPowerRank: 10,
          myThroneSeat: 10,
          myTitle: 'Đại Đế',
          entries: [
            { rank: 10, throneSeat: 10, name: 'Challenger11', tenCanhGioi: 'Đại Đế', realmStage: 1, profession: 'MELEE', rootName: 'Lôi', combatPower: 3000, tuVi: 500, imperialTitle: 'Đại Đế', isMe: true },
          ],
        };
      },
    },
    UI: {
      notify(msg, kind) { notifications.push({ msg, kind }); },
      update() {},
      openImperialTitleModal(opts) { openedModals.push(opts); },
    },
    Sound: { play() {} },
  });
  const GameHub = runScript('public/js/hub.js', sandbox, 'GameHub');
  await GameHub.challengeThrone(10);
  assert.equal(commands[0].type, 'imperial.challenge');
  assert.equal(commands[0].payload.seat, 10);
  assert.equal(sandbox.S.player.throneSeat, 10);
  assert.equal(openedModals.length, 1);
  assert.equal(openedModals[0].seat, 10);
  assert.equal(doc.getElementById('leaderboard-edit-title-btn').hidden, false);
});
