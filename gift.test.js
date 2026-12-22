// 執行：node gift.test.js
const assert = require('assert');
const { create, drawFor, NAMES, sha } = require('./gift.js');
let n = 0;
const test = async (name, fn) => { try { await fn(); console.log('PASS ' + ++n + '. ' + name); } catch (e) { console.log('FAIL ' + name + '\n', e); process.exitCode = 1; } };
const wait = ms => new Promise(r => setTimeout(r, ms));
const TOKEN = 'testtoken', cidOf = k => 'c'.repeat(16) + String(k).padStart(3, '0');

function room(opt) { // 開一個伺服器，附上假手機
  const g = create(Object.assign({ hostHash: sha(TOKEN), spinMs: 15, holdMs: 10, settleMs: 0, blipMs: 30, sweepMs: 20, key: 'k' }, opt));
  const phones = {};
  g.phone = k => {
    const cid = cidOf(k), closers = [];
    const p = phones[k] = { cid, msgs: [], get s() { return this.msgs[this.msgs.length - 1]; } };
    const res = { writeHead(c) { p.code = c; }, write(t) { if (t.startsWith('data: ')) p.msgs.push(JSON.parse(t.slice(6))); }, end() {} };
    g.connect({ on: (e, f) => closers.push(f) }, res, cid);
    p.do = (a, b) => g.handle(Object.assign({ cid, a }, b));
    p.host = (a, b) => g.handle(Object.assign({ cid, a, token: TOKEN }, b));
    p.close = () => closers.forEach(f => f());
    return p;
  };
  g.end = () => { g.stop(); Object.values(phones).forEach(p => p.close()); };
  return g;
}
const legal = (draws, size) => {
  assert.equal(draws.length, size);
  assert.equal(new Set(draws.map(d => d[0])).size, size, '有人抽了兩次');
  assert.equal(new Set(draws.map(d => d[1])).size, size, '有名字被抽到兩次');
  assert(draws.every(d => d[0] !== d[1]), '有人抽到自己');
};
const shuffled = a => a.map(x => [Math.random(), x]).sort((p, q) => p[0] - q[0]).map(x => x[1]);

