import assert from 'node:assert/strict';
import {createSTM32, clockHz, deadTime, pwmPeriod, logicVoltage,
  speedSteps, maxElectricalHz, stopVoltageLow, stopVoltageHigh, potentiometerHz} from './stm32-runtime.mjs';

assert.deepEqual(speedSteps, [30, 50, 70, 90, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000]);
const center = logicVoltage / 2;
const halfStop = (stopVoltageHigh - stopVoltageLow) / 2;
for (const voltage of [stopVoltageLow, 1.5, center, 1.8, stopVoltageHigh]) {
  assert.equal(potentiometerHz(voltage, 100), 0);
  assert.equal(potentiometerHz(voltage, -100), 0);
}
assert.equal(potentiometerHz(0), -maxElectricalHz);
assert.equal(potentiometerHz(logicVoltage), maxElectricalHz);
for (const voltage of [NaN, Infinity, -Infinity, -.01, 3.31]) {
  assert.equal(potentiometerHz(voltage, 100), 0);
}
assert.equal(potentiometerHz(stopVoltageHigh + .01), 0);
assert.equal(potentiometerHz(stopVoltageHigh + .021), 30);
assert.equal(potentiometerHz(stopVoltageHigh + .01, 30), 30);
assert.equal(potentiometerHz(stopVoltageHigh, 30), 0);
assert.equal(potentiometerHz(stopVoltageLow - .01), 0);
assert.equal(potentiometerHz(stopVoltageLow - .021), -30);
assert.equal(potentiometerHz(stopVoltageLow - .01, -30), -30);
assert.equal(potentiometerHz(stopVoltageLow, -30), 0);
for (let i = 0; i < speedSteps.length; ++i) {
  const distance = halfStop + (i + .5) / speedSteps.length * (center - halfStop);
  assert.equal(potentiometerHz(center + distance), speedSteps[i]);
  assert.equal(potentiometerHz(center - distance), -speedSteps[i]);
}
let previousCommand = -1000;
for (let i = 0; i <= 3300; ++i) {
  const voltage = i / 1000;
  const command = potentiometerHz(voltage);
  assert.ok(command >= previousCommand);
  assert.equal(command, -potentiometerHz(logicVoltage - voltage) || 0);
  previousCommand = command;
}
console.log('PASS all 29 signed steps, monotonicity, symmetry, 20% stop band, 20mV hysteresis, invalid ADC input');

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
