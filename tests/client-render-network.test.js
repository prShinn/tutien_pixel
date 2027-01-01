"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { pathToFileURL } = require("node:url");

const root = path.join(__dirname, "..");
const coreDirectory = path.join(root, "public", "js", "core");
const networkSource = fs.readFileSync(path.join(root, "public", "js", "net.js"), "utf8");

function networkHarness({ fetchImpl, session = {}, globals = {} }) {
  const values = new Map(Object.entries(session));
  const sessionStorage = {
    getItem(key) { return values.get(key) ?? null; },
    setItem(key, value) { values.set(key, String(value)); },
    removeItem(key) { values.delete(key); },
  };
  const context = vm.createContext({
    sessionStorage,
    fetch: fetchImpl,
    setTimeout,
    clearTimeout,
    performance,
    Headers,
    Response,
    crypto: { randomUUID: () => "request-id-0001" },
    AutoLoot: { isEnabled: () => false },
    API: {
      BASE: "http://be.test",
      SOCKET_URL: "http://be.test",
      AUTO_SAVE_MS: 30000,
      PATHS: { auth: { refresh: "/api/auth/refresh", logout: "/api/auth/logout", login: "/api/auth/login", register: "/api/auth/register", demo: "/api/auth/demo" }, player: { update: (id) => `/api/player/${id}` } },
    },
    S: { player: null, session: { user: null }, inventory: [] },
    UI: { buildInv() {}, update() {} },
    console,
    ...globals,
  });
  vm.runInContext(`${networkSource}\nglobalThis.__Net = Net;`, context, { filename: "net.js" });
  return { Net: context.__Net, values, state: context.S, context };
}

test("map_updated reloads the map silently and asks BE for the latest room snapshot", async () => {
  const handlers = new Map();
  const commands = [];
  const state = {
    player: { x: 2, y: 3, px: 80, py: 112, hp: 10, maxHp: 10, mp: 5, maxMp: 5 },
    session: { user: null },
    inventory: [],
    players: new Map(),
    mapCode: "field",
    mapVersion: 1,
    tiles: [[0]],
    monsters: [],
    groundItems: [],
  };
  const loaded = [];
  const socket = {
    id: "socket_self",
    connected: true,
    active: true,
    on(name, callback) { handlers.set(name, callback); },
    emit(name, envelope, callback) {
      if (name !== "game_command") return;
      commands.push(envelope.type);
      Promise.resolve(handlers.get("world_init")({
        mapCode: "field",
        player: { id: "player_1", x: 2, y: 3, mapCode: "field", inventory: [] },
        players: [],
        monsters: [{ id: "wolf_live", x: 4, y: 5, hp: 72, maxHp: 100, name: "Updated wolf" }],
        groundItems: [{ id: "loot_live" }],
      })).then(() => callback({ ok: true }));
    },
  };
  const { Net } = networkHarness({
    session: { tu_tien_token: "access-token" },
    fetchImpl: async () => new Response(JSON.stringify({ code: "field", version: 2, w: 1, h: 1, jsonMap: [[0]] }), {
      status: 200,
      headers: { "content-type": "application/json" },
    }),
    globals: {
      S: state,
      Combat: { updatePkButton() {} },
      API: {
        BASE: "http://be.test",
        SOCKET_URL: "http://be.test",
        AUTO_SAVE_MS: 30000,
        PATHS: {
          auth: { refresh: "/api/auth/refresh", logout: "/api/auth/logout", login: "/api/auth/login", register: "/api/auth/register", demo: "/api/auth/demo" },
          player: { update: (id) => `/api/player/${id}` },
          worlds: { byCode: (code) => `/api/worlds/by-code?code=${encodeURIComponent(code)}` },
        },
      },
      io: () => socket,
      World: {
        loadMap(map, x, y, options) {
          loaded.push({ map, x, y, options });
          state.mapCode = map.code;
          state.mapVersion = map.version;
          state.tiles = map.jsonMap;
          state.players.clear();
        },
      },
      normalizeWorldDto: (map) => map,
      CFG: { TS: 32 },
      Monster: { make: (data, x, y, id) => ({ ...data, id, px: x * 32 + 16, py: y * 32 + 16 }) },
      UI: { buildInv() {}, update() {}, hideLoading() {}, log() {} },
    },
  });

  Net.connectSocket();
  await handlers.get("map_updated")({ mapCode: "field", version: 2, monsters: [{ id: "stale_snapshot" }], groundItems: [] });

  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].options.silent, true);
  assert.deepEqual(commands, ["world.resync"]);
  assert.equal(state.monsters[0].id, "wolf_live");
  assert.equal(state.groundItems[0].id, "loot_live");
  assert.equal(Net._movementReady, true);
});

test("fixed-step clock gives the same 60 gameplay ticks at 240Hz and 20FPS", async () => {
  const { createFixedStepClock } = await import(pathToFileURL(path.join(coreDirectory, "fixed-step.mjs")).href);
  for (const frameInterval of [1000 / 240, 50]) {
    const clock = createFixedStepClock();
    clock.reset(0);
    let updates = 0;
    for (let frame = 1; frame <= Math.round(1000 / frameInterval); frame += 1) {
      updates += clock.advance(frame * frameInterval).steps;
    }
    assert.equal(updates, 60);
  }
});

test("fixed-step clock caps catch-up after a long stalled frame", async () => {
  const { createFixedStepClock } = await import(pathToFileURL(path.join(coreDirectory, "fixed-step.mjs")).href);
  const clock = createFixedStepClock({ maxCatchUpSteps: 5 });
  clock.reset(0);
  const stalledFrame = clock.advance(1000);
  assert.equal(stalledFrame.frameDelta, 100);
  assert.equal(stalledFrame.steps, 5);
  assert.equal(stalledFrame.alpha, 0);
});

