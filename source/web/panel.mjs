// Diem vao giao dien web, xu ly nut Tang/Giam va so lieu rotor.
// Mo hinh PWM va firmware dung clock timer HSI16 16 MHz.
import {createSTM32,clockHz,names,logicVoltage,levelFrequency,speedStepsForFirmware} from './stm32-runtime.mjs';
import {drawFrequencyPlot} from './frequency-plot.mjs';
import {createTransformView} from './transform-view.mjs';
import {attachStm32LiveFrequency} from './stm32-live.mjs';

const byId=id=>document.getElementById(id);
let link={connected:false};
const usbControls=attachStm32LiveFrequency({
  serial:navigator.serial,
  button:byId('stm32-connect'),
  frequency:byId('stm32-live-frequency'),
  status:byId('stm32-live-status'),
  modeSwitch:byId('stm32-source'),
  onState:syncBoard,
});
const canvas=byId('circuit');
const schematic=byId('schematic');
const expandButton=byId('expand');
const exitSchematic=byId('exit-schematic');
const poles=byId('poles');
const increase=byId('increase');
const decrease=byId('decrease');
let level=0;
const selectedLevel=()=>link.sample?.level??level;
const independent=()=>!link.connected||link.sample?.mode===null;
const desiredForward=()=>selectedLevel()>=0;
const frequencyChart=byId('frequency-chart');
const inertia=byId('inertia');

const rotorFace=byId('rotor');
const timeScale=byId('time-scale');
const rotorStopRpm=.025;
const rotorTimingThreshold=.1;


let lastMask=-1, lastTime=0, sim, controller, motor;
let rotorDisplayAngle, lastRotorFrame, lastDisplayFrame=0, paceSample;
let frequencyHistory=[], nextTelemetryTime=0, startup;
const motorPoles=()=>Number(poles.value);
const rpmFormat=new Intl.NumberFormat('vi-VN');
const fourDecimalFormat=new Intl.NumberFormat('vi-VN',{minimumFractionDigits:4,maximumFractionDigits:4});
const wallSecondsFormat=new Intl.NumberFormat('vi-VN',{minimumFractionDigits:1,maximumFractionDigits:1});
const rpmText=rpm=>rpmFormat.format(rpm)+' RPM';
const synchronousRpm=hz=>rpmText(120*hz/motorPoles());
const activeSpeedSteps=()=>speedStepsForFirmware(link.sample?.version);
const commandHz=()=>Math.abs(levelFrequency(selectedLevel(),activeSpeedSteps()));
const emittedHz=()=>controller.running?controller.hz:0;
const dashboard=byId('dashboard');
const tablist=byId('simulation-tabs');
const schematicTab=byId('schematic-tab');
const tabs=[...tablist.querySelectorAll('[role="tab"]')];
const panelFor=tab=>byId(tab.getAttribute('aria-controls'));
const transformPanel=byId('transforms');
const transformView=createTransformView(transformPanel);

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
  startup={forward:desiredForward(),target:commandHz(),sim:sim.getTime(),wall:performance.now(),frequencyPending:true,rotorPending:true};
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
    while(frequencyHistory.length>2&&frequencyHistory[1].time<time-.03) frequencyHistory.shift();
  }
  if(!startup||!motor) return;
  const frequencyReached=startup.frequencyPending&&output===startup.target&&controller.forward===startup.forward;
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

function syncBoard(next) {
  const before=selectedLevel();
  const wasIndependent=independent();
  if(link.connected!==next.connected) level=0;
  link=next;
  if(wasIndependent!==independent()) clearFrequencyTrace();
  if(before!==selectedLevel()) {
    stopTiming();
    if(sim&&controller&&selectedLevel()!==0) startTiming();
  }
  updateControls();
}

function updateControls() {
  const current=selectedLevel();
  const maxSpeedLevel=activeSpeedSteps().length;
  const ready=Boolean(controller&&motor&&(independent()||link.canSet));
  decrease.disabled=!ready||current===-maxSpeedLevel;
  increase.disabled=!ready||current===maxSpeedLevel;
  const levelLabel=current===0?'0 · Dừng':(current>0?'+':'−')+Math.abs(current)+(current>0?' · Thuận':' · Nghịch');
  if(byId('setpoint').textContent!==levelLabel) byId('setpoint').textContent=levelLabel;
  byId('level-frequency').textContent=rpmFormat.format(commandHz())+' Hz';
  if(controller) {
    if(independent()) controller.setSpeed(commandHz(),desiredForward());
    else {
      const reference=(link.sample?.milliHz??0)/1000;
      // Board da ramp va bao tan so dang phat. Mo hinh dung truc tiep mau nay.
      controller.setSpeed(Math.abs(reference),reference>=0,true);
    }
    recordTelemetry(sim.getTime());
  }
  refreshReadouts();
}

function changeLevel(increment) {
  if(!sim||!controller||!motor) return;
  const current=selectedLevel();
  const maxSpeedLevel=activeSpeedSteps().length;
  const next=Math.max(-maxSpeedLevel,Math.min(maxSpeedLevel,current+increment));
  if(next===current) return;
  if(!independent()) {
    if(link.canSet) usbControls.setLevel(next);
    return;
  }
  stopTiming();
  level=next;
  if(level!==0) startTiming();
  updateControls();
}

