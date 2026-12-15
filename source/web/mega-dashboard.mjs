import {createScopes} from './mega-scopes.mjs';
import {MegaModel, pins} from '../../public/mega-model.mjs';
import {drawFrequencyPlot} from './frequency-plot.mjs';
import {createTransformView} from './transform-view.mjs';

const byId=id=>document.getElementById(id);
const controller=new MegaModel();
const scopes=createScopes();
let requested=0;
const commandHz=()=>requested;
const emittedHz=()=>controller.actual;
const canvas=byId('circuit');
const schematic=byId('schematic');
const expandButton=byId('expand');
const exitSchematic=byId('exit-schematic');
const poles=byId('poles');
const frequencyChart=byId('frequency-chart');
const inertia=byId('inertia');

const rotorFace=byId('rotor');
const timeScale=byId('time-scale');
const rotorStopRpm=.025;
const rotorTimingThreshold=.1;


let lastMask=-1, lastTime=0, sim, motor;
let rotorDisplayAngle, lastRotorFrame, lastDisplayFrame=0, paceSample;
let frequencyHistory=[], nextTelemetryTime=0, startup;
const motorPoles=()=>Number(poles.value);
const rpmFormat=new Intl.NumberFormat('vi-VN');
const fourDecimalFormat=new Intl.NumberFormat('vi-VN',{minimumFractionDigits:4,maximumFractionDigits:4});
const wallSecondsFormat=new Intl.NumberFormat('vi-VN',{minimumFractionDigits:1,maximumFractionDigits:1});
const rpmText=rpm=>rpmFormat.format(rpm)+' RPM';
const synchronousRpm=hz=>rpmText(120*Math.abs(hz)/motorPoles());
const dashboard=byId('dashboard');
const tablist=byId('simulation-tabs');
const schematicTab=byId('schematic-tab');
const tabs=[...tablist.querySelectorAll('[role="tab"]')];
const panelFor=tab=>byId(tab.getAttribute('aria-controls'));
const transformPanel=byId('transforms');
const transformView=createTransformView(transformPanel,true);

function showTab(tab) {
  dashboard.dataset.view=panelFor(tab).id;
  for(const button of tabs) {
    button.setAttribute('aria-selected',String(button===tab));
    button.tabIndex=button===tab?0:-1;
    panelFor(button).hidden=button!==tab;
  }
  refreshReadouts();
  if(!transformPanel.hidden) transformView.draw();
}

function selectTab(tab) {
  const hash='#'+panelFor(tab).id;
  if(location.hash!==hash) history.pushState(null,'',hash);
  showTab(tab);
  window.scrollTo(0,0);
}

function showLinkedTab() {
  const target=byId(location.hash.slice(1));
  const owner=target?.closest('[role="tabpanel"]');
  const tab=tabs.find(button=>panelFor(button)===owner)??schematicTab;
  showTab(tab);
  if(owner&&target!==owner) {
    const details=target.closest('details');
    if(details) details.open=true;
    requestAnimationFrame(()=>{
      if(location.hash==='#'+target.id) target.scrollIntoView({block:'start'});
    });
  } else {
    window.scrollTo(0,0);
  }
}

