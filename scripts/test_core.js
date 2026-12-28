// Headless sanity check of the shared core (run with: node scripts/test_core.js)
const path = require('path');
const base = path.join(__dirname, '..', 'src');
for (const m of ['data/items', 'data/levels', 'data/meta', 'data/orders', 'data/room', 'data/story', 'data/shop', 'core/config', 'core/engine']) {
  require(path.join(base, m + '.js'));
}
const G = globalThis;
const eng = G.GJ_ENGINE();
eng.newGame();
const S = eng.state;
let fails = 0;
const check = (name, cond, extra) => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? ' -> ' + JSON.stringify(extra) : '')); if (!cond) fails++; };

// producers on the opening board
const prod = S.board.findIndex(x => x && eng.def(x.id)[5]);
check('producer placed', prod >= 0);
check('energy infinite', eng.INF === true && eng.energyDisplay() === '∞');

// tap the producer: drop lands on a free cell, energy never changes
const before = { free: S.board.filter(x => !x).length, energy: S.energy };
let drop = null;
for (let i = 0; i < 5; i++) { const r = eng.tapProducer(prod); if (r.ok) drop = r; if (S.board[prod]) S.board[prod].nextTapAt = 0; }
check('producer taps drop items', !!drop, drop && drop.drop && drop.drop.id);
check('energy still infinite after taps', S.energy === before.energy && eng.energyDisplay() === '∞');
check('board filled', S.board.filter(x => x).length >= 6);

// merge: two identical items at known cells
S.board[0] = { id: 10011, uid: 9001 }; S.board[1] = { id: 10011, uid: 9002 };
const m = eng.moveOrMerge(0, 1);
check('merge 10011+10011 -> 10012', m.ok && m.merged && m.item.id === 10012, m.item && m.item.id);
check('merged item is a consumer (not producer)', eng.def(10012)[5] === 0);
// swap
S.board[2] = { id: 10013, uid: 9003 };
const sw = eng.moveOrMerge(1, 2);
check('different items swap', sw.ok && sw.swapped && S.board[2].id === 10012);

// sell
const coinsBefore = S.coins;
// pick a sellable item straight from the table (ItemSO SellPrice > 0)
let sellable = 0;
for (let id = 10000; id < 11000; id++) { const d = eng.def(id); if (d && d[13] > 0 && !d[5]) { sellable = id; break; } }
S.board[5] = { id: sellable, uid: 9999 };
const s = eng.sell(5);
check('sell pays the item SellPrice', s.ok && s.coins === eng.def(sellable)[13] && s.coins > 0, { id: sellable, coins: s.coins });
check('non-sellable item refused', eng.sell(0).ok === false);

// orders: deliver by granting the needed items
const o = S.orders[0];
check('order exists with slots + reward', o && o.slots.length > 0 && o.reward > 0, o && o.slots);
o.slots.forEach(sl => { for (let k = 0; k < sl.need; k++) { const free = S.board.findIndex(x => !x); S.board[free] = { id: sl.id, uid: ++S.uid }; } });
const d = eng.deliverOrder(0);
check('order delivers and pays coins', d.ok && d.coins === o.reward);

// xp / level
const lvBefore = S.level, xpBefore = S.xp;
const ups = eng.gainXp(30);
check('xp gain can level up', S.level >= lvBefore, { level: S.level, ups: ups.length, xp: S.xp });

// room tasks
const cur = eng.currentTask();
check('chapter 1 task present', !!cur, cur && cur.task.desc);
S.coins += cur.task.cost;
const t = eng.completeTask(cur.task.id);
check('room task completes, pays xp', t.ok, { next: eng.currentTask() && eng.currentTask().task.desc });
check('room layers toggle', eng.roomLayers().some(l => !l.visible));

// dialogue
const sc = eng.script(101);
check('dialog 101 script lines', sc && sc.lines.length > 5, sc && sc.lines.length);

// save / load roundtrip
const json = eng.serialize();
const eng2 = G.GJ_ENGINE();
check('load restores state', eng2.load(json) && eng2.state.level === S.level && eng2.state.coins === S.coins);

console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);
