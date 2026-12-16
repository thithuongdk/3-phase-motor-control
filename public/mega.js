import {setCircuitFrequency, resetCircuit, levels, maxHz, isSetpoint, nextFrequency} from './mega-circuit.js?v=9';

const byId = id => document.getElementById(id);
const connect = byId('connect');
const hz = byId('hz');
const slider = byId('slider');
const stop = byId('stop');
const source = byId('mega-source');
const status = byId('status');
const encoder = new TextEncoder();
const supported = Boolean(navigator.serial);
const limitHz = () => !session || session.version === 4 ? maxHz : session.version === 3 ? 4000 : 50;
let session = null;
let previewHz = 0;

function targetHz() {
  return session?.target ?? previewHz;
}

function render() {
  const online = session?.ready === true;
  const enabled = !session || (online && source.checked);
  const value = hz.valueAsNumber;
  const reverse = value * targetHz() < 0;
  const waiting = online && session.pending !== null;
  const blocked = online && session.coasting;
  const valid = hz.validity.valid && isSetpoint(value);

  status.dataset.online = String(online);
  const target = targetHz();
  byId('level-frequency').textContent = target + ' Hz';
  const index = levels.indexOf(Math.abs(target));
  byId('setpoint').textContent = !target ? '0 · Dừng' : index < 0 ? 'Mức cũ' :
    'Nấc ' + (target > 0 ? '+' : '−') + index;
  byId('board-hz').textContent = online ? session.actual + ' Hz' : '—';
  source.disabled = !online || waiting;
  stop.disabled = Boolean(session && !online);
  const canStep = enabled && !blocked && !waiting;
  slider.disabled = !canStep;
  hz.disabled = !enabled;
  hz.readOnly = waiting || blocked;
  byId('minus').disabled = !canStep || target <= -limitHz();
  byId('plus').disabled = !canStep || target >= limitHz();

  let note = online ? 'Điều khiển trực tiếp Mega qua USB.' : 'Chỉ chạy mô phỏng CircuitJS.';
  if (online && !source.checked) note = 'Chọn Nút mô phỏng để điều khiển từ web.';
  else if (!enabled) note = 'Đang chuyển kết nối USB…';
  else if (waiting) note = 'Đang chờ board xác nhận…';
  else if (blocked) note = 'Đã tắt ngõ ra. Chờ rotor dừng hẳn trước khi chạy lại.';
  else if (!valid) note = 'Chọn một nấc hợp lệ bằng thanh trượt hoặc nhập tần số trong bảng nấc.';
  else if (reverse) note = 'Bấm Dừng trước khi đổi chiều.';
  else if (value !== targetHz()) note = 'Chưa áp dụng mức mới.';
  else if (online && session.version < 4) note = 'Web cho chọn đến ±' + limitHz() + ' Hz với sketch này. Nạp v4 để dùng đủ 21 nấc.';
  else if (value && Math.abs(value) < 17) note = 'Dưới 17 Hz, mỗi bước chỉ phát xung khoảng 10 ms.';
  byId('note').textContent = note;
}

function setLimits() {
  const limit = limitHz();
  hz.min = -limit;
  hz.max = limit;
  slider.min = -levels.indexOf(limit);
  slider.max = levels.indexOf(limit);
}

function syncSlider(value) {
  const index = levels.findIndex(level => level >= Math.abs(value));
  const lower = levels[index - 1];
  const nearest = index > 0 && Math.abs(value) - lower < levels[index] - Math.abs(value) ? index - 1 : index;
  slider.value = Math.sign(value) * nearest;
  slider.setAttribute('aria-valuetext', value + ' Hz');
}

function select(value) {
  hz.value = value;
  syncSlider(value);
  render();
}

slider.oninput = () => {
  const index = slider.valueAsNumber;
  select(Math.sign(index) * levels[Math.abs(index)]);
};
hz.oninput = () => {
  if (hz.validity.valid) syncSlider(hz.valueAsNumber);
  render();
};
function step(direction) {
  const value = nextFrequency(targetHz(), direction);
  if (Math.abs(value) > limitHz()) return;
  select(value);
  if (value && session?.version === 4) send(value, direction > 0 ? 'UP' : 'DOWN');
  else send(value);
}

byId('minus').onclick = () => step(-1);
byId('plus').onclick = () => step(1);

async function close(s, message) {
  if (session !== s || s.closing) return;
  s.closing = true;
  clearInterval(s.timer);
  s.ready = false;
  source.checked = false;
  setCircuitFrequency(0);
  connect.disabled = true;
  status.textContent = message;
  select(0);
  try {
    if (s.openSent) await s.writer.write(encoder.encode('M6,STOP\n'));
  } catch { /* Khi USB đã rút, firmware tự ngắt theo heartbeat. */ }
  try { await s.reader?.cancel(); } catch {}
  s.reader?.releaseLock();
  s.writer?.releaseLock();
  try { await s.port.close(); } catch {}
  session = null;
  setLimits();
  status.textContent = 'Mô phỏng · ' + message;
  render();
  connect.disabled = false;
  connect.textContent = 'Kết nối Mega';
}

function write(s, command) {
  if (s.closing || s !== session) return;
  s.writer.write(encoder.encode('M6,' + command + '\n'))
    .catch(() => close(s, 'Lỗi ghi USB. Kiểm tra lại board.'));
}

