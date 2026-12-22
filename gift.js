// 交換禮物：15 人同時上線，一個一個按「換我抽」，拉霸機跑出名字。
// 規則：每個名字只會被抽到一次，不會抽到自己。抽籤全部在伺服器決定，手機只負責播動畫。
const crypto = require('crypto');

// 參加名單（要改名單改這裡就好）
const NAMES = [
  '前輩的男朋友', '芷綾前輩', '萊恩', 'Joey女友', '香港joey',
  '戴王', '王勃竣', '豪哥', '郭闆', '衛斯理',
  '蕾蕾', '陶哥', '勃偉', '宋慧喬', '木村拓哉',
];
// 主持人連結的雜湊值（原始碼是公開的，所以這裡只放雜湊，看不出連結本身）
const HOST_HASH = '8b434f0ceb58410e1b57710a8bef1c74165a0661455b1b86b8082812818373cd';

const sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };

// 把 gifts 隨機分給 who，沒有人拿到自己。用「整組重洗」確保每一種合法結果機率相同。
function assign(who, gifts) {
  if (who.length !== gifts.length) throw new Error('人數和禮物數對不起來');
  if (who.length === 1 && who[0] === gifts[0]) throw new Error('最後一個人只剩自己');
  const g = gifts.slice();
  for (;;) {
    for (let i = g.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [g[i], g[j]] = [g[j], g[i]]; }
    if (who.every((w, i) => w !== g[i])) return g;
  }
}
// 輪到 who 抽：先把「還沒抽的人」和「還沒被抽的名字」整組配好，再拿出 who 的那一個。
// 這樣不管誰先抽都公平，也不會發生最後一個人只剩自己的情況。
function drawFor(who, people, draws) {
  const drawn = new Set(draws.map(d => d[0])), taken = new Set(draws.map(d => d[1]));
  const left = people.filter(i => !drawn.has(i));
  const gifts = people.filter(i => !taken.has(i));
  return assign(left, gifts)[left.indexOf(who)];
}

