'use strict';
// IR 피칭데이: 모바일 투자 + 결과 발표 + 럭키드로우
// 저장: Vercel Blob. 참여자 1명 = 파일 1개(덮어쓰기 금지 → 중복 투자 방지), 진행 상태 = s/<시각>.json (관리자만 기록, 매번 새 파일)
// GET  /api/event?op=state            → 참석자용 진행 상태 (짧게 캐시)
// POST /api/event {op:'join'|'vote'}  → 참석자 입장·투자 확정
// GET  /api/event?op=admin            → 관리자용 상태 + 집계 (로그인 필요)
// POST /api/event {op:…}              → 관리자 조작 (로그인 필요)
const crypto = require('crypto');
const { put, list, del } = require('@vercel/blob');
const L = require('./_lib');

const SECRET = process.env.SESSION_SECRET || '';
const hm = s => crypto.createHmac('sha256', SECRET || 'emba-event').update(s).digest('hex');
const NS = 'event/ir26-' + hm('event-ns').slice(0, 12) + '/';

const AWARDS = [
  { rank: 1, name: '유니콘상', prize: '100만원' },
  { rank: 2, name: '스케일업상', prize: '50만원' },
  { rank: 3, name: '라이징스타상', prize: '30만원' }
];
const PRIZES = [
  { k: 'luck', name: '5만원 스타벅스 상품권', n: 7, desc: '', dur: 4000 },
  { k: 'glass', name: 'AI 스마트 글래스', n: 1, desc: '마지막 행운상', dur: 8000 }
];
const DEFAULT_TEAMS = [
  { id: 't7', team: '로봇컴', name: '이경일' },
  { id: 't5', team: 'FOCUS', name: '조용철' },
  { id: 't6', team: 'MaloWEB', name: '김경수' },
  { id: 't1', team: 'NEXT50', name: '김동언' },
  { id: 't3', team: '말랑', name: '손소희' },
  { id: 't2', team: 'Railess', name: '김윤석', out: true },
  { id: 't4', team: 'TEAMPACK', name: '송현철', out: true }
];
const PITCH_ORDER = ['이경일', '조용철', '김경수', '김동언', '손소희', '김윤석', '송현철'];
// 전문투자자 코드 4개: 서버 비밀값에서 만들어 항상 같은 값이 나온다
const CODES = [0, 1, 2, 3].map(i => String(1000 + (parseInt(hm('pro-code-' + i).slice(0, 8), 16) % 9000)));

function defaultState() {
  return { v: 1, phase: 'ready', teams: DEFAULT_TEAMS, budget: { gen: 300, pro: 1000 }, unit: 100, closeAt: 0, closedAt: 0, reveal: 0, lucky: {}, excluded: [], allow: [] };
}

