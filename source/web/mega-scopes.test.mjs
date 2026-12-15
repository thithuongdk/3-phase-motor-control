import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {ScopeBuffer} from './mega-scopes.mjs';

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
    ['UH/COM', 'UL/COM', 'VH/COM', 'VL/COM', 'WH/COM', 'WL/COM'],
    ['G_UH/U', 'G_UL/DCN', 'G_VH/V', 'G_VL/DCN', 'G_WH/W', 'G_WL/DCN'],
    ['U/V', 'V/W', 'W/U'],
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
