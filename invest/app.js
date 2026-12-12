/* IR 피칭 투자 참석자 화면 (모바일) */
(function () {
  'use strict';
  var API = '/api/event', KEY = 'emba_invest_v1';
  var app = document.getElementById('app');
  var DEMO = /[?&]demo=1/.test(location.search);
  var me = DEMO ? null : load(), st = null, alloc = {}, skew = 0, busy = false, sheet = null, cmt = {}, timer = null, pollT = null;

  // 휴대폰 1대 = 참여자 1명: 기기 표식을 저장해 두고 모든 요청에 함께 보낸다
  var DEV = (function () {
    var d = '';
    try { d = localStorage.getItem('emba_dev') || ''; } catch (e) {}
    if (!d) { var m = document.cookie.match(/(?:^|; )emba_dev=([a-f0-9]{16,40})/); if (m) d = m[1]; }
    if (!/^[a-f0-9]{16,40}$/.test(d)) {
      var a = new Uint8Array(16); (window.crypto || window.msCrypto).getRandomValues(a);
      d = Array.prototype.map.call(a, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
    }
    try { localStorage.setItem('emba_dev', d); } catch (e) {}
    try { document.cookie = 'emba_dev=' + d + '; path=/; max-age=1209600; samesite=lax; secure'; } catch (e) {}
    return d;
  })();
  function load() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } }
  function save() { if (DEMO) return; try { localStorage.setItem(KEY, JSON.stringify(me)); } catch (e) {} }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function won(n) { return Number(n).toLocaleString('ko-KR'); }
  function api(method, body) {
    if (DEMO && body) return demoApi(body);
    if (body) body.dev = DEV;
    return fetch(method === 'GET' ? API + '?op=state' : API, {
      method: method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined, cache: 'no-store'
    }).then(function (r) { return r.json(); });
  }
  // 체험 모드(/invest?demo=1): 서버에 아무것도 저장하지 않고 화면만 미리 본다
  function demoApi(b) {
    var s = JSON.parse(JSON.stringify(st || {})); s.ok = true; s.phase = 'open'; s.now = Date.now(); s.closeAt = s.closeAt > Date.now() ? s.closeAt : Date.now() + 5 * 60000; s.wins = [];
    if (b.op === 'join') {
      // 데모: 서버와 같은 전문투자자 명단(이름 + 뒷번호)으로 1,000만원 확인
      var nk = String(b.name || '').replace(/\s+/g, ''), pro = !!b.code || [['강창동', '2535'], ['성상용', '1952'], ['조성철', '8050'], ['신현주', '0823'], ['안여령', '7597'], ['김광용', '3618']].some(function (x) { return x[1] === b.p4 && x[0] === nk; });
      return Promise.resolve({ ok: true, role: pro ? 'pro' : 'gen', budget: s.budget[pro ? 'pro' : 'gen'], vote: null, state: s });
    }
    return new Promise(function (r) { setTimeout(function () { r({ ok: true, vote: { num: 27, alloc: b.alloc, cm: b.cm, role: me && me.role || 'gen', at: Date.now() } }); }, 700); });
  }
  var ERR = {
    bad_input: '이름과 휴대폰 뒷번호 4자리를 확인해 주세요.',
    not_listed: '참석자 명단에서 찾지 못했습니다. 신청하신 이름과 휴대폰 뒷번호를 확인하시고, 계속 안 되면 진행요원에게 말씀해 주세요.',
    bad_code: '전문투자자 코드가 맞지 않습니다. 코드가 없으면 비워 두세요.',
    code_used: '이미 사용된 전문투자자 코드입니다. 진행요원에게 문의해 주세요.',
    not_open: '아직 투자 시작 전입니다. 잠시만 기다려 주세요.',
    closed: '투자가 마감되었습니다.',
    bad_sum: '투자금을 남김없이 모두 배분해 주세요.',
    bad_alloc: '투자 금액을 다시 확인해 주세요.',
    need_comment: '투자한 팀마다 응원 한마디나 선택한 이유를 적어 주세요.',
    device_used: '이 휴대폰으로는 이미 다른 분이 참여했습니다. 휴대폰 1대당 1명만 참여할 수 있으니 본인 휴대폰으로 접속해 주세요.',
    too_many: '요청이 많습니다. 잠시 후 다시 눌러 주세요.',
    server: '일시적인 오류입니다. 다시 한 번 눌러 주세요.'
  };
  function errText(d) { return ERR[d && d.error] || '연결이 원활하지 않습니다. 다시 한 번 눌러 주세요.'; }

  function setState(s) { if (!s || !s.ok) return; st = s; skew = s.now - Date.now(); }
  function left() { return st && st.closeAt ? Math.max(0, st.closeAt - (Date.now() + skew)) : 0; }
  function mmss(ms) { var s = Math.ceil(ms / 1000); return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2); }
  function remain() { var u = 0; for (var k in alloc) u += alloc[k]; return me.budget - u; }

  // ── 화면 ───────────────────────────────────────────────
  function render() {
    if (sheet) return;
    var h;
    if (!me) h = viewJoin();
    else if (me.vote) h = viewDone();
    else if (!st || st.phase === 'ready') h = viewWait();
    else if (st.phase === 'open') h = viewInvest();
    else h = viewClosed();
    app.innerHTML = (DEMO ? '<p class="msg" style="margin:0 0 12px">체험 화면입니다. 여기서 누른 내용은 저장되지 않습니다.</p>' : '') + h;
    tick();
  }
  function whoBar() {
    return '<div class="who"><span><b>' + esc(me.name) + '</b> 님' + (me.role === 'pro' ? ' · 전문투자자' : '') + '</span>' +
      (me.vote ? '' : '<button class="link" data-a="logout" type="button">정보 수정</button>') + '</div>';
  }
  function viewJoin() {
    return '<form class="card" id="joinF" novalidate>' +
      '<p class="lead">오늘은 여러분 모두가 <b>투자자</b>입니다. 발표를 듣고 마음에 드는 팀에 가상 투자금을 나눠 주세요. 투자에 참여하신 분께는 <b>럭키드로우 추첨번호</b>가 나옵니다.</p>' +
      '<label class="f"><span>이름</span><input name="name" autocomplete="name" maxlength="20" placeholder="홍길동" required></label>' +
      '<label class="f"><span>휴대폰 뒷번호 4자리</span><input name="p4" inputmode="numeric" pattern="[0-9]*" maxlength="4" placeholder="1234" required><em>참가 신청 때 적은 번호의 뒷자리입니다. 본인 확인과 당첨 확인에만 씁니다.</em></label>' +
      '<div id="codeBox" hidden><label class="f"><span>전문투자자 코드</span><input name="code" inputmode="numeric" pattern="[0-9]*" maxlength="4" placeholder="안내받은 4자리"></label></div>' +
      '<button class="link" type="button" data-a="code">전문투자자 코드가 있으신가요?</button>' +
      '<div id="err"></div>' +
      '<button class="btn" type="submit" id="joinB">입장하기</button></form>';
  }
  function viewWait() {
    return whoBar() + '<div class="card wait"><div class="dot"></div><h2>투자 시작 전입니다</h2>' +
      '<p>발표가 모두 끝나면 이 화면이 자동으로 투자 화면으로 바뀝니다. 이 페이지를 닫지 말고 기다려 주세요.</p></div>' +
      '<div class="card"><p class="lead">내 투자금 <b class="num">' + won(me.budget) + '만원</b><br>' + won(st ? st.unit : 100) + '만원 단위로 원하는 팀에 나눠 투자합니다. 한 팀에 모두 투자해도 됩니다.</p></div>';
  }
  function viewInvest() {
    var r = remain(), rows = '';
    st.teams.forEach(function (t) {
      var a = alloc[t.id] || 0;
      if (t.out) { rows += '<div class="team out"><div class="t"><b>' + esc(t.team) + '</b><small>' + esc(t.name) + '</small></div><div class="a">기권</div></div>'; return; }
      rows += '<div class="team' + (a ? ' on' : '') + '"><div class="t"><b>' + esc(t.team) + '</b><small>' + esc(t.name) + '</small></div>' +
        '<button class="pm" type="button" data-a="minus" data-id="' + t.id + '" aria-label="' + esc(t.team) + ' 투자금 줄이기"' + (a ? '' : ' disabled') + '>−</button>' +
        '<div class="a">' + won(a) + '<i>만원</i></div>' +
        '<button class="pm plus" type="button" data-a="plus" data-id="' + t.id + '" aria-label="' + esc(t.team) + ' 투자금 늘리기"' + (r >= st.unit ? '' : ' disabled') + '>+</button></div>';
    });
    return '<div class="bar"><div class="l"><small>남은 투자금</small><b>' + won(r) + '<i>만원</i></b></div>' +
      '<div class="r"><small>남은 시간</small><b id="clk">' + mmss(left()) + '</b></div></div>' +
      whoBar() + rows + '<div id="err"></div>' +
      '<div class="foot"><div class="in"><p>' + (r ? '투자금 ' + won(r) + '만원을 더 배분해 주세요.' : '모두 배분했습니다. 확정해 주세요.') + '</p>' +
      '<button class="btn" type="button" data-a="confirm"' + (r ? ' disabled' : '') + '>투자 확정</button></div></div>';
  }
  function viewClosed() {
    return whoBar() + '<div class="card wait"><h2>투자가 마감되었습니다</h2><p>결과는 행사장 화면에서 발표됩니다.</p></div>';
  }
  function viewDone() {
    var v = me.vote, li = '', win = '';
    var teams = (st && st.teams) || me.teams || [];
    teams.forEach(function (t) { if (v.alloc[t.id]) li += '<li><span>' + esc(t.team) + '</span><b>' + won(v.alloc[t.id]) + '만원</b>' + (v.cm && v.cm[t.id] ? '<em>' + esc(v.cm[t.id]) + '</em>' : '') + '</li>'; });
    ((st && st.wins) || []).forEach(function (w) { if (w.num === v.num) win = '<div class="win"><b>축하합니다! ' + esc(w.prize) + ' 당첨</b>' + esc(w.desc) + '<br>앞으로 나와 주세요.</div>'; });
    return whoBar() + '<div class="ticket"><small>LUCKY DRAW NUMBER</small><div class="n">' + v.num + '</div>' +
      '<p>럭키드로우 추첨번호입니다.<br>행사 마지막에 추첨하니 끝까지 함께해 주세요.</p></div>' + win +
      '<div class="card"><h3>내 투자 내역</h3><ul class="mine">' + li + '</ul></div>' +
      '<p class="lead" style="margin-top:14px;font-size:15px;color:#767676">투자는 확정되어 수정할 수 없습니다. 이 화면을 캡처해 두시면 편합니다.</p>';
  }
  function showSheet() {
    var li = '';
    st.teams.forEach(function (t) {
      if (alloc[t.id]) li += '<li class="cmli"><div class="cmh"><span>' + esc(t.team) + '</span><b>' + won(alloc[t.id]) + '만원</b></div>' +
        '<input class="cm" type="text" maxlength="100" data-id="' + t.id + '" autocomplete="off" placeholder="응원 한마디나 선택한 이유" value="' + esc(cmt[t.id] || '') + '"></li>';
    });
    sheet = document.createElement('div');
    sheet.className = 'sheet'; sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-modal', 'true');
    sheet.innerHTML = '<div class="box"><h3>이대로 투자할까요?</h3><p class="cmhelp">투자한 팀마다 <b>응원 한마디나 선택한 이유</b>를 적어 주세요. 적으셔야 럭키드로우 추첨번호가 나옵니다.</p><ul>' + li + '</ul>' +
      '<p class="warn">확정한 뒤에는 수정할 수 없습니다.</p><div id="serr"></div>' +
      '<div class="row"><button class="btn ghost" type="button" data-a="back">다시 고르기</button>' +
      '<button class="btn" type="button" data-a="vote" id="voteB">확정하기</button></div></div>';
    document.body.appendChild(sheet);
    var f0 = sheet.querySelector('input.cm'); if (f0) f0.focus();
  }
  function closeSheet() { if (sheet) { sheet.remove(); sheet = null; } }
  function setBusy(btn, on, label) {
    busy = on; if (!btn) return;
    btn.disabled = on;
    btn.innerHTML = on ? '<span class="spin"></span>' + label : label;
  }
  function msg(id, text, ok) { var e = document.getElementById(id); if (e) e.innerHTML = text ? '<p class="msg' + (ok ? ' ok' : '') + '" role="alert">' + esc(text) + '</p>' : ''; }

  // ── 동작 ───────────────────────────────────────────────
  function doJoin(f) {
    if (busy) return;
    var b = { op: 'join', name: f.name.value, p4: f.p4.value, code: f.code ? f.code.value : '' };
    if (b.name.replace(/\s/g, '').length < 2 || !/^\d{4}$/.test(b.p4)) return msg('err', ERR.bad_input);
    var btn = document.getElementById('joinB');
    setBusy(btn, true, '확인하는 중…');
    api('POST', b).then(function (d) {
      setBusy(btn, false, '입장하기');
      if (!d.ok) return msg('err', errText(d));
      me = { name: b.name.replace(/\s/g, ''), p4: b.p4, code: d.role === 'pro' ? String(b.code).replace(/\D/g, '') : '', role: d.role, budget: d.budget, vote: d.vote };
      setState(d.state); if (me.vote) me.teams = st.teams;
      save(); alloc = {}; render();
    }).catch(function () { setBusy(btn, false, '입장하기'); msg('err', errText()); });
  }
  function doVote() {
    if (busy) return;
    var btn = document.getElementById('voteB'), cm = {}, miss = false;
    [].forEach.call(document.querySelectorAll('input.cm'), function (i) { var v = i.value.replace(/\s+/g, ' ').trim(); cmt[i.getAttribute('data-id')] = v; cm[i.getAttribute('data-id')] = v; if (v.length < 2) { miss = true; i.classList.add('bad'); } else i.classList.remove('bad'); });
    if (miss) return msg('serr', '투자한 팀마다 응원 한마디나 선택한 이유를 두 글자 이상 적어 주세요.');
    msg('serr', '');
    setBusy(btn, true, '확정하는 중…');
    api('POST', { op: 'vote', name: me.name, p4: me.p4, code: me.code, alloc: alloc, cm: cm }).then(function (d) {
      setBusy(btn, false, '확정하기');
      if (!d.ok) { msg('serr', errText(d)); if (d.error === 'closed' || d.error === 'not_open') { closeSheet(); poll(); } return; }
      me.vote = d.vote; me.teams = st.teams; save(); closeSheet(); render(); window.scrollTo(0, 0);
    }).catch(function () { setBusy(btn, false, '확정하기'); msg('serr', errText()); });
  }
  document.addEventListener('input', function (e) { if (e.target.classList && e.target.classList.contains('cm') && e.target.value.trim().length >= 2) { e.target.classList.remove('bad'); if (!document.querySelector('input.cm.bad')) msg('serr', ''); } });
  document.addEventListener('submit', function (e) { if (e.target.id === 'joinF') { e.preventDefault(); doJoin(e.target); } });
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-a]'); if (!b || b.disabled) return;
    var a = b.getAttribute('data-a'), id = b.getAttribute('data-id');
    if (a === 'code') { document.getElementById('codeBox').hidden = false; b.hidden = true; document.querySelector('[name=code]').focus(); }
    else if (a === 'logout') { if (!busy) { me = null; alloc = {}; try { localStorage.removeItem(KEY); } catch (x) {} render(); } }
    else if (a === 'plus') { if (remain() >= st.unit) { alloc[id] = (alloc[id] || 0) + st.unit; render(); } }
    else if (a === 'minus') { if (alloc[id]) { alloc[id] -= st.unit; if (!alloc[id]) delete alloc[id]; render(); } }
    else if (a === 'confirm') { if (!remain()) showSheet(); }
    else if (a === 'back') { if (!busy) closeSheet(); }
    else if (a === 'vote') doVote();
  });

  // ── 상태 확인 ──────────────────────────────────────────
  function tick() {
    clearInterval(timer);
    if (!me || me.vote || !st || st.phase !== 'open') return;
    timer = setInterval(function () { var c = document.getElementById('clk'); if (c) c.textContent = mmss(left()); }, 500);
  }
  function poll() {
    clearTimeout(pollT);
    if (document.hidden) { pollT = setTimeout(poll, 4000); return; }
    api('GET').then(function (d) {
      if (DEMO) { if (!st) { setState(d); render(); } return; }
      var before = st ? st.phase + '|' + st.closeAt + '|' + (st.wins || []).length + '|' + st.teams.length : '';
      setState(d);
      // 관리자가 초기화했으면 예전 투자 기록을 지운다 (리허설 → 본행사)
      if (me && me.vote && st.phase === 'ready' && st.closeAt === 0) { me.vote = null; save(); before = ''; }
      if (me && !me.vote && st.budget && st.budget[me.role] !== me.budget) { me.budget = st.budget[me.role]; alloc = {}; save(); before = ''; }
      var after = st.phase + '|' + st.closeAt + '|' + (st.wins || []).length + '|' + st.teams.length;
      if (before !== after) render();
    }).catch(function () {}).then(function () { pollT = setTimeout(poll, me && me.vote ? 10000 : st && st.phase === 'open' ? 4000 : 7000); });
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) poll(); });

  // 이미 투자한 사람이 다시 들어오면 서버 기록을 다시 확인한다
  if (me) {
    api('POST', { op: 'join', name: me.name, p4: me.p4, code: me.code }).then(function (d) {
      if (d.ok) { me.role = d.role; me.budget = d.budget; me.vote = d.vote; setState(d.state); if (me.vote) me.teams = st.teams; save(); }
      else if (d.error === 'bad_code' || d.error === 'bad_input' || d.error === 'not_listed' || d.error === 'device_used') { me = null; }
      render(); poll();
    }).catch(function () { render(); poll(); });
  } else { render(); poll(); }
})();
