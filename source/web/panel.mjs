// Diem vao giao dien web. Noi hai nut, LED va so lieu rotor voi API CircuitJS.
// Mo hinh PWM va firmware dung clock timer HSI16 16 MHz.
import {createSTM32,clockHz,names,logicVoltage,levelHz,levelLedTiming,potentiometerHz} from './stm32-runtime.mjs';
import {drawFrequencyPlot} from './frequency-plot.mjs';
import {createTransformView} from './transform-view.mjs';

const byId=id=>document.getElementById(id);
const canvas=byId('circuit');
const schematic=byId('schematic');
const decrease=byId('decrease');
const increase=byId('increase');
const poles=byId('poles');
const controlMode=byId('control-mode');
const potDirection=byId('pot-direction');
const potRun=byId('pot-run');
let potVoltage=0, potHz=0, potEnabled=false;
const usingPot=()=>controlMode.value==='pot';
const desiredForward=()=>usingPot()?potDirection.value==='forward':level>=0;
let level=0;
let ledEpoch=performance.now();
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
const commandHz=()=>usingPot()?(potEnabled?potHz:0):levelHz[Math.abs(level)];
const emittedHz=()=>controller.running?controller.hz:0;
const schematicTab=byId('schematic-tab');
const transformTab=byId('transform-tab');
const tabs=[schematicTab,transformTab];
const transformPanel=byId('transforms');
const transformView=createTransformView(transformPanel);

function selectTab(tab) {
  for(const button of tabs) {
    button.setAttribute('aria-selected',String(button===tab));
    button.tabIndex=button===tab?0:-1;
    byId(button.getAttribute('aria-controls')).hidden=button!==tab;
  }
  transformView.draw();
}

