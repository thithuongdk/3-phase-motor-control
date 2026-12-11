// Test tren Node.js cho mo hinh PWM va quy uoc LED cua web.
import assert from 'node:assert/strict';
import {createSTM32, clockHz, deadTime, levelHz, pwmPeriod, levelLedTiming} from './stm32-runtime.mjs';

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
  if (level === 0) {
    assert.equal(timer.gates, 0);
    assert.equal(timer.running, false);
  }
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

assert.deepEqual(levelLedTiming(0), {onMs: 0, offMs: 0});
for (const level of [1, 2, 3]) {
  const forward = levelLedTiming(level), reverse = levelLedTiming(-level);
  assert.equal(forward.onMs, reverse.offMs);
  assert.equal(forward.offMs, reverse.onMs);
  assert.ok(forward.onMs > forward.offMs);
  assert.ok(reverse.onMs < reverse.offMs);
  assert.equal(forward.onMs + forward.offMs, [0, 2000, 1000, 500][level]);
}
assert.throws(() => levelLedTiming(4));
console.log('PASS PC6 LED seven levels, directional duty cycle, timing and zero state');

// Lenh Hz lien tuc duoc dung khi doc dien ap bien tro PA0.
const {potentiometerHz}=await import('./stm32-runtime.mjs');
assert.equal(potentiometerHz(0),0);
assert.equal(potentiometerHz(.05),0);
assert.equal(potentiometerHz(1.65),25);
assert.equal(potentiometerHz(3.2835),50);
assert.equal(potentiometerHz(NaN),0);
assert.equal(potentiometerHz(Infinity),0);
for(const [voltage,forward] of [[1.65,true],[2.1,true],[3.2835,false],[0,false]]) {
  const frequency=potentiometerHz(voltage);
  timer.setSpeed(frequency,forward);
  runFor(.012);
  assert.equal(timer.hz,frequency);
  if(frequency) assert.equal(timer.forward,forward);
  else assert.equal(timer.gates,0);
}
assert.throws(()=>timer.setSpeed(51));
assert.throws(()=>timer.setSpeed(NaN));
assert.throws(()=>timer.setSpeed(25,'reverse'));
timer.setLevel(1);
runFor(.012);
assert.equal(timer.hz,15);
assert.equal(timer.forward,true);
console.log('PASS PA0 voltage mapping, continuous Hz, complementary gates, reversal, stop and button compatibility');
