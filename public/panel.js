// source/web/stm32-runtime.mjs
var clockHz = 16e6;
var pwmPeriod = 1e-4;
var deadTime = 4e-6;
var logicVoltage = 3.3;
var names = ["PA8_UH", "PB13_UL", "PA9_VH", "PB14_VL", "PA10_WH", "PB15_WL"];
var v3SpeedSteps = Object.freeze([30, 50, 70, 90, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1e3]);
var v2SpeedSteps = Object.freeze([3, 6, 9, 12, 15, 18, 21, 24, 27, 30, 35, 40, 45, 50]);
var speedSteps = Object.freeze([5, 10, ...v3SpeedSteps]);
var maxSpeedLevel = speedSteps.length;
var maxElectricalHz = speedSteps[maxSpeedLevel - 1];
var turn = 2 * Math.PI;
function speedStepsForFirmware(version) {
  if (version === 2) return v2SpeedSteps;
  return version === 3 ? v3SpeedSteps : speedSteps;
}
function levelFrequency(level2, steps = speedSteps) {
  if (!Number.isInteger(level2) || Math.abs(level2) > steps.length) throw new Error("Invalid speed level");
  if (level2 === 0) return 0;
  return Math.sign(level2) * steps[Math.abs(level2) - 1];
}
function createSTM32() {
  let cycles = 0, requestedHz = 0, requestedForward = true, hz = 0, angle = 0, forward = true;
  let followingBoard = false;
  let frameIndex = -1, gates = 0, eventIndex = 0;
  let events = [];
  function planFrame(index) {
    const desiredForward2 = requestedForward;
    if (followingBoard) {
      hz = requestedHz;
      forward = desiredForward2;
    } else {
      const target = desiredForward2 === forward ? requestedHz : 0;
      hz += Math.max(-1.8, Math.min(1.8, target - hz));
      if (hz < 1e-9) {
        hz = 0;
        forward = desiredForward2;
      }
    }
    angle = (angle + (forward ? 1 : -1) * turn * hz * pwmPeriod + turn) % turn;
    events = [];
    eventIndex = 0;
    if (!hz) {
      gates = 0;
      return;
    }
    const phase = [0, -turn / 3, turn / 3].map((offset) => Math.cos(angle + offset));
    const common = -(Math.max(...phase) + Math.min(...phase)) / 2;
    const modulation = 0.9 * Math.min(hz / 50, 1);
    const start = index * pwmPeriod;
    const add = (time, bit, on) => events.push({ cycle: Math.round((start + time) * clockHz), bit, on });
    phase.forEach((value, index2) => {
      const duty = 0.5 + modulation * (value + common) / 2;
      const rise = pwmPeriod * (1 - duty) / 2;
      const fall = pwmPeriod - rise;
      const high = 1 << 2 + index2 * 2, low = high << 1;
      if (rise > deadTime && !(gates & low)) add(deadTime, low, true);
      add(rise, low, false);
      if (fall - rise > deadTime) add(rise + deadTime, high, true);
      add(fall, high, false);
      if (pwmPeriod - fall > deadTime) add(fall + deadTime, low, true);
    });
    events.sort((a, b) => a.cycle - b.cycle || Number(a.on) - Number(b.on));
  }
  function advance(target) {
    if (!Number.isFinite(target) || target < cycles) throw new Error("Invalid STM32 timer deadline");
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
  function setSpeed(frequency, direction = true, followBoard = false) {
    if (!Number.isFinite(frequency) || frequency < 0 || frequency > maxElectricalHz || typeof direction !== "boolean") {
      throw new Error("Invalid speed command");
    }
    requestedHz = frequency;
    requestedForward = direction;
    followingBoard = followBoard;
    if (frequency === 0) {
      hz = 0;
      gates = 0;
      events = [];
      eventIndex = 0;
    }
  }
  return {
    get cycles() {
      return cycles;
    },
    get gates() {
      return gates;
    },
    get forward() {
      return forward;
    },
    get running() {
      return hz > 0;
    },
    get hz() {
      return hz;
    },
    get electricalAngle() {
      return angle;
    },
    get carrierOrigin() {
      return 0;
    },
    setSpeed,
    advance
  };
}

// source/web/frequency-plot.mjs
function drawFrequencyPlot(canvas2, history2, elapsed, maxHz) {
  const width = canvas2.clientWidth;
  const height = canvas2.clientHeight;
  if (!width || !height) return;
  const scale = window.devicePixelRatio || 1;
  const pixelWidth = Math.round(width * scale);
  const pixelHeight = Math.round(height * scale);
  if (canvas2.width !== pixelWidth || canvas2.height !== pixelHeight) {
    canvas2.width = pixelWidth;
    canvas2.height = pixelHeight;
  }
  const ctx = canvas2.getContext("2d");
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.clearRect(0, 0, width, height);
  const left = 35;
  const top = 14;
  const right = width - 15;
  const bottom = height - 30;
  const end = Math.max(0.01, elapsed);
  const start = Math.max(0, end - 0.03);
  const x = (time) => left + (time - start) / (end - start) * (right - left);
  const y = (hz) => bottom - hz / maxHz * (bottom - top);
  ctx.font = "11px system-ui, sans-serif";
  ctx.strokeStyle = "#34475d";
  ctx.fillStyle = "#bbccdf";
  ctx.beginPath();
  for (let tick = 0; tick <= 4; tick++) {
    const hz = maxHz * tick / 4;
    const row = y(hz);
    ctx.moveTo(left, row);
    ctx.lineTo(right, row);
    ctx.textAlign = "right";
    ctx.fillText(hz, left - 7, row + 4);
  }
  for (let tick = 0; tick <= 4; tick++) {
    const time = start + tick / 4 * (end - start);
    const column = x(time);
    ctx.moveTo(column, top);
    ctx.lineTo(column, bottom);
    ctx.textAlign = "center";
    ctx.fillText((time * 1e3).toFixed(1), column, bottom + 15);
  }
  ctx.stroke();
  const initial = history2.findLast((sample) => sample.time <= start) ?? history2[0];
  if (!initial) return;
  const visible = history2.filter((sample) => sample.time > start);
  function drawSeries(field, color, dash) {
    let value = initial[field];
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.moveTo(left, y(value));
    for (const sample of visible) {
      ctx.lineTo(x(sample.time), y(value));
      value = sample[field];
      ctx.lineTo(x(sample.time), y(value));
    }
    ctx.lineTo(x(Math.max(start, elapsed)), y(value));
    ctx.stroke();
  }
  drawSeries("target", "#f9c89f", [5, 4]);
  drawSeries("output", "#86efac", []);
  ctx.lineWidth = 1;
}

// source/web/transform-signals.mjs
function carrierFrame(time, origin) {
  return Math.floor((time - origin) / pwmPeriod + 1e-9);
}
function createVoltageMeasurement() {
  let previous, frame, result;
  function reset() {
    previous = frame = result = void 0;
  }
  function integrate(alpha, beta, elapsed) {
    frame.areaAlpha += (previous.alpha + alpha) * elapsed / 2;
    frame.areaBeta += (previous.beta + beta) * elapsed / 2;
  }
  function finishFrame(end) {
    if (!frame.completeStart || frame.angle === void 0) return;
    const alpha = frame.areaAlpha / pwmPeriod, beta = frame.areaBeta / pwmPeriod;
    if (!Number.isFinite(alpha) || !Number.isFinite(beta)) return;
    const cosine = Math.cos(frame.angle), sine = Math.sin(frame.angle);
    const d = alpha * cosine + beta * sine;
    const q = beta * cosine - alpha * sine;
    const gain = frame.hz > 0 ? -Math.expm1(-8 * frame.hz * pwmPeriod) : 0.4;
    const continuous = result?.index === frame.index - 1 && result.running === frame.running && result.forward === frame.forward;
    const filteredD = continuous ? result.filtered.d + gain * (d - result.filtered.d) : d;
    const filteredQ = continuous ? result.filtered.q + gain * (q - result.filtered.q) : q;
    result = {
      index: frame.index,
      end,
      angle: frame.angle,
      forward: frame.forward,
      running: frame.running,
      raw: { alpha, beta, d, q },
      filtered: {
        alpha: filteredD * cosine - filteredQ * sine,
        beta: filteredD * sine + filteredQ * cosine,
        d: filteredD,
        q: filteredQ
      }
    };
  }
  function sample(time, motor2, uno) {
    const origin = uno.carrierOrigin;
    if (origin === void 0 || time < origin) return;
    const index = carrierFrame(time, origin);
    const u = motor2.getVoltage(0) - motor2.getVoltage(1);
    const v = motor2.getVoltage(2) - motor2.getVoltage(3);
    const w = motor2.getVoltage(4) - motor2.getVoltage(5);
    const alpha = (2 * u - v - w) / 3;
    const beta = (v - w) / Math.sqrt(3);
    if (frame?.index === index) {
      integrate(alpha, beta, time - previous.time);
    } else {
      const start = origin + index * pwmPeriod;
      const contiguous = frame?.index === index - 1 && time > previous.time;
      if (contiguous) {
        const elapsed = Math.max(0, Math.min(start, time) - previous.time);
        const fraction = elapsed / (time - previous.time);
        const atAlpha = previous.alpha + fraction * (alpha - previous.alpha);
        const atBeta = previous.beta + fraction * (beta - previous.beta);
        integrate(atAlpha, atBeta, elapsed);
        finishFrame(start);
        previous = { time: start, alpha: atAlpha, beta: atBeta };
      }
      frame = { index, start, completeStart: contiguous || time === start, areaAlpha: 0, areaBeta: 0 };
      if (contiguous) integrate(alpha, beta, Math.max(0, time - start));
    }
    if (frame.angle === void 0 && time >= frame.start + pwmPeriod / 4) {
      frame.angle = uno.electricalAngle;
      frame.hz = uno.hz;
      frame.running = uno.running;
      frame.forward = uno.forward;
    }
    previous = { time, alpha, beta };
  }
  return { reset, sample, read: () => result };
}

// source/web/transform-view.mjs
var fullTurn = 2 * Math.PI;
var visiblePeriods = 3;
var timeSpan = visiblePeriods * pwmPeriod;
var phaseBits = [1 << 2, 1 << 4, 1 << 6];
var phaseLabels = ["U", "V", "W"];
var cyan = "#67e8f9";
var amber = "#fbbf24";
var violet = "#c4b5fd";
var textColor = "#d5e1f5";
var gridColor = "#31455f";
var format = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 });
function prepareCanvas(canvas2) {
  const width = canvas2.clientWidth, height = canvas2.clientHeight;
  if (!width || !height) return;
  const scale = window.devicePixelRatio || 1;
  const pixelWidth = Math.round(width * scale), pixelHeight = Math.round(height * scale);
  if (canvas2.width !== pixelWidth || canvas2.height !== pixelHeight) {
    canvas2.width = pixelWidth;
    canvas2.height = pixelHeight;
  }
  const ctx = canvas2.getContext("2d");
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.clearRect(0, 0, width, height);
  return { ctx, width, height };
}
function arrow(ctx, x, y, endX, endY, color, width = 1.5) {
  const direction = Math.atan2(endY - y, endX - x);
  const head = width > 2 ? 10 : 7;
  ctx.strokeStyle = ctx.fillStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(endX, endY);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(endX, endY);
  ctx.lineTo(endX - head * Math.cos(direction - 0.48), endY - head * Math.sin(direction - 0.48));
  ctx.lineTo(endX - head * Math.cos(direction + 0.48), endY - head * Math.sin(direction + 0.48));
  ctx.closePath();
  ctx.fill();
}
function drawPwm(canvas2, points, end, periods) {
  const target = prepareCanvas(canvas2);
  if (!target) return;
  const { ctx, width, height } = target;
  const left = 28, right = width - 13;
  const span = periods * pwmPeriod;
  const start = end - span;
  const x = (tick) => left + (tick - start) / span * (right - left);
  const floor = height - 28;
  const initial = points.findLast((point) => point.time <= start);
  const visible = points.filter((point) => point.time > start && point.time <= end);
  ctx.font = "12px system-ui, sans-serif";
  ctx.beginPath();
  ctx.strokeStyle = gridColor;
  for (let period = 0; period <= periods; period++) {
    const col = x(start + period * pwmPeriod);
    ctx.moveTo(col, 12);
    ctx.lineTo(col, floor);
  }
  ctx.stroke();
  for (const [index, bit] of phaseBits.entries()) {
    const color = [cyan, amber, violet][index];
    const low = (index + 1) * floor / 3 - 5, high = low - 23;
    const y = (mask) => mask & bit ? high : low;
    let state = initial?.mask ?? 0;
    ctx.fillStyle = color;
    ctx.textAlign = "left";
    ctx.fillText(phaseLabels[index], 8, (high + low) / 2 + 4);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(left, y(state));
    for (const { time: tick, mask } of visible) {
      ctx.lineTo(x(tick), y(state));
      state = mask;
      ctx.lineTo(x(tick), y(state));
    }
    ctx.lineTo(x(end), y(state));
    ctx.stroke();
  }
  arrow(ctx, left, floor, right, floor, textColor);
  ctx.fillStyle = textColor;
  ctx.textAlign = "center";
  ctx.fillText(periods + " chu k\u1EF3 \xB7 100 \xB5s/chu k\u1EF3", (left + right) / 2, height - 9);
}
function frameDuty(points, end, bit) {
  let previous = end - pwmPeriod;
  let mask = points.findLast((point) => point.time <= previous)?.mask ?? 0;
  let highTime = 0;
  for (const point of points) {
    if (point.time <= previous) continue;
    if (point.time > end) break;
    if (mask & bit) highTime += point.time - previous;
    previous = point.time;
    mask = point.mask;
  }
  if (mask & bit) highTime += end - previous;
  return highTime / pwmPeriod * 100;
}
function drawVector(canvas2, voltage, frame, rotating) {
  const target = prepareCanvas(canvas2);
  if (!target) return;
  const { ctx, width, height } = target;
  const { angle, forward, running } = frame;
  const x = width / 2, y = height / 2;
  const radius = Math.min(width, height) * 0.32;
  const axis = radius * 1.2;
  ctx.strokeStyle = "#55708f";
  ctx.lineWidth = 1;
  ctx.setLineDash([3, 5]);
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, fullTurn);
  ctx.stroke();
  ctx.setLineDash([]);
  const fixed = rotating ? "#758ba7" : textColor;
  arrow(ctx, x - axis, y, x + axis, y, fixed);
  arrow(ctx, x, y + axis, x, y - axis, fixed);
  ctx.font = "600 15px system-ui, sans-serif";
  ctx.fillStyle = fixed;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("\u03B1", x + axis + 10, y + (rotating ? 14 : 0));
  ctx.fillText("\u03B2", x - (rotating ? 14 : 0), y - axis - 10);
  if (rotating) {
    for (const [axisAngle, color, label] of [[angle, cyan, "d"], [angle + Math.PI / 2, amber, "q"]]) {
      const dx = Math.cos(axisAngle), dy = -Math.sin(axisAngle);
      arrow(ctx, x - axis * dx, y - axis * dy, x + axis * dx, y + axis * dy, color);
      ctx.fillStyle = color;
      ctx.fillText(label, x + (axis + 10) * dx, y + (axis + 10) * dy);
    }
  } else if (running) {
    const guideRadius = radius + 5;
    const start = forward ? -1.96 : -2.55, end = forward ? -2.55 : -1.96;
    ctx.strokeStyle = "#3c7997";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(x, y, guideRadius, start, end, forward);
    ctx.stroke();
    const endX = x + guideRadius * Math.cos(end), endY = y + guideRadius * Math.sin(end);
    const tangent = end + (forward ? -Math.PI / 2 : Math.PI / 2);
    arrow(ctx, endX - 9 * Math.cos(tangent), endY - 9 * Math.sin(tangent), endX, endY, "#3c7997");
  }
  const magnitude = Math.hypot(voltage.alpha, voltage.beta);
  if (magnitude >= 0.5) {
    const scale = radius / 300;
    arrow(ctx, x, y, x + voltage.alpha * scale, y - voltage.beta * scale, cyan, 3);
  }
  ctx.fillStyle = textColor;
  ctx.beginPath();
  ctx.arc(x, y, 2.5, 0, fullTurn);
  ctx.fill();
}
function createTransformView(panel) {
  const pwmChart = panel.querySelector("#uvw-figure");
  const alphaBetaChart = panel.querySelector("#alphabeta-figure");
  const dqChart = panel.querySelector("#dq-figure");
  const readouts = ["alpha", "beta", "d", "q", "angle"].map((name) => panel.querySelector("#vector-" + name));
  const dutyLabels = phaseLabels.map((phase) => panel.querySelector("#duty-" + phase.toLowerCase()));
  const filter = panel.querySelector("#vector-filter");
  const filterStatus = panel.querySelector("#vector-filter-status");
  const vectorMode = panel.querySelector("#vector-mode");
  const rawLabel = panel.querySelector("#vector-raw");
  const filteredLabel = panel.querySelector("#vector-filtered");
  const gates = [];
  const measurement = createVoltageMeasurement();
  let previousMask = -1;
  function reset() {
    gates.length = 0;
    measurement.reset();
    previousMask = -1;
  }
  function recordGates(time, mask) {
    const highMask = mask & (phaseBits[0] | phaseBits[1] | phaseBits[2]);
    if (previousMask === highMask) return;
    previousMask = highMask;
    gates.push({ time, mask: highMask });
    while (gates.length > 1 && gates[1].time < time - timeSpan - pwmPeriod) gates.shift();
  }
  function draw() {
    if (panel.hidden) return;
    const status = filter.checked ? "B\u1EADt" : "T\u1EAFt";
    if (filterStatus.textContent !== status) {
      filterStatus.textContent = status;
      vectorMode.textContent = filter.checked ? "Sau l\u1ECDc" : "Tr\u01B0\u1EDBc l\u1ECDc";
    }
    const frame = measurement.read();
    if (!frame) {
      for (const field of [...readouts, ...dutyLabels, rawLabel, filteredLabel]) field.textContent = "\u2014";
      for (const chart of [pwmChart, alphaBetaChart, dqChart]) prepareCanvas(chart);
      return;
    }
    const { raw, filtered, angle, end, index: frameIndex } = frame;
    const voltage = filter.checked ? filtered : raw;
    const values = [voltage.alpha, voltage.beta, voltage.d, voltage.q, angle * 360 / fullTurn];
    for (const [index, reading] of readouts.entries()) {
      const value = Math.abs(values[index]) < 0.05 ? 0 : values[index];
      reading.textContent = format.format(value) + (index === 4 ? "\xB0" : " V");
    }
    for (const [index, label] of dutyLabels.entries()) {
      label.textContent = format.format(frameDuty(gates, end, phaseBits[index])) + "%";
    }
    rawLabel.textContent = format.format(Math.hypot(raw.alpha, raw.beta)) + " V";
    filteredLabel.textContent = format.format(Math.hypot(filtered.alpha, filtered.beta)) + " V";
    drawPwm(pwmChart, gates, end, Math.min(visiblePeriods, frameIndex + 1));
    drawVector(alphaBetaChart, voltage, frame, false);
    drawVector(dqChart, voltage, frame, true);
  }
  filter.addEventListener("change", draw);
  return { draw, reset, recordGates, sampleVoltage: measurement.sample };
}