test("snapshot buffer interpolates delayed samples and snaps teleports", async () => {
  const { createSnapshotBuffer } = await import(pathToFileURL(path.join(coreDirectory, "snapshot-buffer.mjs")).href);
  const snapshots = createSnapshotBuffer({ delayMs: 100, maxSamples: 3, snapDistance: 48 });
  const entity = {};
  snapshots.reset(entity, 0, 0, 0);
  snapshots.push(entity, 10, 4, 50);
  snapshots.push(entity, 20, 8, 100);
  assert.deepEqual(snapshots.sample(entity, 75), { x: 15, y: 6 });
  assert.equal(entity._snapshots.length, 3);
  assert.equal(snapshots.push(entity, 25, 9, 90), false, "out-of-order packets must not rewind the buffer");
  snapshots.push(entity, 100, 100, 150);
  assert.deepEqual(entity._snapshots, [{ x: 100, y: 100, time: 150 }], "teleport should reset stale interpolation history");
  assert.deepEqual(snapshots.sample(entity, 200), { x: 100, y: 100 });
});

test("state bus publishes HUD events only when displayed values change", async () => {
  const { StateBus } = await import(pathToFileURL(path.join(coreDirectory, "state.mjs")).href);
  const vitals = [];
  const positions = [];
  const unsubscribeVitals = StateBus.on("player:vitals_changed", (value) => vitals.push(value));
  const unsubscribePosition = StateBus.on("player:position_changed", (value) => positions.push(value));
  const player = { hp: 50.4, maxHp: 100, mp: 20, maxMp: 40, tuViHienTai: 7, tuViLenCap: 100, xu: 12, x: 1.1, y: 2.8 };
  StateBus.publishPlayerVitals(player);
  StateBus.publishPlayerVitals({ ...player, hp: 50.9 });
  StateBus.publishPlayerVitals({ ...player, hp: 49.9 });
  StateBus.publishPlayerPosition(player, "test-map");
  StateBus.publishPlayerPosition({ ...player, x: 1.9 }, "test-map");
  StateBus.publishPlayerPosition({ ...player, x: 2.1 }, "test-map");
  unsubscribeVitals();
  unsubscribePosition();
  assert.equal(vitals.length, 2);
  assert.equal(vitals[1].hp, 49);
  assert.equal(positions.length, 2);
  assert.equal(positions[1].x, 2);
});

test("HUD consumes vitals events using cultivation field names", async () => {
  const { StateBus } = await import(pathToFileURL(path.join(coreDirectory, "state.mjs")).href);
  const uiSource = fs.readFileSync(path.join(root, "public", "js", "ui.js"), "utf8");
  const elements = new Map(["ui-hp", "b-hp", "ui-mp", "b-mp", "ui-tu", "b-tu", "ui-xu"].map((id) => [id, { style: {}, textContent: "" }]));
  const context = vm.createContext({
    StateBus,
    document: { getElementById(id) { return elements.get(id) || null; } },
  });
  vm.runInContext(`${uiSource}\nglobalThis.__UI = UI;`, context);
  StateBus.publishPlayerVitals({ hp: 40, maxHp: 100, mp: 10, maxMp: 50, tuViHienTai: 25, tuViLenCap: 200, xu: 1234 });
  assert.equal(elements.get("ui-hp").textContent, "40/100");
  assert.equal(elements.get("ui-mp").textContent, "10/50");
  assert.equal(elements.get("ui-tu").textContent, "25/200");
  assert.equal(elements.get("ui-xu").textContent.replace(/[.,]/g, ""), "1234");
});

test("renderer uses stable global Y order for drawable entities", () => {
  const renderSource = fs.readFileSync(path.join(root, "public", "js", "render.js"), "utf8");
  const context = vm.createContext({});
  vm.runInContext(`${renderSource}\nglobalThis.__Render = Render;`, context);
  const drawables = [
    { id: "near-player", y: 10, order: 4, sequence: 3 },
    { id: "loot", y: 5, order: 0, sequence: 0 },
    { id: "monster", y: 10, order: 2, sequence: 1 },
    { id: "npc", y: 10, order: 1, sequence: 2 },
  ];
  const sorted = context.__Render.sortDrawables(drawables);
  assert.deepEqual(Array.from(sorted, (entry) => entry.id), ["loot", "npc", "monster", "near-player"]);
});

test("renderer reduces pixel scale in a narrow viewport and restores it on desktop", () => {
  const renderSource = fs.readFileSync(path.join(root, "public", "js", "render.js"), "utf8");
  const context = vm.createContext({ CFG: { DS: 3 }, cW: 436, cH: 365 });
  vm.runInContext(`${renderSource}\nglobalThis.__Render = Render;`, context);

  assert.equal(context.__Render.displayScale(), 2, "small gameplay canvas should zoom out one pixel scale step");
  context.cW = 1280;
  context.cH = 720;
  assert.equal(context.__Render.displayScale(), 3, "large gameplay canvas should keep the designed 3x pixel scale");
  context.cW = 340;
  context.cH = 200;
  assert.equal(context.__Render.displayScale(), 1, "very small canvas should use the smallest crisp integer scale");
  context.cW = 1280;
  context.cH = 720;
  context.S = { mapW: 200, mapH: 140 };
  const smallMapScale = context.__Render.displayScale();
  context.S = { mapW: 600, mapH: 400 };
  const largeMapScale = context.__Render.displayScale();
  assert.equal(smallMapScale, 3);
  assert.equal(largeMapScale, 3, "maps of different sizes must share the same viewport displayScale");
});

