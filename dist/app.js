'use strict';

const D = EngineData, P = EngineBench, transmission = TransmissionData;
const $ = id => document.getElementById(id);
const all = query => [...document.querySelectorAll(query)];
const names = {na:'자연흡기 평균',turbo:'순정 터보 평균'};
const shiftReasons = {schedule:'상향 변속',coverage:'엔진 맵 범위로 조기 변속',coast:'감속 변속',load:'부하에 따른 하향 변속'};
const accent = '#65e5da', orange = '#ffb36d', muted = '#a1b3c7';
const colors = ['#73a9ff','#ffb36d','#c29bf5','#f28ba8'];
const digits = (v, n = 1) => v == null ? '—' : v.toLocaleString('ko-KR', {minimumFractionDigits:n, maximumFractionDigits:n});
const chart = $('map'), schematic = $('engine');
const DT = 1/60;
let group = 'na', state = P.fresh(), on = false, mode = 'P';
let route = 'drive', engineView = 'cutaway', model3d = null;
let lastRenderedShift = null;
let mapPoints = [], selected = 20, mapSize, recording = null, inputs, traces, replayStart = null, lastTraceFrame = -1;
let lastTime = 0, accumulator = 0, lastUi = -100, lastVisual = -100, lastStatus = '', lastAngle = -1, lastRunning = null;
const keyboard = new Set(), pressed = new Map();
const basis = () => $('basis').value;
const badge = (id, text, active) => {
  const element = $(id);
  element.querySelector('b').textContent = text;
  element.classList.toggle('active-alert', active);
};

function context(canvas) {
  const w = Math.max(1,canvas.clientWidth), h = Math.max(1,canvas.clientHeight), dpr = Math.min(devicePixelRatio, 2);
  if (canvas.width !== Math.round(w*dpr) || canvas.height !== Math.round(h*dpr)) {
    canvas.width = Math.round(w*dpr);
    canvas.height = Math.round(h*dpr);
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr,0,0,dpr,0,0);
  ctx.clearRect(0,0,w,h);
  return {ctx,w,h};
}

function drawEngine(angle, running) {
  const {ctx,w,h} = context(schematic);
  const scale = Math.min(w/700,h/380);
  ctx.translate((w-scale*700)/2,(h-scale*380)/2);
  ctx.scale(scale,scale);
  const box = (x,y,a,b,r,fill,stroke) => {
    ctx.beginPath(); ctx.roundRect(x,y,a,b,r);
    if (fill) {ctx.fillStyle=fill;ctx.fill();}
    if (stroke) {ctx.lineWidth=1.4;ctx.strokeStyle=stroke;ctx.stroke();}
  };
  const line = (x,y,x2,y2,stroke,width=1.3) => {
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x2,y2);ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke();
  };
  const disc = (x,y,r,fill,stroke,width=1.3) => {
    ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);ctx.fillStyle=fill;ctx.fill();ctx.lineWidth=width;ctx.strokeStyle=stroke;ctx.stroke();
  };
  const metal=ctx.createLinearGradient(0,40,700,310);
  metal.addColorStop(0,'#273b50');metal.addColorStop(.48,'#344a5e');metal.addColorStop(1,'#1b2c3e');
  const silver=ctx.createLinearGradient(0,0,0,315);
  silver.addColorStop(0,'#a7c4d1');silver.addColorStop(.68,'#607f96');silver.addColorStop(1,'#314b60');
  box(79,58,542,105,22,metal,'#67849a');
  box(101,77,498,166,19,'#192a3b','#7b97ab');
  box(78,229,546,94,17,metal,'#67849a');
  box(110,315,480,28,8,'#213446','#526e84');
  box(116,236,468,74,11,'#0c1826','#37546c');
  line(57,273,643,273,'#52718a',10);
  line(58,273,642,273,'#a7c1ce',1);
  for (let i=0; i<4; i++) {
    const x = 160+i*126.5;
    const mechanical = angle + (i===1 || i===2 ? Math.PI : 0);
    const phase = ((angle-Math.PI*[0,3,1,2][i])%(4*Math.PI)+4*Math.PI)%(4*Math.PI);
    const crankX=x+25*Math.sin(mechanical), crankY=272-25*Math.cos(mechanical);
    const pinY = crankY - Math.sqrt(115**2 - (crankX-x)**2);
    box(x-47,87,94,148,9,'#101e2c','#7592a7');
    box(x-39,96,78,137,5,'#20364a','#385871');
    if (running) {
      ctx.globalAlpha=.42;
      box(x-38,98,76,Math.max(1,pinY-113),4,phase<.60?'#ff9b50':phase<Math.PI?'#4796e3':phase<2*Math.PI?'#6097bc':phase<3*Math.PI?'#4bc0ba':'#536477');
      ctx.globalAlpha=1;
    }
    ctx.save();ctx.translate(x,272);ctx.rotate(mechanical);
    box(-17,-34,34,68,12,'#314b61','#859fb1');
    line(0,-27,0,27,'#527187',1.5);
    ctx.restore();
    line(x,pinY,crankX,crankY,'#172839',14);
    line(x,pinY,crankX,crankY,'#7e9eb1',10);
    line(x,pinY,crankX,crankY,'#b4c7d2',2);
    disc(crankX,crankY,7,'#2a495e','#abc6d3');
    box(x-36,pinY-17,72,39,6,silver,'#a2bdc9');
    line(x-36,pinY-9,x+36,pinY-9,'#1d3848',2);
    line(x-36,pinY-3,x+36,pinY-3,'#2a485a',2);
    disc(x,pinY+7,7,'#394f63','#9ab6c5');
    box(x-22,53,13,38,4,'#52768f','#86a1b7');
    box(x+9,53,13,38,4,'#52768f','#86a1b7');
    line(x,57,x,94,'#9ad2ce',3);
    disc(x,94,3,running&&phase<.60?orange:'#5f9baa','#acc9d4');
    ctx.font='14px Consolas';ctx.textAlign='center';ctx.fillStyle='#a0b9ca';ctx.fillText(String(i+1),x,36);
  }
  for (const x of [99,224,351,477,603]) {
    disc(x,250,4,'#111e2a','#718ba0');
    disc(x,301,4,'#111e2a','#718ba0');
  }
  const pulley = (x,y,r) => {
    disc(x,y,r,'#182937','#8ba6b7',2);
    disc(x,y,r-7,'#263f55','#607e93');
    for(let i=0;i<5;i++){
      const a=angle+i*Math.PI*2/5;
      line(x+7*Math.cos(a),y+7*Math.sin(a),x+(r-8)*Math.cos(a),y+(r-8)*Math.sin(a),'#88a5b7',2.3);
    }
    disc(x,y,5,'#3d586b','#a8bdc8');
  };
  pulley(627,273,32);pulley(73,273,22);
}

