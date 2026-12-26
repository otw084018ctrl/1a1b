'use strict';
const $ = id => document.getElementById(id);
const show = (id, on) => $(id).classList.toggle('hide', !on);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
// 內容沒變就不重畫。手指正按著的那一塊也先不換，等放開再更新，不然按到一半按鈕被換掉，那一下就沒反應
let finger = null; const later = new Map();
function setHTML(el, h) {
  if (finger && el.contains(finger) && el.__h) { if (el.__h === h) later.delete(el); else later.set(el, h); return false; }
  later.delete(el); if (el.__h === h) return false;
  el.innerHTML = h; el.__h = h; return true;
}
document.addEventListener('pointerdown', e => { finger = e.target; }, true);
const lifted = () => setTimeout(() => { finger = null; for (const [el, h] of [...later]) setHTML(el, h); }, 50);
for (const t of ['pointerup', 'pointercancel', 'touchend', 'touchcancel']) document.addEventListener(t, e => { if (!e.touches || !e.touches.length) lifted(); }, true);
addEventListener('blur', lifted);
const LS = {
  get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} },
  del: k => { try { localStorage.removeItem(k); } catch (e) {} },
};
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const anim = (el, kf, o) => (calm || !el || !el.animate ? null : el.animate(kf, Object.assign({ duration: 300, easing: 'cubic-bezier(.2,.8,.2,1)' }, o)));
const CN = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];

// ---------- 角色 ----------
const R = {
  merlin: { n: '梅林', s: 'good', short: '知道誰是壞人，但不能被刺客認出來', lore: '亞瑟王的導師，能預見未來的魔法師。傳說他連自己的結局都預見了，還是沒能躲過。' },
  percival: { n: '派西維爾', s: 'good', short: '看得到梅林和莫甘娜，但分不清楚', d: '你會看到兩個人，一個是梅林，一個是莫甘娜。想辦法分辨，並且幫梅林引開刺客。', lore: '在森林裡長大的騎士，不懂宮廷規矩，後來卻踏上尋找聖杯的旅程。' },
  loyal: { n: '亞瑟的忠臣', t: '忠臣', s: 'good', short: '沒有特殊能力', d: '你沒有特殊能力。靠發言、投票紀錄和任務結果，找出誰在說謊。', lore: '在圓桌旁宣誓效忠亞瑟的騎士。' },
  assassin: { n: '刺客', s: 'evil', short: '好人三次成功後，可以刺殺梅林翻盤', d: '好人完成三次任務後，由你指認梅林。刺中了，邪惡方就反敗為勝。', lore: '傳說裡沒有這號人物，是桌遊加進來的。' },
  morgana: { n: '莫甘娜', s: 'evil', short: '在派西維爾眼中，她和梅林一模一樣', d: '派西維爾會同時看到你和梅林，分不出誰是誰。讓他相信你才是梅林。', lore: '亞瑟同母異父的姊姊，也是強大的女巫。有些故事說，她的魔法就是梅林教的。' },
  mordred: { n: '莫德雷德', s: 'evil', short: '梅林看不到他', d: '梅林不知道你是壞人。好好利用這份信任。', lore: '亞瑟的兒子，也是圓桌騎士。他起兵奪位，在最後一戰和亞瑟兩敗俱傷。' },
  oberon: { n: '奧伯倫', s: 'evil', short: '不知道同伴是誰，同伴也不知道他', d: '你不知道其他壞人是誰，他們也不知道你。一個人想辦法搞破壞。', lore: '妖精王。中世紀的法國史詩說他是摩根勒菲和凱撒的兒子，在亞瑟的故事裡算半個外人。' },
  minion: { n: '莫德雷德的爪牙', t: '爪牙', s: 'evil', short: '沒有特殊能力的壞人', d: '你沒有特殊能力，但你知道同伴是誰。混進任務，讓它失敗。', lore: '跟著莫德雷德起兵的人。' },
};
const ORDER = Object.keys(R);
const sideName = s => (s === 'good' ? '正義方' : '邪惡方');
const tag = r => R[r].t || R[r].n;
const has = r => S.plan.count[r] > 0;
// 梅林看不到誰，跟著房主的設定走
function blind(set, count) { const x = []; if (count.mordred) x.push('莫德雷德'); if (count.oberon && !set.seeOberon) x.push('奧伯倫'); return x; }

// ---------- 算好的 3D 圖 ----------
const A = n => '/avalon/a/' + n + '.webp?v=1';
const pic = (n, c) => `<img src="${A(n)}" alt="" draggable="false"${c ? ` class="${c}"` : ''}>`;
const use = id => `<svg aria-hidden="true"><use href="#${id}"/></svg>`;
const shot = (u, c) => `<img src="${u}" alt="" draggable="false"${c ? ` class="${c}"` : ''}>`;
const shield = (k, n) => { const u = Face.of(k, n); return u ? shot(u) : pic('s' + k); }; // 有自拍就用自拍，沒有就用盾牌
const emblem = (r, kind) => `<div class="em">${pic((kind === 'none' || r === 'lady' ? 'n-' : 'p-') + r)}</div>`;
// 先把會用到的圖抓下來，翻牌、亮身分時才不會閃
const hold = []; setTimeout(() => ['t-yes', 't-no', 't-back', 'crown', 'mic', 'b-sword', 'c-back', 'c-ok', 'c-no', 'c-id', 'c-good', 'c-evil', ...ORDER.flatMap(r => ['n-' + r, 'p-' + r]), 'n-lady', 'frame', 'cam', ...Array(11).keys()].forEach(n => { const im = new Image(); im.src = A(typeof n === 'number' ? 's' + n : n); hold.push(im); }), 600);