test("offline world uses the edited monster catalog and honors exact configured pack counts", () => {
  const worldSource = fs.readFileSync(path.join(root, "public", "js", "world.js"), "utf8");
  const overlay = { textContent: "", classList: { add() {}, remove() {} } };
  const CFG = { TS: 1, MON_AGGRO: 40, MON_LEASH: 72, MONSTERS: [
    { id: "WOLF_A", code: "WOLF_A", name: "Lang đã sửa", hp: 80, maxHp: 100, img: "edited.png", atk: 14, def: 3, speed: 1.2 },
  ] };
  const S = { player: { x: 5, y: 5, px: 5, py: 5 }, players: new Map() };
  const context = vm.createContext({
    CFG,
    S,
    Render: { buildTerrainCache() {} },
    Monster: { make(data, x, y, id) { return { ...data, id, x, y }; } },
    UI: { log() {} },
    document: { getElementById: () => overlay },
    setTimeout() {},
    console,
  });
  vm.runInContext(`${worldSource}\nglobalThis.__World = World;`, context, { filename: "world.js" });
  const tiles = Array.from({ length: 20 }, () => Array(20).fill(0));
  const layers = { ground: tiles, objects: tiles.map((row) => row.map(() => -1)), elevation: tiles.map((row) => row.map(() => 0)) };
  const map = {
    code: "test_field", name: "Test field", w: 20, h: 20, spawnX: 5, spawnY: 5,
    jsonMap: tiles, layers,
    monsters: [{ id: "WOLF_A", code: "WOLF_A", name: "Lang cũ", hp: 10, maxHp: 10, img: "old.png" }],
    monsterSpawns: [{ packId: "WOLVES", templateId: "WOLF_A", centerX: 10, centerY: 10, count: 2, radius: 4 }],
    rules: { monsterPacksOnly: true },
    npcs: [{ id: "visible", name: "Hiện", x: 4, y: 4 }, { id: "hidden", name: "Ẩn", x: 5, y: 4, enabled: false }],
  };

  context.__World.loadMap(map);
  assert.equal(S.monsters.length, 2, "configured count should match the pack exactly");
  assert.ok(S.monsters.every((monster) => monster.name === "Lang đã sửa" && monster.img === "edited.png"));
  assert.deepEqual(S.npcs.map((npc) => npc.id), ["visible"]);

  context.__World.loadMap({ ...map, monsterSpawns: [] });
  assert.equal(S.monsters.length, 0, "an explicit empty pack list must not fall back to map templates");
});

test("walk sprite frame and body step phase advance together from traveled distance", () => {
  const renderSource = fs.readFileSync(path.join(root, "public", "js", "render.js"), "utf8");
  const context = vm.createContext({});
  vm.runInContext(`${renderSource}\nglobalThis.__Render = Render;`, context);
  const actor = { walkDistance: 0 };
  const step = context.__Render.walkFrameDistance;

  assert.equal(context.__Render.walkFrame(actor), 0);
  assert.equal(context.__Render.walkPhase(actor), 0);
  actor.walkDistance = step;
  assert.equal(context.__Render.walkFrame(actor), 1);
  assert.equal(context.__Render.walkPhase(actor), Math.PI / 2);
  actor.walkDistance = step * 4;
  assert.equal(context.__Render.walkFrame(actor), 0);
  assert.equal(context.__Render.walkPhase(actor), 0);
});

test("terrain renderer loads the 47-mask sprite atlas and rasterizes 8px ground cells", async () => {
  const renderSource = fs.readFileSync(path.join(root, "public", "js", "render.js"), "utf8");
  const atlasSource = fs.readFileSync(path.join(root, "public", "assets", "tilesets", "temperate-47.svg"), "utf8");
  assert.match(atlasSource, /width="1504" height="40"/);
  assert.equal((atlasSource.match(/<g transform=/g) || []).length, 47 * 4 * 5);

  const draws = [];
  function makeCanvas() {
    const canvas = { width: 0, height: 0 };
    canvas.getContext = () => ({
      imageSmoothingEnabled: true,
      clearRect() {},
      drawImage(...args) { draws.push(args); },
      createImageData(width, height) { return { data: new Uint8ClampedArray(width * height * 4) }; },
      putImageData() {},
    });
    return canvas;
  }
  class FakeImage {
    constructor() { this.naturalWidth = 1504; this.naturalHeight = 40; }
    set src(value) {
      this.url = value;
      setTimeout(() => this.onload?.(), 0);
    }
  }
  const context = vm.createContext({
    Image: FakeImage,
    S: { tiles: Array.from({ length: 8 }, () => Array(8).fill(0)), mapW: 8, mapH: 8 },
    document: { createElement: () => makeCanvas() },
  });
  vm.runInContext(`${renderSource}\nglobalThis.__Render = Render;`, context, { filename: "render.js" });
  context.__Render.buildTerrainCache();
  await new Promise((resolve) => setTimeout(resolve, 0));

  const atlasDraw = draws.find(([source]) => source instanceof FakeImage);
  assert.ok(atlasDraw, "the loaded sprite atlas should be used to build the terrain cache");
  assert.equal(atlasDraw[1] % 8, 0, "source X must begin on an 8px sprite boundary");
  assert.ok(atlasDraw[1] >= 0 && atlasDraw[1] < 32, "the grass mask must select one of four variants");
  assert.equal(atlasDraw[2], 0, "grass is the first atlas row");
  assert.deepEqual(Array.from(atlasDraw.slice(3)), [8, 8, 0, 0, 8, 8]);
});