for(const tab of tabs) tab.addEventListener('click',()=>selectTab(tab));
tablist.addEventListener('keydown',event=>{
  const index=tabs.indexOf(event.target);
  if(index<0||!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
  event.preventDefault();
  const move=event.key==='ArrowLeft'?-1:1;
  const next=event.key==='Home'?0:event.key==='End'?tabs.length-1:(index+move+tabs.length)%tabs.length;
  selectTab(tabs[next]);
  tabs[next].focus();
});
window.addEventListener('hashchange',showLinkedTab);
showLinkedTab();

function clearFrequencyTrace() {
  frequencyHistory=[];
  nextTelemetryTime=0;
}

function startTiming() {
  startup={target:commandHz(),sim:sim.getTime(),wall:performance.now(),frequencyPending:true,rotorPending:true};
  byId('frequency-delay').textContent=byId('rotor-delay').textContent='Đang đo…';
}

function stopTiming() {
  if(!startup) return;
  if(startup.frequencyPending) byId('frequency-delay').textContent='Dừng đo';
  if(startup.rotorPending) byId('rotor-delay').textContent='Dừng đo';
  startup=undefined;
}

function recordTelemetry(time) {
  const output=emittedHz();
  const target=commandHz();
  const last=frequencyHistory.at(-1);
  if(last?.target!==target||last?.output!==output) {
    const reading={time,target,output};
    if(last?.time===time) frequencyHistory[frequencyHistory.length-1]=reading;
    else frequencyHistory.push(reading);
    while(frequencyHistory.length>2&&frequencyHistory[1].time<time-.5) frequencyHistory.shift();
  }
  if(!startup||!motor) return;
  const frequencyReached=startup.frequencyPending&&output===startup.target;
  const rotorStarted=startup.rotorPending&&Math.abs(motor.getRotorState().rpm)>=rotorTimingThreshold;
  if(!frequencyReached&&!rotorStarted) return;
  const wall=wallSecondsFormat.format((performance.now()-startup.wall)/1000);
  const elapsed=fourDecimalFormat.format(Math.max(0,time-startup.sim));
  const delay=wall+' s thực · '+elapsed+' s mô phỏng';
  if(frequencyReached) {
    byId('frequency-delay').textContent=delay;
    startup.frequencyPending=false;
  }
  if(rotorStarted) {
    byId('rotor-delay').textContent=delay;
    startup.rotorPending=false;
  }
  if(!startup.frequencyPending&&!startup.rotorPending) startup=undefined;
}

function updateInertia() {
  const value=inertia.valueAsNumber;
  const text=fourDecimalFormat.format(value)+' kg·m²';
  byId('inertia-value').textContent=text;
  inertia.setAttribute('aria-valuetext',text);
  motor?.setRotorInertia(value);
}

function updateTimeScale() {
  const factor=timeScale.valueAsNumber;
  const displayed=rpmFormat.format(factor)+'×';
  byId('time-scale-value').textContent=displayed;
  timeScale.setAttribute('aria-valuetext',displayed);
  sim?.setTimeScale?.(factor);
  paceSample=undefined;
  byId('simulation-pace').textContent='Đang đo…';
}

function updatePace(time) {
  const wall=performance.now();
  if(!paceSample||time<paceSample.time) paceSample={time,wall};
  if(wall-paceSample.wall>=1000) {
    const rate=(time-paceSample.time)*1e6/(wall-paceSample.wall);
    byId('simulation-pace').textContent=fourDecimalFormat.format(rate)+' ms mô phỏng/s thực';
    paceSample={time,wall};
  }
}


export function setCircuitFrequency(hz, fromBoard=false, target=hz) {
  if(requested!==target) {
    stopTiming();
    requested=target;
    if(sim&&target) startTiming();
  }
  controller.set(hz,fromBoard);
  if(!sim) return;
  if(!hz) drive(0);
  recordTelemetry(sim.getTime());
  refreshReadouts();
}

function refreshReadouts() {
  if(!sim||!controller) return;
  byId('target-rpm').textContent=synchronousRpm(commandHz());
  const output=emittedHz();
  byId('actual').textContent=byId('frequency-output').textContent=rpmFormat.format(Number(output.toFixed(1)))+' Hz';
  byId('frequency-command').textContent=commandHz()+' Hz';
  byId('sync-rpm').textContent=synchronousRpm(output);

  const active=pins.filter((_,i)=>lastMask>0&&(lastMask&(32>>i))).map(pin=>pin.split('_')[0]);
  byId('state').textContent=controller.running?'Bước '+controller.step+' · '+(active.join(' + ')||'Tạm tắt'):'Mức 0 · Tắt ngõ ra';
  const time=sim.getTime();
  byId('simtime').textContent=(time*1000).toFixed(1)+' ms';
  const rotor=motor?.getRotorState();
  const rpm=rotor?.rpm??0;
  const moving=Math.abs(rpm)>=rotorStopRpm;
  byId('rpm').textContent=byId('rotor-rpm-reading').textContent=rotor?(moving?rpmFormat.format(Number(Math.abs(rpm).toFixed(Math.abs(rpm)<10?2:0))):'0')+' RPM':'—';
  byId('rotor-status').textContent=!rotor?'Thiếu mô hình động cơ':!moving?(controller.running&&sim.isRunning()?'Đang khởi động':'Đứng yên'):rpm>0?'Cùng chiều kim đồng hồ':'Ngược chiều kim đồng hồ';
  const solver=byId('solver');
  solver.hidden=sim.isRunning();
  if(!solver.hidden) {
    const reason=sim.getStopMessage();
    solver.textContent=reason?'CircuitJS đã dừng · '+reason:'CircuitJS đang tạm dừng. Dùng Run / Stop trong khung mô phỏng để tiếp tục.';
  }
  updatePace(time);
  drawFrequencyPlot(frequencyChart,frequencyHistory,time,50,true);
}

function renderRotor(now) {
  const elapsed=lastRotorFrame===undefined?0:Math.min(now-lastRotorFrame,100);
  lastRotorFrame=now;
  if(!motor) return;
  const {angle,rpm}=motor.getRotorState();
  if(rotorDisplayAngle===undefined) {
    rotorDisplayAngle=angle*180/Math.PI%360;
  } else if(Math.abs(rpm)>=rotorStopRpm&&sim.isRunning()) {
    // Goc CSS duong quay theo chieu kim dong ho. Dung dau RPM tu bo giai.
    const displayRpm=Math.min(45,6+Math.abs(rpm)/40);
    rotorDisplayAngle=(rotorDisplayAngle+Math.sign(rpm)*displayRpm*6*elapsed/1000)%360;
  } else {
    return;
  }
  rotorFace.style.transform='rotate('+rotorDisplayAngle.toFixed(3)+'deg)';
}

function render(now) {
  renderRotor(now);
  if(now-lastDisplayFrame>=100) {
    refreshReadouts();
    scopes.refresh();
    if(!transformPanel.hidden) transformView.draw();
    lastDisplayFrame=now;
  }
  requestAnimationFrame(render);
}
inertia.addEventListener('input',updateInertia);
timeScale.addEventListener('input',updateTimeScale);
async function closeSchematic() {
  schematic.classList.remove('expanded');
  if(document.fullscreenElement===schematic) await document.exitFullscreen();
  expandButton.focus();
}

expandButton.addEventListener('click',async()=>{
  selectTab(schematicTab);
  if(byId("circuit-panel").classList.contains("zoom-plots")) byId("wave-zoom").click();
  try {
    await schematic.requestFullscreen();
  } catch {
    schematic.classList.add('expanded');
  }
  exitSchematic.focus();
});
exitSchematic.addEventListener('click',()=>void closeSchematic());
document.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&schematic.classList.contains('expanded')) void closeSchematic();
});
document.addEventListener('fullscreenchange',()=>{
  if(!document.fullscreenElement&&document.activeElement===exitSchematic) expandButton.focus();
});

