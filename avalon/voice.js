'use strict';
// 按住說話。開麥克風、送出去、把別人的聲音播出來；畫面怎麼變由 app.js 決定
const Voice = (() => {
  const Ctx = window.AudioContext || window.webkitAudioContext, able = !!(Ctx && window.AudioWorkletNode && window.WebSocket);
  let ws = null, room = '', cid = '', again = 0, wait = 1000, muted = false, hook = {};
  let out = null, mix = null, vol = null, booting = null;           // 播放
  let mic = null, holding = false, talking = false, closeT = 0, maxT = 0, tailT = 0; // 錄音

  // ---------- 連線 ----------
  function join(r, c) { if (!able || (room === r && ws)) return; leave(); room = r; cid = c; link(); }
  function leave() { release(); closeMic(); room = ''; clearTimeout(again); if (ws) { const w = ws; ws = null; w.close(); } }
  function link() {
    clearTimeout(again); if (!room) return;
    const w = ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/avalon/voice?cid=' + cid + '&room=' + room); w.binaryType = 'arraybuffer';
    w.onopen = () => { wait = 1000; };
    w.onmessage = e => { if (w === ws && e.data instanceof ArrayBuffer) got(new Uint8Array(e.data)); };
    w.onclose = () => { if (w !== ws) return; ws = null; if (talking) release(); again = setTimeout(link, wait); wait = Math.min(15000, wait * 1.8); };
  }
  const live = () => !!ws && ws.readyState === 1;
  function got(d) {
    if (d[0] === 3) { release(); return hook.note('太多人同時講話，等一下再說'); }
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
  async function openMic() {
    clearTimeout(closeT); if (mic) return mic;
    const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    const c = new Ctx(); // 開麥克風後手機可能換取樣率，所以每次都用新的
    try {
      await c.audioWorklet.addModule('/avalon/voice-worklet.js'); if (c.state !== 'running') await Promise.race([c.resume(), new Promise(r => setTimeout(r, 800))]);
      const src = c.createMediaStreamSource(s), a = c.createBiquadFilter(), b = c.createBiquadFilter(), hp = c.createBiquadFilter(), cap = new AudioWorkletNode(c, 'cap'), z = c.createGain();
      a.type = b.type = 'lowpass'; a.frequency.value = b.frequency.value = 7000; a.Q.value = .54; b.Q.value = 1.31; hp.type = 'highpass'; hp.frequency.value = 90; z.gain.value = 0;
      src.connect(hp); hp.connect(a); a.connect(b); b.connect(cap); cap.connect(z); z.connect(c.destination);
      cap.port.onmessage = e => { if (!live()) return; hook.self(new Uint8Array(e.data)[3] / 255); if (ws.bufferedAmount < 24000) ws.send(e.data); };
      s.getAudioTracks()[0].onended = () => { release(); closeMic(); };
      return mic = { s, c, cap };
    } catch (e) { s.getTracks().forEach(t => t.stop()); c.close().catch(() => {}); throw e; }
  }
  function closeMic() { clearTimeout(closeT); if (!mic) return; const m = mic; mic = null; m.s.getTracks().forEach(t => { t.onended = null; t.stop(); }); m.c.close().catch(() => {}); }
  async function press() {
    if (holding) return; holding = true; clearTimeout(tailT);
    if (!able || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { holding = false; return hook.note(window.isSecureContext ? '這個瀏覽器不能用麥克風，改用 Safari 或 Chrome 打開' : '要用 https 開頭的網址才能說話'); }
    if (!mic) hook.state('ask');
    const first = !mic;
    try { await openMic(); } catch (e) {
      holding = false; hook.state('');
      return hook.note(e.name === 'NotAllowedError' || e.name === 'SecurityError' ? '麥克風沒有開放，到瀏覽器設定允許這個網站使用' : e.name === 'NotFoundError' ? '找不到麥克風' : '麥克風打不開，關掉其他在用麥克風的 App 再試');
    }
    if (!holding) { hook.state(''); rest(); if (first) hook.note('麥克風開好了，按住就能說話', true); return; }
    if (!live()) { holding = false; hook.state(''); rest(); return hook.note('語音還在連線，等幾秒再試'); }
    talking = true; mic.cap.port.postMessage(true); if (!muted) setVol(.18); // 自己講話時把別人調小聲，避免回音
    hook.state('on'); clearTimeout(maxT); maxT = setTimeout(() => { release(); hook.note('一次最多講 60 秒，放開再按'); }, 60000);
  }
  function release() {
    if (!holding) return; holding = false; if (!talking) return; talking = false; clearTimeout(maxT); hook.state('');
    tailT = setTimeout(() => { if (talking) return; if (mic) mic.cap.port.postMessage(false); if (live()) ws.send('off'); hook.self(-1); if (!muted) setVol(1); }, 160); // 最後一個字不要被切掉
    rest();
  }
  function rest() { clearTimeout(closeT); closeT = setTimeout(closeMic, 45000); } // 一陣子沒講就關掉麥克風
  for (const t of ['pointerup', 'touchend', 'click', 'keydown']) addEventListener(t, unlock, { passive: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { release(); closeMic(); } else if (out && out.state !== 'running') out.resume().catch(() => {}); });
  return { join, leave, press, release, mute, set hook(h) { hook = h; }, get debug() { return { out, mix, vol, mic, live: live() }; } };
})();