test("water tiles render pixel-exact 1x1 and FE collides aligns with BE floor(x,y)", async () => {
  const renderSource = fs.readFileSync(path.join(root, "public", "js", "render.js"), "utf8");
  const worldSource = fs.readFileSync(path.join(root, "public", "js", "world.js"), "utf8");
  const w = 16, h = 8;
  const tiles = Array.from({ length: h }, () => Array(w).fill(0));
  // Left 8x8 cell: mostly grass with a narrow diagonal water channel.
  tiles[2][2] = 2; tiles[2][3] = 2; tiles[3][3] = 2; tiles[3][4] = 2;
  // Right 8x8 cell: mostly water with a walkable dry corner at (8,0) and (9,0).
  for (let y = 0; y < h; y += 1) {
    for (let x = 8; x < w; x += 1) {
      tiles[y][x] = (x <= 9 && y === 0) ? 0 : 2;
    }
  }
  const atlasDraws = [];
  const imageDatas = [];
  function makeCanvas() {
    const canvas = { width: 0, height: 0 };
    canvas.getContext = () => ({
      imageSmoothingEnabled: true,
      clearRect() {},
      drawImage(...args) {
        if (args[0] instanceof FakeImage) atlasDraws.push(args);
      },
      createImageData(width, height) { return { data: new Uint8ClampedArray(width * height * 4) }; },
      putImageData(img) { imageDatas.push(img); },
    });
    return canvas;
  }
  class FakeImage {
    constructor() { this.naturalWidth = 1504; this.naturalHeight = 40; }
    set src(value) { this.url = value; setTimeout(() => this.onload?.(), 0); }
  }
  const rCtx = vm.createContext({
    Image: FakeImage,
    S: { tiles, mapW: w, mapH: h },
    document: { createElement: () => makeCanvas() },
  });
  vm.runInContext(`${renderSource}\nglobalThis.__Render = Render;`, rCtx, { filename: "render.js" });
  rCtx.__Render.buildTerrainCache();
  await new Promise((resolve) => setTimeout(resolve, 0));

  // Neither mixed 8x8 cell should select the water atlas row (sourceY = 16).
  assert.ok(atlasDraws.every((d) => d[2] !== 16), "mixed 8x8 cells must not paint walkable land using the water atlas row");
  const waterOverlay = imageDatas[imageDatas.length - 1];
  const pxAt = (x, y) => {
    const i = (y * w + x) * 4;
    return [waterOverlay.data[i], waterOverlay.data[i + 1], waterOverlay.data[i + 2], waterOverlay.data[i + 3]];
  };
  for (const [wx, wy] of [[2, 2], [3, 2], [3, 3], [4, 3], [10, 4]]) {
    const [r, g, b, a] = pxAt(wx, wy);
    assert.equal(a, 255, `water tile (${wx},${wy}) must be opaque`);
    assert.ok(b > r && b > g, `water tile (${wx},${wy}) must be blue, got (${r},${g},${b})`);
  }
  // Adjacent grass tile (2,3) gets the dry sandy bank rim, not water blue.
  const [br, bg, bb, ba] = pxAt(2, 3);
  assert.equal(ba, 210, `adjacent grass bank (2,3) should get sandy rim alpha 210, got ${ba}`);
  assert.ok(br > bb, `adjacent grass bank (2,3) must not be painted blue, got (${br},${bg},${bb})`);
  // Walkable tile inside the mostly-water cell must NOT be painted blue.
  const [lr, lg, lb] = pxAt(8, 0);
  assert.ok(!(lb > lr && lb > lg && lb > 100), `walkable bank (8,0) must not be painted water blue, got (${lr},${lg},${lb})`);

  // FE World.collides uses the established tile-center (x + 0.5, y + 0.5) convention.
  const wTiles = Array.from({ length: 12 }, () => Array(12).fill(0));
  wTiles[5][9] = 2;
  const wCtx = vm.createContext({
    CFG: { PLAYER_COLLISION_RADIUS: 0.45 },
    S: { tiles: wTiles, mapW: 12, mapH: 12 },
  });
  vm.runInContext(`${worldSource}\nglobalThis.__World = World;`, wCtx, { filename: "world.js" });
  assert.equal(wCtx.__World.collides(9, 5), true, "center of water tile (9,5) must be solid");
  assert.equal(wCtx.__World.collides(10, 5), false, "adjacent walkable tile (10,5) must remain walkable");
  assert.equal(wCtx.__World.collides(8, 5), false, "adjacent walkable tile (8,5) must remain walkable");
});

test("expired access token refreshes once then retries the original request", async () => {
  const calls = [];
  const fetchImpl = async (url, options = {}) => {
    calls.push({ url, authorization: new Headers(options.headers || {}).get("Authorization") });
    if (url.endsWith("/api/player/state") && calls.filter((call) => call.url.endsWith("/api/player/state")).length === 1) {
      return new Response(JSON.stringify({ ok: false, error: "Token expired" }), { status: 401 });
    }
    if (url.endsWith("/api/auth/refresh")) {
      return new Response(JSON.stringify({ token: "access-new", accessToken: "access-new", refreshToken: "refresh-new" }), { status: 200 });
    }
    return new Response(JSON.stringify({ id: "player-1" }), { status: 200 });
  };
  const { Net, values } = networkHarness({ fetchImpl, session: { tu_tien_token: "access-old", tu_tien_refresh_token: "refresh-old" } });

  const result = await Net.get("/api/player/state");

  assert.equal(result.id, "player-1");
  assert.deepEqual(calls.map((call) => call.url.split("/").slice(-2).join("/")), ["player/state", "auth/refresh", "player/state"]);
  assert.equal(calls[2].authorization, "Bearer access-new");
  assert.equal(values.get("tu_tien_refresh_token"), "refresh-new");
});

test("a failed mutation retry reuses requestId and live autosave never writes snapshots", async () => {
  const requestIds = [];
  const failedNetwork = async (_url, options = {}) => {
    if (options.body) requestIds.push(JSON.parse(options.body).requestId);
    throw new TypeError("network offline");
  };
  const firstSession = networkHarness({ fetchImpl: failedNetwork, session: { tu_tien_token: "access-token" } });

  const failed = await firstSession.Net.mutate("POST", "/api/player/shop/buy", { itemCode: "stone", quantity: 1 });
  assert.equal(failed.code, "NETWORK_ERROR");

  let attempts = 0;
  const retrySession = networkHarness({ fetchImpl: async (_url, options = {}) => {
    requestIds.push(JSON.parse(options.body).requestId);
    attempts += 1;
    return new Response(JSON.stringify({ ok: true, player: { id: "player-1" } }), { status: 200 });
  }, session: Object.fromEntries(firstSession.values) });
  const { Net, state } = retrySession;
  const result = await Net.mutate("POST", "/api/player/shop/buy", { itemCode: "stone", quantity: 1 });
  assert.equal(result.ok, true);
  assert.equal(requestIds.length, 2);
  assert.equal(requestIds[0], requestIds[1]);

  state.player = { id: "player-1" };
  const beforeSave = attempts;
  const saved = await Net.saveNow({ type: "test" });
  assert.equal(saved.reason, "SERVER_AUTHORITATIVE_STATE");
  assert.equal(attempts, beforeSave);
});