for(const tab of tabs) tab.addEventListener('click',()=>selectTab(tab));
byId('simulation-tabs').addEventListener('keydown',event=>{
  const index=tabs.indexOf(event.target);
  if(index<0||!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
  event.preventDefault();
  const move=event.key==='ArrowLeft'?-1:1;
  const next=event.key==='Home'?0:event.key==='End'?tabs.length-1:(index+move+tabs.length)%tabs.length;
  selectTab(tabs[next]);
  tabs[next].focus();
});
document.querySelector('a[href="#scope-guide"]').addEventListener('click',()=>selectTab(schematicTab));
selectTab(location.hash==='#transforms'?transformTab:schematicTab);

function clearFrequencyTrace() {
  frequencyHistory=[];
  nextTelemetryTime=0;
}

function startTiming() {
  if(commandHz()===0) {
    byId('frequency-delay').textContent=byId('rotor-delay').textContent='Dưới ngưỡng chạy';
    return;
  }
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

function applyCommand() {
  if(usingPot()) controller.setSpeed(commandHz(),desiredForward());
  else controller.setLevel(level);
}

function updateControls() {
  byId('button-controls').hidden=usingPot();
  byId('button-led-panel').hidden=usingPot();
  byId('pot-controls').hidden=!usingPot();
  potRun.disabled=!controller||!motor;
  potRun.textContent=potEnabled?'Dừng':'Chạy';
  potRun.setAttribute('aria-pressed',String(potEnabled));
  if(startup&&(commandHz()===0||commandHz()!==startup.target||startup.forward!==desiredForward())) stopTiming();
  const description=level===0?'0 · Dừng':(level>0?'+':'')+level+' · '+(level>0?'Thuận':'Nghịch');
  byId('setpoint').textContent=description;
  byId('target-rpm').textContent=synchronousRpm(commandHz());
  byId('level-frequency').textContent=commandHz()+' Hz';
  const ledTiming=levelLedTiming(level);
  byId('level-led-timing').textContent=level===0?'Mức 0 · đèn tắt':'Sáng '+ledTiming.onMs+' ms · tắt '+ledTiming.offMs+' ms';
  decrease.disabled=!controller||!motor||level===-3;
  increase.disabled=!controller||!motor||level===3;
  document.querySelectorAll('[data-level]').forEach(item=>{
    item.setAttribute('aria-current',String(Number(item.dataset.level)===level));
  });
  if(controller) {
    applyCommand();
    recordTelemetry(sim.getTime());
  }
  refreshReadouts();
}
function changeLevel(delta) {
  level=Math.max(-3,Math.min(3,level+delta));
  ledEpoch=performance.now();
  updateControls();
  if(level!==0) startTiming();
}
function refreshReadouts() {
  if(!sim||!controller) return;
  byId('pot-voltage').textContent=rpmFormat.format(Number(potVoltage.toFixed(2)))+' V';
  byId('pot-frequency').textContent=rpmFormat.format(potHz)+' Hz';
  byId('target-rpm').textContent=synchronousRpm(commandHz());
  const output=emittedHz();
  byId('actual').textContent=byId('frequency-output').textContent=rpmFormat.format(Number(output.toFixed(1)))+' Hz';
  byId('frequency-command').textContent=commandHz()+' Hz';
  byId('sync-rpm').textContent=synchronousRpm(output);
  let state;
  if(commandHz()===0) state=usingPot()?'Biến trở · PWM tắt':(controller.running?'Đang giảm về 0':'Mức 0 · PWM tắt');
  else if(controller.forward!==desiredForward()) state='Đang giảm tần số để đảo chiều';
  else state=controller.running?(controller.forward?'Đang phát PWM thuận':'Đang phát PWM nghịch'):'Chờ phát PWM';
  byId('state').textContent=state;
  const time=sim.getTime();
  byId('simtime').textContent=(time*1000).toFixed(1)+' ms';
  const rotor=motor?.getRotorState();
  const rpm=rotor?.rpm??0;
  const moving=Math.abs(rpm)>=rotorStopRpm;
  byId('rpm').textContent=rotor?(moving?rpmFormat.format(Number(Math.abs(rpm).toFixed(Math.abs(rpm)<10?2:0))):'0')+' RPM':'—';
  byId('rotor-status').textContent=!rotor?'Thiếu mô hình động cơ':!moving?(controller.running&&sim.isRunning()?'Đang khởi động':'Đứng yên'):rpm>0?'Ngược chiều kim đồng hồ':'Cùng chiều kim đồng hồ';
  const solver=byId('solver');
  solver.hidden=sim.isRunning();
  if(!solver.hidden) {
    const reason=sim.getStopMessage();
    solver.textContent=reason?'CircuitJS đã dừng · '+reason:'CircuitJS đang tạm dừng. Dùng Run / Stop trong khung mô phỏng để tiếp tục.';
  }
  updatePace(time);
  drawFrequencyPlot(frequencyChart,frequencyHistory,time,50);
}

function renderRotor(now) {
  const elapsed=lastRotorFrame===undefined?0:Math.min(now-lastRotorFrame,100);
  lastRotorFrame=now;
  if(!motor) return;
  const {angle,rpm}=motor.getRotorState();
  if(rotorDisplayAngle===undefined) {
    rotorDisplayAngle=-angle*180/Math.PI%360;
  } else if(Math.abs(rpm)>=rotorStopRpm&&sim.isRunning()) {
    // Toc do hinh rotor duoc gioi han de de quan sat. CircuitJS ve goc co tu bo giai.
    const displayRpm=Math.min(45,6+Math.abs(rpm)/40);
    rotorDisplayAngle=(rotorDisplayAngle-Math.sign(rpm)*displayRpm*6*elapsed/1000)%360;
  } else {
    return;
  }
  rotorFace.style.transform='rotate('+rotorDisplayAngle.toFixed(3)+'deg)';
}

function render(now) {
  const {onMs, offMs}=levelLedTiming(level);
  const ledOn=level!==0&&(now-ledEpoch)%(onMs+offMs)<onMs;
  const led=byId('level-led');
  led.dataset.on=String(ledOn);
  led.setAttribute('aria-label','LED C6 '+(ledOn?'đang sáng':'đang tắt'));
  byId('level-led-state').textContent=level===0?'Tắt · mức 0':(ledOn?'Sáng':'Tắt')+' · mức '+(level>0?'+':'')+level;
  renderRotor(now);
  if(now-lastDisplayFrame>=100) {
    refreshReadouts();
    transformView.draw();
    lastDisplayFrame=now;
  }
  requestAnimationFrame(render);
}
controlMode.addEventListener('change',()=>{
  level=0;
  potEnabled=false;
  stopTiming();
  updateControls();
});
potDirection.addEventListener('change',updateControls);
potRun.addEventListener('click',()=>{
  potEnabled=!potEnabled;
  updateControls();
  if(potEnabled) startTiming();
});
decrease.addEventListener('click',()=>changeLevel(-1));
increase.addEventListener('click',()=>changeLevel(1));
inertia.addEventListener('input',updateInertia);
timeScale.addEventListener('input',updateTimeScale);
poles.addEventListener('change',()=>{
  // Khoi dong lai mo hinh sau khi doi ti so giua goc dien va goc co.
  byId('reset').click();
});
byId('expand').addEventListener('click',async()=>{
  try {
    if(document.fullscreenElement) await document.exitFullscreen();
    else {
      selectTab(schematicTab);
      await schematic.requestFullscreen();
    }
  } catch { canvas.focus(); }
});
byId('exit-schematic').addEventListener('click',()=>{if(document.fullscreenElement) void document.exitFullscreen();});
byId('reset').addEventListener('click',()=>{
  level=0;
  potEnabled=false;
  if(sim) {
    sim.setSimRunning(false);
    sim.ontimestep=sim.onreset=sim.onanalyze=undefined;
  }
  sim=controller=motor=undefined;
  decrease.disabled=increase.disabled=true;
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
          potEnabled=false;
          potVoltage=potHz=0;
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
            potEnabled=false;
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
          const voltage=sim.getNodeVoltage('PA0_ADC');
          potVoltage=Number.isFinite(voltage)?voltage:0;
          const nextHz=potentiometerHz(potVoltage);
          if(nextHz!==potHz) {
            potHz=nextHz;
            if(usingPot()) {
              if(startup&&commandHz()!==startup.target) stopTiming();
              applyCommand();
            }
          }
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