// ── 저장소 ───────────────────────────────────────────────
const urls = new Map();
async function findUrl(path) {
  if (urls.has(path)) return urls.get(path);
  const r = await list({ prefix: path, limit: 5 });
  const b = r.blobs.find(x => x.pathname === path);
  if (b) { urls.set(path, b.url); return b.url; }
  return null;
}
async function getJson(path) {
  const u = await findUrl(path);
  if (!u) return null;
  try {
    const r = await fetch(u + '?t=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) { urls.delete(path); return null; }
    return await r.json();
  } catch (e) { return null; }
}
const putJson = (path, obj, over) => put(path, JSON.stringify(obj), { access: 'public', contentType: 'application/json', addRandomSuffix: false, allowOverwrite: !!over });

// 진행 상태는 저장할 때마다 새 파일로 쓴다(덮어쓰지 않음). 덮어쓴 파일은 캐시 때문에 최대 1분간 옛 내용이 읽힐 수 있어서다.
let stC = null, stAt = 0, stPath = '';
const AUTO_OPEN_AT = Date.parse('2026-12-12T16:30:00+09:00'), AUTO_OPEN_MIN = 10;
async function getState(fresh) {
  if (!fresh && stC && Date.now() - stAt < 3000) return autoOpen(stC);
  const r = await list({ prefix: NS + 's/', limit: 1000 });
  const last = r.blobs.map(b => b).sort((a, b) => (a.pathname < b.pathname ? 1 : -1))[0];
  if (!last) { stC = defaultState(); stPath = ''; stAt = Date.now(); return autoOpen(stC); }
  if (last.pathname !== stPath || !stC) {
    let j = null;
    for (let i = 0; i < 3 && !j; i++) {
      try { const f = await fetch(last.url, { cache: 'no-store' }); if (f.ok) j = await f.json(); } catch (e) {}
      if (!j) await new Promise(z => setTimeout(z, 250));
    }
    if (!j) { if (stC) return autoOpen(stC); throw new Error('state_read'); }
    stC = Object.assign(defaultState(), j); stPath = last.pathname;
    // 투자 시작 전이고 기본 6팀 그대로인 저장본에는 로봇앤컴을 추가
    if (stC.phase === 'ready' && stC.teams && stC.teams.length === 6 && !stC.teams.some(t => t.name === '이경일')) stC.teams = stC.teams.concat([{ id: 't7', team: '로봇컴', name: '이경일' }]);
    // 발표 순서 변경(1회): 투자 시작 전 저장본은 새 순서로 정렬, 이후 관리자가 저장하면 그 순서를 유지
    if (stC.phase === 'ready' && stC.ord !== 4 && stC.teams) {
      const ix = t => { const i = PITCH_ORDER.indexOf(t.name); return i < 0 ? 99 : i; };
      stC.teams = stC.teams.map((t, i) => ({ t, i })).sort((a, b) => (ix(a.t) - ix(b.t)) || (a.i - b.i)).map(x => x.t);
      stC.ord = 4;
    }
    // 팀명 변경 반영(투자 시작 전): MALO → MaloWEB, 로봇앤컴 → 로봇컴
    if (stC.phase === 'ready' && stC.teams) stC.teams = stC.teams.map(t => t.team === 'MALO' ? Object.assign({}, t, { team: 'MaloWEB' }) : t.team === '대용량 저당 탄산 음료' ? Object.assign({}, t, { team: 'FOCUS' }) : t.team === 'ONE HAND MEDIA' ? Object.assign({}, t, { team: '말랑' }) : t.team === '로봇앤컴' ? Object.assign({}, t, { team: '로봇컴' }) : t);
    // 기권 표시가 없던 저장본: 팀팩(송현철)은 불참(기권)
    stC.teams = (stC.teams || []).map(t => t.out === undefined && t.team === 'TEAMPACK' ? Object.assign({}, t, { out: true }) : t);
    // 김윤석(Railess)도 IR 불참: 투자 시작 전 저장본은 기권 처리
    if (stC.phase === 'ready') stC.teams = stC.teams.map(t => t.team === 'Railess' && !t.out ? Object.assign({}, t, { out: true }) : t);
  }
  stAt = Date.now();
  return autoOpen(stC);
}
// 투자 자동 시작: 2026-12-12 16:30(한국 시간)이 되면 준비 상태에서 자동으로 투자를 연다
function autoOpen(s) {
  const t = Date.now();
  if (s && s.phase === 'ready' && !s.noAuto && (s.reveal | 0) === 0 && t >= AUTO_OPEN_AT && t < AUTO_OPEN_AT + 3 * 3600e3)
    return Object.assign({}, s, { phase: 'open', closedAt: 0, closeAt: AUTO_OPEN_AT + AUTO_OPEN_MIN * 60000 });
  return s;
}
async function saveState(s) {
  const path = NS + 's/' + String(Date.now()).padStart(15, '0') + '-' + L.rid() + '.json';
  await putJson(path, s, false);
  stC = s; stAt = Date.now(); stPath = path;
  try {
    const r = await list({ prefix: NS + 's/', limit: 1000 });
    const old = r.blobs.sort((a, b) => (a.pathname < b.pathname ? 1 : -1)).slice(3).map(b => b.url);
    if (old.length) await del(old);
  } catch (e) {}
}

const vcache = new Map();
async function allVotes() {
  const seen = new Set(), need = [];
  let cursor;
  do {
    const r = await list({ prefix: NS + 'v/', limit: 1000, cursor });
    for (const b of r.blobs) { seen.add(b.pathname); if (!vcache.has(b.pathname)) need.push(b); }
    cursor = r.hasMore ? r.cursor : null;
  } while (cursor);
  for (let i = 0; i < need.length; i += 25) {
    await Promise.all(need.slice(i, i + 25).map(async b => {
      try {
        const r = await fetch(b.url + '?t=' + Date.now(), { cache: 'no-store' });
        if (r.ok) { const j = await r.json(); if (j && j.id && j.alloc) vcache.set(b.pathname, j); }
      } catch (e) {}
    }));
  }
  for (const k of [...vcache.keys()]) if (!seen.has(k)) vcache.delete(k);
  return [...vcache.values()];
}
function validVotes(st, votes) {
  const ids = new Set(st.teams.map(t => t.id));
  return votes.filter(v => (!st.closedAt || v.at <= st.closedAt) && Object.keys(v.alloc).every(k => ids.has(k)));
}
function tally(st, votes) {
  const totals = {}, cnts = {};
  st.teams.forEach(t => { totals[t.id] = 0; cnts[t.id] = 0; });
  let sum = 0, pro = 0;
  for (const v of votes) {
    if (v.role === 'pro') pro++;
    for (const k in v.alloc) { const a = v.alloc[k] | 0; if (a > 0) { totals[k] += a; cnts[k]++; sum += a; } }
  }
  const byRank = (a, b) => (totals[b.id] - totals[a.id]) || (cnts[b.id] - cnts[a.id]) || (a.i - b.i);
  const all = st.teams.map((t, i) => ({ id: t.id, i, out: !!t.out }));
  // 기권 팀은 순위에서 제외하고 맨 아래에 둔다
  const rank = all.filter(x => !x.out).sort(byRank).concat(all.filter(x => x.out)).map(x => x.id);
  const tie = rank.filter(id => !st.teams.find(t => t.id === id).out).slice(0, 4).some((id, i, a) => i > 0 && totals[id] === totals[a[i - 1]] && totals[id] > 0);
  return { count: votes.length, pro, sum, totals, cnts, rank, tie };
}

// ── 참석자 ───────────────────────────────────────────────
const nameKey = n => String(n || '').replace(/\s+/g, '').toLowerCase();
function who(b) {
  const name = L.clean(b.name, 20).replace(/\s+/g, '');
  const p4 = String(b.p4 || '').replace(/\D/g, '');
  if (name.length < 2 || p4.length !== 4) return null;
  const code = ''; // 전문투자자 코드는 쓰지 않는다 (명단의 이름+뒷번호로만 판별)
  return { name, p4, code, key: nameKey(name) + '|' + p4, id: hm('id|' + nameKey(name) + '|' + p4).slice(0, 24) };
}
// 전문투자자(1,000만원): 이름 + 휴대폰 뒷번호가 이 명단과 맞으면 코드 없이 전문투자자로 참여한다
const PRO_PEOPLE = [
  { n: '강창동', p4: '2535' },
  { n: '성상용', p4: '1952' },
  { n: '조성철', p4: '8050' },
  { n: '신현주', p4: '0823' },
  { n: '안여령', p4: '7597' },
  { n: '김광용', p4: '3618' }
];
const isProPerson = w => PRO_PEOPLE.some(x => x.p4 === w.p4 && nameKey(x.n) === nameKey(w.name));
const roleOf = w => (w.code || isProPerson(w)) ? 'pro' : 'gen';
// 참석자 명단이 등록돼 있으면 이름 + 휴대폰 뒷번호가 일치하는 사람만 참여할 수 있다
const listed = (st, w) => !st.allow || !st.allow.length || st.allow.includes(w.key);
// 휴대폰 1대에서는 한 사람만 참여: 기기 표식(d/<기기ID>.json)을 덮어쓰기 금지로 먼저 잡는다
const devId = b => { const d = String(b.dev || '').toLowerCase(); return /^[a-f0-9]{16,40}$/.test(d) ? d : ''; };
async function devOwner(dev) { return dev ? await getJson(NS + 'd/' + dev + '.json') : null; }
async function claimDev(dev, id) {
  if (!dev) return true;
  try { await putJson(NS + 'd/' + dev + '.json', { id, at: Date.now() }, false); return true; }
  catch (e) { const j = await getJson(NS + 'd/' + dev + '.json'); return !!(j && j.id === id); }
}
const pubVote = v => ({ num: v.num, alloc: v.alloc, cm: v.cm || {}, role: v.role, at: v.at });
function pubState(st) {
  const now = Date.now(), wins = [];
  PRIZES.forEach(p => { const d = st.lucky[p.k]; if (d && d.showAt <= now) d.winners.forEach(w => wins.push({ num: w.num, prize: p.name, desc: p.desc })); });
  return { ok: true, phase: st.phase, teams: st.teams, budget: st.budget, unit: st.unit, closeAt: st.closeAt, now, wins, gate: !!(st.allow && st.allow.length) };
}

async function join(b, res) {
  const w = who(b);
  if (!w) return L.send(res, 400, { ok: false, error: 'bad_input' });
  const st = await getState();
  if (!listed(st, w)) return L.send(res, 200, { ok: false, error: 'not_listed' });
  if (w.code && !CODES.includes(w.code)) return L.send(res, 200, { ok: false, error: 'bad_code' });
  const dv = await devOwner(devId(b));
  if (dv && dv.id !== w.id) return L.send(res, 200, { ok: false, error: 'device_used' });
  const v = await getJson(NS + 'v/' + w.id + '.json');
  const role = v ? v.role : roleOf(w);
  return L.send(res, 200, { ok: true, role, budget: st.budget[role], vote: v ? pubVote(v) : null, state: pubState(st) });
}

async function vote(b, res) {
  const w = who(b);
  if (!w) return L.send(res, 400, { ok: false, error: 'bad_input' });
  const st = await getState();
  const path = NS + 'v/' + w.id + '.json';
  const old = await getJson(path);
  if (old) return L.send(res, 200, { ok: true, dup: true, vote: pubVote(old) });
  if (!listed(st, w)) return L.send(res, 200, { ok: false, error: 'not_listed' });
  if (st.phase !== 'open') return L.send(res, 200, { ok: false, error: st.phase === 'ready' ? 'not_open' : 'closed' });
  if (w.code && !CODES.includes(w.code)) return L.send(res, 200, { ok: false, error: 'bad_code' });
  const role = roleOf(w), budget = st.budget[role];
  const ids = new Set(st.teams.filter(t => !t.out).map(t => t.id)), alloc = {};
  let sum = 0;
  for (const k in (b.alloc || {})) {
    const a = Number(b.alloc[k]);
    if (!ids.has(k) || !Number.isInteger(a) || a < 0 || a % st.unit) return L.send(res, 400, { ok: false, error: 'bad_alloc' });
    if (a > 0) { alloc[k] = a; sum += a; }
  }
  if (sum !== budget) return L.send(res, 200, { ok: false, error: 'bad_sum' });
  if (!(await claimDev(devId(b), w.id))) return L.send(res, 200, { ok: false, error: 'device_used' });
  // 투자한 팀마다 응원 메시지나 선택 이유를 적어야 추첨번호가 나온다
  const cm = {};
  for (const k in alloc) {
    const t = L.clean(String((b.cm || {})[k] || ''), 100).replace(/\s+/g, ' ').trim();
    if (t.length < 2) return L.send(res, 200, { ok: false, error: 'need_comment' });
    cm[k] = t;
  }
  if (role === 'pro' && w.code) {
    try { await putJson(NS + 'j/' + w.code + '.json', { id: w.id, at: Date.now() }, false); }
    catch (e) {
      const j = await getJson(NS + 'j/' + w.code + '.json');
      if (!j || j.id !== w.id) return L.send(res, 200, { ok: false, error: j ? 'code_used' : 'server' });
    }
  }
  // 추첨번호는 투자를 마친 순서대로 1번부터 준다(같은 번호는 덮어쓰기 금지로 막고, 겹치면 다음 번호)
  let num = 0, n = 1, cursor;
  try { do { const r = await list({ prefix: NS + 'n/', limit: 1000, cursor }); n += r.blobs.length; cursor = r.cursor; } while (cursor); } catch (e) {}
  for (let i = 0; i < 60 && !num; i++, n++) {
    try { await putJson(NS + 'n/' + n + '.json', { id: w.id }, false); num = n; } catch (e) {}
  }
  if (!num) return L.send(res, 500, { ok: false, error: 'server' });
  const v = { id: w.id, n: w.name, p4: w.p4, role, alloc, cm, num, at: Date.now() };
  try { await putJson(path, v, false); }
  catch (e) {
    urls.delete(path);
    const again = await getJson(path);
    if (again) return L.send(res, 200, { ok: true, dup: true, vote: pubVote(again) });
    return L.send(res, 500, { ok: false, error: 'server' });
  }
  return L.send(res, 200, { ok: true, vote: pubVote(v) });
}

// ── 관리자 ───────────────────────────────────────────────
function adminFrom(req) {
  const raw = String(req.headers['authorization'] || '').replace(/^Bearer\s+/i, '');
  // 행사 당일 바로 열기 링크: 키 원문은 저장소에 없고 해시만 둔다
  if (raw && require('crypto').createHash('sha256').update(raw).digest('hex') === 'cc46d0aecf2ab18934cc8b228db3c62c2cd894f9a5456f748a408cd3d219e249') return { e: 'open-link', adm: 1, op: 1 };
  const p = L.verify(raw);
  return p && (p.adm || p.op) ? p : null;
}
function opToken() {
  const body = Buffer.from(JSON.stringify({ op: 1, exp: Date.now() + 48 * 3600 * 1000 })).toString('base64url');
  return body + '.' + crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
}
function pick(pool, n) {
  const a = pool.slice(), out = [];
  while (a.length && out.length < n) out.push(a.splice(crypto.randomInt(0, a.length), 1)[0]);
  return out;
}
function luckyPool(st, votes) {
  const used = new Set(st.excluded);
  PRIZES.forEach(p => { const d = st.lucky[p.k]; if (d) d.winners.forEach(w => used.add(w.num)); });
  return votes.filter(v => !used.has(v.num));
}
async function adminView(st, full) {
  const votes = validVotes(st, await allVotes()), t = tally(st, votes);
  const out = { ok: true, now: Date.now(), state: st, codes: CODES, awards: AWARDS, prizes: PRIZES, count: t.count, pro: t.pro, sum: t.sum, pool: luckyPool(st, votes).length, listed: (st.allow || []).length };
  out.state = Object.assign({}, st, { allow: undefined });
  if (st.phase !== 'ready' && st.phase !== 'open') Object.assign(out, { totals: t.totals, cnts: t.cnts, rank: t.rank, tie: t.tie });
  if (full) out.voters = votes.sort((a, b) => a.at - b.at).map(v => ({ num: v.num, n: v.n, p4: v.p4, role: v.role, at: v.at, alloc: v.alloc, cm: v.cm || {} }));
  return out;
}

async function adminPost(b, s, res) {
  const st = Object.assign({}, await getState(true));
  const now = Date.now(), op = b.op;
  if (op === 'oplink') {
    if (!s.adm) return L.send(res, 403, { ok: false, error: 'admin_only' });
    return L.send(res, 200, { ok: true, token: opToken() });
  }
  if (op === 'roster' || op === 'rosterget') {
    if (op === 'rosterget') return L.send(res, 200, { ok: true, allow: st.allow || [] });
    // 한 줄에 한 명: 이름과 전화번호(또는 뒷번호 4자리). 쉼표·탭·공백 어느 것으로 나눠도 된다
    const seen = new Set(), bad = [];
    String(b.text || '').split(/\r?\n/).forEach(line => {
      line = line.trim(); if (!line) return;
      const i = line.search(/\d/);
      const name = nameKey(L.clean((i < 0 ? line : line.slice(0, i)).split(/[,|\t]/)[0], 40));
      const rest = i < 0 ? '' : line.slice(i);
      // 전화번호처럼 보이는 숫자 묶음(8자리 이상) 중 마지막 것의 뒷 4자리, 없으면 4자리 숫자
      const runs = (rest.match(/\d[\d\s\-.)]{6,}\d/g) || []).map(x => x.replace(/\D/g, '')).filter(x => x.length >= 8);
      const m4 = rest.match(/(?:^|\D)(\d{4})(?:\D|$)/);
      const p4 = runs.length ? runs[runs.length - 1].slice(-4) : (m4 ? m4[1] : '');
      if (name.length >= 2 && p4) seen.add(name + '|' + p4); else bad.push(line.slice(0, 30));
    });
    if (seen.size > 2000) return L.send(res, 200, { ok: false, error: 'too_many' });
    st.allow = [...seen];
    await saveState(st);
    return L.send(res, 200, Object.assign(await adminView(st, false), { saved: st.allow.length, bad: bad.slice(0, 20) }));
  }
  if (op === 'setup') {
    if (st.phase !== 'ready') return L.send(res, 200, { ok: false, error: 'started' });
    const teams = (Array.isArray(b.teams) ? b.teams : []).map((t, i) => ({ id: 't' + (i + 1), team: L.clean(t.team, 40), name: L.clean(t.name, 20), out: !!t.out })).filter(t => t.team).slice(0, 10);
    if (teams.filter(t => !t.out).length < 3) return L.send(res, 200, { ok: false, error: 'teams' });
    const g = parseInt(b.gen, 10), p = parseInt(b.pro, 10);
    if (!(g > 0 && p > 0 && g % st.unit === 0 && p % st.unit === 0 && g <= 5000 && p <= 20000)) return L.send(res, 200, { ok: false, error: 'budget' });
    st.teams = teams; st.budget = { gen: g, pro: p };
  } else if (op === 'open') {
    if (st.phase !== 'ready' && st.phase !== 'closed') return L.send(res, 200, { ok: false, error: 'phase' });
    if (st.reveal > 0) return L.send(res, 200, { ok: false, error: 'revealed' });
    st.phase = 'open'; st.closedAt = 0; st.closeAt = now + Math.min(60, Math.max(1, parseInt(b.min, 10) || 5)) * 60000;
  } else if (op === 'extend') {
    if (st.phase !== 'open') return L.send(res, 200, { ok: false, error: 'phase' });
    st.closeAt = Math.max(st.closeAt, now) + 60000;
  } else if (op === 'close') {
    if (st.phase !== 'open') return L.send(res, 200, { ok: false, error: 'phase' });
    st.phase = 'closed'; st.closedAt = now;
  } else if (op === 'result') {
    if (st.phase !== 'closed' && st.phase !== 'lucky') return L.send(res, 200, { ok: false, error: 'phase' });
    st.phase = 'result';
  } else if (op === 'reveal') {
    if (st.phase !== 'result') return L.send(res, 200, { ok: false, error: 'phase' });
    st.reveal = Math.min(4, st.reveal + 1);
  } else if (op === 'unreveal') {
    if (st.phase !== 'result') return L.send(res, 200, { ok: false, error: 'phase' });
    st.reveal = Math.max(0, st.reveal - 1);
  } else if (op === 'lucky') {
    if (st.phase !== 'result' && st.phase !== 'closed') return L.send(res, 200, { ok: false, error: 'phase' });
    st.phase = 'lucky';
  } else if (op === 'draw' || op === 'redraw') {
    if (st.phase !== 'lucky') return L.send(res, 200, { ok: false, error: 'phase' });
    const p = PRIZES.find(x => x.k === b.k);
    if (!p) return L.send(res, 400, { ok: false });
    const votes = validVotes(st, await allVotes());
    st.lucky = Object.assign({}, st.lucky); st.excluded = st.excluded.slice();
    const mk = v => ({ num: v.num, n: v.n });
    if (op === 'draw') {
      if (!st.lucky[p.k]) {
        const w = pick(luckyPool(st, votes), p.n).map(mk);
        if (!w.length) return L.send(res, 200, { ok: false, error: 'empty_pool' });
        st.lucky[p.k] = { winners: w, at: now, showAt: now + p.dur };
      }
    } else {
      const d = st.lucky[p.k], num = parseInt(b.num, 10);
      const i = d ? d.winners.findIndex(w => w.num === num) : -1;
      if (i < 0) return L.send(res, 400, { ok: false });
      st.excluded.push(num);
      const w = pick(luckyPool(st, votes), 1).map(mk);
      if (!w.length) return L.send(res, 200, { ok: false, error: 'empty_pool' });
      const ws = d.winners.slice(); ws[i] = Object.assign(w[0], { re: 1 });
      st.lucky[p.k] = { winners: ws, at: d.at, showAt: now + 3500, reAt: now, reNum: w[0].num };
    }
  } else if (op === 'reset') {
    if (b.confirm !== '초기화') return L.send(res, 200, { ok: false, error: 'confirm' });
    let cursor;
    do {
      const r = await list({ prefix: NS, limit: 1000, cursor });
      const u = r.blobs.map(x => x.url);
      if (u.length) await del(u);
      cursor = r.hasMore ? r.cursor : null;
    } while (cursor);
    vcache.clear(); urls.clear(); stC = null; stPath = '';
    const keep = { teams: st.teams, budget: st.budget, allow: st.allow || [], ord: 4, noAuto: Date.now() >= AUTO_OPEN_AT ? 1 : 0 };
    await saveState(Object.assign(defaultState(), b.keep === false ? {} : keep));
    return L.send(res, 200, await adminView(await getState(true), false));
  } else return L.send(res, 400, { ok: false, error: 'op' });
  await saveState(st);
  return L.send(res, 200, await adminView(st, false));
}

