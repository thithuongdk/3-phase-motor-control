// Ve xung UVW va vector dien ap alpha-beta/dq.
// Duty, goc dien va dien ap dung cung khung đo da hoan tat.
import {samplePeriod, createVoltageMeasurement} from './transform-signals.mjs';

const fullTurn = 2 * Math.PI;

const phaseLabels = ['U', 'V', 'W'];
const cyan = '#67e8f9', amber = '#fbbf24', violet = '#c4b5fd';
const textColor = '#d5e1f5', gridColor = '#31455f';
const format = new Intl.NumberFormat('vi-VN', {maximumFractionDigits: 1});

function prepareCanvas(canvas) {
  const width = canvas.clientWidth, height = canvas.clientHeight;
  if (!width || !height) return;
  const scale = window.devicePixelRatio || 1;
  const pixelWidth = Math.round(width * scale), pixelHeight = Math.round(height * scale);
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.clearRect(0, 0, width, height);
  return {ctx, width, height};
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
  ctx.lineTo(endX - head * Math.cos(direction - .48), endY - head * Math.sin(direction - .48));
  ctx.lineTo(endX - head * Math.cos(direction + .48), endY - head * Math.sin(direction + .48));
  ctx.closePath();
  ctx.fill();
}

function drawGates(canvas, points, end, span, phaseBits, divisions) {
  const target = prepareCanvas(canvas);
  if (!target) return;
  const {ctx, width, height} = target;
  const left = 28, right = width - 13;

  const start = end - span;
  const x = tick => left + (tick - start) / span * (right - left);
  const floor = height - 28;
  const initial = points.findLast(point => point.time <= start);
  const visible = points.filter(point => point.time > start && point.time <= end);
  ctx.font = '12px system-ui, sans-serif';

  ctx.beginPath();
  ctx.strokeStyle = gridColor;
  for (let period = 0; period <= divisions; period++) {
    const col = x(start + period * span / divisions);
    ctx.moveTo(col, 12);
    ctx.lineTo(col, floor);
  }
  ctx.stroke();

  for (const [index, bit] of phaseBits.entries()) {
    const color = [cyan, amber, violet][index];
    const low = (index + 1) * floor / 3 - 5, high = low - 23;
    const y = mask => mask & bit ? high : low;
    let state = initial?.mask ?? 0;
    ctx.fillStyle = color;
    ctx.textAlign = 'left';
    ctx.fillText(phaseLabels[index], 8, (high + low) / 2 + 4);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(left, y(state));
    for (const {time: tick, mask} of visible) {
      ctx.lineTo(x(tick), y(state));
      state = mask;
      ctx.lineTo(x(tick), y(state));
    }
    ctx.lineTo(x(end), y(state));
    ctx.stroke();
  }

  arrow(ctx, left, floor, right, floor, textColor);
  ctx.fillStyle = textColor;
  ctx.textAlign = 'center';
  ctx.fillText((span < .001 ? format.format(span * 1e6) + ' µs' : format.format(span * 1000) + ' ms'), (left + right) / 2, height - 9);
}

export function frameDuty(points, end, bit, span) {
  let previous = end - span;
  let mask = points.findLast(point => point.time <= previous)?.mask ?? 0;
  let highTime = 0;
  for (const point of points) {
    if (point.time <= previous) continue;
    if (point.time > end) break;
    if (mask & bit) highTime += point.time - previous;
    previous = point.time;
    mask = point.mask;
  }
  if (mask & bit) highTime += end - previous;
  return highTime / span * 100;
}

