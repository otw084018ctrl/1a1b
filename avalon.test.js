// 執行：node avalon.test.js
const assert = require('assert');
const A = require('./avalon.js');
const { EventEmitter } = require('events');
const rnd = n => Math.floor(Math.random() * n);
const cidOf = i => 'c'.repeat(20) + String(i).padStart(4, '0');
const later = []; // 電腦玩家要等一下才會動，最後再檢查
let count = 0; const ok = (name, f) => { f(); count++; console.log('  ✓ ' + name); };

// 假手機：接上即時連線，記住最後收到的畫面
function phone(game, cid, code) {
  const req = new EventEmitter(), p = { cid, S: null, chat: [], gone: false, status: 0 };
  const res = { writeHead: s => { p.status = s; }, end: d => { if (d) res.write(d); p.ended = true; }, write: d => {
    for (const blk of String(d).split('\n\n')) { const m = /^event: (\w+)\ndata: ([\s\S]*)$/.exec(blk); if (!m) continue; const x = JSON.parse(m[2]); if (m[1] === 'state') p.S = x; else if (m[1] === 'chat') x.all ? p.chat = x.all : p.chat.push(x.m); else p.gone = true; }
  } };
  game.connect(req, res, cid, code);
  p.off = () => req.emit('close');
  p.do = (a, b) => game.handle(Object.assign({ a, cid, room: code }, b));
  return p;
}
function table(n, set, opt) {
  const game = A.create(Object.assign({ key: 'test', sweepMs: 1e6 }, opt));
  const code = game.handle({ a: 'create', cid: cidOf(0), name: '人0' }).code;
  const ph = [phone(game, cidOf(0), code)];
  if (n !== 10) { if (n > 10) ph[0].do('set', { k: 'size', v: n }); }
  for (let i = 1; i < n; i++) { game.handle({ a: 'join', cid: cidOf(i), room: code, name: '人' + i }); ph.push(phone(game, cidOf(i), code)); }
  if (n < 10) ph[0].do('set', { k: 'size', v: n });
  for (const k in set || {}) ph[0].do('set', { k, v: set[k] });
  return { game, code, ph, room: game.rooms.get(code) };
}
// 照規則隨機玩完一局；opt.vote / opt.card 可以指定行為
function run(t, opt = {}) {
  const { ph, room } = t, R = () => room.g.roles;
  if (room.phase === 'lobby') ph[0].do('start');
  for (let guard = 0; room.phase !== 'over' && guard < 5000; guard++) {
    const g = room.g; if (opt.each) opt.each(t);
    if (room.phase === 'night') ph.forEach(p => { if (room.phase === 'night') p.do('ready'); });
    else if (room.phase === 'team') { const L = ph[g.leader], k = A.TEAM[g.n][g.round], s = [...Array(g.n).keys()].sort(() => Math.random() - .5).slice(0, k); (opt.team ? opt.team(g, k) : s).forEach(i => L.do('pick', { i })); L.do('propose'); }
    else if (room.phase === 'vote') { const h = g.hist.length; ph.forEach((p, i) => { if (i !== g.leader && room.phase === 'vote' && g.hist.length === h) p.do('vote', { v: opt.vote ? opt.vote(i, g) : rnd(5) > 1 }); }); }
    else if (room.phase === 'quest') g.team.slice().forEach(i => { ph[i].do('card', { v: A.SIDE[R()[i]] === 'good' ? 1 : opt.card ? opt.card(i, g) : rnd(2) }); });
    else if (room.phase === 'lady') { const c = R().map((_, i) => i).filter(i => !g.lady.held.includes(i)); ph[g.lady.h].do('lady', { i: c[rnd(c.length)] }); }
    else if (room.phase === 'stab') { const c = R().map((_, i) => i).filter(i => A.SIDE[R()[i]] === 'good'); ph[R().indexOf('assassin')].do('stab', { i: opt.stab ? opt.stab(R()) : c[rnd(c.length)] }); }
  }
  assert.equal(room.phase, 'over');
  return room.g;
}

