const frequencyFramePattern = /^STM32G431,([0-9]{1,10})\r?$/;
const maxFrameLength = 'STM32G431,4294967295\r'.length;
const sampleTimeout = 1500;
const hzFormat = new Intl.NumberFormat('vi-VN', {maximumFractionDigits: 3});

function frequencyParser(onFrequency) {
  let pending = '';
  let discard = false;

  return chunk => {
    const lines = chunk.split('\n');
    const tail = lines.pop();

    for (const line of lines) {
      const match = !discard && frequencyFramePattern.exec(pending + line);
      if (match && Number(match[1]) <= 0xffffffff) onFrequency(Number(match[1]));
      pending = '';
      discard = false;
    }

    if (!discard) {
      pending += tail;
      if (pending.length > maxFrameLength) {
        pending = '';
        discard = true;
      }
    }
  };
}

export function attachStm32LiveFrequency({serial, button, frequency, status}) {
  if (!serial) {
    status.textContent = 'Cần Chrome hoặc Edge trên máy tính để kết nối USB.';
    return;
  }

  let stopReading;
  button.disabled = false;
  button.addEventListener('click', async () => {
    if (stopReading) {
      stopReading();
      return;
    }

    button.disabled = true;
    status.textContent = 'Đang mở cổng USB…';
    let port, reader, timeout;
    let opened = false;
    let stopped = false;
    let message = 'Mất kết nối STM32.';
    const waitForFrequency = () => {
      clearTimeout(timeout);
      timeout = setTimeout(() => {
        frequency.textContent = '—';
        status.textContent = 'Chưa nhận được dữ liệu tần số từ STM32.';
      }, sampleTimeout);
    };

    try {
      port = await serial.requestPort();
      await port.open({baudRate: 115200});
      opened = true;
      reader = port.readable.getReader();
      stopReading = () => {
        stopped = true;
        button.disabled = true;
        reader.cancel().catch(() => {});
      };
      button.textContent = 'Ngắt kết nối';
      button.disabled = false;
      status.textContent = 'Đang chờ dữ liệu từ STM32…';
      waitForFrequency();

      const decoder = new TextDecoder();
      const parse = frequencyParser(milliHz => {
        const text = hzFormat.format(milliHz / 1000) + ' Hz';
        if (frequency.textContent !== text) frequency.textContent = text;
        if (status.textContent !== 'Đang nhận dữ liệu qua USB.') {
          status.textContent = 'Đang nhận dữ liệu qua USB.';
        }
        waitForFrequency();
      });

      while (!stopped) {
        const {value, done} = await reader.read();
        if (done || stopped) break;
        parse(decoder.decode(value, {stream: true}));
      }
    } catch (error) {
      if (!port && error.name === 'NotFoundError') message = 'Chưa chọn cổng STM32.';
      else if (!opened) message = 'Không mở được cổng USB. Kiểm tra kết nối và đóng ứng dụng đang dùng cổng COM.';
    } finally {
      button.disabled = true;
      stopReading = undefined;
      clearTimeout(timeout);
      reader?.releaseLock();
      if (opened) await port.close().catch(() => {});
      frequency.textContent = '—';
      status.textContent = stopped ? 'Đã ngắt kết nối.' : message;
      button.textContent = 'Kết nối STM32';
      button.disabled = false;
    }
  });
}