function refreshReadouts() {
  if(!sim||!controller) return;
  byId('target-rpm').textContent=synchronousRpm(commandHz());
  const output=emittedHz();
  byId('actual').textContent=byId('frequency-output').textContent=rpmFormat.format(Number(output.toFixed(1)))+' Hz';
  byId('frequency-command').textContent=commandHz()+' Hz';
  byId('sync-rpm').textContent=synchronousRpm(output);
  let state;
  if(link.connected&&!link.sample) state='Đang chờ dữ liệu board';
  else if(selectedLevel()===0) state='Mức 0 · PWM tắt';
  else if(controller.forward!==desiredForward()) state='Đang giảm tần số để đảo chiều';
  else state=controller.running?(controller.forward?'Đang phát PWM thuận':'Đang phát PWM nghịch'):'Chờ phát PWM';
  byId('state').textContent=state;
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
  drawFrequencyPlot(frequencyChart,frequencyHistory,time,activeSpeedSteps().at(-1));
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
    if(!transformPanel.hidden) transformView.draw();
    lastDisplayFrame=now;
  }
  requestAnimationFrame(render);
}
decrease.addEventListener('click',()=>changeLevel(-1));
increase.addEventListener('click',()=>changeLevel(1));
inertia.addEventListener('input',updateInertia);
timeScale.addEventListener('input',updateTimeScale);
poles.addEventListener('change',()=>{
  // Khoi dong lai mo hinh sau khi doi ti so giua goc dien va goc co.
  byId('reset').click();
});
async function closeSchematic() {
  schematic.classList.remove('expanded');
  if(document.fullscreenElement===schematic) await document.exitFullscreen();
  expandButton.focus();
}

expandButton.addEventListener('click',async()=>{
  selectTab(schematicTab);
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
byId('reset').addEventListener('click',()=>{
  usbControls.releaseControl();
  if(sim) {
    sim.setSimRunning(false);
    sim.ontimestep=sim.onreset=sim.onanalyze=undefined;
  }
  sim=controller=motor=undefined;
  level=0;
  updateControls();
  byId('reset').disabled=true;
  byId('loading').textContent='Đang nạp CircuitJS và mô hình STM32…';
  byId('loading').hidden=false;
  startup=undefined;
  byId('frequency-delay').textContent=byId('rotor-delay').textContent='Chưa đo';
  canvas.contentWindow.location.reload();
});

async function getText(url) {
  const r=await fetch(url);
  if(!r.ok) throw new Error('Không đọc được '+url);
  return r.text();
}
const resources=getText('stm32-inverter.circuitjs');

async function attach() {
  try {
    canvas.contentWindow.oncircuitjsloaded=async api=>{
      try {
        api.setSimRunning(false);
        const circuit=await resources;
        api.importCircuit(circuit,false);
        sim=api;
        function resetController() {
          level=0;
          startup=undefined;
          clearFrequencyTrace();
          transformView.reset();
          transformView.draw();
          lastTime=0;
          lastMask=-1;
          rotorDisplayAngle=paceSample=undefined;
          byId('frequency-delay').textContent=byId('rotor-delay').textContent='Chưa đo';
          controller=createSTM32();
          for(const name of names) sim.setExtVoltage(name,0);
          updateControls();
          updateInertia();
          motor?.setPolePairs(Number(poles.value)/2);
        }
        const findMotor=()=>api.getElements().find(el=>el.getType()==='ThreePhaseMotorElm');
        motor=findMotor();
        if(!motor?.getRotorState||!motor.setRotorInertia||!motor.setPolePairs) throw new Error('Không truy cập được mô hình rotor từ CircuitJS.');
        resetController();
        updateTimeScale();
        sim.onreset=resetController;
        sim.onanalyze=()=>{
          const current=findMotor();
          if(current!==motor) {
            motor=current;
            level=0;
            stopTiming();
            transformView.reset();
            rotorDisplayAngle=undefined;
            updateControls();
            updateInertia();
          }
          // Khi dung lai driver, nguon dau vao co the doi du trang thai chan STM32 van nhu cu.
          const mask=controller.gates;
          names.forEach((name,i)=>api.setExtVoltage(name,mask & (1<<(2+i)) ? logicVoltage : 0));
          lastMask=-1;
        };
        // Chay mo hinh TIM1 mot lan cho moi buoc tinh duoc bo giai chap nhan.
        sim.ontimestep=()=>{
          const now=sim.getTime();
          if(now<lastTime) resetController();
          lastTime=now;
          controller.advance(Math.round(now*clockHz));
          if(motor) transformView.sampleVoltage(now,motor,controller);
          const mask=controller.gates;
          const changes=mask^lastMask;
          if(changes!==0) {
            transformView.recordGates(now,mask);
            names.forEach((name,i)=>{
              const bit=1<<(2+i);
              if(changes&bit) sim.setExtVoltage(name,mask&bit?logicVoltage:0);
            });
            lastMask=mask;
          }
          if(now>=nextTelemetryTime) {
            recordTelemetry(now);
            nextTelemetryTime=now+.00005;
          }
        };
        byId('reset').disabled=false;
        byId('loading').hidden=true;
        sim.setSimRunning(true);
        refreshReadouts();
      } catch(err) {
        byId('loading').hidden=false;
        byId('loading').textContent=err.message;
      }
    };
    // Moi lan tai lai tao contentWindow moi. Dang ky hook truoc khi chuyen trang iframe.
    if(canvas.contentWindow.CircuitJS1) canvas.contentWindow.oncircuitjsloaded(canvas.contentWindow.CircuitJS1);
  } catch(err) {
    byId('loading').textContent=err.message;
  }
}

canvas.addEventListener('load',attach);
// Nap mach rong trong luc tai mach chinh de CircuitJS khoi dong dung trinh tu.
const blankCircuit='$ 1 5e-7 140 40 20 50 5e-10\n';
resources.then(()=>{canvas.src='falstad/circuitjs.html?running=false&cct='+encodeURIComponent(blankCircuit);}).catch(err=>{byId('loading').textContent=err.message;});
updateControls();
updateInertia();
requestAnimationFrame(render);
