export const pins = ['D8_UH', 'D9_VH', 'D10_WH', 'D11_UL', 'D12_VL', 'D13_WL'];
export const steps = [0b010001, 0b100001, 0b100010, 0b001010, 0b001100, 0b010100];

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

  // Với UV, VW, WU, bước V+ W− nằm ở 120°. Thứ tự dương đi theo chiều giảm góc.
  get electricalAngle() {
    if (!this.running) return 0;
    const sector = 2 - this.step - Math.sign(this.actual) * this.phase / 1000000;
    return ((sector + 6) % 6) * Math.PI / 3;
  }

  set(hz, fromBoard = false) {
    if (!Number.isInteger(hz) || Math.abs(hz) > 50) throw new RangeError('Invalid Mega frequency');
    if (!hz || !this.actual || hz * this.actual < 0) {
      this.phase = this.step = 0;
      this.changed = this.ramp = this.time;
      this.actual = Math.max(-33, Math.min(33, hz));
    }
    this.target = hz;
    if (fromBoard) this.actual = hz;
  }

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