test("applyPlayerSnapshot and player_state_update synchronize skills via SkillSystem", async () => {
  const handlers = new Map();
  const syncedPayloads = [];
  let renderCount = 0;
  const socket = {
    id: "socket_self",
    connected: true,
    active: true,
    on(name, callback) { handlers.set(name, callback); },
    emit() {},
  };
  const state = {
    player: { id: "p1", skills: [{ code: "OLD", cdLeft: 30 }] },
    session: { user: null },
    inventory: [],
    players: new Map(),
    monsters: [],
    groundItems: [],
  };
  const { Net } = networkHarness({
    session: { tu_tien_token: "access-token" },
    fetchImpl: async () => new Response(JSON.stringify({}), { status: 200 }),
    globals: {
      S: state,
      io: () => socket,
      UI: { buildInv() {}, update() {}, hideLoading() {}, log() {} },
      SkillSystem: {
        _book: { learnedSkills: [], equippedSkills: [], autoSkill: null },
        syncPlayerSkills(target, incoming) {
          syncedPayloads.push(incoming);
          target.autoSkill = incoming.autoSkill ?? null;
          target.skills = incoming.skills || [];
        },
        renderSkillBook() { renderCount += 1; },
      },
    },
  });

  Net.applyPlayerSnapshot({
    autoSkill: "CUNG_LIEN_CHAU",
    equippedSkills: ["KIM_KICH"],
    skills: [{ code: "CUNG_LIEN_CHAU" }, { code: "KIM_KICH" }],
  }, { render: false });
  assert.equal(syncedPayloads.length, 1);
  assert.equal(state.player.autoSkill, "CUNG_LIEN_CHAU");

  Net.connectSocket();
  handlers.get("player_state_update")({
    hp: 90,
    maxHp: 100,
    autoSkill: "DAO_LIET_NGUYET",
    equippedSkills: ["KIM_KICH"],
    learnedSkills: ["KIM_KICH"],
    skills: [{ code: "DAO_LIET_NGUYET" }, { code: "KIM_KICH" }],
  });
  assert.equal(syncedPayloads.length, 2);
  assert.equal(state.player.autoSkill, "DAO_LIET_NGUYET");
  assert.equal(renderCount, 1);
});

test("TU_LUYEN player targeting stays valid for party invite, teammates cannot be attacked, and player_leave clears target", () => {
  const combatSource = fs.readFileSync(path.join(root, "public", "js", "combat.js"), "utf8");
  const partySource = fs.readFileSync(path.join(root, "public", "js", "party.js"), "utf8");
  const other = { id: "sock_other", socketId: "sock_other", userId: "u_other", name: "Đạo Hữu", hp: 100, maxHp: 100, pkMode: "TU_LUYEN" };
  const teammate = { id: "sock_ally", socketId: "sock_ally", userId: "u_ally", name: "Đồng Đội", hp: 100, maxHp: 100, pkMode: "TAN_SAT" };
  const state = {
    pkMode: "TU_LUYEN",
    player: { id: "p_me", userId: "u_me", hp: 100, maxHp: 100 },
    session: { user: { id: "u_me" } },
    players: new Map([["sock_other", other], ["sock_ally", teammate]]),
    monsters: [],
    target: other,
    pursuit: null,
    party: { id: "pty_1", leaderUserId: "u_me", maxSize: 4, members: [{ userId: "u_me", socketId: "sock_me", isLeader: true }, { userId: "u_ally", socketId: "sock_ally", isLeader: false }] },
    partyInvite: { partyId: "pty_2", inviterName: "Ai Đó", expiresAt: Date.now() + 20000 },
  };
  const hudEl = { innerHTML: "", addEventListener() {} };
  const inviteEl = { hidden: false, innerHTML: "" };
  const ctx = vm.createContext({
    S: state,
    socket: { id: "sock_me", connected: true },
    Net: { socketId: () => "sock_me", _isOnline: true, command: async () => ({ ok: true }) },
    document: { getElementById: (id) => (id === "party-hud" ? hudEl : (id === "party-invite-banner" ? inviteEl : null)) },
    UI: { notify() {}, updateTargetHud() {}, log() {} },
    setTimeout,
    clearTimeout,
  });
  vm.runInContext(`${partySource}\n${combatSource}\nglobalThis.__Combat = Combat; globalThis.__PartyUI = PartyUI;`, ctx);

  // TU_LUYEN player stays targeted across validateTarget() while not attackable
  assert.equal(ctx.__Combat.canAttackPlayer(other), false);
  ctx.__Combat.validateTarget();
  assert.equal(state.target, other, "TU_LUYEN player must stay targeted so Invite button remains accessible");

  // Teammate cannot be attacked even in TAN_SAT mode
  state.pkMode = "TAN_SAT";
  assert.equal(ctx.__Combat.canAttackPlayer(teammate), false, "teammate must never be attackable");
  assert.equal(ctx.__Combat.canAttackTarget(teammate), false);

  // PartyUI.reset() clears party, invite and updates DOM
  ctx.__PartyUI.reset();
  assert.equal(state.party, null);
  assert.equal(state.partyInvite, null);
  assert.equal(inviteEl.hidden, true);
  assert.match(hudEl.innerHTML, /party-solo/);

  // Net player_leave clears target and combatMove when matching pid
  const handlers = new Map();
  const mockSocket = {
    id: "sock_me",
    connected: true,
    on(event, fn) { handlers.set(event, fn); },
    emit() {},
    disconnect() {},
  };
  const leaveState = {
    player: { id: "p_me", combatMove: true },
    session: { user: { id: "u_me" } },
    inventory: [],
    players: new Map([["sock_other", other]]),
    monsters: [],
    groundItems: [],
    target: other,
    pursuit: { kind: "basic", targetId: "sock_other" },
    party: { id: "pty_1", members: [] },
    partyInvite: { partyId: "pty_2" },
    telegraphs: [{ id: "tg1", monsterId: "m1" }],
  };
  let resetCalled = 0;
  let hudTarget = "unset";
  const { Net } = networkHarness({
    session: { tu_tien_token: "access-token" },
    fetchImpl: async () => new Response(JSON.stringify({}), { status: 200 }),
    globals: {
      S: leaveState,
      io: () => mockSocket,
      document: { getElementById: () => null },
      PartyUI: { reset() { resetCalled += 1; leaveState.party = null; leaveState.partyInvite = null; } },
      UI: { buildInv() {}, update() {}, hideLoading() {}, log() {}, updateTargetHud(t) { hudTarget = t; } },
      Monster: { playDeath() {} },
    },
  });
  Net.connectSocket();
  handlers.get("player_leave")({ id: "sock_other" });
  assert.equal(leaveState.target, null);
  assert.equal(leaveState.pursuit, null);
  assert.equal(leaveState.player.combatMove, false);
  assert.equal(hudTarget, null);

  handlers.get("monster_death")({ id: "m1" });
  assert.deepEqual(leaveState.telegraphs, [], "monster_death must purge matching telegraph");

  handlers.get("disconnect")();
  assert.equal(resetCalled, 1, "disconnect must reset PartyUI");
});

