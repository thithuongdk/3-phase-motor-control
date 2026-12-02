// Functional model of STM32G431 TIM1 center-aligned complementary PWM.
// This browser model generates timer edges directly in simulation time.
export const clockHz = 170_000_000;
export const pwmPeriod = .0001;
export const deadTime = .000004;
export const logicVoltage = 3.3;
export const names = ['PA8_UH', 'PB13_UL', 'PA9_VH', 'PB14_VL', 'PA10_WH', 'PB15_WL'];
export const levelHz = [0, 15, 30, 50];
const turn = 2 * Math.PI;

export function createSTM32() {
  let cycles = 0, level = 0, hz = 0, angle = 0, forward = true;
  let frameIndex = -1, gates = 0, events = [], eventIndex = 0;

  function planFrame(index) {
    const desiredForward = level >= 0;
    const target = desiredForward === forward ? levelHz[Math.abs(level)] : 0;
    hz += Math.max(-1.8, Math.min(1.8, target - hz));
    if (hz < 1e-9) {
      hz = 0;
      forward = desiredForward;
    }
    angle = (angle + (forward ? 1 : -1) * turn * hz * pwmPeriod + turn) % turn;
    events = [];
    eventIndex = 0;
    if (!hz) {
      gates = 0;
      return;
    }
    const phase = [0, -turn / 3, turn / 3].map(offset => Math.cos(angle + offset));
    const common = -(Math.max(...phase) + Math.min(...phase)) / 2;
    const modulation = .9 * hz / 50;
    const start = index * pwmPeriod;
    const add = (time, bit, on) => events.push({cycle: Math.round((start + time) * clockHz), bit, on});
    phase.forEach((value, index) => {
      const duty = .5 + modulation * (value + common) / 2;
      const rise = pwmPeriod * (1 - duty) / 2;
      const fall = pwmPeriod - rise;
      const high = 1 << (2 + index * 2), low = high << 1;
      // Blank both switches at every transition. Short pulses are suppressed.
      if (rise > deadTime && !(gates & low)) add(deadTime, low, true);
      add(rise, low, false);
      if (fall - rise > deadTime) add(rise + deadTime, high, true);
      add(fall, high, false);
      if (pwmPeriod - fall > deadTime) add(fall + deadTime, low, true);
    });
    events.sort((a, b) => a.cycle - b.cycle || Number(a.on) - Number(b.on));
  }

  function advance(target) {
    if (!Number.isFinite(target) || target < cycles) throw new Error('Invalid STM32 timer deadline');
    const targetFrame = Math.floor(target / (clockHz * pwmPeriod));
    while (frameIndex < targetFrame) {
      planFrame(++frameIndex);
    }
    while (eventIndex < events.length && events[eventIndex].cycle <= target) {
      const event = events[eventIndex++];
      gates = event.on ? gates | event.bit : gates & ~event.bit;
    }
    cycles = target;
  }

  return {
    get cycles() { return cycles; },
    get gates() { return gates; },
    get forward() { return forward; },
    get running() { return hz > 0; },
    get hz() { return hz; },
    get electricalAngle() { return angle; },
    get carrierOrigin() { return 0; },
    setLevel(value) {
      if (!Number.isInteger(value) || value < -3 || value > 3) throw new Error('Invalid speed level');
      level = value;
    },
    advance
  };
}

// PC6 user LED on the WeAct QFN48 board. Timing is expressed in milliseconds.
export function levelLedTiming(level) {
  if (!Number.isInteger(level) || level < -3 || level > 3) throw new Error('Invalid speed level');
  if (level === 0) return {onMs: 0, offMs: 0};
  const periodMs = [0, 2000, 1000, 500][Math.abs(level)];
  const onMs = periodMs * (level > 0 ? .75 : .25);
  return {onMs, offMs: periodMs - onMs};
}
