const colors = ['#62def8', '#ffcb64', '#c6a3ff'];
const channels = [
  ['D8', 'D11', 'D9', 'D12', 'D10', 'D13'],
  ['U GH', 'U GL', 'V GH', 'V GL', 'W GH', 'W GL'],
  ['UV', 'VW', 'WU'],
  ['U→V', 'V→W', 'W→U']
];
const left = 40, right = 36;
const offsets = [0, 6, 12, 15];
const capacity = 65536;
const wrap = n => n & (capacity - 1);

export class ScopeBuffer {
  time = new Float64Array(capacity);
  traces = Array.from({length: 18}, () => new Float32Array(capacity));
  count = 0;

  sample(time, probes) {
    const index = wrap(this.count++);
    this.time[index] = time;
    for (let i = 0; i < 15; i++) this.traces[i][index] = probes[i].getVoltageDiff();
    for (let i = 15; i < 18; i++) this.traces[i][index] = probes[i].getCurrent();
  }

  find(time) {
    let lo = Math.max(0, this.count - capacity), hi = this.count - 1;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (this.time[wrap(mid)] <= time) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }
}

function prepare(canvas) {
  const width = canvas.clientWidth, height = canvas.clientHeight;
  const scale = window.devicePixelRatio || 1;
  const w = Math.round(width * scale), h = Math.round(height * scale);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.font = (width > 460 ? '13' : '11') + 'px system-ui';
  ctx.textBaseline = 'middle';
  return ctx;
}

function line(ctx, x1, y1, x2, y2, color) {
  ctx.beginPath();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.moveTo(x1,y1);
  ctx.lineTo(x2,y2);
  ctx.stroke();
}

function format(value) {
  if (Math.abs(value) < .005) return '0';
  return value.toFixed(Math.abs(value) < 1 ? 2 : Math.abs(value) < 100 ? 1 : 0);
}

function draw(canvas, group, buffer, span, cursor) {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  const ctx = prepare(canvas);
  if (!buffer.count) return;
  const end = buffer.time[wrap(buffer.count - 1)], start = end - span;
  const first = buffer.find(start), selected = wrap(buffer.find(start + cursor * span));
  const width = w - left - right;
  const top = group < 2 ? 3 : 23, bottom = h - 17;
  const x = time => left + (time - start) * width / span;
  const inRange = start + cursor * span >= buffer.time[wrap(first)] - 1e-9;
  ctx.fillStyle = '#a6b9d3';
  ctx.textAlign = 'center';
  for (let i = 0; i <= 4; i++) {
    const px = left + i * width / 4;
    line(ctx, px, top, px, bottom, '#2c3b52');
    const label = (i / 4 - 1) * span * (span < .001 ? 1e6 : 1000);
    if (i % 2 === 0) ctx.fillText(Number(label.toFixed(2)) + (i === 4 ? (span < .001 ? ' µs' : ' ms') : ''), px, h - 6);
  }

  const names = channels[group], stacked = group < 2;
  const row = (bottom - top) / (stacked ? 6 : 1);
  const signals = buffer.traces.slice(offsets[group], offsets[group] + names.length);
  let range = [5, 16, 350, 10][group];
  if (group >= 2) {
    for (const trace of signals) {
      for (let j = first; j < buffer.count; j++) range = Math.max(range, Math.abs(trace[wrap(j)]));
    }
    range = Math.ceil(range / 10) * 10;
    ctx.textAlign = 'right';
    for (const level of [-1, 0, 1]) {
      const py = top + row * (1 - level) / 2;
      line(ctx, left, py, w - right, py, level ? '#334661' : '#667c98');
      ctx.fillText(level * range, left - 5, py);
    }
  }

  for (const [i, name] of names.entries()) {
    const trace = signals[i], color = colors[stacked ? i >> 1 : i];
    const center = top + row * ((stacked ? i : 0) + .5);
    const zero = center + (stacked ? row * .32 : 0);
    const gain = (stacked ? .64 : .5) * row / range;
    const value = inRange ? format(trace[selected]) : '—';
    ctx.fillStyle = color;
    if (stacked) {
      ctx.textAlign = 'left';
      ctx.fillText(name, 1, center);
      ctx.textAlign = 'right';
      ctx.fillText(value, w - 1, center);
      line(ctx, left, zero, w - right, zero, '#273750');
    } else {
      ctx.textAlign = 'center';
      ctx.fillText(name + '  ' + value, (i + .5) * w / 3, 9);
    }

    // Giữ cả hai cực trị trong mỗi cột để không mất khoảng tắt 5 µs khi thu nhỏ.
    ctx.beginPath();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.6;
    let col = -1, min, max, last;
    for (let j = first; j < buffer.count; j++) {
      const k = wrap(j);
      const px = Math.max(left, Math.floor(x(buffer.time[k])));
      const py = zero - gain * trace[k];
      if (px !== col) {
        if (col >= 0) {
          if (min !== max) {
            ctx.lineTo(col, min);
            ctx.lineTo(col, max);
            ctx.lineTo(col, last);
          }
          if (stacked) ctx.lineTo(px,last);
          ctx.lineTo(px,py);
        } else ctx.moveTo(px,py);
        col = px;
        min = max = py;
      }
      min = Math.min(min,py);
      max = Math.max(max,py);
      last = py;
    }
    if (min !== max) {
      ctx.lineTo(col,min);
      ctx.lineTo(col,max);
    }
    ctx.stroke();
  }
  if (cursor !== 1) line(ctx,left + cursor * width,top,left + cursor * width,bottom,'#fff');
}

