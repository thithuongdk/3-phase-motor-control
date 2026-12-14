import {speedStepsForFirmware} from './stm32-runtime.mjs';

const boardFrame = /^STM32G431,([234]),([FW]),(-?[0-9]{1,2}),(-?[0-9]{1,7})\r?$/;
const legacyFrame = /^STM32G431,([0-9]{1,10})\r?$/;
const sampleTimeout = 1500;
const commandTimeout = 400;
const heartbeatPeriod = 200;
const encoder = new TextEncoder();
const hzFormat = new Intl.NumberFormat('vi-VN', {maximumFractionDigits: 3});

function parseFrame(line) {
  const match = boardFrame.exec(line);
  if (match) {
    const [, versionText, mode, levelText, frequencyText] = match;
    const version = Number(versionText);
    const level = Number(levelText);
    const milliHz = Number(frequencyText);
    const steps = speedStepsForFirmware(version);
    if (Math.abs(level) <= steps.length && Math.abs(milliHz) <= steps.at(-1) * 1000) {
      return {version, mode, level, milliHz};
    }
  }
  const legacy = legacyFrame.exec(line);
  if (legacy && Number(legacy[1]) <= 0xffffffff) return {mode: null, milliHz: Number(legacy[1])};
}

function frameReader(onFrame) {
  let pending = '';
  let discard = false;
  const decoder = new TextDecoder();
  return chunk => {
    const lines = decoder.decode(chunk, {stream: true}).split('\n');
    const tail = lines.pop();

    for (const line of lines) {
      const sample = !discard && parseFrame(pending + line);
      if (sample) onFrame(sample);
      pending = '';
      discard = false;
    }

    if (!discard) {
      pending += tail;
      if (pending.length > 32) {
        pending = '';
        discard = true;
      }
    }
  };
}