test("Target HUD shows BOSS/ELITE rank, element affinity, windup alert; low-HP vignette toggles at 30%; minimap click plans move", () => {
  const uiSource = fs.readFileSync(path.join(root, "public", "js", "ui.js"), "utf8");
  const inputSource = fs.readFileSync(path.join(root, "public", "js", "input.js"), "utf8");

  const makeEl = () => {
    const classes = new Set();
    return {
      textContent: "",
      className: "",
      hidden: false,
      style: {},
      dataset: {},
      title: "",
      classList: {
        contains: (c) => classes.has(c),
        add: (c) => classes.add(c),
        remove: (c) => classes.delete(c),
        toggle: (c, force) => (force === undefined ? (classes.has(c) ? (classes.delete(c), false) : (classes.add(c), true)) : (force ? (classes.add(c), true) : (classes.delete(c), false))),
      },
      addEventListener() {},
    };
  };
  const els = new Map([
    ["target-hud", makeEl()],
    ["target-name", makeEl()],
    ["target-level", makeEl()],
    ["target-elem", makeEl()],
    ["target-rank", makeEl()],
    ["target-affinity", makeEl()],
    ["target-avatar", makeEl()],
    ["target-party-btn", makeEl()],
    ["target-attack-btn", makeEl()],
    ["target-hp-bar", makeEl()],
    ["target-hp-text", makeEl()],
    ["target-status", makeEl()],
    ["low-hp-vignette", makeEl()],
    ["ui-hp", makeEl()],
    ["b-hp", makeEl()],
    ["map-entry-banner", makeEl()],
    ["map-entry-name", makeEl()],
    ["map-entry-sub", makeEl()],
  ]);
  const uiCtx = vm.createContext({
    S: { player: { linhCan: "HOA", hp: 25, maxHp: 100 } },
    Combat: { isPlayerTarget: () => false, canAttackPlayer: () => false },
    MONSTER_STATUS_STYLE: { burn: { label: "Thiêu đốt" } },
    affinityProfile: (atk, def) => (atk === "HOA" && def === "KIM" ? { relation: "khac", multiplier: 1.25 } : (atk === "HOA" && def === "THUY" ? { relation: "bi_khac", multiplier: 0.8 } : { relation: "neutral", multiplier: 1 })),
    document: { getElementById: (id) => els.get(id) || null },
    setTimeout,
    clearTimeout,
  });
  vm.runInContext(`${uiSource}\nglobalThis.__UI = UI;`, uiCtx);

  // Low-HP vignette toggles at <= 30% and turns off at > 30% or 0
  uiCtx.__UI.updateVitals({ hp: 25, maxHp: 100 });
  assert.equal(els.get("low-hp-vignette").classList.contains("active"), true);
  uiCtx.__UI.updateVitals({ hp: 60, maxHp: 100 });
  assert.equal(els.get("low-hp-vignette").classList.contains("active"), false);
  uiCtx.__UI.updateVitals({ hp: 0, maxHp: 100 });
  assert.equal(els.get("low-hp-vignette").classList.contains("active"), false);

  // Target HUD BOSS + Khắc chế + windup alert
  uiCtx.__UI.updateTargetHud({ name: "Thiết Giáp Vương", type: "BOSS", element: "KIM", hp: 500, maxHp: 1000, state: "windup", statusEffects: [{ type: "burn" }] });
  assert.equal(els.get("target-hud").dataset.rank, "boss");
  assert.equal(els.get("target-rank").hidden, false);
  assert.match(els.get("target-rank").textContent, /BOSS/);
  assert.equal(els.get("target-affinity").dataset.rel, "adv");
  assert.match(els.get("target-affinity").textContent, /Khắc chế/);
  assert.equal(els.get("target-status").classList.contains("is-windup"), true);
  assert.match(els.get("target-status").textContent, /ĐANG TỤ CHIÊU/);

  // Target HUD ELITE + Bị khắc
  uiCtx.__UI.updateTargetHud({ name: "Thủy Lang", type: "ELITE", element: "THUY", hp: 100, maxHp: 100, state: "idle", statusEffects: [] });
  assert.equal(els.get("target-hud").dataset.rank, "elite");
  assert.match(els.get("target-rank").textContent, /Tinh Anh/);
  assert.equal(els.get("target-affinity").dataset.rel, "dis");
  assert.match(els.get("target-affinity").textContent, /Bị khắc/);
  assert.equal(els.get("target-status").classList.contains("is-windup"), false);

  // Map Entry Banner
  uiCtx.__UI.showMapBanner("Bình Nguyên Hoang Dã", false);
  assert.equal(els.get("map-entry-banner").hidden, false);
  assert.equal(els.get("map-entry-name").textContent, "— Bình Nguyên Hoang Dã —");
  clearTimeout(uiCtx.__UI._mapBannerTimer);

  // Minimap click translates coordinates to World.planPlayerMove
  const miniListeners = new Map();
  const plannedMoves = [];
  const miniEl = {
    title: "",
    addEventListener: (ev, fn) => miniListeners.set(ev, fn),
    getBoundingClientRect: () => ({ left: 10, top: 20, width: 200, height: 100 }),
  };
  const canvasEl = { width: 800, height: 600, addEventListener() {} };
  const inputCtx = vm.createContext({
    S: { mapW: 600, mapH: 400, player: { x: 50, y: 50, dead: false, combatMove: true }, target: { id: "m1" }, pursuit: { kind: "basic" } },
    canvas: canvasEl,
    ctx: { imageSmoothingEnabled: true },
    cW: 800,
    cH: 600,
    window: { addEventListener() {} },
    document: {
      activeElement: null,
      getElementById: (id) => (id === "mini-map" ? miniEl : (id === "game-canvas" ? canvasEl : (id === "canvas-area" ? { clientWidth: 800, clientHeight: 600 } : { addEventListener() {}, classList: { contains: () => false }, style: {} }))),
    },
    World: {
      clearPendingNpcInteraction() {},
      nearestWalkable: (tx, ty) => ({ tx, ty }),
      planPlayerMove: (_p, tx, ty) => { plannedMoves.push([tx, ty]); return true; },
    },
    UI: { notify() {} },
    Sound: { play() {} },
    Render: { miniMap() {} },
  });
  vm.runInContext(`${inputSource}\nglobalThis.__Input = Input;`, inputCtx);
  inputCtx.__Input.init();
  assert.ok(miniListeners.has("click"), "mini-map must bind click listener");
  miniListeners.get("click")({ clientX: 110, clientY: 70 });
  assert.deepEqual(plannedMoves, [[300, 200]]);
  assert.equal(inputCtx.S.target, null);
  assert.equal(inputCtx.S.player.combatMove, false);
});

