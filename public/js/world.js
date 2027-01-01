// ════════════════════════════════════════════════════════════════════════════════════════
// FILE: public/js/world.js
// 1. DÙNG ĐỂ LÀM GÌ:
//    - Quản lý thế giới & va chạm (World & Collision Module): Khai báo các loại tile (cỏ, đá, nước,
//      tường, cây, núi), kiểm tra va chạm vật lý (isSolid), di chuyển có trượt tường (moveWithCollision),
//      nạp bản đồ từ server DTO (loadMap), xử lý bước vào cổng dịch chuyển (checkPortals).
// 2. CẤU HÌNH LIÊN QUAN:
//    - T (Tile Constants), CFG.TS, CFG.PORTAL_RADIUS.
//    - Phụ thuộc: State (S), Render, Net, UI.
// 3. XỬ LÝ VẤN ĐỀ NÀO:
//    - Ngăn chặn đi xuyên tường, hỗ trợ trượt góc mượt mà khi va chạm chéo (sliding collision),
//      chuẩn hóa cấu trúc map (layers: ground, objects, elevation) đồng bộ với Admin Map Editor.
// ════════════════════════════════════════════════════════════════════════════════════════

// ── Tile type constants ──
const T = {
  GRASS: 0,
  STONE: 1,
  WATER: 2,
  WALL: 3,
  FLOOR: 4,
  TREE: 5,
  MTN: 6,
  PLAZA: 7,
};
// Tạm thời chỉ chặn di chuyển với sông nước ao hồ (T.WATER = 2)
const SOLID = new Set([T.WATER]);

