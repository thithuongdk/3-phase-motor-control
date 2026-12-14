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
const modeSwitch = {
  checked: false, disabled: true,
  addEventListener(_type, listener) { this.change = listener; },
};
const visibility = {
  hidden: false,
  addEventListener(_type, listener) { this.change = listener; },
};
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const commands = [];
let state;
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
    writable: new WritableStream({write(chunk) { commands.push(decoder.decode(chunk)); }}),
    async open(options) { assert.deepEqual(options, {baudRate: 115200}); },
    async close() {
      assert.equal(this.readable.locked, false);
      assert.equal(this.writable.locked, false);
      ++closeCount;
    },
  };
}

attachStm32LiveFrequency({button, frequency, status, modeSwitch});
assert.equal(button.disabled, true);

const controls = attachStm32LiveFrequency({
  serial: {
    async requestPort() {
      if (!device) throw new DOMException('Selection canceled', 'NotFoundError');
      return device;
    },
  },
  button, frequency, status, modeSwitch, visibility, onState(next) { state = next; },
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
assert.equal(modeSwitch.disabled, true);
assert.equal(controls.setLevel(1), false);
assert.deepEqual(commands, []);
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
const receive = async line => {
  stream.enqueue(encoder.encode(line + '\n'));
  await setImmediate();
};
await receive('STM32G431,2,F,-14,-50000');
assert.deepEqual(state.sample, {version: 2, mode: 'F', level: -14, milliHz: -50000});
assert.equal(frequency.textContent, '50 Hz');
assert.equal(modeSwitch.disabled, false);
assert.equal(controls.setLevel(1), false);
await receive('STM32G431,2,F,15,50000\nSTM32G431,2,F,14,50001');
assert.equal(state.sample.level, -14);
await receive('STM32G431,3,F,14,1000000');
assert.deepEqual(state.sample, {version: 3, mode: 'F', level: 14, milliHz: 1000000});
await receive('STM32G431,3,F,-14,-1000000');
assert.equal(state.sample.milliHz, -1000000);
await receive('STM32G431,3,F,14,1000001\nSTM32G431,3,F,15,1000000\nSTM32G431,5,F,14,1000000');
assert.equal(state.sample.milliHz, -1000000);

modeSwitch.checked = true;
modeSwitch.change();
assert.equal(controls.setLevel(1), false);
await setImmediate();
assert.deepEqual(commands, ['MODE,W\n']);
await receive('STM32G431,3,F,-14,-1000000');
assert.equal(state.canSet, false);
await receive('STM32G431,3,W,0,0');
assert.equal(state.canSet, true);
assert.equal(controls.setLevel(15), false);
assert.equal(controls.setLevel(-1), true);
assert.equal(controls.setLevel(-2), false);
await setImmediate();
assert.equal(commands.at(-1), 'SET,-1\n');
await receive('STM32G431,3,W,-1,-501');
assert.equal(frequency.textContent, '0,501 Hz');
assert.equal(state.canSet, true);
await setTimeout(215);
assert.ok(commands.includes('PING\n'));

visibility.hidden = true;
visibility.change();
await setImmediate();
assert.equal(state.canSet, false);
assert.equal(commands.at(-1), 'MODE,F\n');
await receive('STM32G431,3,F,0,0');
visibility.hidden = false;
assert.equal(modeSwitch.checked, false);
assert.equal(controls.setLevel(1), false);
await receive('STM32G431,3,W,0,0');
assert.equal(commands.at(-1), 'MODE,F\n');
assert.equal(state.canSet, false);

await receive('STM32G431,3,F,0,0');
await receive('STM32G431,4,F,-16,-1000000');
assert.deepEqual(state.sample, {version: 4, mode: 'F', level: -16, milliHz: -1000000});
await receive('STM32G431,4,F,17,1000000\nSTM32G431,4,F,16,1000001');
assert.equal(state.sample.level, -16);
modeSwitch.checked = true;
modeSwitch.change();
await setImmediate();
await receive('STM32G431,4,W,0,0');
assert.equal(controls.setLevel(-17), false);
for (const [level, hz] of [[1, 5], [2, 10], [-1, -5], [-2, -10], [16, 1000]]) {
  assert.equal(controls.setLevel(level), true);
  await setImmediate();
  assert.equal(commands.at(-1), 'SET,' + level + '\n');
  await receive('STM32G431,4,W,' + level + ',' + hz * 1000);
  assert.equal(state.sample.level, level);
  assert.equal(state.sample.milliHz, hz * 1000);
  assert.equal(state.canSet, true);
}

stream.error(new DOMException('Device lost', 'NetworkError'));
await reading;
assert.equal(closeCount, 2);
assert.equal(button.textContent, 'Kết nối STM32');
assert.equal(frequency.textContent, '—');
assert.equal(status.textContent, 'Mất kết nối STM32.');

console.log('STM32 Web Serial tests passed');
