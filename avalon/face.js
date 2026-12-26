'use strict';
// 自拍頭像。照片在手機上裁好、壓到十幾 KB 才送出去；伺服器只放在記憶體，只給同桌的人，離開或關房就刪。
// 每支手機收到照片後，自己把它嵌進黃銅盾牌裡。
const Face = (() => {
  const W = 240, H = 276, SHOW = 264, edge = new Path2D('M2 2H38V22C38 33 30 40.5 20 44.5 10 40.5 2 33 2 22Z'); // 和盾牌圖同一個外框（40×46）
  const el = id => document.getElementById(id), clamp = (x, a, b) => Math.min(b, Math.max(a, x)), nap = ms => new Promise(r => setTimeout(r, ms));
  const load = src => new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => no(new Error('圖片打不開')); im.src = src; });
  const make = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  let kept = null; const rim = () => kept || (kept = load(A('frame')).catch(e => { kept = null; throw e; }));

  // ---------- 把照片嵌進盾牌 ----------
  function paint(cv, draw, frame) {
    const w = cv.width, h = cv.height, u = w / 40, g = cv.getContext('2d'), L = cv.__l || (cv.__l = make(w, h)), c = L.getContext('2d');
    const grad = (a, b) => { a.addColorStop(0, b[0]); a.addColorStop(1, b[1]); return a; };
    g.clearRect(0, 0, w, h); c.clearRect(0, 0, w, h); c.save(); c.setTransform(u, 0, 0, u, 0, 0); c.clip(edge); c.setTransform(1, 0, 0, 1, 0, 0);
    draw(c, w, h);
    c.globalCompositeOperation = 'soft-light'; c.fillStyle = 'rgba(255,176,86,.26)'; c.fillRect(0, 0, w, h); // 調成和桌上燈光一樣的暖色
    c.globalCompositeOperation = 'source-over'; const v = c.createRadialGradient(w * .5, h * .42, w * .24, w * .5, h * .45, w * .66); c.fillStyle = grad(v, ['rgba(24,12,4,0)', 'rgba(24,12,4,.62)']); c.fillRect(0, 0, w, h);
    c.fillStyle = grad(c.createLinearGradient(0, 0, w * .5, h * .5), ['rgba(255,250,232,.2)', 'rgba(255,250,232,0)']); c.fillRect(0, 0, w, h); // 琺瑯表面的反光
    c.restore(); c.save(); c.setTransform(u, 0, 0, u, 0, 0); c.globalCompositeOperation = 'destination-out'; c.lineWidth = 4; c.stroke(edge); c.restore(); // 邊緣藏在銅框底下
    g.drawImage(L, 0, 0); g.drawImage(frame, 0, 0, w, h);
  }
  async function forge(src) {
    const [im, frame] = await Promise.all([load(src), rim()]), cv = make(SHOW, SHOW * 46 / 40);
    paint(cv, (c, w, h) => c.drawImage(im, 0, 0, w, h), frame);
    return new Promise((ok, no) => cv.toBlob(b => (b ? ok(URL.createObjectURL(b)) : no(new Error('畫不出來'))), 'image/png'));
  }

  // ---------- 我的照片：只留在自己的手機 ----------
  let mine = null, homeUrl = '', sending = false, next = 0;
  const my = () => (mine === null ? (mine = LS.get('av-face') || '') : mine);
  async function keep(d) { mine = d; told = ''; LS.set('av-face-id', d ? '' : 'none'); if (d) LS.set('av-face', d); else LS.del('av-face'); await dress(); next = 0; if (S && S.me >= 0) { if (d) upload(); else api('face', { b: '' }).catch(() => fail('照片還沒拿掉，再試一次')); } }
  async function dress() { const old = homeUrl; try { homeUrl = my() ? await forge(my()) : ''; } catch (e) { homeUrl = ''; } if (!S && el('homeIn').__h) renderHome(); if (old) URL.revokeObjectURL(old); }
  let told = ''; // 傳不上去只提醒一次，不要一直跳
  async function upload() {
    if (sending || !my()) return; sending = true; let bad = '';
    for (let n = 0; n < 5 && my() && room; n++) {
      const d = my(), at = room;
      try { const j = await api('face', { b: d.split(',')[1] }); bad = ''; if (my() === d && room === at) { LS.set('av-face-id', j.id); break; } } catch (e) { bad = e.message; if (S && S.me < 0) break; }
      await nap(1500);
    }
    if (bad) { next = Date.now() + 15000; if (told !== my() && room) { told = my(); fail('頭像沒傳上去：' + bad); } } sending = false;
  }

  // ---------- 同桌的照片 ----------
  const got = new Map(); // 盾牌 → { id, url }
  const drop = k => { const o = got.get(k); got.delete(k); if (o && o.url) URL.revokeObjectURL(o.url); };
  function sync(s) {
    const me = s.me >= 0 ? s.ps[s.me] : null;
    if (me && !sending && Date.now() > next) { // 剛入座、主機重開過，或在外面換過照片：桌上的和手機裡的不一樣就補送
      if (my() ? !me.f || me.f !== LS.get('av-face-id') : false) upload();
      else if (!my() && me.f && LS.get('av-face-id') === 'none') { next = Date.now() + 5000; api('face', { b: '' }).catch(() => {}); }
    }
    const want = new Map(s.ps.filter(p => p.f).map(p => [p.sh, p.f]));
    for (const k of [...got.keys()]) if (!want.has(k)) drop(k);
    for (const [k, id] of want) if (!got.has(k) || got.get(k).id !== id) take(k, id, 0);
  }
  async function take(k, id, n) {
    const was = got.get(k), o = { id, url: was ? was.url : '' }; got.set(k, o);
    try {
      const r = await fetch('/avalon/f/' + id); if (!r.ok) throw new Error('沒有這張照片');
      const raw = URL.createObjectURL(await r.blob()); let u; try { u = await forge(raw); } finally { URL.revokeObjectURL(raw); }
      if (got.get(k) !== o) return URL.revokeObjectURL(u);
      const old = o.url; o.url = u; onFace(k); if (old) URL.revokeObjectURL(old);
    } catch (e) { if (got.get(k) === o && n < 4) setTimeout(() => { if (got.get(k) === o) take(k, id, n + 1); }, 2000 * (n + 1)); }
  }
  const clear = () => { for (const k of [...got.keys()]) drop(k); };

  // ---------- 拍照畫面 ----------
  let st = '', stream = null, still = null, raf = 0, run = 0, frame = null;
  const cv = () => el('camC'), vid = () => el('camV');
  const crop = s => { const bw = Math.min(s.w, s.h * W / H) / s.z, bh = bw * H / W; s.x = clamp(s.x, bw / 2, s.w - bw / 2); s.y = clamp(s.y, bh / 2, s.h - bh / 2); return [s.x - bw / 2, s.y - bh / 2, bw, bh]; };
  const put = (c, s, w, h) => { const r = crop(s); c.save(); if (s.mir) { c.translate(w, 0); c.scale(-1, 1); } c.drawImage(s.im, r[0], r[1], r[2], r[3], 0, 0, w, h); c.restore(); };
  const draw = s => { if (frame) paint(cv(), s ? (c, w, h) => put(c, s, w, h) : (c, w, h) => { c.fillStyle = '#0c1512'; c.fillRect(0, 0, w, h); }, frame); };
  const TXT = { ask: ['等相機打開', '跳出詢問時，選允許'], live: ['靠近一點，讓臉填滿盾牌', '桌上的頭像很小，臉大一點才認得出來'], still: ['這張可以嗎', '拖一下或兩指縮放，可以調位置'], have: ['你現在的頭像', ''], none: ['相機打不開', '到瀏覽器設定允許相機，或直接用手機的相機拍'] };
  function ui(x) {
    st = x; el('cam').dataset.st = x; el('camP').innerHTML = `<b>${TXT[x][0]}</b>${TXT[x][1] ? `<span>${TXT[x][1]}</span>` : ''}`;
    const b = (f, t, c) => `<button type="button" class="btn ${c || ''}" data-f="${f}">${t}</button>`;
    el('camB').innerHTML = x === 'live' || x === 'ask' ? `<button type="button" class="sht" data-f="shot" aria-label="拍照"${x === 'ask' ? ' disabled' : ''}>${pic('cam')}</button>`
      : `<div class="row">${x === 'still' ? b('redo', '重拍') + b('use', '就用這張', 'pri') : x === 'have' ? b('drop', '拿掉照片') + b('redo', '重拍', 'pri') : b('redo', '再試一次') + '<label class="btn pri">用手機相機拍<input type="file" id="camF" accept="image/*" capture="user"></label>'}</div>`;
  }
  function off() { run++; cancelAnimationFrame(raf); if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; vid().srcObject = null; }
  async function live() {
    off(); still = null; const me = run; ui('ask'); draw(null);
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('沒有相機');
      const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'user', width: { ideal: 960 }, height: { ideal: 960 } } });
      if (me !== run) return s.getTracks().forEach(t => t.stop());
      stream = s; const v = vid(); v.srcObject = s; await v.play(); if (me !== run) return;
      s.getVideoTracks()[0].addEventListener('ended', () => { if (me === run && st === 'live') { off(); ui('none'); draw(null); } });
      ui('live');
      let n = 0; const step = () => { if (me !== run) return; if (n++ % 2 === 0 && v.videoWidth && v.readyState > 1) draw(view(v, v.videoWidth, v.videoHeight, true)); raf = requestAnimationFrame(step); }; step();
    } catch (e) { if (me !== run) return; off(); ui('none'); draw(null); }
  }
  const view = (im, w, h, mir) => ({ im, w, h, x: w / 2, y: h * .47, z: mir ? 1.3 : 1.1, mir });
  // 太暗或太亮的照片拉回正常亮度（在餐廳、包廂拍常常很暗）
  function level(c) {
    const t = make(48, 48), g = t.getContext('2d'); g.drawImage(c, c.width * .2, c.height * .12, c.width * .6, c.height * .7, 0, 0, 48, 48);
    const p = g.getImageData(0, 0, 48, 48).data, y = []; for (let i = 0; i < p.length; i += 4) y.push(p[i] * .3 + p[i + 1] * .59 + p[i + 2] * .11); y.sort((a, b) => a - b);
    const lo = Math.min(45, y[Math.floor(y.length * .02)]), hi = Math.max(lo + 60, y[Math.floor(y.length * .98)]), k = Math.min(2.4, 232 / (hi - lo)), mid = clamp((y[y.length >> 1] - lo) * k / 255, .05, .95), gm = clamp(Math.log(.46) / Math.log(mid), .62, 1.18);
    const lut = new Uint8ClampedArray(256); for (let i = 0; i < 256; i++) lut[i] = 255 * Math.pow(clamp((i - lo) * k / 255, 0, 1), gm);
    const cx = c.getContext('2d'), d = cx.getImageData(0, 0, c.width, c.height), q = d.data; for (let i = 0; i < q.length; i += 4) { q[i] = lut[q[i]]; q[i + 1] = lut[q[i + 1]]; q[i + 2] = lut[q[i + 2]]; } cx.putImageData(d, 0, 0);
  }
  const freeze = (im, w, h, mir) => { const r = Math.min(1, 900 / Math.max(w, h)), c = make(Math.round(w * r), Math.round(h * r)); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); level(c); still = view(c, c.width, c.height, mir); ui('still'); draw(still); };
  async function shot() {
    const v = vid(), me = run, fl = el('camW'); if (st !== 'live' || !v.videoWidth) return; st = 'busy';
    fl.classList.add('v'); await nap(340); // 整個螢幕亮一下，當補光燈
    if (me === run) { const w = v.videoWidth, h = v.videoHeight, c = make(w, h); c.getContext('2d').drawImage(v, 0, 0); off(); freeze(c, w, h, true); try { navigator.vibrate && navigator.vibrate(15); } catch (e) {} }
    fl.classList.remove('v');
  }
  async function pick(f) { if (!f) return; const u = URL.createObjectURL(f), me = run; try { const im = await load(u); if (me === run) freeze(im, im.naturalWidth, im.naturalHeight, false); } catch (e) { fail('這張照片打不開，換一張試試'); } URL.revokeObjectURL(u); }
  // iPhone 會在照片前面加拍攝資訊，送出去之前先拿掉
  function lean(d) {
    try {
      const b = atob(d.split(',')[1]), w = i => (b.charCodeAt(i) << 8) | b.charCodeAt(i + 1); let out = b.slice(0, 2), i = 2;
      while (i + 4 < b.length && b.charCodeAt(i) === 0xff && b.charCodeAt(i + 1) !== 0xda) { const m = b.charCodeAt(i + 1), n = 2 + w(i + 2); if (!(m > 0xe0 && m <= 0xef && m !== 0xee) && m !== 0xfe) out += b.slice(i, i + n); i += n; }
      return 'data:image/jpeg;base64,' + btoa(out + b.slice(i));
    } catch (e) { return d; }
  }
  async function use() {
    const c = make(W, H), g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; put(g, still, W, H);
    let d = ''; for (let q = .86; q > .18; q -= .08) { d = lean(c.toDataURL('image/jpeg', q)); if (d.length < 21000) break; }
    close(); await keep(d);
  }
  async function open() {
    closeSheet(); if (document.activeElement) document.activeElement.blur(); off(); show('cam', true); anim(el('cam'), [{ opacity: 0 }, { opacity: 1 }], { duration: 200 }); el('camX').focus({ preventScroll: true });
    const me = run; ui(my() ? 'have' : 'ask');
    try { frame = await rim(); } catch (e) { return fail('圖片還沒載入，再試一次'); }
    if (me !== run) return; if (!my()) return live();
    try { const im = await load(my()); if (me === run) draw({ im, w: W, h: H, x: W / 2, y: H / 2, z: 1 }); } catch (e) { if (me === run) live(); }
  }
  function close() { if (!st) return; st = ''; off(); still = null; el('camW').classList.remove('v'); show('cam', false); }
  const isOpen = () => !!st;

  el('camX').onclick = close;
  el('camB').addEventListener('click', e => { const b = e.target.closest('[data-f]'); if (!b || b.disabled) return; const f = b.dataset.f; if (f === 'shot') shot(); else if (f === 'redo') live(); else if (f === 'use' && still) use(); else if (f === 'drop') { close(); keep(''); } });
  el('camB').addEventListener('change', e => { if (e.target.id === 'camF') pick(e.target.files[0]); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { if (st === 'live' || st === 'ask') off(); } else if ((st === 'live' || st === 'ask') && !stream) live(); });
  // 拍好後拖曳、兩指縮放
  const fg = new Map();
  cv().addEventListener('pointerdown', e => { if (st !== 'still') return; e.preventDefault(); fg.set(e.pointerId, [e.clientX, e.clientY]); try { cv().setPointerCapture(e.pointerId); } catch (x) {} });
  cv().addEventListener('pointermove', e => {
    const a = fg.get(e.pointerId); if (!a || !still) return; const n = [e.clientX, e.clientY], r = crop(still), f = r[2] / cv().clientWidth, o = [...fg].find(([i]) => i !== e.pointerId);
    if (o) { const d = p => Math.hypot(p[0] - o[1][0], p[1] - o[1][1]); still.z = clamp(still.z * d(n) / Math.max(1, d(a)), 1, 5); }
    const part = o ? .5 : 1; still.x -= (n[0] - a[0]) * f * part * (still.mir ? -1 : 1); still.y -= (n[1] - a[1]) * f * part; fg.set(e.pointerId, n); draw(still);
  });
  for (const t of ['pointerup', 'pointercancel']) cv().addEventListener(t, e => fg.delete(e.pointerId));
  cv().addEventListener('wheel', e => { if (st !== 'still') return; e.preventDefault(); still.z = clamp(still.z * Math.exp(-e.deltaY / 400), 1, 5); draw(still); }, { passive: false });

  return {
    sync, clear, open, close, isOpen, dress, has: () => !!my(), home: () => homeUrl,
    // n 有給的話，名字也要對得上（盾牌可能換人用了，舊訊息不能配上新的臉）
    of: (k, n) => { const o = got.get(k); return !o || !o.url || (n !== undefined && !(S && S.ps.some(p => p.sh === k && p.n === n))) ? '' : o.url; },
  };
})();
