/* 럭키드로우 추첨 화면 (노트북 → HDMI 대형 화면)
 * 주소: e-mba.io/lucky (= /invest/lucky)
 * - 추첨 대상: 투자를 마친 사람의 추첨번호 (GET /api/event?op=pool, 이름 없이 번호만)
 * - 추첨은 이 노트북 안에서만 한다. 뽑힌 번호는 이 브라우저에 저장되어 다시 나오지 않는다.
 *   (서버 기록을 바꾸지 않으므로 주소를 아는 사람이 열어도 추첨 기록이 바뀌지 않는다)
 * - 단축키: Space/Enter = 큰 버튼, Q = QR 화면, F = 전체화면
 */
(function () {
  'use strict';
  // 시연 모드(?demo=1): 1~120번으로 돌리고, 실제 추첨 기록과 따로 저장한다
  var DEMO = /[?&]demo=1/.test(location.search);
  var HKEY = DEMO ? 'emba_lucky_demo_v2' : 'emba_lucky_v1', PKEY = DEMO ? 'emba_lucky_demo_pool_v2' : 'emba_lucky_pool_v1';
  var $ = function (id) { return document.getElementById(id); };
  var cv = $('fx'), cx2 = cv.getContext('2d');
  var bMain = $('bMain'), bVoid = $('bVoid'), bQr = $('bQr'), bSnd = $('bSnd'), bFull = $('bFull'), bReset = $('bReset'), bGo = $('bGo');
  var rev = $('rev'), revP = $('revP'), digitsEl = $('digits'), revM = $('revM');

  // ── 경품 순서: 작은 경품부터 ─────────────────────────────
  function prizeAt(k) {
    if (k < 7) return { name: '5만원 상당 경품', sub: (k + 1) + ' / 7', tier: 0 };
    if (k === 7) return { name: '20만원 상당 경품', sub: '', tier: 1 };
    if (k === 8) return { name: '30만원 상당 경품', sub: '', tier: 2 };
    if (k === 9) return { name: '50만원 상당 경품', sub: '', tier: 3 };
    if (k === 10) return { name: 'AI 스마트 글래스', sub: '마지막 추첨', tier: 3 };
    return { name: '추가 추첨', sub: '', tier: 0 };
  }

  // ── 저장 ─────────────────────────────────────────────
  var hist = load(HKEY, { list: [] }).list || [];
  var poolCache = load(PKEY, { nums: [], at: 0 });
  function load(k, d) { try { return JSON.parse(localStorage.getItem(k) || 'null') || d; } catch (e) { return d; } }
  function store(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function saveHist() { store(HKEY, { list: hist }); }
  function validCount() { return hist.filter(function (h) { return !h.void; }).length; }
  function available() { var used = {}; hist.forEach(function (h) { used[h.num] = 1; }); return (poolCache.nums || []).filter(function (n) { return !used[n]; }); }

  // ── 번호 목록 불러오기 ───────────────────────────────────
  var poolBusy = false, poolErr = false;
  function demoPool() {
    if ((poolCache.nums || []).length) return;
    var nums = [];
    for (var n = 1; n <= 120; n++) nums.push(n);
    poolCache = { nums: nums.sort(function (a, b) { return a - b; }), at: Date.now() }; store(PKEY, poolCache);
  }
  function fetchPool() {
    if (DEMO) { demoPool(); paintSide(); paintTop(); return Promise.resolve(); }
    if (poolBusy) return Promise.resolve();
    poolBusy = true;
    var ctl = window.AbortController ? new AbortController() : null;
    var tm = setTimeout(function () { if (ctl) ctl.abort(); }, 6000);
    return fetch('/api/event?op=pool', { cache: 'no-store', signal: ctl ? ctl.signal : undefined })
      .then(function (r) { return r.json(); })
      .then(function (d) { if (d && d.ok && Array.isArray(d.nums)) { poolCache = { nums: d.nums, at: Date.now() }; store(PKEY, poolCache); poolErr = false; } else poolErr = true; })
      .catch(function () { poolErr = true; })
      .then(function () { clearTimeout(tm); poolBusy = false; paintSide(); paintTop(); });
  }

  // ── 화면 글자 ─────────────────────────────────────────
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function paintSide(newNum) {
    var total = (poolCache.nums || []).length, left = available().length;
    $('cnt').textContent = '참여 ' + total + '명 · 남은 번호 ' + left + '개' + (poolErr ? ' · 연결 확인 중' : '');
    $('qrN').textContent = total;
    var h = '';
    hist.forEach(function (x, i) {
      h += '<li class="' + (x.void ? 'void' : '') + (x.num === newNum ? ' new' : '') + '"><span class="k">' + (i + 1) + '</span><span class="n">' + x.num + '</span><span class="p">' + esc(x.prize) + (x.void ? '<br>불참' : '') + '</span></li>';
    });
    $('list').innerHTML = h || '<li class="empty">아직 뽑힌 번호가 없습니다</li>';
    var ol = $('list'); ol.scrollTop = ol.scrollHeight;
  }
  function paintTop() {
    var p = prizeAt(validCount());
    $('now').innerHTML = mode === 'shown' ? '' : '이번 추첨 <b>' + esc(p.name) + '</b>' + (p.sub ? ' · ' + esc(p.sub) : '');
    if (mode === 'idle') {
      var left = available().length;
      bMain.disabled = !left;
      note(left ? '' : ((poolCache.nums || []).length ? '모든 번호를 뽑았습니다.' : '아직 추첨할 번호가 없습니다. 투자를 마친 분이 생기면 자동으로 채워집니다.'));
    }
  }
  var noteT;
  function note(t, keep) { $('note').textContent = t || ''; clearTimeout(noteT); if (t && !keep) noteT = setTimeout(function () { $('note').textContent = ''; }, 6000); }
  function toast(t) { var e = $('toast'); e.textContent = t; e.style.display = 'block'; clearTimeout(e._t); e._t = setTimeout(function () { e.style.display = 'none'; }, 3500); }

  // ── 캔버스 ───────────────────────────────────────────
  var W = 0, H = 0, DPR = 1, CX = 0, CY = 0, R = 100, BS = 300;
  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 1.5);
    W = window.innerWidth; H = window.innerHeight;
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    cx2.setTransform(DPR, 0, 0, DPR, 0, 0);
    var side = $('side'), sr = side.offsetParent ? side.getBoundingClientRect() : null;
    var stageW = sr ? sr.left : W;
    CX = stageW / 2; CY = H * 0.45;
    R = Math.min(stageW, H) * 0.27;
    BS = Math.min(stageW * 0.9, H * 0.62);
    layoutReveal();
  }
  function layoutReveal() {
    var fs = Math.round(BS * 0.27);
    digitsEl.style.left = revP.style.left = revM.style.left = CX + 'px';
    digitsEl.style.top = (CY + BS * 0.03) + 'px';
    [].forEach.call(digitsEl.children, function (s) { s.style.fontSize = fs + 'px'; });
    revP.style.top = (CY - BS * 0.5 - 16) + 'px';
    revM.style.top = Math.min(H - 190, CY + BS * 0.44 + 22) + 'px';
  }

  // 별 그림(미리 그려 두고 크기만 바꿔 찍는다)
  function starPath(c, x, y, ro, ri, rot) {
    c.beginPath();
    for (var i = 0; i < 10; i++) {
      var r = i % 2 ? ri : ro, a = rot - Math.PI / 2 + i * Math.PI / 5;
      c[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * r, y + Math.sin(a) * r);
    }
    c.closePath();
  }
  var SPR = (function () {
    var s = document.createElement('canvas'), n = 128, c = s.getContext('2d'); s.width = s.height = n;
    var g = c.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
    g.addColorStop(0, 'rgba(255,226,150,.55)'); g.addColorStop(.35, 'rgba(240,180,70,.18)'); g.addColorStop(1, 'rgba(240,180,70,0)');
    c.fillStyle = g; c.fillRect(0, 0, n, n);
    var g2 = c.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n * 0.22);
    g2.addColorStop(0, '#FFFFFF'); g2.addColorStop(.5, '#FFF1C0'); g2.addColorStop(1, '#F0B848');
    c.fillStyle = g2; starPath(c, n / 2, n / 2, n * 0.22, n * 0.095, 0); c.fill();
    return s;
  })();
  var BIG = (function () {
    var s = document.createElement('canvas'), n = 640, c = s.getContext('2d'); s.width = s.height = n;
    var m = n / 2, ro = n * 0.46, ri = ro * 0.42, pts = [];
    for (var i = 0; i < 10; i++) { var r = i % 2 ? ri : ro, a = -Math.PI / 2 + i * Math.PI / 5; pts.push([m + Math.cos(a) * r, m + Math.sin(a) * r]); }
    c.shadowColor = 'rgba(255,214,120,.9)'; c.shadowBlur = 40;
    c.fillStyle = '#F3C45A'; starPath(c, m, m, ro, ri, 0); c.fill(); c.shadowBlur = 0;
    for (var j = 0; j < 10; j++) {
      var p = pts[j], q = pts[(j + 1) % 10], light = j % 2 === 0;
      var g = c.createLinearGradient(m, m, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
      g.addColorStop(0, light ? '#FFFBE8' : '#FFE9A8'); g.addColorStop(1, light ? '#F7D27A' : '#C98F2A');
      c.fillStyle = g; c.beginPath(); c.moveTo(m, m); c.lineTo(p[0], p[1]); c.lineTo(q[0], q[1]); c.closePath(); c.fill();
    }
    c.strokeStyle = 'rgba(255,248,220,.95)'; c.lineWidth = 5; starPath(c, m, m, ro, ri, 0); c.stroke();
    return s;
  })();

  // 별들: 구 위치(피보나치 구)와 은하 위치(3개 팔 나선)를 함께 가진다
  var N = 300, S = [], DUST = [];
  for (var i = 0; i < N; i++) {
    var y = 1 - (i + 0.5) / N * 2, rr = Math.sqrt(1 - y * y), th = i * 2.399963;
    var rg = 0.18 + 1.82 * Math.sqrt(Math.random()), arm = i % 3;
    S.push({
      ux: Math.cos(th) * rr, uy: y, uz: Math.sin(th) * rr,
      sz: 0.55 + Math.random() * 0.9, tw: Math.random() * 6.28,
      rg: rg, ga: arm * 2.094 + rg * 1.9 + (Math.random() - 0.5) * 0.55,
      x: 0, y: 0, s: 1, a: 1, bx: 0, by: 0
    });
  }
  for (var d = 0; d < 160; d++) DUST.push({ x: Math.random(), y: Math.random(), s: Math.random() * 1.4 + 0.3, tw: Math.random() * 6.28 });

  var rot = 0, gRot = 0, last = performance.now();
  var mode = 'idle', T0 = 0, plan = null, winner = 0, chosen = -1, boom = [], backT0 = 0;
  function ease(t) { return t < 0 ? 0 : t > 1 ? 1 : t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function outC(t) { t = Math.max(0, Math.min(1, t)); return 1 - Math.pow(1 - t, 3); }
  function bump(t, at, len) { var x = (t - at) / len; return x < 0 || x > 1 ? 0 : Math.sin(x * Math.PI); }

  function spherePos(st, k) {
    var ca = Math.cos(rot), sa = Math.sin(rot), x = st.ux * ca + st.uz * sa, z = -st.ux * sa + st.uz * ca, y0 = st.uy;
    var ct = Math.cos(0.38), stt = Math.sin(0.38), yy = y0 * ct - z * stt, zz = y0 * stt + z * ct;
    var sc = 1.9 / (2.6 - zz) * k;
    return { x: CX + x * R * sc, y: CY + yy * R * sc, s: (0.75 + 0.5 * (zz + 1) / 2) * k, a: 0.35 + 0.65 * (zz + 1) / 2 };
  }
  function galaxyPos(st) {
    var a = st.ga + gRot * (1.35 - st.rg * 0.32), rx = Math.min(CX * 0.9, R * 2.05), ry = R * 0.82;
    var x = Math.cos(a) * st.rg / 2 * rx * 1.0, y = Math.sin(a) * st.rg / 2 * ry;
    return { x: CX + x, y: CY + y, s: 0.75 + 0.35 * (Math.sin(a) + 1) / 2, a: 0.55 + 0.45 * (Math.sin(a) + 1) / 2 };
  }

  function makePlan(tier) {
    var spin = 1700, burst = 900, swirl = 3600 + tier * 900, fly = 1500, flash = 650;
    var sw0 = spin + burst, fly0 = sw0 + swirl, fl0 = fly0 + fly, rv0 = fl0 + flash;
    var teases = [], nT = 2 + tier, i;
    for (i = 0; i < nT; i++) teases.push({ at: sw0 + swirl * (0.22 + 0.6 * i / nT), idx: Math.floor(Math.random() * N) });
    var stops = [700, 1550, 2700 + tier * 500];  // 자리 수가 적으면 뒤쪽(긴) 시간을 쓴다
    return { spin: spin, burst: burst, sw0: sw0, fly0: fly0, fl0: fl0, rv0: rv0, swirl: swirl, fly: fly, teases: teases, stops: stops, tier: tier };
  }

  function frame(now) {
    var dt = Math.min(0.05, (now - last) / 1000); last = now;
    var t = now - T0;
    // 배경: 살짝 남기며 지워 꼬리를 만든다
    var trail = mode === 'run' && t > (plan ? plan.spin : 0) ? 0.3 : (mode === 'shown' ? 0.6 : 0.42);
    cx2.globalCompositeOperation = 'source-over';
    cx2.fillStyle = 'rgba(0,0,0,' + trail + ')'; cx2.fillRect(0, 0, W, H);
    cx2.globalCompositeOperation = 'lighter';
    for (var d = 0; d < DUST.length; d++) {
      var u = DUST[d], al = 0.18 + 0.22 * Math.sin(now / 900 + u.tw);
      cx2.fillStyle = 'rgba(255,225,160,' + al.toFixed(3) + ')'; cx2.fillRect(u.x * W, u.y * H, u.s, u.s);
    }

    var k, i, st, p, g, sp;
    if (mode === 'idle' || mode === 'back') {
      rot += dt * 0.35; gRot += dt * 0.4;
      var bt = mode === 'back' ? ease((now - backT0) / 1500) : 1;
      if (mode === 'back' && bt >= 1) { mode = 'idle'; paintTop(); }
      k = 1 + 0.025 * Math.sin(now / 700);
      for (i = 0; i < N; i++) {
        st = S[i]; p = spherePos(st, k);
        if (bt < 1) { g = galaxyPos(st); p = { x: g.x + (p.x - g.x) * bt, y: g.y + (p.y - g.y) * bt, s: g.s + (p.s - g.s) * bt, a: g.a + (p.a - g.a) * bt }; }
        drawStar(p.x, p.y, p.s * st.sz * (1 + 0.18 * Math.sin(now / 400 + st.tw)), p.a);
      }
    } else if (mode === 'run' || mode === 'shown') {
      var P = plan, tt = mode === 'shown' ? Math.max(t, P.rv0) : t;
      // 1) 구가 점점 빨라지며 조여든다
      if (tt < P.spin) {
        var q = tt / P.spin; rot += dt * (0.35 + 9 * q * q); k = 1 - 0.16 * q + 0.02 * Math.sin(now / 30) * q;
        for (i = 0; i < N; i++) { st = S[i]; p = spherePos(st, k); st.bx = p.x; st.by = p.y; drawStar(p.x, p.y, p.s * st.sz * (1 + q * 0.4), p.a); }
      } else if (tt < P.sw0) {
        // 2) 터지면서 은하로 퍼진다
        var b = outC((tt - P.spin) / P.burst), push = Math.sin(b * Math.PI);
        gRot += dt * 2.4;
        for (i = 0; i < N; i++) {
          st = S[i]; g = galaxyPos(st);
          if (!st.bx && !st.by) { var sp0 = spherePos(st, 0.84); st.bx = sp0.x; st.by = sp0.y; }
          var dx = st.bx - CX, dy = st.by - CY, dl = Math.sqrt(dx * dx + dy * dy) || 1;
          var x = st.bx + (g.x - st.bx) * b + dx / dl * R * 0.9 * push, y = st.by + (g.y - st.by) * b + dy / dl * R * 0.9 * push;
          drawStar(x, y, st.sz * (1.25 - 0.4 * b) * g.s, 0.9);
        }
        if (tt - P.spin < 220) flashAt(1 - (tt - P.spin) / 220, 0.22);
      } else {
        // 3) 소용돌이: 점점 느려지며 후보 별이 반짝이다 사라진다
        var sq = Math.min(1, (tt - P.sw0) / P.swirl);
        var spd = tt < P.fly0 ? 2.4 * (1 - 0.62 * sq) : 0.55;
        gRot += dt * spd;
        if (chosen < 0) chosen = pickChosen();
        var fp = Math.min(1, Math.max(0, (tt - P.fly0) / P.fly));
        for (i = 0; i < N; i++) {
          if (i === chosen && tt >= P.fly0 - 700) continue;
          st = S[i]; g = galaxyPos(st);
          var gl = 0;
          for (var j = 0; j < P.teases.length; j++) if (P.teases[j].idx === i) gl = Math.max(gl, bump(tt, P.teases[j].at, 650));
          drawStar(g.x, g.y, st.sz * g.s * (1 + 3.2 * gl), g.a * (tt > P.fl0 ? 0.55 : 1) + gl * 0.6);
        }
        // 4) 선택된 별이 반짝 → 튀어나와 커진다
        if (tt >= P.fly0 - 700) {
          st = S[chosen]; g = galaxyPos(st);
          if (tt < P.fly0) { var pre = bump(tt, P.fly0 - 700, 1400); drawStar(g.x, g.y, st.sz * (1 + 4 * pre), 1); st.bx = g.x; st.by = g.y; }
          else {
            var e = ease(fp), cxp = (st.bx + CX) / 2 + R * 0.9, cyp = Math.min(st.by, CY) - R * 0.9;
            var x2 = (1 - e) * (1 - e) * st.bx + 2 * (1 - e) * e * cxp + e * e * CX;
            var y2 = (1 - e) * (1 - e) * st.by + 2 * (1 - e) * e * cyp + e * e * CY;
            var size = 26 + (BS - 26) * Math.pow(e, 2.2);
            if (tt >= P.fl0) { size = BS * (1 + 0.1 * Math.max(0, 1 - (tt - P.fl0) / 600)); x2 = CX; y2 = CY; }
            sp = (tt - P.fly0) / 1000;
            if (tt >= P.fl0 - 200) rays(CX, CY, BS, now, Math.min(1, (tt - P.fl0 + 200) / 600));
            glow(x2, y2, size * 0.95, 0.55);
            drawBig(x2, y2, size, (1 - e) * 2.2 + 0.05 * Math.sin(now / 900));
            if (fp < 1) for (var tr = 1; tr < 6; tr++) { var te = ease(Math.max(0, fp - tr * 0.035)); drawStar((1 - te) * (1 - te) * st.bx + 2 * (1 - te) * te * cxp + te * te * CX, (1 - te) * (1 - te) * st.by + 2 * (1 - te) * te * cyp + te * te * CY, 2.2 - tr * 0.3, 0.5); }
          }
          if (tt >= P.fl0 && tt < P.fl0 + 450) flashAt(1 - (tt - P.fl0) / 450, 0.5);
        }
        if (mode === 'run' && tt >= P.rv0) startReveal();
      }
    }
    // 축하 별가루
    for (var c = boom.length - 1; c >= 0; c--) {
      var o = boom[c]; o.l -= dt; if (o.l <= 0) { boom.splice(c, 1); continue; }
      o.vy += 160 * dt; o.x += o.vx * dt; o.y += o.vy * dt;
      drawStar(o.x, o.y, o.s, Math.min(1, o.l));
    }
    sound.tick(mode === 'run' ? t : -1);
    requestAnimationFrame(frame);
  }
  function drawStar(x, y, s, a) {
    if (a <= 0) return;
    var n = 26 * s; cx2.globalAlpha = Math.min(1, a);
    cx2.drawImage(SPR, x - n / 2, y - n / 2, n, n); cx2.globalAlpha = 1;
  }
  function drawBig(x, y, size, r) {
    cx2.globalCompositeOperation = 'source-over';
    cx2.save(); cx2.translate(x, y); cx2.rotate(r); cx2.drawImage(BIG, -size / 2, -size / 2, size, size); cx2.restore();
    cx2.globalCompositeOperation = 'lighter';
  }
  function glow(x, y, r, a) {
    var g = cx2.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(255,230,160,' + a + ')'); g.addColorStop(1, 'rgba(255,200,90,0)');
    cx2.fillStyle = g; cx2.fillRect(x - r, y - r, r * 2, r * 2);
  }
  function rays(x, y, s, now, a) {
    cx2.save(); cx2.translate(x, y); cx2.rotate(now / 9000);
    var L = Math.max(W, H) * 0.9, n = 28;
    var g = cx2.createRadialGradient(0, 0, s * 0.15, 0, 0, L);
    g.addColorStop(0, 'rgba(255,232,170,' + (0.11 * a) + ')'); g.addColorStop(1, 'rgba(255,200,90,0)');
    cx2.fillStyle = g;
    for (var i = 0; i < n; i++) {
      var w = i % 2 ? 0.035 : 0.07, an = i * Math.PI * 2 / n;
      cx2.beginPath(); cx2.moveTo(0, 0); cx2.lineTo(Math.cos(an - w) * L, Math.sin(an - w) * L); cx2.lineTo(Math.cos(an + w) * L, Math.sin(an + w) * L); cx2.closePath(); cx2.fill();
    }
    cx2.restore();
  }
  function flashAt(a, m) { if (a <= 0) return; cx2.fillStyle = 'rgba(255,244,214,' + (a * m) + ')'; cx2.fillRect(0, 0, W, H); }
  function pickChosen() {
    var best = -1, bs = -1e9;
    for (var i = 0; i < 40; i++) { var j = Math.floor(Math.random() * N), st = S[j]; if (st.rg < 0.6 || st.rg > 1.6) continue; var sc = Math.random(); if (sc > bs) { bs = sc; best = j; } }
    return best < 0 ? Math.floor(Math.random() * N) : best;
  }

  // ── 번호 공개(한 자리씩 멈춘다) ─────────────────────────
  var rollT = null;
  function startReveal() {
    mode = 'shown';
    var str = String(winner), P = plan, h = '', i;
    for (i = 0; i < str.length; i++) h += '<span class="roll">0</span>';
    digitsEl.innerHTML = h; layoutReveal();
    var pz = prizeAt(validCount() - 1);
    revP.textContent = pz.name + (pz.sub ? ' · ' + pz.sub : '');
    rev.classList.remove('hide', 'done');
    var spans = digitsEl.children, stopped = 0, t0 = performance.now();
    var stopAt = P.stops.slice(Math.max(0, P.stops.length - spans.length));
    while (stopAt.length < spans.length) stopAt.unshift(Math.max(300, stopAt[0] - 700));
    clearInterval(rollT);
    rollT = setInterval(function () {
      var el = performance.now() - t0;
      for (var j = stopped; j < spans.length; j++) spans[j].textContent = Math.floor(Math.random() * 10);
      sound.click();
      while (stopped < spans.length && el >= stopAt[stopped]) {
        var sEl = spans[stopped]; sEl.textContent = str[stopped]; sEl.className = 'stop'; stopped++;
        if (stopped < spans.length) sound.ding(); else { sound.fanfare(); celebrate(); }
      }
      if (stopped >= spans.length) {
        clearInterval(rollT); rev.classList.add('done');
        bMain.disabled = false; bMain.innerHTML = '다음'; bVoid.classList.remove('hide');
        paintSide(winner); paintTop();
      }
    }, 55);
  }
  function celebrate() {
    for (var i = 0; i < 170; i++) {
      var a = Math.random() * Math.PI * 2, v = 200 + Math.random() * 620;
      boom.push({ x: CX, y: CY, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 220, s: 0.5 + Math.random() * 1.1, l: 1.6 + Math.random() * 1.6 });
    }
  }

  // ── 동작 ────────────────────────────────────────────
  function draw() {
    if (mode !== 'idle') return;
    sound.unlock();
    bMain.disabled = true; bMain.innerHTML = '<span class="spin"></span>번호 확인 중…';
    fetchPool().then(function () {
      var pool = available();
      if (!pool.length) { bMain.innerHTML = '추첨 시작'; paintTop(); note('추첨할 번호가 없습니다.' + (poolErr ? ' 인터넷 연결을 확인해 주세요.' : ''), true); return; }
      var r = new Uint32Array(1); window.crypto.getRandomValues(r);
      winner = pool[r[0] % pool.length];
      var p = prizeAt(validCount());
      hist.push({ num: winner, prize: p.name + (p.sub && p.tier === 0 ? ' ' + p.sub : ''), at: Date.now() });
      saveHist();
      plan = makePlan(p.tier); chosen = -1; T0 = performance.now(); mode = 'run';
      bMain.innerHTML = '<span class="spin"></span>추첨 중…'; bVoid.classList.add('hide'); note('');
      $('now').innerHTML = '추첨 중 <b>' + esc(p.name) + '</b>' + (p.sub ? ' · ' + esc(p.sub) : '');
      sound.start(plan);
    });
  }
  function next() {
    if (mode !== 'shown') return;
    clearInterval(rollT);
    rev.classList.add('hide'); bVoid.classList.add('hide');
    mode = 'back'; backT0 = performance.now();
    bMain.innerHTML = '추첨 시작'; bMain.disabled = true;
    setTimeout(function () { paintTop(); }, 1550);
    paintTop(); paintSide();
  }
  bMain.onclick = function () { if (mode === 'idle') draw(); else if (mode === 'shown') next(); };
  bVoid.onclick = function () {
    if (mode !== 'shown' || !hist.length) return;
    hist[hist.length - 1].void = true; saveHist();
    next(); note('불참으로 처리했습니다. 같은 경품으로 다시 뽑습니다.');
  };
  var resetArm = 0;
  bReset.onclick = function () {
    if (mode === 'run') return;
    if (Date.now() - resetArm > 3000) { resetArm = Date.now(); bReset.classList.add('arm'); bReset.textContent = '한 번 더 누르면 초기화'; setTimeout(function () { bReset.classList.remove('arm'); bReset.textContent = '초기화'; }, 3000); return; }
    resetArm = 0; bReset.classList.remove('arm'); bReset.textContent = '초기화';
    hist = []; saveHist(); clearInterval(rollT); rev.classList.add('hide'); bVoid.classList.add('hide');
    if (mode === 'shown') { mode = 'back'; backT0 = performance.now(); }
    bMain.innerHTML = '추첨 시작'; paintSide(); paintTop(); toast('초기화했습니다. 뽑힌 번호 기록을 모두 지웠습니다.');
    fetchPool();
  };
  function showQr(on) { $('qrv').classList.toggle('hide', !on); bQr.textContent = on ? 'QR 닫기' : 'QR 화면'; }
  bQr.onclick = function () { showQr($('qrv').classList.contains('hide')); };
  bGo.onclick = function () { sound.unlock(); showQr(false); fetchPool(); };
  bFull.onclick = function () { if (!document.fullscreenElement) { var r = document.documentElement.requestFullscreen; if (r) r.call(document.documentElement).catch(function () {}); } else if (document.exitFullscreen) document.exitFullscreen(); };
  bSnd.onclick = function () { sound.on = !sound.on; bSnd.textContent = sound.on ? '소리 켜짐' : '소리 꺼짐'; if (sound.on) sound.unlock(); };
  document.addEventListener('keydown', function (e) {
    if (e.target && /INPUT|TEXTAREA/.test(e.target.tagName)) return;
    if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!$('qrv').classList.contains('hide')) bGo.click(); else if (!bMain.disabled) bMain.click(); }
    else if (e.key === 'q' || e.key === 'Q') bQr.click();
    else if (e.key === 'f' || e.key === 'F') bFull.click();
  });
  window.addEventListener('resize', resize);

  // ── 소리(WebAudio, 파일 없이 만든다) ─────────────────────
  var sound = (function () {
    var ac = null, nb = null, me = { on: false }, P = null, nextHit = 0, whoosh = false, boomed = false;
    function ctx() { if (!ac) { var A = window.AudioContext || window.webkitAudioContext; if (!A) return null; ac = new A(); var len = ac.sampleRate; nb = ac.createBuffer(1, len, ac.sampleRate); var d = nb.getChannelData(0); for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1; } if (ac.state === 'suspended') ac.resume(); return ac; }
    function noise(dur, f, q, vol, f2) {
      var c = ctx(); if (!c || !me.on) return; var s = c.createBufferSource(), bp = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime;
      s.buffer = nb; bp.type = 'bandpass'; bp.frequency.setValueAtTime(f, t); if (f2) bp.frequency.exponentialRampToValueAtTime(f2, t + dur); bp.Q.value = q;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      s.connect(bp); bp.connect(g); g.connect(c.destination); s.start(t); s.stop(t + dur + 0.02);
    }
    function tone(f, dur, vol, type, at) {
      var c = ctx(); if (!c || !me.on) return; var o = c.createOscillator(), g = c.createGain(), t = c.currentTime + (at || 0);
      o.type = type || 'sine'; o.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + dur + 0.05);
    }
    me.unlock = function () { ctx(); };
    me.start = function (plan) { P = plan; nextHit = 0; whoosh = false; boomed = false; };
    me.tick = function (t) {
      if (t < 0 || !P || !me.on) return;
      if (t < P.fly0) {
        if (t >= nextHit) {
          var q = Math.min(1, t / P.fly0), gap = 150 - 110 * q;
          noise(0.07, 190 + q * 120, 1.2, 0.18 + 0.32 * q); noise(0.05, 2400, 0.8, 0.05 + 0.08 * q);
          nextHit = t + gap;
        }
      } else if (!whoosh) { whoosh = true; noise(1.3, 300, 1.4, 0.35, 3800); }
      if (t >= P.fl0 && !boomed) { boomed = true; tone(58, 1.4, 0.6, 'sine'); tone(116, 0.9, 0.25, 'triangle'); [1568, 2093, 2637, 3136].forEach(function (f, i) { tone(f, 1.2, 0.05, 'sine', i * 0.05); }); }
    };
    me.click = function () { noise(0.02, 3200, 2, 0.05); };
    me.ding = function () { tone(1320, 0.7, 0.22); tone(1980, 0.6, 0.12); };
    me.fanfare = function () { [523, 659, 784, 1047].forEach(function (f, i) { tone(f, 1.6, 0.16, 'triangle', i * 0.09); tone(f * 2, 1.2, 0.05, 'sine', i * 0.09); }); };
    return me;
  })();

  // ── 시작 ────────────────────────────────────────────
  if (DEMO) {
    var bn = document.createElement('div');
    bn.textContent = '시연 모드 · 1~120번으로 추첨합니다 (실제 기록과 무관)';
    bn.style.cssText = 'position:fixed;left:50%;top:1.2vh;transform:translateX(-50%);z-index:8;background:#7a1220;color:#fff;padding:6px 16px;border-radius:999px;font:700 14px Paperlogy,sans-serif';
    document.body.appendChild(bn);
  }
  resize(); paintSide(); paintTop();
  fetchPool();
  setInterval(function () { if (mode === 'idle' || !$('qrv').classList.contains('hide')) fetchPool(); }, 5000);
  requestAnimationFrame(function (t) { last = t; T0 = t; frame(t); });
})();