module.exports = async (req, res) => {
  try {
    const u = new URL(req.url, 'http://x');
    if (req.method === 'GET') {
      const op = u.searchParams.get('op');
      if (op === 'state') return L.send(res, 200, pubState(await getState()), 'public, s-maxage=3, stale-while-revalidate=3');
      if (op === 'pool') {
        const st = await getState(), votes = validVotes(st, await allVotes());
        return L.send(res, 200, { ok: true, phase: st.phase, nums: votes.map(v => v.num).sort((a, b) => a - b), now: Date.now() }, 'public, s-maxage=3, stale-while-revalidate=3');
      }
      if (op === 'admin') {
        if (!adminFrom(req)) return L.send(res, 401, { ok: false, error: 'login' });
        return L.send(res, 200, await adminView(await getState(true), u.searchParams.get('full') === '1'));
      }
      return L.send(res, 400, { ok: false });
    }
    if (req.method !== 'POST') return L.send(res, 405, { ok: false });
    const b = await L.readJson(req, 16 * 1024);
    if (b.op === 'join' || b.op === 'vote') {
      // 행사장은 같은 와이파이(같은 IP)를 쓰므로 한도를 넉넉히 둔다
      const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'ip';
      if (L.limited('ev:' + ip, 1500, 10 * 60 * 1000)) return L.send(res, 429, { ok: false, error: 'too_many' });
      return b.op === 'join' ? join(b, res) : vote(b, res);
    }
    const s = adminFrom(req);
    if (!s) return L.send(res, 401, { ok: false, error: 'login' });
    return adminPost(b, s, res);
  } catch (e) { console.error('event', e && e.message); return L.send(res, 500, { ok: false, error: 'server' }); }
};
