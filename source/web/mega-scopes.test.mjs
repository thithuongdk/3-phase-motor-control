import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {CycleCapture, ScopeBuffer} from './mega-scopes.mjs';
import {MegaModel} from '../../public/mega-model.mjs';

test('Four scopes reference Mega outputs, gate-emitter pairs, line voltages and delta windings', () => {
  const xml = readFileSync(new URL('../../public/mega-inverter.circuitjs', import.meta.url), 'utf8');
  const elements = xml.split('\n').filter(line => /^  <(?!dm\b|ccm\b|o\b)\w+/.test(line));
  const groups = Array.from(xml.matchAll(/<o en="(\d+)"[^>]*>([\s\S]*?)<\/o>/g), ([, first, body]) =>
    Array.from(body.matchAll(/<p(?: e="(\d+)")? v="(\d+)"/g), ([, index, value]) => {
      const i = Number(index ?? first);
      if (value === '3') return elements[i].match(/<Ammeter x="([^"]+)"/)[1];
      assert.equal(value, '0');
      assert.match(elements[i], /<p x=/);
      return [i - 1, i + 1].map(j => elements[j].match(/<ln .*te="([^"]+)"/)[1]).join('/');
    }));
  assert.deepEqual(groups, [
    ['UH/COM', 'VH/COM', 'WH/COM', 'UL/COM', 'VL/COM', 'WL/COM'],
    ['G_UH/U', 'G_VH/V', 'G_WH/W', 'G_UL/DCN', 'G_VL/DCN', 'G_WL/DCN'],
    ['U_Δ/V_Δ', 'V_Δ/W_Δ', 'W_Δ/U_Δ'],
    ['1232 176 1254 188', '1408 272 1386 284', '1232 368 1232 344']
  ]);
  const html = readFileSync(new URL('../../public/index.html', import.meta.url), 'utf8');
  const grid = html.match(/<div class="wave-grid">([\s\S]*?)<\/div>/)[1];
  assert.equal(grid.match(/<canvas /g).length, groups.length);
});

test('All 18 traces retain signed samples and a common time base across wraparound', () => {
  const buffer = new ScopeBuffer();
  const n = buffer.time.length;
  const probes = Array.from({length: 18}, (_, i) => i < 15
    ? {getVoltageDiff: () => i - buffer.count}
    : {getCurrent: () => i - buffer.count});
  for (let i = 0; i < n + 3; i++) buffer.sample(i, probes);
  assert.equal(buffer.find(0), 3);
  assert.equal(buffer.find(n - .5), n - 1);
  assert.equal(buffer.find(n), n);
  assert.equal(buffer.find(n + 4), n + 2);
  buffer.traces.forEach((trace, i) => {
    assert.equal(trace[n - 1], i - n);
    assert.equal(trace[0], i - n - 1);
  });
});

test('Degree view starts at step 0, keeps blanking and follows the signed commutation order', () => {
  const model = new MegaModel();
  const buffer = new ScopeBuffer();
  const cycle = new CycleCapture();
  const forward = ['010001', '100001', '100010', '001010', '001100', '010100'];
  for (const hz of [25, -25, 5, 1]) {
    model.set(hz, true);
    const start = model.time;
    for (let us = 0; us <= 1000000 / Math.abs(hz); us += 5) {
      const mask = model.advance(start + us);
      const index = buffer.count++ % buffer.time.length;
      for (let i = 0; i < 6; i++) buffer.traces[i][index] = mask & (32 >> i) ? 1 : 0;
      cycle.record(buffer, model, mask);
    }
    const data = cycle.complete;
    assert.ok(data.count > 0 && data.count <= data.time.length);
    const read = angle => data.traces.slice(0,6).map(trace => trace[data.find(angle)]).join('');
    const order = hz > 0 ? forward : [forward[0], ...forward.slice(1).reverse()];
    for (const [i, pair] of order.entries()) {
      assert.equal(read(i * 60 + 1), pair);
      assert.equal(read(i * 60 + 30), Math.abs(hz) >= 17 ? pair : '000000');
    }
    assert.equal(read(0), '000000');
    if (hz === 25) {
      assert.equal(read(180.01), '000000');
      assert.equal(read(180.05), forward[3]);
    }
    model.set(0);
    cycle.record(buffer, model, 0);
    assert.equal(cycle.complete.count, 0);
    assert.equal(cycle.current.count, 0);
  }
});
