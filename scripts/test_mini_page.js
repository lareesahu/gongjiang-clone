// Headless verification of the WeChat Mini Program page code:
// stubs the wx / canvas2d APIs, loads pages/index/index.js for real, boots it,
// draws a few frames and plays the board loop with synthesized touches.
// Run: node scripts/test_mini_page.js  (from the repo root)
const path = require('path');
const fs = require('fs');
const mp = path.join(__dirname, '..', 'shells', 'miniprogram');
const fails = [];
function check(name, cond, extra) {
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? ' -> ' + JSON.stringify(extra) : ''));
  if (!cond) fails.push(name);
}

// ---- drawing context stub ----
const calls = { drawImage: 0, fillText: 0 };
const ctx = new Proxy({}, {
  get(t, k) {
    if (k in t) return t[k];
    if (k === 'measureText') return (s) => ({ width: String(s).length * 9 });
    if (k === 'createLinearGradient') return () => ({ addColorStop() { } });
    if (k === 'drawImage') return () => { calls.drawImage++; };
    if (k === 'fillText') return () => { calls.fillText++; };
    if (k === 'save' || k === 'restore' || k === 'beginPath' || k === 'closePath' || k === 'clip' || k === 'arc' || k === 'arcTo' || k === 'moveTo' || k === 'lineTo' || k === 'fill' || k === 'stroke' || k === 'fillRect' || k === 'strokeRect' || k === 'setTransform' || k === 'translate' || k === 'scale') return () => { };
    return undefined;
  },
  set(t, k, v) { t[k] = v; return true; }
});
const imageSrcs = [];
const canvas = {
  width: 0, height: 0,
  getContext: () => ctx,
  createImage() { const im = {}; Object.defineProperty(im, 'src', { set(v) { imageSrcs.push(v); setTimeout(() => im.onload && im.onload(), 1); } }); return im; },
  requestAnimationFrame(f) { return setTimeout(f, 16); }
};
const store = {};
global.wx = {
  getWindowInfo: () => ({ windowWidth: 375, windowHeight: 812, pixelRatio: 2, safeArea: { top: 44 } }),
  getSystemInfoSync: () => ({ windowWidth: 375, windowHeight: 812, pixelRatio: 2 }),
  createSelectorQuery: () => ({ select: () => ({ fields: () => ({ exec: (cb) => cb([{ node: canvas, width: 375, height: 768 }]) }) }) }),
  getStorageSync: (k) => store[k] || '', setStorageSync: (k, v) => { store[k] = v; }
};
let cfg = null;
global.Page = (c) => { cfg = c; };

require(path.join(mp, 'pages', 'index', 'index.js'));

const page = Object.assign({}, cfg);
page.data = cfg.data;
page.setData = function (d) { Object.assign(this.data, d); };

(async () => {
  check('Page registered', !!cfg && typeof cfg.boot === 'function');
  check('data modules attached to GJ_DATA', !!(globalThis.GJ_DATA && globalThis.GJ_DATA.items && globalThis.GJ_DATA.manifest));
  check('mini manifest points at assets/', globalThis.GJ_DATA.manifest.icons.img === 'assets/icons.webp');
  page.onLoad();
  check('safe-area top applied', page.data.top === 44 && page.data.canvasH === 768, page.data);
  page.onReady();
  await new Promise(r => setTimeout(r, 400));

  check('engine booted in the page', !!page.engine && page.engine.state.level === 1);
  const man = globalThis.GJ_DATA.manifest;
  const expected = 2 + Object.keys(man.ui).length + Object.keys(man.pics).length + Object.keys(man.room).length;
  check('all manifest images requested from the package root', imageSrcs.length === expected && imageSrcs.every(s => s.startsWith('/assets/')), imageSrcs.length + '/' + expected);
  const missing = [];
  imageSrcs.forEach(s => { const f = path.join(mp, s); if (!fs.existsSync(f)) missing.push(s); });
  check('every requested image exists in the mini package', missing.length === 0, missing.slice(0, 5));
  check('frames are drawing', calls.drawImage > 20 && calls.fillText > 5, calls);
  check('infinite energy in the page', page.engine.INF === true && globalThis.GJ_CONFIG.INFINITE_ENERGY === true);
  check('opening dialogue opened on a fresh save', !!(page.ui.ui && page.ui.ui.dialog), page.ui.ui && page.ui.ui.dialog && page.ui.ui.dialog.i);

  // skip the dialogue through the real touch path
  page.onTouchStart({ touches: [{ x: 375 - 38, y: 26 }] });
  page.onTouchEnd({ changedTouches: [{ x: 375 - 38, y: 26 }] });
  await new Promise(r => setTimeout(r, 60));
  check('touch on 跳过 closes the dialogue', page.ui.ui.dialog === null);

  // touch-tap the producer (cell 24) via the page touch handlers
  const L = page.ui.layout();
  const s = 375 / 390;
  const cellPt = (idx) => { const r = Math.floor(idx / 7), c = idx % 7; return { x: (L.x0 + c * (L.cell + L.gap) + L.cell / 2) * s, y: (L.y0 + r * (L.cell + L.gap) + L.cell / 2) * s }; };
  const prod = page.engine.state.board.findIndex(x => x && page.engine.def(x.id)[5]);
  const before = page.engine.state.board.filter(Boolean).length;
  const pt = cellPt(prod);
  page.onTouchStart({ touches: [pt] }); page.onTouchEnd({ changedTouches: [pt] });
  await new Promise(r => setTimeout(r, 80));
  const after = page.engine.state.board.filter(Boolean).length;
  check('touch-tap on the producer drops an item (energy ∞)', after === before + 1 && page.engine.energyDisplay() === '∞', before + '->' + after);

  // drag-merge with two real touch sequences between two free cells holding 10011
  const S = page.engine.state;
  const free = []; for (let i = 0; i < S.board.length; i++) if (!S.board[i]) free.push(i);
  S.board[free[0]] = { id: 10011, uid: 88001 }; S.board[free[1]] = { id: 10011, uid: 88002 };
  await new Promise(r => setTimeout(r, 40));
  const a = cellPt(free[0]), b = cellPt(free[1]);
  page.onTouchStart({ touches: [a] });
  page.onTouchMove({ touches: [{ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }] });
  page.onTouchMove({ touches: [b] });
  page.onTouchEnd({ changedTouches: [b] });
  await new Promise(r => setTimeout(r, 80));
  check('touch drag-merge produces 10012', S.board[free[1]] && S.board[free[1]].id === 10012, S.board[free[1]]);

  // save via wx storage happened after actions
  check('state saved to wx storage', !!store['gongjiang_clone_save_v1'], Object.keys(store));

  console.log('\n' + (fails.length ? 'FAILED: ' + fails.join(', ') : 'ALL PASS'));
  process.exit(fails.length ? 1 : 0);
})();
