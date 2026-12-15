import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {MegaModel, pins, steps} from '../../public/mega-model.mjs';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');

test('CircuitJS maps the six sketch outputs in D8 to D13 order', () => {
  const circuit = read('../../public/mega-inverter.circuitjs');
  const sketch = read('../mega/mega_web/mega_web.ino');
  assert.deepEqual(steps, Array.from(sketch.matchAll(/0b([01]{6})/g), m => parseInt(m[1], 2)));
  assert.deepEqual(pins, ['D8_UH', 'D9_VH', 'D10_WH', 'D11_UL', 'D12_VL', 'D13_WL']);
  const sources = [...circuit.matchAll(/<ExtVoltage [^>]*maxv="5" nm="([^"]+)"/g)];
  assert.deepEqual(sources.map(m => m[1]), [pins[0], pins[3], pins[1], pins[4], pins[2], pins[5]]);
  assert.doesNotMatch(circuit, /STM32|WEACT|SVPWM|TIM1/);
  assert.doesNotMatch(read('../../public/index.html'), /STM32|panel\.js|Gửi lệnh/i);
});

test('Signed six-step masks, dead time and low-frequency off intervals', () => {
  for (let hz = -50; hz <= 50; hz++) {
    const model = new MegaModel();
    model.set(hz, true);
    let changes = 0;
    let last = 0;
    for (let us = 0; us < 1000000; us += 5) {
      const mask = model.advance(us);
      if (mask && mask !== last) {
        assert.equal(last, 0);
        assert.equal(mask, steps[(6 + Math.sign(hz) * (changes % 6)) % 6]);
        changes++;
      }
      last = mask;
    }
    assert.equal(changes, 6 * Math.abs(hz));
    model.set(0);
    assert.equal(model.advance(1000000), 0);
  }
  const model = new MegaModel();
  model.set(1);
  for (const t of [0, 1, 2, 3, 4]) assert.equal(model.advance(t), 0);
  assert.equal(model.advance(5), 17);
  assert.equal(model.advance(10004), 17);
  assert.equal(model.advance(10005), 0);
});

test('Local ramp and USB feedback use distinct frequency sources', () => {
  for (const sign of [-1, 1]) {
    const model = new MegaModel();
    model.set(50 * sign);
    assert.equal(model.actual, 33 * sign);
    for (let t = 0; t <= 170000; t += 5) model.advance(t);
    assert.equal(model.actual, 50 * sign);
    model.set(21 * sign, true);
    assert.equal(model.actual, 21 * sign);
    model.set(0, true);
    assert.equal(model.advance(170005), 0);
    assert.throws(() => model.set(51 * sign));
  }
});