function create(opt = {}) {
  const env = process.env;
  const names = opt.names || NAMES;
  const hostHash = opt.hostHash || env.GIFT_HOST_HASH || HOST_HASH;
  const SPIN_MS = Number(opt.spinMs || env.GIFT_SPIN_MS) || 5600;          // 拉霸機跑多久
  const HOLD_MS = Number(opt.holdMs || env.GIFT_HOLD_MS) || 2400;          // 名字出來後，停多久才換下一個人
  const BLIP_MS = Number(opt.blipMs || env.GIFT_BLIP_MS) || 8000;          // 短暫斷線不算離線
  const STALE_MS = Number(opt.staleMs || env.GIFT_STALE_MS) || 75000;      // 多久沒回應就當作離線（手機鎖定、切到別的 App）
  const SETTLE_MS = opt.settleMs !== undefined ? opt.settleMs : env.GIFT_SETTLE_MS !== undefined ? Number(env.GIFT_SETTLE_MS) : 6000; // 伺服器剛重開時，先等大家把進度帶回來
  const MAX_CONNS = 150;
  const roster = sha(JSON.stringify(names)).slice(0, 12);
  const key = sha('gift-snapshot|' + (opt.key || env.GIFT_KEY || env.RENDER_SERVICE_ID || 'local'));
  const boot = crypto.randomBytes(6).toString('hex');

  // rev 是最後一次改動的時間，每次改動都會變大；draws 依抽的順序存 [誰抽, 抽到誰]
  let st = { rev: 0, open: false, out: [], draws: [] };
  let spin = null;            // 正在跑的那一抽 { i: 第幾抽, at: 開始時間 }
  let spinTimer = null;
  let firstConn = 0;
  const seats = new Map();    // 名字編號 → 手機
  const conns = new Map();    // 手機 → { res: 連線, seen: 最後回應, offAt: 斷線時間 }

  const all = names.map((_, i) => i);
  const people = () => all.filter(i => !st.out.includes(i));
  const seatOf = cid => { for (const [i, c] of seats) if (c === cid) return i; return null; };
  const live = cid => { const c = conns.get(cid); return !!c && c.res.size > 0 && Date.now() - c.seen < STALE_MS; };
  const online = i => { const cid = seats.get(i); if (!cid) return false; const c = conns.get(cid); return live(cid) || (!!c && c.res.size === 0 && Date.now() - c.offAt < BLIP_MS); };
  const hasDrawn = i => st.draws.some(d => d[0] === i);
  const busy = () => !!spin && Date.now() - spin.at < SPIN_MS + HOLD_MS;
  const settling = () => !firstConn || Date.now() - firstConn < SETTLE_MS;
  const bump = () => { st.rev = Math.max(Date.now(), st.rev + 1); };

  // ---------- 進度備份 ----------
  // 免費主機沒有硬碟，重開機就會忘記誰抽到誰。所以把進度簽名後放在每支手機裡，重開後由手機帶回來。
  function snapshot() {
    const d = JSON.stringify({ r: roster, rev: st.rev, open: st.open, out: st.out, draws: st.draws });
    return { d, s: crypto.createHmac('sha256', key).update(d).digest('hex') };
  }
  function restore(d, s) {
    if (typeof d !== 'string' || d.length > 4000) return false;
    if (!same(crypto.createHmac('sha256', key).update(d).digest('hex'), s)) return false;
    let x; try { x = JSON.parse(d); } catch (e) { return false; }
    if (x.r !== roster || !(x.rev > st.rev)) return false; // 名單改過，或比現在的進度舊，就不採用
    st = { rev: x.rev, open: !!x.open, out: x.out, draws: x.draws };
    spin = null; clearTimeout(spinTimer);
    return true;
  }

  // ---------- 給每支手機的畫面資料 ----------
  function common() {
    return {
      boot, rev: st.rev, names, open: st.open, out: st.out, draws: st.draws,
      on: all.map(online), taken: all.map(i => seats.has(i)),
      spin: busy() ? { i: spin.i, ms: Date.now() - spin.at } : null,
      spinMs: SPIN_MS, holdMs: HOLD_MS,
      viewers: [...conns.keys()].filter(c => live(c) && seatOf(c) === null).length,
      snap: snapshot(),
    };
  }
  let lastSig = '';
  const presence = () => all.map(i => (online(i) ? 1 : 0)).join('') + conns.size;
  function broadcast() {
    // 全部到齊就自動開放抽，之後有人斷線也不會關掉
    if (!st.open && !st.draws.length && !settling() && people().length > 1 && people().every(online)) { st.open = true; bump(); }
    lastSig = presence();
    const c = common();
    for (const [cid, conn] of conns) {
      if (!conn.res.size) continue;
      const msg = 'data: ' + JSON.stringify(Object.assign({ me: seatOf(cid) }, c)) + '\n\n';
      for (const r of conn.res) r.write(msg);
    }
  }
  const sweeper = setInterval(() => {
    for (const [cid, c] of conns) if (!c.res.size && Date.now() - c.offAt > 6 * 3600e3) { conns.delete(cid); const i = seatOf(cid); if (i !== null) seats.delete(i); }
    if (presence() !== lastSig || (!st.open && !st.draws.length && people().every(online))) broadcast();
  }, opt.sweepMs || 3000);
  sweeper.unref();

  // ---------- 動作 ----------
  function doDraw(i) {
    if (!st.open) throw new Error('還沒開始，等大家到齊');
    if (settling()) throw new Error('網站剛重新連線，等幾秒再抽');
    if (st.out.includes(i)) throw new Error('這個人這次不參加');
    if (hasDrawn(i)) throw new Error('已經抽過了');
    if (busy()) throw new Error(names[st.draws[spin.i][0]] + ' 正在抽，等名字出來再換下一位');
    const got = drawFor(i, people(), st.draws);
    st.draws.push([i, got]);
    spin = { i: st.draws.length - 1, at: Date.now() };
    bump();
    clearTimeout(spinTimer);
    spinTimer = setTimeout(broadcast, SPIN_MS + HOLD_MS + 20);
    if (spinTimer.unref) spinTimer.unref();
  }
  const person = v => { const i = Number(v); if (!Number.isInteger(i) || i < 0 || i >= names.length) throw new Error('名單裡沒有這個人'); return i; };
  const actions = {
    ping(b, cid) { const c = conns.get(cid); if (c) c.seen = Date.now(); return { live: !!c && c.res.size > 0, rev: st.rev, boot }; },
    restore(b) { const ok = restore(b.d, b.s); if (ok) broadcast(); return { ok }; },
    claim(b, cid) {
      const i = person(b.i);
      if (st.out.includes(i)) throw new Error(names[i] + ' 這次不參加');
      const cur = seats.get(i);
      if (cur === cid) return { ok: true };
      if (cur && live(cur)) throw new Error(names[i] + ' 已經在另一支手機上線了');
      const old = seatOf(cid);
      if (old !== null) seats.delete(old);
      seats.set(i, cid);
      broadcast();
      return { ok: true };
    },
    release(b, cid) { const i = seatOf(cid); if (i !== null) { seats.delete(i); broadcast(); } return { ok: true }; },
    draw(b, cid) {
      const i = seatOf(cid);
      if (i === null) throw new Error('先選你是誰');
      doDraw(i); broadcast();
      return { ok: true };
    },
  };
  const hostActions = {
    host() { return { ok: true }; },
    start() {
      if (st.open) return { ok: true };
      if (settling()) throw new Error('網站剛重新連線，等幾秒再開始');
      if (people().length < 2) throw new Error('至少要 2 個人');
      st.open = true; bump(); broadcast();
      return { ok: true };
    },
    drawFor(b) { doDraw(person(b.i)); broadcast(); return { ok: true }; },
    out(b) {
      const i = person(b.i);
      if (st.draws.length) throw new Error('已經開始抽了，不能再改名單');
      if (b.on && !st.out.includes(i)) { if (people().length <= 2) throw new Error('至少要 2 個人'); st.out.push(i); seats.delete(i); }
      if (!b.on) st.out = st.out.filter(x => x !== i);
      bump(); broadcast();
      return { ok: true };
    },
    kick(b) { seats.delete(person(b.i)); broadcast(); return { ok: true }; },
    reset() {
      st.open = false; st.draws = []; spin = null; clearTimeout(spinTimer);
      bump(); broadcast();
      return { ok: true };
    },
  };
  const okCid = c => typeof c === 'string' && /^[a-z0-9]{16,40}$/.test(c);
  function handle(b) {
    b = b || {};
    if (!okCid(b.cid)) throw new Error('請重新整理網頁');
    if (Object.hasOwn(actions, b.a)) return actions[b.a](b, b.cid);
    if (Object.hasOwn(hostActions, b.a)) {
      if (!same(sha(b.token || ''), hostHash)) throw new Error('只有主持人可以這樣做');
      return hostActions[b.a](b, b.cid);
    }
    throw new Error('not found');
  }

  // ---------- 即時連線 ----------
  function connect(req, res, cid) {
    let total = 0; for (const c of conns.values()) total += c.res.size;
    if (!okCid(cid) || total >= MAX_CONNS) { res.writeHead(okCid(cid) ? 503 : 400); return res.end(); }
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    if (!firstConn) firstConn = Date.now();
    let c = conns.get(cid);
    if (!c) conns.set(cid, c = { res: new Set(), seen: 0, offAt: 0 });
    c.res.add(res); c.seen = Date.now();
    broadcast();
    const ping = setInterval(() => res.write(': ping\n\n'), 20000);
    req.on('close', () => {
      clearInterval(ping);
      c.res.delete(res);
      if (!c.res.size) c.offAt = Date.now();
      broadcast();
    });
  }
  return { handle, connect, state: () => st, stop: () => { clearInterval(sweeper); clearTimeout(spinTimer); } };
}

module.exports = { create, assign, drawFor, NAMES, sha };