function grid(ctx,w,h,xmin,xmax,ymin,ymax, xText,yText, n=4) {
  const area = {left:43,right:w-11,top:15,bottom:h-28};
  const x = v => area.left + (v-xmin)/(xmax-xmin)*(area.right-area.left);
  const y = v => area.bottom - (v-ymin)/(ymax-ymin)*(area.bottom-area.top);
  ctx.font='12px Consolas';ctx.lineWidth=1;ctx.fillStyle=muted;ctx.strokeStyle='#2a3d50';
  for(let i=0;i<=4;i++) {
    const val = ymin+(ymax-ymin)*i/4, pos = y(val);
    ctx.beginPath();ctx.moveTo(area.left,pos);ctx.lineTo(area.right,pos);ctx.stroke();
    ctx.textAlign='right';ctx.fillText(yText(val),area.left-7,pos+4);
  }
  for(let i=0;i<=n;i++) {
    const val=xmin+(xmax-xmin)*i/n, pos=x(val);
    ctx.beginPath();ctx.moveTo(pos,area.top);ctx.lineTo(pos,area.bottom);ctx.stroke();
    ctx.textAlign=i===0?'left':i===n?'right':'center';ctx.fillText(xText(val),pos,area.bottom+17);
  }
  return {...area,x,y};
}

function drawSeries(ctx, series, axes, read, color, width=2, style=[], stepped=false) {
  ctx.beginPath();ctx.strokeStyle=color;ctx.lineWidth=width;ctx.setLineDash(style);
  let lastY=null;
  for (const item of series) {
    const value=read(item);
    if (value == null) {lastY=null;continue;}
    const x=axes.x(item.x),y=axes.y(value);
    if (lastY!=null){
      if(stepped)ctx.lineTo(x,lastY);
      ctx.lineTo(x,y);
    }else{
      ctx.moveTo(x,y);
      if(series.length===1)ctx.lineTo(x+.5,y);
    }
    lastY=y;
  }
  ctx.stroke();ctx.setLineDash([]);
}

