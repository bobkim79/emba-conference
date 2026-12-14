{
  const $ = id => document.getElementById(id);
  const id = (new URLSearchParams(location.search).get('d') || '').replace(/[^0-9]/g, '');
  const d = (window.DECKS || []).find(x => x.id === id);
  const tr = $('tr');
  if (!d) { $('ttl').textContent = '발표자료를 찾을 수 없습니다'; tr.outerHTML = '<div class="msg">목록에서 다시 골라 주세요.</div>'; }
  else if (d.html) { location.replace('/slides/' + d.id + '.html'); }
  else {
    document.title = d.title + ' · 발표자료';
    $('part').textContent = d.part; $('ttl').textContent = d.title; $('who').textContent = d.who;
    let h = '';
    for (let i = 1; i <= d.n; i++) { const p = String(i).padStart(2, '0'); h += '<div class="sl"><img src="/slides/' + d.id + '/' + p + '.webp" alt="' + i + '번째 장" width="1600" height="900"' + (i > 2 ? ' loading="lazy"' : '') + '></div>'; }
    tr.innerHTML = h;
    let cur = 0;
    const paint = () => { $('cnt').innerHTML = '<b>' + (cur + 1) + '</b> / ' + d.n; $('bPrev').disabled = cur === 0; $('bNext').disabled = cur === d.n - 1; };
    const go = i => { cur = Math.max(0, Math.min(d.n - 1, i)); tr.children[cur].scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' }); paint(); };
    tr.addEventListener('scroll', () => { const i = Math.round(tr.scrollLeft / tr.clientWidth); if (i !== cur) { cur = i; paint(); } }, { passive: true });
    $('bPrev').onclick = () => go(cur - 1); $('bNext').onclick = () => go(cur + 1);
    document.addEventListener('keydown', e => { if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') { e.preventDefault(); go(cur + 1); } if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); go(cur - 1); } });
    $('bFull').onclick = () => { try { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen(); } catch (e) {} };
    paint(); tr.focus();
  }
}