// ---------- 圓桌 ----------
const SEAT = .925; // 盾牌擺在桌緣的銅框上
class Table {
  constructor(el) { this.el = el; this.key = ''; this.lift = 0; this.crownAt = null; this.raf = 0; new ResizeObserver(() => { if (this.m) this.update(this.m); }).observe(el); }
  ang(i) { return Math.PI / 2 + ((i - this.rot + this.n) % this.n) * 2 * Math.PI / this.n; } // 自己在最下面，順時針排
  pt(a, f) { return [this.cx + Math.cos(a) * this.R * f, this.cy + Math.sin(a) * this.R * f]; } // f：離圓心多遠，1 是圖片邊緣
  sector(a1, a2, f1, f2) {
    const p = (a, f) => this.pt(a, f).map(x => x.toFixed(1)).join(' '), arc = (f, s) => `A${(this.R * f).toFixed(1)} ${(this.R * f).toFixed(1)} 0 0 ${s} `;
    return `M${p(a1, f1)}L${p(a1, f2)}${arc(f2, 1)}${p(a2, f2)}L${p(a2, f1)}${arc(f1, 0)}${p(a1, f1)}Z`;
  }
  build(W, H, m) {
    this.n = m.seats.length; this.rot = m.rot; this.sm = H < 320 && !m.big; this.el.classList.toggle('sm', this.sm); // 矮的手機：盾牌、籌碼、字都縮一號
    this.R = Math.max(100, Math.min(W / 2 - 36, H / 2 - (this.sm ? 44 : 55), 176) / SEAT); this.cx = W / 2; this.cy = H / 2 - 2;
    const { cx, cy, R, n } = this, half = Math.PI / n, leaf = 'leaf-' + this.el.id; // 每個半徑都對著桌子圖上的銅圈
    let s = `<defs><radialGradient id="${leaf}" gradientUnits="userSpaceOnUse" cx="${cx}" cy="${cy}" r="${R * .9}"><stop offset=".62" stop-color="#ffe39c" stop-opacity=".95"/><stop offset="1" stop-color="#d9922c" stop-opacity=".78"/></radialGradient></defs>`;
    for (let i = 0; i < n; i++) { const a = this.ang(i), d = this.sector(a - half, a + half, .589, .898); s += `<path class="wg" d="${d}"/><path class="wl" fill="url(#${leaf})" d="${d}"/><path class="wc" d="${this.sector(a - half + .012, a + half - .012, .602, .884)}"/>`; }
    for (let i = 0; i < n; i++) { const a = this.ang(i) + half, p = f => this.pt(a, f).map(x => x.toFixed(1)).join(' '), d = `M${p(.59)}L${p(.897)}`; s += `<path class="sep" d="${d}"/><path class="sep2" d="${d}"/>`; }
    s += `<circle class="shine" cx="${cx}" cy="${cy}" r="${R * .9}" fill="url(#sheen)"/>`;
    const c0 = 2 * Math.PI * R * .575; s += `<g class="fuse" style="--c:${c0.toFixed(1)};--o:${cx}px ${cy}px"><circle class="fz" cx="${cx}" cy="${cy}" r="${R * .575}"/><g class="sp"><circle class="s1" cx="${cx}" cy="${cy - R * .575}" r="13" fill="url(#spark)"/><circle cx="${cx}" cy="${cy - R * .575}" r="3" fill="#fffbe8"/></g></g>`;
    if (m.ring) for (let k = 0; k < 5; k++) {
      const g = .035, a = -Math.PI / 2 + k * 2 * Math.PI / 5 + g, b = a + 2 * Math.PI / 5 - 2 * g, [x, y] = this.pt((a + b) / 2, .483);
      s += `<path class="arc" d="${this.sector(a, b, .417, .55)}"/><text class="arcn" x="${x.toFixed(1)}" y="${y.toFixed(1)}"></text><svg class="arci" x="${(x - 10).toFixed(1)}" y="${(y - 10).toFixed(1)}" width="20" height="20"><use href="#e-loyal"/></svg>`;
    }
    this.el.innerHTML = `<div class="wood" style="left:${cx - R}px;top:${cy - R}px;width:${2 * R}px;height:${2 * R}px">${pic('table')}</div><svg class="bd" aria-hidden="true">${s}</svg>` + m.seats.map(() => '<button type="button" class="seat"></button>').join('') + m.seats.map(() => '<div class="chip">' + pic('t-back', 'bk') + '<img class="f" alt=""></div>').join('')
      + `<div class="hub" style="left:${cx}px;top:${cy}px;width:${R * (m.ring ? .7 : .74)}px;height:${R * .7}px"></div>` + pic('crown', 'crownx hide');
    const q = c => [...this.el.querySelectorAll(c)];
    this.w = q('.wg'); this.wl = q('.wl'); this.wc = q('.wc'); this.fuse = q('.fuse')[0]; this.fuseKey = ''; this.s = q('.seat'); this.c = q('.chip'); this.arc = q('.arc'); this.arcn = q('.arcn'); this.arci = q('.arci'); this.hub = q('.hub')[0]; this.crown = q('.crownx')[0];
    this.s.forEach((b, i) => {
      const a = this.ang(i), [x, y] = this.pt(a, SEAT), [u, v] = this.pt(a, .667);
      b.dataset.i = i; b.style.left = x + 'px'; b.style.top = y + 'px';
      b.style.setProperty('--dx', (-Math.cos(a) * 9).toFixed(1) + 'px'); b.style.setProperty('--dy', (-Math.sin(a) * 9).toFixed(1) + 'px');
      this.c[i].style.left = u + 'px'; this.c[i].style.top = v + 'px';
    });
    this.crownAt = null; this.fresh = true;
  }
  placeCrown(a) { const [x, y] = this.pt(a, SEAT); this.crown.style.transform = `translate(${x.toFixed(1)}px,${(y - (this.sm ? 34 : 37) - this.lift).toFixed(1)}px)`; }
  // 皇冠沿著桌邊順時針滑到下一位隊長
  moveCrown(i) {
    this.crown.classList.toggle('hide', i < 0); if (i < 0) { this.crownAt = null; return; }
    const to = this.ang(i), from = this.crownAt; if (from === to) return;
    this.crownAt = to; cancelAnimationFrame(this.raf);
    if (from === null || calm) return this.placeCrown(to);
    const d = ((to - from) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI), t0 = performance.now(), T0 = 620 + d * 60;
    const step = t => { const x = Math.min(1, Math.max(0, (t - t0) / T0)), e = x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; this.placeCrown(from + d * e); if (x < 1) this.raf = requestAnimationFrame(step); };
    this.raf = requestAnimationFrame(step);
  }
  update(m) {
    this.m = m; const W = this.el.clientWidth, H = this.el.clientHeight; if (!W || !H) return;
    const key = [W, H, m.seats.length, m.rot, !!m.ring].join(); if (key !== this.key) { this.key = key; this.build(W, H, m); }
    const n = this.n;
    m.seats.forEach((x, i) => {
      const b = this.s[i], w = this.w[i];
      w.setAttribute('class', 'wg ' + (x.empty ? 'e' : x.w && x.w !== 'on' ? x.w : '')); this.wl[i].setAttribute('class', 'wl' + (x.w === 'on' ? ' v' : '')); this.wc[i].setAttribute('class', 'wc' + (x.cap ? ' v' : ''));
      const was = b.dataset.sh, id = x.empty ? '' : String(x.sh);
      setHTML(b, x.empty ? '<div class="s"><svg viewBox="0 0 40 46"><use href="#sx"/></svg>' + (x.tap ? '<span class="plus">＋</span>' : '') + '</div>'
        : `<div class="s${x.src || Face.of(x.sh) ? ' face1' : ''}">${x.src ? shot(x.src) : shield(x.sh)}${x.lady ? pic('n-lady', 'lk') : ''}${x.go ? pic('b-sword', 'go') : x.cam ? pic('cam', 'go') : ''}</div>` + (x.n ? `<span class="n">${esc(x.n)}</span>` : '') + (x.cap ? '<span class="r cap">隊長</span>' : '') + (x.role ? `<span class="r ${R[x.role].s}" style="animation-delay:${((i - this.rot + n) % n) * 90 + 200}ms">${tag(x.role)}</span>` : ''));
      b.className = 'seat' + (x.bot ? ' bot' : '') + (x.me ? ' me' : '') + (x.off ? ' off' : '') + (x.on ? ' on' : '') + (x.aim ? ' aim' : '') + (x.dim ? ' dim' : '') + (x.back ? ' back' : '') + (Math.cos(this.ang(i)) > .1 ? ' rt' : '') + (x.cap ? ' lead' : '') + (x.tap ? ' tap' : '');
      if (id && was !== id && (!this.fresh || m.intro)) { b.classList.add('new'); if (m.intro) b.firstChild.style.animation = `sit .6s ${i * 55}ms var(--out) both`; }
      b.dataset.sh = id; b.tabIndex = x.tap ? 0 : -1;
      if (x.empty) b.setAttribute('aria-label', x.tap ? '空位，加電腦玩家' : '空位'); else b.setAttribute('aria-label', (x.cam ? '自拍當頭像：' : '') + (x.n || '') + (x.bot ? '（電腦）' : '') + (x.me ? '（你）' : '') + (m.leader === i ? '，隊長' : '') + (x.on ? '，已選' : '') + (x.off ? '，離線' : '') + (x.role ? '，' + R[x.role].n : ''));
      if (x.tap && x.on !== undefined) b.setAttribute('aria-pressed', !!x.on); else b.removeAttribute('aria-pressed');
      const c = this.c[i], ch = x.chip || '', f = c.lastChild;
      if (ch === 'y' || ch === 'x') { const u = A(ch === 'y' ? 't-yes' : 't-no'); if (f.getAttribute('src') !== u) f.src = u; f.parentNode.style.setProperty('--d', (this.fresh ? 0 : ((i - m.leader + n) % n) * 60) + 'ms'); }
      c.className = 'chip' + (ch ? ' v' : '') + (ch === 'y' || ch === 'x' ? ' up' : '');
    });
    if (m.ring) m.ring.forEach((q, k) => {
      this.arc[k].setAttribute('class', 'arc ' + q.st); this.arcn[k].setAttribute('class', 'arcn ' + q.st); this.arcn[k].textContent = q.st === 'ok' || q.st === 'no' ? '' : q.n;
      this.arci[k].setAttribute('class', 'arci' + (q.st === 'ok' || q.st === 'no' ? ' v' : '')); this.arci[k].firstChild.setAttribute('href', q.st === 'no' ? '#e-fail' : '#e-loyal');
    });
    if (setHTML(this.hub, m.hub) && !this.fresh) anim(this.hub, [{ opacity: 0, transform: 'translate(-50%,-50%) translateY(7px)' }, { opacity: 1, transform: 'translate(-50%,-50%)' }], { duration: 380 });
    const fk = m.fuse ? m.fuse.id : ''; if (fk !== this.fuseKey) { this.fuseKey = fk; if (fk) { this.fuse.style.setProperty('--t', m.fuse.of + 'ms'); this.fuse.style.setProperty('--at', (m.fuse.end - Date.now() - m.fuse.of) + 'ms'); } this.fuse.setAttribute('class', 'fuse' + (fk ? ' v' : '')); }
    const li = m.leader >= 0 && m.seats[m.leader], lift = li && !li.empty && Face.of(li.sh) ? 4 : 0; if (lift !== this.lift) { this.lift = lift; if (this.crownAt !== null && this.crownAt === this.ang(m.leader)) this.placeCrown(this.crownAt); } // 自拍的盾牌比較大，皇冠要高一點
    this.moveCrown(m.leader === undefined ? -1 : m.leader);
    this.fresh = false;
  }
  // 任務卡從那個人的位置滑進中間
  fly(i, img) {
    if (calm || !this.s[i]) return;
    const a = this.ang(i), [x, y] = this.pt(a, .667), el = new Image(); el.src = A(img || 'c-back'); el.className = 'fly' + (img ? ' tk' : ''); el.style.left = x + 'px'; el.style.top = y + 'px'; this.el.appendChild(el);
    const dx = this.cx - x, dy = this.cy - y;
    el.animate([{ transform: 'scale(.4)', opacity: 0 }, { transform: 'scale(1.15)', opacity: 1, offset: .25 }, { transform: `translate(${dx * .75}px,${dy * .75}px) rotate(${dx > 0 ? 100 : -100}deg)`, opacity: 1, offset: .85 }, { transform: `translate(${dx}px,${dy}px) rotate(${dx > 0 ? 130 : -130}deg) scale(.5)`, opacity: 0 }], { duration: 850, easing: 'cubic-bezier(.4,0,.2,1)' }).onfinish = () => el.remove();
  }
  bubble(i, t, bad, onTap) {
    if (!this.s || !this.s[i]) return;
    const old = this.el.querySelector(`.bub[data-b="${i}"]`); if (old) old.remove();
    const el = document.createElement('button'); el.type = 'button'; el.className = 'bub' + (bad ? ' bad' : ''); el.dataset.b = i; el.textContent = t; el.onclick = onTap; this.el.appendChild(el);
    const [x, y] = this.pt(this.ang(i), SEAT), w = el.offsetWidth, h = el.offsetHeight, top = y - 34 - h;
    el.style.left = Math.max(4, Math.min(this.el.clientWidth - w - 4, x - w / 2)) + 'px'; el.style.top = (top < 2 ? y + 46 : top) + 'px';
    anim(el, [{ opacity: 0, transform: 'translateY(6px) scale(.92)' }, { opacity: 1, transform: 'none' }], { duration: 220 });
    setTimeout(() => { const z = anim(el, [{ opacity: 1 }, { opacity: 0 }], { duration: 250 }); if (z) z.onfinish = () => el.remove(); else el.remove(); }, 4200);
  }
}
const hero = new Table($('heroT')), main = new Table($('mainT'));

