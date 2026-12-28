/* Core game state + rules for the 工匠小能手 clone.
 * Data-driven: every number comes from GJ_DATA (built from the game's own tables).
 * Plain script, no framework: works in the browser (window.GJ) and in the WeChat
 * mini-program (module.exports) because the shell does the require. */
(function (g) {
  var DATA = g.GJ_DATA;
  var F = g.GJ_ENGINE_FIELDS || (g.GJ_ENGINE_FIELDS = {
    NAME: 0, DESC: 1, CHAIN: 2, LV: 3, ICON: 4, CREATOR: 5, DROPS: 6, ENERGY: 7, OUTPUT: 8,
    STORE_MAX: 9, STORE_NUM: 10, CD: 11, STORE_TIME: 12, SELL: 13, UNLOCK: 14
  });

  function rndInt(n) { return Math.floor(Math.random() * n); }
  function pickWeighted(list, weightOf) {
    var total = 0, i;
    for (i = 0; i < list.length; i++) total += weightOf(list[i]);
    var r = Math.random() * total;
    for (i = 0; i < list.length; i++) { r -= weightOf(list[i]); if (r <= 0) return list[i]; }
    return list[list.length - 1];
  }

  function createEngine(opts) {
    opts = opts || {};
    var meta = DATA.meta, items = DATA.items.items, nextOf = DATA.items.next;
    var levels = DATA.levels, ordersData = DATA.orders, room = DATA.room, story = DATA.story;
    var INF = opts.infiniteEnergy !== undefined ? opts.infiniteEnergy
      : (g.GJ_CONFIG ? g.GJ_CONFIG.INFINITE_ENERGY : true);
    var COLS = meta.boardCols, ROWS = meta.boardRows, NCELLS = COLS * ROWS;
    var S = null, lastLoadError = null;
    var priceOf = {}, poolByItem = {};
    ordersData.pool.forEach(function (r) { priceOf[r[0]] = r[2]; poolByItem[r[0]] = r; });
    var CUSTOMERS = ['张婶', '林薇薇', '顾承安', '阿禾', '陆明远', '钱老板', '赵老板', '舅舅', '治安队', '孙志远', '歌迷', '街坊大婶', '供销社采购'];

    function now() { return Date.now(); }
    function def(id) { return items[String(id)] || null; }
    function dropsOf(id) {
      var raw = def(id)[F.DROPS], out = [];
      if (!raw) return out;
      raw.split('|').forEach(function (part) {
        var a = part.split('_');
        if (a[0]) out.push({ id: +a[0], w: +(a[1] || 1) });
      });
      return out;
    }
    function newItem(id, stockInit) {
      var it = { id: id, uid: ++S.uid };
      var d = def(id);
      if (d && d[F.CREATOR]) { it.stock = stockInit !== undefined ? stockInit : d[F.OUTPUT]; it.st = now(); }
      return it;
    }
    function freeCells() {
      var out = [];
      for (var i = 0; i < NCELLS; i++) if (!S.board[i]) out.push(i);
      return out;
    }
    function findCell(uid) {
      for (var i = 0; i < NCELLS; i++) if (S.board[i] && S.board[i].uid === uid) return i;
      return -1;
    }

    /* ---------------- new game / save ---------------- */
    function newGame() {
      S = {
        version: 1, level: meta.startLevel, xp: 0, coins: meta.startingResources.coin,
        gems: meta.startingResources.gem, energy: INF ? -1 : meta.startingResources.energy, energyTs: now(),
        board: new Array(NCELLS).fill(null), uid: 0, orderSeq: 1, orders: [], fixedIdx: 0,
        tasksDone: {}, dialogsSeen: {}, stats: { orders: 0, merges: 0, sells: 0, tasks: 0 }, createdAt: now()
      };
      // opening board comes from meta.startingBoard (cell index -> item id)
      meta.startingBoard.forEach(function (pair) { placeAt(pair[0], pair[1]); });
      refillOrders();
      return S;
    }
    function placeAt(idx, id) { if (!S.board[idx]) S.board[idx] = newItem(id); }

    function serialize() { S.energyTs = now(); S.savedAt = now(); return JSON.stringify(S); }
    function load(json) {
      try {
        var s = JSON.parse(json);
        if (!s || s.version !== 1 || !s.board || s.board.length !== NCELLS) return false;
        S = s;
        if (!S.tasksDone) S.tasksDone = {};
        if (!S.dialogsSeen) S.dialogsSeen = {};
        if (!S.stats) S.stats = { orders: 0, merges: 0, sells: 0, tasks: 0 };
        regen(); tickOrders();
        if (!S.orders.length) refillOrders();
        return true;
      } catch (e) { lastLoadError = e; return false; }
    }

    /* ---------------- producers ---------------- */
    function regen() {
      var t = now();
      for (var i = 0; i < NCELLS; i++) {
        var it = S.board[i]; if (!it) continue;
        var d = def(it.id);
        if (!d || !d[F.CREATOR]) continue;
        if (INF) { it.stock = d[F.STORE_MAX]; it.st = t; continue; }
        if (it.stock < d[F.STORE_MAX]) {
          var n = Math.floor((t - it.st) / (d[F.STORE_TIME] * 1000)) * d[F.STORE_NUM];
          if (n > 0) { it.stock = Math.min(d[F.STORE_MAX], it.stock + n); it.st = t; }
        } else { it.st = t; }
      }
      if (!INF) {
        var maxE = meta.maxEnergy;
        if (S.energy < maxE) {
          var add = Math.floor((t - S.energyTs) / (meta.energyRecoverSec * 1000));
          if (add > 0) { S.energy = Math.min(maxE, S.energy + add); S.energyTs = t; }
        } else S.energyTs = t;
      }
    }

    function tapProducer(idx) {
      var it = S.board[idx]; if (!it) return { ok: false, reason: 'empty' };
      var d = def(it.id);
      if (!d || !d[F.CREATOR]) return { ok: false, reason: 'not_producer' };
      regen();
      if (!INF && (it.stock <= 0)) return { ok: false, reason: 'stock' };
      if (!INF && S.energy < d[F.ENERGY]) return { ok: false, reason: 'energy' };
      if ((it.nextTapAt || 0) > now()) return { ok: false, reason: 'cd', waitMs: it.nextTapAt - now() };
      var free = freeCells();
      if (!free.length) return { ok: false, reason: 'full' };
      var drops = dropsOf(it.id);
      if (!drops.length) return { ok: false, reason: 'no_drops' };
      var drop = pickWeighted(drops, function (x) { return x.w; }).id;
      if (!INF) S.energy -= d[F.ENERGY];
      if (!INF) it.stock -= 1;
      else it.stock = def(it.id)[F.STORE_MAX];
      it.nextTapAt = now() + d[F.CD] * 1000;
      var cell = free[rndInt(free.length)];
      var ni = newItem(drop);
      S.board[cell] = ni;
      return { ok: true, drop: ni, cell: cell, from: idx };
    }

    /* ---------------- move / merge ---------------- */
    function moveOrMerge(from, to) {
      if (from === to) return { ok: false, reason: 'same' };
      var a = S.board[from]; if (!a) return { ok: false, reason: 'empty' };
      var b = S.board[to];
      if (!b) { S.board[to] = a; S.board[from] = null; return { ok: true, moved: true }; }
      if (b.id === a.id) {
        var nx = nextOf[String(a.id)];
        if (nx) {
          var merged = newItem(nx);
          S.board[to] = merged; S.board[from] = null;
          S.stats.merges++;
          return { ok: true, merged: true, item: merged, cell: to };
        }
      }
      // different items: swap
      S.board[to] = a; S.board[from] = b;
      return { ok: true, swapped: true };
    }

    function sell(idx) {
      var it = S.board[idx]; if (!it) return { ok: false, reason: 'empty' };
      var d = def(it.id), price = d[F.SELL] || 0;
      if (price <= 0) return { ok: false, reason: 'not_sellable' };   // ItemSO SellPrice <= 0 means the item cannot be sold
      S.board[idx] = null; S.coins += price; S.stats.sells++;
      return { ok: true, coins: price };
    }

    /* ---------------- orders ---------------- */
    function orderLevelCap() { return Math.min(12, S.level + 3); }
    function makeFixedOrder(row) {
      var slots = row.items.map(function (id) { return { id: id, need: 1 }; });
      var reward = slots.reduce(function (a, s) { return a + (priceOf[s.id] || def(s.id)[F.SELL] || 1) * s.need; }, 0);
      return { id: S.orderSeq++, slots: slots, reward: reward, expires: 0, fixed: true, cust: CUSTOMERS[(S.orderSeq + S.fixedIdx) % CUSTOMERS.length] };
    }
    function genOrder() {
      var rows = ordersData.pool.filter(function (r) {
        var d = def(r[0]); if (!d) return false;
        if (r[1] > S.level) return false;
        if (d[F.LV] > orderLevelCap()) return false;
        if (d[F.CREATOR]) return false;
        return r[2] > 0;
      });
      if (!rows.length) rows = ordersData.pool.filter(function (r) { return r[1] <= S.level; });
      var np = ordersData.numProb;
      var band = np[0];
      for (var i = 0; i < np.length; i++) if (S.level >= np[i][0]) band = np[i];
      var r = Math.random() * 100, n = r < band[1] ? 1 : (r < band[1] + band[2] ? 2 : 3);
      n = Math.min(n, rows.length);
      var chosen = [], pool = rows.slice();
      for (var k = 0; k < n; k++) {
        var it = pickWeighted(pool, function (x) { return x[3]; });
        pool = pool.filter(function (x) { return x !== it; });
        var price = it[2];
        var need = price <= 2 ? 1 + rndInt(3) : (price <= 8 ? 1 + rndInt(2) : 1);
        chosen.push({ id: it[0], need: need });
      }
      var reward = chosen.reduce(function (a, s) { return a + (priceOf[s.id] || 1) * s.need; }, 0);
      return {
        id: S.orderSeq++, slots: chosen, reward: reward, expires: now() + meta.orderReplaceSec * 1000,
        fixed: false, cust: CUSTOMERS[rndInt(CUSTOMERS.length)]
      };
    }
    function orderSlotsCount() { return meta.maxOrderSlots; }
    function refillOrders() {
      var want = orderSlotsCount();
      while (S.orders.length < want) {
        var o;
        var fx = ordersData.fixed[S.fixedIdx];
        if (fx && fx.lv <= S.level) {
          var okFixed = fx.items.every(function (id) { var d = def(id); return d && d[F.LV] <= orderLevelCap() && d[F.LV] <= 4 && !d[F.CREATOR]; });
          if (okFixed) { S.fixedIdx++; o = makeFixedOrder(fx); }
        }
        S.orders.push(o || genOrder());
      }
    }
    function deliverOrder(i) {
      var o = S.orders[i]; if (!o) return { ok: false, reason: 'no_order' };
      var counts = {}, j;
      for (j = 0; j < NCELLS; j++) if (S.board[j]) counts[S.board[j].id] = (counts[S.board[j].id] || 0) + 1;
      for (j = 0; j < o.slots.length; j++) {
        var s = o.slots[j];
        if ((counts[s.id] || 0) < s.need) return { ok: false, reason: 'missing', slot: s };
      }
      // remove the needed items (prefer non-producers, first found)
      for (j = 0; j < o.slots.length; j++) {
        var sl = o.slots[j], left = sl.need;
        for (var c = 0; c < NCELLS && left > 0; c++) {
          if (S.board[c] && S.board[c].id === sl.id) { S.board[c] = null; left--; }
        }
      }
      S.coins += o.reward; S.stats.orders++;
      S.orders.splice(i, 1);
      refillOrders();
      return { ok: true, coins: o.reward };
    }
    function tickOrders() {
      var t = now(), changed = false;
      for (var i = S.orders.length - 1; i >= 0; i--) {
        var o = S.orders[i];
        if (!o.fixed && o.expires && o.expires <= t) { S.orders.splice(i, 1); changed = true; }
      }
      if (S.orders.length < orderSlotsCount()) { refillOrders(); changed = true; }
      return changed;
    }

    /* ---------------- xp / level ---------------- */
    function grantItem(id, preferCell) {
      var d = def(id); if (!d) return -1;
      var free = freeCells();
      if (!free.length) { S.coins += d[F.SELL] || 0; return -1; }
      var cell = free[rndInt(free.length)];
      S.board[cell] = newItem(id);
      return cell;
    }
    function gainXp(n) {
      var ups = [];
      S.xp += n;
      while (S.level < levels.length) {
        var row = levels[S.level - 1]; if (!row) break;
        if (S.xp < row[1]) break;
        S.xp -= row[1];
        var rewards = row[2] || [];
        S.level++;
        rewards.forEach(function (id) { grantItem(id); });
        ups.push({ level: S.level, rewards: rewards });
      }
      return ups;
    }

    /* ---------------- room tasks (chapter 1: 杂货铺) ---------------- */
    function taskState(t) {
      var done = !!S.tasksDone[t.id];
      var preOk = (t.pre || []).every(function (p) { return !!S.tasksDone[p]; });
      return { done: done, preOk: preOk, can: !done && preOk && S.coins >= t.cost, cost: t.cost };
    }
    function currentTask() {
      for (var i = 0; i < room.tasks.length; i++) {
        var t = room.tasks[i], st = taskState(t);
        if (!st.done) return { task: t, idx: i, state: st };
      }
      return null;
    }
    function completeTask(taskId) {
      var t = room.tasks.filter(function (x) { return x.id === taskId; })[0];
      if (!t) return { ok: false };
      var st = taskState(t);
      if (!st.can) return { ok: false, reason: st.done ? 'done' : (st.preOk ? 'coins' : 'pre') };
      S.coins -= t.cost; S.tasksDone[t.id] = true; S.stats.tasks++;
      var ups = gainXp(t.exp);
      return { ok: true, task: t, levelUps: ups };
    }
    /* visible room layers for the current renovation state */
    function roomLayers() {
      return room.elems.map(function (e) {
        var d = room.dress[String(e.di)];
        var done = d ? !!S.tasksDone[d.t] : true;
        var visible = d ? (d.kind === 'clear' ? !done : done) : true;
        return { order: e.order, visible: visible, name: e.n, x: e.x, y: e.y, w: e.w, h: e.h };
      });
    }

    /* ---------------- dialogue ---------------- */
    function script(dialogId) { return story.scripts[String(dialogId - 100)] || null; }

    return {
      INF: INF,
      get state() { return S; },
      def: def, dropsOf: dropsOf, newGame: newGame, load: load, serialize: serialize, lastLoadError: function () { return lastLoadError; },
      tick: function () { regen(); tickOrders(); },
      tapProducer: tapProducer, moveOrMerge: moveOrMerge, sell: sell, findCell: findCell,
      deliverOrder: deliverOrder, refillOrders: refillOrders, gainXp: gainXp,
      taskState: taskState, currentTask: currentTask, completeTask: completeTask, roomLayers: roomLayers,
      script: script, priceOf: function (id) { return priceOf[id] || 0; },
      energyDisplay: function () { return INF ? '∞' : String(S.energy); }
    };
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = createEngine;
  g.GJ_ENGINE = createEngine;
})(typeof globalThis !== 'undefined' ? globalThis : this);
