import assert from 'node:assert/strict';
import {createSTM32, clockHz, deadTime, levelHz, pwmPeriod} from './stm32-runtime.mjs';

const timer = createSTM32();
let time = 0;
const lastOff = Array(6).fill(-Infinity);
let previous = 0;
function runFor(duration) {
  const end = time + duration;
  while (time < end) {
    time += .0000001;
    timer.advance(Math.round(time * clockHz));
    const mask = timer.gates;
    for (let leg = 0; leg < 3; leg++) {
      const high = 1 << (2 + leg * 2), low = high << 1;
      assert.notEqual(mask & (high | low), high | low, 'Complementary switches overlap');
    }
    for (let index = 0; index < 6; index++) {
      const bit = 1 << (index + 2);
      if ((previous & bit) && !(mask & bit)) lastOff[index] = time;
      if (!(previous & bit) && (mask & bit)) {
        assert.ok(time - lastOff[index ^ 1] >= deadTime - .00000011, 'Dead time too short');
      }
    }
    previous = mask;
  }
}
runFor(pwmPeriod * 2);
assert.equal(timer.gates, 0);
for (const level of [1, 2, 3, 0, -1, -2, -3, 0, 3, -3, 0]) {
  timer.setLevel(level);
  runFor(.012);
  assert.equal(timer.hz, levelHz[Math.abs(level)]);
  if (level) assert.equal(timer.forward, level > 0);
  else assert.equal(timer.gates, 0);
}
assert.throws(() => timer.setLevel(4));
assert.throws(() => timer.setLevel(-4));
assert.throws(() => timer.setLevel(1.5));
assert.throws(() => timer.advance(0));
console.log('PASS seven levels, both directions, reversal, zero output, complementary gates, 4 µs dead time, invalid inputs');