// ---------- 連線 ----------
let cid = LS.get('av-cid');
if (!/^[a-z0-9]{16,40}$/.test(cid || '')) { cid = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join(''); LS.set('av-cid', cid); }
let S = null, room = '', es = null, lastMsg = 0, retry = 0, misses = 0, invite = null, roomList = [], homeMsg = '', busy = false;
async function api(a, b) {
  const ac = new AbortController(), kill = setTimeout(() => ac.abort(), 12000); let r, j;
  try { r = await fetch('/api/avalon', { signal: ac.signal, method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({ cid, a, room }, b || {})) });
    j = await r.json(); } catch (e) { throw new Error('連線不穩，再試一次'); } finally { clearTimeout(kill); }
  if (!r.ok) throw new Error(j.error || '發生錯誤'); return j;
}
const snapGet = () => { try { return JSON.parse(LS.get('av-snap')); } catch (e) { return null; } };
function enter(code) { room = code; misses = 0; LS.set('av-room', code); try { history.replaceState(null, '', '/avalon?r=' + code); } catch (e) {} connect(); }
function connect() {
  clearTimeout(retry); if (es) es.close(); if (!room) return;
  const my = es = new EventSource('/avalon/events?cid=' + cid + '&room=' + room);
  es.addEventListener('state', e => { if (my !== es) return; lastMsg = Date.now(); misses = 0; show('lost', false); receive(JSON.parse(e.data)); });
  es.addEventListener('chat', e => { if (my === es) onChat(JSON.parse(e.data)); });
  es.addEventListener('note', e => { if (my === es && S) fail(JSON.parse(e.data).t, true); });
  es.addEventListener('gone', e => { if (my === es) goHome(JSON.parse(e.data).kicked ? '房主請你離開了' : '這個房間已經關閉'); });
  es.onerror = () => { if (my !== es) return; if (S) show('lost', true); if (es.readyState === 2) { clearTimeout(retry); retry = setTimeout(recover, misses ? 2500 : 300); } };
}
// 連不上：可能是主機重開過。把手機裡的備份帶回去，或等別人帶回來
async function recover() {
  if (!room) return;
  try {
    const r = await api('look'), s = snapGet(); let back = r.exists && r.me;
    if (!r.exists && s && s.room === room) back = (await api('restore', { b: s.b })).ok;
    if (back) return connect();
    if (r.exists && S && S.me < 0) { await api('join', { name: myName() }); return connect(); } // 旁觀、等房主同意換手機的人：主機重開後自動再進來
    if (r.exists) return goHome(r.wait ? '你離線太久，位子讓出來了。按入座就能回來' : '你已經不在這個房間裡', r);
    if (++misses > 6) return goHome('這個房間已經關閉');
  } catch (e) { misses = 1; }
  retry = setTimeout(recover, 2500);
}
async function beat() { if (!room || !S) return; try { const j = await api('ping'); if (j.gone) recover(); else if (!j.live || j.boot !== S.boot || j.rev !== S.rev) connect(); } catch (e) {} }
setInterval(beat, 20000);
document.addEventListener('visibilitychange', () => { if (document.hidden) { unveil(false); return; } if (room) { if (!es || es.readyState === 2 || Date.now() - lastMsg > 30000) connect(); else beat(); } else loadHome(); stayAwake(); });
addEventListener('pageshow', e => { if (e.persisted && room) connect(); });
addEventListener('online', () => { if (room) connect(); });
let wake = null;
async function stayAwake() { try { if (navigator.wakeLock && !document.hidden && room && (!wake || wake.released)) wake = await navigator.wakeLock.request('screen'); } catch (e) {} }
document.addEventListener('click', stayAwake);

function goHome(msg, back) { // back：房間還在，直接給他回去的按鈕
  Voice.leave(); Face.close(); Face.clear(); for (const k in talk) delete talk[k];
  if (es) es.close(); es = null; clearTimeout(retry); room = ''; LS.del('av-room'); closeSheet(); show('rev', false); queue.length = line.length = 0; reving = stabbing = false; show('lost', false);
  try { history.replaceState(null, '', '/avalon'); } catch (e) {}
  homeMsg = msg || ''; invite = back || null; chat.length = 0; show('err', false); // 房間裡的提示不要帶回首頁
  morph(() => { S = null; render(); }); loadHome();
}
// 支援的瀏覽器會讓圓桌從一個畫面移動到下一個，不支援就直接切換
function morph(f) { if (!calm && document.startViewTransition && !document.hidden) { const t = document.startViewTransition(f); t.ready.catch(() => {}); t.finished.catch(() => {}); } else f(); }

// ---------- 收到新狀態 ----------
const queue = []; let reving = false, stabbing = false; // 等著播放的揭曉畫面
let due = 0, tally = null; // tally：剛投完，圓心正在公布的票數
let aim = -1, card = null, swapFrom = -1, ringN = 0, lastGid = '';
function receive(s) {
  const old = S && S.uid === s.uid ? S : null, mine = snapGet();
  if (mine && mine.uid === s.uid && mine.rev > s.rev) {
    const skip = () => { LS.del('av-snap'); if (!old) connect(); };
    api('restore', { b: mine.b }).then(j => { if (!j.ok) skip(); }, skip); if (!old) return;
  }
  if (s.snap) LS.set('av-snap', JSON.stringify({ room: s.code, uid: s.uid, rev: s.rev, b: s.snap }));
  const same = old && old.gid === s.gid;
  if (!same || old.phase !== s.phase || old.round !== s.round || old.leader !== s.leader) { aim = -1; card = null; }
  if (s.phase !== 'lobby') swapFrom = -1;
  if (same && s.gid) {
    if (old.phase === 'quest') old.wait.filter(i => s.phase !== 'quest' || !s.wait.includes(i)).forEach((i, k) => setTimeout(() => main.fly(i), k * 120));
    if (old.phase === 'vote' && s.phase !== 'vote') {
      const x = s.hist[s.hist.length - 1];
      if (x) { const me = tally = { y: x.y, n: x.n, q: x.q, ok: x.ok }; if (x.q && old.myVote === null && s.me !== old.leader) setTimeout(() => fail('時間到，這次算你棄權', true), 0); if (!x.v) s.ps.forEach((p, i) => { if (i !== old.leader) setTimeout(() => main.fly(i, 't-back'), ((i - old.leader + s.ps.length) % s.ps.length) * 35); }); setTimeout(() => { if (tally === me) { tally = null; if (S && S.phase !== 'lobby') renderTable(); } }, 3600); }
    }
    if (s.quests.length > old.quests.length) queue.push({ k: 'quest', i: s.quests.length - 1 });
    if (s.phase === 'over' && old.phase === 'stab') queue.push({ k: 'stab' });
  } else { ringN = s.quests ? s.quests.length : 0; tally = null; }
  if (!queue.length && !reving) ringN = s.quests ? s.quests.length : 0;
  if (s.left !== undefined) due = Date.now() + s.left;
  Voice.join(s.code, cid);
  const flip = !old || (old.phase === 'lobby') !== (s.phase === 'lobby');
  S = s; Face.sync(s); if (Face.isOpen() && (s.phase !== 'lobby' || s.me < 0)) Face.close(); // 遊戲開始了就收起相機
  if (flip) { show('rev', false); if (s.phase === 'lobby') { queue.length = 0; reving = stabbing = false; } morph(render); } else render();
  if (!old || old.phase !== s.phase || old.leader !== s.leader) announce();
  if (queue.length && !reving) setTimeout(nextReveal, old && old.phase === 'quest' ? 900 : 100);
}
// 有人的自拍到了：桌上那面盾牌轉過來，變成他的臉
function onFace(sh) {
  if (!S) return; render(); if (sheet === 'chat') drawChat();
  const i = S.ps.findIndex(p => p.sh === sh), b = main.s && main.s[i]; if (b && b.firstChild) anim(b.firstChild, [{ transform: 'perspective(300px) rotateY(-95deg)', filter: 'brightness(2)' }, { transform: 'perspective(300px) rotateY(12deg)', offset: .7 }, { transform: 'none' }], { duration: 620 });
}
function announce() { $('live').textContent = $('mainT').querySelector('.hub') ? $('mainT').querySelector('.hub').innerText + '。' + $('dock').innerText.split('\n').slice(0, 2).join('。') : ''; }

// ---------- 畫面 ----------
function mood() {
  const m = !S ? '' : S.phase === 'night' ? 'night' : S.phase === 'stab' || stabbing || queue.some(q => q.k === 'stab') ? 'dusk' : '', r = document.documentElement;
  if ((r.dataset.mood || '') !== m) { if (m) r.dataset.mood = m; else delete r.dataset.mood; }
  $('tc').content = m === 'night' ? '#0b1422' : m === 'dusk' ? '#200f12' : '#17241f';
}
function render() {
  const inRoom = !!S, lob = inRoom && S.phase === 'lobby';
  mood();
  show('home', !inRoom); show('room', inRoom); show('backA', !inRoom); show('leaveBtn', inRoom); show('ruleBtn', !inRoom); show('spkBtn', inRoom);
  show('menuBtn', inRoom && !lob && S.me >= 0 && S.host === S.me);
  $('barT').textContent = inRoom ? '房號 ' + S.code : '';
  if (!inRoom) return renderHome();
  $('mid').className = lob ? 'lobby' : ''; show('conf', lob); show('idBtn', !lob && S.me >= 0); show('logBtn', !lob); show('micBtn', S.me >= 0);
  $('tools').className = 'tools' + (lob && S.me >= 0 ? ' lob' : '');
  renderDock(); renderTable(); if (lob) renderConf(); renderSheet(); renderChatBtn();
}
const name = i => S.ps[i].n;
const names = a => a.map(name).join('、');
const lead = () => S.me === S.leader;
const lastVote = () => { const h = S.hist && S.hist[S.hist.length - 1]; return h && (S.phase === 'team' || S.phase === 'quest') && h.r === S.round ? h : null; };

