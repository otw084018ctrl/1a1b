// 阿瓦隆：同時連線的身分推理遊戲。官方是 5–10 人，這裡開放 2–11 人，也可以加電腦玩家。
// 發身分、投票、任務卡都在伺服器決定；每支手機只會收到「那個人本來就該知道」的資訊。
const crypto = require('crypto');
const zlib = require('zlib');

const SIDE = { merlin: 'good', percival: 'good', loyal: 'good', assassin: 'evil', morgana: 'evil', mordred: 'evil', oberon: 'evil', minion: 'evil' };
const MIN = 2, MAX = 11;
// 每種人數有幾個壞人、五次任務各要幾人。官方只有 5–10 人：11 人沿用 10 人局，2–4 人是方便測試用的。
const EVIL = { 2: 1, 3: 1, 4: 1, 5: 2, 6: 2, 7: 3, 8: 3, 9: 3, 10: 4, 11: 4 };
const TEAM = {
  2: [1, 1, 1, 2, 2], 3: [1, 2, 2, 2, 2], 4: [2, 2, 2, 3, 3],
  5: [2, 3, 2, 3, 3], 6: [2, 3, 4, 3, 4], 7: [2, 3, 3, 4, 4], 8: [3, 4, 4, 5, 5],
  9: [3, 4, 4, 5, 5], 10: [3, 4, 4, 5, 5], 11: [3, 4, 4, 5, 5],
};
const set4 = (percival, morgana, mordred, oberon) => ({ percival, morgana, mordred, oberon });
const REC = {
  2: set4(false, false, false, false), 3: set4(false, false, false, false), 4: set4(true, false, false, false),
  5: set4(true, true, false, false), 6: set4(true, true, false, false), 7: set4(true, true, false, true), 8: set4(true, true, false, false),
  9: set4(true, true, true, false), 10: set4(true, true, true, true), 11: set4(true, true, true, true),
};
const maxEvil = n => Math.max(1, Math.floor((n - 1) / 2)); // 壞人一定比好人少
const twoFails = (n, r) => n >= 7 && r === 3;  // 7 人以上的第 4 次任務要 2 張失敗

// 依人數和房主的設定，算出這局有哪些角色
function plan(n, set) {
  const pick = set.auto ? REC[n] : set;
  const evil = set.auto || set.evil == null ? EVIL[n] : Math.max(1, Math.min(maxEvil(n), set.evil));
  const bad = ['assassin', ...['morgana', 'mordred', 'oberon'].filter(k => pick[k])];
  const good = ['merlin', ...(pick.percival ? ['percival'] : [])];
  const count = {};
  for (const k of [...good, ...bad]) count[k] = 1;
  count.loyal = n - evil - good.length;
  count.minion = evil - bad.length;
  const err = count.minion < 0 ? '壞人角色選了 ' + bad.length + ' 個，但這局只有 ' + evil + ' 個壞人'
    : count.loyal < 0 ? '好人角色選了 ' + good.length + ' 個，但這局只有 ' + (n - evil) + ' 個好人' : '';
  return { count, evil, good: n - evil, err };
}
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
// 天黑時，i 號玩家看得到誰。只回傳座位，不會說是什麼角色。
function knows(roles, i, seeOberon) {
  const me = roles[i], out = [];
  roles.forEach((r, j) => {
    if (j === i) return;
    if (me === 'merlin') { if (SIDE[r] === 'evil' && r !== 'mordred' && (r !== 'oberon' || seeOberon)) out.push(j); }
    else if (me === 'percival') { if (r === 'merlin' || r === 'morgana') out.push(j); }
    else if (SIDE[me] === 'evil' && me !== 'oberon') { if (SIDE[r] === 'evil' && r !== 'oberon') out.push(j); }
  });
  return out;
}

// ---------- 電腦玩家 ----------
// 電腦只用「它的角色本來就知道」的資訊，加上桌上公開的投票和任務結果，不會偷看別人的身分。
const KNIGHTS = ['高文', '凱', '鮑斯', '尤文', '盧坎', '達戈', '崔斯坦', '加雷斯', '艾克特', '帕林諾'];
const chance = p => Math.random() < p;
// 把「哪幾個人是壞人」的每一種可能都列出來，依任務結果和投票算出各自有多可能
function belief(g, me) {
  const role = g.roles[me], know = knows(g.roles, me, g.seeOb), bad = g.roles.filter(r => SIDE[r] === 'evil').length, sets = [];
  const walk = (from, cur) => {
    if (cur.length === bad) { sets.push(cur.slice()); return; }
    for (let i = from; i < g.n; i++) { if (i === me && SIDE[role] === 'good') continue; cur.push(i); walk(i + 1, cur); cur.pop(); }
  };
  walk(0, []);
  const saw = g.lady ? g.lady.log.filter(l => l.by === me) : [];
  const all = sets.map(e => {
    if (role === 'merlin' && !know.every(i => e.includes(i))) return { e, w: 0 };
    if (saw.some(l => e.includes(l.who) === l.good)) return { e, w: 0 };
    let w = role === 'percival' && know.length === 2 && know.every(i => e.includes(i)) ? 0 : 1;
    for (const q of g.quests) { const k = q.team.filter(i => e.includes(i)).length; if (k < q.fails) return { e, w: 0 }; w *= q.fails ? .75 : Math.pow(.35, k); }
    if (g.pub) for (const h of g.hist) { const dirty = h.team.some(i => e.includes(i)); for (const i of e) { if (h.v[i] === '.') continue; const y = h.v[i] !== '0'; w *= dirty ? (y ? 1.25 : .75) : (y ? .85 : 1.15); } }
    return { e, w };
  });
  const sum = all.reduce((a, x) => a + x.w, 0) || 1, risk = Array(g.n).fill(0);
  all.forEach(x => { x.w /= sum; x.e.forEach(i => { risk[i] += x.w; }); });
  const ok = twoFails(g.n, g.round) ? 1 : 0;
  return { risk, clean: team => all.reduce((a, x) => a + (x.e.filter(i => team.includes(i)).length <= ok ? x.w : 0), 0) };
}
const lowest = (risk, k) => risk.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]).slice(0, k).map(a => a[1]);
function botTeam(g, me) {
  const k = TEAM[g.n][g.round], know = knows(g.roles, me, g.seeOb), role = g.roles[me], x = belief(g, me).risk.map(v => v + Math.random() * .06);
  x[me] = -99;
  if (SIDE[role] === 'evil') { know.forEach(i => { x[i] += 4; }); if (twoFails(g.n, g.round) && know.length) x[know[Math.floor(Math.random() * know.length)]] = -50; }
  return lowest(x, k);
}
function botVote(g, me) {
  const role = g.roles[me], know = knows(g.roles, me, g.seeOb);
  if (SIDE[role] === 'evil') return g.team.includes(me) || g.team.some(i => know.includes(i)) ? (chance(.85) ? 1 : 0) : chance(g.quests.length < 2 ? .5 : .25) ? 1 : 0;
  if (g.tries >= 4) return 1; // 最後一組再不過就輸了
  const b = belief(g, me), best = b.clean(lowest(b.risk.map((v, i) => (i === me ? -1 : v)), g.team.length)), now = b.clean(g.team);
  if (role === 'merlin' && !now) return chance(.12) ? 1 : 0; // 偶爾放水，比較不像梅林
  return chance(Math.max(.05, Math.min(.96, (now / (best || 1)) * 1.05 - .12 + g.tries * .05))) ? 1 : 0;
}
function botCard(g, me) {
  if (SIDE[g.roles[me]] === 'good') return 1;
  const mates = g.team.filter(i => knows(g.roles, me, g.seeOb).includes(i)), won = g.quests.filter(q => q.ok).length, lost = g.quests.length - won;
  if (twoFails(g.n, g.round)) return mates.length || won === 2 ? 0 : 1;
  if (mates.some(i => i < me) && won < 2) return 1; // 同伴也在，留一個人出失敗就好
  return won === 2 || lost === 2 ? 0 : chance(g.round === 0 ? .5 : .8) ? 0 : 1;
}
// 刺客猜梅林：派人、投票都避開壞人的那個最可疑。投票沒公開時只看誰派了誰
function botStab(g) {
  const evil = g.roles.map(r => SIDE[r] === 'evil'), clean = h => !h.team.some(j => evil[j]);
  const x = g.roles.map((_, i) => (evil[i] ? -99 : g.hist.reduce((a, h) => a + (h.l === i ? (clean(h) ? 1.5 : -1.5) : g.pub && h.v[i] !== '.' ? ((h.v[i] === '1') === clean(h) ? 1 : -1) : 0), 0) + Math.random() * (g.pub ? 6 : 3)));
  return x.indexOf(Math.max(...x));
}

