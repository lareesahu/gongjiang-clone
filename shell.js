/* H5 shell: boots the shared core + renderer on a full-screen 2D canvas. */
(function (g) {
  var canvas = document.getElementById('game');
  var ctx = canvas.getContext('2d');
  var DATA = g.GJ_DATA, M = DATA.manifest;
  var SAVE_KEY = 'gongjiang_clone_save_v1';
  var LOGW = 390;

  var images = {};
  var engine = g.GJ_ENGINE();
  var saved = null;
  try { saved = localStorage.getItem(SAVE_KEY); } catch (e) { }
  var fresh = false;
  if (!(saved && engine.load(saved))) { engine.newGame(); fresh = true; }

  var ui = g.GJ_UI({
    ctx: ctx, engine: engine, images: images,
    save: function () { try { localStorage.setItem(SAVE_KEY, engine.serialize()); } catch (e) { } }
  });

  /* ---- viewport ---- */
  var view = { w: LOGW, h: 844, px: 1 };
  function resize() {
    var wrap = document.getElementById('wrap');
    var rect = wrap.getBoundingClientRect();
    var dpr = Math.min(3, g.devicePixelRatio || 1);
    var pw = Math.round(rect.width * dpr), ph = Math.round(rect.height * dpr);
    canvas.width = pw; canvas.height = ph;
    var px = pw / LOGW;
    view.w = LOGW; view.h = ph / px; view.px = px;
    ui.setViewport(view.w, view.h, px);
  }
  g.addEventListener('resize', resize);

  /* ---- image loading from the manifest ---- */
  function loadAll(cb) {
    var list = [];
    list.push(['icons', M.icons.img], ['faces', M.faces.img]);
    for (var k in M.ui) list.push(['ui:' + k, M.ui[k]]);
    for (var k2 in M.pics) list.push(['pic:' + k2, M.pics[k2]]);
    for (var k3 in M.room) list.push(['room:' + k3, M.room[k3]]);
    var left = list.length;
    list.forEach(function (pair) {
      var im = new Image();
      im.onload = im.onerror = function () { images[pair[0]] = im; if (--left === 0) cb(); };
      im.src = pair[1];
    });
    if (!list.length) cb();
  }

  /* ---- input ---- */
  function pos(e) {
    var r = canvas.getBoundingClientRect();
    var cx = (e.clientX !== undefined ? e.clientX : (e.touches && e.touches[0] ? e.touches[0].clientX : 0));
    var cy = (e.clientY !== undefined ? e.clientY : (e.touches && e.touches[0] ? e.touches[0].clientY : 0));
    return { x: (cx - r.left) / r.width * view.w, y: (cy - r.top) / r.height * view.h };
  }
  var down = false;
  canvas.addEventListener('pointerdown', function (e) { e.preventDefault(); down = true; var p = pos(e); ui.pointerDown(p.x, p.y); });
  canvas.addEventListener('pointermove', function (e) { if (!down) return; var p = pos(e); ui.pointerMove(p.x, p.y); });
  canvas.addEventListener('pointerup', function (e) { if (!down) return; down = false; var p = pos(e); ui.pointerUp(p.x, p.y); });
  canvas.addEventListener('pointercancel', function () { if (down) { down = false; ui.pointerUp(0, 0); } });
  document.addEventListener('touchmove', function (e) { e.preventDefault(); }, { passive: false });

  g.GJ_APP = { engine: engine, ui: ui, view: view, images: images };

  function frame() {
    ctx.setTransform(view.px, 0, 0, view.px, 0, 0);
    ui.draw();
    requestAnimationFrame(frame);
  }

  resize();
  loadAll(function () {
    g.GJ_APP.ready = true;
    requestAnimationFrame(frame);
    if (fresh) {
      // chapter 1 opens with 苏雪 waking up in 1988
      ui.openDialog(101, function () { ui.toast('闪电 ∞ · 随便点', 'good'); try { localStorage.setItem(SAVE_KEY, engine.serialize()); } catch (e) { } });
    }
  });
})(window);