function isSolid(tx, ty) {
  if (!S.tiles || !S.mapW || !S.mapH) return false;
  if (tx < 0 || ty < 0 || tx >= S.mapW || ty >= S.mapH) return true;
  return SOLID.has(S.tiles?.[ty]?.[tx]);
}
// ════════════════════════════════════════════════════════════
// World Module
// ════════════════════════════════════════════════════════════
const World = {
  pendingNpcId: null,

  loadMap(def, toX, toY, { silent = false } = {}) {
    if (!def) return;
    const nextMapCode = String(def.code || "").toLowerCase();
    const nextMapVersion = Number(def.version || 0);
    const tiles =
      Array.isArray(def.jsonMap) && Array.isArray(def.jsonMap[0])
        ? def.jsonMap
        : Array.from({ length: Number(def.h || def.height || 1) }, () =>
            Array(Number(def.w || def.width || 1)).fill(0),
          );
    const nextMapW = Number(def.w || def.width || (tiles[0]?.length || 600));
    const nextMapH = Number(def.h || def.height || (tiles.length || 400));
    const canReuseTerrain = Boolean(S.terrainCanvas && S.mapCode === nextMapCode
      && Number(S.mapVersion || 0) === nextMapVersion && S.mapW === nextMapW && S.mapH === nextMapH);
    World.pendingNpcId = null;
    S.mapCode = nextMapCode;
    S.mapName = def.name ?? def.tenMap ?? S.mapCode;
    S.mapVersion = nextMapVersion;
    S.tiles = tiles;
    S.mapW = nextMapW;
    S.mapH = nextMapH;
    S.groundTiles = Array.isArray(def.layers?.ground?.[0]) ? def.layers.ground : null;
    S.objectTiles = Array.isArray(def.layers?.objects?.[0]) ? def.layers.objects : null;
    S.elevationTiles = Array.isArray(def.layers?.elevation?.[0]) ? def.layers.elevation : null;
    if (!canReuseTerrain) {
      S.terrainCanvas = null;
      S.miniTerrainCanvas = null;
      if (typeof Render !== "undefined" && Render.buildTerrainCache) Render.buildTerrainCache();
    }
    if (S.player) {
      const clampX = Math.max(0, Math.min(S.mapW - 1, Math.round(Number(toX ?? S.player.x ?? 0))));
      const clampY = Math.max(0, Math.min(S.mapH - 1, Math.round(Number(toY ?? S.player.y ?? 0))));
      const safe = World.nearestWalkable(clampX, clampY);
      S.player.x = safe.tx;
      S.player.y = safe.ty;
      S.player.px = safe.tx * CFG.TS + CFG.TS / 2;
      S.player.py = safe.ty * CFG.TS + CFG.TS / 2;
      S.player.lastEmitX = safe.tx;
      S.player.lastEmitY = safe.ty;
      S.player.mapCode = S.mapCode;
      S.player.mapId = S.mapCode;
      S.player.isTeleporting = false;
      S.player.targetMovePos = null;
      S.player.movePath = [];
    }
    S.portals = def.portals ?? [];
    S.npcs = (def.npcs ?? []).filter((n) => n.enabled !== false).map((n) => ({
      ...n,
      x: Number(n.x || 0),
      y: Number(n.y || 0),
      px: Number(n.x || 0) * CFG.TS + CFG.TS / 2,
      py: Number(n.y || 0) * CFG.TS + CFG.TS / 2,
      used: false,
      type: n.loaiNpc ? n.loaiNpc.toLowerCase() : n.type,
    }));
    S.monsters = [];
    S.groundItems = [];

    const isCity = String(def.type || "").toUpperCase() === "CITY" || Boolean(def.rules?.noMonsters);
    if (!isCity) {
      if (Array.isArray(def.monsterSpawns) && (def.monsterSpawns.length > 0 || def.rules?.monsterPacksOnly === true)) {
        for (const pack of def.monsterSpawns) {
          const local = (def.monsters || []).find((m) => m.id === pack.templateId || m.code === pack.templateId);
          const current = Array.isArray(CFG.MONSTERS) ? CFG.MONSTERS.find((m) => m.id === pack.templateId || m.code === pack.templateId) : null;
          const tmpl = current || local || def.monsters?.[0] || pack;
          const exactPacks = def.rules?.monsterPacksOnly === true;
          const count = exactPacks
            ? Math.max(1, Math.min(20, Math.floor(Number(pack.count) || 1)))
            : Math.max(String(tmpl.type || "").toUpperCase() === "BOSS" ? 1 : 3, Math.min(5, Number(pack.count || 4)));
          const radius = Number(pack.radius || 24);
          for (let i = 0; i < count; i++) {
            const angle = (i / count) * Math.PI * 2;
            const dist = radius * (0.35 + 0.55 * (i % 2));
            const centerX = Number(pack.centerX ?? def.w / 2);
            const centerY = Number(pack.centerY ?? def.h / 2);
            let tx = Math.round(centerX + Math.cos(angle) * dist);
            let ty = Math.round(centerY + Math.sin(angle) * dist);
            if (exactPacks) {
              const isWalkable = (x, y) => {
                if (x < 0 || y < 0 || x >= S.mapW || y >= S.mapH) return false;
                const blocked = [T.WATER, T.WALL, T.TREE, T.MTN];
                return !blocked.includes(S.groundTiles?.[y]?.[x] ?? S.tiles?.[y]?.[x])
                  && !blocked.includes(S.objectTiles?.[y]?.[x]);
              };
              if (!isWalkable(centerX, centerY)) continue;
              for (let step = 0; step <= Math.min(80, Math.ceil(dist)); step++) {
                const offset = Math.max(0, dist - step);
                const candidateX = Math.round(centerX + Math.cos(angle) * offset);
                const candidateY = Math.round(centerY + Math.sin(angle) * offset);
                if (isWalkable(candidateX, candidateY)) { tx = candidateX; ty = candidateY; break; }
              }
            }
            const fixedId = `${pack.packId || "pack"}_${i}`;
            const m = Monster.make(tmpl, tx, ty, fixedId);
            m.packId = pack.packId;
            m.packCenterX = centerX;
            m.packCenterY = centerY;
            S.monsters.push(m);
          }
        }
      } else if (Array.isArray(def.monsters) && def.monsters.length > 0) {
        let monIndex = 0;
        for (const mon of def.monsters) {
          const count = 4;
          const radius = 24;
          for (let i = 0; i < count; i++) {
            const angle = (i / count) * Math.PI * 2;
            const dist = radius * (0.35 + 0.55 * (i % 2));
            const cx = mon.spawnX || Math.floor(def.w / 2);
            const cy = mon.spawnY || Math.floor(def.h / 2);
            const tx = Math.round(cx + Math.cos(angle) * dist);
            const ty = Math.round(cy + Math.sin(angle) * dist);
            const fixedId = `mon_${S.mapCode}_${monIndex}_${i}`;
            const m = Monster.make(mon, tx, ty, fixedId);
            m.packId = `PACK_${mon.code || mon.id || monIndex}`;
            m.packCenterX = cx;
            m.packCenterY = cy;
            S.monsters.push(m);
          }
          monIndex++;
        }
      }
    }
    if (!silent) {
      const ov = document.getElementById("map-name-overlay");
      ov.textContent = def.name ?? def.tenMap;
      ov.classList.add("show");
      setTimeout(() => ov.classList.remove("show"), 2200);
      UI.log(`── Đến: ${def.name ?? def.tenMap} ──`, "chat");
    }
    
    S.players.clear();
  },

  nearestWalkable(tx, ty) {
    if (!isSolid(tx, ty)) return { tx, ty };
    const visited = new Set();
    const queue = [[tx, ty]];
    const dirs = [
      [0, 1],
      [0, -1],
      [1, 0],
      [-1, 0],
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ];
    while (queue.length) {
      const [cx, cy] = queue.shift();
      for (const [dx, dy] of dirs) {
        const nx = cx + dx,
          ny = cy + dy;
        const key = nx + "," + ny;
        if (visited.has(key)) continue;
        visited.add(key);
        if (nx < 0 || ny < 0 || nx >= S.mapW || ny >= S.mapH) continue;
        if (!isSolid(nx, ny)) return { tx: nx, ty: ny };
        queue.push([nx, ny]);
      }
    }
    return { tx, ty };
  },

  cancelPlayerMove(player = S.player) {
    if (!player) return;
    player.targetMovePos = null;
    if (Array.isArray(player.movePath)) player.movePath.length = 0;
    else player.movePath = [];
    player._combatPathTargetId = null;
    player._combatPathPlannedAt = 0;
  },

  movementVector(keys = {}) {
    const left = Boolean(keys.KeyA || keys.ArrowLeft || keys.a);
    const right = Boolean(keys.KeyD || keys.ArrowRight || keys.d);
    const up = Boolean(keys.KeyW || keys.ArrowUp || keys.w);
    const down = Boolean(keys.KeyS || keys.ArrowDown || keys.s);
    return {
      dx: Number(right) - Number(left),
      dy: Number(down) - Number(up),
      active: left || right || up || down,
    };
  },

  hasClearPath(fromX, fromY, toX, toY) {
    const dx = Number(toX) - Number(fromX);
    const dy = Number(toY) - Number(fromY);
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 0.25));
    for (let index = 1; index <= steps; index += 1) {
      const progress = index / steps;
      if (World.collides(Number(fromX) + dx * progress, Number(fromY) + dy * progress)) return false;
    }
    return true;
  },

  findPath(startX, startY, targetX, targetY, expandLimit = 50000) {
    const width = Number(S.mapW || 0);
    const height = Number(S.mapH || 0);
    const sx = Math.floor(Number(startX));
    const sy = Math.floor(Number(startY));
    const tx = Math.floor(Number(targetX));
    const ty = Math.floor(Number(targetY));
    if (!width || !height || ![startX, startY, targetX, targetY].every((value) => Number.isFinite(Number(value)))) return null;
    if (sx < 0 || sy < 0 || sx >= width || sy >= height || tx < 0 || ty < 0 || tx >= width || ty >= height) return null;
    if (isSolid(sx, sy)) return null;

    const exactTargetWalkable = !isSolid(tx, ty);
    const goal = exactTargetWalkable ? { tx, ty } : World.nearestWalkable(tx, ty);
    if (!goal || isSolid(goal.tx, goal.ty)) return null;
    const goalIndex = goal.ty * width + goal.tx;
    const startIndex = sy * width + sx;
    const total = width * height;
    const gScore = new Float64Array(total);
    gScore.fill(Infinity);
    const previous = new Int32Array(total);
    previous.fill(-1);
    const closed = new Uint8Array(total);
    const heap = [];
    const heuristic = (x, y) => {
      const dx = Math.abs(goal.tx - x);
      const dy = Math.abs(goal.ty - y);
      return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy);
    };
    const push = (node) => {
      heap.push(node);
      let index = heap.length - 1;
      while (index > 0) {
        const parent = Math.floor((index - 1) / 2);
        if (heap[parent].f <= node.f) break;
        heap[index] = heap[parent];
        index = parent;
      }
      heap[index] = node;
    };
    const pop = () => {
      const first = heap[0];
      const last = heap.pop();
      if (heap.length && last) {
        let index = 0;
        while (true) {
          const left = index * 2 + 1;
          const right = left + 1;
          if (left >= heap.length) break;
          const child = right < heap.length && heap[right].f < heap[left].f ? right : left;
          if (heap[child].f >= last.f) break;
          heap[index] = heap[child];
          index = child;
        }
        heap[index] = last;
      }
      return first;
    };
    const directions = [
      [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
      [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2],
    ];
    gScore[startIndex] = 0;
    push({ index: startIndex, g: 0, f: heuristic(sx, sy) });
    let expanded = 0;
    let reached = false;
    const maxExpanded = Math.min(total, expandLimit);

    while (heap.length && expanded < maxExpanded) {
      const current = pop();
      if (!current || current.g !== gScore[current.index] || closed[current.index]) continue;
      if (current.index === goalIndex) { reached = true; break; }
      closed[current.index] = 1;
      expanded += 1;
      const x = current.index % width;
      const y = Math.floor(current.index / width);
      for (const [stepX, stepY, cost] of directions) {
        const nextX = x + stepX;
        const nextY = y + stepY;
        if (nextX < 0 || nextY < 0 || nextX >= width || nextY >= height || isSolid(nextX, nextY)) continue;
        if (stepX && stepY && (isSolid(x + stepX, y) || isSolid(x, y + stepY))) continue;
        const nextIndex = nextY * width + nextX;
        const nextG = current.g + cost;
        if (nextG >= gScore[nextIndex]) continue;
        gScore[nextIndex] = nextG;
        previous[nextIndex] = current.index;
        push({ index: nextIndex, g: nextG, f: nextG + heuristic(nextX, nextY) });
      }
    }
    if (!reached) return null;

    const reversed = [];
    for (let cursor = goalIndex; cursor !== startIndex; cursor = previous[cursor]) {
      if (cursor < 0) return null;
      reversed.push({ x: cursor % width, y: Math.floor(cursor / width) });
    }
    reversed.reverse();
    const corners = [];
    let previousX = sx;
    let previousY = sy;
    let previousDirection = null;
    for (const point of reversed) {
      const direction = [Math.sign(point.x - previousX), Math.sign(point.y - previousY)];
      if (previousDirection && (direction[0] !== previousDirection[0] || direction[1] !== previousDirection[1])) {
        corners.push({ x: previousX, y: previousY });
      }
      previousDirection = direction;
      previousX = point.x;
      previousY = point.y;
    }
    if (reversed.length) corners.push(reversed[reversed.length - 1]);
    const waypoints = [];
    let anchor = { x: Number(startX), y: Number(startY) };
    let cursor = 0;
    while (cursor < corners.length) {
      let furthest = cursor;
      const furthestCandidate = Math.min(corners.length - 1, cursor + 32);
      for (let candidate = furthestCandidate; candidate > cursor; candidate -= 1) {
        if (World.hasClearPath(anchor.x, anchor.y, corners[candidate].x, corners[candidate].y)) {
          furthest = candidate;
          break;
        }
      }
      const point = corners[furthest];
      waypoints.push(point);
      anchor = point;
      cursor = furthest + 1;
    }

    let destination = { x: goal.tx, y: goal.ty };
    if (exactTargetWalkable && World.hasClearPath(anchor.x, anchor.y, Number(targetX), Number(targetY))) {
      destination = { x: Number(targetX), y: Number(targetY) };
      const last = waypoints[waypoints.length - 1];
      if (!last || Math.hypot(last.x - destination.x, last.y - destination.y) > 0.01) waypoints.push(destination);
      else waypoints[waypoints.length - 1] = destination;
    } else if (!waypoints.length || Math.hypot(anchor.x - destination.x, anchor.y - destination.y) > 0.01) {
      waypoints.push(destination);
    }
    return { waypoints, destination, reachedTarget: exactTargetWalkable };
  },

  planPlayerMove(player, targetX, targetY, expandLimit) {
    if (!player) return false;
    const route = World.findPath(player.x, player.y, targetX, targetY, expandLimit);
    if (!route) {
      World.cancelPlayerMove(player);
      return false;
    }
    player.targetMovePos = route.destination;
    player.movePath = route.waypoints;
    return true;
  },

  shouldReplanCombatApproach(player, target, now = Date.now()) {
    const targetId = String(target?.id ?? "");
    if (player._combatPathTargetId !== targetId) return true;
    const targetX = Number.isFinite(Number(target?.x))
      ? Number(target.x)
      : (Number(target?.px) - CFG.TS / 2) / CFG.TS;
    const targetY = Number.isFinite(Number(target?.y))
      ? Number(target.y)
      : (Number(target?.py) - CFG.TS / 2) / CFG.TS;
    if (Math.hypot(targetX - Number(player._combatPathTargetX), targetY - Number(player._combatPathTargetY)) >= 0.75) return true;
    return !player.movePath?.length && !player.targetMovePos && now - Number(player._combatPathPlannedAt || 0) >= 500;
  },

  planCombatApproach(player, target, now = Date.now()) {
    const targetX = Number.isFinite(Number(target?.x))
      ? Number(target.x)
      : (Number(target?.px) - CFG.TS / 2) / CFG.TS;
    const targetY = Number.isFinite(Number(target?.y))
      ? Number(target.y)
      : (Number(target?.py) - CFG.TS / 2) / CFG.TS;
    const planned = World.planPlayerMove(player, targetX, targetY);
    player._combatPathTargetId = String(target?.id ?? "");
    player._combatPathTargetX = targetX;
    player._combatPathTargetY = targetY;
    player._combatPathPlannedAt = now;
    return planned;
  },

  // Mọi thao tác tay (bấm đất, phím di chuyển, Esc, chết…) đều đi qua đây nên cũng hủy tự tìm đường.
  isAutoTraveling() {
    return Boolean(World.journey || World.pendingNpcId);
  },

  clearPendingNpcInteraction() {
    World.pendingNpcId = null;
    World.journey = null;
  },

  // Tự tìm đường tới { mapCode, x, y, label } hoặc NPC { mapCode, npcId, label }; khác bản đồ thì lần lượt qua cổng.
  // Ưu tiên cao hơn tự động đánh: KHÔNG tắt S.autoFight, chỉ tạm nhường quyền điều khiển cho tới khi đến đích.
  travelTo(destination) {
    const player = S.player;
    if (!player || !destination?.mapCode) return false;
    World.clearPendingNpcInteraction();
    S.autoPack = null;
    S.target = null;
    S.pursuit = null;
    player.combatMove = false;
    player._spaceApproachTargetId = null;
    World.cancelPlayerMove(player);
    World.journey = { ...destination, leg: null, busy: false, stalls: 0, portalTries: 0, requests: 0, plannedAt: 0, fromX: null, fromY: null };
    World.processJourney(Date.now());
    return true;
  },

  endJourney(message, tone = "warning") {
    World.journey = null;
    S.autoPack = null;
    if (S.player) World.cancelPlayerMove(S.player);
    if (message) UI.notify(message, tone);
  },

  // Gọi mỗi frame nhưng chỉ tìm đường lại khi nhân vật đã đứng yên.
  processJourney(now = Date.now()) {
    const journey = World.journey;
    const player = S.player;
    if (!journey || !player) return;
    if (S.target || Number(player.hp) <= 0) { World.journey = null; return; }
    if (journey.busy || player.isTeleporting) return;
    const moving = Boolean(player.movePath?.length || player.targetMovePos);
    if (S.mapCode !== journey.mapCode) {
      const leg = journey.leg;
      if (!leg || leg.fromCode !== S.mapCode) {
        if (now >= journey.plannedAt) void World.requestLeg(journey);
        return;
      }
      if (Math.hypot(player.x - leg.x, player.y - leg.y) < 12 && player.portalLocked) {
        // Đích đang là chính cổng này nên bỏ khóa chống bật ngược; thử quá vài lần thì dừng.
        if (++journey.portalTries > 3) return World.endJourney("Không qua được cổng, hãy thử lại.");
        player.portalLocked = false;
        player._portalLockOrigin = null;
      }
      if (!moving) World.walkJourney(journey, leg.x, leg.y, now);
      return;
    }
    if (journey.leg) Object.assign(journey, { leg: null, stalls: 0, fromX: null, fromY: null, plannedAt: 0 });
    if (journey.npcId) {
      const npc = (S.npcs || []).find((entry) => entry.id === journey.npcId);
      if (!npc) return World.endJourney(`Không còn thấy ${journey.label || "nhân vật"} trên bản đồ.`);
      World.journey = null;
      if (!World.approachNpc(npc)) UI.notify("Không tìm được đường đến nhân vật này.", "warning");
      return;
    }
    const point = Number.isFinite(journey.x) && Number.isFinite(journey.y);
    const gap = point ? Math.hypot(player.x - journey.x, player.y - journey.y) : 0;
    // Tâm bãi có thể nằm trên vật cản: đã đứng yên đủ gần cũng tính là tới.
    if (gap <= 20 || (!moving && journey.fromX !== null && gap <= 48)) return World.endJourney(`Đã tới ${journey.label || journey.mapName}.`, "success");
    if (!moving) World.walkJourney(journey, journey.x, journey.y, now);
  },

  walkJourney(journey, x, y, now) {
    const player = S.player;
    if (journey.fromX !== null) {
      if (now - journey.plannedAt < 700) return;
      journey.stalls = Math.hypot(player.x - journey.fromX, player.y - journey.fromY) < 4 ? journey.stalls + 1 : 0;
      if (journey.stalls >= 3) return World.endJourney("Đường đi bị chặn, hãy tự di chuyển một đoạn rồi thử lại.");
    }
    journey.fromX = player.x;
    journey.fromY = player.y;
    journey.plannedAt = now;
    // Chặng tự tìm đường có thể dài cả bản đồ nên cho tìm hết lưới (chỉ chạy khi bấm hoặc đứng lại).
    if (!World.planPlayerMove(player, x, y, S.mapW * S.mapH)) World.endJourney("Không tìm được đường tới đích.");
  },

  async requestLeg(journey) {
    journey.busy = true;
    const response = await Net.command("world.route", { mapCode: journey.mapCode });
    if (World.journey !== journey) return;
    journey.busy = false;
    journey.plannedAt = Date.now() + 800;
    if (!response?.ok) return World.endJourney(response?.error?.message || "Không hỏi được đường đi.");
    const result = response.result || {};
    // Máy chủ chưa kịp ghi nhận bản đồ mới thì hỏi lại sau.
    if (!result.next || result.fromCode !== S.mapCode) {
      if (++journey.requests > 10) World.endJourney("Chưa chỉ được đường, hãy thử lại.");
      return;
    }
    Object.assign(journey, { leg: { ...result.next, fromCode: result.fromCode }, requests: 0, stalls: 0, portalTries: 0, fromX: null, fromY: null, plannedAt: 0 });
    UI.notify(`Đi qua cổng sang ${result.next.toMapName || result.next.toMap}.`, "info");
  },

  openNpc(npc) {
    if (!npc || (npc.used && npc.type === "chest")) return false;
    World.clearPendingNpcInteraction();
    S.target = null;
    if (S.player) {
      S.player.combatMove = false;
      World.cancelPlayerMove(S.player);
    }
    if (npc.type === "shop") Shop.open(npc);
    else if (npc.type === "chest") Chest.open(npc);
    else DialogUI.open(npc);
    return true;
  },

  approachNpc(npc) {
    const player = S.player;
    if (!player || !npc || (npc.used && npc.type === "chest")) return false;
    if (dist(player.px, player.py, npc.px, npc.py) < CFG.INTERACTION_RANGE) return World.openNpc(npc);
    S.target = null;
    player.combatMove = false;
    World.cancelPlayerMove(player);
    if (!World.planPlayerMove(player, npc.x, npc.y)) return false;
    World.pendingNpcId = String(npc.id ?? "");
    return true;
  },

  processPendingNpcInteraction() {
    if (World.pendingNpcId === null) return false;
    const npc = S.npcs.find((candidate) => String(candidate.id ?? "") === World.pendingNpcId);
    if (!npc || (npc.used && npc.type === "chest")) {
      World.clearPendingNpcInteraction();
      return false;
    }
    if (dist(S.player.px, S.player.py, npc.px, npc.py) >= CFG.INTERACTION_RANGE) return false;
    return World.openNpc(npc);
  },

  _open(zone) {
    for (let i = 0; i < 25; i++) {
      const tx = zone.x + randInt(0, zone.w - 1),
        ty = zone.y + randInt(0, zone.h - 1);
      if (!isSolid(tx, ty)) return { tx, ty };
    }
    return null;
  },

  collides(x, y) {
    const R = CFG.PLAYER_COLLISION_RADIUS;
    const cx = x + 0.5;
    const cy = y + 0.5;
    const minX = Math.floor(cx - R);
    const maxX = Math.floor(cx + R - 1e-9);
    const minY = Math.floor(cy - R);
    const maxY = Math.floor(cy + R - 1e-9);
    for (let ty = minY; ty <= maxY; ty++) {
      for (let tx = minX; tx <= maxX; tx++) {
        if (isSolid(tx, ty)) return true;
      }
    }
    return false;
  },

  moveWithCollision(entity, dx, dy) {
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 0.35));
    const stepX = dx / steps;
    const stepY = dy / steps;
    for (let index = 0; index < steps; index += 1) {
      const nextX = entity.x + stepX;
      if (!World.collides(nextX, entity.y)) entity.x = nextX;
      const nextY = entity.y + stepY;
      if (!World.collides(entity.x, nextY)) entity.y = nextY;
    }
  },

  moveTowards(entity, targetX, targetY, maxDistance) {
    if (!entity) return { moved: 0, reached: false };
    const dx = Number(targetX) - Number(entity.x);
    const dy = Number(targetY) - Number(entity.y);
    const distance = Math.hypot(dx, dy);
    const allowed = Math.max(0, Number(maxDistance) || 0);
    if (distance <= 1e-6) return { moved: 0, reached: true };
    const step = Math.min(distance, allowed);
    const fromX = Number(entity.x);
    const fromY = Number(entity.y);
    if (step > 0) World.moveWithCollision(entity, (dx / distance) * step, (dy / distance) * step);
    const moved = Math.hypot(Number(entity.x) - fromX, Number(entity.y) - fromY);
    return { moved, reached: distance <= allowed + 1e-6 && moved >= distance - 1e-3 };
  },

  lockPortalsIfSpawnedInside(p = S.player) {
    if (!p || !Array.isArray(S.portals)) return false;
    const inside = S.portals.some((portal) => (portal.denMap || portal.toMap)
      && dist(p.px, p.py, portal.x * CFG.TS + CFG.TS / 2, portal.y * CFG.TS + CFG.TS / 2) < 22);
    if (inside) {
      // Vào game/hồi sinh gần cổng: nhớ điểm xuất hiện để mở khóa khi người chơi chủ động đi đủ xa khỏi đó
      // (checkPortals), vì cổng nằm sát điểm xuất hiện nên bước ra khỏi vùng 22 là không thể đi tới cổng.
      // Vừa qua cổng (checkPortals đánh dấu _portalArrivalAt) thì giữ luật chặt: không cho đi ngược lại cổng vừa qua.
      const arrivedThroughPortal = Date.now() - Number(p._portalArrivalAt || 0) < 10000;
      if (!arrivedThroughPortal) p._portalLockOrigin = { px: p.px, py: p.py };
      p.portalLocked = true;
    }
    p._portalArrivalAt = 0;
    return inside;
  },

  async checkPortals() {
    const p = S.player;
    if (!p) return;
    const touching = S.portals.find((portal) => {
      const px = portal.x * CFG.TS + CFG.TS / 2;
      const py = portal.y * CFG.TS + CFG.TS / 2;
      return dist(p.px, p.py, px, py) < 14 && (portal.denMap || portal.toMap);
    });
    if (p.portalLocked) {
      const origin = p._portalLockOrigin;
      if (origin && dist(p.px, p.py, origin.px, origin.py) >= 12) {
        // Đã chủ động đi khỏi điểm xuất hiện: cho phép bước vào cổng nằm gần đó.
        p.portalLocked = false;
        p._portalLockOrigin = null;
      } else {
        // Chỉ mở khóa khi đã bước ra xa cổng ít nhất 22 pixel
        const nearAnyPortal = S.portals.some((portal) => {
          const px = portal.x * CFG.TS + CFG.TS / 2;
          const py = portal.y * CFG.TS + CFG.TS / 2;
          return dist(p.px, p.py, px, py) < 22;
        });
        if (!nearAnyPortal) { p.portalLocked = false; p._portalLockOrigin = null; }
        return;
      }
    }
    if (p.isTeleporting || !touching) return;
    p.isTeleporting = true;
    p.portalLocked = true;
    p._portalLockOrigin = null;
    p._portalArrivalAt = Date.now();
    Net.emitMapChange(touching.denMap || touching.toMap, touching.toX, touching.toY);
    setTimeout(() => { p.isTeleporting = false; }, 2500);
  },

  checkNpcInteract() {
    const p = S.player;
    if (!p) return;
    for (const npc of S.npcs) {
      if (npc.used && npc.type === "chest") continue;
      if (dist(p.px, p.py, npc.px, npc.py) < CFG.INTERACTION_RANGE) {
        World.openNpc(npc);
        return;
      }
    }
  },
};