function hubHTML() {
  const q = `<small>第${CN[S.round + 1]}次任務</small>`, pips = `<div class="pips" title="第 ${S.tries + 1} 組提名">${[0, 1, 2, 3, 4].map(k => `<i class="${k < S.tries ? 'x' : k === S.tries ? 'now' : ''}"></i>`).join('')}</div>`;
  const need = S.teams[S.round];
  if (tally && S.phase !== 'vote' && S.phase !== 'over') return `<small class="tl">${tally.ok ? '表決通過' : '沒有通過'}</small><div class="ty${tally.q ? ' q' : ''}"><span>${pic('t-yes')}<b class="nu foil">${tally.y}</b></span><span>${pic('t-no')}<b class="nu foil">${tally.n}</b></span></div>${tally.q ? `<small>${tally.q} 人棄權</small>` : ''}`;
  switch (S.phase) {
    case 'night': return '<small>天黑了</small><span class="nu foil cd" id="cdn"></span><small>秒後開始</small>';
    case 'team': return q + `<span class="ti foil">選${CN[need]}人</span>` + pips;
    case 'vote': return '<span class="ti foil">表決</span><span class="nu sec" id="cdn"></span>' + pips;
    case 'quest': return q + `<span class="ti foil">出任務</span><small class="nu">${S.team.length - S.wait.length} / ${S.team.length}</small>`;
    case 'lady': return '<small>湖中女神</small><span class="ti foil">查驗</span>';
    case 'stab': return '<small>最後一搏</small><span class="ti foil" style="font-size:21px">刺殺梅林</span>';
    case 'over': return `<span class="ti ${S.res.win}">${S.res.win === 'good' ? '正義' : '邪惡'}</span><span class="ti ${S.res.win}">獲勝</span>`;
  }
}
function renderTable() {
  const rot = Math.max(0, S.me), v = lastVote();
  if (S.phase === 'lobby') {
    const host = S.me >= 0 && S.host === S.me, seats = [];
    for (let i = 0; i < S.size; i++) { const p = S.ps[i]; seats.push(p ? { n: p.n, sh: p.sh, bot: p.bot, me: i === S.me, off: !p.on, tap: host || i === S.me, aim: swapFrom === i, cam: i === S.me && !Face.has() } : { empty: true, tap: host && swapFrom < 0 }); }
    return main.update({ seats, rot, hub: `<span class="nu foil">${S.ps.length} / ${S.size}</span><small>${S.ps.length < S.size ? '等人入座' : '人到齊了'}</small>`, leader: S.host });
  }
  const picking = S.phase === 'team' && lead(), mayStab = S.phase === 'stab' && S.me >= 0 && S.wait.includes(S.me), mayLady = S.phase === 'lady' && S.lady.h === S.me;
  const seats = S.ps.map((p, i) => {
    const role = S.roles && S.roles[i], x = { n: p.n, sh: p.sh, bot: p.bot, me: i === S.me, off: !p.on, lady: S.lady && S.lady.h === i && S.phase !== 'over' };
    if (['team', 'vote', 'quest'].includes(S.phase)) { x.on = S.team.includes(i); if (x.on) x.w = 'on'; x.go = x.on; x.cap = S.leader === i; x.tap = picking; x.back = S.phase !== 'team' && !x.on && !x.cap; }
    if (S.phase === 'vote') x.chip = S.wait.includes(i) || S.leader === i ? '' : 'h'; else if (v && v.v) x.chip = { 1: 'y', 0: 'x' }[v.v[i]] || '';
    if (mayLady) { x.tap = !S.lady.held.includes(i); x.dim = !x.tap; x.aim = aim === i; }
    if (S.phase === 'stab') { x.tap = mayStab && !role; x.aim = aim === i; }
    if (role && !reving && !queue.length) { x.role = role; x.w = R[role].s; }
    else if (role && S.phase === 'stab') { x.role = role; x.w = 'evil'; }
    return x;
  });
  const ring = S.teams.map((n, k) => ({ n, st: k < ringN ? (S.quests[k].ok ? 'ok' : 'no') : k === S.round && S.phase !== 'over' && S.phase !== 'stab' && ringN === S.quests.length ? 'now' : '' }));
  main.update({ seats, rot, ring, hub: hubHTML(), fuse: S.left !== undefined ? { id: [S.gid, S.phase, S.round, S.tries].join(), end: due, of: S.of } : null, leader: ['team', 'vote', 'quest'].includes(S.phase) ? S.leader : -1 });
  tick();
}
function tick() {
  const e = $('cdn'); if (!e || !S) return; const n = Math.max(0, Math.ceil((due - Date.now()) / 1000)); if (e.textContent === String(n)) return; e.textContent = n;
  const mine = S.phase === 'vote' && S.myVote === null && !lead(); e.classList.toggle('low', S.phase === 'vote' && n <= 5);
  if (n <= 5) anim(e, [{ transform: 'scale(1.35)' }, { transform: 'none' }], { duration: 420 });
  if (mine && n === 5) { try { navigator.vibrate && navigator.vibrate([40, 60, 40]); } catch (x) {} }
}
setInterval(tick, 150);
$('mainT').addEventListener('click', e => {
  const b = e.target.closest('.seat'); if (!b || !S || !b.classList.contains('tap')) return; const i = Number(b.dataset.i);
  if (S.phase === 'lobby') {
    if (swapFrom >= 0) { const f = swapFrom; swapFrom = -1; render(); if (f !== i && S.ps[i]) act('swap', { i: f, j: i }); return; }
    if (!S.ps[i]) act('bot'); else if (S.host !== S.me) Face.open(); else openSheet('seat', i); return;
  }
  if (S.phase === 'team') return act('pick', { i });
  aim = aim === i ? -1 : i; render();
});

// ---------- 操作區 ----------
const btn = (a, t, o = {}) => `<button type="button" class="btn ${o.c || ''}" data-a="${a}"${o.v !== undefined ? ` data-v="${o.v}"` : ''}${o.p !== undefined ? ` aria-pressed="${o.p}"` : ''}${o.off ? ' disabled' : ''}>${t}</button>`;
const say2 = (h, sub) => `<div><p class="h">${h}</p>${sub ? `<p class="sub">${sub}</p>` : ''}</div>`;
// 誰派誰：隊長 → 出任務的人，空位代表還沒選
function party(done) {
  const need = S.teams[S.round], one = (i, c) => `<span class="pm${c || ''}">${shield(S.ps[i].sh)}<small>${esc(name(i))}</small></span>`; let t = S.team.map(i => one(i, done && !S.wait.includes(i) ? ' ok' : '')).join('');
  for (let k = S.team.length; k < need; k++) t += '<span class="pm no"><svg viewBox="0 0 40 46"><use href="#sx"/></svg><small>空位</small></span>';
  return `<div class="party" role="img" aria-label="隊長 ${esc(name(S.leader))}，出任務：${S.team.length ? esc(names(S.team)) : '還沒選'}"><span class="pm cap">${pic('crown', 'pc')}${shield(S.ps[S.leader].sh)}<small>${esc(name(S.leader))}</small></span><i>派出</i><div>${t}</div></div>`;
}
const sub1 = t => (t ? `<p class="sub mid">${t}</p>` : '');
let dockKey = '';
function dockHTML() {
  const me = S.me, host = me >= 0 && S.host === me, n = S.ps.length, w = S.wait || [];
  let h = (S.claims || []).map(c => `<div class="claim"><span>${esc(c.n)} 換了手機，想接回座位</span>${btn('grant', '同意', { v: c.id, c: 'pri' })}${btn('deny', '不是他', { v: c.id })}</div>`).join('');
  const spec = me < 0 && S.want >= 0 && S.phase !== 'lobby' ? say2(`等房主同意，讓你接回「${esc(name(S.want))}」的座位`) : '';
  const waitTxt = a => (a.length > 4 ? `還差 ${a.length} 人` : '還在等 ' + esc(names(a)));
  if (S.phase === 'lobby') {
    if (swapFrom >= 0) return h + say2(`${esc(name(swapFrom))} 要跟誰換位子？`, '點桌上另一個人') + btn('noswap', '取消');
    if (me < 0) return h + (n < S.size ? say2('你正在旁觀') + btn('sit', '坐下來玩', { c: 'pri' }) : say2('你正在旁觀', '位子滿了，要玩的話請房主把人數調多'));
    if (S.plan.err) return h + say2(S.plan.err, host ? '關掉一個角色，或把壞人人數調多' : '等房主調整');
    if (n < S.size) return h + say2(`還差 ${S.size - n} 人`, host ? '點桌上的空位，可以加電腦玩家' : '人到齊後由房主開始') + btn('share', '邀請朋友', { c: 'pri' }) + (host ? '<div class="row">' + btn('fill', '電腦補滿') + (n >= 2 ? btn('fit', `改成 ${n} 人局`) : '') + '</div>' : '');
    return h + (host ? btn('start', '開始', { c: 'pri' }) : say2('人到齊了', `等 ${esc(name(S.host))} 按開始`));
  }
  const off = w.filter(i => !S.ps[i].on), stuck = host && w.length && off.length === w.length && S.phase !== 'night';
  const skip = !stuck ? '' : btn('skip', { team: `${esc(name(S.leader))} 離線了，換下一位隊長`, vote: '不等離線的人', quest: '離線的人算出成功', lady: '跳過這次查驗', stab: '刺客離線了，讓其他壞人指認' }[S.phase]);
  if (S.phase === 'over') {
    const r = S.res, m = S.roles.indexOf('merlin');
    const why = { rejects: '連續五組人被否決', quests: '三次任務失敗', merlin: `刺客刺中了梅林 ${esc(name(m))}`, missed: `刺客刺到 ${esc(name(r.hit === null ? 0 : r.hit))}，梅林是 ${esc(name(m))}` }[r.why];
    return h + say2(`<span class="${r.win}">${sideName(r.win)}獲勝</span>`, why) + (host ? btn('again', '再來一局', { c: 'pri' }) : `<p class="sub">等 ${esc(name(S.host))} 開下一局</p>`);
  }
  if (spec) return spec;
  if (S.phase === 'night') {
    if (me < 0) return say2('大家正在看自己的身分', waitTxt(w));
    if (!w.includes(me)) return h + say2('等大家記住身分', waitTxt(w)) + skip;
    const seen = LS.get('av-seen') === S.gid;
    return h + say2('先看你的身分', '倒數完自動開始，全部人按好就提早開始') + `<div class="row"><button type="button" class="btn ${seen ? '' : 'pri'}" data-hold>按住看身分</button>${btn('ready', '我記住了', { c: seen ? 'pri' : '', off: !seen })}</div>`;
  }
  const two = S.round === 3 && S.ps.length >= 7 ? '這次要兩張失敗才算失敗' : '', five = S.tries === 4 ? '這是最後一組，再被否決就是邪惡方獲勝' : '';
  if (S.phase === 'team') {
    const v = lastVote(), need = S.teams[S.round], left = need - S.team.length, sub = five || (v ? `上一組沒通過（${cnt(v)}）` : two);
    if (lead()) return h + party() + sub1(sub ? sub : left ? '你是隊長，點桌上的人選隊員，可以選自己' : '') + btn('propose', left ? `還要選 ${left} 人` : '派這組人出任務', { c: 'pri', off: left > 0 });
    return h + party() + sub1(`${esc(name(S.leader))} 正在選人` + (sub ? '，' + sub : '')) + skip;
  }
  if (S.phase === 'vote') {
    if (me < 0) return party() + sub1(waitTxt(w));
    if (lead()) return h + party() + sub1((five ? five + '。' : '') + `隊長不投票，${waitTxt(w)}`) + skip;
    return h + party() + sub1(five || (S.myVote === null ? (two ? two + '。' : '') + '限時投票，沒投算棄權' : waitTxt(w) + '，投完前都可以改')) + '<div class="row vote">' + btn('vote', pic('t-yes') + '贊成', { v: 1, p: S.myVote === 1 }) + btn('vote', pic('t-no') + '反對', { v: 0, p: S.myVote === 0 }) + '</div>' + skip;
  }
  if (S.phase === 'quest') {
    const v = lastVote();
    if (me < 0 || !S.team.includes(me)) return h + party(true) + sub1((v ? `表決通過（${cnt(v)}），` : '') + waitTxt(w)) + skip;
    if (S.myCard !== null) return h + party(true) + sub1('你出好了，' + waitTxt(w)) + skip;
    // 好人和壞人看到的畫面一樣，旁邊的人瞄到也看不出來
    return h + `<div class="hand">${say2(card === null ? '你要出任務' : `要出「${card ? '成功' : '失敗'}」嗎？`, card === null ? '選一張任務卡。好人只能出成功' + (two ? '。' + two : '') : '再按一次那張牌送出')}<div class="cs">${[1, 0].map(v => `<button type="button" class="tc" data-a="card" data-v="${v}" aria-pressed="${card === v}">${pic(v ? 'c-ok' : 'c-no')}<span class="foil">${v ? '成功' : '失敗'}</span></button>`).join('')}</div></div>`;
  }
  if (S.phase === 'lady') {
    if (S.lady.h === me) return h + say2('湖中女神在你手上，選一個人查陣營', aim < 0 ? '點桌上的人，拿過的人不能查' : '結果只有你看得到') + btn('lady', aim < 0 ? '選一個人' : `查 ${esc(name(aim))}`, { c: 'pri', off: aim < 0 });
    return h + say2(`${esc(name(S.lady.h))} 正在用湖中女神查一個人`, '只有他看得到結果') + skip;
  }
  if (S.phase === 'stab') {
    const bad = me >= 0 && S.roles[me];
    if (w.includes(me)) return h + say2('三次任務成功了。你認為誰是梅林？', '聊天只有壞人看得到，討論好再下手') + btn('stab', aim < 0 ? '點桌上的人' : `刺殺 ${esc(name(aim))}`, { c: aim < 0 ? '' : 'kill', off: aim < 0 });
    return h + say2(bad ? '跟刺客討論，誰是梅林？' : '刺客正在找梅林', bad ? '聊天只有壞人看得到' : '刺中的話，邪惡方反敗為勝') + skip;
  }
  return h;
}
const cnt = v => `${v.y} 贊成、${v.n} 反對` + (v.q ? `、${v.q} 棄權` : '');
function renderDock() {
  const k = [S.phase, S.round, S.tries, S.leader === S.me, swapFrom >= 0].join();
  if (setHTML($('dock'), dockHTML()) && k !== dockKey) anim($('dock'), [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 260 });
  dockKey = k;
}
let errT = 0;
function fail(t, soft) { $('err').textContent = t; $('err').className = 'err' + (soft ? ' soft' : ''); show('err', true); anim($('err'), [{ opacity: 0, transform: 'translateX(-50%) translateY(8px)' }, { opacity: 1, transform: 'translateX(-50%)' }], { duration: 220 }); clearTimeout(errT); errT = setTimeout(() => show('err', false), 4000); }
const line = []; // 這幾種動作點很快時要一個一個送，不能丟掉
async function act(a, b) {
  if (busy) { if (['pick', 'vote', 'bot'].includes(a) && line.length < 12) line.push([a, b]); return; }
  busy = true; try { await api(a, b); show('err', false); } catch (e) { line.length = 0; fail(e.message); } busy = false;
  const n = line.shift(); if (n) act(...n);
}
function flash(b, t) { const o = b.innerHTML; b.textContent = t; setTimeout(() => { b.innerHTML = o; }, 2000); }
function copyText(t) {
  if (navigator.clipboard && isSecureContext) return navigator.clipboard.writeText(t);
  return new Promise((ok, no) => { const x = document.createElement('textarea'); x.value = t; x.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(x); x.select(); let d = false; try { d = document.execCommand('copy'); } catch (e) {} x.remove(); d ? ok() : no(); });
}
$('dock').addEventListener('click', async e => {
  const b = e.target.closest('[data-a]'); if (!b || b.disabled) return; const a = b.dataset.a, v = b.dataset.v;
  if (a === 'noswap') { swapFrom = -1; return render(); }
  if (a === 'share') {
    const url = location.origin + '/avalon?r=' + S.code;
    if (navigator.share) { try { await navigator.share({ title: '阿瓦隆', text: '來玩阿瓦隆，房號 ' + S.code, url }); return; } catch (x) { if (x.name === 'AbortError') return; } }
    return copyText(url).then(() => flash(b, '連結已複製'), () => flash(b, '複製失敗'));
  }
  if (a === 'fill') return act('bot', { all: 1 });
  if (a === 'fit') return act('set', { k: 'size', v: S.ps.length });
  if (a === 'vote') return act('vote', { v: Number(v) });
  if (a === 'card') {
    if (S.phase !== 'quest' || S.myCard !== null || !S.team.includes(S.me)) return renderDock(); // 換階段的瞬間點到
    const c = Number(v); if (card !== c) { card = c; for (const x of $('dock').querySelectorAll('.tc')) x.setAttribute('aria-pressed', x.dataset.v === String(c)); const t = document.createElement('div'); t.innerHTML = dockHTML(); $('dock').querySelector('.hand>div').innerHTML = t.querySelector('.hand>div').innerHTML; $('dock').__h = dockHTML(); return; } if (busy) return; busy = true; try { await api('card', { v: c }); } catch (x) { card = null; renderDock(); fail(x.message); } busy = false; return;
  }
  if (a === 'lady') { const i = aim, n = name(i); await act('lady', { i }); if (S.my && S.my.saw.some(x => x.who === i)) fail(`按住「看身分」，看 ${n} 的查驗結果`); return; }
  if (a === 'stab') return act('stab', { i: aim });
  if (a === 'grant' || a === 'deny') return act(a, { id: v });
  act(a);
});