// 只收自己網頁做出來的小張 JPEG（240×276）。iPhone 存照片時會附上拍攝資訊（EXIF、Photoshop），
// 那些可能有時間或位置，一律拿掉再存；其他部分照原樣留著。不能用就回傳 null
const FACE = { w: 240, h: 276, max: 30e3 };
function cleanFace(b) {
  if (b.length < 200 || b.length > FACE.max || b[0] !== 0xff || b[1] !== 0xd8) return null;
  const end = b.lastIndexOf(Buffer.from([0xff, 0xd9])), keep = [b.subarray(0, 2)]; let size = false;
  for (let i = 2; i + 9 < end;) {
    if (b[i] !== 0xff) return null;
    const m = b[i + 1], n = b.readUInt16BE(i + 2); if (n < 2 || i + 2 + n > end) return null;
    if (m === 0xda) return size ? Buffer.concat([...keep, b.subarray(i, end + 2)]) : null;
    if (m >= 0xc0 && m <= 0xc2) { if (b.readUInt16BE(i + 5) !== FACE.h || b.readUInt16BE(i + 7) !== FACE.w) return null; size = true; }
    if (!(m > 0xe0 && m <= 0xef && m !== 0xee) && m !== 0xfe) keep.push(b.subarray(i, i + 2 + n)); // APP1–APP15 和註解不留；APP14 是顏色格式，要留
    i += 2 + n;
  }
  return null;
}

