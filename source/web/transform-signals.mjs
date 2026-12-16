// Lay dien ap cac cuon U-V, V-W, W-U tu bo giai CircuitJS.
// Tich phan theo khung đo, bien doi Clarke/Park, roi loc trong he dq.
export const samplePeriod = .0001;

export function carrierFrame(time, origin, period = samplePeriod) {
  return Math.floor((time - origin) / period + 1e-9);
}

export function createVoltageMeasurement(period = samplePeriod) {
  let previous, frame, result;

  function reset() {
    previous = frame = result = undefined;
  }

  function integrate(alpha, beta, elapsed) {
    frame.areaAlpha += (previous.alpha + alpha) * elapsed / 2;
    frame.areaBeta += (previous.beta + beta) * elapsed / 2;
  }

  // Chia tich phan cho khung de lay dien ap trung binh, sau do doi sang dq.
  // Bo loc chi tiep tuc tu khung truoc khi thu tu khung va chieu con lien tuc.
  function finishFrame(end) {
    if (!frame.completeStart || frame.angle === undefined) return;
    const alpha = frame.areaAlpha / period, beta = frame.areaBeta / period;
    if (!Number.isFinite(alpha) || !Number.isFinite(beta)) return;
    const cosine = Math.cos(frame.angle), sine = Math.sin(frame.angle);
    const d = alpha * cosine + beta * sine;
    const q = beta * cosine - alpha * sine;
    const gain = frame.hz > 0 ? -Math.expm1(-8 * frame.hz * period) : .4;
    const continuous = result?.index === frame.index - 1 &&
      result.running === frame.running && result.forward === frame.forward;
    const filteredD = continuous ? result.filtered.d + gain * (d - result.filtered.d) : d;
    const filteredQ = continuous ? result.filtered.q + gain * (q - result.filtered.q) : q;
    result = {
      index: frame.index, end, hz: frame.hz, angle: frame.angle, forward: frame.forward, running: frame.running,
      raw: {alpha, beta, d, q},
      filtered: {
        alpha: filteredD * cosine - filteredQ * sine,
        beta: filteredD * sine + filteredQ * cosine,
        d: filteredD, q: filteredQ
      }
    };
  }

  function sample(time, motor, controller) {
    const origin = controller.carrierOrigin ?? 0;
    if (time < origin) return;
    const index = carrierFrame(time, origin, period);
    // Lay moi buoc tinh hop le, gom cac buoc ngan tai canh chuyen mach.
    // Mo hinh tam giac co ba nhanh tuong duong cho bon nhom cuon U/V/W.
    // So cuon stator va so doi cuc rotor duoc khai bao rieng tren giao dien.
    const u = motor.getVoltage(0) - motor.getVoltage(1);
    const v = motor.getVoltage(2) - motor.getVoltage(3);
    const w = motor.getVoltage(4) - motor.getVoltage(5);
    const alpha = (2 * u - v - w) / 3;
    const beta = (v - w) / Math.sqrt(3);
    if (frame?.index === index) {
      integrate(alpha, beta, time - previous.time);
    } else {
      const start = origin + index * period;
      const contiguous = frame?.index === index - 1 && time > previous.time;
      if (contiguous) {
        const elapsed = Math.max(0, Math.min(start, time) - previous.time);
        const fraction = elapsed / (time - previous.time);
        const atAlpha = previous.alpha + fraction * (alpha - previous.alpha);
        const atBeta = previous.beta + fraction * (beta - previous.beta);
        integrate(atAlpha, atBeta, elapsed);
        finishFrame(start);
        previous = {time: start, alpha: atAlpha, beta: atBeta};
      }
      frame = {index, start, completeStart: contiguous || time === start, areaAlpha: 0, areaBeta: 0};
      if (contiguous) integrate(alpha, beta, Math.max(0, time - start));
    }
    // Doc goc tham chieu sau khi trang thai dau khung da cap nhat.
    if (frame.angle === undefined && time >= frame.start + period / 4) {
      frame.angle = controller.electricalAngle;
      frame.hz = controller.hz;
      frame.running = controller.running;
      frame.forward = controller.angleIncreasing ?? controller.forward;
    }
    previous = {time, alpha, beta};
  }

  return {reset, sample, read: () => result};
}