function drawVector(canvas, voltage, frame, rotating) {
  const target = prepareCanvas(canvas);
  if (!target) return;
  const {ctx, width, height} = target;
  const {angle, forward, running} = frame;
  const x = width / 2, y = height / 2;
  const radius = Math.min(width, height) * .32;
  const axis = radius * 1.20;

  ctx.strokeStyle = '#55708f';
  ctx.lineWidth = 1;
  ctx.setLineDash([3, 5]);
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, fullTurn);
  ctx.stroke();
  ctx.setLineDash([]);

  const fixed = rotating ? '#758ba7' : textColor;
  arrow(ctx, x - axis, y, x + axis, y, fixed);
  arrow(ctx, x, y + axis, x, y - axis, fixed);
  ctx.font = '600 15px system-ui, sans-serif';
  ctx.fillStyle = fixed;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('α', x + axis + 10, y + (rotating ? 14 : 0));
  ctx.fillText('β', x - (rotating ? 14 : 0), y - axis - 10);

  if (rotating) {
    for (const [axisAngle, color, label] of [[angle, cyan, 'd'], [angle + Math.PI / 2, amber, 'q']]) {
      const dx = Math.cos(axisAngle), dy = -Math.sin(axisAngle);
      arrow(ctx, x - axis * dx, y - axis * dy, x + axis * dx, y + axis * dy, color);
      ctx.fillStyle = color;
      ctx.fillText(label, x + (axis + 10) * dx, y + (axis + 10) * dy);
    }
  } else if (running) {
    const guideRadius = radius + 5;
    const start = forward ? -1.96 : -2.55, end = forward ? -2.55 : -1.96;
    ctx.strokeStyle = '#3c7997';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(x, y, guideRadius, start, end, forward);
    ctx.stroke();
    const endX = x + guideRadius * Math.cos(end), endY = y + guideRadius * Math.sin(end);
    const tangent = end + (forward ? -Math.PI / 2 : Math.PI / 2);
    arrow(ctx, endX - 9 * Math.cos(tangent), endY - 9 * Math.sin(tangent), endX, endY, '#3c7997');
  }

  const magnitude = Math.hypot(voltage.alpha, voltage.beta);
  if (magnitude >= .5) {
    // Vong tron tham chieu tuong ung bus DC 300 V cua mach hien tai.
    const scale = radius / 300;
    arrow(ctx, x, y, x + voltage.alpha * scale, y - voltage.beta * scale, cyan, 3);
  }
  ctx.fillStyle = textColor;
  ctx.beginPath();
  ctx.arc(x, y, 2.5, 0, fullTurn);
  ctx.fill();
}

export function createTransformView(panel, sixStep = false) {
  const phaseBits = sixStep ? [32, 16, 8] : [4, 16, 64];
  const timeSpan = sixStep ? 1 : 3 * samplePeriod;
  const pwmChart = panel.querySelector('#uvw-figure');
  const alphaBetaChart = panel.querySelector('#alphabeta-figure');
  const dqChart = panel.querySelector('#dq-figure');
  const readouts = ['alpha', 'beta', 'd', 'q', 'angle'].map(name => panel.querySelector('#vector-' + name));
  const dutyLabels = phaseLabels.map(phase => panel.querySelector('#duty-' + phase.toLowerCase()));
  const filter = panel.querySelector('#vector-filter');
  const filterStatus = panel.querySelector('#vector-filter-status');
  const vectorMode = panel.querySelector('#vector-mode');
  const rawLabel = panel.querySelector('#vector-raw');
  const filteredLabel = panel.querySelector('#vector-filtered');
  const gates = [];
  // Ở 8 kHz một bước chỉ dài 20,8 µs, ngắn hơn khung PWM 100 µs của STM32.
  const measurement = createVoltageMeasurement(sixStep ? .00001 : samplePeriod);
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
    gates.push({time, mask: highMask});
    while (gates.length > 1 && gates[1].time < time - timeSpan - samplePeriod) gates.shift();
  }

  function draw() {
    if (panel.hidden) return;
    const status = filter.checked ? 'Bật' : 'Tắt';
    if (filterStatus.textContent !== status) {
      filterStatus.textContent = status;
      vectorMode.textContent = filter.checked ? 'Sau lọc' : 'Trước lọc';
    }
    const frame = measurement.read();
    if (!frame) {
      for (const field of [...readouts, ...dutyLabels, rawLabel, filteredLabel]) field.textContent = '—';
      for (const chart of [pwmChart, alphaBetaChart, dqChart]) prepareCanvas(chart);
      return;
    }
    const {raw, filtered, angle, end} = frame;
    const span = Math.min(end, sixStep ? (frame.hz ? 1 / frame.hz : .1) : timeSpan);
    const voltage = filter.checked ? filtered : raw;
    const values = [voltage.alpha, voltage.beta, voltage.d, voltage.q, angle * 360 / fullTurn];
    for (const [index, reading] of readouts.entries()) {
      const value = Math.abs(values[index]) < .05 ? 0 : values[index];
      reading.textContent = format.format(value) + (index === 4 ? '°' : ' V');
    }
    for (const [index, label] of dutyLabels.entries()) {
      label.textContent = format.format(frameDuty(gates, end, phaseBits[index], span)) + '%';
    }
    rawLabel.textContent = format.format(Math.hypot(raw.alpha, raw.beta)) + ' V';
    filteredLabel.textContent = format.format(Math.hypot(filtered.alpha, filtered.beta)) + ' V';
    drawGates(pwmChart, gates, end, span, phaseBits, sixStep ? 6 : 3);
    drawVector(alphaBetaChart, voltage, frame, false);
    drawVector(dqChart, voltage, frame, true);
  }

  filter.addEventListener('change', draw);
  return {draw, reset, recordGates, sampleVoltage: measurement.sample};
}