test("Pro HUD: Input.cycleTarget, joystick reset, Inventory quick-heal, UI target range and context interact button", () => {
  const inputSource = fs.readFileSync(path.join(root, "public", "js", "input.js"), "utf8");
  const inventorySource = fs.readFileSync(path.join(root, "public", "js", "inventory.js"), "utf8");
  const uiSource = fs.readFileSync(path.join(root, "public", "js", "ui.js"), "utf8");

  const makeEl = () => {
    const classes = new Set();
    return {
      textContent: "",
      hidden: false,
      style: {},
      dataset: {},
      classList: {
        contains: (c) => classes.has(c),
        add: (c) => classes.add(c),
        remove: (c) => classes.delete(c),
        toggle: (c, force) => (force === undefined ? (classes.has(c) ? (classes.delete(c), false) : (classes.add(c), true)) : (force ? (classes.add(c), true) : (classes.delete(c), false))),
      },
      addEventListener() {},
    };
  };
  const els = new Map([
    ["touch-joystick", makeEl()],
    ["touch-joystick-knob", makeEl()],
    ["target-range", makeEl()],
    ["btn-quick-interact", makeEl()],
    ["quick-interact-label", makeEl()],
    ["btn-quick-heal", makeEl()],
    ["quick-heal-count", makeEl()],
  ]);

  const m1 = { id: "m1", px: 10, py: 0, hp: 50, dead: false };
  const m2 = { id: "m2", px: 35, py: 0, hp: 50, dead: false };
  const state = {
    player: { x: 0, y: 0, px: 0, py: 0, hp: 40, maxHp: 100, dead: false, isMoving: false },
    monsters: [m2, m1],
    players: new Map([["p_other", { id: "p_other", px: 20, py: 0, hp: 100 }]]),
    npcs: [{ id: "npc_1", name: "Dược Sư", type: "shop", px: 15, py: 0 }],
    groundItems: [],
    inventory: [
      { id: "POTION_HP", count: 3, healHp: 50, type: "POTION" },
      { id: "SWORD_1", count: 1, healHp: 0, type: "EQUIPMENT" },
    ],
    target: null,
  };
  const usedIndices = [];
  const ctx = vm.createContext({
    S: state,
    CFG: { TS: 1, INTERACTION_RANGE: 34 },
    dist: (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by),
    document: { getElementById: (id) => els.get(id) || null },
    GameData: { itemWithCurrentDetails: (x) => x },
    Combat: {
      distanceTo: (t) => Math.hypot(t.px - state.player.px, t.py - state.player.py),
      basicRange: () => 20,
    },
    World: { clearPendingNpcInteraction() {}, cancelPlayerMove() {}, checkNpcInteract() {} },
    Net: { emitMove() {}, pickupLoot() {} },
    Sound: { play() {} },
    setTimeout,
    clearTimeout,
  });
  vm.runInContext(`${inputSource}\n${inventorySource}\n${uiSource}\nglobalThis.__Input = Input; globalThis.__Inv = Inventory; globalThis.__UI = UI;`, ctx);
  ctx.__Inv.use = (idx) => { usedIndices.push(idx); return true; };

  // cycleTarget picks nearest monster then cycles
  assert.equal(ctx.__Input.cycleTarget().id, "m1");
  assert.equal(ctx.__Input.cycleTarget().id, "m2");
  // fallback to other player when no living monsters
  state.monsters = [];
  assert.equal(ctx.__Input.cycleTarget().id, "p_other");

  // joystick active flag & stopMovement reset
  ctx.__Input.joystick.active = true;
  ctx.__Input.joystick.dx = 0.8;
  assert.equal(ctx.__Input.hasActiveKeys(), true);
  ctx.__Input.stopMovement();
  assert.equal(ctx.__Input.joystick.active, false);
  assert.equal(ctx.__Input.joystick.dx, 0);

  // quick heal counting & usage
  assert.equal(ctx.__Inv.countHealPotions(), 3);
  ctx.__UI.updateQuickHealBadge();
  assert.equal(els.get("quick-heal-count").textContent, "3");
  assert.equal(els.get("btn-quick-heal").classList.contains("is-empty"), false);
  ctx.__Inv.useQuickHeal();
  assert.deepEqual(usedIndices, [0]);

  // target range badge (in range vs out of range)
  ctx.__UI.updateTargetRange(m1);
  assert.equal(els.get("target-range").dataset.inRange, "1");
  assert.match(els.get("target-range").textContent, /Trong tầm/);
  ctx.__UI.updateTargetRange(m2);
  assert.equal(els.get("target-range").dataset.inRange, "0");
  assert.match(els.get("target-range").textContent, /35 ô/);

  // context interact button shows near NPC, hides far away
  ctx.__UI.updateContextControls();
  assert.equal(els.get("btn-quick-interact").hidden, false);
  assert.equal(els.get("btn-quick-interact").dataset.mode, "npc");
  assert.equal(els.get("quick-interact-label").textContent, "Cửa hàng");
  state.player.px = 200;
  ctx.__UI.updateContextControls();
  assert.equal(els.get("btn-quick-interact").hidden, true);
});