function drive(mask) {
  if(lastMask===mask) return;
  const changes=mask^lastMask;
  for(let i=0;i<pins.length;i++) {
    const bit=32>>i;
    if(changes&bit) sim.setExtVoltage(pins[i],mask&bit?5:0);
  }
  transformView.recordGates(sim.getTime(),mask);
  lastMask=mask;
}

function resetTime() {
  const {actual,target}=controller;
  controller.time=lastTime=0;
  controller.set(0);
  controller.set(actual,true);
  controller.set(target);
  lastMask=-1;
  clearFrequencyTrace();
  transformView.reset();
  scopes.reset();
  rotorDisplayAngle=paceSample=startup=undefined;
  byId('frequency-delay').textContent=byId('rotor-delay').textContent='Chưa đo';
  drive(0);
}

const loading=byId('loading');
let circuit;

function loadCircuit(api) {
  if(sim===api) return;
  try {
    api.setSimRunning(false);
    api.importCircuit(circuit,false);
    sim=api;
    function analyze() {
      const elements=api.getElements();
      scopes.attach(elements);
      const found=elements.find(el=>el.getType()==='ThreePhaseMotorElm');
      if(motor!==found) {
        motor=found;
        motor?.setPolePairs(motorPoles()/2);
        updateInertia();
      }
      lastMask=-1;
    }
    analyze();
    if(!motor?.getRotorState) throw new Error('Không tìm thấy động cơ ba pha.');
    resetTime();
    updateTimeScale();
    sim.onreset=resetTime;
    sim.onanalyze=analyze;
    sim.ontimestep=()=>{
      const now=sim.getTime();
      if(now<lastTime) resetTime();
      lastTime=now;
      scopes.sample(now,controller,lastMask);
      drive(controller.advance(Math.round(now*1e6)));
      if(motor) transformView.sampleVoltage(now,motor,controller);
      if(now>=nextTelemetryTime) {
        recordTelemetry(now);
        nextTelemetryTime=now+.00005;
      }
    };
    sim.setSimRunning(true);
    loading.hidden=true;
    byId('reset').disabled=false;
    refreshReadouts();
  } catch(error) {
    loading.textContent='Lỗi CircuitJS · '+error.message;
    loading.hidden=false;
  }
}

export function resetCircuit() {
  if(!circuit) return;
  if(sim) {
    sim.setSimRunning(false);
    sim.ontimestep=sim.onreset=sim.onanalyze=undefined;
  }
  sim=motor=undefined;
  byId('reset').disabled=true;
  loading.hidden=false;
  canvas.contentWindow.location.reload();
}

canvas.addEventListener('load',()=>{
  const win=canvas.contentWindow;
  win.oncircuitjsloaded=loadCircuit;
  if(win.CircuitJS1) loadCircuit(win.CircuitJS1);
});

async function start() {
  const response=await fetch('mega-inverter.circuitjs?v=6');
  if(!response.ok) throw new Error('Không đọc được mạch Mega.');
  circuit=scopes.circuit(await response.text());
  const mobile=window.matchMedia('(max-width:720px)').matches;
  canvas.src='falstad/circuitjs.html?running=false&hideSidebar='+mobile+'&cct='+encodeURIComponent('$ 1 5e-6 140 40 20 50 5e-10\n');
}
start().catch(error=>{loading.textContent=error.message;});
updateInertia();
requestAnimationFrame(render);