// ---------- 看身分 ----------
function identity() {
  const m = S.my, r = R[m.role], line = (t, a) => `<div class="kn"><p>${t}</p>${a.length ? `<div>${a.map(([i, x]) => `<span>${shield(S.ps[i].sh)}${esc(name(i))}${x ? `<small>${x}</small>` : ''}</span>`).join('')}</div>` : ''}</div>`;
  const know = m.know.map(i => [i]), bl = blind({ seeOberon: S.seeOb }, S.plan.count);
  let d = r.d, k = '';
  if (m.role === 'merlin') { d = '你知道誰是壞人。引導大家，但別讓刺客發現你是梅林。'; k = line('這些人是壞人' + (bl.length ? `，但你看不到${bl.join('和')}` : ''), know); }
  else if (m.role === 'percival') { if (!has('morgana')) d = '你知道誰是梅林。幫他引開刺客。'; k = line(know.length > 1 ? '一個是梅林，一個是莫甘娜' : '他是梅林', know); }
  else if (r.s === 'evil' && m.role !== 'oberon') k = line((know.length ? '你的同伴' : '你沒有看得到的同伴') + (has('oberon') ? '。另外還有奧伯倫，你們不知道是誰' : ''), know);
  if (m.saw.length) k += line('湖中女神的查驗結果', m.saw.map(x => [x.who, x.good ? '正義方' : '邪惡方']));
  return `<div class="idc${m.saw.length && k.split('class="kn"').length > 2 ? ' tight' : ''}">${pic('c-id')}<div class="idt">${emblem(m.role, 'none')}<h2 class="foil"${r.n.length > 5 ? ' style="font-size:28px"' : ''}>${r.n}</h2><p class="side">${sideName(r.s)}</p><p>${d}</p>${k}</div></div>`;
}
let held = false;
function unveil(on, e, el) {
  if (on === held) return; if (on && (!S || !S.my)) return; held = on; const v = $('idv');
  if (on) {
    const a = $('app').getBoundingClientRect(), b = el.getBoundingClientRect(), x = e && e.clientX ? e.clientX : b.left + b.width / 2, y = e && e.clientY ? e.clientY : b.top + b.height / 2;
    v.style.setProperty('--x', x - a.left + 'px'); v.style.setProperty('--y', y - a.top + 'px'); v.innerHTML = identity(); void v.offsetWidth; v.classList.add('in');
  } else { v.classList.remove('in'); v.innerHTML = ''; if (S && S.gid && LS.get('av-seen') !== S.gid) { LS.set('av-seen', S.gid); if (S.phase === 'night') renderDock(); } }
}
document.addEventListener('pointerdown', e => { const b = e.target.closest('[data-hold]'); if (b && e.button < 1) unveil(true, e, b); });
for (const t of ['pointerup', 'pointercancel', 'touchend', 'touchcancel']) document.addEventListener(t, () => unveil(false));
addEventListener('blur', () => unveil(false));
document.addEventListener('contextmenu', e => { if (e.target.closest('[data-hold]')) e.preventDefault(); });
document.addEventListener('keydown', e => { const b = e.target.closest && e.target.closest('[data-hold]'); if (b && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); unveil(true, null, b); } if (e.key === 'Escape') closeSheet(); });
document.addEventListener('keyup', e => { if (e.key === ' ' || e.key === 'Enter') unveil(false); });