test("5-tab chat isolates system spam per channel, updates unread dots, switches placeholders, and emits HUD toasts", () => {
  const uiSource = fs.readFileSync(path.join(root, "public", "js", "ui.js"), "utf8");
  const makeNode = (tag) => {
    const classes = new Set();
    return {
      tagName: tag,
      className: "",
      textContent: "",
      hidden: false,
      isConnected: true,
      dataset: {},
      children: [],
      parentNode: null,
      scrollTop: 0,
      scrollHeight: 100,
      classList: {
        add: (c) => classes.add(c),
        remove: (c) => classes.delete(c),
        contains: (c) => classes.has(c),
        toggle: (c, f) => (f ? (classes.add(c), true) : (classes.delete(c), false)),
      },
      setAttribute() {},
      appendChild(child) { child.parentNode = this; this.children.push(child); },
      removeChild(child) {
        const i = this.children.indexOf(child);
        if (i >= 0) { this.children.splice(i, 1); child.parentNode = null; }
      },
      get firstChild() { return this.children[0] || null; },
    };
  };
  const logArea = makeNode("div");
  const toastStack = makeNode("div");
  const chatBox = makeNode("div");
  chatBox.dataset.chatTab = "world";
  const chatInp = { placeholder: "" };
  const tabBtns = ["world", "party", "whisper", "guild", "system"].map((name) => {
    const btn = makeNode("button");
    btn.dataset.chatTab = name;
    const dot = makeNode("span");
    dot.hidden = true;
    btn.dot = dot;
    btn.querySelector = (sel) => (sel === ".chat-tab-dot" ? dot : null);
    return btn;
  });
  const ctx = vm.createContext({
    S: {},
    document: {
      createElement: (tag) => makeNode(tag),
      getElementById: (id) => ({
        "log-area": logArea,
        "hud-toast-stack": toastStack,
        "kpah-chat-log": chatBox,
        "chat-inp": chatInp,
      }[id] || null),
      querySelectorAll: () => tabBtns,
      querySelector: (sel) => {
        const m = sel.match(/data-chat-tab="([^"]+)"/);
        return m ? tabBtns.find((b) => b.dataset.chatTab === m[1]) || null : null;
      },
    },
    setTimeout: () => 1,
    clearTimeout: () => {},
  });
  vm.runInContext(`${uiSource}\nglobalThis.__UI = UI;`, ctx);

  // World & party messages get tagged cleanly; party unread dot turns on while viewing world
  ctx.__UI.log("[Tôi]: Xin chao", "chat");
  ctx.__UI.log("[Tổ đội][Bạn]: Vao boss di", "party");
  assert.equal(logArea.children[0].dataset.channel, "world");
  assert.equal(logArea.children[1].dataset.channel, "party");
  assert.equal(tabBtns[1].dot.hidden, false, "party unread dot must show when viewing world tab");

  // 70 system messages must NOT evict the world message or turn on system unread dot
  for (let i = 0; i < 70; i += 1) ctx.__UI.log(`⚠ Spam ${i}`, "system");
  assert.equal(tabBtns[4].dot.hidden, true, "system tab must not show unread dot");
  assert.equal(logArea.children.filter((n) => n.dataset.channel === "world").length, 1);
  assert.equal(logArea.children.filter((n) => n.dataset.channel === "system").length, 60);

  // Switching to party tab clears its dot and updates placeholder
  ctx.__UI.setChatTab("party");
  assert.equal(chatBox.dataset.chatTab, "party");
  assert.equal(tabBtns[1].dot.hidden, true);
  assert.equal(chatInp.placeholder, "Chat Tổ đội...");

  // UI.notify writes to system channel and pushes at most 2 transient toasts
  ctx.__UI.notify("Cảnh báo 1", "warning");
  ctx.__UI.notify("Cảnh báo 2", "error");
  ctx.__UI.notify("Cảnh báo 3", "info");
  assert.equal(toastStack.children.length, 2);
});
