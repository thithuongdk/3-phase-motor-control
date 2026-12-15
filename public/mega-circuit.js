import {MegaModel, pins} from './mega-model.mjs';

const frame = document.getElementById('circuit');
const info = document.getElementById('solver');
const model = new MegaModel();
let api, motor, previous = -1;

function drive(mask) {
  if (!api || previous === mask) return;
  const changes = previous ^ mask;
  for (let i = 0; i < pins.length; i++) {
    const bit = 32 >> i;
    if (changes & bit) api.setExtVoltage(pins[i], mask & bit ? 5 : 0);
  }
  previous = mask;
}

export function setCircuitFrequency(hz, fromBoard = false) {
  model.set(hz, fromBoard);
  if (!hz) drive(0);
}

export function simulatedHz() {
  return model.actual;
}

function resetTime() {
  const target = model.target;
  const actual = model.actual;
  model.time = 0;
  model.set(0);
  model.set(actual, true);
  model.set(target);
  previous = -1;
  drive(0);
}

function refresh() {
  const rpm = motor?.getRotorState().rpm;
  const running = api.isRunning();
  const state = !model.actual ? 'Tắt ngõ ra' : 'Bước ' + (model.step + 1) + '/6 · ' +
    (pins.filter((_, i) => previous & (32 >> i)).map(pin => pin.split('_')[0]).join(' + ') || 'Tạm tắt');
  info.textContent = running ? state : api.getStopMessage() || 'CircuitJS đang tạm dừng';
  document.getElementById('rpm').textContent = Number.isFinite(rpm) ? (Math.abs(rpm) < 0.05 ? 0 : rpm).toFixed(1) + ' RPM' : '—';
  document.getElementById('sim-time').textContent = (api.getTime() * 1000).toFixed(1) + ' ms';
  document.getElementById('sim-hz').textContent = model.actual + ' Hz';
}

function loadCircuit(sim, circuit) {
  if (api === sim) return;
  try {
    sim.setSimRunning(false);
    sim.importCircuit(circuit, false);
    api = sim;
    const analyze = () => {
      motor = api.getElements().find(el => el.getType() === 'ThreePhaseMotorElm');
      motor?.setPolePairs(2);
      previous = -1;
    };
    analyze();
    if (!motor?.getRotorState) throw new Error('Không tìm thấy động cơ ba pha.');
    resetTime();
    api.onanalyze = analyze;
    api.onreset = resetTime;
    api.ontimestep = () => {
      const us = Math.round(api.getTime() * 1e6);
      if (us < model.time) resetTime();
      drive(model.advance(us));
    };
    api.setTimeScale(2);
    api.setSimRunning(true);
    setInterval(refresh, 120);
    refresh();
  } catch (error) {
    info.textContent = 'Lỗi CircuitJS · ' + error.message;
  }
}

async function start() {
  const response = await fetch('mega-inverter.circuitjs');
  if (!response.ok) throw new Error('Không tải được mạch Mega.');
  const circuit = await response.text();
  frame.addEventListener('load', () => {
    const win = frame.contentWindow;
    win.oncircuitjsloaded = sim => loadCircuit(sim, circuit);
    if (win.CircuitJS1) loadCircuit(win.CircuitJS1, circuit);
  });
  const mobile = window.matchMedia('(max-width: 720px)').matches;
  frame.src = 'falstad/circuitjs.html?running=false&hideSidebar=' + mobile + '&cct=' + encodeURIComponent('$ 1 1e-6 140 40 20 50 5e-10\n');
}

document.getElementById('expand').onclick = async () => {
  if (document.fullscreenElement) await document.exitFullscreen();
  else await document.getElementById('schematic').requestFullscreen();
};
document.addEventListener('fullscreenchange', () => {
  document.getElementById('expand').textContent = document.fullscreenElement ? 'Thu nhỏ' : 'Phóng to';
});
start().catch(error => { info.textContent = error.message; });