function create(opt = {}) {
  const env = process.env;
  const BLIP_MS = opt.blipMs || Number(env.AVALON_BLIP_MS) || 8000;        // 短暫斷線不算離線
  const STALE_MS = opt.staleMs || Number(env.AVALON_STALE_MS) || 75000;    // 多久沒回應就當作離線
  const DROP_MS = opt.dropMs || Number(env.AVALON_DROP_MS) || 10 * 60e3; // 等待開始時，離線多久就讓出位子（等人的時候大家會把手機收起來）
  const HOST_MS = opt.hostMs || Number(env.AVALON_HOST_MS) || 30e3;        // 房主離線多久就換人當
  const IDLE_MS = opt.idleMs || 60 * 60e3;      // 房間全部人都離線多久就關掉
  const SNAP_MS = 6 * 3600e3;                   // 進度備份的有效時間
  const NIGHT_MS = opt.nightMs || Number(env.AVALON_NIGHT_MS) || 15e3;     // 看身分的時間，到了就自動開始
  const VOTE_MS = opt.voteMs || Number(env.AVALON_VOTE_MS) || 30e3;        // 投票時間，到了還沒投的算棄權
  const OFF_MS = opt.offMs || Number(env.AVALON_OFF_MS) || 30e3;           // 大家在等的人離線多久，就自動往下走
  const MAX_ROOMS = 40, MAX_CONNS = 300, MAX_SPEC = 20;
  const secret = opt.key || env.AVALON_KEY || env.RENDER_SERVICE_ID || crypto.randomBytes(16).toString('hex');
  const key = crypto.createHash('sha256').update('avalon-snapshot|' + secret).digest();
  const boot = crypto.randomBytes(6).toString('hex');
  const rooms = new Map();

  const bump = room => { room.rev = Math.max(Date.now(), room.rev + 1); };
  const inGame = room => room.phase !== 'lobby';
  const seatOf = (room, cid) => room.ps.findIndex(p => p.cid === cid);
  const isBot = cid => cid.startsWith('bot-'); // 手機的代號只有英文和數字，不會和電腦重複
  const BOT = opt.botSpeed || Number(env.AVALON_BOT_SPEED) || 1;           // 電腦思考的時間倍率
  const conn = (room, cid) => room.conns.get(cid);
  function online(room, cid) {
    if (isBot(cid)) return true;
    const c = conn(room, cid);
    if (!c) return false;
    if (c.res.size) return Date.now() - c.seen < STALE_MS;
    return Date.now() - c.offAt < BLIP_MS;
  }
  const offFor = (room, cid) => { const c = conn(room, cid); return isBot(cid) ? 0 : !c ? Infinity : c.res.size && Date.now() - c.seen < STALE_MS ? 0 : Date.now() - (c.res.size ? c.seen : c.offAt); };
  const fail = t => { throw new Error(t); };
  // 名字和離線的玩家一樣：可能是同一個人換了手機或瀏覽器，請房主確認。每次現查，因為原本那頁剛關掉的幾秒內還算在線上
  const wants = (room, s) => { const i = s.no || !inGame(room) ? -1 : room.ps.findIndex(p => p.name === s.name && !isBot(p.cid)); return i >= 0 && !online(room, room.ps[i].cid) ? i : -1; };

  // ---------- 進度備份 ----------
  // 免費主機重開會清空記憶體，所以把整局加密後放在每支手機裡，重開後由手機帶回來。手機本身解不開，看不到別人的身分。
  function seal(room) {
    if (room.snapRev === room.rev) return room.snap;
    const d = JSON.stringify({ at: Date.now(), code: room.code, uid: room.uid, rev: room.rev, host: room.host, size: room.size, set: room.set, ps: room.ps, phase: room.phase, g: room.g });
    const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, iv);
    const ct = Buffer.concat([c.update(zlib.deflateRawSync(d)), c.final()]);
    room.snap = Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64');
    room.snapRev = room.rev;
    return room.snap;
  }
  function unseal(b) {
    try {
      const x = Buffer.from(String(b), 'base64');
      const d = crypto.createDecipheriv('aes-256-gcm', key, x.subarray(0, 12));
      d.setAuthTag(x.subarray(12, 28));
      return JSON.parse(zlib.inflateRawSync(Buffer.concat([d.update(x.subarray(28)), d.final()])).toString());
    } catch (e) { return null; }
  }
  function restore(b) {
    const s = unseal(b);
    if (!s || Date.now() - s.at > SNAP_MS) return false;
    const cur = rooms.get(s.code);
    if (cur && (cur.uid !== s.uid || cur.rev >= s.rev)) return false; // 已經有人先帶回來，或房號被別人用了
    if (!cur && rooms.size >= MAX_ROOMS) return false;
    const room = cur || { sp: new Map(), conns: new Map(), chat: [], chatId: Date.now(), idleAt: Date.now() };
    Object.assign(room, { code: s.code, uid: s.uid, rev: s.rev, host: s.host, size: s.size, set: s.set, ps: s.ps, phase: s.phase, g: s.g });
    for (const p of room.ps) if (!isBot(p.cid) && !room.conns.has(p.cid)) room.conns.set(p.cid, { res: new Set(), seen: 0, offAt: Date.now() });
    rooms.set(s.code, room);
    return true;
  }

  // ---------- 遊戲流程 ----------
  const need = g => TEAM[g.n][g.round];
  function start(room) {
    const n = room.ps.length, p = plan(room.size, room.set);
    if (n !== room.size) fail('設定是 ' + room.size + ' 人局，現在有 ' + n + ' 人');
    if (p.err) fail(p.err);
    const off = room.ps.filter(x => !online(room, x.cid));
    if (off.length) fail(off.map(x => x.name).join('、') + ' 離線了，等他回來或請他離開');
    const roles = [];
    for (const k in p.count) for (let i = 0; i < p.count[k]; i++) roles.push(k);
    shuffle(roles);
    const leader = crypto.randomInt(n), lady = room.set.lady ? (leader + n - 1) % n : -1; // 湖中女神從隊長右手邊開始
    room.g = {
      id: crypto.randomBytes(4).toString('hex'), n, roles, seeOb: room.set.seeOberon !== false, pub: !!room.set.log,
      leader, round: 0, tries: 0, team: [], votes: [], cards: {}, ready: Array(n).fill(0),
      due: Date.now() + NIGHT_MS, quests: [], hist: [], lady: lady < 0 ? null : { h: lady, held: [lady], log: [] }, any: false, res: null,
    };
    room.phase = 'night';
  }
  function nextLeader(g) { g.leader = (g.leader + 1) % g.n; g.team = []; g.votes = []; }
  function over(room, win, why, hit) { room.phase = 'over'; room.g.res = { win, why, hit: hit === undefined ? null : hit }; }
  function afterReady(room) { if (room.g.ready.every(Boolean)) room.phase = 'team'; }
  function afterVote(room) {
    const g = room.g;
    if (g.votes.some(v => v === null)) return;
    const ok = g.votes.filter(v => v === 1).length > g.votes.filter(v => v === 0).length; // 隊長不投票，棄權的不算；平手算沒過
    g.hist.push({ r: g.round, t: g.tries, l: g.leader, team: g.team.slice(), v: g.votes.map(v => (v === -1 ? '-' : v === -2 ? '.' : v)).join(''), ok: ok ? 1 : 0 });
    g.votes = [];
    if (ok) { room.phase = 'quest'; g.cards = {}; return; }
    g.tries++;
    if (g.tries >= 5) return over(room, 'evil', 'rejects');
    nextLeader(g);
    room.phase = 'team';
  }
  function afterCard(room) {
    const g = room.g;
    if (g.team.some(i => g.cards[i] === undefined)) return;
    const fails = g.team.filter(i => !g.cards[i]).length, ok = fails < (twoFails(g.n, g.round) ? 2 : 1);
    g.quests.push({ team: g.team.slice(), fails, ok: ok ? 1 : 0 }); // 只留張數，不留誰出的
    g.cards = {}; g.tries = 0; g.round++;
    nextLeader(g);
    const won = g.quests.filter(q => q.ok).length;
    if (won === 3) room.phase = 'stab';
    else if (g.quests.length - won === 3) over(room, 'evil', 'quests');
    else if (g.lady && g.quests.length >= 2 && ladyTargets(g).length) room.phase = 'lady';
    else room.phase = 'team';
  }
  const ladyTargets = g => g.roles.map((_, i) => i).filter(i => !g.lady.held.includes(i));
  // 現在在等誰
  function waiting(room) {
    const g = room.g;
    switch (room.phase) {
      case 'night': return g.ready.flatMap((x, i) => (x ? [] : [i]));
      case 'team': return [g.leader];
      case 'vote': return g.votes.flatMap((x, i) => (x === null ? [i] : []));
      case 'quest': return g.team.filter(i => g.cards[i] === undefined);
      case 'lady': return [g.lady.h];
      case 'stab': return g.any ? g.roles.flatMap((r, i) => (SIDE[r] === 'evil' ? [i] : [])) : [g.roles.indexOf('assassin')];
      default: return [];
    }
  }

  // ---------- 每個人看到的資料 ----------
  function view(room, cid) {
    const me = seatOf(room, cid), g = room.g, ph = room.phase;
    const v = {
      code: room.code, uid: room.uid, boot, rev: room.rev, phase: ph, size: room.size, me,
      host: seatOf(room, room.host), set: room.set, plan: plan(room.size, room.set),
      ps: room.ps.map(p => ({ n: p.name, sh: p.sh, on: online(room, p.cid), bot: isBot(p.cid) || undefined, f: me >= 0 && room.faces && room.faces.has(p.cid) ? room.faces.get(p.cid).id : undefined })), // 照片只給同桌的人，旁觀的人看到的是盾牌
      specs: [...room.sp].filter(([c]) => online(room, c)).map(([, s]) => s.name),
    };
    if (cid === room.host) v.claims = [...room.sp].filter(([c, s]) => wants(room, s) >= 0 && online(room, c)).map(([, s]) => ({ id: s.id, i: wants(room, s), n: s.name }));
    if (me < 0) { const s = room.sp.get(cid); v.want = s ? wants(room, s) : -1; } else v.snap = seal(room);
    if (!g) return v;
    const wait = waiting(room), full = room.set.log || ph === 'over'; // 出任務的名單一定給；結束後全部公開
    // 誰投什麼：房主沒打開的話，結束前都不送出去，只給票數。沒通過的只留最近一次
    const hist = g.hist.filter((h, i) => full || h.ok || i === g.hist.length - 1).map(h => { const c = k => h.v.split(k).length - 1, x = { r: h.r, t: h.t, l: h.l, team: h.team, ok: h.ok, y: c('1'), n: c('0'), q: c('.') }; if (full) x.v = h.v; return x; });
    Object.assign(v, {
      gid: g.id, leader: g.leader, round: g.round, tries: g.tries, teams: TEAM[g.n], team: g.team, wait,
      quests: g.quests.map(q => ({ n: q.team.length, fails: q.fails, ok: q.ok })), hist, res: g.res, seeOb: g.seeOb, log: !!full,
      lady: g.lady && { h: g.lady.h, held: g.lady.held, log: g.lady.log.map(x => ({ by: x.by, who: x.who })) },
    });
    if (ph === 'night' || ph === 'vote') { v.left = Math.max(0, g.due - Date.now()); v.of = ph === 'night' ? NIGHT_MS : VOTE_MS; }
    if (ph === 'vote' && me >= 0) v.myVote = g.votes[me];
    if (ph === 'quest' && me >= 0) v.myCard = g.cards[me] === undefined ? null : g.cards[me];
    if (me >= 0) v.my = { role: g.roles[me], know: knows(g.roles, me, g.seeOb), saw: g.lady ? g.lady.log.filter(x => x.by === me).map(x => ({ who: x.who, good: x.good })) : [] };
    // 刺殺階段壞人先亮身分，結束後全部公開
    if (ph === 'over') v.roles = g.roles;
    else if (ph === 'stab') { v.roles = g.roles.map(r => (SIDE[r] === 'evil' ? r : null)); v.any = g.any; }
    return v;
  }
  const ev = (name, x) => 'event: ' + name + '\ndata: ' + JSON.stringify(x) + '\n\n';
  const sig = room => [...room.conns].map(([c]) => (online(room, c) ? 1 : 0)).join('') + room.host;
  function broadcast(room) {
    room.sig = sig(room);
    for (const [cid, c] of room.conns) {
      if (!c.res.size) continue;
      const msg = ev('state', view(room, cid));
      for (const r of c.res) if (r.writableLength > 4e5) r.destroy(); else r.write(msg); // 手機早就斷了但沒通知，不要一直堆資料
    }
  }
  // 自拍頭像：只放在記憶體，不進備份。人離開座位、換手機接手、關房，照片就跟著刪掉
  function dropFaces(room) { if (room.faces) for (const c of [...room.faces.keys()]) { const p = room.ps.find(x => x.cid === c); if (!p || p.left) room.faces.delete(c); } }
  function face(res, id) {
    for (const r of rooms.values()) if (r.faces) for (const f of r.faces.values()) if (f.id === id) { res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Content-Length': f.buf.length, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin' }); return res.end(f.buf); }
    res.writeHead(404, { 'Cache-Control': 'no-store' }); res.end();
  }
  const changed = room => { dropFaces(room); bump(room); armClock(room); broadcast(room); wakeBots(room); };
  const tell = (room, t) => { const m = ev('note', { t }); for (const c of room.conns.values()) for (const r of c.res) r.write(m); };
  const anyone = room => room.ps.some(p => !isBot(p.cid) && online(room, p.cid));
  // 倒數：看身分、投票都有時間限制，到了就往下走，不會因為有人離開卡住整桌
  const clockId = room => (room.phase === 'night' ? room.g.id + 'night' : room.phase === 'vote' ? room.g.id + 'vote' + room.g.round + '-' + room.g.tries : '');
  function armClock(room) {
    const id = inGame(room) ? clockId(room) : '';
    if (room.clock && room.clock.id === id) return;
    if (room.clock) clearTimeout(room.clock.t); room.clock = null; if (!id) return;
    const night = room.phase === 'night', all = night ? NIGHT_MS : VOTE_MS;
    room.g.due = Math.max(room.g.due, Date.now() + Math.min(all, night ? 3000 : 8000)); // 主機重開後，至少再給幾秒
    const t = setTimeout(() => {
      room.clock = null; const g = room.g;
      if (rooms.get(room.code) !== room || !inGame(room) || clockId(room) !== id) return;
      if (!anyone(room)) { g.due = Date.now() + all; return; } // 真人都不在：先停著，有人回來再重新倒數
      if (night) { g.ready.fill(1); afterReady(room); } else { g.votes = g.votes.map(v => (v === null ? -2 : v)); afterVote(room); }
      changed(room);
    }, room.g.due - Date.now());
    if (t.unref) t.unref(); room.clock = { id, t };
  }

  // 電腦一次動一個，中間停一下，讓人看得清楚桌上發生什麼事。真人都離線時就停下來等
  function wakeBots(room) {
    clearTimeout(room.botT);
    if (!inGame(room) || room.phase === 'over' || !rooms.has(room.code)) return;
    if (!anyone(room)) return;
    const g = room.g, bots = waiting(room).filter(i => isBot(room.ps[i].cid));
    if (!bots.length) return;
    const pick = bots[crypto.randomInt(bots.length)], now = Date.now();
    const base = { night: 350, team: g.team.length ? 650 : 1500, vote: 380, quest: 900, lady: 2600, stab: 5000 }[room.phase] * (.7 + Math.random() * .6);
    room.botT = setTimeout(() => {
      if (rooms.get(room.code) !== room || room.g !== g || !waiting(room).includes(pick)) return;
      const n0 = g.quests.length, h0 = g.hist.length;
      try { botAct(room, g, pick); } catch (e) { console.error('avalon bot', room.phase, e.message); }
      if (g.quests.length > n0) room.holdTill = Date.now() + 6500 * BOT; else if (g.hist.length > h0) room.holdTill = Date.now() + 2200 * BOT;
      changed(room);
    }, Math.max(base * BOT, (room.holdTill || 0) - now));
    if (room.botT.unref) room.botT.unref();
  }
  function botAct(room, g, i) {
    switch (room.phase) {
      case 'night': return play.ready({}, room, i);
      case 'team': {
        if (g.team.length >= need(g)) return play.propose({}, room, i); // 主機重開後可能已經選滿
        if (!room.botPlan || room.botPlan.at !== g.id + g.round + '-' + g.tries) room.botPlan = { at: g.id + g.round + '-' + g.tries, team: botTeam(g, i) };
        const next = room.botPlan.team.find(x => !g.team.includes(x));
        return play.pick({ i: next }, room, i);
      }
      case 'vote': return play.vote({ v: botVote(g, i) }, room, i);
      case 'quest': return play.card({ v: botCard(g, i) }, room, i);
      case 'lady': { const x = belief(g, i).risk, c = ladyTargets(g).sort((a, b) => x[b] - x[a]); return play.lady({ i: c[0] }, room, i); }
      case 'stab': return play.stab({ i: botStab(g) }, room, i);
    }
  }

  // ---------- 房間 ----------
  const okCid = c => typeof c === 'string' && /^[a-z0-9]{16,40}$/.test(c);
  function cleanName(s) {
    const n = String(s || '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e]/g, '').trim().slice(0, 10);
    if (!n) fail('先輸入你的名字');
    return n;
  }
  function newCode() {
    const ch = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    for (;;) { let s = ''; for (let i = 0; i < 4; i++) s += ch[crypto.randomInt(ch.length)]; if (!rooms.has(s)) return s; }
  }
  const freeShield = room => { const u = new Set(room.ps.map(p => p.sh)); const f = []; for (let i = 0; i < MAX; i++) if (!u.has(i)) f.push(i); return f[crypto.randomInt(f.length)]; };
  // 剛進房、還沒接上即時連線的人，從現在開始算離線時間，不然清理時會被當成早就離線而踢掉
  const arrive = (room, cid) => { if (!room.conns.has(cid)) room.conns.set(cid, { res: new Set(), seen: 0, offAt: Date.now() }); };
  function seat(room, cid, name) { arrive(room, cid); room.sp.delete(cid); room.ps.push({ cid, name, sh: freeShield(room) }); if (!room.host) room.host = cid; }
  function passHost(room) {
    const men = room.ps.filter(p => p.cid !== room.host && !isBot(p.cid)), next = men.find(p => online(room, p.cid)) || men[0];
    if (next) room.host = next.cid;
  }
  function removePlayer(room, i) {
    const cid = room.ps[i].cid;
    if (room.host === cid) passHost(room);
    room.ps.splice(i, 1);
    if (!room.ps.some(p => !isBot(p.cid))) closeRoom(room); // 只剩電腦就關房間
  }
  function closeRoom(room) { rooms.delete(room.code); room.faces = null; clearTimeout(room.botT); if (room.clock) clearTimeout(room.clock.t); for (const cid of [...(room.voice || new Map()).keys()]) dropVoice(room, cid); for (const c of room.conns.values()) for (const r of c.res) r.end(ev('gone', {})); }
  const getRoom = b => rooms.get(String(b.room || '').toUpperCase());

  const open = {
    list(b) {
      const out = [];
      for (const r of rooms.values()) {
        const mine = seatOf(r, b.cid) >= 0; // 按錯離開的人，回首頁還找得到自己的位子
        if (!mine && !r.ps.some(p => !isBot(p.cid) && online(r, p.cid))) continue;
        const h = r.ps.find(p => p.cid === r.host);
        out.push({ code: r.code, host: h ? h.name : '', n: r.ps.length, size: r.size, wait: r.phase === 'lobby', mine: mine || undefined });
      }
      return { rooms: out.sort((x, y) => !!y.mine - !!x.mine || y.wait - x.wait).slice(0, 12) };
    },
    look(b) {
      const r = getRoom(b);
      if (!r) return { exists: false };
      const h = r.ps.find(p => p.cid === r.host);
      return { exists: true, code: r.code, me: seatOf(r, b.cid) >= 0 || r.sp.has(b.cid), host: h ? h.name : '', n: r.ps.length, size: r.size, wait: r.phase === 'lobby' };
    },
    restore(b) { const ok = restore(b.b); if (ok) { const r = getRoom(b); if (r) { armClock(r); broadcast(r); wakeBots(r); } } return { ok }; },
    create(b) {
      const name = cleanName(b.name);
      if (rooms.size >= MAX_ROOMS) fail('現在房間太多了，晚點再開');
      const room = {
        code: newCode(), uid: crypto.randomBytes(6).toString('hex'), rev: 0, host: b.cid, size: 10,
        set: { auto: true, evil: null, percival: true, morgana: true, mordred: true, oberon: true, lady: false, seeOberon: true, log: false },
        ps: [], phase: 'lobby', g: null, sp: new Map(), conns: new Map(), chat: [], chatId: 1, idleAt: Date.now(),
      };
      rooms.set(room.code, room);
      seat(room, b.cid, name);
      bump(room);
      return { code: room.code };
    },
    join(b) {
      const room = getRoom(b);
      if (!room) fail('找不到這個房間，確認一下房號');
      if (seatOf(room, b.cid) >= 0) return { code: room.code };
      const name = cleanName(b.name), same = room.ps.findIndex(p => p.name === name);
      const ghost = same >= 0 && !isBot(room.ps[same].cid) && !online(room, room.ps[same].cid); // 同名的人不在線上：多半是同一個人換了瀏覽器（從 LINE 換到 Safari）
      if (room.phase === 'lobby' && ghost) {
        const old = room.ps[same].cid, oc = conn(room, old); dropVoice(room, old); room.conns.delete(old); if (oc) for (const r of oc.res) r.end(); arrive(room, b.cid); room.sp.delete(b.cid); room.ps[same].cid = b.cid; if (room.host === old) room.host = b.cid;
      } else if (room.phase === 'lobby' && room.ps.length < room.size) {
        if (same >= 0) fail('已經有人叫「' + name + '」，換一個名字。如果是你自己換了瀏覽器，先把原本那頁關掉');
        seat(room, b.cid, name);
      } else {
        if (room.sp.size >= MAX_SPEC && !room.sp.has(b.cid)) fail('房間滿了');
        arrive(room, b.cid); room.sp.set(b.cid, { id: crypto.randomBytes(4).toString('hex'), name, no: false });
      }
      changed(room);
      return { code: room.code };
    },
  };
  const say = (room, m) => {
    for (const [cid, c] of room.conns) { if (!c.res.size || !canRead(room, cid, m)) continue; for (const r of c.res) r.write(ev('chat', { m })); }
  };
  // 刺殺階段壞人的討論只有壞人看得到
  const canRead = (room, cid, m) => { if (!m.ev || room.phase === 'over' || !room.g) return true; const i = seatOf(room, cid); return i >= 0 && SIDE[room.g.roles[i]] === 'evil'; };

  const phase = (room, p, t) => { if (room.phase !== p) fail(t || '現在不能這樣做'); };
  const target = (room, v) => { const i = Number(v); if (!Number.isInteger(i) || i < 0 || i >= room.ps.length) fail('找不到這個人'); return i; };
  // 座位上的人可以做的事
  const play = {
    ready(b, room, me) { phase(room, 'night'); room.g.ready[me] = 1; afterReady(room); },
    pick(b, room, me) {
      phase(room, 'team'); const g = room.g;
      if (g.leader !== me) fail('現在是 ' + room.ps[g.leader].name + ' 當隊長');
      const i = target(room, b.i), k = g.team.indexOf(i);
      if (k >= 0) g.team.splice(k, 1);
      else if (g.team.length >= need(g)) fail('已經選滿 ' + need(g) + ' 人，先點掉一個');
      else g.team.push(i);
    },
    propose(b, room, me) {
      phase(room, 'team'); const g = room.g;
      if (g.leader !== me) fail('只有隊長可以提名');
      if (g.team.length !== need(g)) fail('這次要選 ' + need(g) + ' 人');
      g.team.sort((a, c) => a - c);
      g.votes = Array(g.n).fill(null); g.votes[me] = -1; g.due = Date.now() + VOTE_MS; // null：還沒投；-1：隊長，不投票；-2：棄權
      room.phase = 'vote';
    },
    vote(b, room, me) { phase(room, 'vote', '這次表決已經結束'); if (room.g.leader === me) fail('隊長不投票'); room.g.votes[me] = b.v ? 1 : 0; afterVote(room); },
    card(b, room, me) {
      phase(room, 'quest'); const g = room.g;
      if (!g.team.includes(me)) fail('你不在這次任務裡');
      if (g.cards[me] !== undefined) fail('你已經出過了');
      if (!b.v && SIDE[g.roles[me]] === 'good') fail('好人只能出成功');
      g.cards[me] = b.v ? 1 : 0;
      afterCard(room);
    },
    lady(b, room, me) {
      phase(room, 'lady'); const g = room.g;
      if (g.lady.h !== me) fail('湖中女神不在你手上');
      const i = target(room, b.i);
      if (g.lady.held.includes(i)) fail('拿過湖中女神的人不能再查');
      g.lady.log.push({ by: me, who: i, good: SIDE[g.roles[i]] === 'good' });
      g.lady.h = i; g.lady.held.push(i);
      room.phase = 'team';
    },
    stab(b, room, me) {
      phase(room, 'stab'); const g = room.g;
      if (g.roles[me] !== 'assassin' && !(g.any && SIDE[g.roles[me]] === 'evil')) fail('由刺客決定');
      const i = target(room, b.i);
      if (SIDE[g.roles[i]] === 'evil') fail('這個人是壞人');
      over(room, g.roles[i] === 'merlin' ? 'evil' : 'good', g.roles[i] === 'merlin' ? 'merlin' : 'missed', i);
    },
  };
  // 在等的人都離線了，讓遊戲往下走
  function goOn(room) {
    const g = room.g, w = waiting(room), who = w.map(i => room.ps[i].name).join('、') + ' 離線了，';
    if (room.phase === 'night') { w.forEach(i => { g.ready[i] = 1; }); afterReady(room); }
    else if (room.phase === 'team') { nextLeader(g); tell(room, who + '換下一位隊長'); }
    else if (room.phase === 'vote') { w.forEach(i => { g.votes[i] = -2; }); afterVote(room); }
    else if (room.phase === 'quest') { w.forEach(i => { g.cards[i] = 1; }); tell(room, who + '任務卡算成功'); afterCard(room); }
    else if (room.phase === 'lady') { room.phase = 'team'; tell(room, who + '跳過這次查驗'); }
    else if (room.phase === 'stab' && !g.any) { g.any = true; tell(room, '刺客離線了，由其他壞人指認'); }
    else if (room.phase === 'stab') { const i = botStab(g), hit = g.roles[i] === 'merlin'; tell(room, '壞人都離線了，由系統指認'); over(room, hit ? 'evil' : 'good', hit ? 'merlin' : 'missed', i); }
  }
  // 按了離開的人馬上算，斷線的人等 30 秒，給他時間連回來
  function stalled(room) {
    if (!inGame(room) || room.phase === 'over' || Date.now() - room.rev < Math.min(3000, OFF_MS) || !anyone(room)) return false;
    const w = waiting(room);
    return w.length > 0 && w.every(i => { const p = room.ps[i]; return !online(room, p.cid) && (p.left || offFor(room, p.cid) > OFF_MS); });
  }
  // 房主可以做的事
  const hostDo = {
    set(b, room) {
      phase(room, 'lobby', '開始之後不能改設定');
      const s = room.set, k = b.k, n = room.size;
      if (k === 'size') { const v = Number(b.v); if (!(v >= MIN && v <= MAX && Number.isInteger(v))) fail('可以玩 2 到 11 人'); if (v < room.ps.length) fail('現在已經有 ' + room.ps.length + ' 人'); room.size = v; if (s.evil != null) s.evil = Math.min(s.evil, maxEvil(v)); return; }
      if (k === 'auto') { s.auto = true; s.evil = null; Object.assign(s, REC[n]); return; }
      if (k === 'lady' || k === 'seeOberon' || k === 'log') { s[k] = !!b.v; return; }
      if (s.auto) { Object.assign(s, REC[n]); s.auto = false; s.evil = null; } // 第一次動手改，從建議配置開始
      if (k === 'evil') { const v = Number(b.v); if (!(v >= 1 && v <= maxEvil(n) && Number.isInteger(v))) fail(n + ' 人局的壞人是 1 到 ' + maxEvil(n) + ' 個'); s.evil = v; return; }
      if (['percival', 'morgana', 'mordred', 'oberon'].includes(k)) { s[k] = !!b.v; return; }
      fail('沒有這個設定');
    },
    start(b, room) { phase(room, 'lobby'); start(room); },
    // 加電腦玩家：all 就補滿
    bot(b, room) {
      phase(room, 'lobby');
      if (room.ps.length >= room.size) fail('位子滿了');
      do {
        const free = KNIGHTS.filter(k => !room.ps.some(p => p.name === k));
        room.ps.push({ cid: 'bot-' + crypto.randomBytes(8).toString('hex'), name: free[crypto.randomInt(free.length)], sh: freeShield(room) });
      } while (b.all && room.ps.length < room.size);
    },
    swap(b, room) { phase(room, 'lobby'); const x = target(room, b.i), y = target(room, b.j); [room.ps[x], room.ps[y]] = [room.ps[y], room.ps[x]]; },
    kick(b, room) { phase(room, 'lobby'); const i = target(room, b.i); if (room.ps[i].cid === room.host) fail('不能請自己離開'); const cid = room.ps[i].cid; dropVoice(room, cid); removePlayer(room, i); const c = conn(room, cid); if (c) { for (const r of c.res) r.end(ev('gone', { kicked: true })); room.conns.delete(cid); } },
    host(b, room) { const c = room.ps[target(room, b.i)].cid; if (isBot(c)) fail('電腦不能當房主'); room.host = c; },
    // 在等的人都離線時，讓遊戲繼續
    skip(b, room) {
      const w = waiting(room);
      if (!w.length) fail('現在沒有在等人');
      if (w.some(i => online(room, room.ps[i].cid))) fail('還有在線上的人沒完成，等他們一下');
      goOn(room);
    },
    grant(b, room) {
      for (const [cid, s] of room.sp) if (s.id === b.id) {
        const i = wants(room, s); if (i < 0) fail('原本的手機又上線了');
        const old = room.ps[i].cid; dropVoice(room, old); room.conns.delete(old); room.ps[i].cid = cid; delete room.ps[i].left; room.sp.delete(cid);
        if (room.host === old) room.host = cid;
        return;
      }
      fail('他已經離開了');
    },
    deny(b, room) { for (const s of room.sp.values()) if (s.id === b.id) s.no = true; },
    again(b, room) {
      if (room.phase === 'lobby') return;
      room.phase = 'lobby'; room.g = null;
      const keep = room.ps.filter(p => !p.left || online(room, p.cid));
      room.ps = keep.length ? keep : room.ps;
      room.ps.forEach(p => { delete p.left; });
    },
  };
  const member = {
    face(b, room, me) {
      if (me < 0) fail('入座之後才能換頭像');
      const all = room.faces || (room.faces = new Map()), c = conn(room, b.cid), now = Date.now();
      if (!b.b) { if (all.delete(b.cid)) { bump(room); broadcast(room); } return { ok: true }; }
      if (c) { if (now - (c.faceAt || 0) < 1200) fail('等一下再換'); c.faceAt = now; }
      const raw = Buffer.from(String(b.b), 'base64'), buf = cleanFace(raw), id = crypto.randomBytes(12).toString('hex');
      if (!buf) { console.error('avalon face', raw.length, raw.subarray(0, 24).toString('hex')); fail('這張照片不能用，重拍一張'); }
      all.set(b.cid, { id, buf });
      bump(room); broadcast(room);
      return { ok: true, id };
    },
    ping(b, room) { const c = conn(room, b.cid); if (c) c.seen = Date.now(); return { live: !!c && c.res.size > 0, rev: room.rev, boot }; },
    chat(b, room, me) {
      if (me < 0) fail('旁觀的人不能發言');
      const t = String(b.t || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 120);
      if (!t) return {};
      const p = room.ps[me], now = Date.now();
      const recent = (room.talk || (room.talk = new Map())).get(b.cid) || [];
      const r = recent.filter(x => now - x < 10000);
      if (r.length >= 8) fail('講太快了，休息幾秒');
      r.push(now); room.talk.set(b.cid, r);
      const m = { id: ++room.chatId, n: p.name, sh: p.sh, t, ev: room.phase === 'stab' && SIDE[room.g.roles[me]] === 'evil' };
      room.chat.push(m); if (room.chat.length > 200) room.chat.shift();
      say(room, m);
      return { ok: true };
    },
    sit(b, room, me) {
      phase(room, 'lobby'); if (me >= 0) return { ok: true };
      if (room.ps.length >= room.size) fail('位子滿了，請房主把人數調多');
      const s = room.sp.get(b.cid); if (!s) fail('請重新加入');
      if (room.ps.some(p => p.name === s.name)) fail('已經有人叫「' + s.name + '」，請重新加入換個名字');
      seat(room, b.cid, s.name); changed(room);
      return { ok: true };
    },
    leave(b, room, me) {
      if (me < 0) room.sp.delete(b.cid);
      else if (room.phase === 'lobby') removePlayer(room, me);
      else { room.ps[me].left = true; if (room.host === b.cid) passHost(room); }
      dropVoice(room, b.cid);
      const c = conn(room, b.cid);
      if (c) { for (const r of c.res) r.end(); c.res.clear(); c.offAt = 0; if (me < 0 || room.phase === 'lobby') room.conns.delete(b.cid); }
      if (![...room.conns.values()].some(x => x.res.size)) room.idleAt = Date.now();
      if (rooms.has(room.code)) changed(room);
      return { ok: true };
    },
  };
  function handle(b) {
    b = b || {};
    if (!okCid(b.cid)) fail('請重新整理網頁');
    if (Object.hasOwn(open, b.a)) return open[b.a](b);
    const room = getRoom(b), me = room ? seatOf(room, b.cid) : -1;
    if (!room || (me < 0 && !room.sp.has(b.cid))) { if (b.a === 'ping') return { gone: true }; fail('你不在這個房間裡'); }
    if (Object.hasOwn(member, b.a)) return member[b.a](b, room, me);
    if (Object.hasOwn(play, b.a)) { if (me < 0) fail('旁觀的人不能操作'); play[b.a](b, room, me); changed(room); return { ok: true }; }
    if (Object.hasOwn(hostDo, b.a)) {
      if (room.host !== b.cid) fail('只有房主可以這樣做');
      hostDo[b.a](b, room); if (rooms.has(room.code)) changed(room);
      return { ok: true };
    }
    fail('not found');
  }

  // ---------- 即時連線 ----------
  function connect(req, res, cid, code) {
    let total = 0; for (const r of rooms.values()) for (const c of r.conns.values()) total += c.res.size;
    const room = getRoom({ room: code });
    const no = !okCid(cid) ? 400 : !room || (seatOf(room, cid) < 0 && !room.sp.has(cid)) ? 404 : total >= MAX_CONNS ? 503 : 0;
    if (no) { res.writeHead(no); return res.end(); }
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    let c = conn(room, cid);
    if (!c) room.conns.set(cid, c = { res: new Set(), seen: 0, offAt: 0 });
    c.res.add(res); c.seen = Date.now();
    const i = seatOf(room, cid); if (i >= 0) delete room.ps[i].left;
    res.write(ev('chat', { all: room.chat.filter(m => canRead(room, cid, m)).slice(-80) }));
    armClock(room); broadcast(room); wakeBots(room);
    const ping = setInterval(() => res.write(': ping\n\n'), 20000);
    req.on('close', () => {
      clearInterval(ping);
      if (!c.res.delete(res)) return;
      if (!c.res.size) { c.offAt = Date.now(); if (![...room.conns.values()].some(x => x.res.size)) room.idleAt = Date.now(); }
    });
  }
  // ---------- 語音 ----------
  // 按住說話：聲音由伺服器轉給同房間的人，任何網路都連得到。這裡自己處理 WebSocket，不用裝套件。
  // 送給手機：[1, 盾牌, 聲音…] 有人在講；[0, 盾牌] 講完了；[3] 太多人同時講
  const MAX_TALK = 4, FRAME = 324;
  const wsPack = (op, data) => { const n = data.length, h = n < 126 ? Buffer.from([128 | op, n]) : Buffer.from([128 | op, 126, n >> 8, n & 255]); return Buffer.concat([h, data]); };
  const evilAt = (room, i) => i >= 0 && SIDE[room.g.roles[i]] === 'evil';
  // 和聊天室一樣：刺殺階段壞人的討論只有壞人聽得到
  const hears = (room, from, cid) => room.phase !== 'stab' || !evilAt(room, from) || evilAt(room, seatOf(room, cid));
  function relay(room, from, cid, data) {
    const msg = wsPack(2, data);
    for (const [c, v] of room.voice) if (c !== cid && hears(room, from, c) && v.sock.writableLength < 65536) v.sock.write(msg); // 網路塞住的人先跳過，不拖累別人
  }
  function hush(room, cid) { if (!room.air || !room.air.delete(cid)) return; const i = seatOf(room, cid); if (i >= 0) relay(room, i, cid, Buffer.from([0, room.ps[i].sh])); }
  function dropVoice(room, cid) { const v = room.voice && room.voice.get(cid); if (!v) return; hush(room, cid); room.voice.delete(cid); clearInterval(v.beat); v.sock.destroy(); }
  function onAudio(room, cid, v, data) {
    const i = seatOf(room, cid), now = Date.now(); if (i < 0 || data.length !== FRAME) return;
    if (now - v.t0 > 1000) { v.t0 = now; v.n = 0; } if (++v.n > 40) return;
    const air = room.air || (room.air = new Map());
    for (const [c, t] of air) if (now - t > 1500) hush(room, c);
    if (!air.has(cid) && air.size >= MAX_TALK) { if (now - (v.no || 0) > 1000) { v.no = now; v.sock.write(wsPack(2, Buffer.from([3]))); } return; }
    air.set(cid, now);
    relay(room, i, cid, Buffer.concat([Buffer.from([1, room.ps[i].sh]), data]));
  }
  function voice(req, sock, head, cid, code) {
    const room = getRoom({ room: code }), k = req.headers['sec-websocket-key'];
    let total = 0; for (const r of rooms.values()) total += r.voice ? r.voice.size : 0;
    sock.on('error', () => {});
    if (!room || !k || !okCid(cid) || (seatOf(room, cid) < 0 && !room.sp.has(cid)) || total >= MAX_CONNS) return sock.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
    sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + crypto.createHash('sha1').update(k + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64') + '\r\n\r\n');
    if (sock.setNoDelay) sock.setNoDelay(true); if (sock.setTimeout) sock.setTimeout(0);
    if (!room.voice) room.voice = new Map();
    dropVoice(room, cid);
    const v = { sock, t0: 0, n: 0, seen: Date.now() }; room.voice.set(cid, v);
    const bye = () => { if (room.voice.get(cid) === v) dropVoice(room, cid); else { clearInterval(v.beat); sock.destroy(); } };
    v.beat = setInterval(() => { if (Date.now() - v.seen > 70000) return bye(); sock.write(wsPack(9, Buffer.alloc(0))); }, 25000); v.beat.unref();
    let buf = Buffer.alloc(0);
    const read = d => {
      v.seen = Date.now(); buf = buf.length ? Buffer.concat([buf, d]) : d;
      while (buf.length >= 6) {
        const op = buf[0] & 15; let n = buf[1] & 127, at = 2;
        if (n === 126) { if (buf.length < 8) return; n = buf.readUInt16BE(2); at = 4; }
        if (!(buf[0] & 128) || !(buf[1] & 128) || n > 1024) return bye(); // 只收自己網頁會送的小封包
        if (buf.length < at + 4 + n) return;
        const mask = buf.subarray(at, at + 4), data = Buffer.from(buf.subarray(at + 4, at + 4 + n)); for (let i = 0; i < n; i++) data[i] ^= mask[i & 3];
        buf = buf.subarray(at + 4 + n);
        if (op === 8) return bye(); if (op === 9) sock.write(wsPack(10, data.subarray(0, 125)));
        if (op === 2) onAudio(room, cid, v, data); else if (op === 1) hush(room, cid);
      }
    };
    sock.on('data', read); sock.on('close', bye); if (head && head.length) read(head);
  }

  const sweeper = setInterval(() => {
    for (const room of [...rooms.values()]) {
      if (![...room.conns.values()].some(x => x.res.size) && Date.now() - room.idleAt > IDLE_MS) { closeRoom(room); continue; }
      let touched = false;
      if (room.phase === 'lobby') for (let i = room.ps.length - 1; i >= 0 && rooms.has(room.code); i--) if (offFor(room, room.ps[i].cid) > DROP_MS && room.ps.some((p, j) => j !== i && !isBot(p.cid))) { room.conns.delete(room.ps[i].cid); removePlayer(room, i); touched = true; }
      if (offFor(room, room.host) > HOST_MS && room.ps.some(p => p.cid !== room.host && !isBot(p.cid) && online(room, p.cid))) { passHost(room); touched = true; }
      for (const [cid] of room.sp) if (offFor(room, cid) > DROP_MS) { room.sp.delete(cid); room.conns.delete(cid); touched = true; }
      if (room.air) for (const [c, t] of room.air) if (Date.now() - t > 1500) hush(room, c);
      if (stalled(room)) { goOn(room); touched = true; }
      if (touched) changed(room); else if (sig(room) !== room.sig) broadcast(room);
    }
  }, opt.sweepMs || Number(env.AVALON_SWEEP_MS) || 2000);
  sweeper.unref();

  return { handle, connect, voice, face, view, rooms, stop: () => { clearInterval(sweeper); for (const r of rooms.values()) { clearTimeout(r.botT); if (r.clock) clearTimeout(r.clock.t); } } };
}

module.exports = { create, botTeam, botVote, botCard, botStab, plan, knows, SIDE, TEAM, EVIL, REC, MIN, MAX, maxEvil, twoFails };
