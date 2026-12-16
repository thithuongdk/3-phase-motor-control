export const pins = ['D8_UH', 'D9_VH', 'D10_WH', 'D11_UL', 'D12_VL', 'D13_WL'];
export const steps = [0b010001, 0b100001, 0b100010, 0b001010, 0b001100, 0b010100];

export const levels = Object.freeze([0, 15, 30, 50, 100, 200, 500, 1000, 2000, 4000, 8000]);
export const maxHz = levels[levels.length - 1];

/** @param {number} hz */
export function isSetpoint(hz) {
  return levels.includes(Math.abs(hz));
}

/** @param {number} hz @param {number} direction */
export function nextFrequency(hz, direction) {
  const magnitude = Math.abs(hz);
  if (!hz || hz * direction > 0) {
    return Math.sign(direction) * (levels.find(level => level > magnitude) ?? maxHz);
  }
  const next = levels.findLast(level => level < magnitude);
  return next ? Math.sign(hz) * next : 0;
}

export class MegaModel {
  target = 0;
  actual = 0;
  step = 0;
  phase = 0;
  time = 0;
  changed = 0;
  ramp = 0;

  get hz() { return Math.abs(this.actual); }
  get running() { return this.actual !== 0; }
  get angleIncreasing() { return this.actual < 0; }

  // Với UV, VW, WU, bước 0 cấp V+ W− nên vector điện áp dây bắt đầu ở 120°.
  get electricalAngle() {
    if (!this.running) return 0;
    const sector = 2 - this.step - Math.sign(this.actual) * this.phase / 1000000;
    return ((sector + 6) % 6) * Math.PI / 3;
  }

  /** @param {number} hz */
  set(hz, fromBoard = false) {
    if (!Number.isInteger(hz) || Math.abs(hz) > maxHz) throw new RangeError('Invalid Mega frequency');
    const preview = Math.abs(hz) > 50 || this.hz > 50;
    if (!hz || !this.actual || hz * this.actual < 0) {
      this.phase = this.step = 0;
      this.changed = this.ramp = this.time;
      this.actual = Math.max(-33, Math.min(33, hz));
    }
    this.target = hz;
    if (fromBoard || preview) this.actual = hz;
  }

  /** @param {number} us */
  advance(us) {
    const dt = us - this.time;
    this.time = us;
    if (!this.actual) return 0;
    this.phase += dt * 6 * Math.abs(this.actual);
    if (this.phase >= 1000000) {
      this.phase -= 1000000;
      this.step = (this.step + (this.actual > 0 ? 1 : 5)) % 6;
      this.changed = us;
    }
    if (this.actual !== this.target && us - this.ramp >= 10000) {
      this.actual += Math.sign(this.target - this.actual);
      this.ramp = us;
    }
    const age = us - this.changed;
    return age >= 5 && age < 10005 ? steps[this.step] : 0;
  }
}