export function attachStm32LiveFrequency({serial, button, frequency, status, modeSwitch,
  onState = () => {}, visibility = globalThis.document}) {
  let session;
  const controls = {
    setLevel: level => session?.setLevel(level),
    releaseControl: () => session?.releaseControl(),
  };
  if (!serial) {
    status.textContent = 'Cần Chrome hoặc Edge trên máy tính để kết nối USB.';
    return controls;
  }

  button.disabled = false;
  modeSwitch.addEventListener('change', () => session?.selectMode(modeSwitch.checked));
  visibility?.addEventListener('visibilitychange', () => {
    if (visibility.hidden) controls.releaseControl();
  });
  button.addEventListener('click', async () => {
    if (session) {
      session.stop();
      return;
    }

    button.disabled = true;
    status.textContent = 'Đang mở cổng USB…';
    let port, reader, writer, timeout, heartbeat, disconnectTimer;
    let opened = false;
    let stopped = false;
    let intentional = false;
    let writeInProgress = false;
    let sendPhysical = false;
    let webRequested = false;
    let pendingMode, pendingLevel, sample;
    let lastFrameAt = 0;
    let message = 'Mất kết nối STM32.';

    function canSet() {
      return !stopped && !intentional && webRequested && sample?.mode === 'W' && !pendingMode && !pendingLevel &&
        !writeInProgress && performance.now() - lastFrameAt < commandTimeout && !visibility?.hidden;
    }

    function publish() {
      modeSwitch.disabled = stopped || intentional || !writer || !sample?.mode || Boolean(pendingMode);
      modeSwitch.checked = webRequested && (pendingMode?.mode === 'W' || sample?.mode === 'W');
      onState({connected: !stopped, sample: stopped ? undefined : sample, canSet: canSet()});
    }

    function stop() {
      stopped = true;
      button.disabled = true;
      reader.cancel().catch(() => {});
    }

    function disconnect() {
      intentional = true;
      button.disabled = true;
      if (webRequested || sample?.mode === 'W') {
        releaseControl();
        disconnectTimer = setTimeout(stop, commandTimeout);
      } else {
        stop();
      }
    }

    function write(command) {
      if (!writer || stopped || writeInProgress) return false;
      writeInProgress = true;
      writer.write(encoder.encode(command + '\n')).then(() => {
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
      if (sendPhysical && write('MODE,F')) sendPhysical = false;
    }

    function releaseControl() {
      if (!webRequested && pendingMode?.mode !== 'W' && sample?.mode !== 'W') return;
      webRequested = false;
      pendingLevel = undefined;
      if (pendingMode?.mode !== 'F') {
        pendingMode = {mode: 'F', time: performance.now()};
        sendPhysical = true;
        flushPhysical();
      }
      publish();
    }

    function selectMode(web) {
      if (!web) {
        releaseControl();
      } else if (sample?.mode === 'F' && !pendingMode && !visibility?.hidden &&
        performance.now() - lastFrameAt < commandTimeout && write('MODE,W')) {
        webRequested = true;
        pendingMode = {mode: 'W', time: performance.now()};
      }
      publish();
    }

    function setLevel(level) {
      if (!canSet() || !Number.isInteger(level) || level === sample.level) return false;
      if (Math.abs(level) > speedStepsForFirmware(sample.version).length) return false;
      if (!write('SET,' + level)) return false;
      pendingLevel = {level, time: performance.now()};
      publish();
      return true;
    }

    function waitForSample() {
      clearTimeout(timeout);
      timeout = setTimeout(() => {
        releaseControl();
        sample = undefined;
        frequency.textContent = '—';
        status.textContent = 'Chưa nhận được dữ liệu tần số từ STM32.';
        publish();
      }, sampleTimeout);
    }

    function receive(next) {
      sample = next;
      if (intentional && sample.mode === 'F') {
        stop();
        return;
      }
      lastFrameAt = performance.now();
      if (pendingMode?.mode === sample.mode) pendingMode = undefined;
      if (pendingLevel?.level === sample.level) pendingLevel = undefined;
      if (sample.mode === 'W' && !webRequested) releaseControl();
      if (sample.mode !== 'W' && pendingMode?.mode !== 'W') {
        webRequested = false;
        pendingLevel = undefined;
      }
      const text = hzFormat.format(Math.abs(sample.milliHz) / 1000) + ' Hz';
      if (frequency.textContent !== text) frequency.textContent = text;
      const connection = sample.mode ? 'Đang đồng bộ qua USB.' : 'Đang đọc tần số. Cập nhật firmware để chọn nguồn điều khiển.';
      if (status.textContent !== connection) status.textContent = connection;
      waitForSample();
      publish();
    }

    try {
      port = await serial.requestPort();
      await port.open({baudRate: 115200});
      opened = true;
      reader = port.readable.getReader();
      writer = port.writable?.getWriter();
      session = {selectMode, setLevel, releaseControl, stop: disconnect};
      button.textContent = 'Ngắt kết nối';
      button.disabled = false;
      status.textContent = 'Đang chờ dữ liệu từ STM32…';
      publish();
      waitForSample();
      heartbeat = setInterval(() => {
        const now = performance.now();
        if (webRequested && (visibility?.hidden || now - lastFrameAt >= commandTimeout ||
          (pendingMode && now - pendingMode.time >= commandTimeout) ||
          (pendingLevel && now - pendingLevel.time >= commandTimeout))) {
          releaseControl();
        } else if (webRequested && sample?.mode === 'W' && !pendingMode) {
          write('PING');
        }
      }, heartbeatPeriod);

      const readFrame = frameReader(receive);
      while (!stopped) {
        const {value, done} = await reader.read();
        if (done || stopped) break;
        readFrame(value);
      }
    } catch (error) {
      if (!port && error.name === 'NotFoundError') message = 'Chưa chọn cổng STM32.';
      else if (!opened) message = 'Không mở được cổng USB. Kiểm tra kết nối và đóng ứng dụng đang dùng cổng COM.';
    } finally {
      button.disabled = true;
      stopped = true;
      session = undefined;
      clearInterval(heartbeat);
      clearTimeout(timeout);
      clearTimeout(disconnectTimer);
      reader?.releaseLock();
      if (writeInProgress) await writer.abort().catch(() => {});
      writer?.releaseLock();
      if (opened) await port.close().catch(() => {});
      frequency.textContent = '—';
      status.textContent = intentional ? 'Đã ngắt kết nối.' : message;
      button.textContent = 'Kết nối STM32';
      button.disabled = false;
      publish();
    }
  });
  return controls;
}
