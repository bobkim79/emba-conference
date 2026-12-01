'use strict';
// 댓글: 보기는 누구나, 쓰기는 이메일 인증을 마친 원우만. 글(key)마다 comments/<key>.json 한 개에 모아 저장한다.
// GET  /api/comments            → { ok, c: { key: [{id,n,g,t,at}] } }  (이메일은 내보내지 않음)
// POST /api/comments {key,text} → 댓글 추가 (로그인 필요)
// DELETE ?key=…&id=…            → 본인 댓글 또는 관리자만 삭제
const { put, list } = require('@vercel/blob');
const L = require('./_lib');

const okKey = k => /^[a-z0-9-]{1,40}$/.test(String(k || ''));
async function readKey(key) {
  const r = await list({ prefix: 'comments/' + key + '.json', limit: 1 });
  const b = r.blobs.find(x => x.pathname === 'comments/' + key + '.json');
  if (!b) return [];
  try { const j = await (await fetch(b.url + '?t=' + Date.now(), { cache: 'no-store' })).json(); return Array.isArray(j) ? j : []; } catch (e) { return []; }
}
const save = (key, arr) => put('comments/' + key + '.json', JSON.stringify(arr), { access: 'public', contentType: 'application/json', addRandomSuffix: false, allowOverwrite: true });
const pub = a => a.map(({ by, ...r }) => r);

module.exports = async (req, res) => {
  try {
    if (req.method === 'GET') {
      const r = await list({ prefix: 'comments/', limit: 300 });
      const out = {};
      await Promise.all(r.blobs.map(async b => {
        try {
          const key = b.pathname.replace(/^comments\//, '').replace(/\.json$/, '');
          const j = await (await fetch(b.url + '?t=' + Date.now(), { cache: 'no-store' })).json();
          if (okKey(key) && Array.isArray(j) && j.length) out[key] = pub(j);
        } catch (e) {}
      }));
      return L.send(res, 200, { ok: true, c: out }, 'public, s-maxage=10, stale-while-revalidate=60');
    }
    const s = L.commentSessionFrom(req);
    if (!s) return L.send(res, 401, { ok: false, error: 'login' });
    if (req.method === 'POST') {
      if (L.limited('cm:' + s.e, 30, 60 * 60 * 1000)) return L.send(res, 429, { ok: false, error: 'too_many' });
      const b = await L.readJson(req, 4 * 1024);
      const key = String(b.key || ''), text = L.cleanLong(b.text, 300).replace(/\s*\n\s*/g, '\n');
      if (!okKey(key) || text.length < 1) return L.send(res, 400, { ok: false, error: 'empty' });
      const arr = await readKey(key);
      if (arr.length >= 100) return L.send(res, 400, { ok: false, error: 'full' });
      arr.push({ id: L.rid(), by: s.e, n: s.n, g: s.g || '', t: text, at: Date.now() });
      await save(key, arr);
      return L.send(res, 200, { ok: true, c: pub(arr) });
    }
    if (req.method === 'DELETE') {
      const u = new URL(req.url, 'http://x'), key = u.searchParams.get('key'), id = String(u.searchParams.get('id') || '').replace(/[^a-f0-9]/g, '');
      if (!okKey(key) || !id) return L.send(res, 400, { ok: false });
      const arr = await readKey(key), c = arr.find(x => x.id === id);
      if (!c) return L.send(res, 404, { ok: false });
      if (c.by !== s.e && !s.adm) return L.send(res, 403, { ok: false });
      const rest = arr.filter(x => x.id !== id);
      await save(key, rest);
      return L.send(res, 200, { ok: true, c: pub(rest) });
    }
    return L.send(res, 405, { ok: false });
  } catch (e) { console.error('comments', e && e.message); return L.send(res, 500, { ok: false, error: 'server' }); }
};