// source/web/stm32-live.mjs
var boardFrame = /^STM32G431,([234]),([FW]),(-?[0-9]{1,2}),(-?[0-9]{1,7})\r?$/;
var legacyFrame = /^STM32G431,([0-9]{1,10})\r?$/;
var sampleTimeout = 1500;
var commandTimeout = 400;
var heartbeatPeriod = 200;
var encoder = new TextEncoder();
var hzFormat = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 3 });
function parseFrame(line) {
  const match = boardFrame.exec(line);
  if (match) {
    const [, versionText, mode, levelText, frequencyText] = match;
    const version = Number(versionText);
    const level2 = Number(levelText);
    const milliHz = Number(frequencyText);
    const steps = speedStepsForFirmware(version);
    if (Math.abs(level2) <= steps.length && Math.abs(milliHz) <= steps.at(-1) * 1e3) {
      return { version, mode, level: level2, milliHz };
    }
  }
  const legacy = legacyFrame.exec(line);
  if (legacy && Number(legacy[1]) <= 4294967295) return { mode: null, milliHz: Number(legacy[1]) };
}
function frameReader(onFrame) {
  let pending = "";
  let discard = false;
  const decoder = new TextDecoder();
  return (chunk) => {
    const lines = decoder.decode(chunk, { stream: true }).split("\n");
    const tail = lines.pop();
    for (const line of lines) {
      const sample = !discard && parseFrame(pending + line);
      if (sample) onFrame(sample);
      pending = "";
      discard = false;
    }
    if (!discard) {
      pending += tail;
      if (pending.length > 32) {
        pending = "";
        discard = true;
      }
    }
  };
}
function attachStm32LiveFrequency({
  serial,
  button,
  frequency,
  status,
  modeSwitch,
  onState = () => {
  },
  visibility = globalThis.document
}) {
  let session;
  const controls = {
    setLevel: (level2) => session?.setLevel(level2),
    releaseControl: () => session?.releaseControl()
  };
  if (!serial) {
    status.textContent = "C\u1EA7n Chrome ho\u1EB7c Edge tr\xEAn m\xE1y t\xEDnh \u0111\u1EC3 k\u1EBFt n\u1ED1i USB.";
    return controls;
  }
  button.disabled = false;
  modeSwitch.addEventListener("change", () => session?.selectMode(modeSwitch.checked));
  visibility?.addEventListener("visibilitychange", () => {
    if (visibility.hidden) controls.releaseControl();
  });
  button.addEventListener("click", async () => {
    if (session) {
      session.stop();
      return;
    }
    button.disabled = true;
    status.textContent = "\u0110ang m\u1EDF c\u1ED5ng USB\u2026";
    let port, reader, writer, timeout, heartbeat, disconnectTimer;
    let opened = false;
    let stopped = false;
    let intentional = false;
    let writeInProgress = false;
    let sendPhysical = false;
    let webRequested = false;
    let pendingMode, pendingLevel, sample;
    let lastFrameAt = 0;
    let message = "M\u1EA5t k\u1EBFt n\u1ED1i STM32.";
    function canSet() {
      return !stopped && !intentional && webRequested && sample?.mode === "W" && !pendingMode && !pendingLevel && !writeInProgress && performance.now() - lastFrameAt < commandTimeout && !visibility?.hidden;
    }
    function publish() {
      modeSwitch.disabled = stopped || intentional || !writer || !sample?.mode || Boolean(pendingMode);
      modeSwitch.checked = webRequested && (pendingMode?.mode === "W" || sample?.mode === "W");
      onState({ connected: !stopped, sample: stopped ? void 0 : sample, canSet: canSet() });
    }
    function stop() {
      stopped = true;
      button.disabled = true;
      reader.cancel().catch(() => {
      });
    }
    function disconnect() {
      intentional = true;
      button.disabled = true;
      if (webRequested || sample?.mode === "W") {
        releaseControl();
        disconnectTimer = setTimeout(stop, commandTimeout);
      } else {
        stop();
      }
    }
    function write(command) {
      if (!writer || stopped || writeInProgress) return false;
      writeInProgress = true;
      writer.write(encoder.encode(command + "\n")).then(() => {
        writeInProgress = false;
        flushPhysical();
        if (!stopped) publish();
      }, () => {
        writeInProgress = false;
        stop();
      });
      return true;
    }
    function flushPhysical() {
      if (sendPhysical && write("MODE,F")) sendPhysical = false;
    }
    function releaseControl() {
      if (!webRequested && pendingMode?.mode !== "W" && sample?.mode !== "W") return;
      webRequested = false;
      pendingLevel = void 0;
      if (pendingMode?.mode !== "F") {
        pendingMode = { mode: "F", time: performance.now() };
        sendPhysical = true;
        flushPhysical();
      }
      publish();
    }
    function selectMode(web) {
      if (!web) {
        releaseControl();
      } else if (sample?.mode === "F" && !pendingMode && !visibility?.hidden && performance.now() - lastFrameAt < commandTimeout && write("MODE,W")) {
        webRequested = true;
        pendingMode = { mode: "W", time: performance.now() };
      }
      publish();
    }
    function setLevel(level2) {
      if (!canSet() || !Number.isInteger(level2) || level2 === sample.level) return false;
      if (Math.abs(level2) > speedStepsForFirmware(sample.version).length) return false;
      if (!write("SET," + level2)) return false;
      pendingLevel = { level: level2, time: performance.now() };
      publish();
      return true;
    }
    function waitForSample() {
      clearTimeout(timeout);
      timeout = setTimeout(() => {
        releaseControl();
        sample = void 0;
        frequency.textContent = "\u2014";
        status.textContent = "Ch\u01B0a nh\u1EADn \u0111\u01B0\u1EE3c d\u1EEF li\u1EC7u t\u1EA7n s\u1ED1 t\u1EEB STM32.";
        publish();
      }, sampleTimeout);
    }
    function receive(next) {
      sample = next;
      if (intentional && sample.mode === "F") {
        stop();
        return;
      }
      lastFrameAt = performance.now();
      if (pendingMode?.mode === sample.mode) pendingMode = void 0;
      if (pendingLevel?.level === sample.level) pendingLevel = void 0;
      if (sample.mode === "W" && !webRequested) releaseControl();
      if (sample.mode !== "W" && pendingMode?.mode !== "W") {
        webRequested = false;
        pendingLevel = void 0;
      }
      const text = hzFormat.format(Math.abs(sample.milliHz) / 1e3) + " Hz";
      if (frequency.textContent !== text) frequency.textContent = text;
      const connection = sample.mode ? "\u0110ang \u0111\u1ED3ng b\u1ED9 qua USB." : "\u0110ang \u0111\u1ECDc t\u1EA7n s\u1ED1. C\u1EADp nh\u1EADt firmware \u0111\u1EC3 ch\u1ECDn ngu\u1ED3n \u0111i\u1EC1u khi\u1EC3n.";
      if (status.textContent !== connection) status.textContent = connection;
      waitForSample();
      publish();
    }
    try {
      port = await serial.requestPort();
      await port.open({ baudRate: 115200 });
      opened = true;
      reader = port.readable.getReader();
      writer = port.writable?.getWriter();
      session = { selectMode, setLevel, releaseControl, stop: disconnect };
      button.textContent = "Ng\u1EAFt k\u1EBFt n\u1ED1i";
      button.disabled = false;
      status.textContent = "\u0110ang ch\u1EDD d\u1EEF li\u1EC7u t\u1EEB STM32\u2026";
      publish();
      waitForSample();
      heartbeat = setInterval(() => {
        const now = performance.now();
        if (webRequested && (visibility?.hidden || now - lastFrameAt >= commandTimeout || pendingMode && now - pendingMode.time >= commandTimeout || pendingLevel && now - pendingLevel.time >= commandTimeout)) {
          releaseControl();
        } else if (webRequested && sample?.mode === "W" && !pendingMode) {
          write("PING");
        }
      }, heartbeatPeriod);
      const readFrame = frameReader(receive);
      while (!stopped) {
        const { value, done } = await reader.read();
        if (done || stopped) break;
        readFrame(value);
      }
    } catch (error) {
      if (!port && error.name === "NotFoundError") message = "Ch\u01B0a ch\u1ECDn c\u1ED5ng STM32.";
      else if (!opened) message = "Kh\xF4ng m\u1EDF \u0111\u01B0\u1EE3c c\u1ED5ng USB. Ki\u1EC3m tra k\u1EBFt n\u1ED1i v\xE0 \u0111\xF3ng \u1EE9ng d\u1EE5ng \u0111ang d\xF9ng c\u1ED5ng COM.";
    } finally {
      button.disabled = true;
      stopped = true;
      session = void 0;
      clearInterval(heartbeat);
      clearTimeout(timeout);
      clearTimeout(disconnectTimer);
      reader?.releaseLock();
      if (writeInProgress) await writer.abort().catch(() => {
      });
      writer?.releaseLock();
      if (opened) await port.close().catch(() => {
      });
      frequency.textContent = "\u2014";
      status.textContent = intentional ? "\u0110\xE3 ng\u1EAFt k\u1EBFt n\u1ED1i." : message;
      button.textContent = "K\u1EBFt n\u1ED1i STM32";
      button.disabled = false;
      publish();
    }
  });
  return controls;
}

