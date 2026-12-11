// Mo hinh PWM cho web. level -3..+3 chon chieu va 15/30/50 Hz.
// Mat na gates giu thu tu UH, UL, VH, VL, WH, WL o bit 2..7.
// Ten nguon names phai khop ExtVoltage trong public/stm32-inverter.circuitjs.
// Mo hinh chuc nang TIM1 STM32G431, PWM doi xung va hai ngo H/L bo sung nhau.
// Cac canh timer duoc tao theo thoi gian mo phong trong trinh duyet.
export const clockHz = 16_000_000;
export const pwmPeriod = .0001;
export const deadTime = .000004;
export const logicVoltage = 3.3;
export const names = ['PA8_UH', 'PB13_UL', 'PA9_VH', 'PB14_VL', 'PA10_WH', 'PB15_WL'];
export const levelHz = [0, 15, 30, 50];
const turn = 2 * Math.PI;

export function createSTM32() {
  let cycles = 0, requestedHz = 0, requestedForward = true, hz = 0, angle = 0, forward = true;
  let frameIndex = -1, gates = 0, events = [], eventIndex = 0;

  // Chuan bi mot chu ky PWM 100 us. Doi chieu se ha Hz ve 0 truoc.
  // Gioi han thay doi 1.8 Hz/khung la tham so demo cua mo hinh web.
  function planFrame(index) {
    const desiredForward = requestedForward;
    const target = desiredForward === forward ? requestedHz : 0;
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
    // Ba tham chieu lech nhau 120 do dien. Common-mode giua min/max
    // tao duty SVPWM va giu ba nhanh doi xung quanh muc 50%.
    const phase = [0, -turn / 3, turn / 3].map(offset => Math.cos(angle + offset));
    const common = -(Math.max(...phase) + Math.min(...phase)) / 2;
    const modulation = .9 * hz / 50;
    const start = index * pwmPeriod;
    const add = (time, bit, on) => events.push({cycle: Math.round((start + time) * clockHz), bit, on});
    // Moi nhanh co cap bit H/L. Lich canh dung tick clock 16 MHz.
    // Nguon dien ap trong CircuitJS nhan 3.3 V khi bit tuong ung la 1.
    phase.forEach((value, index) => {
      const duty = .5 + modulation * (value + common) / 2;
      const rise = pwmPeriod * (1 - duty) / 2;
      const fall = pwmPeriod - rise;
      const high = 1 << (2 + index * 2), low = high << 1;
      // Tat ca hai khoa truoc moi lan chuyen nhanh. Bo cac xung ngan hon dead time.
      if (rise > deadTime && !(gates & low)) add(deadTime, low, true);
      add(rise, low, false);
      if (fall - rise > deadTime) add(rise + deadTime, high, true);
      add(fall, high, false);
      if (pwmPeriod - fall > deadTime) add(fall + deadTime, low, true);
    });
    events.sort((a, b) => a.cycle - b.cycle || Number(a.on) - Number(b.on));
  }

  // target tinh bang tick CPU mo phong. Bo giai goi sau tung buoc nho
  // hon mot chu ky PWM de cac canh duoc truyen dung thu tu vao mach.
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

  function setSpeed(frequency, direction = true) {
    if (!Number.isFinite(frequency) || frequency < 0 || frequency > 50 || typeof direction !== 'boolean') {
      throw new Error('Invalid speed command');
    }
    requestedHz = frequency;
    requestedForward = direction;
    if (frequency === 0) {
      hz = 0;
      gates = 0;
      events = [];
      eventIndex = 0;
    }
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
      setSpeed(levelHz[Math.abs(value)], value >= 0);
    },
    setSpeed,
    advance
  };
}

// LED PC6 tren board WeAct QFN48. Thoi gian sang/tat tinh bang ms.
export function levelLedTiming(level) {
  if (!Number.isInteger(level) || level < -3 || level > 3) throw new Error('Invalid speed level');
  if (level === 0) return {onMs: 0, offMs: 0};
  const periodMs = [0, 2000, 1000, 500][Math.abs(level)];
  const onMs = periodMs * (level > 0 ? .75 : .25);
  return {onMs, offMs: periodMs - onMs};
}


// Dien ap PA0 tu bo giai. Vung duoi 2% dung may, gioi han 50 Hz.
// Slider CircuitJS tranh hai dau dien tro 0 ohm, hieu chinh dau tren 99%.
export function potentiometerHz(voltage) {
  if (!Number.isFinite(voltage) || voltage <= logicVoltage * .02) return 0;
  if (voltage >= logicVoltage * .99) return 50;
  return Math.round(voltage / logicVoltage * 500) / 10;
}
