import assert from 'node:assert/strict';
import {setImmediate, setTimeout} from 'node:timers/promises';
import {attachStm32LiveFrequency} from './stm32-live.mjs';

const button = {
  disabled: true,
  textContent: 'Kết nối STM32',
  addEventListener(_type, listener) { this.click = listener; },
};
const frequency = {textContent: '—'};
const status = {textContent: 'Chưa kết nối USB.'};
const encoder = new TextEncoder();
let device;
let stream;
let closeCount = 0;
let cancelCount = 0;

function usbPort() {
  return {
    readable: new ReadableStream({
      start(controller) { stream = controller; },
      cancel() { ++cancelCount; },
    }),
    async open(options) { assert.deepEqual(options, {baudRate: 115200}); },
    async close() {
      assert.equal(this.readable.locked, false);
      ++closeCount;
    },
  };
}

attachStm32LiveFrequency({button, frequency, status});
assert.equal(button.disabled, true);

attachStm32LiveFrequency({
  serial: {
    async requestPort() {
      if (!device) throw new DOMException('Selection canceled', 'NotFoundError');
      return device;
    },
  },
  button, frequency, status,
});
await button.click();
assert.equal(status.textContent, 'Chưa chọn cổng STM32.');
assert.equal(button.disabled, false);

device = usbPort();
let reading = button.click();
await setImmediate();
assert.equal(button.textContent, 'Ngắt kết nối');
assert.equal(frequency.textContent, '—');

stream.enqueue(encoder.encode('other device\nSTM32G431,15'));
await setImmediate();
assert.equal(frequency.textContent, '—');
stream.enqueue(encoder.encode('123\r\nSTM32G431,4294967296\n' + 'x'.repeat(100)));
await setImmediate();
assert.equal(frequency.textContent, '15,123 Hz');
stream.enqueue(encoder.encode('STM32G431,123\n'));
await setImmediate();
assert.equal(frequency.textContent, '15,123 Hz');

await setTimeout(1550);
assert.equal(frequency.textContent, '—');
assert.match(status.textContent, /Chưa nhận được dữ liệu/);
stream.enqueue(encoder.encode('STM32G431,20000\nSTM32G431,0\n'));
await setImmediate();
assert.equal(frequency.textContent, '0 Hz');

await button.click();
await reading;
assert.equal(cancelCount, 1);
assert.equal(closeCount, 1);
assert.equal(frequency.textContent, '—');
assert.equal(button.disabled, false);

device = usbPort();
reading = button.click();
await setImmediate();
stream.enqueue(encoder.encode('STM32G431,501\n'));
await setImmediate();
assert.equal(frequency.textContent, '0,501 Hz');
stream.error(new DOMException('Device lost', 'NetworkError'));
await reading;
assert.equal(closeCount, 2);
assert.equal(button.textContent, 'Kết nối STM32');
assert.equal(frequency.textContent, '—');
assert.equal(status.textContent, 'Mất kết nối STM32.');

console.log('STM32 Web Serial tests passed');
