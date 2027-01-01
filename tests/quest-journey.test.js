const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "..", "public", "js", "world.js"), "utf8");
const settle = () => new Promise((resolve) => setImmediate(resolve));

function harness(route) {
  const notes = [];
  const commands = [];
  const context = {
    console, Math, Date, setTimeout, clearTimeout,
    CFG: { TS: 1, INTERACTION_RANGE: 24 },
    S: { mapCode: "town", mapW: 300, mapH: 300, npcs: [], target: null, autoFight: false, player: { x: 10, y: 10, px: 10.5, py: 10.5, hp: 100, movePath: [] } },
    UI: { notify: (message) => notes.push(message) },
    Net: { command: async (type, payload) => { commands.push([type, payload.mapCode]); return route; } },
  };
  vm.createContext(context);
  vm.runInContext(`${source}\n;globalThis.World = World;`, context);
  const planned = [];
  context.World.planPlayerMove = (player, x, y) => { planned.push([x, y]); player.targetMovePos = { x, y }; return true; };
  context.World.cancelPlayerMove = (player) => { player.targetMovePos = null; player.movePath = []; };
  return { ...context, notes, commands, planned };
}

test("auto travel walks to the quest area and reports arrival", () => {
  const { World, S, planned, notes } = harness();
  World.travelTo({ mapCode: "town", x: 200, y: 150, label: "Bãi Sói" });
  assert.deepEqual(planned, [[200, 150]]);
  Object.assign(S.player, { x: 195, y: 150, targetMovePos: null });
  World.processJourney(Date.now() + 1000);
  assert.equal(World.journey, null);
  assert.match(notes.at(-1), /Đã tới Bãi Sói/);
});

test("auto travel to another map asks the server for the next portal", async () => {
  const { World, S, planned, commands } = harness({ ok: true, result: { fromCode: "town", next: { x: 80, y: 90, toMap: "field", toMapName: "Đồng" } } });
  World.travelTo({ mapCode: "far", x: 5, y: 5, label: "Bãi Hổ" });
  await settle();
  World.processJourney(Date.now());
  assert.deepEqual(commands, [["world.route", "far"]]);
  assert.deepEqual(planned, [[80, 90]]);
  S.mapCode = "field";
  S.player.targetMovePos = null;
  World.processJourney(Date.now() + 5000);
  assert.equal(commands.length, 2, "sang bản đồ mới thì hỏi cổng kế tiếp");
});

test("manual input, targeting or a locked road cancels auto travel", async () => {
  const first = harness();
  first.World.travelTo({ mapCode: "town", x: 200, y: 150 });
  first.World.clearPendingNpcInteraction();
  assert.equal(first.World.journey, null);

  const second = harness();
  second.World.travelTo({ mapCode: "town", x: 200, y: 150 });
  second.S.target = { id: "m1" };
  second.World.processJourney(Date.now() + 1000);
  assert.equal(second.World.journey, null);

  const third = harness({ ok: false, error: { message: "Cửa ải chưa mở." } });
  third.World.travelTo({ mapCode: "far" });
  await settle();
  assert.equal(third.World.journey, null);
  assert.equal(third.notes.at(-1), "Cửa ải chưa mở.");
});

test("auto travel gives up when the character cannot advance", () => {
  const { World, S, notes } = harness();
  World.travelTo({ mapCode: "town", x: 200, y: 150 });
  for (let step = 1; step <= 5 && World.journey; step += 1) {
    S.player.targetMovePos = null;
    World.processJourney(Date.now() + step * 1000);
  }
  assert.equal(World.journey, null);
  assert.match(notes.at(-1), /bị chặn/);
});

test("auto travel preserves autoFight flag and clears autoPack on arrival", () => {
  const { World, S, planned } = harness();
  S.autoFight = true;
  S.autoPack = { key: "OLD_PACK", x: 10, y: 10 };
  World.travelTo({ mapCode: "town", x: 200, y: 150, label: "Bãi Sói" });
  assert.equal(S.autoFight, true, "auto travel must not turn off autoFight");
  assert.equal(World.isAutoTraveling(), true, "isAutoTraveling must be true during journey");
  assert.equal(S.autoPack, null, "old autoPack must be cleared so destination pack is picked on arrival");
  assert.deepEqual(planned, [[200, 150]]);
  World.processJourney(Date.now() + 200);
  assert.ok(World.journey, "active autoFight must not abort journey");
  Object.assign(S.player, { x: 196, y: 150, targetMovePos: null });
  World.processJourney(Date.now() + 1000);
  assert.equal(World.isAutoTraveling(), false, "isAutoTraveling must clear on arrival");
  assert.equal(S.autoFight, true, "autoFight remains enabled after arrival");
  assert.equal(S.autoPack, null);
});