function recalcMap() {
  const load = +$('map-load').value, m = $('metric').value;
  mapPoints = P.RPM.map(x => ({x,...P.stats(group,x,load,m,basis())}));
  const largest = Math.max(...mapPoints.map(p=>p.n));
  $('map-label').textContent = `${names[group]} · ${P.groups[group].engines.length}종 · 대표 ${digits(P.groups[group].cc/1000,3)} L`;
  if (!mapPoints[selected]?.n) selected = Math.max(0,mapPoints.findIndex(p=>p.n === largest && largest > 0));
  const unit = P.metrics[m];
  $('point-table').innerHTML = '<table><thead><tr><th>RPM</th><th>평균 '+unit+'</th><th>참여 엔진</th><th>실측 / 보간 / EPA 모델</th><th>범위 '+unit+'</th></tr></thead><tbody>'+
    mapPoints.map(p=>`<tr><td>${p.x}</td><td>${p.n?digits(p.v):'자료 부족'}</td><td>${p.n===1?'1 · 단일 엔진 참고값':p.n}</td><td>${p.counts.join(' / ')}</td><td>${p.n?digits(p.min)+' ~ '+digits(p.max):'—'}</td></tr>`).join('')+'</tbody></table>';
  drawMap();
}

function drawMap() {
  if (!mapPoints.length) return;
  const {ctx,w,h}=context(chart), showIndividual=$('individual').checked;
  const values=mapPoints.flatMap(p=>p.n?[p.min,p.max,p.v]:[]);
  const m = $('metric').value;
  let min = Math.min(0,...values), max=Math.max(0,...values);
  if (m==='coolant' || m==='map') min=values.length ? Math.floor(Math.min(...values)/10)*10 : 0;
  const gap=Math.max((max-min)*.08, .1);
  if(min<0 || min>0) min-=gap;
  max=Math.max(max+gap,min+1);
  const axes=grid(ctx,w,h,600,7200,min,max,v=>digits(v,0),v=>digits(v,max-min<15?1:0),w<400?3:6);
  mapSize=axes;
  for(let i=1;i<mapPoints.length;i++) {
    const a=mapPoints[i-1],b=mapPoints[i];
    if(!a.n||!b.n)continue;
    ctx.beginPath();ctx.moveTo(axes.x(a.x),axes.y(a.min));ctx.lineTo(axes.x(b.x),axes.y(b.min));ctx.lineTo(axes.x(b.x),axes.y(b.max));ctx.lineTo(axes.x(a.x),axes.y(a.max));ctx.fillStyle='#65e5da28';ctx.fill();
  }
  if(showIndividual) P.groups[group].engines.forEach((e,i)=>{
    drawSeries(ctx,mapPoints,axes,p=>p.individual.find(x=>x.id===e.id)?.v,colors[i],1.15,[3,3]);
  });
  ctx.strokeStyle=accent;ctx.lineWidth=2.3;
  for(let i=0;i<mapPoints.length;i++) {
    const a=mapPoints[i-1],b=mapPoints[i];
    if(!b.n)continue;
    ctx.beginPath();
    if(a?.n) {
      ctx.setLineDash(a.counts[2]||b.counts[2]?[5,4]:[]);
      ctx.moveTo(axes.x(a.x),axes.y(a.v));ctx.lineTo(axes.x(b.x),axes.y(b.v));ctx.stroke();
    }
    if(b.n===1 || !a?.n && !mapPoints[i+1]?.n){
      ctx.setLineDash([]);ctx.beginPath();ctx.arc(axes.x(b.x),axes.y(b.v),2.4,0,Math.PI*2);ctx.fillStyle=b.n===1?orange:accent;ctx.fill();
    }
  }
  ctx.setLineDash([]);
  const p=mapPoints[selected], unit=P.metrics[m];
  ctx.strokeStyle='#95acbd';ctx.lineWidth=1;ctx.setLineDash([3,4]);
  ctx.beginPath();ctx.moveTo(axes.x(p.x),axes.top);ctx.lineTo(axes.x(p.x),axes.bottom);ctx.stroke();ctx.setLineDash([]);
  const reduced = p.n>1 && p.n<P.groups[group].engines.length ? ' · 일부 엔진만 참여' : '';
  const individuals=showIndividual && p.n ? ' · '+p.individual.map(d=>`${d.code} ${digits(d.v)} (${['','실측','보간','EPA 모델'][d.s]})`).join(' / ') : '';
  $('point').textContent=p.n
    ? `${p.x} RPM · ${digits(p.v)} ${unit} · ${p.n===1?'단일 엔진 참고값':p.n+'종'}${reduced} · 범위 ${digits(p.min)}–${digits(p.max)} ${unit} · 실측/보간/EPA 모델 ${p.counts.join('/')}${individuals}`
    : `${p.x} RPM · 자료 부족`;
}

function presetInput() {
  return Array.from({length:DT**-1*20},(_,i)=>{
    const t=i*DT;
    return {on:true,mode:'D',a:t<1?0:t<4?.46:t<11?1:0,b:t>=14?.65:0};
  });
}