console.log('阿瓦隆');
ok('各人數的好壞人數、任務人數和官方表一致', () => {
  const good = { 2: 1, 3: 2, 4: 3, 5: 3, 6: 4, 7: 4, 8: 5, 9: 6, 10: 6, 11: 7 };
  for (let n = 2; n <= 11; n++) {
    const p = A.plan(n, { auto: true });
    assert.equal(p.good, good[n]); assert.equal(p.err, '');
    assert.equal(Object.values(p.count).reduce((a, b) => a + b), n);
  }
  assert.deepEqual(A.plan(10, { auto: true }).count, { merlin: 1, percival: 1, assassin: 1, morgana: 1, mordred: 1, oberon: 1, loyal: 4, minion: 0 });
  assert.equal(A.plan(11, { auto: true }).count.loyal, 5);
  assert.deepEqual(A.TEAM[10], [3, 4, 4, 5, 5]);
  for (let n = 5; n <= 11; n++) assert.equal(A.twoFails(n, 3), n >= 7), assert.equal(A.twoFails(n, 2), false);
});
ok('每個角色看得到的人正確', () => {
  const r = ['merlin', 'percival', 'loyal', 'loyal', 'loyal', 'loyal', 'assassin', 'morgana', 'mordred', 'oberon'];
  assert.deepEqual(A.knows(r, 0, true), [6, 7, 9]);      // 梅林看不到莫德雷德
  assert.deepEqual(A.knows(r, 0, false), [6, 7]);        // 關掉設定時也看不到奧伯倫
  assert.deepEqual(A.knows(r, 1, true), [0, 7]);
  assert.deepEqual(A.knows(r, 2, true), []);
  assert.deepEqual(A.knows(r, 6, true), [7, 8]);         // 看不到奧伯倫
  assert.deepEqual(A.knows(r, 8, true), [6, 7]);
  assert.deepEqual(A.knows(r, 9, true), []);
});
ok('任何人的手機在遊戲中都收不到別人的身分', () => {
  for (let k = 0; k < 40; k++) {
    const n = 5 + rnd(7), t = table(n, { lady: n >= 7, seeOberon: rnd(2) });
    run(t, { each: ({ ph, room }) => ph.forEach((p, i) => {
      const S = JSON.parse(JSON.stringify(p.S)), g = room.g;
      assert.equal(S.my.role, g.roles[i]); assert.deepEqual(S.my.know, A.knows(g.roles, i, g.seeOb));
      S.my.saw.forEach(x => assert.ok(g.lady.log.some(l => l.by === i && l.who === x.who && l.good === x.good)));
      if (room.phase === 'stab') S.roles.forEach((r, j) => assert.equal(r, A.SIDE[g.roles[j]] === 'evil' ? g.roles[j] : null));
      else assert.equal(S.roles, undefined);
      assert.equal(S.log, false); S.quests.forEach((q, r) => assert.deepEqual(S.hist.find(h => h.r === r && h.ok).team, g.hist.find(h => h.r === r && h.ok).team)); assert.ok(S.hist.every(h => h.v === undefined && h.y + h.n === n - 1 && h.q === 0)); // 名單一定有，誰投什麼預設隱藏
      delete S.my; delete S.roles; delete S.plan; delete S.set; delete S.snap;
      assert.ok(!/merlin|percival|loyal|assassin|morgana|mordred|oberon|minion|"good"|c{20}/.test(JSON.stringify(S)), '洩漏：' + JSON.stringify(S));
      if (room.phase === 'vote') assert.equal(S.votes, undefined);
      if (room.phase === 'quest') assert.equal(S.cards, undefined);
    }) });
    t.game.stop();
  }
});
ok('隨機玩 600 局都能正常結束，勝負原因正確', () => {
  const why = {};
  for (let k = 0; k < 600; k++) {
    const n = 2 + rnd(10), t = table(n, { lady: rnd(2) }), g = run(t), won = g.quests.filter(q => q.ok).length, lost = g.quests.length - won;
    why[g.res.why] = (why[g.res.why] || 0) + 1;
    if (g.res.why === 'quests') assert.ok(lost === 3 && g.res.win === 'evil');
    if (g.res.why === 'rejects') assert.ok(g.tries === 5 && g.res.win === 'evil');
    if (g.res.why === 'merlin') assert.ok(won === 3 && g.res.win === 'evil' && g.roles[g.res.hit] === 'merlin');
    if (g.res.why === 'missed') assert.ok(won === 3 && g.res.win === 'good' && g.roles[g.res.hit] !== 'merlin');
    g.quests.forEach((q, r) => { assert.equal(q.team.length, A.TEAM[n][r]); assert.equal(!!q.ok, q.fails < (n >= 7 && r === 3 ? 2 : 1)); });
    g.hist.forEach(h => { assert.equal(!!h.ok, [...h.v].filter(x => x === '1').length * 2 > n - 1); assert.equal(h.v[h.l], '-'); assert.equal(h.v.split('-').length, 2); });
    if (g.lady) assert.equal(new Set(g.lady.held).size, g.lady.held.length);
    t.game.stop();
  }
  assert.ok(why.quests && why.merlin && why.missed, JSON.stringify(why));
});
ok('隊長不投票；平手算沒過；連續 5 次沒過邪惡方獲勝，隊長照順序輪', () => {
  const t = table(9); const leaders = [];
  const g = run(t, { vote: (i, g) => (i - g.leader + 9) % 9 <= 4, // 8 個人投，4 比 4
    each: ({ room }) => { if (room.phase === 'team') leaders.push(room.g.leader); } });
  assert.deepEqual([g.res.win, g.res.why, g.hist.length], ['evil', 'rejects', 5]);
  leaders.forEach((l, i) => { if (i) assert.equal(l, (leaders[i - 1] + 1) % 9); });
});
ok('10 人局第 4 次任務，1 張失敗仍算成功', () => {
  const t = table(10); let seen = 0;
  const bad = g => g.roles.flatMap((r, i) => A.SIDE[r] === 'evil' ? [i] : []), good = g => g.roles.flatMap((r, i) => A.SIDE[r] === 'good' ? [i] : []);
  const g = run(t, { vote: () => 1, stab: r => r.indexOf('merlin'), card: (i, g) => g.round === 3 || g.round === 0 ? 0 : 1, team: (g, k) => g.round === 0 || g.round === 3 ? [bad(g)[0], ...good(g).slice(0, k - 1)] : good(g).slice(0, k) });
  assert.deepEqual(g.quests.map(q => [q.fails, q.ok]), [[1, 0], [0, 1], [0, 1], [1, 1]]);
  assert.equal(g.res.why, 'merlin');
});
ok('湖中女神：第 2、3、4 次任務後使用，不能查拿過的人，結果只有查的人知道', () => {
  const t = table(10, { lady: 1 }), { ph, room } = t, used = []; let first;
  const good = g => g.roles.flatMap((r, i) => A.SIDE[r] === 'good' ? [i] : []), bad = g => g.roles.flatMap((r, i) => A.SIDE[r] === 'evil' ? [i] : []);
  run(t, { vote: () => 1, card: () => 0, team: (g, k) => (g.round % 2 ? good(g).slice(0, k) : [...bad(g).slice(0, 2), ...good(g).slice(0, k - 2)]), each: ({ room }) => {
    const g = room.g; if (room.phase === 'night') first = g.lady.h, assert.equal(first, (g.leader + 9) % 10);
    if (room.phase === 'lady') { used.push(g.quests.length); assert.throws(() => ph[g.lady.h].do('lady', { i: first }), /不能再查/); }
  } });
  assert.deepEqual(used, [2, 3, 4]);
  const L = room.g.lady.log; assert.equal(L[1].by, L[0].who);
  ph.forEach((p, i) => assert.equal(p.S.my.saw.length, L.filter(x => x.by === i).length));
});
ok('不能做的事都會被擋下來', () => {
  const t = table(10), { ph, room } = t;
  assert.throws(() => ph[1].do('start'), /房主/);
  ph[0].do('start'); assert.throws(() => ph[0].do('set', { k: 'size', v: 9 }), /不能改設定/);
  ph.forEach(p => p.do('ready')); const g = room.g, L = ph[g.leader], other = ph[(g.leader + 1) % 10];
  assert.throws(() => other.do('pick', { i: 0 }), /隊長/); assert.throws(() => L.do('propose'), /要選 3 人/);
  [0, 1, 2].forEach(i => L.do('pick', { i })); assert.throws(() => L.do('pick', { i: 3 }), /已經選滿/);
  L.do('propose'); assert.throws(() => L.do('vote', { v: 1 }), /隊長不投票/); assert.ok(!L.S.wait.includes(g.leader)); const o = (g.leader + 1) % 10; ph[o].do('vote', { v: 0 }); ph[o].do('vote', { v: 1 }); assert.equal(g.votes[o], 1); // 投完前可以改
  ph.forEach((p, i) => { if (i !== g.leader && i !== o) p.do('vote', { v: 1 }); }); assert.throws(() => ph[3].do('card', { v: 1 }), /不在這次任務/);
  const gd = [0, 1, 2].find(i => A.SIDE[g.roles[i]] === 'good'); if (gd !== undefined) assert.throws(() => ph[gd].do('card', { v: 0 }), /好人只能出成功/);
  assert.throws(() => t.game.handle({ a: 'vote', cid: cidOf(99), room: t.code, v: 1 }), /不在這個房間/);
});
ok('自己設定角色：可以關掉角色、調壞人人數，選太多會擋', () => {
  const t = table(8), { ph, room } = t;
  ph[0].do('set', { k: 'mordred', v: 1 }); assert.deepEqual(ph[0].S.plan.count, { merlin: 1, percival: 1, assassin: 1, morgana: 1, mordred: 1, loyal: 3, minion: 0 });
  ph[0].do('set', { k: 'oberon', v: 1 }); assert.match(ph[0].S.plan.err, /只有 3 個壞人/); assert.throws(() => ph[0].do('start'), /只有 3 個壞人/);
  ph[0].do('set', { k: 'percival', v: 0 }); ph[0].do('set', { k: 'morgana', v: 0 }); assert.equal(ph[0].S.plan.err, ''); assert.equal(ph[0].S.plan.count.loyal, 4);
  assert.throws(() => ph[0].do('set', { k: 'evil', v: 4 }), /1 到 3/);
  ph[0].do('set', { k: 'evil', v: 3 }); ph[0].do('start'); assert.ok(!room.g.roles.includes('morgana') && room.g.roles.includes('mordred'));
});
ok('斷線的人可以由房主處理，在線的人不能被跳過', () => {
  const t = table(10, {}, { blipMs: 1 }), { ph, room } = t; ph[0].do('start');
  assert.throws(() => ph[0].do('skip'), /還有在線上/); ph.forEach(p => p.do('ready'));
  const g = room.g; if (g.leader === 0) { g.leader = 1; } const l0 = g.leader; ph[l0].off(); const till = Date.now() + 5; while (Date.now() < till);
  ph[0].do('skip'); assert.equal(g.leader, (l0 + 1) % 10); assert.equal(g.tries, 0);
});
ok('刺殺階段壞人的聊天只有壞人看得到', () => {
  const t = table(10), { ph, room } = t; let done = false;
  run(t, { vote: () => 1, card: () => 1, each: ({ room }) => { if (room.phase !== 'stab' || done) return; done = true;
    const R = room.g.roles, e = R.indexOf('oberon'), gd = R.indexOf('loyal'); ph[e].do('chat', { t: '我猜是他' }); ph[gd].do('chat', { t: '才不是' });
    ph.forEach((p, i) => { const s = p.chat.map(m => m.t); assert.equal(s.includes('我猜是他'), A.SIDE[R[i]] === 'evil'); assert.ok(s.includes('才不是')); });
    const spy = phone(t.game, cidOf(gd), t.code); assert.ok(!spy.chat.some(m => m.t === '我猜是他'));
  } });
  assert.ok(done);
});
ok('主機重開後可以從手機帶回整局，備份解不開也看不到內容', () => {
  const t = table(11, { lady: 1 }), { ph, room } = t; let snap, at;
  run(t, { vote: (i, g) => g.tries === 4 || i < 4, card: () => rnd(2), each: ({ room }) => { if (room.phase === 'vote' && room.g.round >= 1 && room.g.leader) { ph[0].do('vote', { v: 1 }); snap = ph[4].S.snap; at = JSON.stringify(room.g); } } });
  assert.ok(ph[0].S.snap.length < 8000, '備份太大 ' + ph[0].S.snap.length);
  assert.ok(!Buffer.from(snap, 'base64').toString('latin1').includes('merlin'));
  const g2 = A.create({ key: 'test', sweepMs: 1e6 }); assert.equal(g2.handle({ a: 'look', cid: cidOf(4), room: t.code }).exists, false);
  assert.equal(g2.handle({ a: 'restore', cid: cidOf(4), room: t.code, b: snap }).ok, true);
  assert.equal(JSON.stringify(g2.rooms.get(t.code).g), at);
  assert.equal(phone(g2, cidOf(7), t.code).S.my.role, room.g.roles[7]);
  assert.equal(g2.handle({ a: 'restore', cid: cidOf(4), room: t.code, b: snap }).ok, false); // 不能倒帶
  assert.equal(A.create({ key: 'other', sweepMs: 1e6 }).handle({ a: 'restore', cid: cidOf(4), room: t.code, b: snap }).ok, false);
});
ok('換手機：同名加入要房主同意才能接回座位', () => {
  const t = table(5, {}, { blipMs: 1 }), { ph, room, game, code } = t; ph[0].do('start'); ph[3].off(); const till = Date.now() + 5; while (Date.now() < till);
  game.handle({ a: 'join', cid: cidOf(50), room: code, name: '人3' }); const p = phone(game, cidOf(50), code);
  assert.equal(p.S.me, -1); assert.equal(p.S.my, undefined); assert.equal(ph[0].S.claims.length, 1); assert.equal(ph[1].S.claims, undefined);
  ph[0].do('grant', { id: ph[0].S.claims[0].id }); assert.equal(p.S.me, 3); assert.equal(p.S.my.role, room.g.roles[3]);
});
ok('離開、換房主、旁觀、再來一局', () => {
  const t = table(6), { ph, room, game, code } = t;
  game.handle({ a: 'join', cid: cidOf(60), room: code, name: '觀眾' }); const s = phone(game, cidOf(60), code); assert.equal(s.S.me, -1);
  run(t); assert.equal(s.S.roles.length, 6); ph[0].do('leave'); assert.notEqual(room.host, cidOf(0));
  ph.find(p => p.cid === room.host).do('again'); assert.equal(room.ps.length, 5); s.do('sit'); assert.equal(room.ps.length, 6); assert.equal(s.S.me, 5);
});
ok('人數很少時，好人角色選太多也會擋', () => {
  const t = table(2), { ph } = t; ph[0].do('set', { k: 'percival', v: 1 }); assert.match(ph[0].S.plan.err, /只有 1 個好人/); assert.throws(() => ph[0].do('start'), /好人/);
});
ok('電腦玩家：能補滿、能踢、不能當房主，真人離開就關房間', () => {
  const t = table(2), { ph, room, game } = t; ph[0].do('set', { k: 'size', v: 10 }); ph[0].do('bot'); assert.equal(room.ps.length, 3); ph[0].do('bot', { all: 1 }); assert.equal(room.ps.length, 10);
  assert.equal(new Set(room.ps.map(p => p.name)).size, 10); assert.equal(ph[0].S.ps[5].bot, true); assert.throws(() => ph[0].do('bot'), /滿了/); assert.throws(() => ph[0].do('host', { i: 4 }), /電腦不能/);
  ph[0].do('kick', { i: 9 }); assert.equal(room.ps.length, 9); ph[0].do('leave'); assert.equal(room.host, cidOf(1)); ph[1].do('leave'); assert.equal(game.rooms.size, 0);
});
ok('電腦的決定都合法，好人勝率合理（各人數共 3000 局）', () => {
  const win = { good: 0, evil: 0 }, why = {};
  for (let k = 0; k < 3000; k++) {
    const n = 5 + rnd(7), p = A.plan(n, { auto: true }), roles = []; for (const r in p.count) for (let i = 0; i < p.count[r]; i++) roles.push(r); roles.sort(() => Math.random() - .5);
    const g = { n, roles, seeOb: true, pub: k % 2 === 0, leader: rnd(n), round: 0, tries: 0, team: [], quests: [], hist: [], lady: null }; let res = '';
    while (!res) {
      g.team = A.botTeam(g, g.leader); assert.equal(new Set(g.team).size, A.TEAM[n][g.round]);
      const v = roles.map((_, i) => (i === g.leader ? '-' : A.botVote(g, i))); v.forEach(x => assert.ok(x === 0 || x === 1 || x === '-')); const pass = v.filter(x => x === 1).length * 2 > n - 1; g.hist.push({ l: g.leader, team: g.team, v: v.join('') });
      if (pass) { const c = g.team.map(i => { const x = A.botCard(g, i); assert.ok(x === 1 || A.SIDE[roles[i]] === 'evil'); return x; }), fails = c.filter(x => !x).length; g.quests.push({ team: g.team, fails, ok: fails < (A.twoFails(n, g.round) ? 2 : 1) ? 1 : 0 }); g.round++; g.tries = 0; } else if (++g.tries >= 5) res = 'rejects';
      g.leader = (g.leader + 1) % n; const w = g.quests.filter(q => q.ok).length; if (w === 3) { const t = A.botStab(g); assert.equal(A.SIDE[roles[t]], 'good'); res = roles[t] === 'merlin' ? 'merlin' : 'missed'; } else if (g.quests.length - w === 3) res = 'quests';
    }
    win[res === 'missed' ? 'good' : 'evil']++; why[res] = (why[res] || 0) + 1;
  }
  console.log('    好人勝率 ' + Math.round(win.good / 30) + '%', why); assert.ok(win.good > 450 && win.good < 2100);
});
ok('電腦當隊長選到一半，主機重開後會接著選完', () => {
  const t = table(2, {}, { botSpeed: 1e-3 }), { ph, room } = t; ph[0].do('set', { k: 'size', v: 10 }); ph[0].do('bot', { all: 1 }); ph[0].do('start'); const g = room.g;
  g.leader = 5; room.phase = 'team'; g.team = [0, 1]; ph[1].do('chat', { t: 'x' }); ph[0].do('host', { i: 0 }); const b = ph[0].S.snap; t.game.stop();
  for (const full of [false, true]) {
    const g2 = A.create({ key: 'test', sweepMs: 1e6, botSpeed: 1e-3 }); g2.handle({ a: 'restore', cid: cidOf(0), room: t.code, b }); const r2 = g2.rooms.get(t.code); if (full) r2.g.team = [0, 1, 2];
    phone(g2, cidOf(0), t.code); later.push(() => { assert.equal(r2.g.hist.length + (r2.phase === 'vote' ? 1 : 0) > 0, true); g2.stop(); });
  }
});
ok('投票紀錄：預設隱藏，房主打開才送出，結束後公開', () => {
  const a = table(5), g = run(a, { vote: (i, g) => g.tries > 0 }); assert.equal(a.ph[1].S.hist.length, g.hist.length); assert.equal(a.ph[1].S.log, true);
  const b = table(5, { log: 1 }); let most = 0; run(b, { vote: (i, g) => g.tries > 0, each: ({ ph }) => { most = Math.max(most, ph[1].S.hist.length); } }); assert.ok(most > 2); assert.ok(b.ph[1].S.hist.every(h => h.v));
  const c = table(5); let seen = 0; run(c, { vote: (i, g) => i % 2, each: ({ ph, room }) => { if (room.phase === 'over') return; ph.forEach(p => p.S.hist.forEach(h => { seen++; assert.equal(h.v, undefined); })); } }); assert.ok(seen); // 投完當下也只有票數
});
{ // 按下入座到接上連線之間，伺服器清理離線的人時不能把他踢掉
  const g = A.create({ key: 'test', sweepMs: 20 }), code = g.handle({ a: 'create', cid: cidOf(0), name: '主' }).code; phone(g, cidOf(0), code);
  g.handle({ a: 'join', cid: cidOf(1), room: code, name: '慢' }); g.handle({ a: 'set', cid: cidOf(0), room: code, k: 'size', v: 2 }); g.handle({ a: 'join', cid: cidOf(2), room: code, name: '觀眾' });
  later.push(() => { const p = phone(g, cidOf(1), code), q = phone(g, cidOf(2), code); assert.equal(p.status, 200); assert.equal(p.S.me, 1); assert.equal(q.status, 200); g.stop(); count++; console.log('  ✓ 網路慢的人入座後不會被踢掉'); });
}
{
  const t = table(5, {}, { nightMs: 60 }); t.ph[0].do('start'); assert.equal(t.room.phase, 'night'); assert.ok(t.ph[0].S.left > 0 && t.ph[0].S.left <= 60);
  later.push(() => { assert.equal(t.room.phase, 'team'); count++; console.log('  ✓ 看身分倒數到了就自動開始'); });
}
// 語音：開一個真的伺服器，用真的 WebSocket 連
if (typeof WebSocket !== 'undefined') {
  const t = table(10, {}, { nightMs: 1e6 }), { game, code, ph, room } = t; let boxes = [];
  const srv = require('http').createServer().on('upgrade', (q, s, h) => { const u = new URL(q.url, 'http://x'); game.voice(q, s, h, u.searchParams.get('cid'), u.searchParams.get('room')); }).listen(0, async () => {
    const open = cid => new Promise(r => { const w = new WebSocket(`ws://127.0.0.1:${srv.address().port}/?cid=${cid}&room=${code}`), box = { w, got: [] }; w.binaryType = 'arraybuffer'; w.onmessage = e => box.got.push([...new Uint8Array(e.data)]); w.onopen = () => r(box); w.onerror = () => r(null); });
    const nap = ms => new Promise(r => setTimeout(r, ms)), frame = b => new Uint8Array(324).fill(b);
    game.handle({ a: 'join', cid: cidOf(70), room: code, name: '觀眾' }); phone(game, cidOf(70), code);
    boxes = await Promise.all([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 70].map(i => open(cidOf(i)))); const clear = () => boxes.forEach(b => { b.got = []; });
    assert.equal(await open(cidOf(99)), null); // 不在房間裡的人連不上
    boxes[2].w.send(frame(7)); boxes[2].w.send('off'); await nap(60);
    boxes.forEach((b, i) => { if (i === 2) return assert.equal(b.got.length, 0); assert.equal(b.got.length, 2); assert.deepEqual(b.got[0].slice(0, 3), [1, room.ps[2].sh, 7]); assert.equal(b.got[0].length, 326); assert.deepEqual(b.got[1], [0, room.ps[2].sh]); });
    clear(); boxes[10].w.send(frame(9)); boxes[1].w.send(new Uint8Array(50)); await nap(60); assert.ok(boxes.every(b => !b.got.length)); // 旁觀的人不能講、格式不對不轉
    for (const i of [0, 1, 2, 3, 4]) { boxes[i].w.send(frame(i)); await nap(15); } await nap(40); assert.deepEqual(boxes[4].got.pop(), [3]); assert.equal(boxes[9].got.length, 4); [0, 1, 2, 3].forEach(i => boxes[i].w.send('off')); await nap(40);
    ph[0].do('start'); room.phase = 'stab'; const R = room.g.roles, e = R.indexOf('oberon'), g = R.indexOf('loyal'); clear();
    boxes[e].w.send(frame(5)); await nap(60); boxes.forEach((b, i) => assert.equal(b.got.length, i !== e && A.SIDE[R[i]] === 'evil' ? 1 : 0)); // 壞人的聲音只給壞人
    clear(); boxes[g].w.send(frame(6)); await nap(60); boxes.forEach((b, i) => assert.equal(b.got.length, i === g ? 0 : 1));
    const z = [0, 1, 2, 3].find(i => i !== e && i !== g); boxes[z].w.send(new Uint8Array(3000)); await nap(60); assert.equal(room.voice.has(cidOf(z)), false); // 太大的封包直接斷線（挑一個後面用不到的人）
    clear(); boxes[g].w.close(); await nap(60); assert.equal(room.voice.has(cidOf(g)), false); assert.ok(boxes[e].got.some(x => x[0] === 0)); // 斷線等於講完
    count++; console.log('  ✓ 語音：同房間聽得到、觀眾不能講、最多 4 人同時講、刺殺時壞人的聲音只給壞人'); srv.done = true;
  });
  later.push(() => assert.ok(srv.done, '語音測試沒跑完'));
}
// 自拍頭像
const jpg = (w = 240, h = 276, n = 9000, app = 0xe0) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, app, 0, 16, 74, 70, 73, 70, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xc0, 0, 17, 8, h >> 8, h & 255, w >> 8, w & 255, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1, 0xff, 0xda, 0, 12]), Buffer.alloc(n, 7), Buffer.from([0xff, 0xd9])]);
const getFace = (game, id) => { const r = {}; game.face({ writeHead: (s, h) => { r.s = s; r.h = h; }, end: b => { r.b = b; } }, id); return r; };
ok('自拍：只有同桌的人拿得到，離開就刪，不進備份', () => {
  const t = table(10), { ph, room, game, code } = t, b = jpg().toString('base64');
  ph[1].do('face', { b }); const id = ph[0].S.ps[1].f; assert.ok(/^[0-9a-f]{24}$/.test(id)); assert.equal(ph[0].S.ps[0].f, undefined);
  const r = getFace(game, id); assert.equal(r.s, 200); assert.equal(r.h['Content-Type'], 'image/jpeg'); assert.ok(r.h['Cache-Control'].includes('no-store')); assert.equal(r.b.length, jpg().length);
  assert.equal(getFace(game, 'x').s, 404);
  game.handle({ a: 'join', cid: cidOf(50), room: code, name: '觀眾' }); const w = phone(game, cidOf(50), code); assert.ok(w.S.ps.every(p => !p.f)); assert.throws(() => w.do('face', { b }), /入座/); // 旁觀的人看不到、也不能放
  assert.throws(() => game.handle({ a: 'face', cid: cidOf(77), room: code, b }), /不在這個房間/);
  ph[0].do('start'); ph[0].do('ready'); assert.ok(ph[0].S.snap.length < 9000 && !JSON.stringify(room.ps).includes('face'));
  const g2 = A.create({ key: 'test', sweepMs: 1e6 }); g2.handle({ a: 'restore', cid: cidOf(0), room: code, b: ph[0].S.snap }); const p2 = phone(g2, cidOf(0), code); assert.ok(p2.S.ps.every(p => !p.f)); // 主機重開後，要等手機重新送
  ph[1].do('leave'); assert.equal(ph[0].S.ps[1].f, undefined); assert.equal(getFace(game, id).s, 404); // 遊戲中離開也刪
  ph[2].do('face', { b }); const id2 = ph[0].S.ps[2].f; ph[2].do('face', { b: '' }); assert.equal(ph[0].S.ps[2].f, undefined); assert.equal(getFace(game, id2).s, 404);
});
ok('自拍：被請出去、關房都會刪；格式不對、太大、太快都不收', () => {
  const { ph, game } = table(3), b = jpg().toString('base64');
  for (const x of [jpg(4000, 4000), jpg(240, 276, 31000), Buffer.from('<svg onload=alert(1)>'.repeat(20)), jpg().subarray(0, 5000)]) { assert.throws(() => ph[2].do('face', { b: x.toString('base64') }), /重拍/); game.rooms.values().next().value.conns.get(cidOf(2)).faceAt = 0; }
  ph[2].do('face', { b }); const id = ph[0].S.ps[2].f; assert.throws(() => ph[2].do('face', { b }), /等一下/); ph[0].do('kick', { i: 2 }); assert.equal(getFace(game, id).s, 404);
  ph[1].do('face', { b }); const id1 = ph[0].S.ps[1].f; ph[0].do('leave'); ph[1].do('leave'); assert.equal(game.rooms.size, 0); assert.equal(getFace(game, id1).s, 404);
});
ok('自拍：iPhone 的照片（帶 EXIF、Photoshop 資訊、表格順序不同）收得下，而且那些資訊會拿掉', () => {
  const { ph, game } = table(3), a = jpg(), seg = (m, s) => Buffer.concat([Buffer.from([0xff, m, (s.length + 2) >> 8, (s.length + 2) & 255]), Buffer.from(s, 'latin1')]);
  const x = Buffer.concat([a.subarray(0, 20), seg(0xe1, 'Exif\0\0GPS-secret'), seg(0xed, 'Photoshop 3.0'), seg(0xe2, 'ICC_PROFILE'), a.subarray(20)]);
  const id = ph[1].do('face', { b: x.toString('base64') }).id; assert.equal(ph[0].S.ps[1].f, id); assert.deepEqual(getFace(game, id).b, a);
});
ok('等待室：同名的人離線時可以直接接回位子和房主，在線上時不行', () => {
  const { ph, room, game, code } = table(3), c0 = room.conns.get(cidOf(0)); ph[0].do('set', { k: 'size', v: 4 }); assert.throws(() => game.handle({ a: 'join', cid: cidOf(60), room: code, name: room.ps[0].name }), /換了瀏覽器/);
  const sh = room.ps[0].sh; c0.res.clear(); c0.offAt = 0; game.handle({ a: 'join', cid: cidOf(60), room: code, name: room.ps[0].name });
  assert.equal(room.ps.length, 3); assert.equal(room.ps[0].cid, cidOf(60)); assert.equal(room.ps[0].sh, sh); assert.equal(room.host, cidOf(60)); assert.ok(!room.conns.has(cidOf(0)));
});
ok('遊戲中按了離開：首頁列表看得到自己的位子，別人看不到沒人在的房間', () => {
  const { ph, game, code } = table(3); ph[0].do('start'); for (const p of ph) p.do('leave');
  const l = game.handle({ a: 'list', cid: cidOf(1) }).rooms; assert.equal(l[0].code, code); assert.ok(l[0].mine); assert.equal(game.handle({ a: 'list', cid: cidOf(70) }).rooms.length, 0);
  assert.equal(game.handle({ a: 'join', cid: cidOf(1), room: code }).code, code); const p = phone(game, cidOf(1), code); assert.equal(p.S.me, 1); assert.ok(p.S.my.role);
});
ok('遊戲中換瀏覽器：原本那頁剛關掉就進來，幾秒後房主一樣會收到詢問，接回後身分不變', () => {
  const { ph, room, game, code } = table(5); ph[0].do('start'); const role = room.g.roles[2], c = room.conns.get(cidOf(2)); c.res.clear(); c.offAt = Date.now();
  game.handle({ a: 'join', cid: cidOf(61), room: code, name: room.ps[2].name }); const q = phone(game, cidOf(61), code); assert.equal(q.S.me, -1); assert.equal(ph[0].S.claims.length, 0);
  c.offAt = Date.now() - 9000; ph[0].do('ready'); assert.equal(ph[0].S.claims.length, 1); ph[0].do('grant', { id: ph[0].S.claims[0].id }); assert.equal(q.S.me, 2); assert.equal(q.S.my.role, role); assert.equal(ph[0].S.ps.length, 5);
});
// 投票限時、有人離線
const flow = (o, f) => { const t = table(10, {}, Object.assign({ nightMs: 1e6, blipMs: 1 }, o)); t.ph[0].do('start'); t.ph.forEach(p => p.do('ready')); t.room.g.leader = 0; return f(t); };
const nominate = t => { const L = t.ph[t.room.g.leader]; [1, 2, 3].forEach(i => L.do('pick', { i })); L.do('propose'); };
const check = (name, f) => later.push(() => { f(); count++; console.log('  ✓ ' + name); });
flow({ voteMs: 80 }, t => {
  nominate(t); assert.ok(t.ph[1].S.left > 0 && t.ph[1].S.left <= 80 && t.ph[1].S.of === 80); [1, 2, 3].forEach(i => t.ph[i].do('vote', { v: 1 })); [4, 5].forEach(i => t.ph[i].do('vote', { v: 0 }));
  check('投票時間到：沒投的算棄權，3 比 2 通過', () => { const h = t.room.g.hist[0]; assert.equal(h.v, '-11100....'); assert.equal(h.ok, 1); assert.equal(t.room.phase, 'quest'); assert.deepEqual([t.ph[8].S.hist[0].y, t.ph[8].S.hist[0].n, t.ph[8].S.hist[0].q], [3, 2, 4]); });
});
flow({ voteMs: 80 }, t => { nominate(t); [1, 2].forEach(i => t.ph[i].do('vote', { v: 1 })); [4, 5].forEach(i => t.ph[i].do('vote', { v: 0 })); check('投票時間到：平手不通過，換下一位隊長', () => { assert.equal(t.room.g.hist[0].ok, 0); assert.equal(t.room.g.leader, 1); assert.equal(t.room.g.tries, 1); assert.equal(t.room.phase, 'team'); }); });
flow({ voteMs: 80 }, t => { nominate(t); t.ph.forEach(p => p.off()); check('真人都離線時不會自己一直倒數到輸', () => { assert.equal(t.room.phase, 'vote'); assert.equal(t.room.g.hist.length, 0); const p = phone(t.game, cidOf(3), t.code); assert.ok(p.S.left > 0); assert.ok(t.room.clock); }); });
flow({ offMs: 60, sweepMs: 20 }, t => { t.ph[0].off(); check('隊長斷線太久，自動換下一位', () => { assert.equal(t.room.g.leader, 1); assert.equal(t.room.g.tries, 0); assert.equal(t.room.phase, 'team'); }); });
flow({ offMs: 1e6, sweepMs: 20 }, t => { t.ph[0].do('leave'); t.room.rev -= 5000; check('隊長按離開，馬上換人；其他人在線上不會被跳過', () => assert.equal(t.room.g.leader, 1)); });
flow({ offMs: 60, sweepMs: 20, voteMs: 1e6 }, t => {
  nominate(t); t.ph.forEach((p, i) => { if (i) p.do('vote', { v: 1 }); }); t.ph[1].do('card', { v: 1 }); t.ph[2].do('card', { v: 1 }); t.ph[3].off();
  check('出任務的人斷線太久，算出成功', () => { assert.equal(t.room.g.quests.length, 1); assert.equal(t.room.g.quests[0].fails, 0); });
});
flow({ offMs: 60, sweepMs: 20 }, t => { const R = t.room.g.roles; t.room.phase = 'stab'; t.ph.forEach((p, i) => { if (A.SIDE[R[i]] === 'evil') p.off(); }); check('壞人全部離線時，刺殺也會有結果', () => { assert.equal(t.room.phase, 'over'); assert.equal(A.SIDE[R[t.room.g.res.hit]], 'good'); }); });
process.on('unhandledRejection', e => { console.error(e); process.exit(1); });
setTimeout(() => {
later.forEach(f => f());
console.log('\n' + count + ' 項全部通過');
process.exit(0); // 假手機的連線不會自己關掉
}, 1500);
