import assert from 'node:assert/strict';
import {createSTM32, clockHz, deadTime, pwmPeriod,
  speedSteps, speedStepsForFirmware, levelFrequency, maxSpeedLevel, maxElectricalHz} from './stm32-runtime.mjs';

assert.deepEqual(speedSteps, [5, 10, 30, 50, 70, 90, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000]);
assert.equal(maxSpeedLevel, 16);
assert.equal(levelFrequency(maxSpeedLevel), maxElectricalHz);
const signedSteps = Array.from({length: 33}, (_, index) => levelFrequency(index - maxSpeedLevel));
assert.deepEqual(signedSteps, [...speedSteps].reverse().map(frequency => -frequency).concat(0, speedSteps));
assert.equal(speedStepsForFirmware(4), speedSteps);
assert.deepEqual(speedStepsForFirmware(3), speedSteps.slice(2));
for (const [version, first, last] of [[2, 3, 50], [3, 30, 1000]]) {
  const steps = speedStepsForFirmware(version);
  assert.equal(levelFrequency(1, steps), first);
  assert.equal(levelFrequency(-14, steps), -last);
  assert.throws(() => levelFrequency(15, steps), /Invalid speed level/);
}
for (const invalid of [NaN, Infinity, -17, -0.1, 16.5, 17]) {
  assert.throws(() => levelFrequency(invalid), /Invalid speed level/);
}
console.log('PASS all 33 signed speed levels, stopped at level 0, invalid levels');

const timer = createSTM32();
let cycles = 0, previousMask = 0;
const lastOff = Array(6).fill(-Infinity);
function runFor(duration) {
  const end = cycles + Math.round(duration * clockHz);
  for (; cycles < end; cycles += 4) {
    timer.advance(cycles);
    const mask = timer.gates;
    for (let leg = 0; leg < 3; ++leg) {
      const high = 1 << (2 + leg * 2), low = high << 1;
      assert.notEqual(mask & (high | low), high | low, 'Complementary switches overlap');
    }
    for (let bit = 0; bit < 6; ++bit) {
      const value = 1 << (bit + 2);
      if ((previousMask & value) && !(mask & value)) lastOff[bit] = cycles;
      if (!(previousMask & value) && (mask & value)) {
        assert.ok(cycles - lastOff[bit ^ 1] >= deadTime * clockHz - 4, 'Dead time too short');
      }
    }
    previousMask = mask;
  }
}
runFor(pwmPeriod * 2);
assert.equal(timer.gates, 0);
for (const direction of [true, false]) {
  timer.setSpeed(0);
  runFor(.0002);
  for (const frequency of speedSteps) {
    timer.setSpeed(frequency, direction);
    runFor(.012);
    assert.equal(timer.hz, frequency);
    assert.equal(timer.forward, direction);
  }
}
timer.setSpeed(1000, true);
runFor(.12);
assert.equal(timer.hz, 1000);
assert.equal(timer.forward, true);
timer.setSpeed(1000, false);
runFor(.12);
assert.equal(timer.hz, 1000);
assert.equal(timer.forward, false);
timer.setSpeed(0);
assert.equal(timer.running, false);
assert.equal(timer.gates, 0);
assert.throws(() => timer.setSpeed(1001));
assert.throws(() => timer.setSpeed(-1));
assert.throws(() => timer.setSpeed(NaN));
assert.throws(() => timer.setSpeed(100, 'reverse'));
assert.throws(() => timer.advance(0));
console.log('PASS every frequency in both directions, 1kHz reversal, bounded V/f, no overlap, 4us dead time and immediate stop');

const mirror = createSTM32();
mirror.setSpeed(15.123, true, true);
mirror.advance(0);
assert.equal(mirror.hz, 15.123);
assert.equal(mirror.forward, true);
mirror.setSpeed(0, true, true);
assert.equal(mirror.gates, 0);
mirror.setSpeed(1000, false, true);
mirror.advance(clockHz * pwmPeriod);
assert.equal(mirror.hz, 1000);
assert.equal(mirror.forward, false);
console.log('PASS board telemetry applied at the next PWM frame');
