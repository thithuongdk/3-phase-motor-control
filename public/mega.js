const byId = id => document.getElementById(id);
const connect = byId('connect');
const hz = byId('hz');
const slider = byId('slider');
const apply = byId('apply');
const stop = byId('stop');
const status = byId('status');
const encoder = new TextEncoder();
const supported = Boolean(navigator.serial);
let session = null;

function render() {
  const online = session?.ready === true;
  const value = hz.valueAsNumber;
  const reverse = online && value * session.target < 0;
  const waiting = online && session.pending !== null;
  const blocked = online && session.coasting;
  const valid = hz.validity.valid && Number.isInteger(value);

  status.dataset.online = String(online);
  byId('target').textContent = online ? session.target + ' Hz' : '—';
  byId('actual').textContent = online ? session.actual + ' Hz' : '—';
  apply.disabled = !online || !valid || waiting || blocked || reverse;
  stop.disabled = !online;
  const canStep = online && session.version === 2 && !blocked && !waiting;
  byId('minus').disabled = !canStep || session.target <= -50;
  byId('plus').disabled = !canStep || session.target >= 50;

  let note = 'Chọn tần số và bấm Gửi lệnh để áp dụng.';
  if (!online) note = 'Cần kết nối với sketch mega_web để gửi lệnh.';
  else if (waiting) note = 'Đang chờ board xác nhận…';
  else if (blocked) note = 'Đã tắt ngõ ra. Chờ rotor dừng hẳn trước khi chạy lại.';
  else if (!valid) note = 'Nhập số nguyên từ −50 đến +50 Hz.';
  else if (reverse) note = 'Bấm Dừng trước khi đổi chiều.';
  else if (session.version === 1) note = 'Nạp sketch v2 để sử dụng nút Tăng và Giảm.';
  else if (value && Math.abs(value) < 17) note = 'Dưới 17 Hz, mỗi bước chỉ phát xung khoảng 10 ms.';
  byId('note').textContent = note;
}

function select(value) {
  slider.value = value;
  hz.value = slider.value;
  render();
}

slider.oninput = () => select(slider.value);
hz.oninput = () => {
  if (hz.validity.valid) slider.value = hz.value;
  render();
};
function step(delta) {
  const target = session.target;
  const next = Math.max(-50, Math.min(50, target + delta));
  const value = next * target < 0 ? 0 : next;
  select(value);
  send(value, delta > 0 ? 'UP' : 'DOWN');
}

byId('minus').onclick = () => step(-5);
byId('plus').onclick = () => step(5);

async function close(s, message) {
  if (session !== s || s.closing) return;
  s.closing = true;
  clearInterval(s.timer);
  s.ready = false;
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
  connect.disabled = false;
  connect.textContent = 'Kết nối USB';
}

function write(s, command) {
  if (s.closing || s !== session) return;
  s.writer.write(encoder.encode('M6,' + command + '\n'))
    .catch(() => close(s, 'Lỗi ghi USB. Kiểm tra lại board.'));
}

function send(hertz, command = hertz === 0 ? 'STOP' : 'SET,' + hertz) {
  const s = session;
  if (!s?.ready || document.hidden) return;
  if (hertz === 0) select(0);
  s.pending = hertz;
  s.sentAt = performance.now();
  write(s, command);
  render();
}

stop.onclick = () => send(0);
apply.onclick = () => {
  if (!apply.disabled) send(hz.valueAsNumber);
};

function receive(s, line) {
  const frame = /^MEGA6,([12]),([01]),(-?\d{1,2}),(-?\d{1,2}),([01])\r?$/.exec(line);
  if (!frame || s.closing || s !== session) return;
  const [, version, active, target, actual, coast] = frame.map(Number);
  if (Math.abs(target) > 50 || Math.abs(actual) > 50) return;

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
  s.version = version;
  s.ready = true;
  s.lastReport = performance.now();
  if (s.target !== target && hz.valueAsNumber === s.target) {
    hz.value = slider.value = target;
  }
  s.target = target;
  s.actual = actual;
  s.coasting = Boolean(coast);
  if (s.pending === target) s.pending = null;
  status.textContent = 'Đã kết nối USB · Mega 2560 · v' + version;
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
    session = s;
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
    status.textContent = message;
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
  status.textContent = 'Cần Chrome hoặc Edge trên máy tính và trang HTTPS hoặc localhost.';
}
select(0);
