// Run state: turns noisy speed readings into smooth forward motion.

const STALE_MS = 5000;

export class Run {
  constructor(length) {
    this.length = length;
    this.distance = 0; this.time = 0; this.speed = 0;
    this.source = 'manual';       // 'watch' | 'treadmill' | 'manual'
    this.manualSpeed = 0;         // m/s
    this.calibration = 1;         // applied to the watch only
    this.readings = {};           // source -> { speed, at }
    this.paused = false; this.finished = false;
  }

  reading(source, speed, now) { this.readings[source] = { speed, at: now }; }

  /** Uncalibrated speed from the active sensor, or null when nothing recent arrived. */
  rawSpeed(now) {
    if (this.source === 'manual') return this.manualSpeed;
    const r = this.readings[this.source];
    return r && now - r.at < STALE_MS ? r.speed : null;
  }

  signalLost(now) { return this.source !== 'manual' && this.rawSpeed(now) === null; }

  /** Set calibration so the current watch speed reads as `actual`. False if out of range. */
  matchTo(actual, now) {
    const raw = this.source === 'watch' ? this.rawSpeed(now) : null;
    const k = actual / raw;
    if (!raw || !(k >= 0.6 && k <= 1.6)) return false;
    this.calibration = k;
    return true;
  }

  tick(dt, now) {
    if (this.paused || this.finished) return;
    let target = this.rawSpeed(now) ?? 0;
    if (this.source === 'watch') target *= this.calibration;
    this.speed += (target - this.speed) * (1 - Math.exp(-dt / 0.8));
    if (target === 0 && this.speed < 0.15) this.speed = 0;
    if (this.speed > 0) this.time += dt;
    this.distance += this.speed * dt;
    if (this.distance >= this.length) { this.distance = this.length; this.speed = 0; this.finished = true; }
  }
}