// source/web/panel.mjs
var byId = (id) => document.getElementById(id);
var link = { connected: false };
var usbControls = attachStm32LiveFrequency({
  serial: navigator.serial,
  button: byId("stm32-connect"),
  frequency: byId("stm32-live-frequency"),
  status: byId("stm32-live-status"),
  modeSwitch: byId("stm32-source"),
  onState: syncBoard
});
var canvas = byId("circuit");
var schematic = byId("schematic");
var expandButton = byId("expand");
var exitSchematic = byId("exit-schematic");
var poles = byId("poles");
var increase = byId("increase");
var decrease = byId("decrease");
var level = 0;
var selectedLevel = () => link.sample?.level ?? level;
var independent = () => !link.connected || link.sample?.mode === null;
var desiredForward = () => selectedLevel() >= 0;
var frequencyChart = byId("frequency-chart");
var inertia = byId("inertia");
var rotorFace = byId("rotor");
var timeScale = byId("time-scale");
var rotorStopRpm = 0.025;
var rotorTimingThreshold = 0.1;
var lastMask = -1;
var lastTime = 0;
var sim;
var controller;
var motor;
var rotorDisplayAngle;
var lastRotorFrame;
var lastDisplayFrame = 0;
var paceSample;
var frequencyHistory = [];
var nextTelemetryTime = 0;
var startup;
var motorPoles = () => Number(poles.value);
var rpmFormat = new Intl.NumberFormat("vi-VN");
var fourDecimalFormat = new Intl.NumberFormat("vi-VN", { minimumFractionDigits: 4, maximumFractionDigits: 4 });
var wallSecondsFormat = new Intl.NumberFormat("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
var rpmText = (rpm) => rpmFormat.format(rpm) + " RPM";
var synchronousRpm = (hz) => rpmText(120 * hz / motorPoles());
var activeSpeedSteps = () => speedStepsForFirmware(link.sample?.version);
var commandHz = () => Math.abs(levelFrequency(selectedLevel(), activeSpeedSteps()));
var emittedHz = () => controller.running ? controller.hz : 0;
var dashboard = byId("dashboard");
var tablist = byId("simulation-tabs");
var schematicTab = byId("schematic-tab");
var tabs = [...tablist.querySelectorAll('[role="tab"]')];
var panelFor = (tab) => byId(tab.getAttribute("aria-controls"));
var transformPanel = byId("transforms");
var transformView = createTransformView(transformPanel);
function showTab(tab) {
  dashboard.dataset.view = panelFor(tab).id;
  for (const button of tabs) {
    button.setAttribute("aria-selected", String(button === tab));
    button.tabIndex = button === tab ? 0 : -1;
    panelFor(button).hidden = button !== tab;
  }
  refreshReadouts();
  if (!transformPanel.hidden) transformView.draw();
}
function selectTab(tab) {
  const hash = "#" + panelFor(tab).id;
  if (location.hash !== hash) history.pushState(null, "", hash);
  showTab(tab);
  window.scrollTo(0, 0);
}
function showLinkedTab() {
  const target = byId(location.hash.slice(1));
  const owner = target?.closest('[role="tabpanel"]');
  const tab = tabs.find((button) => panelFor(button) === owner) ?? schematicTab;
  showTab(tab);
  if (owner && target !== owner) {
    const details = target.closest("details");
    if (details) details.open = true;
    requestAnimationFrame(() => {
      if (location.hash === "#" + target.id) target.scrollIntoView({ block: "start" });
    });
  } else {
    window.scrollTo(0, 0);
  }
}
for (const tab of tabs) tab.addEventListener("click", () => selectTab(tab));
tablist.addEventListener("keydown", (event) => {
  const index = tabs.indexOf(event.target);
  if (index < 0 || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
  event.preventDefault();
  const move = event.key === "ArrowLeft" ? -1 : 1;
  const next = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : (index + move + tabs.length) % tabs.length;
  selectTab(tabs[next]);
  tabs[next].focus();
});
window.addEventListener("hashchange", showLinkedTab);
showLinkedTab();
function clearFrequencyTrace() {
  frequencyHistory = [];
  nextTelemetryTime = 0;
}
function startTiming() {
  startup = { forward: desiredForward(), target: commandHz(), sim: sim.getTime(), wall: performance.now(), frequencyPending: true, rotorPending: true };
  byId("frequency-delay").textContent = byId("rotor-delay").textContent = "\u0110ang \u0111o\u2026";
}
function stopTiming() {
  if (!startup) return;
  if (startup.frequencyPending) byId("frequency-delay").textContent = "D\u1EEBng \u0111o";
  if (startup.rotorPending) byId("rotor-delay").textContent = "D\u1EEBng \u0111o";
  startup = void 0;
}
function recordTelemetry(time) {
  const output = emittedHz();
  const target = commandHz();
  const last = frequencyHistory.at(-1);
  if (last?.target !== target || last?.output !== output) {
    const reading = { time, target, output };
    if (last?.time === time) frequencyHistory[frequencyHistory.length - 1] = reading;
    else frequencyHistory.push(reading);
    while (frequencyHistory.length > 2 && frequencyHistory[1].time < time - 0.03) frequencyHistory.shift();
  }
  if (!startup || !motor) return;
  const frequencyReached = startup.frequencyPending && output === startup.target && controller.forward === startup.forward;
  const rotorStarted = startup.rotorPending && Math.abs(motor.getRotorState().rpm) >= rotorTimingThreshold;
  if (!frequencyReached && !rotorStarted) return;
  const wall = wallSecondsFormat.format((performance.now() - startup.wall) / 1e3);
  const elapsed = fourDecimalFormat.format(Math.max(0, time - startup.sim));
  const delay = wall + " s th\u1EF1c \xB7 " + elapsed + " s m\xF4 ph\u1ECFng";
  if (frequencyReached) {
    byId("frequency-delay").textContent = delay;
    startup.frequencyPending = false;
  }
  if (rotorStarted) {
    byId("rotor-delay").textContent = delay;
    startup.rotorPending = false;
  }
  if (!startup.frequencyPending && !startup.rotorPending) startup = void 0;
}
function updateInertia() {
  const value = inertia.valueAsNumber;
  const text = fourDecimalFormat.format(value) + " kg\xB7m\xB2";
  byId("inertia-value").textContent = text;
  inertia.setAttribute("aria-valuetext", text);
  motor?.setRotorInertia(value);
}
function updateTimeScale() {
  const factor = timeScale.valueAsNumber;
  const displayed = rpmFormat.format(factor) + "\xD7";
  byId("time-scale-value").textContent = displayed;
  timeScale.setAttribute("aria-valuetext", displayed);
  sim?.setTimeScale?.(factor);
  paceSample = void 0;
  byId("simulation-pace").textContent = "\u0110ang \u0111o\u2026";
}
function updatePace(time) {
  const wall = performance.now();
  if (!paceSample || time < paceSample.time) paceSample = { time, wall };
  if (wall - paceSample.wall >= 1e3) {
    const rate = (time - paceSample.time) * 1e6 / (wall - paceSample.wall);
    byId("simulation-pace").textContent = fourDecimalFormat.format(rate) + " ms m\xF4 ph\u1ECFng/s th\u1EF1c";
    paceSample = { time, wall };
  }
}
function syncBoard(next) {
  const before = selectedLevel();
  const wasIndependent = independent();
  if (link.connected !== next.connected) level = 0;
  link = next;
  if (wasIndependent !== independent()) clearFrequencyTrace();
  if (before !== selectedLevel()) {
    stopTiming();
    if (sim && controller && selectedLevel() !== 0) startTiming();
  }
  updateControls();
}
function updateControls() {
  const current = selectedLevel();
  const maxSpeedLevel2 = activeSpeedSteps().length;
  const ready = Boolean(controller && motor && (independent() || link.canSet));
  decrease.disabled = !ready || current === -maxSpeedLevel2;
  increase.disabled = !ready || current === maxSpeedLevel2;
  const levelLabel = current === 0 ? "0 \xB7 D\u1EEBng" : (current > 0 ? "+" : "\u2212") + Math.abs(current) + (current > 0 ? " \xB7 Thu\u1EADn" : " \xB7 Ngh\u1ECBch");
  if (byId("setpoint").textContent !== levelLabel) byId("setpoint").textContent = levelLabel;
  byId("level-frequency").textContent = rpmFormat.format(commandHz()) + " Hz";
  if (controller) {
    if (independent()) controller.setSpeed(commandHz(), desiredForward());
    else {
      const reference = (link.sample?.milliHz ?? 0) / 1e3;
      controller.setSpeed(Math.abs(reference), reference >= 0, true);
    }
    recordTelemetry(sim.getTime());
  }
  refreshReadouts();
}
function changeLevel(increment) {
  if (!sim || !controller || !motor) return;
  const current = selectedLevel();
  const maxSpeedLevel2 = activeSpeedSteps().length;
  const next = Math.max(-maxSpeedLevel2, Math.min(maxSpeedLevel2, current + increment));
  if (next === current) return;
  if (!independent()) {
    if (link.canSet) usbControls.setLevel(next);
    return;
  }
  stopTiming();
  level = next;
  if (level !== 0) startTiming();
  updateControls();
}
function refreshReadouts() {
  if (!sim || !controller) return;
  byId("target-rpm").textContent = synchronousRpm(commandHz());
  const output = emittedHz();
  byId("actual").textContent = byId("frequency-output").textContent = rpmFormat.format(Number(output.toFixed(1))) + " Hz";
  byId("frequency-command").textContent = commandHz() + " Hz";
  byId("sync-rpm").textContent = synchronousRpm(output);
  let state;
  if (link.connected && !link.sample) state = "\u0110ang ch\u1EDD d\u1EEF li\u1EC7u board";
  else if (selectedLevel() === 0) state = "M\u1EE9c 0 \xB7 PWM t\u1EAFt";
  else if (controller.forward !== desiredForward()) state = "\u0110ang gi\u1EA3m t\u1EA7n s\u1ED1 \u0111\u1EC3 \u0111\u1EA3o chi\u1EC1u";
  else state = controller.running ? controller.forward ? "\u0110ang ph\xE1t PWM thu\u1EADn" : "\u0110ang ph\xE1t PWM ngh\u1ECBch" : "Ch\u1EDD ph\xE1t PWM";
  byId("state").textContent = state;
  const time = sim.getTime();
  byId("simtime").textContent = (time * 1e3).toFixed(1) + " ms";
  const rotor = motor?.getRotorState();
  const rpm = rotor?.rpm ?? 0;
  const moving = Math.abs(rpm) >= rotorStopRpm;
  byId("rpm").textContent = byId("rotor-rpm-reading").textContent = rotor ? (moving ? rpmFormat.format(Number(Math.abs(rpm).toFixed(Math.abs(rpm) < 10 ? 2 : 0))) : "0") + " RPM" : "\u2014";
  byId("rotor-status").textContent = !rotor ? "Thi\u1EBFu m\xF4 h\xECnh \u0111\u1ED9ng c\u01A1" : !moving ? controller.running && sim.isRunning() ? "\u0110ang kh\u1EDFi \u0111\u1ED9ng" : "\u0110\u1EE9ng y\xEAn" : rpm > 0 ? "C\xF9ng chi\u1EC1u kim \u0111\u1ED3ng h\u1ED3" : "Ng\u01B0\u1EE3c chi\u1EC1u kim \u0111\u1ED3ng h\u1ED3";
  const solver = byId("solver");
  solver.hidden = sim.isRunning();
  if (!solver.hidden) {
    const reason = sim.getStopMessage();
    solver.textContent = reason ? "CircuitJS \u0111\xE3 d\u1EEBng \xB7 " + reason : "CircuitJS \u0111ang t\u1EA1m d\u1EEBng. D\xF9ng Run / Stop trong khung m\xF4 ph\u1ECFng \u0111\u1EC3 ti\u1EBFp t\u1EE5c.";
  }
  updatePace(time);
  drawFrequencyPlot(frequencyChart, frequencyHistory, time, activeSpeedSteps().at(-1));
}
function renderRotor(now) {
  const elapsed = lastRotorFrame === void 0 ? 0 : Math.min(now - lastRotorFrame, 100);
  lastRotorFrame = now;
  if (!motor) return;
  const { angle, rpm } = motor.getRotorState();
  if (rotorDisplayAngle === void 0) {
    rotorDisplayAngle = angle * 180 / Math.PI % 360;
  } else if (Math.abs(rpm) >= rotorStopRpm && sim.isRunning()) {
    const displayRpm = Math.min(45, 6 + Math.abs(rpm) / 40);
    rotorDisplayAngle = (rotorDisplayAngle + Math.sign(rpm) * displayRpm * 6 * elapsed / 1e3) % 360;
  } else {
    return;
  }
  rotorFace.style.transform = "rotate(" + rotorDisplayAngle.toFixed(3) + "deg)";
}
function render(now) {
  renderRotor(now);
  if (now - lastDisplayFrame >= 100) {
    refreshReadouts();
    if (!transformPanel.hidden) transformView.draw();
    lastDisplayFrame = now;
  }
  requestAnimationFrame(render);
}
decrease.addEventListener("click", () => changeLevel(-1));
increase.addEventListener("click", () => changeLevel(1));
inertia.addEventListener("input", updateInertia);
timeScale.addEventListener("input", updateTimeScale);
poles.addEventListener("change", () => {
  byId("reset").click();
});
async function closeSchematic() {
  schematic.classList.remove("expanded");
  if (document.fullscreenElement === schematic) await document.exitFullscreen();
  expandButton.focus();
}
expandButton.addEventListener("click", async () => {
  selectTab(schematicTab);
  try {
    await schematic.requestFullscreen();
  } catch {
    schematic.classList.add("expanded");
  }
  exitSchematic.focus();
});
exitSchematic.addEventListener("click", () => void closeSchematic());
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && schematic.classList.contains("expanded")) void closeSchematic();
});
document.addEventListener("fullscreenchange", () => {
  if (!document.fullscreenElement && document.activeElement === exitSchematic) expandButton.focus();
});
byId("reset").addEventListener("click", () => {
  usbControls.releaseControl();
  if (sim) {
    sim.setSimRunning(false);
    sim.ontimestep = sim.onreset = sim.onanalyze = void 0;
  }
  sim = controller = motor = void 0;
  level = 0;
  updateControls();
  byId("reset").disabled = true;
  byId("loading").textContent = "\u0110ang n\u1EA1p CircuitJS v\xE0 m\xF4 h\xECnh STM32\u2026";
  byId("loading").hidden = false;
  startup = void 0;
  byId("frequency-delay").textContent = byId("rotor-delay").textContent = "Ch\u01B0a \u0111o";
  canvas.contentWindow.location.reload();
});
async function getText(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error("Kh\xF4ng \u0111\u1ECDc \u0111\u01B0\u1EE3c " + url);
  return r.text();
}
var resources = getText("stm32-inverter.circuitjs");
async function attach() {
  try {
    canvas.contentWindow.oncircuitjsloaded = async (api) => {
      try {
        let resetController = function() {
          level = 0;
          startup = void 0;
          clearFrequencyTrace();
          transformView.reset();
          transformView.draw();
          lastTime = 0;
          lastMask = -1;
          rotorDisplayAngle = paceSample = void 0;
          byId("frequency-delay").textContent = byId("rotor-delay").textContent = "Ch\u01B0a \u0111o";
          controller = createSTM32();
          for (const name of names) sim.setExtVoltage(name, 0);
          updateControls();
          updateInertia();
          motor?.setPolePairs(Number(poles.value) / 2);
        };
        api.setSimRunning(false);
        const circuit = await resources;
        api.importCircuit(circuit, false);
        sim = api;
        const findMotor = () => api.getElements().find((el) => el.getType() === "ThreePhaseMotorElm");
        motor = findMotor();
        if (!motor?.getRotorState || !motor.setRotorInertia || !motor.setPolePairs) throw new Error("Kh\xF4ng truy c\u1EADp \u0111\u01B0\u1EE3c m\xF4 h\xECnh rotor t\u1EEB CircuitJS.");
        resetController();
        updateTimeScale();
        sim.onreset = resetController;
        sim.onanalyze = () => {
          const current = findMotor();
          if (current !== motor) {
            motor = current;
            level = 0;
            stopTiming();
            transformView.reset();
            rotorDisplayAngle = void 0;
            updateControls();
            updateInertia();
          }
          const mask = controller.gates;
          names.forEach((name, i) => api.setExtVoltage(name, mask & 1 << 2 + i ? logicVoltage : 0));
          lastMask = -1;
        };
        sim.ontimestep = () => {
          const now = sim.getTime();
          if (now < lastTime) resetController();
          lastTime = now;
          controller.advance(Math.round(now * clockHz));
          if (motor) transformView.sampleVoltage(now, motor, controller);
          const mask = controller.gates;
          const changes = mask ^ lastMask;
          if (changes !== 0) {
            transformView.recordGates(now, mask);
            names.forEach((name, i) => {
              const bit = 1 << 2 + i;
              if (changes & bit) sim.setExtVoltage(name, mask & bit ? logicVoltage : 0);
            });
            lastMask = mask;
          }
          if (now >= nextTelemetryTime) {
            recordTelemetry(now);
            nextTelemetryTime = now + 5e-5;
          }
        };
        byId("reset").disabled = false;
        byId("loading").hidden = true;
        sim.setSimRunning(true);
        refreshReadouts();
      } catch (err) {
        byId("loading").hidden = false;
        byId("loading").textContent = err.message;
      }
    };
    if (canvas.contentWindow.CircuitJS1) canvas.contentWindow.oncircuitjsloaded(canvas.contentWindow.CircuitJS1);
  } catch (err) {
    byId("loading").textContent = err.message;
  }
}
canvas.addEventListener("load", attach);
var blankCircuit = "$ 1 5e-7 140 40 20 50 5e-10\n";
resources.then(() => {
  canvas.src = "falstad/circuitjs.html?running=false&cct=" + encodeURIComponent(blankCircuit);
}).catch((err) => {
  byId("loading").textContent = err.message;
});
updateControls();
updateInertia();
requestAnimationFrame(render);