// ---------- 揭曉：任務卡、刺殺 ----------
let revId = 0;
const wait = ms => new Promise(r => setTimeout(r, calm ? 0 : ms));
async function nextReveal() {
  if (reving || !queue.length || !S || !S.quests) return;
  const run = ++revId; reving = true; const q = queue.shift(); stabbing = q.k === 'stab'; const el = $('rev'); closeSheet();
  const flip = (c, d) => { const a = anim(c, [{ transform: 'none' }, { transform: 'translateY(-10px) rotateY(90deg)', offset: .5 }, { transform: 'rotateY(180deg)' }], { duration: d, easing: 'cubic-bezier(.5,0,.2,1)', fill: 'forwards' }); if (!a) c.style.transform = 'rotateY(180deg)'; };
  const verdict = async (good, t, p) => { if (run !== revId || !reving) return; const v = el.querySelector('.vd'); v.innerHTML = `<b class="${good ? 'good' : 'evil'}">${t}</b><p>${p}</p>`; v.style.opacity = 1; anim(v, [{ opacity: 0, transform: 'scale(.94)', filter: 'blur(6px)' }, { opacity: 1, transform: 'none', filter: 'none' }], { duration: 520 }); const b = el.querySelector('.btn'); b.style.visibility = 'visible'; anim(b, [{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: 250, fill: 'backwards' }); $('live').textContent = t + '。' + p; };
  const foot = '<div class="vd"></div><button type="button" class="btn pri" style="visibility:hidden;min-width:190px">回到圓桌</button>';
  let ok = true;
  if (q.k === 'quest') {
    const x = S.quests[q.i]; if (!x) { reving = false; return; }
    const n = x.n, face = k => (k < n - x.fails ? `<div class="f">${pic('c-ok')}<span class="foil">成功</span></div>` : `<div class="f">${pic('c-no')}<span class="foil">失敗</span></div>`);
    el.innerHTML = `<h2>第${CN[q.i + 1]}次任務</h2><div class="fl">${[...Array(n)].map((_, k) => `<div>${pic('c-back', 'bk')}${face(k)}</div>`).join('')}</div>` + foot;
    show('rev', true); anim(el, [{ opacity: 0 }, { opacity: 1 }], { duration: 240 });
    const cs = [...el.querySelectorAll('.fl>div')];
    cs.forEach((c, k) => anim(c, [{ transform: `translate(${((n - 1) / 2 - k) * 78}px,60px) rotate(${(k - (n - 1) / 2) * 7}deg)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 520, delay: 90 + k * 40, fill: 'backwards' }));
    await wait(1000);
    for (let k = 0; k < n; k++) { flip(cs[k], 460); await wait(k === n - 2 ? 700 : 420); } // 最後一張多等一下
    await wait(260); ok = !!x.ok;
    verdict(ok, ok ? '任務成功' : '任務失敗', x.fails ? `${x.fails} 張失敗${ok ? '，這次要兩張才算失敗' : ''}` : '沒有人出失敗');
  } else {
    const r = S.res, role = S.roles[r.hit], m = S.roles.indexOf('merlin');
    el.innerHTML = `<h2>刺客選了 <span class="nm">${esc(name(r.hit))}</span></h2><div class="fl one"><div>${pic('c-back', 'bk')}<div class="bk who">${shield(S.ps[r.hit].sh)}</div><div class="f">${pic(R[role].s === 'good' ? 'c-good' : 'c-evil')}${pic('p-' + role, 'pq')}<span class="foil">${tag(role)}</span></div></div></div>` + foot;
    show('rev', true); anim(el, [{ opacity: 0 }, { opacity: 1 }], { duration: 300 }); anim(el.querySelector('.fl>div'), [{ transform: 'translateY(40px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 600 });
    await wait(1900); flip(el.querySelector('.fl>div'), 900); await wait(1050); ok = r.win === 'good';
    verdict(ok, ok ? '正義方獲勝' : '邪惡方獲勝', ok ? `梅林是 ${esc(name(m))}，刺客沒認出來` : '梅林被認出來了');
  }
  if (run !== revId || !reving) return;
  const back = el.querySelector('.btn'); if (q.k === 'quest') setTimeout(() => { if (run === revId && reving && !back.disabled) back.click(); }, 8000);
  back.onclick = () => {
    back.disabled = true;
    const done = () => { if (run !== revId) return; show('rev', false); reving = stabbing = false; ringN = S && S.quests ? S.quests.length : 0; if (queue.length) return nextReveal(); if (S) render(); };
    const a = anim(el, [{ opacity: 1 }, { opacity: 0 }], { duration: 200 }); if (a) a.onfinish = done; else done();
  };
}

// ---------- 等待室設定 ----------
function renderConf() {
  const c = S.plan.count, set = S.set, host = S.me >= 0 && S.host === S.me;
  const step = (k, v, lo, hi) => (host ? `<span class="step"><button type="button" data-k="${k}" data-v="${v - 1}" aria-label="減少"${v <= lo ? ' disabled' : ''}>−</button><b>${v}</b><button type="button" data-k="${k}" data-v="${v + 1}" aria-label="增加"${v >= hi ? ' disabled' : ''}>＋</button></span>` : `<span class="step"><b>${v}</b></span>`);
  const sw = (k, on, l) => (host ? `<button type="button" class="sw" role="switch" aria-checked="${!!on}" aria-label="${l}" data-k="${k}" data-v="${on ? 0 : 1}"></button>` : `<em>${on ? '有' : '沒有'}</em>`);
  const row = r => { const on = c[r] > 0, opt = ['percival', 'morgana', 'mordred', 'oberon'].includes(r); return `<div class="set${on ? '' : ' nope'}">${emblem(r)}<div><b>${R[r].n}</b><small>${r === 'merlin' && blind(set, c).length ? '知道誰是壞人，但看不到' + blind(set, c).join('和') : R[r].short}</small></div>${opt ? sw(r, on, R[r].n) : c[r] === 1 ? '<em>必備</em>' : `<em class="nu">${c[r]}</em>`}</div>`; };
  const maxE = Math.max(1, Math.floor((S.size - 1) / 2));
  setHTML($('conf'), `<h2>這局幾個人${step('size', S.size, Math.max(2, S.ps.length), 11)}</h2>`
    + (set.auto ? `<p class="sub" style="margin:0;font-size:13px;color:var(--mute)">${S.size === 11 ? '官方只到 10 人，11 人局多一個忠臣' : S.size < 5 ? '官方至少要 5 人，這個人數適合測試' : S.size + ' 人的標準配置'}${host ? '，想換角色直接調下面' : ''}</p>` : host ? '<button type="button" class="link" style="padding:4px 0" data-k="auto" data-v="1">改回標準配置</button>' : '')
    + `<h2><span class="good">正義方</span><span class="nu" style="font-size:25px">${S.plan.good}</span></h2>` + ['merlin', 'percival', 'loyal'].map(row).join('')
    + `<h2><span class="evil">邪惡方</span>${step('evil', S.plan.evil, 1, maxE)}</h2>` + ['assassin', 'morgana', 'mordred', 'oberon'].map(row).join('') + (c.minion > 0 ? row('minion') : '')
    + `<h2>其他規則</h2><div class="set${set.lady ? '' : ' nope'}">${emblem('lady', 'none')}<div><b>湖中女神</b><small>第 2、3、4 次任務後，查一個人的陣營</small></div>${sw('lady', set.lady, '湖中女神')}</div><div class="set${set.log ? '' : ' nope'}"><div class="em">${pic('t-yes')}</div><div><b>公開每個人的投票</b><small>關掉時只公布票數，結束後才公開</small></div>${sw('log', set.log, '公開每個人的投票')}</div>`
    + (c.oberon ? `<div class="set${set.seeOberon ? '' : ' nope'}">${emblem('merlin', 'none')}<div><b>梅林看得到奧伯倫</b><small>關掉後，梅林不知道奧伯倫是壞人</small></div>${sw('seeOberon', set.seeOberon, '梅林看得到奧伯倫')}</div>` : ''));
}
$('conf').addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (b && !b.disabled) act('set', { k: b.dataset.k, v: Number(b.dataset.v) }); });

// ---------- 規則 ----------
const TEAMS = { 2: [1, 1, 1, 2, 2], 3: [1, 2, 2, 2, 2], 4: [2, 2, 2, 3, 3], 5: [2, 3, 2, 3, 3], 6: [2, 3, 4, 3, 4], 7: [2, 3, 3, 4, 4], 8: [3, 4, 4, 5, 5], 9: [3, 4, 4, 5, 5], 10: [3, 4, 4, 5, 5], 11: [3, 4, 4, 5, 5] }, EV = { 2: 1, 3: 1, 4: 1, 5: 2, 6: 2, 7: 3, 8: 3, 9: 3, 10: 4, 11: 4 };
function rulesHTML() {
  const c = S ? S.plan.count : null, set = S ? S.set : { seeOberon: true }, bl = c ? blind(set, c) : ['莫德雷德'];
  const merlin = '看得到壞人' + (bl.length ? `，除了${bl.join('和')}` : '') + '。要引導大家，又不能讓刺客發現。';
  return '<div class="doc">' + (c ? `<h2>這局的角色</h2><div class="inrole">${ORDER.filter(r => c[r] > 0).map(r => `<span class="${R[r].s === 'good' ? 'g' : 'e'}">${tag(r)}${c[r] > 1 ? ' ×' + c[r] : ''}</span>`).join('')}</div>` : '')
    + `<h2>怎麼算贏</h2><p><b class="good">正義方</b>：完成三次任務，而且梅林沒被刺客認出來。</p><p><b class="evil">邪惡方</b>：破壞三次任務，或讓連續五組人被否決，或在最後刺中梅林。</p>`
    + `<h2>一次任務怎麼進行</h2><ol><li>皇冠在誰頭上，誰就是隊長。隊長選人出任務，可以選自己。</li><li>隊長不投票，其他人投贊成或反對，投完一起公布票數。限時 30 秒，沒投算棄權。贊成比反對多才通過，平手算否決。</li><li>沒通過，皇冠交給下一位，重新選人。同一次任務連續五組人被否決，邪惡方直接獲勝。</li><li>通過後，隊員各出一張任務卡。好人只能出成功，壞人可以出成功或失敗。</li><li>卡片混在一起翻開，只看得到有幾張失敗。有一張失敗，任務就失敗。</li></ol><p>每次出任務的名單和結果都在「任務紀錄」。誰投贊成、誰投反對不公開，只公布票數，整局結束後才看得到。房主可以改成全程公開。</p><p>有人離線時不會卡住：輪到他當隊長就換下一位，輪到他出任務就算成功。</p>`
    + `<h2>最後的刺殺</h2><p>完成三次任務後，壞人亮出身分一起討論，由刺客指認一個人。那個人是梅林，邪惡方反敗為勝；不是的話，正義方獲勝。</p>`
    + `<h2>每次任務幾個人</h2><table><tr><th>人數</th><th>好／壞</th><th>一</th><th>二</th><th>三</th><th>四</th><th>五</th></tr>${Object.keys(TEAMS).filter(n => n >= 5 || (S && S.size === Number(n))).map(n => `<tr${S && S.size === Number(n) ? ' class="hl"' : ''}><td>${n}</td><td>${n - EV[n]}／${EV[n]}</td>${TEAMS[n].map(x => `<td>${x}</td>`).join('')}</tr>`).join('')}</table><p>7 人以上的第四次任務，要兩張失敗才算失敗。11 人和不到 5 人是自訂規則，官方只有 5 到 10 人。</p>`
    + `<h2>角色</h2>${ORDER.map(r => `<div class="role">${emblem(r)}<div><h3 class="${R[r].s}">${R[r].n}</h3><p>${r === 'merlin' ? merlin : r === 'mordred' ? '梅林看不到他。' : R[r].short + '。'}</p><p class="lore">${R[r].lore}</p></div></div>`).join('')}`
    + `<h2>湖中女神</h2><p>房主可以選擇要不要用。一開始在第一位隊長的右手邊，第二、三、四次任務後，拿著的人查一個人屬於哪一方，然後交給被查的人。拿過的人不能再被查。結果只有查的人看得到，要不要說實話由他決定。</p></div>`;
}
// ---------- 任務紀錄 ----------
function logHTML() {
  const done = S.hist.filter(x => x.ok && x.r < ringN), face = (i, c) => `<span class="pm${c || ''}">${c ? pic('crown', 'pc') : ''}${shield(S.ps[i].sh)}<small>${esc(name(i))}</small></span>`;
  let h = '';
  // 每次任務：誰派的、誰去了、結果
  for (const x of done) {
    const q = S.quests[x.r], l = S.lady && x.r >= 1 ? S.lady.log[x.r - 1] : null;
    h += `<section class="qr ${q.ok ? 'ok' : 'no'}"><h3><i>${use(q.ok ? 'e-loyal' : 'e-fail')}</i><span class="ti">第${CN[x.r + 1]}次任務${q.ok ? '成功' : '失敗'}</span><small>${q.fails ? q.fails + ' 張失敗' : '沒有人出失敗'}</small></h3><div class="who">${x.team.map(i => face(i, i === x.l ? ' cap' : '')).join('')}</div>`
      + (x.team.includes(x.l) ? '' : `<p>隊長 ${esc(name(x.l))} 派的，自己沒去</p>`) + (x.t ? `<p>前面有 ${x.t} 組被否決</p>` : '') + (l ? `<p>任務後，${esc(name(l.by))} 用湖中女神查了 ${esc(name(l.who))}</p>` : '') + '</section>';
  }
  if (!h) h = '<p style="margin:0">還沒有人出過任務。每次任務結束後，這裡會記下誰去了、有幾張失敗。</p>';
  if (!S.log || !S.hist.length) return h;
  const n = S.ps.length;
  h += `<h3 class="ti sec">投票紀錄</h3><div class="key"><span class="log" style="display:flex"><b class="y" style="min-height:0;border:0"><i></i></b>贊成</span><span class="log" style="display:flex"><b class="x" style="min-height:0;border:0"><i></i></b>反對</span><span>金底：出任務</span><span>上緣金線：隊長</span></div><div class="log" style="grid-template-columns:30px repeat(${n},1fr)"><div class="hd"></div>` + S.ps.map((p, i) => `<div class="hd"${i === S.me ? ' style="font-weight:700"' : ''}>${shield(p.sh)}${esc([...p.n].slice(0, 2).join(''))}</div>`).join('');
  S.hist.forEach(x => {
    if (x.ok && x.r >= ringN && x.r < S.quests.length) return;
    h += `<div class="k">${x.r + 1}-${x.t + 1}</div>` + S.ps.map((p, i) => { const v = { 1: ['y', '贊成'], 0: ['x', '反對'], '.': ['q', '棄權'] }[x.v[i]] || ['', '隊長']; return `<div class="${v[0]}${x.team.includes(i) ? ' t' : ''}${x.l === i ? ' l' : ''}" role="img" aria-label="${esc(p.n)}${v[1]}${x.team.includes(i) ? '，出任務' : ''}">${v[0] ? '<i></i>' : ''}</div>`; }).join('');
  });
  return h + '</div>';
}

// ---------- 面板 ----------
let sheet = '', sheetArg = 0, armed = '', armT = 0;
const armBtn = (k, t, sure) => `<button type="button" class="btn${armed === k ? ' arm' : ''}" data-m="${k}" data-sure="1">${armed === k ? sure : t}</button>`;
function openSheet(k, arg) { sheet = k; sheetArg = arg; armed = ''; $('shB').__h = null; renderSheet(); $('sheet').inert = false; $('sheet').classList.add('in'); $('shB').scrollTop = 0; if (k === 'chat') { drawChat(); markRead(); } }
function closeSheet() { if (!sheet) return; sheet = ''; $('sheet').classList.remove('in'); $('sheet').inert = true; if (document.activeElement) document.activeElement.blur(); }
function renderSheet() {
  if (!sheet) return; if (!S && sheet !== 'rules') return closeSheet(); if (S && sheet === 'seat' && (S.phase !== 'lobby' || !S.ps[sheetArg])) return closeSheet();
  const c = sheet === 'chat'; show('shB', !c); show('msgs', c); show('say', c && S.me >= 0); $('panel').classList.toggle('tall', c || sheet === 'rules');
  $('shT').textContent = { rules: '規則', log: '任務紀錄', chat: S && S.phase === 'stab' && S.me >= 0 && S.roles[S.me] ? '聊天（只有壞人看得到）' : '聊天', menu: '房主', seat: S && sheet === 'seat' ? name(sheetArg) : '' }[sheet];
  if (sheet === 'rules') setHTML($('shB'), rulesHTML());
  if (sheet === 'log') { if (!S.hist) return closeSheet(); setHTML($('shB'), logHTML()); }
  if (sheet === 'menu') setHTML($('shB'), '<div class="stack">' + armBtn('again', '結束這局，回到等待室', '再按一次，這局就結束') + '</div>');
  if (sheet === 'seat') { const i = sheetArg; setHTML($('shB'), '<div class="stack">' + (i === S.me ? `<button type="button" class="btn pri" data-m="face">${Face.has() ? '換頭像' : '自拍當頭像'}</button>` : '') + '<button type="button" class="btn" data-m="swap">跟別人換位子</button>' + (i === S.me ? '' : (S.ps[i].bot ? '' : '<button type="button" class="btn" data-m="host">讓他當房主</button>') + armBtn('kick', '請他離開', '再按一次，請他離開')) + '<p style="margin:0;font-size:13px;color:var(--mute)">隊長會照桌上的順序，順時針輪流。</p></div>'); }
}
$('shB').addEventListener('click', e => {
  const b = e.target.closest('[data-m]'); if (!b) return; const m = b.dataset.m;
  if (b.dataset.sure && armed !== m) { armed = m; clearTimeout(armT); armT = setTimeout(() => { armed = ''; renderSheet(); }, 3000); return renderSheet(); }
  const i = sheetArg; closeSheet(); if (m === 'face') return Face.open(); if (m === 'swap') { swapFrom = i; return render(); } act(m, { i });
});
$('shX').onclick = closeSheet; $('sheet').addEventListener('click', e => { if (e.target === $('sheet')) closeSheet(); });
$('ruleBtn').onclick = $('ruleT').onclick = () => openSheet('rules'); $('logBtn').onclick = () => openSheet('log'); $('chatBtn').onclick = () => openSheet('chat'); $('menuBtn').onclick = () => openSheet('menu');
let leaveT = 0;
$('leaveBtn').onclick = async () => {
  const b = $('leaveBtn'); if (S.phase !== 'lobby' && S.phase !== 'over' && S.me >= 0 && !b.classList.contains('arm')) { b.classList.add('arm'); b.textContent = '確定離開？'; clearTimeout(leaveT); leaveT = setTimeout(() => { b.classList.remove('arm'); b.textContent = '離開'; }, 3000); return; }
  clearTimeout(leaveT); b.classList.remove('arm'); b.textContent = '離開'; try { await api('leave'); } catch (e) {} goHome();
};

// ---------- 聊天 ----------
const chat = []; let readId = 0;
const QUICK = ['我是好人', '這組可以', '這組有鬼', '誰投反對？', '相信我', '隊長先說', '不要帶他'];
setHTML($('quick'), QUICK.map(q => `<button type="button">${q}</button>`).join(''));
function onChat(x) {
  if (x.all) { chat.length = 0; chat.push(...x.all); const r = Number(LS.get('av-read-' + room)) || 0; readId = r; }
  else { chat.push(x.m); if (chat.length > 200) chat.shift(); if (sheet !== 'chat' && S) { const i = S.ps.findIndex(p => p.sh === x.m.sh); if (i >= 0 && !reving) main.bubble(i, x.m.t, x.m.ev, () => openSheet('chat')); } }
  if (sheet === 'chat') { drawChat(); markRead(); } renderChatBtn();
}
function markRead() { readId = chat.length ? chat[chat.length - 1].id : 0; LS.set('av-read-' + room, readId); renderChatBtn(); }
function renderChatBtn() { const n = chat.filter(m => m.id > readId).length; setHTML($('chatBtn'), use('i-chat') + '<span>聊天</span>' + (n ? `<i>${n > 99 ? '99+' : n}</i>` : '')); }
function drawChat() { setHTML($('msgs'), chat.length ? chat.map(m => `<div class="m${m.ev ? ' bad' : ''}">${shield(m.sh, m.n)}<div><b>${esc(m.n)}</b><span>${esc(m.t)}</span></div></div>`).join('') : '<p style="margin:0;color:var(--mute)">還沒有人說話。訊息也會從桌上那個人的位置冒出來。</p>'); $('msgs').scrollTop = 1e9; }
async function send(t) { if (!t.trim()) return; try { await api('chat', { t }); } catch (e) { closeSheet(); fail(e.message); } }
$('sayF').addEventListener('submit', e => { e.preventDefault(); const t = $('sayI').value; $('sayI').value = ''; send(t); });
$('quick').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { send(b.textContent); closeSheet(); } });
// 手機鍵盤打開時，把畫面縮到鍵盤上方
if (window.visualViewport) { const fit = () => { $('app').style.height = visualViewport.height < innerHeight - 80 ? visualViewport.height + 'px' : ''; scrollTo(0, 0); }; visualViewport.addEventListener('resize', fit); }

// ---------- 語音 ----------
// 說話的人盾牌會跟著音量發光：talk[盾牌] = { to: 目標音量, v: 現在音量, end: 最晚什麼時候熄掉 }
const talk = {}; let glowing = false, lockT = 0;
function setTalk(sh, lv) { const t = talk[sh]; if (lv < 0) { if (t) t.end = Date.now() + 120; return; } talk[sh] = { v: t ? t.v : 0, to: lv, end: Date.now() + 700 }; if (!glowing) { glowing = true; requestAnimationFrame(glow); } }
function glow() {
  const now = Date.now(); let any = false; for (const k in talk) if (now > talk[k].end) delete talk[k];
  (main.s || []).forEach((b, i) => {
    const p = S && S.ps[i], t = p && talk[p.sh];
    if (!t) { if (b.hasAttribute('data-talk')) { b.removeAttribute('data-talk'); b.style.removeProperty('--lv'); } return; }
    any = true; t.v += (t.to - t.v) * (t.to > t.v ? .45 : .12); b.setAttribute('data-talk', ''); b.style.setProperty('--lv', t.v.toFixed(3));
    if (i === S.me) $('micBtn').style.setProperty('--lv', t.v.toFixed(3));
  });
  if (any) requestAnimationFrame(glow); else { glowing = false; for (const k in talk) delete talk[k]; }
}
Voice.hook = {
  note: (t, soft) => { if (S) fail(t, soft); },
  level: setTalk,
  self: lv => { if (S && S.ps[S.me]) setTalk(S.ps[S.me].sh, lv); },
  locked: () => { if (Date.now() - lockT > 20000 && S) { lockT = Date.now(); fail('點一下畫面，就能聽到大家說話', true); } },
  state: st => {
    const b = $('micBtn'); b.dataset.st = st; $('micT').textContent = st === 'on' ? '放開結束' : st === 'ask' ? '開啟中' : '按住說話'; if (st !== 'on') b.style.removeProperty('--lv');
    if (st === 'on') { try { navigator.vibrate && navigator.vibrate(18); } catch (e) {} if (S && S.phase === 'stab' && S.roles[S.me]) fail('現在只有壞人聽得到你說話', true); }
  },
};
{
  const b = $('micBtn'); let id = null;
  const end = () => { if (id === null) return; id = null; Voice.release(); };
  // 新的第一根手指碰到畫面，代表之前那根早就放開了（只是手機沒通知）
  document.addEventListener('pointerdown', e => { if (id !== null && e.isPrimary && e.pointerId !== id) end(); }, true);
  b.addEventListener('pointerdown', e => { if (e.button > 0) return; if (id !== null) end(); id = e.pointerId; try { b.setPointerCapture(id); } catch (x) {} Voice.press(); });
  for (const t of ['pointerup', 'pointercancel']) document.addEventListener(t, e => { if (e.pointerId === id) end(); }, true);
  b.addEventListener('lostpointercapture', e => { if (e.pointerId === id) end(); });
  for (const t of ['touchend', 'touchcancel']) document.addEventListener(t, e => { if (![...e.touches].some(x => b.contains(x.target))) end(); }, true);
  for (const t of ['blur', 'pagehide']) addEventListener(t, end);
  document.addEventListener('visibilitychange', () => { if (document.hidden) end(); });
  // 一邊按著說話，一邊用另一隻手指按別的按鈕：手機瀏覽器不會送出點擊，所以自己補
  let other = null;
  document.addEventListener('pointerdown', e => { other = id !== null && e.pointerType === 'touch' && e.pointerId !== id && !b.contains(e.target) ? { id: e.pointerId, el: e.target.closest('button') } : null; }, true);
  document.addEventListener('pointerup', e => {
    const o = other; if (!o || o.id !== e.pointerId) return; other = null; const at = document.elementFromPoint(e.clientX, e.clientY);
    if (o.el && !o.el.disabled && o.el.contains(at) && !o.el.hasAttribute('data-hold')) { o.el.click(); o.el.__at = Date.now(); }
  }, true);
  document.addEventListener('click', e => { const el = e.isTrusted && e.target.closest('button'); if (el && Date.now() - (el.__at || 0) < 600) { e.stopImmediatePropagation(); e.preventDefault(); } }, true); // 有送的瀏覽器就不要算兩次
  b.addEventListener('contextmenu', e => e.preventDefault());
  b.addEventListener('keydown', e => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); id = 'key'; Voice.press(); } });
  b.addEventListener('keyup', () => { if (id === 'key') end(); }); b.addEventListener('blur', () => { if (id === 'key') end(); });
}
function setMute(on) { Voice.mute(on); LS.set('av-mute', on ? '1' : '0'); const b = $('spkBtn'); b.setAttribute('aria-pressed', !on); b.innerHTML = use(on ? 'i-mute' : 'i-spk'); }
$('spkBtn').onclick = () => { const on = LS.get('av-mute') !== '1'; setMute(on); fail(on ? '已關掉語音，聽不到大家說話' : '已打開語音', true); };
setMute(LS.get('av-mute') === '1');

// ---------- 首頁 ----------
let introDone = false;
const myName = () => LS.get('av-name') || LS.get('1a1b-name') || '';
function renderHome() {
  hero.update({ seats: [...Array(10)].map((_, i) => ({ sh: i, src: i ? '' : Face.home() })), rot: 0, hub: '<span class="ti foil">阿瓦隆</span>', leader: 5, intro: !introDone, big: true }); introDone = true;
  const err = homeMsg ? `<p class="err" role="alert">${esc(homeMsg)}</p>` : '', nm = `<div class="who1"><button type="button" class="fc" data-h="face" aria-label="${Face.home() ? '換頭像' : '自拍當頭像'}">${Face.home() ? shot(Face.home()) : pic('frame') + pic('cam', 'cm')}</button><div><input type="text" id="nm" maxlength="10" placeholder="你的名字" aria-label="你的名字" autocomplete="nickname"><p>${Face.home() ? '點照片可以重拍或拿掉' : '點相機自拍當頭像，不拍也可以'}</p></div></div>`, typed = { nm: ($('nm') && $('nm').value) || myName(), cd: $('cd') ? $('cd').value : '' };
  const h = invite
    ? `<p class="inv ti"><span class="nm">${esc(invite.host)}</span> 邀你坐上圓桌</p>` + err + nm + `<button type="button" class="btn pri" data-h="join" data-v="${invite.code}">${invite.wait && invite.n < invite.size ? '入座' : '進去旁觀'}</button><p class="sub" style="margin:0;text-align:center;font-size:13px;color:var(--mute)">房號 ${invite.code}，${invite.n} / ${invite.size} 人${invite.wait ? '' : '，已經開始了'}</p><button type="button" class="link" data-h="home">我要自己開房間</button>`
    : err + nm + '<button type="button" class="btn pri" data-h="create">開房間</button>'
      + `<div class="row code"><input type="text" id="cd" maxlength="4" placeholder="輸入房號" aria-label="房號" autocomplete="off" autocapitalize="characters"><button type="button" class="btn" data-h="code">加入</button></div>`
      + (roomList.length ? `<p class="lb">正在開的房間</p><div class="rooms">${roomList.map(r => `<button type="button" data-h="join" data-v="${r.code}"><b>${esc(r.host)} 的房間</b><span${r.mine ? ' class="on"' : ''}>${r.mine ? '回到你的位子' : r.wait ? `${r.n} / ${r.size} 人` : '進行中，可旁觀'}</span></button>`).join('')}</div>` : '')
      + '<button type="button" class="link" data-h="rules">第一次玩，先看規則</button>';
  const f = document.activeElement && ['nm', 'cd'].includes(document.activeElement.id) ? document.activeElement.id : ''; // 正在打字就先不要重畫
  if (f && !homeMsg) return; if (setHTML($('homeIn'), h)) for (const k in typed) if ($(k)) $(k).value = typed[k];
}
async function loadHome() { if (room) return; try { roomList = (await api('list')).rooms; if (!S && !room && !invite) renderHome(); } catch (e) {} }
setInterval(() => { if (!room && !document.hidden) loadHome(); }, 6000);
// 主機剛重開的那幾秒會找不到房間：玩過這局的手機先把進度帶回去再進，拿著連結的人等一下再試
async function joinRoom(code, nm) {
  for (let n = 0; ; n++) {
    try { return await api('join', { room: code, name: nm }); } catch (e) {
      const s = snapGet(), mine = s && s.room === code; if (n > 2 || !/找不到這個房間/.test(e.message) || !(mine || invite)) throw e;
      if (mine) await api('restore', { room: code, b: s.b }).catch(() => {}); if (n) await new Promise(k => setTimeout(k, 1500));
    }
  }
}
$('homeIn').addEventListener('click', async e => {
  const b = e.target.closest('[data-h]'); if (!b || b.disabled) return; const h = b.dataset.h;
  if (h === 'face') return Face.open(); if (h === 'rules') return openSheet('rules'); if (h === 'home') { invite = null; homeMsg = ''; try { history.replaceState(null, '', '/avalon'); } catch (x) {} return renderHome(); }
  const nm = $('nm').value.trim(), code = h === 'code' ? $('cd').value.trim().toUpperCase() : b.dataset.v; homeMsg = '';
  if (!nm) { homeMsg = '先輸入你的名字'; renderHome(); $('nm').focus(); return; }
  if (h === 'code' && code.length !== 4) { homeMsg = '房號是 4 個字'; return renderHome(); }
  if (room) return; b.disabled = true; LS.set('av-name', nm); // 已經在進房間了，連點不會開出兩間
  try { const j = h === 'create' ? await api('create', { name: nm }) : await joinRoom(code, nm); if (document.activeElement) document.activeElement.blur(); enter(j.code); }
  catch (x) { homeMsg = x.message; }
  b.disabled = false; if (!room) renderHome(); // 一定要還原：離開後回到首頁，畫面沒變就不會重畫，按鈕會一直按不動
});
$('homeIn').addEventListener('keydown', e => { if (e.key !== 'Enter' || e.isComposing) return; const q = e.target.id === 'cd' ? '[data-h=code]' : invite ? '[data-h=join]' : ''; if (q) $('homeIn').querySelector(q).click(); });

Face.dress();
(async function boot() {
  const r = (new URLSearchParams(location.search).get('r') || LS.get('av-room') || '').toUpperCase();
  if (/^[A-Z0-9]{4}$/.test(r)) {
    // 網路不穩、主機剛重開、別人正在把進度帶回來：多試幾次，不要一次不行就說房間關了
    for (let n = 0, shut = 0; ; n++) {
      room = r; let j = null;
      try { j = await api('look'); const s = snapGet(); if (!j.exists && s && s.room === r && (await api('restore', { b: s.b })).ok) return enter(r); } catch (e) { j = null; }
      if (j && j.exists && j.me) return enter(r);
      room = ''; if (j && j.exists) { invite = j; break; }
      if (j && ++shut > 1) { LS.del('av-room'); if (location.search) homeMsg = '這個房間已經關閉，可以自己開一間'; break; }
      if (!j && n > 5) { homeMsg = '連不上，請重新整理'; break; }
      if (n === 1) $('homeIn').innerHTML = '<p class="sub" style="text-align:center">正在連回房間</p>';
      await new Promise(k => setTimeout(k, j ? 1200 : 1500));
    }
  }
  renderHome(); loadHome();
})();