function send(hertz, command = hertz === 0 ? 'STOP' : 'SET,' + hertz) {
  const s = session;
  if (document.hidden || !isSetpoint(hertz) || Math.abs(hertz) > limitHz()) return;
  if (!s) {
    previewHz = hertz;
    setCircuitFrequency(hertz);
    select(hertz);
    return;
  }
  if (!s.ready || (hertz !== 0 && !source.checked)) return;
  if (hertz === 0) select(0);
  s.pending = hertz;
  s.sentAt = performance.now();
  write(s, command);
  render();
}

stop.onclick = () => send(0);
source.onchange = () => send(0);
byId('reset').onclick = () => {
  send(0);
  resetCircuit();
};
byId('poles').onchange = () => byId('reset').click();

function commitFrequency() {
  const value = hz.valueAsNumber;
  if (session && (!session.ready || session.coasting || session.pending !== null)) return;
  if (!hz.validity.valid || !isSetpoint(value) || value * targetHz() < 0) return;
  if (value !== targetHz()) send(value);
}

slider.onchange = commitFrequency;
hz.onkeydown = event => {
  if (event.key === 'Enter' && !event.repeat) commitFrequency();
  if (event.key === 'Escape') select(targetHz());
};

function receive(s, line) {
  const frame = /^MEGA6,([1234]),([01]),(-?\d{1,4}),(-?\d{1,4}),([01])\r?$/.exec(line);
  if (!frame || s.closing || s !== session) return;
  const [, version, active, target, actual, coast] = frame.map(Number);
  const limit = version === 4 ? maxHz : version === 3 ? 7000 : 50;
  if (version === 4 && !isSetpoint(target)) return;
  if (Math.abs(target) > limit || Math.abs(actual) > limit) return;

  if (!s.openSent) {
    s.openSent = true;
    write(s, 'OPEN');
    return;
  }
  if (!active) {
    if (s.ready) close(s, 'Board đã ngắt phiên. Hãy kết nối lại.');
    return;
  }
  if (!s.ready && (target || actual)) return;
  if (!s.ready) source.checked = true;
  if (s.version !== version) {
    s.version = version;
    setLimits();
  }
  s.ready = true;
  s.lastReport = performance.now();
  if (s.target !== target && hz.valueAsNumber === s.target) {
    hz.value = target;
    syncSlider(target);
  }
  s.target = target;
  s.actual = actual;
  setCircuitFrequency(actual, true, target);
  s.coasting = Boolean(coast);
  if (s.pending === target) s.pending = null;
  status.textContent = coast ? 'Chờ rotor dừng hẳn.' : 'Mega 2560 · USB v' + version + (source.checked ? ' · Web + D2/D3' : ' · D2/D3');
  render();
}

async function listen(s) {
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    while (!s.closing) {
      const {value, done} = await s.reader.read();
      if (done) break;
      const lines = (buffer + decoder.decode(value, {stream:true})).split('\n');
      buffer = lines.pop();
      if (buffer.length > 128) buffer = '';
      for (const line of lines) receive(s, line);
    }
  } catch { /* disconnect có thể kết thúc stream hoặc trả lỗi. */ }
  close(s, 'Mất USB. Kiểm tra kết nối và trạng thái ngõ ra.');
}

function tick(s) {
  const now = performance.now();
  if (document.hidden) return close(s, 'Đã ngắt do ẩn trang.');
  if (!s.ready) {
    if (now - s.started > 6000) close(s, 'Không nhận được phản hồi mega_web. Kiểm tra cổng và sketch.');
    return;
  }
  if (now - s.lastReport > 500 || (s.pending !== null && now - s.sentAt > 500)) {
    return close(s, 'Quá hạn phản hồi. Kiểm tra board trước khi kết nối lại.');
  }
  if (s.writer.desiredSize > 0) write(s, 'PING');
}

connect.onclick = async () => {
  if (session) return close(session, 'Đã ngắt kết nối USB.');
  connect.disabled = true;
  let port;
  try {
    port = await navigator.serial.requestPort();
    await port.open({baudRate:115200});
    const s = {port, ready:false, pending:null, started:performance.now()};
    previewHz = 0;
    setCircuitFrequency(0);
    session = s;
    setLimits();
    s.reader = port.readable.getReader();
    s.writer = port.writable.getWriter();
    status.textContent = 'Đang nhận diện sketch mega_web…';
    connect.textContent = 'Ngắt USB';
    connect.disabled = false;
    select(0);
    s.timer = setInterval(() => tick(s), 175);
    listen(s);
  } catch (error) {
    const message = error.name === 'NotFoundError' ? 'Chưa chọn cổng USB.'
      : 'Không mở được USB. Đóng Serial Monitor và kiểm tra cổng.';
    if (session) return close(session, message);
    status.textContent = 'Mô phỏng · ' + message;
    connect.disabled = false;
  }
};

function leave() {
  if (session) close(session, 'Đã ngắt khi rời trang. Hãy kết nối lại.');
}

document.addEventListener('visibilitychange', () => { if (document.hidden) leave(); });
window.addEventListener('pagehide', leave);
if (!supported) {
  connect.disabled = true;
  status.textContent = 'Mô phỏng · USB cần Chrome hoặc Edge.';
}
setLimits();
select(0);
