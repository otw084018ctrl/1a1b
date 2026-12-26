'use strict';
// 按住說話。開麥克風、送出去、把別人的聲音播出來；畫面怎麼變由 app.js 決定
const Voice = (() => {
  const Ctx = window.AudioContext || window.webkitAudioContext, able = !!(Ctx && window.AudioWorkletNode && window.WebSocket);
  let ws = null, room = '', cid = '', again = 0, wait = 1000, muted = false, hook = {};
  let out = null, mix = null, vol = null, booting = null;           // 播放
  // 錄音。want：現在按著的是第幾次按（0 = 沒按）；sending：正在送聲音。只有 halt() 會停，而且沒按著就一定會停
  let mic = null, opening = null, want = 0, seq = 0, sending = false, away = false, closeT = 0, maxT = 0, tailT = 0;

  // ---------- 連線 ----------
  function join(r, c) { if (!able || (room === r && ws)) return; leave(); room = r; cid = c; link(); }
  function leave() { want = 0; halt(); closeMic(); room = ''; clearTimeout(again); if (ws) { const w = ws; ws = null; w.close(); } }
  function link() {
    clearTimeout(again); if (!room) return;
    const w = ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/avalon/voice?cid=' + cid + '&room=' + room); w.binaryType = 'arraybuffer';
    w.onopen = () => { wait = 1000; };
    w.onmessage = e => { if (w === ws && e.data instanceof ArrayBuffer) got(new Uint8Array(e.data)); };
    w.onclose = () => { if (w !== ws) return; ws = null; want = 0; halt(); again = setTimeout(link, wait); wait = Math.min(15000, wait * 1.8); };
  }
  const live = () => !!ws && ws.readyState === 1;
  function got(d) {
    if (d[0] === 3) { want = 0; halt(); return hook.note('太多人同時講話，等一下再說'); }
    const id = d[1];
    if (d[0] === 0) { if (mix) mix.port.postMessage([id, null]); return hook.level(id, -1); }
    hook.level(id, d[5] / 255);
    if (muted) return;
    if (!mix || out.state !== 'running') { hook.locked(); return; }
    const b = d.buffer.slice(2); mix.port.postMessage([id, b], [b]);
  }

  // ---------- 播放 ----------
  // 手機規定要點過畫面才能出聲，所以在第一次點擊時準備好
  async function unlock() {
    if (!able || !room) return;
    if (out) { if (out.state !== 'running' && out.state !== 'closed') out.resume().catch(() => {}); return; }
    if (booting) return; booting = true;
    try {
      const c = new Ctx({ latencyHint: 'interactive' }); c.resume().catch(() => {}); await c.audioWorklet.addModule('/avalon/voice-worklet.js');
      const m = new AudioWorkletNode(c, 'mix', { numberOfInputs: 0, outputChannelCount: [2] }), lp = c.createBiquadFilter(), g = c.createGain(); lp.type = 'lowpass'; lp.frequency.value = 7400;
      m.connect(lp); lp.connect(g); g.connect(c.destination); out = c; mix = m; vol = g; g.gain.value = muted ? 0 : 1;
    } catch (e) { console.warn('voice', e); }
    booting = null;
  }
  const setVol = v => { if (vol) vol.gain.setTargetAtTime(v, out.currentTime, .03); };
  function mute(on) { muted = on; setVol(on ? 0 : 1); }

  // ---------- 錄音 ----------
  // 不管按幾次，同一時間只會開一支麥克風
  function openMic() {
    clearTimeout(closeT); if (mic) return Promise.resolve(mic);
    if (!opening) opening = acquire().finally(() => { opening = null; });
    return opening;
  }
  function drop(m) { m.s.getTracks().forEach(t => { t.onended = null; t.stop(); }); m.c.close().catch(() => {}); }
  async function acquire() {
    const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    const c = new Ctx(), m = { s, c, cap: null }; // 開麥克風後手機可能換取樣率，所以每次都用新的
    try {
      await c.audioWorklet.addModule('/avalon/voice-worklet.js'); if (c.state !== 'running') await Promise.race([c.resume(), new Promise(r => setTimeout(r, 800))]);
      const src = c.createMediaStreamSource(s), a = c.createBiquadFilter(), b = c.createBiquadFilter(), hp = c.createBiquadFilter(), cap = m.cap = new AudioWorkletNode(c, 'cap'), z = c.createGain();
      a.type = b.type = 'lowpass'; a.frequency.value = b.frequency.value = 7000; a.Q.value = .54; b.Q.value = 1.31; hp.type = 'highpass'; hp.frequency.value = 90; z.gain.value = 0;
      src.connect(hp); hp.connect(a); a.connect(b); b.connect(cap); cap.connect(z); z.connect(c.destination);
      cap.port.onmessage = e => {
        if (!sending || mic !== m) return cap.port.postMessage(false); // 沒在講話就叫它停，聲音一律不送
        if (!live()) return; hook.self(new Uint8Array(e.data)[3] / 255); if (ws.bufferedAmount < 24000) ws.send(e.data);
      };
      s.getAudioTracks()[0].onended = () => { want = 0; halt(); if (mic === m) closeMic(); };
      if (!room || document.hidden) { drop(m); throw new DOMException('left', 'AbortError'); }
      return mic = m;
    } catch (e) { drop(m); throw e; }
  }
  function closeMic() { clearTimeout(closeT); if (!mic) return; const m = mic; mic = null; drop(m); }
  const rest = () => { clearTimeout(closeT); closeT = setTimeout(() => { if (!want && !sending) closeMic(); }, 45000); }; // 一陣子沒講就關掉麥克風

  async function press() {
    const me = want = ++seq; clearTimeout(tailT); tailT = 0;
    if (sending) return go(); // 剛放開又按：接著講
    const no = t => { want = 0; hook.state(''); hook.note(t); };
    if (!able || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return no(window.isSecureContext ? '這個瀏覽器不能用麥克風，改用 Safari 或 Chrome 打開' : '要用 https 開頭的網址才能說話');
    const fresh = !mic, t0 = Date.now(); if (fresh) { away = false; hook.state('ask'); }
    try { await openMic(); } catch (e) {
      if (want && want !== me) return; if (e.name === 'AbortError') { want = 0; return hook.state(''); }
      return no(e.name === 'NotAllowedError' || e.name === 'SecurityError' ? '麥克風沒有開放，到瀏覽器設定允許這個網站使用' : e.name === 'NotFoundError' ? '找不到麥克風' : '麥克風打不開，關掉其他在用麥克風的 App 再試');
    }
    if (want && want !== me) return; // 後面又按了一次，交給那一次
    // 中間跳過權限視窗的話，手機常常不會通知「手指放開了」，所以不自動開始，請他再按一次
    if (!want || (fresh && (away || Date.now() - t0 > 1200))) { want = 0; hook.state(''); rest(); if (fresh) hook.note('麥克風開好了，按住就能說話', true); return; }
    if (!live()) { rest(); return no('語音還在連線，等幾秒再試'); }
    go();
  }
  function go() {
    sending = true; mic.cap.port.postMessage(true); if (!muted) setVol(.18); // 自己講話時把別人調小聲，避免回音
    hook.state('on'); clearTimeout(maxT); maxT = setTimeout(() => { release(); hook.note('一次最多講 60 秒，放開再按'); }, 60000);
  }
  function release() { want = 0; clearTimeout(maxT); hook.state(''); if (sending && !tailT) tailT = setTimeout(halt, 160); } // 最後一個字不要被切掉
  function halt() {
    clearTimeout(tailT); clearTimeout(maxT); tailT = 0; if (!sending) return; sending = false;
    if (mic) mic.cap.port.postMessage(false); if (live()) ws.send('off'); hook.self(-1); hook.state(''); if (!muted) setVol(1); rest();
  }
  setInterval(() => { if (sending && !want && !tailT) halt(); }, 400); // 保險：沒按著就不該在送
  for (const t of ['pointerup', 'touchend', 'click', 'keydown']) addEventListener(t, unlock, { passive: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { away = true; want = 0; halt(); closeMic(); } else if (out && out.state !== 'running') out.resume().catch(() => {}); });
  addEventListener('blur', () => { away = true; });
  return { join, leave, press, release, mute, set hook(h) { hook = h; }, get debug() { return { out, mix, vol, mic, want, sending, live: live() }; } };
})();