function simulate(input) {
  return Object.fromEntries(['na','turbo'].map(key=>{
    const s=P.fresh(), series=[], shifts=[];
    let missing=0,lastShift=null;
    input.forEach((u,i)=>{
      P.step(s,u,DT,key,basis());
      if(s.missing)missing++;
      const x=(i+1)*DT;
      const shifted=s.lastShift!==lastShift;
      if(shifted){shifts.push({...s.lastShift,x});lastShift=s.lastShift;}
      if(shifted || i===0 || i%6===5 || i===input.length-1){
        series.push({x,rpm:s.rpm,torque:s.torque,speed:s.v*3.6,temp:s.temp,gear:s.engaged?s.gear+1:null});
      }
    });
    return [key,{series,shifts,missing:missing*DT}];
  }));
}

function drawTraces(limit=Infinity) {
  const chartMax=Math.max(1, Math.ceil(inputs.length*DT));
  for(const key of ['rpm','torque','speed','temp','gear']){
    const {ctx,w,h}=context($('trace-'+key));
    const full=[...traces.na.series,...traces.turbo.series].map(x=>x[key]).filter(x=>x!=null);
    if(!full.length){
      ctx.font='14px system-ui';ctx.fillStyle=muted;ctx.textAlign='center';ctx.fillText('자료 부족',w/2,h/2);
      continue;
    }
    const stepped=key==='gear';
    const low=Math.min(0,...full),high=stepped?8:Math.max(1,...full)*1.1;
    const axes=grid(ctx,w,h,0,chartMax,low,high,v=>digits(v,0)+'s',v=>digits(v,0),3);
    drawSeries(ctx,traces.na.series.filter(x=>x.x<=limit),axes,x=>x[key],accent,1.8,[],stepped);
    drawSeries(ctx,traces.turbo.series.filter(x=>x.x<=limit),axes,x=>x[key],orange,1.8,stepped?[4,2]:[],stepped);
  }
}

function setTraceStatus(time = null) {
  const noData=Object.entries(traces).filter(([,v])=>v.missing>.03)
    .map(([g,v])=>names[g]+' '+digits(v.missing)+'초');
  const coverage=noData.length?' · 토크 자료 부족 '+noData.join(', ')+' (해당 구간은 저항·제동만 적분)':'';
  $('compare-status').textContent=(time!=null?'재생 '+digits(time)+'초 / ':'')+
    digits(inputs.length*DT)+'초 · 정지 상태에서 동일한 입력 · 냉각 열응답 자료 부족'+coverage;
}

function prepareCompare() {
  traces=simulate(inputs);replayStart=null;lastTraceFrame=-1;
  const shifts=Object.entries(traces).flatMap(([g,v])=>v.shifts.map(shift=>({...shift,group:g}))).sort((a,b)=>a.x-b.x);
  $('comparison-shifts').innerHTML=shifts.length?`<table><thead><tr><th>엔진</th><th>시간</th><th>변속</th><th>차속</th><th>직전 RPM</th><th>조건</th></tr></thead><tbody>${
    shifts.map(s=>`<tr><td>${names[s.group]}</td><td>${digits(s.x,2)}초</td><td>${s.from}단 → ${s.to}단</td><td>${digits(s.kmh)} km/h</td><td>${digits(s.rpm,0)}</td><td>${shiftReasons[s.reason]}</td></tr>`).join('')
  }</tbody></table>`:'<p class="drive-status">비교 입력에서 변속이 발생하지 않았습니다.</p>';
  if(route==='graphs')drawTraces();
  setTraceStatus();
}

function fallbackEngine() {
  $('engine-3d').hidden=true;
  schematic.hidden=false;
  $('view-switch').hidden=true;
  $('camera-reset').hidden=true;
  $('view-hint').textContent='이 브라우저에서는 2D 단면으로 표시합니다.';
  lastAngle=-1;
}

function showRoute() {
  const anchor=location.hash.slice(1);
  route=anchor==='graphs'||anchor==='compare'?'graphs':anchor==='sources'?'sources':'drive';
  all('[data-view]').forEach(section=>{section.hidden=section.dataset.view!==route;});
  all('[data-route]').forEach(link=>{
    if(link.dataset.route===route)link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  });
  keyboard.clear();pressed.clear();
  lastAngle=-1;
  if(route==='graphs') {
    drawMap();
    if(traces)drawTraces(replayStart==null?Infinity:(performance.now()-replayStart)/1000);
  }
  if(anchor==='compare') $('compare').scrollIntoView();
  else window.scrollTo(0,0);
}

