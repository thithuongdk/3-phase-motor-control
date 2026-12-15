import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {MegaModel, pins, steps} from '../../public/mega-model.mjs';

import {createVoltageMeasurement} from './transform-signals.mjs';
import {frameDuty} from './transform-view.mjs';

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

test('Four original tabs, hardware downloads and direct Mega controls', () => {
  const html = read('../../public/index.html');
  const panels = [...html.matchAll(/role="tab"[^>]+aria-controls="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(panels, ['circuit-panel', 'measurements', 'transforms', 'hardware']);
  for (const id of [...panels, 'rotor', 'frequency-chart', 'uvw-figure', 'alphabeta-figure',
    'dq-figure', 'mega-source', 'mega-pinmap', 'poles', 'inertia', 'stop', 'minus', 'plus']) {
    assert.ok(html.includes('id="' + id + '"'), id);
  }
  assert.match(html, /href="mega_web.zip" download/);
  assert.match(html, /href="mega-inverter.circuitjs" download/);
});

test('UVW duty uses D8–D10 and accounts for gaps between commutations', () => {
  for (const hz of [-25, 5, 25]) {
    const model = new MegaModel();
    model.set(hz);
    const points = [];
    const period = 1 / Math.abs(hz);
    for (let us = 0; us < period * 1e6; us += 5) {
      const mask = model.advance(us);
      if (mask !== points.at(-1)?.mask) points.push({time: us / 1e6, mask});
    }
    for (const bit of [32, 16, 8]) {
      const duty = frameDuty(points, period, bit, period);
      assert.ok(Math.abs(duty - (hz === 5 ? 10 : 100 / 3)) < .05);
    }
  }
});

test('Only V and W cross between the inverter and the delta motor terminals', () => {
  const circuit = read('../../public/mega-inverter.circuitjs');
  const links = Array.from(circuit.matchAll(/<w x="1040 (\d+) 1168 (\d+)"\/>/g), m => [m[1],m[2]]);
  assert.deepEqual(links, [['240','240'], ['272','304'], ['304','272']]);
  for (const [phase, xy] of [['U','1232 176'], ['V','1408 272'], ['W','1232 368']]) {
    assert.match(circuit, new RegExp('<ln x="' + xy + ' [^"]+" te="' + phase + '_Δ"'));
  }
});

test('Clarke and Park use a -60 degree motor reference after crossing V and W', () => {
  const model = new MegaModel();
  const measure = createVoltageMeasurement();
  const motor = {getVoltage: pin => [150, 0, -300, 0, 150, 0][pin]};
  model.set(25);
  for (let us = 0; us <= 100; us += 5) measure.sample(us / 1e6, motor, model);
  const {raw} = measure.read();
  assert.ok(Math.abs(raw.d - 300) < 1e-6 && Math.abs(raw.q) < 1e-6);
  for (const hz of [-25, 25]) {
    model.set(0);
    model.set(hz);
    const initial = model.electricalAngle;
    model.advance(model.time + 1000);
    assert.equal(Math.sign(model.electricalAngle - initial), Math.sign(hz));
    assert.equal(model.angleIncreasing, hz > 0);
  }
});
