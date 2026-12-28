// WeChat Mini Program page: one full-screen 2D canvas running the shared game core.
const SAVE_KEY = 'gongjiang_clone_save_v1';

require('../../src/data/items.js');
require('../../src/data/levels.js');
require('../../src/data/meta.js');
require('../../src/data/orders.js');
require('../../src/data/room.js');
require('../../src/data/story.js');
require('../../src/data/shop.js');
require('../../src/data/manifest.js');
require('../../src/core/config.js');
require('../../src/core/engine.js');
require('../../src/ui/renderer.js');

Page({
  data: { top: 0, canvasH: 600 },

  onLoad() {
    const info = this.win();
    const top = (info.safeArea && info.safeArea.top) ? info.safeArea.top : 0;
    this.setData({ top: top, canvasH: info.windowHeight - top, cssW: info.windowWidth });
  },

  onReady() {
    setTimeout(() => this.boot(), 60);
  },

  win() {
    try { return wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync(); }
    catch (e) { return wx.getSystemInfoSync(); }
  },

  boot() {
    const q = wx.createSelectorQuery();
    q.select('#game').fields({ node: true, size: true }).exec((res) => {
      if (!res || !res[0] || !res[0].node) { console.error('GJ: canvas node missing'); return; }
      const canvas = res[0].node;
      const info = this.win();
      const dpr = Math.min(3, info.pixelRatio || 2);
      canvas.width = Math.round(res[0].width * dpr);
      canvas.height = Math.round(res[0].height * dpr);
      const ctx = canvas.getContext('2d');
      const px = canvas.width / 390;
      const viewH = canvas.height / px;
      this._cssW = res[0].width;

      const G = globalThis;
      const engine = G.GJ_ENGINE();
      let saved = null;
      try { saved = wx.getStorageSync(SAVE_KEY); } catch (e) { }
      let fresh = false;
      if (!(saved && engine.load(saved))) { engine.newGame(); fresh = true; }

      const images = {};
      const ui = G.GJ_UI({
        ctx: ctx, engine: engine, images: images,
        save: function () { try { wx.setStorageSync(SAVE_KEY, engine.serialize()); } catch (e) { } }
      });
      ui.setViewport(390, viewH, px);
      this.engine = engine; this.ui = ui; this.canvas = canvas; this.ctx = ctx; this.px = px;

      this.loadImages(canvas, images, () => {
        const loop = () => {
          ctx.setTransform(px, 0, 0, px, 0, 0);
          ui.draw();
          canvas.requestAnimationFrame(loop);
        };
        canvas.requestAnimationFrame(loop);
        if (fresh) {
          ui.openDialog(101, () => {
            ui.toast('闪电 ∞ · 随便点', 'good');
            try { wx.setStorageSync(SAVE_KEY, engine.serialize()); } catch (e) { }
          });
        }
      });
    });
  },

  loadImages(canvas, images, cb) {
    const M = globalThis.GJ_DATA.manifest;
    const list = [['icons', M.icons.img], ['faces', M.faces.img]];
    Object.keys(M.ui).forEach(k => list.push(['ui:' + k, M.ui[k]]));
    Object.keys(M.pics).forEach(k => list.push(['pic:' + k, M.pics[k]]));
    Object.keys(M.room).forEach(k => list.push(['room:' + k, M.room[k]]));
    let left = list.length;
    const done = () => { if (--left === 0) cb(); };
    list.forEach(pair => {
      const im = canvas.createImage();
      im.onload = () => { images[pair[0]] = im; done(); };
      im.onerror = (e) => { console.warn('GJ: image failed', pair[1], e); done(); };
      im.src = '/' + pair[1];
    });
    if (!list.length) cb();
  },

  toLogical(t) {
    const s = 390 / this._cssW;
    return { x: t.x * s, y: t.y * s };
  },
  onTouchStart(e) {
    if (!this.ui) return;
    const p = this.toLogical(e.touches[0]);
    this._last = p;
    this.ui.pointerDown(p.x, p.y);
  },
  onTouchMove(e) {
    if (!this.ui) return;
    const p = this.toLogical(e.touches[0]);
    this._last = p;
    this.ui.pointerMove(p.x, p.y);
  },
  onTouchEnd(e) {
    if (!this.ui) return;
    const t = (e.changedTouches && e.changedTouches[0]) || e.touches[0];
    const p = t ? this.toLogical(t) : this._last;
    if (p) this.ui.pointerUp(p.x, p.y);
  },
  onTouchCancel() {
    if (this.ui && this._last) this.ui.pointerUp(this._last.x, this._last.y);
  }
});
