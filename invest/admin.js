/* IR 피칭 진행(관리자) 화면: 노트북에서 열어 대형 스크린에 그대로 띄운다 */
(function () {
  'use strict';
  var API = '/api/event', TK = 'emba_evt';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var view = $('#view'), info = $('#info'), bMain = $('#bMain'), extra = $('#extra'), layer = $('#layer');
  var token = '', D = null, skew = 0, busy = false, vkey = '', shown = -1, suspense = 0, lk = -1, rolling = 0, armed = 0, sound = true, toastT = 0, pollT = 0, tickT = 0;

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function won(n) { return Number(n || 0).toLocaleString('ko-KR'); }
  function now() { return Date.now() + skew; }
  function mmss(ms) { var s = Math.ceil(Math.max(0, ms) / 1000); return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2); }
  function team(id) { return D.state.teams.filter(function (t) { return t.id === id; })[0] || { team: '', name: '' }; }

  // ── 로그인 ─────────────────────────────────────────────
  (function init() {
    var m = location.hash.match(/k=([A-Za-z0-9_\-.]+)/);
    if (m) { token = m[1]; try { localStorage.setItem(TK, token); } catch (e) {} history.replaceState(null, '', location.pathname); }
    else { try { token = localStorage.getItem(TK) || ''; } catch (e) {} }
    if (token) refresh(true); else login();
  })();
  function call(method, body, q) {
    return fetch(API + (method === 'GET' ? '?op=admin' + (q || '') : ''), {
      method: method, cache: 'no-store',
      headers: body ? { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token } : { Authorization: 'Bearer ' + token },
      body: body ? JSON.stringify(body) : undefined
    }).then(function (r) { return r.json().then(function (j) { j._s = r.status; return j; }); });
  }
  function login(note) {
    $('#ctl').hidden = true;
    layer.innerHTML = '<div class="login"><div class="box"><h1>IR 피칭 진행 화면</h1>' +
      '<p>' + esc(note || '관리자 이메일로 인증번호를 받아 로그인합니다.') + '</p>' +
      '<label class="f"><span>관리자 이메일</span><input id="lgE" type="email" autocomplete="email" placeholder="bob@khu.ac.kr"></label>' +
      '<div id="lgC" hidden><label class="f"><span>인증번호</span><input id="lgN" inputmode="numeric" maxlength="8" placeholder="메일로 받은 번호"></label></div>' +
      '<div id="lgM"></div><div style="margin-top:16px"><button class="btn" type="button" id="lgB">인증번호 받기</button></div></div></div>';
    var step = 0, B = $('#lgB');
    function m(t, ok) { $('#lgM').innerHTML = t ? '<p class="msg' + (ok ? ' ok' : '') + '">' + esc(t) + '</p>' : ''; }
    function lb(on, label) { B.disabled = on; B.innerHTML = on ? '<span class="spin"></span>' + label : label; }
    B.onclick = function () {
      var email = $('#lgE').value.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return m('이메일 주소를 확인해 주세요.');
      var body = step ? { action: 'verify', email: email, code: $('#lgN').value.trim() } : { action: 'send', email: email };
      lb(true, step ? '확인하는 중…' : '보내는 중…');
      fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(function (r) { return r.json(); }).then(function (d) {
        if (!step) {
          lb(false, '로그인'); if (!d.ok) { lb(false, '인증번호 받기'); return m('인증번호를 보내지 못했습니다. 명단에 등록된 이메일인지 확인해 주세요.'); }
          step = 1; $('#lgC').hidden = false; $('#lgN').focus(); return m('인증번호를 메일로 보냈습니다.', true);
        }
        lb(false, '로그인');
        if (!d.ok) return m(d.error === 'not_allowed' ? '이 화면을 열 권한이 없는 계정입니다.' : '인증번호가 맞지 않습니다.');
        if (!d.admin) return m('관리자 계정만 사용할 수 있습니다. 운영자는 관리자가 만든 운영자 링크로 접속해 주세요.');
        token = d.token; try { localStorage.setItem(TK, token); } catch (e) {}
        layer.innerHTML = ''; refresh(true);
      }).catch(function () { lb(false, step ? '로그인' : '인증번호 받기'); m('연결이 원활하지 않습니다. 다시 눌러 주세요.'); });
    };
  }

  // ── 서버 상태 ──────────────────────────────────────────
  function take(d) {
    if (d._s === 401) { token = ''; try { localStorage.removeItem(TK); } catch (e) {} clearTimeout(pollT); login('로그인이 만료되었습니다. 다시 로그인해 주세요.'); return false; }
    if (!d.ok || !d.state) return false;
    D = d; skew = d.now - Date.now();
    if (shown < 0) shown = d.state.reveal;
    if (d.state.reveal < shown) shown = d.state.reveal;
    if (lk < 0) { lk = firstUndrawn(); }
    return true;
  }
  function refresh(first) {
    clearTimeout(pollT);
    call('GET').then(function (d) {
      if (take(d)) { $('#ctl').hidden = false; paint(); }
      else if (first && d._s !== 401) toast('상태를 불러오지 못했습니다. 잠시 후 다시 시도합니다.');
    }).catch(function () {}).then(function () {
      if (token) pollT = setTimeout(refresh, !D ? 4000 : D.state.phase === 'open' ? 2000 : D.state.phase === 'ready' ? 10000 : 5000);
    });
  }
  function act(body, btn, label) {
    if (busy) return Promise.resolve(false);
    busy = true;
    var old = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spin"></span>' + esc(label || '처리 중…'); }
    return call('POST', body).then(function (d) {
      busy = false; if (btn) { btn.disabled = false; btn.innerHTML = old; }
      if (d.ok && d.token) return d;
      if (!take(d)) { toast(ERR[d.error] || '처리하지 못했습니다. 다시 눌러 주세요.'); paint(); return false; }
      paint(); return d;
    }).catch(function () { busy = false; if (btn) { btn.disabled = false; btn.innerHTML = old; } toast('연결이 원활하지 않습니다. 다시 눌러 주세요.'); paint(); return false; });
  }
  var ERR = { phase: '지금 단계에서는 할 수 없는 동작입니다.', started: '투자가 시작된 뒤에는 팀과 금액을 바꿀 수 없습니다. 초기화 후 변경해 주세요.', teams: '기권을 제외하고 팀을 3개 이상 입력해 주세요.', budget: '투자금은 100만원 단위로 입력해 주세요.', empty_pool: '추첨할 수 있는 참여자가 없습니다.', confirm: "'초기화'를 정확히 입력해 주세요.", admin_only: '관리자 계정으로만 만들 수 있습니다.', revealed: '결과를 공개한 뒤에는 다시 열 수 없습니다.' };
  function toast(t, ok) {
    clearTimeout(toastT); var o = $('.toast'); if (o) o.remove();
    var e = document.createElement('div'); e.className = 'toast' + (ok ? ' ok' : ''); e.setAttribute('role', 'status'); e.textContent = t;
    document.body.appendChild(e); toastT = setTimeout(function () { e.remove(); }, 4500);
  }

  // ── 소리·폭죽 ──────────────────────────────────────────
  var AC = null;
  function ac() { if (!sound) return null; try { AC = AC || new (window.AudioContext || window.webkitAudioContext)(); if (AC.state === 'suspended') AC.resume(); } catch (e) { AC = null; } return AC; }
  function beep(f, t, dur, vol, type) {
    var a = ac(); if (!a) return;
    var o = a.createOscillator(), g = a.createGain(), s = a.currentTime + (t || 0);
    o.type = type || 'triangle'; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, s); g.gain.exponentialRampToValueAtTime(vol || 0.2, s + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, s + dur);
    o.connect(g); g.connect(a.destination); o.start(s); o.stop(s + dur + 0.05);
  }
  function drum(ms) { for (var t = 0; t < ms / 1000; t += 0.07) beep(90 + Math.random() * 30, t, 0.09, 0.12 + 0.2 * (t * 1000 / ms), 'square'); }
  function fanfare() { [523, 659, 784, 1047, 784, 1047, 1319].forEach(function (f, i) { beep(f, i * 0.14, i === 6 ? 1.2 : 0.3, 0.25); }); }
  function ding() { beep(880, 0, 0.5, 0.22); beep(1320, 0.08, 0.6, 0.18); }
  function confetti(ms) {
    if (window.matchMedia && matchMedia('(prefers-reduced-motion:reduce)').matches) return;
    var c = $('#fx'), x = c.getContext('2d'), W = c.width = innerWidth, H = c.height = innerHeight, P = [], end = Date.now() + ms;
    var col = ['#F3DFA8', '#D9B66B', '#FFFFFF', '#C8374D', '#F6C8CF'];
    for (var i = 0; i < 220; i++) P.push({ x: Math.random() * W, y: -Math.random() * H, w: 6 + Math.random() * 8, h: 10 + Math.random() * 12, vy: 2 + Math.random() * 4, vx: -1.5 + Math.random() * 3, r: Math.random() * 6, vr: -0.2 + Math.random() * 0.4, c: col[i % col.length] });
    (function f() {
      x.clearRect(0, 0, W, H);
      if (Date.now() > end) return;
      P.forEach(function (p) { p.x += p.vx; p.y += p.vy; p.r += p.vr; if (p.y > H) { p.y = -20; p.x = Math.random() * W; } x.save(); x.translate(p.x, p.y); x.rotate(p.r); x.fillStyle = p.c; x.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); x.restore(); });
      requestAnimationFrame(f);
    })();
  }
  function countUp(el, to, ms) {
    var s = Date.now();
    (function f() { var k = Math.min(1, (Date.now() - s) / ms), e = 1 - Math.pow(1 - k, 3); el.textContent = won(Math.round(to * e / 100) * 100); if (k < 1) requestAnimationFrame(f); else el.textContent = won(to); })();
  }

  // ── 화면 그리기 ────────────────────────────────────────
  function firstUndrawn() { for (var i = 0; i < D.prizes.length; i++) if (!D.state.lucky[D.prizes[i].k]) return i; return D.prizes.length; }
  function stats() {
    return '<div class="stats"><div class="stat"><small>참여 투자자</small><b><span id="sCnt">' + D.count + '</span><i>명</i></b></div>' +
      '<div class="stat"><small>총 투자금</small><b><span id="sSum">' + won(D.sum) + '</span><i>만원</i></b></div></div>';
  }
  function qrBlock(small) {
    var s = D.state;
    return '<div class="qr-row"><div class="qr"' + (small ? ' style="width:min(24vh,20vw)"' : '') + '><img src="/invest/qr.svg" alt="IR 피칭 투자 접속 QR 코드"></div><div class="qr-side"><div class="url">e-mba.io/invest</div>' +
      (small ? '' : '<ul class="steps"><li>1. 휴대폰 카메라로 <b>QR 코드</b>를 비춥니다</li><li>2. 이름과 휴대폰 뒷번호 4자리를 입력합니다</li><li>3. 발표가 끝나면 <b>' + won(s.budget.gen) + '만원</b>을 원하는 팀에 투자합니다</li><li>4. 투자하신 분께 <b>럭키드로우 추첨번호</b>가 나옵니다</li></ul>') + '</div></div>';
  }
  function podium(rev) {
    var h = '<div class="podium">';
    D.awards.forEach(function (a) {
      var open = rev >= 4 - a.rank, id = D.rank[a.rank - 1], t = team(id);
      h += '<div class="pod r' + a.rank + (open ? '' : ' hid') + '" data-r="' + a.rank + '"><div class="rk">' + a.rank + '위</div><div class="aw">' + esc(a.name) + ' · 상금 ' + esc(a.prize) + '</div>' +
        '<div class="tm">' + (open ? esc(t.team) : '?') + '</div><div class="pn">' + (open ? esc(t.name) + ' 대표' : '') + '</div>' +
        '<div class="am">' + (open ? '<span data-am="' + D.totals[id] + '">' + won(D.totals[id]) + '</span><i>만원</i>' : '') + '</div></div>';
    });
    return h + '</div>';
  }
  function board() {
    var max = Math.max.apply(null, D.rank.filter(function (id) { return !team(id).out; }).map(function (id) { return D.totals[id]; }).concat([1]));
    var h = '<div class="board">';
    D.rank.forEach(function (id, i) {
      var t = team(id);
      if (t.out) { h += '<div class="brow out"><div class="rk">-</div><div class="tm">' + esc(t.team) + '<small>' + esc(t.name) + ' 대표</small></div><div class="bw"></div><div class="am">기권</div></div>'; return; }
      h += '<div class="brow"><div class="rk">' + (i + 1) + '</div><div class="tm">' + esc(t.team) + '<small>' + esc(t.name) + ' 대표 · 투자자 ' + D.cnts[id] + '명</small></div>' +
        '<div class="bw"><i data-w="' + (D.totals[id] / max * 100) + '"></i></div><div class="am">' + won(D.totals[id]) + '<i>만원</i></div></div>';
    });
    return h + '</div>';
  }
  function winnersHtml(d, one) {
    return '<div class="winners' + (one ? ' one' : '') + '">' + d.winners.map(function (w) {
      return '<div class="wn"><div class="no">' + w.num + '</div><div class="nm">' + esc(w.n) + '</div></div>';
    }).join('') + '</div>';
  }
  function viewHtml() {
    var s = D.state, p = s.phase;
    if (p === 'ready') return '<div class="s-kicker">IR PITCHING DAY</div><h1 class="s-title">오늘은 모두가 투자자입니다</h1>' + qrBlock(false);
    if (p === 'open') return '<div class="s-kicker">IR PITCHING DAY</div><h1 class="s-title">투자 진행 중</h1><p class="s-sub">투자금을 원하는 팀에 모두 배분하고 <b>투자 확정</b>을 눌러 주세요</p>' +
      '<div class="open-row"><div><div class="qr"><img src="/invest/qr.svg" alt="IR 피칭 투자 접속 QR 코드"></div><div class="url">e-mba.io/invest</div></div>' + stats() + '</div>';
    if (p === 'closed') return '<div class="shutter">투자 마감</div>' + stats();
    if (p === 'result') {
      if (suspense) return '<div class="s-kicker">THE FINAL INVESTMENT</div><div class="drum">' + esc(suspense.label) + '</div>' + podium(shown);
      if (shown >= 4) return '<div class="s-kicker">THE FINAL INVESTMENT</div><h1 class="s-title" style="font-size:clamp(32px,4.4vw,72px)">IR 피칭 최종 결과</h1>' + board() + '<p class="s-sub">발표에 나서주신 모든 팀에 큰 박수 부탁드립니다</p>';
      return '<div class="s-kicker">THE FINAL INVESTMENT</div><h1 class="s-title" style="font-size:clamp(32px,4.4vw,72px)">IR 피칭 결과 발표</h1>' + podium(shown);
    }
    // 럭키드로우
    if (lk >= D.prizes.length) {
      return '<div class="s-kicker">LUCKY DRAW</div><h1 class="s-title" style="font-size:clamp(32px,4.4vw,72px)">당첨을 축하드립니다</h1><div class="sum">' + D.prizes.map(function (z) {
        var d = s.lucky[z.k];
        return '<div><b>' + esc(z.name) + '</b><span>' + (d ? d.winners.map(function (w) { return esc(w.n) + ' (' + w.num + ')'; }).join(', ') : '추첨 전') + '</span></div>';
      }).join('') + '</div>';
    }
    var z = D.prizes[lk], d = s.lucky[z.k], head = '<div class="s-kicker">LUCKY DRAW</div><div class="prize">' + esc(z.name) + '</div><p class="pdesc">' + esc([z.desc, z.n + '명'].filter(Boolean).join(' · ')) + '</p>';
    if (!d) return head + '<p class="s-sub" style="margin-top:5vh">IR 피칭 투자에 참여하신 <b>' + D.pool + '분</b> 가운데 추첨합니다</p>';
    if (d.showAt > now()) return head + '<div class="roll" id="roll">000</div>';
    return head + winnersHtml(d, z.n === 1);
  }
  function paint() {
    if (!D) return;
    var s = D.state, d = s.phase === 'lucky' && lk < D.prizes.length ? s.lucky[D.prizes[lk].k] : null;
    var key = [s.phase, s.reveal, shown, suspense ? suspense.label : '', lk, d ? d.winners.map(function (w) { return w.num; }).join('.') + (d.showAt > now() ? 'r' : 's') : '', s.teams.length, s.budget.gen, s.phase === 'result' || s.phase === 'ready' ? '' : ''].join('|');
    if (key !== vkey) {
      var was = vkey; vkey = key;
      view.innerHTML = viewHtml();
      requestAnimationFrame(function () { [].forEach.call(view.querySelectorAll('[data-w]'), function (e) { e.style.width = e.getAttribute('data-w') + '%'; }); });
      if (d && d.showAt > now()) startRoll(d);
      if (s.phase === 'closed' && was && was.indexOf('open') === 0) ding();
    }
    var c = $('#sCnt'), m = $('#sSum'); if (c) c.textContent = D.count; if (m) m.textContent = won(D.sum);
    // 공개 연출: 서버의 공개 단계가 화면보다 앞서 있으면 뜸을 들인 뒤 보여 준다
    if (s.phase === 'result' && s.reveal > shown && !suspense) {
      var rk = 3 - shown;
      if (rk >= 1) {
        var ms = rk === 1 ? 4500 : 2600;
        suspense = { label: rk + '위, ' + D.awards[rk - 1].name + '은…' };
        drum(ms); paint();
        setTimeout(function () {
          suspense = 0; shown++; paint();
          var el = view.querySelector('.pod.r' + rk); if (el) { el.classList.add('pop'); var a = el.querySelector('[data-am]'); if (a) countUp(a, +a.getAttribute('data-am'), 1600); }
          if (rk === 1) { fanfare(); confetti(9000); } else ding();
        }, ms);
      } else { shown = s.reveal; paint(); }
    }
    controls();
    clearInterval(tickT);
    if (s.phase === 'open') tickT = setInterval(function () {
      var e = $('#clk'); if (!e) return; e.textContent = D.count + '명';
    }, 250);
  }
  function startRoll(d) {
    clearInterval(rolling);
    var last = 0;
    rolling = setInterval(function () {
      var e = $('#roll'), l = d.showAt - now();
      if (!e || l <= 0) {
        clearInterval(rolling); rolling = 0; vkey = ''; paint();
        if (D.prizes[lk] && (D.prizes[lk].k === 'jackpot' || D.prizes[lk].k === 'glass')) { fanfare(); confetti(9000); } else { ding(); confetti(3500); }
        return;
      }
      e.textContent = 100 + Math.floor(Math.random() * 900);
      if (Date.now() - last > (l < 1500 ? 220 : 90)) { last = Date.now(); beep(500 + Math.random() * 500, 0, 0.05, 0.08, 'square'); }
    }, 60);
  }

  // ── 조작 버튼 ──────────────────────────────────────────
  function controls() {
    var s = D.state, p = s.phase, label = '', ex = '';
    info.innerHTML = (D.listed ? '명단 ' + D.listed + '명 · ' : '') + '참여 <b>' + D.count + '명</b> (전문투자자 ' + D.pro + '명) · 총 <b>' + won(D.sum) + '만원</b> · 추첨 대상 <b>' + D.pool + '명</b>' + (D.tie ? ' · <b style="color:#FFD27A">동점이 있습니다. 순위를 확인해 주세요</b>' : '');
    if (p === 'ready') label = '투자 시작';
    else if (p === 'open') { label = armed ? '한 번 더 누르면 마감됩니다' : '투자 마감'; ex = ''; }
    else if (p === 'closed') { label = '결과 발표 화면으로'; ex = '<button class="cb" type="button" data-x="reopen">투자 다시 열기</button>'; }
    else if (p === 'result') {
      label = ['3위 공개', '2위 공개', '1위 공개', '전체 순위 보기', '럭키드로우로 넘어가기'][Math.min(4, s.reveal)];
      if (s.reveal > 0) ex = '<button class="cb" type="button" data-x="unreveal">한 단계 뒤로</button>';
    } else {
      if (lk >= D.prizes.length) label = '추첨 완료';
      else {
        var z = D.prizes[lk], d = s.lucky[z.k];
        if (!d) label = z.name + ' 추첨';
        else { label = lk + 1 < D.prizes.length ? '다음: ' + D.prizes[lk + 1].name : '전체 당첨자 보기'; ex = '<button class="cb" type="button" data-x="redraw">재추첨</button>'; }
      }
      ex += '<button class="cb" type="button" data-x="toresult">결과 화면 다시 보기</button>';
    }
    if (!busy) { bMain.textContent = label; bMain.disabled = !!suspense || !!rolling || (p === 'lucky' && lk >= D.prizes.length); }
    if (extra.getAttribute('data-k') !== ex) { extra.innerHTML = ex; extra.setAttribute('data-k', ex); }
  }
  bMain.onclick = function () {
    if (!D || busy) return;
    ac();
    var s = D.state, p = s.phase;
    if (p === 'ready') act({ op: 'open', min: 10 }, bMain, '여는 중…');
    else if (p === 'open') {
      if (!armed) { armed = setTimeout(function () { armed = 0; controls(); }, 4000); controls(); return; }
      clearTimeout(armed); armed = 0; act({ op: 'close' }, bMain, '마감하는 중…');
    }
    else if (p === 'closed') act({ op: 'result' }, bMain, '집계하는 중…');
    else if (p === 'result') {
      if (s.reveal >= 4) { lk = firstUndrawn(); act({ op: 'lucky' }, bMain, '넘어가는 중…'); }
      else act({ op: 'reveal' }, bMain, '공개하는 중…');
    } else {
      var z = D.prizes[lk]; if (!z) return;
      if (!s.lucky[z.k]) act({ op: 'draw', k: z.k }, bMain, '추첨하는 중…');
      else { lk++; vkey = ''; paint(); }
    }
  };
  extra.addEventListener('click', function (e) {
    var b = e.target.closest('[data-x]'); if (!b || busy) return;
    var x = b.getAttribute('data-x');
    if (x === 'extend') act({ op: 'extend' }, b, '연장 중…').then(function (d) { if (d) toast('1분 연장했습니다.', true); });
    else if (x === 'reopen') act({ op: 'open', min: 2 }, b, '여는 중…').then(function (d) { if (d) toast('투자를 2분간 다시 열었습니다.', true); });
    else if (x === 'unreveal') act({ op: 'unreveal' }, b, '되돌리는 중…');
    else if (x === 'toresult') act({ op: 'result' }, b, '이동 중…');
    else if (x === 'redraw') redrawPanel();
  });
  function redrawPanel() {
    var z = D.prizes[lk], d = D.state.lucky[z.k]; if (!d) return;
    layer.innerHTML = '<div class="panel" id="pn"><div class="in"><h2>' + esc(z.name) + ' 재추첨</h2><p>자리에 없는 당첨자를 고르면 그 번호는 제외하고 다시 한 명을 뽑습니다. 되돌릴 수 없습니다.</p>' +
      d.winners.map(function (w) { return '<div><button class="pb line" type="button" data-n="' + w.num + '">' + w.num + '번 ' + esc(w.n) + ' 대신 다시 뽑기</button></div>'; }).join('') +
      '<div><button class="pb" type="button" data-close>닫기</button></div></div></div>';
    $('#pn').onclick = function (e) {
      if (e.target.id === 'pn' || e.target.hasAttribute('data-close')) { layer.innerHTML = ''; return; }
      var b = e.target.closest('[data-n]'); if (!b) return;
      act({ op: 'redraw', k: z.k, num: +b.getAttribute('data-n') }, b, '다시 뽑는 중…').then(function (r) { if (r) layer.innerHTML = ''; });
    };
  }

  // ── 설정 ───────────────────────────────────────────────
  $('#bSet').onclick = function () {
    var s = D.state, lock = s.phase !== 'ready';
    layer.innerHTML = '<div class="panel" id="pn"><div class="in"><h2>설정</h2><p>참석자 접속 주소: <b>e-mba.io/invest</b></p>' +
      '<h3>발표팀과 투자금</h3><p>한 줄에 한 팀씩 「팀명 | 대표자」 형식으로 적습니다. 불참한 팀은 줄 끝에 「| 기권」을 붙입니다.' + (lock ? ' 투자가 시작된 뒤에는 바꿀 수 없습니다.' : '') + '</p>' +
      '<textarea id="sT"' + (lock ? ' disabled' : '') + '>' + esc(s.teams.map(function (t) { return t.team + ' | ' + t.name + (t.out ? ' | 기권' : ''); }).join('\n')) + '</textarea>' +
      '<div class="g2"><label><span>일반 참석자 투자금(만원)</span><input id="sG" inputmode="numeric" value="' + s.budget.gen + '"' + (lock ? ' disabled' : '') + '></label>' +
      '<label><span>전문투자자 투자금(만원)</span><input id="sP" inputmode="numeric" value="' + s.budget.pro + '"' + (lock ? ' disabled' : '') + '></label></div>' +
      '<button class="pb" type="button" id="sSave"' + (lock ? ' disabled' : '') + '>저장</button>' +
      '<h3>참석자 명단 (등록 ' + (D.listed || 0) + '명)</h3><p>명단을 등록하면 <b>이름과 휴대폰 뒷번호 4자리가 일치하는 사람만</b> 참여할 수 있습니다. 비워서 저장하면 누구나 참여할 수 있습니다. 한 줄에 한 명씩 「이름, 전화번호」로 적습니다(엑셀에서 이름·전화번호 두 칸을 복사해 붙여도 됩니다). 행사 중에도 추가할 수 있습니다.</p>' +
      '<textarea id="sL" placeholder="홍길동, 010-1234-5678"></textarea><button class="pb" type="button" id="sLSave">명단 저장</button> <button class="pb line" type="button" id="sLLoad">등록된 명단 불러오기</button><div id="sLOut"></div>' +
      '<h3>전문투자자 (1,000만원)</h3><p>코드 없이, 등록된 6명이 이름과 휴대폰 뒷번호 4자리를 넣으면 자동으로 전문투자자가 됩니다.</p>' +
      '<h3>운영자 링크</h3><p>다른 노트북에서 로그인 없이 이 화면을 열 수 있는 링크입니다(48시간 유효). 진행 담당자에게만 전달하세요.</p><button class="pb line" type="button" id="sOp">운영자 링크 만들기</button><div id="sOpOut"></div>' +
      '<h3>팀별 응원 메시지</h3><button class="pb" type="button" id="sC">응원 메시지 보기</button><div id="sCOut"></div>' +
      '<h3>참여자 명단</h3><button class="pb line" type="button" id="sV">명단 불러오기</button> <button class="pb line" type="button" id="sCsv" hidden>엑셀용 파일 받기</button><div id="sVOut"></div>' +
      '<h3>초기화</h3><p>리허설이 끝난 뒤 모든 투자·추첨 기록을 지우고 처음으로 돌립니다. 팀과 투자금 설정은 유지됩니다. 지운 기록은 되살릴 수 없습니다.</p>' +
      '<input id="sR" placeholder="초기화 라고 입력"><button class="pb" type="button" id="sReset">모든 기록 지우기</button>' +
      '<h3>로그아웃</h3><button class="pb line" type="button" id="sOut">이 노트북에서 로그아웃</button>' +
      '<div><button class="pb" type="button" data-close>닫기</button></div></div></div>';
    var voters = [];
    $('#pn').onclick = function (e) { if (e.target.id === 'pn' || e.target.hasAttribute('data-close')) layer.innerHTML = ''; };
    $('#sSave').onclick = function () {
      var teams = $('#sT').value.split('\n').map(function (l) { var a = l.split('|'); return { team: (a[0] || '').trim(), name: (a[1] || '').trim(), out: /기권|불참/.test(a[2] || '') }; }).filter(function (t) { return t.team; });
      act({ op: 'setup', teams: teams, gen: $('#sG').value, pro: $('#sP').value }, this, '저장하는 중…').then(function (d) { if (d) { toast('저장했습니다.', true); vkey = ''; paint(); } });
    };
    $('#sLLoad').onclick = function () {
      var b = this; b.disabled = true; b.textContent = '불러오는 중…';
      call('POST', { op: 'rosterget' }).then(function (d) {
        b.disabled = false; b.textContent = '등록된 명단 불러오기';
        if (!d.ok) return toast('명단을 불러오지 못했습니다.');
        $('#sL').value = (d.allow || []).map(function (k) { return k.replace('|', ', '); }).join('\n');
        $('#sLOut').innerHTML = '<p>등록된 ' + (d.allow || []).length + '명을 불러왔습니다. 전화번호는 뒷번호 4자리만 저장됩니다.</p>';
      }).catch(function () { b.disabled = false; b.textContent = '등록된 명단 불러오기'; toast('연결이 원활하지 않습니다.'); });
    };
    $('#sLSave').onclick = function () {
      act({ op: 'roster', text: $('#sL').value }, this, '저장하는 중…').then(function (d) {
        if (!d) return;
        toast(d.saved ? d.saved + '명을 등록했습니다.' : '명단을 비웠습니다. 누구나 참여할 수 있습니다.', true);
        $('#sLOut').innerHTML = (d.bad && d.bad.length ? '<p class="msg">읽지 못한 줄 ' + d.bad.length + '개: ' + d.bad.map(esc).join(' / ') + '</p>' : '') + '<p>현재 등록 ' + d.saved + '명</p>';
      });
    };
    $('#sOp').onclick = function () {
      act({ op: 'oplink' }, this, '만드는 중…').then(function (d) {
        if (d && d.token) $('#sOpOut').innerHTML = '<input readonly value="' + esc(location.origin + '/invest/admin#k=' + d.token) + '" style="margin-top:8px">';
      });
    };
    $('#sOpOut').addEventListener('focusin', function (e) { if (e.target.select) e.target.select(); });
    $('#sC').onclick = function () {
      var b = this; b.disabled = true; b.innerHTML = '<span class="spin" style="border-color:rgba(158,25,21,.3);border-top-color:#9E1915"></span>불러오는 중…';
      call('GET', null, '&full=1').then(function (d) {
        b.disabled = false; b.textContent = '응원 메시지 새로 불러오기';
        if (!d.ok) return toast('응원 메시지를 불러오지 못했습니다.');
        var vs = d.voters || [], h = '';
        D.state.teams.filter(function (t) { return !t.out; }).forEach(function (t) {
          var rows = vs.filter(function (v) { return v.cm && v.cm[t.id]; });
          h += '<div style="margin:14px 0"><b style="font-size:17px">' + esc(t.team) + '</b> <span style="color:#767676">' + esc(t.name) + ' 대표 · 메시지 ' + rows.length + '개</span>' +
            (rows.length ? '<table class="vt"><tr><th>이름</th><th>투자금</th><th>응원 메시지</th></tr>' + rows.map(function (v) { return '<tr><td>' + esc(v.n) + (v.role === 'pro' ? ' (전문)' : '') + '</td><td class="num">' + won((v.alloc || {})[t.id]) + '만원</td><td>' + esc(v.cm[t.id]) + '</td></tr>'; }).join('') + '</table>' : '<p>아직 메시지가 없습니다.</p>') + '</div>';
        });
        $('#sCOut').innerHTML = h || '<p>아직 메시지가 없습니다.</p>';
      }).catch(function () { b.disabled = false; b.textContent = '응원 메시지 보기'; toast('연결이 원활하지 않습니다.'); });
    };
    $('#sV').onclick = function () {
      var b = this; b.disabled = true; b.innerHTML = '<span class="spin" style="border-color:rgba(158,25,21,.3);border-top-color:#9E1915"></span>불러오는 중…';
      call('GET', null, '&full=1').then(function (d) {
        b.disabled = false; b.textContent = '명단 새로 불러오기';
        if (!d.ok) return toast('명단을 불러오지 못했습니다.');
        voters = d.voters || []; $('#sCsv').hidden = !voters.length;
        $('#sVOut').innerHTML = voters.length ? '<table class="vt"><tr><th>번호</th><th>이름</th><th>뒷번호</th><th>구분</th><th>응원 메시지</th></tr>' + voters.map(function (v) { return '<tr><td class="num">' + v.num + '</td><td>' + esc(v.n) + '</td><td class="num">' + esc(v.p4) + '</td><td>' + (v.role === 'pro' ? '전문' : '일반') + '</td><td>' + Object.keys(v.cm || {}).map(function (k) { return esc(team(k).team) + ': ' + esc(v.cm[k]); }).join('<br>') + '</td></tr>'; }).join('') + '</table>' : '<p>아직 참여자가 없습니다.</p>';
      }).catch(function () { b.disabled = false; b.textContent = '명단 불러오기'; toast('연결이 원활하지 않습니다.'); });
    };
    $('#sCsv').onclick = function () {
      var rows = [['추첨번호', '이름', '휴대폰뒷번호', '구분', '투자시각'].concat(D.state.teams.map(function (t) { return t.team; })).concat(['응원메시지'])];
      voters.forEach(function (v) { rows.push([v.num, v.n, v.p4, v.role === 'pro' ? '전문투자자' : '일반', new Date(v.at).toLocaleString('ko-KR')].concat(D.state.teams.map(function (t) { return v.alloc[t.id] || 0; })).concat([Object.keys(v.cm || {}).map(function (k) { return team(k).team + ': ' + v.cm[k]; }).join(' / ')])); });
      var csv = '﻿' + rows.map(function (r) { return r.map(function (c) { return '"' + String(c).replace(/"/g, '""') + '"'; }).join(','); }).join('\r\n');
      var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'IR피칭_참여자.csv'; a.click();
    };
    $('#sReset').onclick = function () {
      act({ op: 'reset', confirm: $('#sR').value.trim() }, this, '지우는 중…').then(function (d) { if (d) { shown = 0; lk = 0; vkey = ''; layer.innerHTML = ''; toast('모든 기록을 지우고 처음으로 돌렸습니다.', true); paint(); } });
    };
    $('#sOut').onclick = function () { token = ''; try { localStorage.removeItem(TK); } catch (e) {} clearTimeout(pollT); layer.innerHTML = ''; login(); };
  };
  $('#bFull').onclick = function () { if (document.fullscreenElement) document.exitFullscreen(); else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen(); };
  document.addEventListener('fullscreenchange', function () { $('#bFull').textContent = document.fullscreenElement ? '전체화면 끄기' : '전체화면'; });
  $('#bSound').onclick = function () { sound = !sound; this.textContent = sound ? '소리 켜짐' : '소리 꺼짐'; if (sound) { ac(); ding(); } };
})();
