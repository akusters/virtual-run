// Everything you hear is made here from filtered noise, so there is nothing to download.
export class Sound {
  /** Browsers only allow sound that begins with a tap, so call this from one. */
  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const Ctx = window.AudioContext ?? window.webkitAudioContext; if (!Ctx) return;
    const c = this.ctx = new Ctx(), n = c.sampleRate * 4, buf = this.noise = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
    let low = 0; for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; low = low * 0.97 + w * 0.03; d[i] = w * 0.45 + low * 3; }
    this.out = c.createGain(); this.out.gain.value = 0.8; this.out.connect(c.destination);
    const loop = (type, freq, q) => { const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = buf; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0; s.connect(f).connect(g).connect(this.out); s.start(0, Math.random() * 4); return { f, g }; };
    this.wind = loop('lowpass', 320, 0.4); this.voices = [loop('bandpass', 520, 1.3), loop('bandpass', 1150, 1.6), loop('bandpass', 2100, 2)]; this.waves = loop('lowpass', 520, 0.3);
    this.nextClap = this.nextBird = 0;
  }

  stop() { this.ctx?.suspend(); }

  burst(freq, q, length, level, type = 'bandpass', pan = 0) {
    const c = this.ctx, t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner?.();
    s.buffer = this.noise; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0005, t + length);
    s.connect(f).connect(g); if (p) { p.pan.value = pan; g.connect(p).connect(this.out); } else g.connect(this.out);
    s.start(t, Math.random() * 3); s.stop(t + length + 0.02);
  }

  footstep(left, speed) {
    if (this.ctx?.state !== 'running') return;
    const v = Math.min(1, 0.35 + speed * 0.13), k = 0.85 + Math.random() * 0.3; this.burst(95 * k, 0.9, 0.11, 0.55 * v, 'lowpass', left ? -0.18 : 0.18); this.burst(1500 * k, 0.8, 0.055, 0.16 * v, 'bandpass', left ? -0.18 : 0.18);
  }

  chirp() {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner?.(), base = 2600 + Math.random() * 2200, n = 2 + Math.floor(Math.random() * 4); let t = c.currentTime + 0.02;
    o.connect(g); if (p) { p.pan.value = Math.random() * 1.6 - 0.8; g.connect(p).connect(this.out); } else g.connect(this.out);
    g.gain.value = 0; o.start(t); for (let i = 0; i < n; i++) { o.frequency.setValueAtTime(base, t); o.frequency.exponentialRampToValueAtTime(base * (0.75 + Math.random() * 0.6), t + 0.09); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.02 + Math.random() * 0.02, t + 0.02); g.gain.linearRampToValueAtTime(0, t + 0.1); t += 0.13 + Math.random() * 0.05; }
    o.stop(t + 0.1);
  }

  /** crowd is roughly how many people are cheering beside you; shore is 0 to 1. */
  update(speed, crowd, shore, birds) {
    const c = this.ctx; if (c?.state !== 'running') return;
    const t = c.currentTime, to = (g, v) => g.gain.setTargetAtTime(v, t, 0.4), cheer = Math.min(1, crowd / 9);
    to(this.wind.g, 0.05 + Math.min(0.16, speed * 0.03) + 0.02 * Math.sin(t * 0.4)); this.wind.f.frequency.setTargetAtTime(260 + speed * 70 + 60 * Math.sin(t * 0.7), t, 0.5);
    this.voices.forEach((v, i) => { to(v.g, cheer * [0.3, 0.26, 0.1][i] * (0.75 + 0.25 * Math.sin(t * (1.7 + i * 0.9) + i))); v.f.frequency.setTargetAtTime([520, 1150, 2100][i] * (1 + 0.12 * Math.sin(t * (2.3 + i))), t, 0.1); });
    to(this.waves.g, shore * 0.2 * (0.45 + 0.55 * Math.sin(t * 0.9) ** 2));
    if (cheer > 0.02 && t > this.nextClap) { this.burst(1000 + Math.random() * 900, 1.4, 0.05, 0.12 * Math.min(1, cheer * 2), 'bandpass', Math.random() * 1.6 - 0.8); this.nextClap = t + (0.03 + Math.random() * 0.2) / (0.3 + cheer * 1.5); }
    if (birds && t > this.nextBird) { this.chirp(); this.nextBird = t + 1.5 + Math.random() * 6; }
  }
}