(async () => {
  await test('名單剛好 15 人，沒有重複', () => { assert.equal(NAMES.length, 15); assert.equal(new Set(NAMES).size, 15); });

  await test('整場抽 3 萬次、每次順序都打亂：不重複、不抽到自己、不會卡在最後一個人', () => {
    const all = NAMES.map((_, i) => i);
    for (let t = 0; t < 30000; t++) { const d = []; for (const w of shuffled(all)) d.push([w, drawFor(w, all, d)]); legal(d, 15); }
  });

  await test('2、3、4 人也不會卡住', () => {
    for (const k of [2, 3, 4]) { const all = [...Array(k).keys()]; for (let t = 0; t < 5000; t++) { const d = []; for (const w of shuffled(all)) d.push([w, drawFor(w, all, d)]); legal(d, k); } }
  });

  await test('公平：先抽後抽都一樣，每個名字的機率都是 1/14', () => {
    const all = NAMES.map((_, i) => i), T = 42000, first = Array(15).fill(0), lastP = Array(15).fill(0);
    for (let t = 0; t < T; t++) { const d = []; for (const w of all) d.push([w, drawFor(w, all, d)]); first[d[0][1]]++; lastP[d[14][1]]++; }
    assert.equal(first[0], 0); assert.equal(lastP[14], 0);
    const e = T / 14, chi = (a, skip) => a.reduce((s, x, i) => i === skip ? s : s + (x - e) ** 2 / e, 0);
    assert(chi(first, 0) < 40, '第一個抽的不公平 ' + chi(first, 0)); assert(chi(lastP, 14) < 40, '最後抽的不公平 ' + chi(lastP, 14));
  });

  await test('15 人到齊自動開始，搶著按也只會一個一個抽，全部抽完不重複', async () => {
    const g = room(), ps = NAMES.map((_, i) => g.phone(i));
    ps.forEach((p, i) => { assert.equal(g.state().open, false); p.do('claim', { i }); });
    assert.equal(g.state().open, true);
    let guard = 0;
    while (g.state().draws.length < 15 && guard++ < 200) {
      const before = g.state().draws.length; let ok = 0;
      for (const p of shuffled(ps)) { try { p.do('draw'); ok++; } catch (e) { assert(/正在抽|已經抽過/.test(e.message), e.message); } }
      assert(ok <= 1, '同一時間有兩個人在抽'); assert(g.state().draws.length - before === ok);
      await wait(12);
    }
    legal(g.state().draws, 15);
    await wait(40);
    ps.forEach(p => assert.deepEqual(p.s.draws, g.state().draws, '有手機看到的結果不一樣'));
    assert.throws(() => ps[0].do('draw'), /已經抽過/);
    g.end();
  });

  await test('少一個人就不能抽；主持人可以先開始；沒有主持人連結的人不行', async () => {
    const g = room(), ps = NAMES.slice(0, 14).map((_, i) => { const p = g.phone(i); p.do('claim', { i }); return p; });
    assert.throws(() => ps[0].do('draw'), /還沒開始/);
    assert.throws(() => ps[0].do('start'), /只有主持人/);
    assert.throws(() => ps[0].do('reset', { token: 'x' }), /只有主持人/);
    ps[3].host('start'); ps[0].do('draw'); await wait(30);
    ps[3].host('drawFor', { i: 14 });
    assert.equal(g.state().draws[1][0], 14);
    g.end();
  });

  await test('名字不能被別人搶走；離線後可以換手機接回來', async () => {
    const g = room(), a = g.phone(1), b = g.phone(2);
    a.do('claim', { i: 5 });
    assert.throws(() => b.do('claim', { i: 5 }), /另一支手機/);
    a.close(); await wait(5);
    assert.equal(b.s.on[5], true, '短暫斷線不該馬上變離線');
    b.do('claim', { i: 5 }); assert.equal(b.s.me, 5);
    b.do('claim', { i: 6 }); assert.equal(b.s.me, 6); assert.equal(b.s.taken[5], false);
    g.end();
  });

  await test('不參加的人不會抽、也不會被抽到；開始抽之後不能再改', async () => {
    const g = room(), h = g.phone(0);
    h.host('out', { i: 13, on: true }); h.host('out', { i: 14, on: true }); h.host('start');
    for (let i = 0; i < 13; i++) { h.host('drawFor', { i }); await wait(28); }
    legal(g.state().draws, 13);
    assert(g.state().draws.every(d => d[1] < 13));
    assert.throws(() => h.host('drawFor', { i: 13 }), /不參加/);
    assert.throws(() => h.host('out', { i: 13, on: false }), /已經開始抽/);
    g.end();
  });

  await test('伺服器中途重開：手機把進度帶回來，接著抽完還是不重複', async () => {
    const g1 = room(), h1 = g1.phone(0); h1.host('start');
    let early;
    for (let i = 0; i < 9; i++) { h1.host('drawFor', { i }); if (i === 3) early = h1.s.snap; await wait(28); }
    const snap = h1.s.snap, done = g1.state().draws; g1.end();
    const g2 = room(), h2 = g2.phone(0), p2 = g2.phone(1);
    assert.equal(g2.state().draws.length, 0);
    assert.equal(p2.do('restore', early).ok, true); assert.equal(g2.state().draws.length, 4);
    assert.equal(h2.do('restore', snap).ok, true); assert.deepEqual(g2.state().draws, done);
    assert.equal(p2.do('restore', early).ok, false, '舊進度不能蓋掉新進度');
    for (let i = 9; i < 15; i++) { h2.host('drawFor', { i }); await wait(28); }
    legal(g2.state().draws, 15); assert.deepEqual(g2.state().draws.slice(0, 9), done);
    g2.end();
  });

  await test('竄改過的進度不會被接受', async () => {
    const g = room(), h = g.phone(0); h.host('start'); h.host('drawFor', { i: 0 });
    const s = h.s.snap, x = JSON.parse(s.d); g.end();
    x.rev += 1000; x.draws = [[0, 5]];
    const g2 = room(), p = g2.phone(0);
    assert.equal(p.do('restore', { d: JSON.stringify(x), s: s.s }).ok, false);
    assert.equal(p.do('restore', { d: s.d, s: 'abc' }).ok, false);
    assert.equal(p.do('restore', {}).ok, false);
    g2.end();
  });

  await test('全部重來之後結果清空，舊手機的進度也蓋不回來', async () => {
    const g = room(), h = g.phone(0); h.host('start'); h.host('drawFor', { i: 2 });
    const s = h.s.snap; h.host('reset');
    assert.equal(g.state().draws.length, 0); assert.equal(h.s.spin, null);
    assert.equal(h.do('restore', s).ok, false);
    g.end();
  });

  console.log(process.exitCode ? '\n有測試沒過' : '\n全部 ' + n + ' 項通過');
})();
