// 語音的即時處理。錄音：降到 16 kHz，用 ADPCM 壓成四分之一；播放：每個人一條緩衝，網路忽快忽慢也不會斷斷續續
const RATE = 16000, N = 640; // 一包 40 毫秒
const STEP = [7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767];
const MOVE = [-1, -1, -1, -1, 2, 4, 6, 8];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

class Cap extends AudioWorkletProcessor {
  constructor() {
    super(); this.on = false; this.pos = 0; this.last = 0; this.f = new Float32Array(N); this.n = 0; this.p = 0; this.i = 0; this.quiet = 0;
    this.port.onmessage = e => { this.on = e.data; this.n = 0; this.quiet = 0; };
  }
  process(input) {
    const x = input[0] && input[0][0]; if (!x) return true;
    const step = sampleRate / RATE;
    while (this.pos < x.length) {
      const k = Math.floor(this.pos), t = this.pos - k, a = k ? x[k - 1] : this.last;
      if (this.on) { this.f[this.n++] = a + (x[k] - a) * t; if (this.n === N) this.flush(); }
      this.pos += step;
    }
    this.pos -= x.length; this.last = x[x.length - 1];
    return true;
  }
  flush() {
    let sum = 0; for (let k = 0; k < N; k++) sum += this.f[k] * this.f[k];
    this.n = 0; const rms = Math.sqrt(sum / N);
    this.quiet = rms < .004 ? this.quiet + 1 : 0; if (this.quiet > 8) return; // 沒聲音就不傳，省流量
    const b = new ArrayBuffer(4 + N / 2), d = new DataView(b), o = new Uint8Array(b, 4);
    d.setInt16(0, this.p, true); d.setUint8(2, this.i); d.setUint8(3, clamp(Math.round(Math.pow(rms * 5, .6) * 255), 0, 255));
    for (let k = 0; k < N; k++) {
      let e = clamp(Math.round(this.f[k] * 32767), -32768, 32767) - this.p, c = 0, st = STEP[this.i], q = st >> 3;
      if (e < 0) { c = 8; e = -e; } if (e >= st) { c |= 4; e -= st; q += st; } if (e >= st >> 1) { c |= 2; e -= st >> 1; q += st >> 1; } if (e >= st >> 2) { c |= 1; q += st >> 2; }
      this.p = clamp(this.p + (c & 8 ? -q : q), -32768, 32767); this.i = clamp(this.i + MOVE[c & 7], 0, 88);
      o[k >> 1] |= k & 1 ? c << 4 : c;
    }
    this.port.postMessage(b, [b]);
  }
}
registerProcessor('cap', Cap);

const SIZE = 32768, PRE = 2080, FAR = 9600; // 先存 0.13 秒再播；落後超過 0.6 秒就追上
class Mix extends AudioWorkletProcessor {
  constructor() {
    super(); this.m = new Map();
    this.port.onmessage = e => {
      const [id, b] = e.data; let s = this.m.get(id);
      if (!b) { if (s) s.end = true; return; }
      if (!s) this.m.set(id, s = { r: new Float32Array(SIZE), w: 0, at: 0, go: false, end: false, g: 0 });
      s.end = false; const d = new DataView(b), x = new Uint8Array(b, 4); let p = d.getInt16(0, true), i = Math.min(88, d.getUint8(2));
      for (let k = 0; k < N; k++) {
        const c = k & 1 ? x[k >> 1] >> 4 : x[k >> 1] & 15, st = STEP[i]; let q = st >> 3; if (c & 4) q += st; if (c & 2) q += st >> 1; if (c & 1) q += st >> 2;
        p = clamp(p + (c & 8 ? -q : q), -32768, 32767); i = clamp(i + MOVE[c & 7], 0, 88); s.r[s.w++ & SIZE - 1] = p / 32768;
      }
      if (s.w - s.at > FAR) s.at = s.w - PRE;
    };
  }
  process(_, out) {
    const o = out[0][0], step = RATE / sampleRate;
    for (const s of this.m.values()) {
      const have = s.w - s.at; if (!s.go) { if (have >= PRE || (s.end && have > 1)) { s.go = true; s.g = 0; } else continue; }
      for (let k = 0; k < o.length; k++) {
        const left = s.w - s.at; if (left < 2) { s.go = false; break; }
        const a = Math.floor(s.at), t = s.at - a, u = s.r[a & SIZE - 1], v = s.r[a + 1 & SIZE - 1];
        s.g = Math.min(1, s.g + .008); o[k] += (u + (v - u) * t) * s.g * Math.min(1, left / 80); s.at += step; // 開頭和結尾淡入淡出，不會有爆音
      }
    }
    for (let k = 0; k < o.length; k++) o[k] = Math.tanh(o[k] * 1.15);
    for (let c = 1; c < out[0].length; c++) out[0][c].set(o);
    return true;
  }
}
registerProcessor('mix', Mix);
