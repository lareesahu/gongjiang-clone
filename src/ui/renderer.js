/* Canvas 2D renderer + input for the 工匠小能手 clone.
 * Logical design space is 390 wide; height follows the device aspect ratio.
 * Shared by the H5 shell and the WeChat Mini Program shell. */
(function (g) {
  var DATA = g.GJ_DATA, M = DATA.manifest;
  var FONT = '"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans CJK SC",sans-serif';
  var PAL = {
    cream: '#FFF6E4', cream2: '#F7E7CB', paper: '#F6E7CA', wood: '#B77A3E', woodDark: '#8A5524',
    woodLight: '#D9A667', brown: '#5B3A1A', text: '#4B2E12', sub: '#8C6B49', gold: '#F5B33F',
    orange: '#EE8A2B', green: '#79B457', red: '#E05243', white: '#FFFFFF', shadow: 'rgba(60,34,10,0.18)'
  };

  function createUI(env) {
    var ctx = env.ctx, eng = env.engine, W = 390, H = 844, DPR = 1;
    var ui = { screen: 'board', regions: [], drag: null, press: null, panel: null, dialog: null, levelUp: null, toasts: [], L: {}, t: 0 };
    var imgs = env.images || {};
    var onSave = env.save || function () {};

    /* ---------------- primitives ---------------- */
    function rr(x, y, w, h, r) {
      r = Math.min(r, w / 2, h / 2);
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    }
    function fillRR(x, y, w, h, r, color) { rr(x, y, w, h, r); ctx.fillStyle = color; ctx.fill(); }
    function strokeRR(x, y, w, h, r, color, lw) { rr(x, y, w, h, r); ctx.strokeStyle = color; ctx.lineWidth = lw || 2; ctx.stroke(); }
    function setFont(size, bold) { ctx.font = (bold ? 'bold ' : '') + size + 'px ' + FONT; }
    function text(str, x, y, size, color, align, bold) {
      setFont(size, bold); ctx.fillStyle = color; ctx.textAlign = align || 'left'; ctx.textBaseline = 'middle';
      ctx.fillText(str, x, y);
    }
    function textW(str, size, bold) { setFont(size, bold); return ctx.measureText(str).width; }
    function wrap(str, maxW, size, bold) {
      setFont(size, bold);
      var lines = [], cur = '';
      for (var i = 0; i < str.length; i++) {
        var ch = str[i];
        if (ch === '\n') { lines.push(cur); cur = ''; continue; }
        if (ctx.measureText(cur + ch).width > maxW && cur) { lines.push(cur); cur = ch; } else cur += ch;
      }
      if (cur) lines.push(cur);
      return lines;
    }
    function img(key) { var im = imgs[key]; return (im && im.__ready !== false) ? im : null; }
    function drawImg(key, x, y, w, h) { var im = img(key); if (im) ctx.drawImage(im, x, y, w, h); }
    function uiImg(name, x, y, w, h) { drawImg('ui:' + name, x, y, w, h); }
    function sprite(atlasKey, name, x, y, size) {
      var a = M[atlasKey], r = a.sprites[name]; if (!r) return false;
      var im = img(atlasKey); if (!im) return false;
      ctx.drawImage(im, r[0], r[1], r[2], r[2], x, y, size, size);
      return true;
    }
    function region(x, y, w, h, act, arg) { ui.regions.push({ x: x, y: y, w: w, h: h, act: act, arg: arg }); }
    function hit(x, y) {
      for (var i = ui.regions.length - 1; i >= 0; i--) {
        var r = ui.regions[i];
        if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return r;
      }
      return null;
    }
    function toast(msg, kind) {
      ui.toasts.push({ text: msg, until: Date.now() + 1800, kind: kind || 'info' });
      if (ui.toasts.length > 3) ui.toasts.shift();
    }

    /* ---------------- layout ---------------- */
    function layout() {
      var L = {};
      L.H = H;
      L.xp = { x: 66, y: 50, w: 174, h: 11 };
      L.energy = { x: 252, y: 12, w: 126, h: 27 };
      L.gem = { x: 252, y: 44, w: 60, h: 24 };
      L.coin = { x: 317, y: 44, w: 61, h: 24 };
      L.navH = 74;
      L.top = 188;
      L.orderY = 78; L.orderH = 98;
      var avail = H - L.top - L.navH - 10;
      var gap = 3;
      var cell = Math.floor((avail - 18 - gap * 8) / 9);
      cell = Math.max(28, Math.min(46, cell));
      L.cell = cell; L.gap = gap;
      L.gw = 7 * cell + 6 * gap; L.gh = 9 * cell + 8 * gap;
      L.x0 = Math.round((W - L.gw) / 2);
      L.y0 = Math.round(L.top + Math.max(0, (avail - L.gh - 18) / 2) + 8);
      L.frame = { x: L.x0 - 9, y: L.y0 - 9, w: L.gw + 18, h: L.gh + 18 };
      L.taskBarY = Math.min(H - L.navH - 40, L.frame.y + L.frame.h + 8);
      ui.L = L;
      return L;
    }
    function cellAt(x, y) {
      var L = ui.L, cell = L.cell, gap = L.gap;
      var c = Math.floor((x - L.x0) / (cell + gap)), r = Math.floor((y - L.y0) / (cell + gap));
      if (c < 0 || c > 6 || r < 0 || r > 8) return -1;
      var cx = L.x0 + c * (cell + gap), cy = L.y0 + r * (cell + gap);
      if (x < cx || x > cx + cell || y < cy || y > cy + cell) return -1;
      return r * 7 + c;
    }

    /* ---------------- shared chrome: HUD ---------------- */
    function drawHud() {
      var S = eng.state, L = ui.L;
      // avatar
      var ax = 34, ay = 42, ar = 22;
      ctx.save();
      ctx.beginPath(); ctx.arc(ax, ay, ar, 0, Math.PI * 2); ctx.clip();
      ctx.fillStyle = '#EBD5AE'; ctx.fillRect(ax - ar, ay - ar, ar * 2, ar * 2);
      var pf = img('ui:dl_portrait');
      if (pf) {
        var sc = Math.max((ar * 2) / pf.width, (ar * 2) / pf.height);
        ctx.drawImage(pf, ax - pf.width * sc / 2, ay - pf.height * sc / 2 - 2, pf.width * sc, pf.height * sc);
      } else ctx.fillStyle = PAL.woodLight, ctx.fillRect(ax - ar, ay - ar, ar * 2, ar * 2);
      ctx.restore();
      ctx.beginPath(); ctx.arc(ax, ay, ar, 0, Math.PI * 2); ctx.strokeStyle = PAL.wood; ctx.lineWidth = 3; ctx.stroke();
      // level badge
      fillRR(ax + 8, ay + 8, 22, 18, 9, PAL.orange);
      strokeRR(ax + 8, ay + 8, 22, 18, 9, '#FFFFFF', 1.5);
      text(String(S.level), ax + 19, ay + 17.5, 11, '#FFFFFF', 'center', true);
      // xp bar
      var lv = DATA.levels[Math.min(S.level - 1, DATA.levels.length - 1)];
      var need = lv ? lv[1] : 1;
      fillRR(L.xp.x, L.xp.y, L.xp.w, L.xp.h, 5.5, 'rgba(91,58,26,0.25)');
      var frac = Math.max(0, Math.min(1, S.xp / need));
      if (frac > 0.02) fillRR(L.xp.x, L.xp.y, Math.max(11, L.xp.w * frac), L.xp.h, 5.5, PAL.orange);
      text(S.xp + '/' + need, L.xp.x + L.xp.w, L.xp.y + L.xp.h + 9, 9, PAL.sub, 'right', false);
      // energy pill (∞ when INFINITE_ENERGY)
      uiImg('capsule3', L.energy.x, L.energy.y, L.energy.w, L.energy.h);
      uiImg('bolt', L.energy.x + 5, L.energy.y + 2, 23, 23);
      text(eng.energyDisplay(), L.energy.x + 40, L.energy.y + 13.5, 17, '#FFF3C9', 'left', true);
      // gem + coin pills
      uiImg('capsule3', L.gem.x, L.gem.y, L.gem.w, L.gem.h);
      uiImg('gem', L.gem.x + 1, L.gem.y + 1, 22, 22);
      text(String(S.gems), L.gem.x + 25, L.gem.y + 12, 12, '#FFF3C9', 'left', true);
      uiImg('capsule3', L.coin.x, L.coin.y, L.coin.w, L.coin.h);
      uiImg('bill', L.coin.x + 1, L.coin.y + 1, 22, 22);
      text(shortNum(S.coins), L.coin.x + 25, L.coin.y + 12, 12, '#FFF3C9', 'left', true);
      // level name
      var lvNames = ['','学徒','小工','伙计','掌柜','老板'];
    }
    function shortNum(n) { return n >= 100000 ? Math.floor(n / 1000) + 'k' : String(n); }

    /* ---------------- board screen ---------------- */
    function drawOrders() {
      var S = eng.state, L = ui.L;
      var n = S.orders.length, shown = Math.min(2, n);
      var gap = 4, cw = (W - 16 - gap) / 2, ch = L.orderH, y = L.orderY;
      for (var k = 0; k < n && k < 2; k++) {
        var o = S.orders[k], x = 8 + k * (cw + gap);
        // card
        ctx.save();
        ctx.shadowColor = PAL.shadow; ctx.shadowBlur = 8; ctx.shadowOffsetY = 3;
        fillRR(x, y, cw, ch, 14, '#FFFBEF');
        ctx.restore();
        strokeRR(x + 0.5, y + 0.5, cw - 1, ch - 1, 14, '#D7B183', 1.5);
        // header: customer name + timer
        var cust = o.cust || '街坊';
        text(cust, x + 12, y + 17, 12.5, PAL.text, 'left', true);
        if (!o.fixed && o.expires) {
          var total = (DATA.meta.orderReplaceSec * 1000), left = Math.max(0, o.expires - Date.now());
          var bw = 56, bx = x + cw - bw - 12, by = y + 13;
          fillRR(bx, by, bw, 6, 3, 'rgba(91,58,26,0.18)');
          fillRR(bx, by, Math.max(4, bw * Math.min(1, left / total)), 6, 3, left < 5 * 60000 ? PAL.red : PAL.green);
          text(fmtTime(left), bx - 5, y + 17, 9.5, PAL.sub, 'right', false);
        }
        // item slots
        var slots = o.slots, sw = 44;
        var totalW = slots.length * sw;
        var sx = x + (cw - totalW) / 2;
        for (var j = 0; j < slots.length; j++) {
          var sl = slots[j], d = eng.def(sl.id);
          var cx = sx + j * sw + sw / 2, cy = y + 50;
          fillRR(cx - 21, cy - 21, 42, 42, 10, '#F4E3C5');
          if (d) sprite('icons', d[4], cx - 19, cy - 19, 38);
          // count badge
          var have = countOnBoard(sl.id);
          fillRR(cx + 8, cy + 8, 16, 14, 5, have >= sl.need ? PAL.green : PAL.red);
          text('×' + sl.need, cx + 16, cy + 15.5, 9.5, '#FFFFFF', 'center', true);
        }
        // reward
        uiImg('bill', x + cw - 58, y + ch - 25, 18, 18);
        text(String(o.reward), x + cw - 37, y + ch - 16, 13, '#9A6418', 'left', true);
        region(x, y, cw, ch, 'deliver', k);
      }
    }
    function countOnBoard(id) {
      var b = eng.state.board, c = 0;
      for (var i = 0; i < b.length; i++) if (b[i] && b[i].id === id) c++;
      return c;
    }
    function fmtTime(ms) {
      var s = Math.ceil(ms / 1000); if (s < 60) return s + '秒';
      if (s < 3600) return Math.floor(s / 60) + '分';
      return Math.floor(s / 3600) + '时';
    }
    function missingText(o) {
      var need = {};
      o.slots.forEach(function (s) { need[s.id] = (need[s.id] || 0) + s.need; });
      var out = [];
      for (var k in need) {
        var have = countOnBoard(+k), miss = need[k] - have;
        if (miss > 0) { var d = eng.def(+k); out.push((d ? d[0] : k) + '×' + miss); }
      }
      return out.length ? '还差 ' + out.join('、') : '';
    }

    function drawBoard() {
      var S = eng.state, L = ui.L, cell = L.cell, gap = L.gap;
      // frame
      ctx.save();
      ctx.shadowColor = 'rgba(60,34,10,0.28)'; ctx.shadowBlur = 12; ctx.shadowOffsetY = 4;
      fillRR(L.frame.x, L.frame.y, L.frame.w, L.frame.h, 18, PAL.wood);
      ctx.restore();
      fillRR(L.frame.x + 4, L.frame.y + 4, L.frame.w - 8, L.frame.h - 8, 14, PAL.woodDark);
      fillRR(L.frame.x + 7, L.frame.y + 7, L.frame.w - 14, L.frame.h - 14, 12, '#EED9B4');
      // cells
      for (var i = 0; i < 63; i++) {
        var r = Math.floor(i / 7), c = i % 7;
        var x = L.x0 + c * (cell + gap), y = L.y0 + r * (cell + gap);
        fillRR(x, y, cell, cell, 7, '#FBF1DE');
        fillRR(x + 3, y + cell - 6, cell - 6, 3, 1.5, 'rgba(160,120,70,0.18)');
        region(x, y, cell, cell, 'cell', i);
      }
      // items
      var dragging = ui.drag && ui.drag.moved ? ui.drag.cell : -1;
      for (var j = 0; j < 63; j++) {
        var it = S.board[j]; if (!it || j === dragging) continue;
        drawItem(it, j, 0, 0, 1);
      }
      // dragged item
      if (dragging >= 0) {
        var dit = S.board[dragging];
        var tgt = cellAt(ui.drag.x, ui.drag.y);
        if (tgt >= 0) { // highlight target
          var tr = Math.floor(tgt / 7), tc = tgt % 7;
          strokeRR(L.x0 + tc * (cell + gap), L.y0 + tr * (cell + gap), cell, cell, 7, PAL.orange, 2.5);
        }
        if (dit) drawItem(dit, dragging, ui.drag.x, ui.drag.y, 1.12);
      }
      // task strip
      var cur = eng.currentTask();
      if (cur) {
        var ty = L.taskBarY;
        fillRR(12, ty, W - 24, 32, 12, '#FFF8EA');
        strokeRR(12.5, ty + 0.5, W - 25, 31, 12, '#D7B183', 1.2);
        fillRR(20, ty + 6, 56, 20, 8, PAL.orange);
        text('改造', 48, ty + 16.5, 11, '#FFFFFF', 'center', true);
        text(cur.task.desc, 84, ty + 16.5, 12, PAL.text, 'left', true);
        uiImg('bill', W - 78, ty + 7, 18, 18);
        text(String(cur.task.cost), W - 56, ty + 16.5, 12, cur.state.can ? '#9A6418' : PAL.red, 'left', true);
        region(12, ty, W - 24, 32, 'tab', 'room');
      } else {
        text('第一章 · 杂货铺 翻修完成', W / 2, L.taskBarY + 14, 12, PAL.sub, 'center', true);
      }
    }
    function drawItem(it, idx, dx, dy, scale) {
      var L = ui.L, cell = L.cell, gap = L.gap, d = eng.def(it.id);
      if (!d) return;
      var r = Math.floor(idx / 7), c = idx % 7;
      var x = L.x0 + c * (cell + gap), y = L.y0 + r * (cell + gap);
      var size = cell * 1.06 * scale, cx = x + cell / 2 + dx, cy = y + cell / 2 + dy;
      if (it.nextTapAt && it.nextTapAt > Date.now() && d[5]) {
        // cooldown veil
        ctx.save(); ctx.globalAlpha = 0.45; sprite('icons', d[4], cx - size / 2, cy - size / 2, size); ctx.restore();
        var frac = 1 - (it.nextTapAt - Date.now()) / (d[11] * 1000);
        ctx.beginPath(); ctx.arc(cx, cy + cell * 0.32, cell * 0.12, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0, Math.min(1, frac)));
        ctx.strokeStyle = PAL.orange; ctx.lineWidth = 2; ctx.stroke();
      } else {
        if (scale > 1) { ctx.save(); ctx.shadowColor = 'rgba(60,34,10,0.3)'; ctx.shadowBlur = 10; ctx.shadowOffsetY = 4; }
        sprite('icons', d[4], cx - size / 2, cy - size / 2, size);
        if (scale > 1) ctx.restore();
      }
      if (d[5]) {
        // producer: bolt badge + stock bar
        uiImg('bolt', cx - cell * 0.28, cy + cell * 0.12, cell * 0.34, cell * 0.34);
        text(eng.INF ? '∞' : String(it.stock), cx + cell * 0.04, cy + cell * 0.29, Math.max(9, cell * 0.26), '#8A3D0E', 'left', true);
        var frac2 = eng.INF ? 1 : Math.max(0, Math.min(1, it.stock / d[9]));
        fillRR(cx - cell * 0.34, y + cell - 5, cell * 0.68, 3, 1.5, 'rgba(91,58,26,0.22)');
        fillRR(cx - cell * 0.34, y + cell - 5, cell * 0.68 * frac2, 3, 1.5, PAL.green);
      }
    }

    /* ---------------- nav ---------------- */
    function drawNav() {
      var L = ui.L, ny = H - L.navH, tabs = [
        { k: 'room', label: '杂货铺' }, { k: 'board', label: '合成' }, { k: 'shop', label: '商城' }, { k: 'story', label: '剧情' }
      ];
      fillRR(0, ny, W, L.navH + 20, 20, '#7C4E22');
      fillRR(0, ny + 4, W, L.navH + 16, 20, '#8E5B28');
      var tw = W / 4;
      for (var i = 0; i < 4; i++) {
        var t = tabs[i], cx = tw * i + tw / 2, cy = ny + L.navH / 2 + 1;
        var on = ui.screen === t.k;
        if (on) fillRR(cx - 40, ny + 9, 80, L.navH - 17, 14, '#FFF1D6');
        drawNavIcon(t.k, cx, cy - 12, on);
        text(t.label, cx, cy + 20, 11.5, on ? '#8A3D0E' : '#F3D9AE', 'center', on);
        region(tw * i, ny, tw, L.navH, 'tab', t.k);
      }
    }
    function drawNavIcon(kind, cx, cy, on) {
      var col = on ? '#9A4A12' : '#F3D9AE';
      ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 2.2; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.beginPath();
      if (kind === 'room') { // little shop house
        ctx.moveTo(cx - 13, cy + 1); ctx.lineTo(cx, cy - 11); ctx.lineTo(cx + 13, cy + 1);
        ctx.moveTo(cx - 9, cy + 1); ctx.lineTo(cx - 9, cy + 12); ctx.lineTo(cx + 9, cy + 12); ctx.lineTo(cx + 9, cy + 1);
        ctx.moveTo(cx - 3, cy + 12); ctx.lineTo(cx - 3, cy + 4); ctx.lineTo(cx + 3, cy + 4); ctx.lineTo(cx + 3, cy + 12);
        ctx.stroke();
      } else if (kind === 'board') { // 2x2 tiles
        for (var a = 0; a < 2; a++) for (var b = 0; b < 2; b++) {
          ctx.strokeRect(cx - 13 + b * 14, cy - 12 + a * 13, 11, 10);
        }
      } else if (kind === 'shop') { // bag
        ctx.moveTo(cx - 11, cy - 4); ctx.lineTo(cx + 11, cy - 4); ctx.lineTo(cx + 13, cy + 13); ctx.lineTo(cx - 13, cy + 13); ctx.closePath(); ctx.stroke();
        ctx.beginPath(); ctx.arc(cx, cy - 4, 6, Math.PI, 0); ctx.stroke();
      } else { // story: speech bubble
        ctx.moveTo(cx - 13, cy - 9); ctx.lineTo(cx + 13, cy - 9); ctx.lineTo(cx + 13, cy + 6); ctx.lineTo(cx - 1, cy + 6);
        ctx.lineTo(cx - 8, cy + 12); ctx.lineTo(cx - 7, cy + 6); ctx.lineTo(cx - 13, cy + 6); ctx.closePath(); ctx.stroke();
      }
    }

    /* ---------------- room screen ---------------- */
    function drawRoom() {
      var L = ui.L;
      var S = eng.state;
      if (!ui.dialog) {
        // title + currencies
        text('杂货铺 · 翻修', 18, 92, 19, PAL.text, 'left', true);
        uiImg('gem', W - 96, 82, 18, 18); text(String(S.gems), W - 75, 91, 12, PAL.sub, 'left', true);
        uiImg('bill', W - 48, 82, 18, 18); text(String(S.coins), W - 27, 91, 12, '#9A6418', 'left', true);
      }
      // room viewport
      var vx = 8, vy = 108, vw = W - 16, vh = H - 108 - 74 - 150;
      fillRR(vx, vy, vw, vh, 16, '#E7D3AF');
      ctx.save(); rr(vx, vy, vw, vh, 16); ctx.clip();
      // backdrop gradient inside the viewport
      var grd = ctx.createLinearGradient(0, vy, 0, vy + vh);
      grd.addColorStop(0, '#F1DFBE'); grd.addColorStop(1, '#DCC194');
      ctx.fillStyle = grd; ctx.fillRect(vx, vy, vw, vh);
      // layers
      var s = Math.min(vw / 1440, 0.36);
      var cx = vx + vw / 2, cy = vy + vh / 2 + 40;
      var layers = eng.roomLayers();
      for (var i = 0; i < layers.length; i++) {
        var ly = layers[i]; if (!ly.visible) continue;
        var im = img('room:' + ly.order); if (!im) continue;
        var lx = cx + (ly.x - ly.w / 2) * s;
        var lyy = cy - (ly.y + ly.h / 2) * s;
        ctx.drawImage(im, lx, lyy, ly.w * s, ly.h * s);
      }
      ctx.restore();
      strokeRR(vx + 0.5, vy + 0.5, vw - 1, vh - 1, 16, '#C9A16B', 1.5);
      // task card (not drawn while a dialogue is open: the dialogue curtain covers it)
      var cty = vy + vh + 8, cth = H - 74 - 8 - cty;
      if (ui.dialog) return;
      fillRR(vx, cty, vw, cth, 16, '#FFFBEF');
      strokeRR(vx + 0.5, cty + 0.5, vw - 1, cth - 1, 16, '#D7B183', 1.5);
      var cur = eng.currentTask();
      if (cur) {
        var t = cur.task, st = cur.state;
        var doneN = DATA.room.tasks.filter(function (x) { return !!S.tasksDone[x.id]; }).length;
        text(t.desc, vx + 14, cty + 22, 14.5, PAL.text, 'left', true);
        text('第 ' + Math.min(doneN + 1, DATA.room.tasks.length) + ' / ' + DATA.room.tasks.length + ' 项', vx + vw - 14, cty + 22, 10.5, PAL.sub, 'right', false);
        // cost row
        uiImg('bill', vx + 14, cty + 38, 20, 20);
        text(String(t.cost) + ' 钞票', vx + 38, cty + 48, 12.5, st.can ? '#9A6418' : PAL.red, 'left', true);
        text('+ ' + t.exp + ' 经验', vx + 120, cty + 48, 12.5, PAL.sub, 'left', true);
        // button
        var bw = 96, bh = 38, bx = vx + vw - bw - 14, by = cty + cth - bh - 12;
        if (st.done) text('已完成', bx + bw / 2, by + bh / 2, 12, PAL.sub, 'center', true);
        else if (st.can) {
          fillRR(bx, by, bw, bh, 14, PAL.orange);
          fillRR(bx + 2, by + 2, bw - 4, bh * 0.42, 12, 'rgba(255,255,255,0.20)');
          text('开始改造', bx + bw / 2, by + bh / 2, 14, '#FFFFFF', 'center', true);
          region(bx, by, bw, bh, 'task', t.id);
        } else if (!st.preOk) {
          fillRR(bx, by, bw, bh, 14, '#D9C7AC'); text('先完成上一项', bx + bw / 2, by + bh / 2, 12, '#7E6A4E', 'center', true);
        } else {
          fillRR(bx, by, bw, bh, 14, '#D9C7AC'); text('钞票不够', bx + bw / 2, by + bh / 2, 12, '#7E6A4E', 'center', true);
        }
        text(t.before && !S.dialogsSeen[t.before] ? '翻修前先听她说几句' : '', vx + 14, cty + cth - 16, 10.5, PAL.sub, 'left', false);
      } else {
        text('杂货铺已经翻修一新', vx + vw / 2, cty + cth / 2, 14, PAL.sub, 'center', true);
      }
    }
    function shortDialogTitle(id) { var sc = eng.script(id); return sc ? ('剧情 · ' + (sc.lines[0] ? sc.lines[0].t.slice(0, 10) : '')) : ''; }

    /* ---------------- shop screen ---------------- */
    function drawShop() {
      text('商城', 18, 92, 19, PAL.text, 'left', true);
      var S = eng.state;
      uiImg('gem', W - 96, 82, 18, 18); text(String(S.gems), W - 75, 91, 12, PAL.sub, 'left', true);
      uiImg('bill', W - 48, 82, 18, 18); text(String(S.coins), W - 27, 91, 12, '#9A6418', 'left', true);
      // infinite-energy banner (the one thing that differs from the original shop)
      fillRR(12, 106, W - 24, 30, 12, '#FFF1D6');
      strokeRR(12.5, 106.5, W - 25, 29, 12, '#E2B878', 1.2);
      uiImg('bolt', 20, 110, 22, 22);
      text('闪电 ∞ 已开启 · 能量礼包不用买', 48, 121.5, 12, '#8A3D0E', 'left', true);
      var offers = DATA.shop, cols = 2, cw = (W - 24 - 10) / 2, ch = 104, y0 = 148;
      for (var i = 0; i < offers.length; i++) {
        var o = offers[i], x = 12 + (i % cols) * (cw + 10), y = y0 + Math.floor(i / cols) * (ch + 10);
        fillRR(x, y, cw, ch, 14, '#FFFBEF');
        strokeRR(x + 0.5, y + 0.5, cw - 1, ch - 1, 14, '#D7B183', 1.5);
        // pack title (names are "迷你钻石礼包" … keep the first 4 chars for the badge row)
        text(o.name, x + 10, y + 17, 11.5, PAL.text, 'left', true);
        // reward: icon + amount
        var rw = o.reward[0];
        var icon = rw && rw[0] === 2 ? 'gem' : (rw && rw[0] === 3 ? 'bill' : 'bolt');
        uiImg(icon, x + cw / 2 - 24, y + 30, 34, 34);
        text(rw ? String(rw[1]) : '', x + cw / 2 + 16, y + 48, 16, '#9A6418', 'left', true);
        if (o.tag) {
          var tw = textW(o.tag, 9.5, true) + 12;
          fillRR(x + cw - tw - 8, y + 8, tw, 16, 8, PAL.orange);
          text(o.tag, x + cw - tw / 2 - 8, y + 16.5, 9.5, '#FFFFFF', 'center', true);
        }
        // price button (not wired — prototype)
        fillRR(x + 10, y + ch - 30, cw - 20, 22, 11, '#E7D4B6');
        text('¥' + (o.yuan % 1 === 0 ? o.yuan : o.yuan.toFixed(2)) + ' · 原型不支付', x + cw / 2, y + ch - 19, 10, '#7E6A4E', 'center', true);
        region(x, y, cw, ch, 'shopBuy', o.id);
      }
      text('原版的钻石礼包价格就在这里；这个私人版本不接支付。', W / 2, y0 + 3 * (ch + 10) + 8, 10.5, PAL.sub, 'center', false);
    }

    /* ---------------- story screen ---------------- */
    function drawStory() {
      text('剧情 · 第一章 重启杂货铺', 18, 92, 17, PAL.text, 'left', true);
      var S = eng.state, ids = [101], seen = {};
      DATA.room.tasks.forEach(function (t) { if (t.before) ids.push(t.before); if (t.after) ids.push(t.after); });
      var y = 116;
      for (var i = 0; i < ids.length && y < H - 90; i++) {
        var id = ids[i]; if (seen[id]) continue; seen[id] = 1;
        var sc = eng.script(id); if (!sc) continue;
        var title = sc.lines[0] ? sc.lines[0].t.slice(0, 14) : ('剧情 ' + id);
        fillRR(12, y, W - 24, 40, 12, '#FFFBEF');
        strokeRR(12.5, y + 0.5, W - 25, 39, 12, '#D7B183', 1.2);
        text(title, 24, y + 20, 12.5, PAL.text, 'left', false);
        text('▶', W - 28, y + 20, 12, PAL.orange, 'center', true);
        region(12, y, W - 24, 40, 'replay', id);
        y += 46;
      }
    }

    /* ---------------- dialog overlay ----------------
       Matches the original DialogUI package: cream MessagePanel + white outline bubble with the
       tail to the left, the Npc portrait in a ring (DialogUI/Npc), a typewriter text index (the
       original DialogueController._textIndex: a tap finishes the typing, the next tap advances)
       and the original fast-forward skip button (DialogUI atlas p05, BubbleDialogueController._skip):
       one tap skips the whole dialogue, same as SkipDialog(). */
    var DIALOG_CPS = 34;             /* typewriter chars per second */
    function openDialog(id, onDone) {
      var sc = eng.script(id);
      if (!sc || !sc.lines.length) { if (onDone) onDone(); return; }
      ui.dialog = { id: id, lines: sc.lines, i: 0, onDone: onDone, pic: null, t0: Date.now() };
      if (eng.state) eng.state.dialogsSeen[id] = true;
      if (sc.lines[0].p) ui.dialog.pic = sc.lines[0].p;
    }
    function dialogShown(d) {
      var full = d.lines[d.i].t.length;
      if (d.t0 < 0) return full;                       /* tap already finished this line */
      var n = Math.floor((Date.now() - d.t0) / 1000 * DIALOG_CPS);
      return n >= full ? full : n;
    }
    function advanceDialog() {
      var d = ui.dialog; if (!d) return;
      if (d.t0 >= 0 && dialogShown(d) < d.lines[d.i].t.length) { d.t0 = -1; return; }
      d.i++;
      if (d.i >= d.lines.length) {
        ui.dialog = null;
        if (d.onDone) d.onDone();
        onSave();
        return;
      }
      d.t0 = Date.now();
      if (d.lines[d.i].p) d.pic = d.lines[d.i].p;
    }
    function drawDialog() {
      var d = ui.dialog, i;
      ctx.fillStyle = 'rgba(40,24,8,0.55)'; ctx.fillRect(0, 0, W, H);
      if (d.pic) {
        var im = img('pic:' + d.pic);
        var pw = W - 36, ph = pw * 440 / 792, py = 64;
        if (im) {
          ctx.save(); rr(18, py, pw, ph, 14); ctx.clip();
          ctx.drawImage(im, 18, py, pw, ph); ctx.restore();
          strokeRR(18, py, pw, ph, 14, '#F1D9AC', 2);
        }
      }
      var line = d.lines[d.i];
      /* MessagePanel + white outline bubble with tail (original DialogUI atlas) */
      var px = 104, py2 = H - 186, pw2 = W - px - 12, ph2 = 116;
      uiImg('dl_bubble', px, py2, pw2, ph2);
      uiImg('dl_rect', px - 7, py2 - 6, pw2 + 14, ph2 + 11);
      /* Npc portrait in the round plate + ring (left, where the bubble tail points) */
      var cr = 45, cx = 58, cy = H - 122;
      uiImg('dl_circle', cx - cr, cy - cr, cr * 2, cr * 2);
      if (M.faces.sprites[line.f]) {
        ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, cr - 5, 0, Math.PI * 2); ctx.clip();
        var fs = cr * 2 * 1.06; sprite('faces', line.f, cx - fs / 2, cy - fs / 2 + 6, fs);
        ctx.restore();
      } else {
        text((line.n || '苏雪').slice(0, 1), cx, cy, 32, '#8A5A2B', 'center', true);
      }
      uiImg('dl_ring', cx - cr - 2, cy - cr - 2, cr * 2 + 4, cr * 2 + 4);
      /* speaker name + typewriter text */
      if (line.n) text(line.n, px + 18, py2 + 21, 12.5, '#8A5A2B', 'left', true);
      var shown = dialogShown(d);
      var lines = wrap(line.t.slice(0, shown), pw2 - 36, 13.5, false);
      for (i = 0; i < lines.length && i < 4; i++) {
        text(lines[i], px + 18, py2 + 42 + i * 19, 13.5, PAL.text, 'left', false);
      }
      /* original fast-forward skip button: one tap = skip the whole dialogue */
      uiImg('dl_fast', W - 96, 14, 84, 52);
      region(W - 96, 14, 84, 52, 'dialogSkip', 0);
    }
    function L0() { return ui.L; }

    /* ---------------- item panel ---------------- */
    function drawPanel() {
      var p = ui.panel, it = eng.state.board[p.cell];
      if (!it) { ui.panel = null; return; }
      var d = eng.def(it.id);
      ctx.fillStyle = 'rgba(40,24,8,0.45)'; ctx.fillRect(0, 0, W, H);
      var cw = 300, ch = 268, x = (W - cw) / 2, y = (H - ch) / 2;
      fillRR(x, y, cw, ch, 20, '#FFFBF0');
      strokeRR(x + 0.5, y + 0.5, cw - 1, ch - 1, 20, '#C9A16B', 2);
      sprite('icons', d[4], x + cw / 2 - 34, y + 18, 68);
      text(d[0], x + cw / 2, y + 104, 17, PAL.text, 'center', true);
      var dl = wrap(d[1] || '', cw - 40, 12);
      for (var i = 0; i < dl.length && i < 2; i++) text(dl[i], x + cw / 2, y + 128 + i * 17, 12, PAL.sub, 'center', false);
      if (d[5]) {
        var stockTxt = eng.INF ? '存货 ∞（闪电无限）' : ('存货 ' + it.stock + ' / ' + d[9]);
        text(stockTxt, x + cw / 2, y + 168, 12, PAL.sub, 'center', true);
        text('每 ' + d[12] + ' 秒恢复 ' + d[10] + ' 个', x + cw / 2, y + 186, 11, PAL.sub, 'center', false);
      }
      // sell button or note
      var by = y + ch - 56;
      if (d[13] > 0) {
        fillRR(x + 24, by, cw - 48, 40, 16, PAL.orange);
        text('卖出  +' + d[13] + ' 钞票', x + cw / 2, by + 20, 14.5, '#FFFFFF', 'center', true);
        region(x + 24, by, cw - 48, 40, 'sell', p.cell);
      } else {
        text('这个物品不出售，用来合成或交订单', x + cw / 2, by + 20, 11.5, PAL.sub, 'center', false);
      }
      // close
      var cx = x + cw - 26, cy = y + 26;
      ctx.beginPath(); ctx.arc(cx, cy, 15, 0, Math.PI * 2); ctx.fillStyle = '#E05243'; ctx.fill();
      text('✕', cx, cy + 1, 14, '#FFFFFF', 'center', true);
      region(cx - 18, cy - 18, 36, 36, 'closePanel', 0);
    }

    /* ---------------- level up modal ---------------- */
    function drawLevelUp() {
      var lu = ui.levelUp;
      ctx.fillStyle = 'rgba(40,24,8,0.5)'; ctx.fillRect(0, 0, W, H);
      var cw = 280, ch = 230, x = (W - cw) / 2, y = (H - ch) / 2;
      fillRR(x, y, cw, ch, 20, '#FFF7E3');
      strokeRR(x + 0.5, y + 0.5, cw - 1, ch - 1, 20, '#C9A16B', 2);
      text('升级啦！', x + cw / 2, y + 34, 20, '#9A4A12', 'center', true);
      text('Lv.' + lu.level, x + cw / 2, y + 66, 26, PAL.orange, 'center', true);
      var rws = lu.rewards || [];
      for (var i = 0; i < rws.length; i++) {
        var d = eng.def(rws[i]); if (!d) continue;
        var ix = x + cw / 2 - (rws.length * 56) / 2 + i * 56 + 4;
        sprite('icons', d[4], ix, y + 90, 48);
        text(d[0].slice(0, 5), ix + 24, y + 150, 9.5, PAL.sub, 'center', false);
      }
      text('轻触关闭', x + cw / 2, y + ch - 24, 11.5, PAL.sub, 'center', true);
      region(x, y, cw, ch, 'closeLevelUp', 0);
    }

    /* ---------------- toasts ---------------- */
    function drawToasts() {
      var now = Date.now();
      ui.toasts = ui.toasts.filter(function (t) { return t.until > now; });
      for (var i = 0; i < ui.toasts.length; i++) {
        var t = ui.toasts[i], y = 186 + i * 34;
        var w = textW(t.text, 12.5, true) + 32;
        var x = (W - w) / 2;
        fillRR(x, y, w, 28, 14, t.kind === 'error' ? 'rgba(224,82,67,0.92)' : 'rgba(60,36,12,0.86)');
        text(t.text, W / 2, y + 14.5, 12.5, '#FFF6E4', 'center', true);
      }
    }

    /* ---------------- actions ---------------- */
    function doAction(r) {
      var S = eng.state;
      switch (r.act) {
        case 'tab': ui.screen = r.arg; onSave(); break;
        case 'deliver': {
          var o = S.orders[r.arg]; if (!o) break;
          var res = eng.deliverOrder(r.arg);
          if (res.ok) { toast('订单完成  +' + res.coins + ' 钞票', 'good'); onSave(); }
          else toast(missingText(o), 'error');
          break;
        }
        case 'closePanel': ui.panel = null; break;
        case 'sell': {
          var sr = eng.sell(r.arg);
          if (sr.ok) { toast('卖出  +' + sr.coins + ' 钞票', 'good'); onSave(); }
          else toast('这个物品不能卖', 'error');
          ui.panel = null; break;
        }
        case 'closeLevelUp': ui.levelUp = null; break;
        case 'replay': openDialog(r.arg, null); break;
        case 'dialogSkip': { var d = ui.dialog; ui.dialog = null; if (d && d.onDone) d.onDone(); onSave(); break; }
        case 'shopBuy': toast('原型版不接支付 · 钻石不可购买', 'error'); break;
        case 'task': startTask(r.arg); break;
      }
    }
    function startTask(taskId) {
      var cur = eng.currentTask();
      if (!cur || cur.task.id !== taskId) return;
      if (!cur.state.can) { toast(cur.state.preOk ? '钞票不够（' + cur.task.cost + '）' : '先完成上一项改造', 'error'); return; }
      var t = cur.task;
      var run = function () {
        var res = eng.completeTask(taskId);
        if (!res.ok) { toast('钞票不够', 'error'); return; }
        toast('翻修完成  +' + t.exp + ' 经验', 'good');
        if (res.levelUps && res.levelUps.length) ui.levelUp = res.levelUps[res.levelUps.length - 1];
        if (t.after && eng.script(t.after)) openDialog(t.after, null);
        onSave();
      };
      if (t.before && eng.script(t.before)) openDialog(t.before, run);
      else run();
    }

    /* ---------------- input ---------------- */
    function pointerDown(x, y) {
      if (ui.dialog) { var rs = hit(x, y); if (rs && rs.act === 'dialogSkip') doAction(rs); else advanceDialog(); return; }
      if (ui.levelUp) { ui.levelUp = null; return; }
      ui.press = { x: x, y: y };
      var r = hit(x, y);
      if (ui.panel) {
        // panel is modal: only its own regions count
        if (r && (r.act === 'sell' || r.act === 'closePanel')) doAction(r);
        else ui.panel = null;
        return;
      }
      if (!r) { ui.drag = null; return; }
      if (r.act === 'cell') {
        var it = eng.state.board[r.arg];
        if (it) ui.drag = { cell: r.arg, x: x, y: y, moved: false };
        else ui.drag = null;
        ui.pendingCell = r.arg;
        return;
      }
      doAction(r);
    }
    function pointerMove(x, y) {
      if (!ui.drag) return;
      if (!ui.drag.moved && (Math.abs(x - ui.press.x) > 8 || Math.abs(y - ui.press.y) > 8)) ui.drag.moved = true;
      if (ui.drag.moved) { ui.drag.x = x; ui.drag.y = y; }
    }
    function pointerUp(x, y) {
      var drag = ui.drag; ui.drag = null;
      if (ui.dialog || ui.levelUp || ui.panel) return;
      if (!drag) return;
      if (drag.moved) {
        var to = cellAt(x, y);
        if (to >= 0 && to !== drag.cell) {
          var res = eng.moveOrMerge(drag.cell, to);
          if (res.ok && res.merged) { var d = eng.def(res.item.id); toast('合成 → ' + d[0], 'good'); onSave(); }
          else if (res.ok) onSave();
        }
        return;
      }
      // simple tap on a cell
      var it = eng.state.board[drag.cell]; if (!it) return;
      var d = eng.def(it.id);
      if (d[5]) {
        var res2 = eng.tapProducer(drag.cell);
        if (res2.ok) onSave();
        else if (res2.reason === 'cd') toast('生产器休息中', 'info');
        else if (res2.reason === 'full') toast('棋盘满了，先合成或卖出', 'error');
        else if (res2.reason === 'stock') toast('存货用完了，等一下再点', 'error');
        else if (res2.reason === 'energy') toast('闪电不足', 'error');
      } else {
        ui.panel = { cell: drag.cell };
      }
    }

    /* ---------------- frame ---------------- */
    function draw() {
      ui.regions = [];
      var L = layout();
      // background
      var grd = ctx.createLinearGradient(0, 0, 0, H);
      grd.addColorStop(0, '#FBF1DA'); grd.addColorStop(1, '#F1DDB8');
      ctx.fillStyle = grd; ctx.fillRect(0, 0, W, H);
      try { eng.tick(); } catch (e) { }
      if (!ui.dialog) drawHud();
      if (ui.screen === 'board') { drawOrders(); drawBoard(); }
      else if (ui.screen === 'room') drawRoom();
      else if (ui.screen === 'shop') drawShop();
      else if (ui.screen === 'story') drawStory();
      if (!ui.dialog) drawNav();
      if (ui.panel) drawPanel();
      if (ui.dialog) drawDialog();
      if (ui.levelUp) drawLevelUp();
      drawToasts();
    }

    return {
      get ui() { return ui; },
      setViewport: function (w, h, dpr) { W = w; H = h; DPR = dpr; },
      draw: draw, pointerDown: pointerDown, pointerMove: pointerMove, pointerUp: pointerUp,
      openDialog: openDialog, toast: toast, layout: layout
    };
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = createUI;
  g.GJ_UI = createUI;
})(typeof globalThis !== 'undefined' ? globalThis : this);
