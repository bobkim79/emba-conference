/* 경조사 카드 댓글: 보기는 누구나, 쓰기는 이메일 인증(명단 원우)한 사람만. 글·사진 올리기 권한과는 별개 */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s) };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] }) }
  var KEEP = 30 * 60 * 1000;
  function get(k) { try { var o = JSON.parse(localStorage.getItem(k) || 'null'); if (o && o.t && Date.now() - o.at < KEEP) return o.t } catch (e) {} return '' }
  function set(k, v) { try { v ? localStorage.setItem(k, JSON.stringify({ t: v, at: Date.now() })) : localStorage.removeItem(k) } catch (e) {} }
  function tok() { return get('emba_cm') || get('emba_post') }
  function api(path, body, method) {
    var o = { method: method || 'POST', headers: { 'Content-Type': 'application/json' } }, t = tok();
    if (t) o.headers.Authorization = 'Bearer ' + t;
    if (body) o.body = JSON.stringify(body);
    return fetch(path, o).then(function (r) { return r.json().catch(function () { return { ok: false } }).then(function (j) { j._s = r.status; return j }) });
  }
  var MAP = {}, KEY = '', EMAIL = '', ME = '';
  function load() { return fetch('/api/comments', { cache: 'no-cache' }).then(function (r) { return r.json() }).then(function (d) { if (d && d.ok) { MAP = d.c || {}; paint() } }).catch(function () {}) }
  function paint() { [].forEach.call(document.querySelectorAll('.cm-b'), function (b) { var n = (MAP[b.dataset.k] || []).length; b.textContent = n ? '댓글 ' + n : '댓글' }) }
  window.EMBA_CM = { paint: paint };

  var M = document.createElement('div');
  M.className = 'modal'; M.id = 'cmModal'; M.setAttribute('role', 'dialog'); M.setAttribute('aria-modal', 'true');
  M.innerHTML = '<div class="in pm"><h3 id="cmT">댓글</h3><div id="cmB"></div><div class="act"><button class="btn-lg cm-x" type="button">닫기</button></div></div>';
  document.body.appendChild(M);
  var st = document.createElement('style');
  st.textContent = '.cs-act{margin-top:auto;display:flex;gap:6px;flex-wrap:wrap}.cs-act a,.cs-act button{margin-top:0!important}.cm-b{background:#fff;color:var(--ink);font:inherit;font-weight:600;font-size:12px;padding:5px 12px;border:0;border-radius:999px;box-shadow:0 2px 6px rgba(0,0,0,.15);cursor:pointer}' +
    '.cml{list-style:none;margin:0 0 12px;padding:0;max-height:38vh;overflow:auto}.cml li{padding:8px 0;border-bottom:1px solid var(--line2,#e5e5e5);font-size:14px;line-height:1.5}.cml .w{font-weight:700;margin-right:6px}.cml .d{color:#888;font-size:12px}.cml .x{float:right;background:none;border:0;color:#999;font-size:12px;cursor:pointer}.cml .t{white-space:pre-wrap;word-break:break-word;margin-top:2px}.cmn{color:#888;font-size:13px;margin:0 0 12px}';
  document.head.appendChild(st);
  function body(h, t) { $('#cmB').innerHTML = h; if (t) $('#cmT').textContent = t }
  function close() { M.classList.remove('on'); document.body.style.overflow = '' }
  M.addEventListener('click', function (e) { if (e.target === M || e.target.closest('.cm-x')) close() });
  function fmt(t) { var d = new Date(t + 9 * 3600e3); return (d.getUTCMonth() + 1) + '.' + d.getUTCDate() + ' ' + String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0') }

  function list(msg) {
    var a = MAP[KEY] || [];
    var h = (msg ? '<p class="lmsg">' + msg + '</p>' : '') + (a.length ? '<ul class="cml">' + a.map(function (c) {
      return '<li><span class="w">' + esc((c.g ? c.g + ' ' : '') + c.n) + '</span><span class="d">' + fmt(c.at) + '</span><button class="x" type="button" data-id="' + esc(c.id) + '">삭제</button><div class="t">' + esc(c.t) + '</div></li>';
    }).join('') + '</ul>' : '<p class="cmn">아직 댓글이 없습니다.</p>');
    if (tok()) h += '<form class="lf" id="cmW" style="display:block"><textarea id="cmTx" maxlength="300" required placeholder="따뜻한 한마디를 남겨 주세요 (300자)" style="min-height:70px"></textarea><button class="btn-lg" type="submit" style="margin-top:8px">댓글 남기기</button></form>';
    else h += '<p class="cmn">댓글은 이메일 인증을 마친 원우만 남길 수 있습니다.</p><button class="btn-lg" type="button" id="cmLogin">이메일 인증하고 댓글 쓰기</button>';
    body(h);
  }
  function stepEmail(msg) {
    body((msg ? '<p class="lmsg">' + msg + '</p>' : '') + '<p>명단에 등록된 이메일을 입력해 주세요. 인증번호를 보내 드립니다.</p><form class="lf" id="cmE"><input type="email" id="cmEmail" required autocomplete="email" placeholder="example@naver.com" value="' + esc(EMAIL) + '"><button class="btn-lg" type="submit">인증번호 받기</button></form><p class="lhint"><a href="#" id="cmBack">돌아가기</a></p>');
  }
  function stepCode(msg) {
    body((msg ? '<p class="lmsg">' + msg + '</p>' : '') + '<p><b>' + esc(EMAIL) + '</b> 으로 인증번호를 보냈습니다. 스팸함도 확인해 주세요.</p><form class="lf" id="cmC"><input id="cmCode" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required autocomplete="one-time-code" placeholder="인증번호 6자리"><button class="btn-lg" type="submit">확인</button></form><p class="lhint"><a href="#" id="cmBack2">이메일 다시 입력</a></p>');
  }
  function lock(f, on) { [].forEach.call(f.querySelectorAll('button,input,textarea'), function (x) { x.disabled = !!on }) }

  M.addEventListener('click', function (e) {
    var t = e.target;
    if (t.id === 'cmLogin') return stepEmail();
    if (t.id === 'cmBack') { e.preventDefault(); return list() }
    if (t.id === 'cmBack2') { e.preventDefault(); return stepEmail() }
    if (t.classList.contains('x') && t.dataset.id) {
      if (!confirm('이 댓글을 삭제할까요?')) return;
      api('/api/comments?key=' + encodeURIComponent(KEY) + '&id=' + t.dataset.id, null, 'DELETE').then(function (d) {
        if (d.ok) { MAP[KEY] = d.c; if (!d.c.length) delete MAP[KEY]; paint(); list('삭제했습니다.') }
        else if (d._s === 401) { set('emba_cm', ''); list('로그인이 만료됐습니다.') } else list('삭제하지 못했습니다. 본인 댓글만 삭제할 수 있습니다.');
      });
    }
  });
  M.addEventListener('submit', function (e) {
    e.preventDefault(); var f = e.target;
    if (f.id === 'cmE') {
      EMAIL = $('#cmEmail').value.trim().toLowerCase(); lock(f, 1);
      api('/api/auth', { action: 'send', email: EMAIL }).then(function (d) {
        if (d.ok) return stepCode();
        if (d.error === 'too_soon') return stepCode('인증번호를 방금 보냈습니다. 1분 뒤에 다시 받을 수 있습니다.');
        stepEmail('인증번호를 보내지 못했습니다. 명단에 등록된 이메일인지 확인해 주세요.');
      }).catch(function () { stepEmail('서버에 연결하지 못했습니다.') });
    } else if (f.id === 'cmC') {
      lock(f, 1);
      api('/api/auth', { action: 'verify', scope: 'comment', email: EMAIL, code: $('#cmCode').value.trim() }).then(function (d) {
        if (d.ok) { set('emba_cm', d.token); return list('인증됐습니다. ' + esc(d.name) + '님, 댓글을 남겨 주세요.') }
        if (d.error === 'not_allowed') return stepEmail('명단에 없는 이메일입니다. 문의: bob@khu.ac.kr');
        if (d.error === 'wrong_code') return stepCode('인증번호가 맞지 않습니다. (남은 횟수 ' + d.left + '번)');
        stepEmail('인증번호가 만료됐거나 맞지 않습니다. 새로 받아 주세요.');
      }).catch(function () { stepCode('서버에 연결하지 못했습니다.') });
    } else if (f.id === 'cmW') {
      var tx = $('#cmTx').value; lock(f, 1);
      api('/api/comments', { key: KEY, text: tx }).then(function (d) {
        if (d.ok) { MAP[KEY] = d.c; paint(); return list() }
        if (d._s === 401) { set('emba_cm', ''); set('emba_post', ''); return list('로그인이 만료됐습니다. 다시 인증해 주세요.') }
        list(d.error === 'too_many' ? '잠시 후 다시 시도해 주세요.' : '댓글을 남기지 못했습니다.');
      }).catch(function () { list('서버에 연결하지 못했습니다.') });
    }
  });

  document.addEventListener('click', function (e) {
    var b = e.target.closest('.cm-b'); if (!b) return;
    e.stopPropagation(); KEY = b.dataset.k; M.classList.add('on'); document.body.style.overflow = 'hidden';
    $('#cmT').textContent = (b.dataset.n || '') + ' 댓글'; list();
    load().then(function () { if (M.classList.contains('on') && $('#cmW') === null && !$('#cmE') && !$('#cmC')) list() });
  });
  load();
})();
