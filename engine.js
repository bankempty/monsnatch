/* Monsnatch game engine — deterministic, pure (UMD). Works in browser (window.MSE) and Node.
   NOTE: official rulebook text was not retrievable, so rules are reconstructed from the official
   keyword glossary + card texts. Assumptions are listed in MSE.RULES_NOTE. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MSE = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const SZ = 16;
  const EL = { E: 'earth', W: 'water', A: 'air', F: 'fire', T: 'thunder', I: 'ice', N: 'nature', P: 'poison', M: 'metal', S: 'spirit', L: 'light', D: 'dark' };
  const DIRS = { f: [-1, 0], b: [1, 0], l: [0, -1], r: [0, 1], fl: [-1, -1], fr: [-1, 1], bl: [1, -1], br: [1, 1] };
  const COLS = 'ABCD';
  let NAMER = null;
  const rawName = i => COLS[i & 3] + ((i >> 2) + 1);
  const cellName = i => (NAMER ? NAMER(i) : rawName(i));
  const RULES_NOTE = [
    'กระดาน Arena 4×4 ผู้เล่นผลัดกัน summon การ์ด 1 ใบจากมือลงช่องว่าง (มือเริ่มต้น = เด็ค 10 ใบ)',
    'หลัง Summon: ทำ On Summon → Snatch Check ตามทิศ Snatch-Sight (ช่องติดกัน; "ข้างหน้า" = ทางฝั่งตรงข้าม) → On Snatch',
    'Snatch สำเร็จเมื่อ Power ฝั่งบุก "สูงกว่า" ฝั่งรับ (เท่ากันไม่สำเร็จ) หรือมี Element Advantage (ตั้งค่าได้) และเป้าหมายไม่มี Ward',
    'Snatch จากความสามารถ (On Summon/On Snatch/…) ข้ามการเทียบ Power/ธาตุ แต่ยังโดน Ward และข้อห้ามต่าง ๆ',
    'Snatch = พลิก Marking Token ให้เป็นฝั่งเรา ไม่ลูกโซ่ต่อ (ลูกโซ่เกิดจาก Incite เท่านั้น)',
    'จบเกมเมื่อ Arena เต็ม (หรือไม่มีใครมีการ์ดให้ลงอีก) คนคุมการ์ดมากกว่าชนะ เท่ากัน = คนถือ First Player Token ชนะ',
    '9.2 Void Fallback: ถึงเทิร์นแล้วมือหมดแต่ Void ยังมีการ์ด → คู่แข่งสุ่มการ์ดคว่ำหน้าจาก Void ให้ 1 ใบ เจ้าของเทิร์นต้อง Summon ใบนั้นลงช่องว่างที่เลือก (On Summon + Snatch Check ปกติ) ถ้าทั้งมือและ Void ว่าง เทิร์นนั้นไม่ Summon',
    '9.3/10.1.1 Summon จากความสามารถ (เช่น CATULA) ทำ Snatch Check ด้วย (On Snatch ทำงานได้) แต่ชุด On Summon → Snatch Check จะถูกเลื่อนไว้จนความสามารถและชุดปัจจุบันจบก่อน และ Snatch Check นี้ถือว่า "เกิดจากความสามารถ" (โดนข้อห้าม can’t be snatched by abilities ได้)',
    '12.2.4/13.1 Move และ Swap ไม่ทำ Snatch Check เว้นแต่มี Incite; Incite ไม่ใช่ Summon ไม่ทริกเกอร์ On Summon/On Snatch แต่โดนข้อห้าม Snatch จากความสามารถ; Snatch Check ปกติของเทิร์นไม่โดน',
    'ความสามารถที่ให้ "ฝ่ายตรงข้ามเลือกการ์ด" ระบบจะเลือกใบที่อ่อนที่สุดให้โดยอัตโนมัติ',
  ];

  /* ---------- card db + ability compiler ---------- */
  let CARD = {}, AB = {};
  const UNSUP = new Set();
  function splitS(t) { return t.split(/\.\s*/).map(x => x.trim()).filter(Boolean); }
  function parseAb(c) {
    const raw = (c.a || '').replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim();
    const o = { raw, s: {}, sum: null, snt: null, back: null, eot: false, once: false };
    if (!raw) return o;
    const L = raw.toLowerCase(); const s = o.s; let m;
    if (/^\[\w\]/.test(raw) && /elemental advantage over me/.test(L)) { s.adv = true; return o; }
    if (/i can snatch momon with power equal to my power/.test(L)) { s.eq = true; return o; }
    if (/i can snatch momon with original power 8 or more/.test(L)) { s.op8 = true; return o; }
    if (/^under my owner's control, i can't be snatched by /.test(L)) { s.imEl = [...raw.matchAll(/\[(\w)\]/g)].map(x => EL[x[1].toUpperCase()]); return o; }
    if (/^under my owner's control, if there are 4 or more other ally momons within 1 space of me, i can't be snatched/.test(L)) { s.i4a = true; return o; }
    if (/^under my owner's control, if there are 4 or more enemy momons within 1 space of me, i can't be snatched/.test(L)) { s.i4e = true; return o; }
    if (/^under my owner's control, i can't be snatched together with other momon/.test(L)) { s.tog = true; return o; }
    if ((m = L.match(/enemy momon gets power -1 for each other ally \[(\w)\] momon within 1 space of them/))) { s.pm = EL[m[1].toUpperCase()]; return o; }
    if (/when i am moved or swapped by an ability of another ally momon, incite me/.test(L)) { s.incMove = true; return o; }
    if (/^at the end of the turn i was summoned, if i did not snatch any momon and there are 4 or more momons on the arena, i gain ward/.test(L)) { o.eot = true; return o; }
    const TRG = [['sum', /^on summon:\s*/i], ['snt', /^on snatch:\s*/i], ['back', /^when i am snatched back to my owner's control,\s*/i]];
    for (const [k, re] of TRG) {
      if ((m = raw.match(re))) {
        let ss = splitS(raw.slice(m[0].length));
        ss = ss.filter(x => {
          if (/^under my owner's control, the marking token on me is worth 1 additional point/i.test(x)) { s.pt1 = true; return false; }
          if (/^trigger this ability only once/i.test(x)) { o.once = true; return false; }
          return true;
        });
        o[k] = ss; return o;
      }
    }
    o.un = [raw]; UNSUP.add(raw); return o;
  }
  function init(cards) {
    CARD = {}; AB = {};
    for (const c of cards) { CARD[c.c] = c; AB[c.c] = parseAb(c); }
    return { cards: cards.length };
  }

  /* ---------- geometry ---------- */
  const rc = i => [i >> 2, i & 3];
  const dist = (a, b) => Math.max(Math.abs((a >> 2) - (b >> 2)), Math.abs((a & 3) - (b & 3)));
  function nb(i) { const r = i >> 2, c = i & 3, o = []; for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) { if (!dr && !dc) continue; const rr = r + dr, cc = c + dc; if (rr >= 0 && rr < 4 && cc >= 0 && cc < 4) o.push(rr * 4 + cc); } return o; }
  function step(i, d, p) { // p = controller; p0 faces up (f = row-1), p1 faces down
    const v = DIRS[d]; if (!v) return -1; const s = p === 0 ? 1 : -1;
    const r = (i >> 2) + v[0] * s, c = (i & 3) + v[1] * s;
    return r < 0 || r > 3 || c < 0 || c > 3 ? -1 : r * 4 + c;
  }

  /* ---------- state ---------- */
  function rnd(st) { // mulberry32
    st.rng = (st.rng + 0x6D2B79F5) | 0; let t = st.rng;
    t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  function newGame(o) {
    const st = {
      board: Array(SZ).fill(null), hands: [o.decks[0].slice(), o.decks[1].slice()], voids: [[], []], vt: [[], []], tg: 0,
      start: o.start | 0, tok: o.start | 0, mv: 0, turn: o.start | 0, rng: (o.seed | 0) || 1,
      rules: Object.assign({ elem: true }, o.rules || {}), shield: [-1, -1], ret: [], q: [], nid: 1, fb: null, defer: [], inDrain: false,
      over: false, res: null, log: [], fx: [], last: null,
    };
    if (o.keep) { st.keep = true; st.snaps = []; }
    return st;
  }
  function clone(st) {
    return {
      board: st.board.map(c => c && Object.assign({}, c, { sl: c.sl.slice(), slp: c.slp ? c.slp.slice() : [] })), hands: [st.hands[0].slice(), st.hands[1].slice()],
      voids: [st.voids[0].slice(), st.voids[1].slice()], vt: [st.vt[0].slice(), st.vt[1].slice()], tg: st.tg, start: st.start, tok: st.tok, mv: st.mv, turn: st.turn, rng: st.rng,
      rules: st.rules, shield: st.shield.slice(), ret: st.ret.map(x => Object.assign({}, x)), q: [], nid: st.nid, fb: st.fb && Object.assign({}, st.fb), defer: [], inDrain: false,
      over: st.over, res: st.res, log: [], fx: [], last: null, quiet: true,
    };
  }
  /* Void เก็บ "วัตถุ" ที่ติดแท็กได้ (tag) เพื่อให้ผล "คืนการ์ดเมื่อจบเทิร์นถัดไป" ตามวัตถุที่เข้า Void ครั้งนั้น (FAQ BABADOO/MORLIS) */
  function vpush(st, p, code, tag) { st.voids[p].push(code); while (st.vt[p].length < st.voids[p].length - 1) st.vt[p].push(0); st.vt[p].push(tag || 0); }
  function vtake(st, p, k) { const code = st.voids[p].splice(k, 1)[0]; const tag = st.vt[p].splice(k, 1)[0] || 0; if (tag) for (let i = st.ret.length - 1; i >= 0; i--) if (st.ret[i].tag === tag) st.ret.splice(i, 1); return code; }
  const say = (st, t) => { if (!st.quiet) st.log.push(t); };
  const PN = ['ฝั่ง A', 'ฝั่ง B'];
  const cn = c => (CARD[c] ? CARD[c].n : c);

  function score(st, p) {
    let n = 0;
    for (const c of st.board) if (c && c.k === p) { n++; if (AB[c.c].s.pt1 && c.k === c.o) n++; }
    return n;
  }
  function cnt(st, i, player, same) { // count other cards within 1 space, same=true: controlled by player, false: not by player
    let n = 0; for (const j of nb(i)) { const z = st.board[j]; if (z && (same ? z.k === player : z.k !== player)) n++; } return n;
  }
  function pw(st, i, tp) { /* tp = ผู้เล่นที่ถือว่ากำลังเล่นเทิร์น (ค่าเริ่มต้น = เทิร์นปัจจุบัน) ใช้ดูผลของความสามารถ "ในเทิร์นของคุณ" */
    const c = st.board[i]; if (!c) return 0; let v = CARD[c.c].p; if (tp == null) tp = st.turn;
    for (let j = 0; j < SZ; j++) {
      const h = st.board[j]; if (!h || j === i) continue; const pm = AB[h.c].s.pm; if (!pm) continue;
      if (h.k === h.o && h.k === tp && h.k !== c.k) {
        for (const q of nb(i)) { const z = st.board[q]; if (z && q !== j && z.k === h.k && CARD[z.c].e === pm) v--; }
      }
    }
    return v;
  }
  /** พลังที่ถูกลดเมื่อถึงเทิร์นของฝ่ายตรงข้ามของเจ้าของการ์ดใบนี้ (เช่นจาก MIASMOTH) */
  function pwDrop(st, i) { const c = st.board[i]; return c ? CARD[c.c].p - pw(st, i, 1 - c.k) : 0; }
  /** สถานะที่ควรแสดงบนการ์ด: ward / imm (ห้ามถูก Snatch ตามเงื่อนไข) / shield (กันความสามารถ) / drop (ลดพลัง) / nosn (Snatch ไม่ได้ในเทิร์นนี้) */
  function statusOf(st, i) {
    const c = st.board[i]; if (!c) return []; const s = AB[c.c].s, out = [];
    if (warded(st, c)) out.push({ k: 'ward' });
    if (c.k === c.o) {
      if (s.imEl) out.push({ k: 'imm', why: 'el', els: s.imEl });
      if (s.i4a && cnt(st, i, c.k, true) >= 4) out.push({ k: 'imm', why: 'i4a' });
      if (s.i4e && cnt(st, i, c.k, false) >= 4) out.push({ k: 'imm', why: 'i4e' });
      if (s.tog) out.push({ k: 'imm', why: 'tog' });
    }
    if (st.shield[c.k] >= st.mv) out.push({ k: 'shield' });
    const dr = pwDrop(st, i); if (dr > 0) out.push({ k: 'drop', n: dr, now: pw(st, i) < CARD[c.c].p });
    if (c.noSn === st.mv) out.push({ k: 'nosn' });
    return out;
  }
  function beats(a, d) { const A = CARD[a], D = CARD[d]; return !!((A.b || []).includes(D.e) || (AB[d].s.adv && D.e === 'origin' && A.e !== 'origin')); }
  function warded(st, c) { return c.w > 0 && c.w >= st.mv; }
  function immune(st, a, d, byAb) {
    const A = st.board[a], D = st.board[d], s = AB[D.c].s;
    if (warded(st, D)) return 'ward';
    if (D.k === D.o) {
      if (s.imEl && A && s.imEl.includes(CARD[A.c].e)) return 'imm';
      if (s.i4a && cnt(st, d, D.k, true) >= 4) return 'imm';
      if (s.i4e && cnt(st, d, D.k, false) >= 4) return 'imm';
    }
    if (byAb && st.shield[D.k] >= st.mv) return 'shield';
    return null;
  }
  function canMain(st, a, d, byAb) {
    if (immune(st, a, d, !!byAb)) return false;
    const A = st.board[a], D = st.board[d], s = AB[A.c].s;
    const pa = pw(st, a), pd = pw(st, d);
    if (pa > pd) return true;
    if (pa === pd && s.eq) return true;
    if (s.op8 && CARD[D.c].p >= 8) return true;
    if (st.rules.elem && beats(A.c, D.c)) return true;
    return false;
  }
  /** preview for UI: which enemy cells would be snatched if `code` were summoned at `x` by p (ignores abilities) */
  function previewSnatch(st, p, code, x) {
    const t = clone(st); t.board[x] = { c: code, o: p, k: p, w: 0, t: st.mv, sn: 0, noSn: -1, u: false, id: 9999, sl: [], slp: [] };
    const out = [], init = []; for (const d of CARD[code].d) { const j = step(x, d, p); if (j >= 0 && t.board[j] && t.board[j].k !== p && !init.includes(j)) { init.push(j); if (canMain(t, x, j)) out.push(j); } }
    if (init.length > 1) return out.filter(j => !AB[t.board[j].c].s.tog || t.board[j].k !== t.board[j].o);
    return out;
  }

  /* ---------- effects ---------- */
  function fx(st, t, i) { if (!st.quiet) st.fx.push({ t, i }); }
  function doSnatch(st, ai, list, how) {
    const a = st.board[ai]; let n = 0;
    for (const j of list) {
      const d = st.board[j]; if (!d || d.k === a.k) continue;
      if (d.o === a.k) st.q.push({ idx: j, id: d.id, byId: a.id });
      say(st, `${cn(a.c)} ${how} ${cn(d.c)} (${cellName(j)})`);
      if (!a.slp) a.slp = a.sl.map(() => 0); a.slp.push(pw(st, j)); d.k = a.k; a.sn++; a.sl.push(d.id); n++; fx(st, 'flip', j);
    }
    return n;
  }
  /* byAb: Snatch Check ที่เกิดจากความสามารถ (Incite / Summon จากความสามารถ) → โดนข้อห้าม 'can't be snatched by abilities' (10.2.2) ส่วน Snatch Check ประจำเทิร์นไม่โดน */
  function* resolveMain(st, idx, byAb) {
    const me = st.board[idx]; if (!me || me.noSn === st.mv) return 0;
    const ts = [];
    for (const d of CARD[me.c].d) { const j = step(idx, d, me.o); /* 10.1.2: อ่านทิศ Snatch-Sight จากมุมมองของ "เจ้าของ" การ์ด */ if (j >= 0 && st.board[j] && st.board[j].k !== me.k && !ts.includes(j)) ts.push(j); }
    if (!st.quiet) for (const j of ts) { const dd = st.board[j], b0 = CARD[dd.c].p, now = pw(st, j); if (now !== b0) say(st, `${cn(dd.c)} พลังลดจาก ${b0} เหลือ ${now} (ความสามารถของฝั่งที่กำลังเล่น)`); }
    let ok = ts.filter(j => canMain(st, idx, j, byAb));
    if (ts.length > 1) ok = ok.filter(j => !(AB[st.board[j].c].s.tog && st.board[j].k === st.board[j].o)); /* 10.1.4: นับจากชุดผู้เข้าข่ายเบื้องต้น แม้ตัวอื่นจะมี Ward */
    if (!st.quiet) for (const j of ts) { /* บอกเหตุผลที่ยึดไม่สำเร็จ ให้ผู้เล่นเห็นว่าทำไม */
      if (ok.includes(j)) continue; const dd = st.board[j], w = immune(st, idx, j, byAb);
      const why = w === 'ward' ? 'มี Ward' : w === 'shield' ? 'ถูกป้องกันจากความสามารถ' : w ? 'ติดเงื่อนไขห้ามถูก Snatch' : (ts.length > 1 && AB[dd.c].s.tog && dd.k === dd.o && canMain(st, idx, j, byAb)) ? 'ห้ามถูก Snatch พร้อม Momon อื่น (มี Momon ฝ่ายตรงข้ามอื่นอยู่ในระยะเล็งด้วย)' : 'พลัง/ธาตุไม่ชนะ';
      say(st, `${cn(me.c)} ยึด ${cn(dd.c)} (${cellName(j)}) ไม่ได้: ${why}`);
    }
    return doSnatch(st, idx, ok, 'ยึด');
  }
  function* flushBack(st, depth) {
    while (st.q.length) {
      const e = st.q.shift(); const c = st.board[e.idx];
      if (!c || c.id !== e.id || c.k !== c.o) continue;
      const ab = AB[c.c]; if (!ab.back) continue;
      if (ab.once && c.u) continue;
      const sn0 = c.sn; yield* runList(st, e.idx, ab.back, depth, { byId: e.byId });
      if (ab.once) { const c2 = st.board.find(z => z && z.id === e.id); if (c2 && c2.sn > sn0) c2.u = true; } /* FAQ FROSTROAR: นับว่าใช้แล้วเมื่อ Snatch สำเร็จจริงเท่านั้น */
    }
  }
  function* incite(st, idx, depth) {
    const c = st.board[idx]; if (!c) return;
    say(st, `Incite ${cn(c.c)} (${cellName(idx)})`); fx(st, 'incite', idx);
    yield* resolveMain(st, idx, true);
    yield* flushBack(st, depth);
  }
  function* afterMove(st, list, srcId) { // list of [idx]
    for (const i of list) {
      const c = st.board[i]; if (!c || c.id === srcId) continue;
      if (AB[c.c].s.incMove && c.k === c.o && c.k === st.turn) { const src = st.board.find(z => z && z.id === srcId); if (src && src.k === c.k) yield* incite(st, i, 1); }
    }
  }
  function swapCells(st, i, j) { const t = st.board[i]; st.board[i] = st.board[j]; st.board[j] = t; fx(st, 'move', i); fx(st, 'move', j); }

  /* Summon: วางการ์ดลงช่อง แล้วทำ "ชุดการประมวลผล" = On Summon → Snatch Check → On Snatch (9.3, 10.1.1, 10.3.3)
     - Summon ประจำเทิร์น: ทำชุดนั้นทันที (Snatch Check ปกติ ไม่โดนข้อห้ามจากความสามารถ)
     - Summon จากความสามารถ (eff): วางทันที แต่ชุดการประมวลผลถูกเลื่อนไว้จนชุดปัจจุบันจบ (11.2.5, 11.4.10) แล้วทำ Snatch Check แบบ "เกิดจากความสามารถ" */
  function* pkg(st, idx, depth, byAb) {
    const code = st.board[idx].c, myId = st.board[idx].id, ab = AB[code];
    if (ab.sum) idx = yield* runList(st, idx, ab.sum, depth, {});
    yield* flushBack(st, depth);
    if (st.board[idx] && st.board[idx].id === myId) {
      yield* resolveMain(st, idx, byAb);
      yield* flushBack(st, depth);
      const cur = st.board[idx];
      if (cur && cur.sn > 0 && AB[cur.c].snt) { idx = yield* runList(st, idx, AB[cur.c].snt, depth, {}); yield* flushBack(st, depth); }
    }
  }
  function* summon(st, p, code, x, depth, eff) {
    const hi = st.hands[p].indexOf(code); if (hi < 0) throw new Error('card not in hand');
    if (st.board[x]) throw new Error('cell occupied');
    st.hands[p].splice(hi, 1);
    st.board[x] = { c: code, o: p, k: p, w: 0, t: st.mv, sn: 0, noSn: -1, u: false, id: st.nid++, sl: [], slp: [] };
    say(st, `${PN[p]} summon ${cn(code)} ที่ ${cellName(x)}`); fx(st, 'place', x);
    if (eff) { st.defer.push({ id: st.board[x].id }); return; }
    yield* pkg(st, x, depth, false);
    if (!st.inDrain) { /* ชุดที่เลื่อนไว้ทำตามลำดับเข้าก่อนออกก่อน หลังชุดปัจจุบันจบ */
      st.inDrain = true;
      try { while (st.defer.length) { const d = st.defer.shift(), i = st.board.findIndex(c => c && c.id === d.id); if (i >= 0) yield* pkg(st, i, 1, true); } }
      finally { st.inDrain = false; }
    }
  }

  /* ---------- ability sentence interpreter ---------- */
  function parseF(s) {
    const f = { side: 'any', el: [], rng: 0, pmax: null, pmin: null, lt: false, n: 1, up: false, all: false, ab: false, sn: false, other: false };
    if (/\benemy\b/.test(s)) f.side = 'e'; else if (/\ball(y|ied)\b/.test(s)) f.side = 'a';
    for (const m of s.matchAll(/\[(\w)\]/gi)) f.el.push(EL[m[1].toUpperCase()]);
    if (/within 1 space/.test(s)) f.rng = 1; else if (/beyond 1 space/.test(s)) f.rng = 2;
    let m;
    if ((m = s.match(/power (\d+) or less/))) f.pmax = +m[1];
    if ((m = s.match(/power (\d+) or more/))) f.pmin = +m[1];
    if (/lower power than that card/.test(s)) f.lt = true;
    if ((m = s.match(/up to (\d)/))) { f.n = +m[1]; f.up = true; }
    if (/\bevery\b/.test(s)) f.all = true;
    if (/with ability/.test(s)) f.ab = true;
    if (/snatched by me this turn/.test(s)) f.sn = true;
    if (/\b(another|other)\b/.test(s)) f.other = true;
    return f;
  }
  function cellOk(st, X, f, j) {
    const c = st.board[j]; if (!c) return false;
    if ((f.other || f.excl) && j === X.idx) return false;
    if (f.side === 'a' && c.k !== X.p) return false;
    if (f.side === 'e' && c.k === X.p) return false;
    if (f.el.length && !f.el.includes(CARD[c.c].e)) return false;
    if (f.rng === 1 && !(j === X.idx && f.side === 'a') && dist(X.idx, j) !== 1) return false; /* FAQ PIEDODON: ตัวเองนับว่าอยู่ใน 1 ช่องจากตัวเอง */
    if (f.rng === 2 && dist(X.idx, j) < 2) return false;
    if (f.pmax != null && pw(st, j) > f.pmax) return false;
    if (f.pmin != null && pw(st, j) < f.pmin) return false;
    if (f.lt && X.rev && !(pw(st, j) < CARD[X.rev].p)) return false;
    if (f.ab && !AB[c.c].raw) return false;
    if (f.sn) { const me = st.board[X.idx]; if (!me || !me.sl.includes(c.id)) return false; }
    return true;
  }
  const cellsWhere = (st, fn) => { const o = []; for (let j = 0; j < SZ; j++) if (fn(j)) o.push(j); return o; };
  function ask(X, kind, act, opts, optional, text) { return { who: X.p, kind, act, opts, optional: !!optional, text, src: X.idx }; }
  function* pickCells(st, X, list, optional, act, text) {
    if (!list.length) return -1;
    const r = yield ask(X, 'cell', act, list.map(i => ({ i })), optional, text);
    return r < 0 ? -1 : list[r];
  }
  function* pickMany(st, X, f, baseList, act, text, forceOpt) {
    const chosen = []; const max = f.all ? 99 : f.n;
    for (let k = 0; k < max; k++) {
      const cs = baseList().filter(j => !chosen.includes(j)); if (!cs.length) break;
      const r = yield* pickCells(st, X, cs, forceOpt || f.up || k > 0, act, text);
      if (r < 0) break; chosen.push(r);
    }
    return chosen;
  }
  const wardTo = (st, j) => { const c = st.board[j]; if (c && !warded(st, c)) { c.w = st.mv + 1; fx(st, 'ward', j); } }; /* 13.2.4: มี Ward อยู่แล้ว ได้อีกก็ไม่มีผล ไม่ต่ออายุ */
  function handOf(st, p, el, extra) { return [...new Set(st.hands[p].filter(c => (!el || CARD[c].e === el) && (!extra || extra(CARD[c]))))]; }
  function weakest(st, p) { return st.hands[p].slice().sort((a, b) => (CARD[a].s - CARD[b].s) || (CARD[a].p - CARD[b].p) || (a < b ? -1 : 1))[0]; }

  /* ความสามารถที่ต้องมีเป้าหมาย: ถ้าไม่มีเป้าหมายที่ถูกกฎเลย ความสามารถไม่ถูกใช้ (ไม่จ่ายค่าใช้จ่าย ไม่ได้ผลใด ๆ) ตาม FAQ CYROPE/BRAVEON/TEMPELONG/TIDECOIL/GRAVALORD */
  function targetCands(st, X, s0) {
    let s = s0.trim().replace(/^then\s+/i, '').replace(/^(?:if [^,]*?,\s*)+/i, '').replace(/^(?:you|i|this momon) may\s+/i, '');
    const L = s.toLowerCase().replace(/\s+/g, ' ').trim(); let m;
    const cs = f => cellsWhere(st, j => cellOk(st, X, f, j));
    if ((m = L.match(/^i gain ward, and (.*)$/))) return targetCands(st, X, m[1]);
    if ((m = L.match(/^incite (.*)$/)) && m[1] !== 'me') { const f = parseF(m[1]); if (f.side === 'any') f.side = 'a'; return cs(f); }
    if ((m = L.match(/^swap me with (.*)$/))) { const f = parseF(m[1]); f.excl = true; return cs(f); }
    if ((m = L.match(/^move (.*?) to (?:any )?empty spaces? ?(.*?)( and i may snatch them)?$/))) {
      const f = parseF(m[1]); f.rng = 0; if (f.side === 'any') f.side = 'a'; if (/^another/.test(m[1])) f.excl = true;
      const dr = /within 1 space of me/.test(m[2]) ? 1 : 0;
      if (!cellsWhere(st, d => !st.board[d] && (!dr || (d !== X.idx && dist(X.idx, d) === 1))).length) return [];
      return cs(f);
    }
    if (/gains? ward/.test(L) && /\btarget\b/.test(L)) { const f = parseF(L.replace(/ gains? ward.*$/, '')); if (f.side === 'any') f.side = 'a'; if (!f.up && !/^another|^other/.test(L)) f.excl = false; return cs(f); }
    if (/^put target ally momon/.test(L)) { const f = parseF('ally'); return cs(f); }
    if (/snatch/.test(L) && !/snatched|snatch again|can't snatch/.test(L) && (/\btarget\b/.test(L) || /up to \d/.test(L))) { const f = parseF((L.match(/snatch (.*)$/) || [])[1] || ''); f.side = 'e'; return cs(f); }
    return null;
  }
  function* runList(st, idx, sents, depth, extra) {
    const c = st.board[idx]; if (!c || depth > 3) return idx;
    const X = { idx, id: c.id, p: c.k, did: null, rev: null, depth, byId: extra && extra.byId, after: null };
    for (const s of sents) { const t = targetCands(st, X, s); if (t && !t.length) return idx; }
    for (const s of sents) {
      const cur = st.board[X.idx]; if (!cur || cur.id !== X.id) X.gone = true; /* ความสามารถที่ทริกเกอร์แล้วทำงานต่อได้แม้ต้นทางออกจาก Arena (FAQ CATULA) */
      if (X.gone && !/^(?:then\s+)?(?:if (?:you|i) do,\s*)?summon 1 \[/i.test(s.trim())) continue;
      yield* sent(st, X, s);
    }
    return X.idx;
  }

  function* sent(st, X, s0) {
    let s = s0.trim().replace(/^then\s+/i, ''); let m;
    const me = () => st.board[X.idx];
    for (; ;) {
      if ((m = s.match(/^if you don't,\s*/i))) { if (X.did !== false) return; }
      else if ((m = s.match(/^if (?:you|i) do,\s*/i))) { if (X.did !== true) return; }
      else if ((m = s.match(/^if there is another ally \[(\w)\] momon,\s*/i))) { const e = EL[m[1].toUpperCase()]; if (!cellsWhere(st, j => j !== X.idx && st.board[j] && st.board[j].k === X.p && CARD[st.board[j].c].e === e).length) return; }
      else if ((m = s.match(/^if there is another ally momon with power (\d+) or more,\s*/i))) { if (!cellsWhere(st, j => j !== X.idx && st.board[j] && st.board[j].k === X.p && pw(st, j) >= +m[1]).length) return; }
      else if ((m = s.match(/^if there are (\d+) or more other ally momons within 1 space of me,\s*/i))) { if (cnt(st, X.idx, X.p, true) < +m[1]) return; }
      else if ((m = s.match(/^if there are (\d+) or more enemy momons within 1 space of me,\s*/i))) { if (cnt(st, X.idx, X.p, false) < +m[1]) return; }
      else if ((m = s.match(/^if i snatched a momon with power (\d+) or more,\s*/i))) { const c = me(); if (!c || !(c.slp || []).some(v => v >= +m[1])) return; } /* FAQ LIGHTON: ใช้พลัง ณ เวลาที่ Snatch สำเร็จ */
      else break;
      s = s.slice(m[0].length);
    }
    let opt = false;
    if ((m = s.match(/^(?:you|i|this momon) may\s+/i))) { opt = true; s = s.slice(m[0].length); }
    const L = s.toLowerCase().replace(/\s+/g, ' ').trim();

    /* --- costs from hand --- */
    if ((m = L.match(/^reveal 1 \[(\w)\] momon from your hand(?: and put it into your void| into your void)$/))) {
      const el = EL[m[1].toUpperCase()]; const opts = handOf(st, X.p, el);
      if (!opts.length) { X.did = false; return; }
      const r = yield ask(X, 'card', 'cost', opts.map(c => ({ c })), opt, `เปิดการ์ดธาตุ ${el} จากมือลง Void${opt ? '' : ' (บังคับ)'}`);
      if (r < 0) { X.did = false; return; }
      st.hands[X.p].splice(st.hands[X.p].indexOf(opts[r]), 1); vpush(st, X.p, opts[r]); X.rev = opts[r]; X.did = true;
      say(st, `เปิด ${cn(opts[r])} จากมือลง Void`); return;
    }
    if (L === 'put 1 card from your hand into your void') {
      const opts = handOf(st, X.p); if (!opts.length) return;
      const r = yield ask(X, 'card', 'cost', opts.map(c => ({ c })), false, 'เลือกการ์ด 1 ใบจากมือใส่ Void');
      st.hands[X.p].splice(st.hands[X.p].indexOf(opts[r]), 1); vpush(st, X.p, opts[r]); say(st, `ใส่ ${cn(opts[r])} ลง Void`); X.did = true; return;
    }

    /* --- ward --- */
    if ((m = L.match(/^i gain ward, and (.*)$/))) { wardTo(st, X.idx); yield* sent(st, X, m[1]); return; }
    if (/^the momon that snatched me gains ward/.test(L)) { const j = st.board.findIndex(z => z && z.id === X.byId); if (j >= 0) wardTo(st, j); return; }
    if (/^i gain ward/.test(L)) { wardTo(st, X.idx); X.did = true; return; }
    if (/gains? ward/.test(L)) {
      const f = parseF(L.replace(/ gains? ward.*$/, '')); if (f.side === 'any') f.side = 'a';
      if (/\btarget\b/.test(L) && !f.up && !/^another|^other/.test(L)) f.excl = false;
      const ch = yield* pickMany(st, X, f, () => cellsWhere(st, j => cellOk(st, X, f, j)), 'ward', 'เลือกการ์ดที่จะได้ Ward', false);
      ch.forEach(j => wardTo(st, j)); X.did = ch.length > 0; return;
    }
    if (/^all enemy momon within 1 space of me lose ward/.test(L)) { for (const j of nb(X.idx)) { const z = st.board[j]; if (z && z.k !== X.p) z.w = 0; } return; }
    if (/^all allied momon can't be snatched by abilities of enemy momon until end of your next turn/.test(L)) { st.shield[X.p] = st.mv + 2; return; }

    /* --- misc --- */
    if (/^take control of the first player token/.test(L)) { st.tok = X.p; say(st, `${PN[X.p]} ยึด First Player Token`); return; }
    if (/^i can't snatch again this turn|^this card can't snatch until the end of this turn/.test(L)) { const c = me(); if (c) c.noSn = st.mv; return; }
    if (/^put 1 random card from target opponent's hand into their void/.test(L)) {
      const o = 1 - X.p; const h = st.hands[o]; if (!h.length) { X.rnd = null; return; }
      const k = Math.floor(rnd(st) * h.length); const code = h.splice(k, 1)[0]; const tag = ++st.tg; vpush(st, o, code, tag); X.rnd = { p: o, code, tag };
      say(st, `สุ่มการ์ดจากมือ ${PN[o]} ลง Void`); return;
    }
    if (/^return that card to its owner's hand at the end of their next turn/.test(L)) {
      if (X.rnd) st.ret.push({ p: X.rnd.p, code: X.rnd.code, at: st.mv + 1, tag: X.rnd.tag }); return;
    }
    if (/^your opponent chooses 1 card from their hand and puts it into their void/.test(L)) {
      const o = 1 - X.p; if (!st.hands[o].length) return;
      /* ฝ่ายตรงข้ามเป็นคนเลือกเอง (prompt.who = ฝ่ายตรงข้าม); ถ้าไม่มีคนตอบจริง autoChooser จะเลือกใบที่อ่อนสุด */
      const opts = [...new Set(st.hands[o])].map(c => ({ c }));
      const r = yield { who: o, kind: 'card', act: 'oppdiscard', opts, optional: false, text: 'ฝ่ายตรงข้ามสั่งให้คุณเลือกการ์ด 1 ใบจากมือใส่ Void', src: X.idx };
      const code = opts[r >= 0 && r < opts.length ? r : 0].c;
      st.hands[o].splice(st.hands[o].indexOf(code), 1); vpush(st, o, code); say(st, `${PN[o]} ทิ้ง ${cn(code)} ลง Void`); return;
    }

    /* --- incite --- */
    if ((m = L.match(/^incite (.*)$/))) {
      if (m[1] === 'me') { yield* incite(st, X.idx, X.depth + 1); return; }
      const f = parseF(m[1]); if (f.side === 'any') f.side = 'a';
      const j = yield* pickCells(st, X, cellsWhere(st, k => cellOk(st, X, f, k)), false, 'incite', 'เลือกการ์ดที่จะ Incite');
      if (j >= 0) yield* incite(st, j, X.depth + 1); return;
    }

    /* --- swap --- */
    if ((m = L.match(/^swap me with (.*)$/))) {
      const f = parseF(m[1]); f.excl = true;
      const j = yield* pickCells(st, X, cellsWhere(st, k => cellOk(st, X, f, k)), opt, 'swap', 'เลือกการ์ดที่จะสลับตำแหน่งด้วย');
      if (j < 0) { X.did = false; return; }
      const from = X.idx; swapCells(st, from, j); say(st, `สลับ ${cellName(from)} ↔ ${cellName(j)}`); X.idx = j; X.did = true;
      yield* afterMove(st, [from], X.id); return;
    }

    /* --- move --- */
    if ((m = L.match(/^move (.*?) to (?:any )?empty spaces? ?(.*?)( and i may snatch them)?$/))) {
      const f = parseF(m[1]); f.rng = 0; if (f.side === 'any') f.side = 'a';
      if (/^another/.test(m[1])) f.excl = true;
      const dr = /within 1 space of me/.test(m[2]) ? 1 : 0; const moved = [];
      /* 12.2.2: เลือกการ์ดและปลายทางทั้งหมดก่อน (ปลายทางต้องว่างในสถานะก่อนย้าย ไม่ซ้ำกัน และช่องเดิมของการ์ดอีกใบไม่ใช่ปลายทางว่าง) แล้วจึงย้ายพร้อมกัน */
      const empt = cellsWhere(st, d => !st.board[d] && (!dr || (d !== X.idx && dist(X.idx, d) === 1))), plan = [];
      for (let k = 0, mx = f.n; k < mx; k++) {
        const free = empt.filter(d => !plan.some(q => q.d === d));
        const ts = free.length ? cellsWhere(st, j => cellOk(st, X, f, j) && !plan.some(q => q.j === j)) : [];
        const j = yield* pickCells(st, X, ts, opt || f.up || k > 0, 'move', 'เลือกการ์ดที่จะย้าย'); if (j < 0) break;
        const d = yield* pickCells(st, X, free, false, 'dest', 'เลือกช่องว่างปลายทาง');
        if (d < 0) break; plan.push({ j, d });
      }
      const cards = plan.map(q => st.board[q.j]);
      plan.forEach(q => { st.board[q.j] = null; });
      plan.forEach((q, n) => { const card = cards[n]; st.board[q.d] = card; moved.push(card.id); fx(st, 'move', q.d); say(st, `ย้าย ${cn(card.c)} ${cellName(q.j)} → ${cellName(q.d)}`); if (X.idx === q.j) X.idx = q.d; });
      if (plan.length) yield* afterMove(st, plan.map(q => q.d), X.id);
      X.did = moved.length > 0;
      if (m[3] && moved.length) {
        for (const id of moved) {
          const j = st.board.findIndex(z => z && z.id === id); const cur = me(); if (j < 0 || !cur || st.board[j].k === X.p || immune(st, X.idx, j, true)) continue;
          const r = yield ask(X, 'yn', 'snatch', [{ i: j }], true, `Snatch ${cn(st.board[j].c)} ที่เพิ่งย้าย?`);
          if (r >= 0) { doSnatch(st, X.idx, [j], 'ยึด (ability)'); yield* flushBack(st, X.depth + 1); }
        }
      }
      return;
    }

    /* --- put ally into void + summon --- */
    if ((m = L.match(/^put target ally momon into its owner's void/))) {
      const f = parseF('ally'); /* FAQ CATULA: ไม่ได้ยกเว้นตัวเอง จึงเลือกตัวเองได้ */
      const j = yield* pickCells(st, X, cellsWhere(st, k => cellOk(st, X, f, k)), opt, 'void', 'เลือกการ์ดฝั่งเราที่จะใส่ Void');
      if (j < 0) { X.did = false; return; }
      const card = st.board[j]; st.board[j] = null; vpush(st, card.o, card.c); X.free = j; X.did = true; fx(st, 'void', j); say(st, `${cn(card.c)} ลง Void`); return;
    }
    if ((m = L.match(/^summon 1 \[(\w)\] momon with (\d) stars or less from your hand to that space/))) {
      const el = EL[m[1].toUpperCase()], mx = +m[2];
      if (X.free == null || st.board[X.free]) return;
      const opts = handOf(st, X.p, el, c => c.s <= mx); if (!opts.length) return;
      const r = yield ask(X, 'card', 'summon', opts.map(c => ({ c })), true, `เลือกการ์ดธาตุ ${el} (≤${mx}★) ที่จะ summon`);
      if (r < 0) return;
      yield* summon(st, X.p, opts[r], X.free, X.depth + 1, true); return;
    }

    /* --- snatch (ability) --- */
    if ((m = L.match(/^(?:i|this momon) may snatch (.*)$|^snatch (.*)$|^(.*)$/)) && /snatch/.test(L) && !/snatched/.test(L)) {
      const body = (L.match(/snatch (.*)$/) || [])[1] || '';
      const f = parseF(body); f.side = 'e';
      const lst = () => cellsWhere(st, j => cellOk(st, X, f, j)); /* FAQ DRABLITZ: เป้าหมายที่มี Ward/ข้อห้ามยังเป็นเป้าหมายที่ถูกกฎ แต่ Snatch จะไม่สำเร็จ */
      let chosen = [];
      if (f.all) {
        const all = lst(); if (!all.length) { X.did = false; return; }
        const r = yield ask(X, 'yn', 'snatch', all.map(i => ({ i })), opt, `Snatch ทั้งหมด ${all.length} ใบ?`);
        if (r < 0) { X.did = false; return; } chosen = all;
      } else chosen = yield* pickMany(st, X, f, lst, 'snatch', 'เลือกเป้าหมายที่จะ Snatch', opt);
      if (!chosen.length) { X.did = false; return; }
      const many = chosen.length > 1; const okc = [];
      for (const j of chosen) { const w = immune(st, X.idx, j, true); const tg = many && AB[st.board[j].c].s.tog && st.board[j].k === st.board[j].o; if (w || tg) say(st, `${cn(st.board[j].c)} (${cellName(j)}) ยึดไม่ได้: ${tg ? 'ห้ามถูก Snatch พร้อม Momon อื่น' : w === 'ward' ? 'มี Ward' : w === 'shield' ? 'ถูกป้องกันจากความสามารถ' : 'ติดเงื่อนไขห้ามถูก Snatch'}`); else okc.push(j); }
      const n = okc.length ? doSnatch(st, X.idx, okc, 'ยึด (ability)') : 0; X.did = n > 0; if (n) yield* flushBack(st, X.depth + 1); return;
    }
    UNSUP.add('SENT: ' + s0);
  }

  /* ---------- turn flow ---------- */
  function endCheck(st) {
    if (st.board.every(c => c)) return true;
    return !st.hands[0].length && !st.hands[1].length && !st.voids[0].length && !st.voids[1].length;
  }
  /* 9.2 Void Fallback Summon: เจ้าของเทิร์นไม่มีการ์ดในมือแต่ Void ยังมี → คู่แข่งสุ่มการ์ดคว่ำหน้า 1 ใบจาก Void
     การ์ดนั้นถูก Reveal แล้วเจ้าของเทิร์น "ต้อง" Summon ลงช่องว่างที่เลือก (On Summon + Snatch Check ตามปกติ) ไม่ผ่านมือ */
  function voidFallback(st) {
    const p = st.turn, v = st.voids[p]; st.fb = null;
    if (st.hands[p].length || !v.length) return false;
    const k = Math.floor(rnd(st) * v.length), code = vtake(st, p, k);
    st.fb = { p, code }; st.last = null; st.refill = { p, cards: [code], at: st.mv };
    say(st, `${PN[1 - p]} สุ่มการ์ดจาก Void ของ ${PN[p]}: ${cn(code)} (Void Fallback Summon)`);
    return true;
  }
  function finish(st) {
    st.over = true; const a = score(st, 0), b = score(st, 1);
    let w = a > b ? 0 : b > a ? 1 : st.tok; st.res = { w, sc: [a, b], tie: a === b };
    say(st, `จบเกม ${a}-${b} ${a === b ? '(เท่ากัน → First Player Token)' : ''} ผู้ชนะ ${PN[w]}`);
  }
  function advance(st) {
    for (let i = 0; i < st.ret.length;) { const r = st.ret[i]; if (r.at === st.mv) { const k = st.vt[r.p].indexOf(r.tag); if (k >= 0) { const code = vtake(st, r.p, k); st.hands[r.p].push(code); } else st.ret.splice(i, 1); } else i++; }
    st.mv++; st.turn = (st.start + st.mv) % 2;
    if (endCheck(st)) { finish(st); return; }
    voidFallback(st);
    if (!st.hands[st.turn].length && !st.fb) { say(st, `${PN[st.turn]} ไม่มีการ์ดให้ลง (ข้ามเทิร์น)`); advance(st); }
  }
  function endOfTurn(st) {
    const n = st.board.filter(Boolean).length;
    for (let i = 0; i < SZ; i++) { const c = st.board[i]; if (c && AB[c.c].eot && c.t === st.mv && c.k === st.turn && c.sn === 0 && n >= 4) wardTo(st, i); }
  }
  function legal(st) {
    if (st.over) return []; const o = [];
    for (const code of (st.fb ? [st.fb.code] : [...new Set(st.hands[st.turn])])) for (let x = 0; x < SZ; x++) if (!st.board[x]) o.push({ c: code, x });
    return o;
  }
  /** generator version: yields prompts. Returns when the turn is fully resolved. */
  function* applyG(st, mv) {
    if (st.over) throw new Error('game over');
    if (st.fb) { if (mv.c !== st.fb.code) throw new Error('must summon fallback card'); st.hands[st.turn].push(st.fb.code); st.fb = null; }
    if (!st.hands[st.turn].includes(mv.c)) throw new Error('card not in hand');
    if (mv.x < 0 || mv.x >= SZ || st.board[mv.x]) throw new Error('bad cell');
    st.fx = []; st.log = st.log.slice(-200);
    if (st.keep) { const { snaps, ...rest } = st; snaps.push(JSON.stringify(rest)); } /* เก็บภาพสถานะก่อนเดินไว้ดูย้อนหลัง (เฉพาะเกมที่เปิด keep) */
    const p = st.turn;
    yield* summon(st, p, mv.c, mv.x, 0);
    endOfTurn(st);
    st.last = { p, c: mv.c, x: mv.x };
    advance(st);
  }
  function run(gen, chooser, rec) {
    let r = gen.next();
    while (!r.done) { const a = chooser(r.value); if (rec) rec.push(a); r = gen.next(a); }
    return r.value;
  }
  /** sync apply. chooser(prompt, st) -> index (-1 = skip). returns recorded choices */
  function apply(st, mv, chooser) {
    const rec = []; run(applyG(st, mv), p => chooser ? chooser(p, st) : -1, rec); return rec;
  }
  function replayChooser(list) { let k = 0; return () => { if (k >= list.length) throw new Error('choice list exhausted'); return list[k++]; }; }

  /* ---------- bot ---------- */
  const val = c => CARD[c].p + CARD[c].s * 0.5;
  function autoChooser(level) {
    return (pr, st) => {
      if (pr.kind === 'cell' || pr.kind === 'yn') {
        if (pr.act === 'snatch' || pr.act === 'incite') {
          let b = -1, bv = -1e9;
          const sc = st.board[pr.src];
          pr.opts.forEach((o, k) => { const c = st.board[o.i]; let v = c ? CARD[c.c].p + (c.k !== pr.who ? 3 : 0) : 0; if (pr.act === 'snatch' && c && sc && immune(st, pr.src, o.i, true)) v -= 1000; if (v > bv) { bv = v; b = k; } });
          return b;
        }
        if (pr.act === 'void') return -1;
        if (pr.act === 'ward') { let b = 0, bv = -1e9; pr.opts.forEach((o, k) => { const c = st.board[o.i]; const v = c ? CARD[c.c].p - (c.w >= st.mv && c.w > 0 ? 100 : 0) : 0; if (v > bv) { bv = v; b = k; } }); return b; }
        return pr.optional && level === 'easy' ? -1 : 0;
      }
      if (pr.kind === 'card') {
        let b = -1, bv = 1e9; pr.opts.forEach((o, k) => { const v = val(o.c); if (v < bv) { bv = v; b = k; } });
        if (pr.optional && (CARD[pr.opts[b].c].p >= 8 || level === 'easy')) return -1;
        return b;
      }
      return 0;
    };
  }
  function evalState(st, p) {
    let v = score(st, p) - score(st, 1 - p);
    for (const c of st.board) if (c) { const sgn = c.k === p ? 1 : -1; v += sgn * 0.06 * CARD[c.c].p; if (warded(st, c)) v += sgn * 0.25; }
    let h = 0; for (const c of st.hands[p]) h += CARD[c].p; for (const c of st.hands[1 - p]) h -= CARD[c].p; v += 0.02 * h;
    return v;
  }
  function trySim(st, mv, level) {
    const t = clone(st); try { apply(t, mv, autoChooser(level)); } catch (e) { return null; } return t;
  }
  function botMoveOld(st, level) {
    level = level || 'normal'; const p = st.turn; const ms = legal(st); if (!ms.length) return null;
    const scored = [];
    for (const mv of ms) {
      const t = trySim(st, mv, level); if (!t) continue;
      let v = evalState(t, p);
      if (level !== 'easy') {
        // positional hint: prefer cells with fewer empty neighbors that enemy can hit
        v += (Math.random() - 0.5) * 0.02;
      }
      scored.push({ mv, v, t });
    }
    if (!scored.length) return ms[0];
    scored.sort((a, b) => b.v - a.v);
    if (level === 'easy') { const k = Math.min(scored.length, 1 + Math.floor(scored.length * 0.6)); return scored[Math.floor(Math.random() * k)].mv; }
    if (level === 'normal') { const top = scored.filter(s => s.v >= scored[0].v - 0.3); return top[Math.floor(Math.random() * top.length)].mv; }
    // hard: 2-ply (opponent best reply), only top candidates
    const K = Math.min(scored.length, 14); let best = null;
    for (let i = 0; i < K; i++) {
      const s = scored[i]; let worst = evalState(s.t, p);
      if (!s.t.over) {
        const rep = legal(s.t); let rb = -1e9;
        for (const r of rep) { const t2 = trySim(s.t, r, level); if (!t2) continue; const v2 = evalState(t2, 1 - p); if (v2 > rb) { rb = v2; worst = -v2; } }
        if (!rep.length) worst = evalState(s.t, p);
      }
      const tot = worst * 0.75 + s.v * 0.25 + (Math.random() - 0.5) * 0.02;
      if (!best || tot > best.tot) best = { mv: s.mv, tot };
    }
    return best.mv;
  }

  /* ---------- บอทแบบค้นหา (hard/expert): minimax + alpha-beta + iterative deepening จำกัดเวลา ---------- */
  function termVal(st, me) { const a = score(st, me), b = score(st, 1 - me); return (st.res && st.res.w === me ? 100 : -100) + (a - b); }
  const W = { pow: 0.12, ward: 0.3, expo: 1, hand: 0.015, dir: 0.4 };
  function evalDeep(st, me) {
    if (st.over) return termVal(st, me);
    let v = score(st, me) - score(st, 1 - me);
    let expo = 0;
    for (let i = 0; i < SZ; i++) { const c = st.board[i]; if (!c) continue;
      const sg = c.k === me ? 1 : -1; if (warded(st, c)) v += sg * W.ward; v += sg * W.pow * CARD[c.c].p;
      /* ความเสี่ยง: การ์ดที่มีเพื่อนข้างเคียงรอบ ๆ ถูกยึดต่อเนื่องยาก และการ์ดพลังต่ำที่โดนศัตรูชี้ถึง */
      let en = 0; for (const j of nb(i)) { const z = st.board[j]; if (z && z.k !== c.k) en++; }
      expo += W.expo * sg * (en ? -0.04 * en : 0.02) * (c.k === c.o ? 1 : 0.5);
    }
    v += expo;
    /* มือ: เก็บการ์ดดีไว้ตอนท้าย และไม่เปลืองการ์ดที่ยึดได้ไกล */
    let h = 0; for (const c of st.hands[me]) h += CARD[c].p + CARD[c].d.length * W.dir; for (const c of st.hands[1 - me]) h -= CARD[c].p + CARD[c].d.length * W.dir; v += W.hand * h;
    return v;
  }
  function searchMove(st, level) {
    const me = st.turn, cfg = level === 'expert' ? { ms: 1500, maxD: 8, K: [12, 9, 7, 6] } : { ms: 650, maxD: 5, K: [10, 7, 5, 4] };
    const t0 = Date.now(); let timeout = false, reached = 2; cfg.ms *= (searchMove.scale || 1);
    const root = legal(st); if (!root.length) return null; if (root.length === 1) return root[0];
    const ch = []; for (const mv of root) { const t = trySim(st, mv, 'normal'); if (t) ch.push({ mv, t, v: evalDeep(t, me) }); }
    if (!ch.length) return root[0];
    function search(t, depth, alpha, beta, ply) {
      if (t.over || depth <= 0) return evalDeep(t, me);
      if (Date.now() - t0 > cfg.ms) { timeout = true; return evalDeep(t, me); }
      const maxing = t.turn === me, ms = legal(t), kids = [];
      for (const mv of ms) { const c = trySim(t, mv, 'normal'); if (c) kids.push({ c, v: evalDeep(c, me) }); }
      if (!kids.length) return evalDeep(t, me);
      kids.sort((x, y) => maxing ? y.v - x.v : x.v - y.v);
      const K = cfg.K[Math.min(ply, cfg.K.length - 1)], use = kids.slice(0, K);
      let best = maxing ? -1e9 : 1e9;
      for (const k of use) {
        const v = search(k.c, depth - 1, alpha, beta, ply + 1);
        if (maxing) { if (v > best) best = v; if (best > alpha) alpha = best; } else { if (v < best) best = v; if (best < beta) beta = best; }
        if (alpha >= beta || timeout) break;
      }
      return best;
    }
    ch.sort((a, b) => b.v - a.v); let done = ch.map(c => ({ mv: c.mv, v: c.v }));
    for (let d = 2; d <= cfg.maxD; d++) {
      timeout = false; const cur = []; let alpha = -1e9;
      for (const c of ch) { const v = search(c.t, d - 1, alpha, 1e9, 1); if (timeout) break; cur.push({ mv: c.mv, v }); if (v - 0.12 > alpha) alpha = v - 0.12; } /* หน้าต่าง alpha เผื่อ 0.12: ค่าที่ต่ำกว่าถือเป็นขอบเขตไม่ใช่ค่าจริง จึงไม่ถูกนับเป็นตัวเลือกที่ "เกือบดีที่สุด" */
      if (timeout || cur.length < ch.length) break;
      done = cur.slice(); reached = d; ch.sort((a, b) => (done.find(x => x.mv === b.mv) || { v: -1e9 }).v - (done.find(x => x.mv === a.mv) || { v: -1e9 }).v);
      if (done.some(x => Math.abs(x.v) >= 90) && d >= 4) break;
    }
    done.sort((a, b) => b.v - a.v); searchMove.depth = reached;
    const top = done.filter(x => x.v > done[0].v - 0.12 || x === done[0]); return top[Math.floor(Math.random() * top.length)].mv;
  }
  function botMove(st, level) {
    level = level || 'normal';
    if (level === 'hard' || level === 'expert') return searchMove(st, level);
    return botMoveOld(st, level);
  }

  /** full replay helper for online: build state from setup + move list */
  function replay(setup, moves) {
    const st = newGame(setup);
    for (const m of moves) { if (m.p != null && m.p !== st.turn) throw new Error('turn mismatch'); apply(st, { c: m.c, x: m.x }, replayChooser(m.ch || [])); }
    return st;
  }

  return { statusOf, W, searchMove, botMoveOld, pwDrop, setNamer: f => { NAMER = f; }, rawName, init, newGame, clone, legal, applyG, apply, run, replay, replayChooser, autoChooser, botMove, score, pw, previewSnatch, canMain, cellName, step, nb, dist, warded, beats,
    get CARD() { return CARD; }, get AB() { return AB; }, UNSUP, RULES_NOTE, SZ, EL, PN };
});