function updateControl() {
  const driving=on&&mode==='D';
  $('ignition').setAttribute('aria-pressed',on);
  $('mode').textContent=on?'시동 켜짐':'시동 꺼짐';
  $('mode').classList.toggle('on',on);
  $('start-drive').classList.toggle('running',driving);
  $('start-label').textContent=driving?'주행 종료':'주행 시작';
  $('drive-instruction').textContent=driving
    ? '가속과 브레이크를 길게 누르세요. 키보드는 ↑ · ↓.'
    : '주행을 시작한 뒤 가속 버튼을 길게 누르세요.';
  $('engine-label').textContent=names[group];
  all('[data-group]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.group===group));
  all('[data-gear]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.gear===mode));
  $('accelerator').disabled=!on;
  $('brake').disabled=!on&&state.v===0;
}
function resetDrive() {
  state=P.fresh();on=false;mode='P';keyboard.clear();pressed.clear();
  $('throttle').value=0;$('braking').value=0;
  updateControl();instrument(sample());
}
function gear(value) {
  if(value==='P' && state.v>.15) {
    lastStatus=''; $('drive-status').textContent='차량이 정지하면 P를 선택할 수 있습니다.';
    return;
  }
  mode=value;updateControl();
}
function ignition() {
  if (!on && mode==='D') {gear('N');}
  on=!on;updateControl();
}
function sample() {
  const fast=keyboard.has('arrowup')||keyboard.has('w')||[...pressed.values()].includes('a');
  const slow=keyboard.has('arrowdown')||keyboard.has('s')||[...pressed.values()].includes('b');
  return {on,mode,a:on?(fast?1:+$('throttle').value/100):0,b:slow?1:+$('braking').value/100};
}
function instrument(u) {
  $('rpm').textContent=digits(state.rpm,0);$('speed').textContent=digits(state.v*3.6);
  $('gear-now').textContent=on&&mode==='D'?`D${state.gear+1}`:mode;
  if(lastRenderedShift!==state.lastShift){
    lastRenderedShift=state.lastShift;
    const s=state.lastShift;
    $('latest-shift').textContent=s?`${s.from}단 → ${s.to}단 · ${digits(s.time,2)}초 · ${digits(s.kmh)} km/h`:'—';
    if(s){
      const info=document.createElement('small');
      info.textContent=`변속 직전 ${digits(s.rpm,0)} RPM`+(s.reason==='coverage'?' · '+shiftReasons.coverage:'');
      $('latest-shift').append(info);
    }
  }
  $('torque').textContent=digits(state.torque);$('power').textContent=digits(state.torque==null?null:P.asPower(state.torque,state.rpm));
  $('temp').textContent=digits(state.temp);
  $('temp-unit').textContent=state.temp==null?'자료 부족':'°C';
  $('angle').textContent=digits(state.angle*180/Math.PI%360,0)+'°';
  $('brake-val').textContent=Math.round(u.b*100)+'%';$('accel-val').textContent=Math.round(u.a*100)+'%';
  $('brake-level').style.setProperty('--amount',u.b);
  $('accel-level').style.setProperty('--amount',u.a);
  $('brake').classList.toggle('is-held',u.b>0);
  $('accelerator').classList.toggle('is-held',u.a>0);
  $('brake').disabled=!on&&state.v===0;
  if(recording)$('recording-time').textContent='녹화 중 · '+digits(recording.length*DT,0)+'초';
  $('shift-state').textContent=mode==='D'?(on?`${state.gear+1}단 · ${state.coupled?'연결':'미끄럼 / 분리'}`:'D · 시동 꺼짐'):mode==='P'?'주차':'중립';
  badge('load-alert',on?(u.a>=.85?'높음':'보통'):'—',on&&u.a>=.85);
  badge('rev-alert',state.limited?'맵 범위 초과':'한계 자료 부족',state.limited);
  badge('heat-alert','자료 부족',false);
  const note=!on?'주행 시작을 누르면 시동과 D가 함께 선택됩니다.'
    : state.missing?'현재 운전점의 토크 자료 부족 · 차량 저항과 제동만 반영'
    : state.samples===1?'현재 운전점 · 단일 엔진 참고값'+(state.model?' · EPA 모델':'')
    : state.samples?`시뮬레이터 계산 · ${state.samples}종 참여${state.model?' · EPA 모델 '+state.model+'종':''}`
    : P.idleSpeed(group).kind+' · 냉각 열응답 자료 부족';
  if(lastStatus!==note){$('drive-status').textContent=note;lastStatus=note;}
}

function advance(now) {
  const u=sample();
  const elapsed=lastTime?Math.max((now-lastTime)/1000,0):0;
  lastTime=now;
  accumulator+=Math.min(elapsed,.65);
  while(accumulator>=DT){
    P.step(state,u,DT,group,basis());
    if(recording){
      recording.push(u);
      if(recording.length>=2700) finishRecording(true);
    }
    accumulator-=DT;
  }
  return u;
}

function frame(now) {
  const u=advance(performance.now());
  if(route==='drive'&&now-lastVisual>=27){
    lastVisual=now;
    if(model3d) {
      if(!model3d.draw(state.angle,on,group==='turbo',engineView)){
        model3d=null;fallbackEngine();
      }
    }
    if(!model3d&&(lastAngle!==state.angle || lastRunning!==on)){
      drawEngine(state.angle,on);lastAngle=state.angle;lastRunning=on;
    }
  }
  if(now-lastUi>70){instrument(u);lastUi=now;}
  if(replayStart!=null && now-lastTraceFrame>90){
    const t=(now-replayStart)/1000;
    if(t>=inputs.length*DT) {replayStart=null;if(route==='graphs')drawTraces();setTraceStatus();}
    else{if(route==='graphs')drawTraces(t);setTraceStatus(t);}
    lastTraceFrame=now;
  }
  requestAnimationFrame(frame);
}

function finishRecording(openGraphs=false){
  if(!recording)return;
  const captured=recording;recording=null;
  $('record').textContent='주행 입력 녹화';
  $('recording-ui').hidden=true;
  if(captured.length){
    inputs=captured;prepareCompare();
  }
  if(openGraphs)location.hash='#compare';
}

function evidence() {
  const link=(u,t)=>u?`<a href="${u}" target="_blank" rel="noopener">${t}</a>`:'';
  const details=(name,content)=>'<details><summary>'+name+'</summary>'+content+'</details>';
  const vehicle=D.vehicle;
  const engineRows=D.engines.map(e=>`<tr><td>${e.year} ${e.name}<br>${e.code}</td><td>${e.cc} cc · ${names[e.group]}</td><td>${e.fuel}<br>${e.conditions}</td><td>${e.rows.steady} 정상상태 · ${e.wot.length} 최대 부하 · ${e.drag.length} 역구동 · ${e.idle.length} 공회전 · ${e.rows.highInitial}/${e.rows.highFinal} 고부하 초기/최종</td><td>${[link(e.raw,'실측 ZIP'),link(e.alpha,'ALPHA ZIP'),link(e.report,'보고서'),link(e.alternate,'다른 연료 시험')].filter(Boolean).join(' · ')}</td></tr>`).join('');
  const validation=P.validate().map(d=>`<p>${names[d.group]} · ${d.engines}종, 운전점 ${d.n}개 · ${digits(d.min,0)}–${digits(d.max,0)} RPM · MAE ${digits(d.mae)} N·m · RMSE ${digits(d.rmse)} N·m</p>`).join('');
  const road=P.validateRoad();
  const roadValidation=road?`<p>Argonne Camry XLE 독립 주행 시험 ${road.run} · ${road.fromMph}–${road.toMph} mph 전가속 ${road.seconds.length}회. 실측 평균 ${digits(road.mean,2)}초, 자연흡기 그룹 예측 ${digits(road.predicted,2)}초, 차이 ${digits(road.difference,2)}초(예측−실측). 변속·구동계 차이를 포함한 주행 오차입니다. ${link(D.roadTests[0].sample,'주행 시험 원본')}</p>`:'';
  const t=transmission.sources;
  const kmh=record=>record?`${digits(record.kmh)} · ${record.n?record.origin+' '+record.n+'회':record.origin==='Toyota'?'Toyota 지침':'보간'}`:'—';
  const shiftTable=transmission.up.map((s,i)=>`<tr><td>${s.from}→${s.from+1}</td><td>${kmh(s.light)}</td><td>${kmh(s.middle)}</td><td>${kmh(s.full)}</td><td>${s.from+1}→${s.from} · ${kmh(transmission.down[i].coast)}</td></tr>`).join('');
  const shiftChecks=P.validateShifts().map(s=>`<tr><td>${s.from}→${s.to}</td><td>${digits(s.observed.kmh)}</td><td>${digits(s.kmh)}</td><td>${digits(s.error)}</td></tr>`).join('');
  $('evidence').innerHTML=`<p>${link(D.engineIndex,'EPA 시험 패키지')} · ${link(D.alphaIndex,'EPA ALPHA 엔진 맵')} · ${link(D.argonneIndex,'Argonne D3')}</p>
    <p><a href="./measurements/average-points.csv" download>평균 운전점 CSV</a> · <a href="./measurements/engine-points.csv" download>엔진별 운전점 CSV</a></p>
    ${details('평균에 반영된 엔진 7종',`<div class="table-wrap"><table><thead><tr><th>엔진</th><th>구성</th><th>연료와 조건</th><th>정규화 전 데이터</th><th>원본</th></tr></thead><tbody>${engineRows}</tbody></table></div>`)}
    ${details('가상 차량과 제동 근거',`<p>${vehicle.name} · ${digits(P.mass,0)} kg (등가 시험 중량 ${vehicle.massLb} lb) · ${vehicle.tire}, 명목 반지름 ${vehicle.radius} m · A/B/C ${vehicle.road.join(' / ')} (lbf, lbf/mph, lbf/mph²). ${link(vehicle.roadSource,'Argonne / NHTSA 시험 보고서')} · ${link(vehicle.tireSource,'Toyota 타이어 제원')}</p><p>${vehicle.brakeMph}–0 mph 실측 ${vehicle.brakeFt} ft · 제동력 ${digits(P.brakeForce,0)} N · 등가 감속에서 주행 저항을 제외해 타이어 제동력으로 환산. ${link(vehicle.brakeSource,'MotorTrend 실차 제동 시험')}</p>`)}
    ${details('UB80E 8단 변속기 시험과 검증',`<p>1–8단 기어비 ${vehicle.ratios.join(' / ')} · 종감속 ${vehicle.final}. 약·중·최대 가속 및 감속의 대표 변속 속도를 사용합니다. 구동 효율 ${Math.round(vehicle.efficiency*100)}%와 토크 컨버터 연결은 비교용 가정입니다.</p><p>${link(t.epaReport,'EPA 변속기 보고서')} · ${link(t.epaBench,'EPA 변속기 원본 ZIP')} · ${link(t.epaVehicle,'EPA 주행 원본 ZIP')} · ${link(t.argonneReport,'Argonne 주행 시험')} · ${link(t.toyotaService,'Toyota 정비 지침')} · <a href="./measurements/ub80e-shift-events.csv" download>추출 변속 CSV</a></p><p>대표 변속 속도는 km/h 기준입니다. 가속 단계 사이는 보간합니다. 엔진 맵 상한에 가까우면 조기 변속을 별도로 표시합니다.</p><div class="table-wrap"><table><thead><tr><th>상향 변속</th><th>약한 가속</th><th>중간 가속</th><th>최대 가속</th><th>감속 하향</th></tr></thead><tbody>${shiftTable}</tbody></table></div><p>보정에 사용하지 않은 Argonne 61808023 전가속 5회의 변속 차속 중앙값과 자연흡기 평균의 시뮬레이션을 비교했습니다. ${link(t.argonneRuns['61808023'],'검증 원본')}</p><div class="table-wrap"><table><thead><tr><th>변속</th><th>실측 km/h</th><th>계산 km/h</th><th>차이 km/h</th></tr></thead><tbody>${shiftChecks}</tbody></table></div>`)}
    ${details('평균 계산과 검증 오차',`<p>토크를 4πT/V로 정규화하고 각 엔진에 같은 가중치를 적용합니다. 그룹 대표 배기량으로 환산한 토크와 출력은 계산값입니다. 실선은 실측 기반, 점선은 EPA 모델이 포함된 구간입니다. 주황색 점은 단일 엔진 참고값입니다.</p><p>한 엔진을 제외해 평균을 다시 구하고 제외한 엔진의 전부하 시험 값을 예측했습니다. 두 개 이상의 다른 엔진이 지원하는 RPM에서, 제외한 엔진의 실제 배기량으로 토크를 환산했습니다.</p>${validation}${roadValidation}<p>다이노의 시험 냉각수 온도는 맵의 별도 항목입니다. 주행 냉각수, 과열 한계, 부품 변경 효과 및 보호 제어에는 비교 가능한 보정 자료가 필요합니다.</p>`)}
    ${details('완성차 시험과 후속 엔진',D.roadTests.map(e=>`<p>${e.name} · ${e.conditions} ${[link(e.page,'시험 소개'),link(e.raw,'원본 목록'),link(e.sample,'전가속 원본'),link(e.warmup,'공회전 원본'),link(e.summary,'시험 요약')].filter(Boolean).join(' · ')}</p>`).join('')+`<p><a href="./measurements/argonne-61808023-wot.csv" download>Camry 전가속 CSV</a> · <a href="./measurements/argonne-61808038-idle.csv" download>Camry 공회전 온도 CSV</a> · <a href="./measurements/epa-mazda6-accel-decel.csv" download>Mazda6 가감속 CSV</a></p>`+D.follow.map(e=>`<p>${e.year} ${e.name} ${e.code} · ${e.cc} cc · ${e.layout} · ${e.fuel} · ${e.conditions}. ${link(e.raw,'실측 ZIP')} · ${link(e.alpha,'ALPHA ZIP')}</p>`).join(''))}`;
}

all('[data-group]').forEach(b=>b.addEventListener('click',()=>{group=b.dataset.group;updateControl();recalcMap();}));
all('[data-engine-view]').forEach(b=>b.addEventListener('click',()=>{
  engineView=b.dataset.engineView;
  all('[data-engine-view]').forEach(choice=>choice.setAttribute('aria-pressed',choice===b));
}));
$('camera-reset').addEventListener('click',()=>model3d?.reset());
all('[data-gear]').forEach(b=>b.addEventListener('click',()=>gear(b.dataset.gear)));
all('[data-part]').forEach(b=>b.addEventListener('click',()=>{
  $('part-status').textContent=b.dataset.part+' · 자료 부족. 동일 엔진의 비교 가능한 장착 전후 시험이 필요합니다.';
}));
['basis','map-load','metric','individual'].forEach(id=>$(id).addEventListener('change',()=>{
  recalcMap();if(id==='basis')prepareCompare();
}));
$('ignition').addEventListener('click',ignition);
$('start-drive').addEventListener('click',()=>{
  if(on&&mode==='D'){resetDrive();return;}
  on=true;gear('D');
});
$('reset').addEventListener('click',resetDrive);
for(const [id,value] of [['accelerator','a'],['brake','b']]){
  const b=$(id);
  const release = key=>{
    if(pressed.has(key)){advance(performance.now());pressed.delete(key);}
  };
  b.addEventListener('pointerdown',e=>{
    advance(performance.now());b.setPointerCapture(e.pointerId);pressed.set(e.pointerId,value);
  });
  for(const event of ['pointerup','pointercancel','lostpointercapture']) b.addEventListener(event,e=>release(e.pointerId));
  b.addEventListener('keydown',e=>{
    if([' ','Enter'].includes(e.key)){e.preventDefault();advance(performance.now());pressed.set(id,value);}
  });
  b.addEventListener('keyup',e=>{if([' ','Enter'].includes(e.key))release(id);});
  b.addEventListener('blur',()=>release(id));
}
window.addEventListener('keydown',e=>{
  if(route!=='drive'||e.defaultPrevented||e.repeat&&e.key.toLowerCase()==='i'||e.altKey||e.ctrlKey||e.metaKey||e.target.matches('input,select,textarea'))return;
  const key=e.key.toLowerCase();
  if(key==='i')ignition();
  if(['w','s','arrowup','arrowdown'].includes(key)) {
    e.preventDefault();
    if(!keyboard.has(key)){advance(performance.now());keyboard.add(key);}
  }
});
window.addEventListener('keyup',e=>{
  const key=e.key.toLowerCase();
  if(keyboard.has(key)){advance(performance.now());keyboard.delete(key);}
});
window.addEventListener('blur',()=>{advance(performance.now());keyboard.clear();pressed.clear();});
for(const name of ['pointermove','pointerdown'])chart.addEventListener(name,e=>{
  if(!mapSize || name==='pointermove'&&e.pointerType==='touch')return;
  const box=chart.getBoundingClientRect();
  const i=P.clamp(Math.round((e.clientX-box.left-mapSize.left)/(mapSize.right-mapSize.left)*(mapPoints.length-1)),0,mapPoints.length-1);
  if(i!==selected){selected=i;drawMap();}
});
chart.addEventListener('keydown',e=>{
  if(!['ArrowLeft','ArrowRight'].includes(e.key))return;
  e.preventDefault();selected=P.clamp(selected+(e.key==='ArrowRight'?1:-1),0,mapPoints.length-1);drawMap();
});
$('preset').addEventListener('click',()=>{finishRecording();inputs=presetInput();prepareCompare();});
$('record').addEventListener('click',()=>{
  if(recording){finishRecording();return;}
  state=P.fresh();mode='D';on=true;$('throttle').value=0;$('braking').value=0;updateControl();
  recording=[];replayStart=null;
  $('recording-ui').hidden=false;$('recording-time').textContent='녹화 중';
  $('record').textContent='녹화 완료';$('compare-status').textContent='정지 상태에서 녹화 중 · 최대 45초';
  location.hash='#drive';
});
$('finish-recording').addEventListener('click',()=>finishRecording(true));
$('replay').addEventListener('click',()=>{finishRecording();replayStart=performance.now();lastTraceFrame=-1;drawTraces(0);});
new ResizeObserver(()=>{
  lastAngle=-1;
  if(route==='graphs'){
    drawMap();
    if(traces)drawTraces(replayStart==null?Infinity:(performance.now()-replayStart)/1000);
  }
}).observe(document.querySelector('main'));
try { model3d=globalThis.EngineModel?.mount($('engine-3d')); } catch { model3d=null; }
if(!model3d)fallbackEngine();
window.addEventListener('hashchange',showRoute);
inputs=presetInput();updateControl();recalcMap();prepareCompare();evidence();showRoute();requestAnimationFrame(frame);
