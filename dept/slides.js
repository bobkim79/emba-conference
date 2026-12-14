/* 발표자료 보기: 페이지를 떠나지 않고 화면 위에 띄운다 */
(function () {
  var D = window.DECKS || [], box = null, cur = 0, deck = null, last = null;
  function $(s, r) { return (r || document).querySelector(s); }
  function build() {
    box = document.createElement('div'); box.className = 'dkv'; box.hidden = true;
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', '발표자료');
    box.innerHTML = '<div class="dkv-top"><div><small class="dkv-k"></small><b class="dkv-t"></b></div><button type="button" class="dkv-x">닫기</button></div><div class="dkv-body"></div><div class="dkv-bot"><button type="button" class="dkv-p">이전</button><span class="dkv-cnt"></span><button type="button" class="dkv-n">다음</button></div>';
    document.body.appendChild(box);
    $('.dkv-x', box).onclick = close;
    $('.dkv-p', box).onclick = function () { go(cur - 1); };
    $('.dkv-n', box).onclick = function () { go(cur + 1); };
    document.addEventListener('keydown', function (e) {
      if (box.hidden) return;
      if (e.key === 'Escape') close();
      else if (deck && !deck.html && (e.key === 'ArrowRight' || e.key === 'PageDown')) { e.preventDefault(); go(cur + 1); }
      else if (deck && !deck.html && (e.key === 'ArrowLeft' || e.key === 'PageUp')) { e.preventDefault(); go(cur - 1); }
    });
  }
  function paint() {
    if (!deck || deck.html) return;
    $('.dkv-cnt', box).textContent = (cur + 1) + ' / ' + deck.n;
    $('.dkv-p', box).disabled = cur === 0; $('.dkv-n', box).disabled = cur === deck.n - 1;
  }
  function go(i) {
    var tr = $('.dkv-tr', box); if (!tr) return;
    cur = Math.max(0, Math.min(deck.n - 1, i));
    tr.children[cur].scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' }); paint();
  }
  function open(id, from) {
    deck = D.filter(function (x) { return x.id === id; })[0]; if (!deck) return;
    if (!box) build();
    last = from; cur = 0;
    $('.dkv-k', box).textContent = deck.part; $('.dkv-t', box).textContent = deck.title;
    var body = $('.dkv-body', box), h = '';
    if (deck.html) {
      body.innerHTML = '<iframe title="' + deck.title.replace(/"/g, '') + '" src="/slides/' + deck.id + '.html"></iframe>';
      body.style.cssText = 'flex:1;display:flex';
      $('.dkv-bot', box).hidden = true;
    } else {
      for (var i = 1; i <= deck.n; i++) {
        var p = (i < 10 ? '0' : '') + i;
        h += '<div class="dkv-sl"><img src="/slides/' + deck.id + '/' + p + '.webp" alt="' + i + '번째 장" width="1600" height="900"' + (i > 2 ? ' loading="lazy"' : '') + '></div>';
      }
      body.innerHTML = '<div class="dkv-tr" tabindex="0">' + h + '</div>';
      body.style.cssText = 'flex:1;display:flex;min-height:0';
      $('.dkv-bot', box).hidden = false;
      var tr = $('.dkv-tr', box);
      tr.addEventListener('scroll', function () { var k = Math.round(tr.scrollLeft / tr.clientWidth); if (k !== cur) { cur = k; paint(); } }, { passive: true });
      paint();
    }
    box.hidden = false; document.documentElement.style.overflow = 'hidden';
    $('.dkv-x', box).focus();
  }
  function close() {
    box.hidden = true; $('.dkv-body', box).innerHTML = ''; document.documentElement.style.overflow = '';
    if (last) last.focus();
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-deck]');
    if (b) { e.preventDefault(); open(b.getAttribute('data-deck'), b); }
  });
})();