export function createScopes() {
  const panel = document.getElementById('circuit-panel');
  const canvases = [...panel.querySelectorAll('.wave-grid canvas')];
  const scale = document.getElementById('wave-span');
  const zoom = document.getElementById('wave-zoom');
  const time = document.getElementById('wave-time');
  const buffer = new ScopeBuffer();
  let cursor = 1, indices = [], probes = [];

  function circuit(text) {
    // Tệp tải xuống giữ các scope gốc. Trang web dùng chính các chỉ số đó để vẽ bốn ô lớn.
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    const scopes = [...doc.querySelectorAll('cir > o')];
    indices = scopes.flatMap(scope => [...scope.children].map(p => Number(p.getAttribute('e') ?? scope.getAttribute('en'))));
    if (indices.length !== 18) throw new Error('Không đủ 18 kênh đo trong mạch Mega.');
    for (const scope of scopes) scope.remove();
    return new XMLSerializer().serializeToString(doc);
  }

  function attach(elements) {
    probes = indices.map(index => elements[index]);
    if (!probes.every((p,i) => p?.getType() === (i < 15 ? 'ProbeElm' : 'AmmeterElm'))) {
      probes = [];
      buffer.count = 0;
    }
  }

  function refresh() {
    if (panel.hidden) return;
    const span = Number(scale.value) / 1000;
    canvases.forEach((canvas, i) => draw(canvas,i,buffer,span,cursor));
    time.textContent = !buffer.count ? 'Chưa có dữ liệu' :
      cursor === 1 ? 'Mẫu mới nhất' : 'Δt = ' + ((cursor - 1) * span * 1000).toFixed(3) + ' ms';
  }

  for (const canvas of canvases) {
    canvas.onpointermove = canvas.onpointerdown = event => {
      cursor = Math.min(1, Math.max(0,(event.offsetX - left) / (canvas.clientWidth - left - right)));
    };
    canvas.onpointerleave = event => { if (event.pointerType !== 'touch') cursor = 1; };
  }
  zoom.onclick = () => {
    const expanded = panel.classList.toggle('zoom-plots');
    zoom.setAttribute('aria-pressed', String(expanded));
    zoom.textContent = expanded ? 'Thu nhỏ biểu đồ' : 'Phóng to biểu đồ';
    refresh();
  };
  return {circuit,attach,refresh,
    reset() { buffer.count = 0; cursor = 1; },
    sample(t) { if (probes.length) buffer.sample(t,probes); }
  };
}
