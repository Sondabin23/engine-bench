'use strict';

globalThis.EngineBench = (() => {
  const D = globalThis.EngineData;
  const transmission = globalThis.TransmissionData;
  const tau = 2 * Math.PI, K = 40 * Math.PI;
  const LOADS = [1, .75, .5, .25, .1, -1];
  const RPM = Array.from({length: 67}, (_, i) => 600 + 100 * i);
  const metrics = {torque:'N·m', bmep:'bar', power:'kW', fuel:'g/s', map:'kPa', coolant:'°C'};
  const groups = Object.fromEntries(['na', 'turbo'].map(key => {
    const engines = D.engines.filter(e => e.group === key);
    return [key, {engines, cc: mean(engines.map(e => e.cc))}];
  }));
  function mean(vals) { return vals.length ? vals.reduce((sum, x) => sum + x, 0) / vals.length : null; }
  const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
  const lerp = (a, b, f) => a + f * (b - a);
  const asBmep = (t, cc) => K * t / cc;
  const asTorque = (p, cc) => p * cc / K;
  const asPower = (t, rpm) => t * rpm * tau / 60000;

  function interpolate(rows, x, value, maxGap, source) {
    if (!rows.length || x < rows[0][0] || x > rows.at(-1)[0]) return null;
    let low = 0, high = rows.length - 1;
    while (high - low > 1) {
      const mid = (high + low) >> 1;
      if (rows[mid][0] <= x) low = mid;
      else high = mid;
    }
    const a = rows[low], b = rows[high];
    if (Math.abs(a[0] - x) < .001 || Math.abs(b[0] - x) < .001) {
      const exact = value(Math.abs(a[0] - x) < .001 ? a : b);
      return exact == null ? null : {v: exact, s: source};
    }
    if (b[0] - a[0] > maxGap) return null;
    const v = value(a), w = value(b);
    return v == null || w == null ? null : {v: lerp(v, w, (x - a[0]) / (b[0] - a[0])), s: Math.max(source, 2)};
  }

  function full(e, rpm, metric, modeled = false) {
    const c = modeled ? e.alphaData.wot : e.wot;
    const col = {torque:1, fuel:2, map:3, coolant:4}[metric];
    return interpolate(c.filter(row => row[col] != null), rpm, row => row[col], modeled ? Infinity : 650, modeled ? 3 : 1);
  }

  function sliceValue(rows, t, column, source) {
    const byTorque = new Map();
    for (const row of rows) {
      if (row[column] == null) continue;
      const key = Math.round(row[1] * 2) / 2;
      const existing = byTorque.get(key);
      if (existing) existing.push(row);
      else byTorque.set(key, [row]);
    }
    const curve = [...byTorque.values()].map(bucket => [mean(bucket.map(r => r[1])), mean(bucket.map(r => r[column]))]).sort((a,b) => a[0]-b[0]);
    return interpolate(curve, t, row => row[1], source === 3 ? Infinity : 100, source);
  }

  function point(e, rpm, load, metric, basis) {
    const column = {torque:1, fuel:2, map:3, coolant:4}[metric];
    const allowModel = basis === 'mixed';
    if (load < 0) {
      const actual = interpolate(e.drag.filter(r => r[column] != null), rpm, r => r[column], 1120, 1);
      if (actual) return actual;
      if (allowModel && metric === 'torque' && rpm <= e.alphaData.wot.at(-1)[0]) {
        return interpolate(e.alphaData.drag, rpm, r => r[1], Infinity, 3);
      }
      return null;
    }
    const actualMax = full(e, rpm, 'torque');
    if (load === 1 && (metric === 'torque' || actualMax)) {
      const actual = full(e, rpm, metric);
      if (actual) return actual;
    }
    if (actualMax && load < 1) {
      const support = e.slices.filter(([r, rows]) => r >= 900 && rows.length > 1);
      const nearest = support.find(([r]) => Math.abs(r - rpm) <= 20);
      const at = ([r, rows]) => {
        const max = full(e, r, 'torque') ?? full(e, mean(rows.map(row => row[0])), 'torque');
        return max ? sliceValue(rows, max.v * load, column, 1)?.v ?? null : null;
      };
      if (nearest) {
        const v = at(nearest);
        if (v != null) return {v: metric === 'torque' ? actualMax.v * load : v, s: 2};
      }
      const valid = support.map(row => [row[0], at(row)]).filter(row => row[1] != null);
      const actual = interpolate(valid, rpm, row => row[1], 660, 2);
      if (actual) return metric === 'torque' ? {...actual, v: actualMax.v * load} : actual;
    }
    if (!allowModel) return null;
    const modeledMax = full(e, rpm, 'torque', true);
    if (!modeledMax) return null;
    if (metric === 'torque') return {v: modeledMax.v * load, s:3};
    if (metric !== 'fuel') return null;
    const t = (actualMax ?? modeledMax).v * load;
    const fuel = e.alphaData.fuel.map(([r, rows]) => {
      const value = sliceValue(rows, t, 2, 3);
      return [r, value?.v ?? null];
    }).filter(row => row[1] != null);
    return interpolate(fuel, rpm, row => row[1], 750, 3);
  }

  function stats(group, rpm, load, metric, basis, exclude = null) {
    const {engines, cc} = groups[group];
    const torqueMetric = ['torque','bmep','power'].includes(metric);
    const convert = t => metric === 'power' ? asPower(t, rpm) : metric === 'torque' ? t : null;
    const individual = engines.filter(e => e.id !== exclude).flatMap(e => {
      const p = point(e, rpm, load, torqueMetric ? 'torque' : metric, basis);
      if (!p) return [];
      const bmep = torqueMetric ? asBmep(p.v, e.cc) : null;
      return [{id:e.id, code:e.code, s:p.s, v:metric === 'bmep' ? bmep : torqueMetric ? convert(p.v) : p.v, bmep}];
    });
    if (!individual.length) return {v:null, n:0, min:null, max:null, counts:[0,0,0], individual};
    const values = individual.map(p => p.v);
    const p = torqueMetric ? mean(individual.map(e => e.bmep)) : mean(values);
    const v = ['torque','power'].includes(metric) ? convert(asTorque(p, cc)) : p;
    return {v,n:values.length,min:Math.min(...values),max:Math.max(...values),counts:[1,2,3].map(s => individual.filter(p => p.s === s).length),individual};
  }

  function validate() {
    return Object.entries(groups).map(([group, {engines}]) => {
      const residuals = [];
      for (const engine of engines) {
        for (const row of engine.wot) {
          const [rpm, torque] = row;
          const predicted = stats(group, rpm, 1, 'bmep', 'measured', engine.id);
          if (predicted.n >= 2) residuals.push({rpm, error:asTorque(predicted.v,engine.cc) - torque, engine:engine.id});
        }
      }
      const errors = residuals.map(p=>p.error);
      return {group,n:errors.length, engines:new Set(residuals.map(p=>p.engine)).size,
        min:errors.length ? Math.round(Math.min(...residuals.map(p=>p.rpm))) : null,
        max:errors.length ? Math.round(Math.max(...residuals.map(p=>p.rpm))) : null,
        mae:mean(errors.map(Math.abs)), rmse:errors.length ? Math.sqrt(mean(errors.map(e=>e*e))) : null};
    });
  }

  const car = D.vehicle;
  const mass = car.massLb * .45359237, brakeSpeed = car.brakeMph * .44704;
  const brakeDistance = car.brakeFt * .3048;
  const roadForce = speed => {
    const mph = speed / .44704;
    return 4.4482216153 * (car.road[0] + car.road[1] * mph + car.road[2] * mph * mph);
  };
  const coastDuringBrake = 4.4482216153 * (car.road[0] + car.road[1] * car.brakeMph * 2 / 3 + car.road[2] * car.brakeMph ** 2 / 2);
  const brakeForce = mass * brakeSpeed ** 2 / (2 * brakeDistance) - coastDuringBrake;

  const fresh = () => ({v:0, rpm:0, torque:null, temp:null, angle:0, gear:0, elapsed:0, lastShift:null, engaged:false, coupled:false, samples:0, model:0, limited:false, missing:false});
  const maxMappedRpm = Object.fromEntries(Object.entries(groups).map(([key, {engines}])=>[key,{
    measured:Math.max(...engines.map(e=>e.wot.at(-1)[0])),
    mixed:Math.max(...engines.map(e=>e.alphaData.wot.at(-1)[0]))
  }]));
  const idleSpeed = key => {
    const samples = groups[key].engines.flatMap(e => e.idle.length ? [mean(e.idle.map(r => r[0]))] : []);
    const rpm = mean(samples) ?? mean(groups[key].engines.map(e => e.alphaData.idle).filter(x => x != null));
    return {rpm:rpm ?? 750, kind:samples.length ? '실측 공회전 표본' : 'EPA 모델 공회전'};
  };
  const traceTemp = (temp, ambient, incoming, coolingWPerK, capacityJPerK, dt) =>
    [temp,ambient,incoming,coolingWPerK,capacityJPerK].some(x => !Number.isFinite(x)) || capacityJPerK <= 0
      ? null : temp + (incoming - coolingWPerK * (temp - ambient)) * dt / capacityJPerK;

  function shiftLimit(gear, request, rpmCap) {
    const {light,middle,full}=transmission.up[gear];
    const scheduled=request<=.5
      ? lerp(light.kmh,middle.kmh,clamp((request-.1)/.4,0,1))
      : lerp(middle.kmh,full.kmh,(request-.5)/.5);
    const mapped=(rpmCap-130)*tau*car.radius*3.6/(60*car.final*car.ratios[gear]);
    return {kmh:Math.min(scheduled,mapped),coverage:mapped<scheduled};
  }

  function changeGear(s, engaged, request, rpmCap) {
    if(!engaged){s.gear=0;return;}
    const speed=s.v*3.6, last=car.ratios.length-1;
    if(!s.engaged){
      while(s.gear<last && speed>=shiftLimit(s.gear,request,rpmCap).kmh)s.gear++;
      return;
    }
    const gear=s.gear;
    let next=gear, reason;
    if(speed<.7 && gear>0){
      next=0;reason='coast';
    }else if(!s.lastShift || s.elapsed-s.lastShift.time>=.32) {
      if(request>0 && gear<last){
        const threshold=shiftLimit(gear,request,rpmCap);
        if(speed>=threshold.kmh){
          next=gear+1;reason=threshold.coverage?'coverage':'schedule';
        }
      }
      if(next===gear && gear>0){
        const {coast,load}=transmission.down[gear-1];
        const requested=lerp(coast.kmh,load?.kmh??coast.kmh,clamp(request/.5,0,1));
        const down=Math.min(requested,shiftLimit(gear-1,request,rpmCap).kmh-4);
        if(speed<=down){
          next=gear-1;reason=request>0&&speed>coast.kmh?'load':'coast';
        }
      }
    }
    if(next!==gear){
      s.gear=next;
      s.lastShift={from:gear+1,to:next+1,time:s.elapsed,kmh:speed,rpm:s.rpm,reason};
    }
  }

  function step(s, u, dt, key, basis) {
    const gears = car.ratios;
    const engaged = u.on && u.mode === 'D';
    const idle = idleSpeed(key).rpm;
    const wheelRpm = s.v * 60 / (tau * car.radius) * car.final;
    if(u.on || s.elapsed>0) s.elapsed+=dt;
    const rpmCap=maxMappedRpm[key][basis];
    changeGear(s,engaged,u.a,rpmCap);
    s.engaged=engaged;
    const ratio = gears[s.gear] * car.final;
    const lockedRpm = wheelRpm * gears[s.gear];
    const driven = engaged && u.a > 0;
    const target = !u.on ? 0 : engaged ? Math.max(lockedRpm, driven ? 1350 : idle) : idle + u.a * 3200;
    s.coupled = engaged && lockedRpm >= (driven ? 1350 : idle);
    s.rpm = s.coupled ? target : lerp(s.rpm, target, 1 - Math.exp(-dt * 7));
    const requestRpm = s.coupled ? lockedRpm : driven && s.rpm < 1350 ? 1350 : s.rpm;
    const mapped = driven || (!engaged && u.on && u.a > 0) ? stats(key, requestRpm, 1, 'torque', basis)
      : s.coupled ? stats(key, requestRpm, -1, 'torque', basis) : null;
    s.torque = mapped?.v != null ? (u.a > 0 ? u.a * mapped.v : mapped.v) : mapped ? null : u.on ? 0 : null;
    s.samples = mapped?.n ?? 0;
    s.model = mapped?.counts[2] ?? 0;
    s.missing = !!mapped && mapped.v == null;
    s.limited = u.on && s.rpm > rpmCap;
    const wheelForce = engaged && s.torque != null ? s.torque * ratio * (s.torque >= 0 ? car.efficiency : 1 / car.efficiency) / car.radius : 0;
    if (u.mode === 'P' && s.v < .15) s.v = 0;
    else s.v = Math.max(0, s.v + (wheelForce - roadForce(s.v) - brakeForce * u.b) / mass * dt);
    s.angle = (s.angle + s.rpm * tau / 60 * dt) % (2 * tau);
    const thermal = car.thermal?.[key];
    if (thermal) {
      const flow = u.on ? stats(key, requestRpm, u.a || -1, 'fuel', basis).v : 0;
      const heat = flow == null ? null : flow * thermal.fuelJPerGram * thermal.coolantFraction;
      s.temp = traceTemp(s.temp ?? thermal.initialC, thermal.ambientC, heat, thermal.radiatorWPerK, thermal.capacityJPerK, dt);
    }
    return s;
  }

  function validateRoad() {
    const test = globalThis.RoadChecks;
    if (!test) return null;
    const s = fresh(), dt = 1/120;
    let start = null, end = null, unsupported = 0;
    for (let i=0;i<30/dt;i++) {
      const previous=s.v/.44704;
      step(s,{on:true,mode:'D',a:1,b:0},dt,'na','measured');
      const mph=s.v/.44704;
      if(start==null && previous<test.fromMph && mph>=test.fromMph) start=dt*(i+(test.fromMph-previous)/(mph-previous));
      if(start!=null && s.missing)unsupported+=dt;
      if(previous<test.toMph && mph>=test.toMph){
        end=dt*(i+(test.toMph-previous)/(mph-previous));break;
      }
    }
    const predicted = end==null || start==null ? null : end-start;
    return {...test,predicted,unsupported,difference:predicted==null?null:predicted-test.mean};
  }

  function validateShifts() {
    const state=fresh(), measured=transmission.heldOut, result=[];
    const dt=1/60;
    let previous=null;
    for(let i=0;i<40/dt && result.length<3;i++) {
      step(state,{on:true,mode:'D',a:1,b:0},dt,'na','measured');
      const shift=state.lastShift;
      if(shift && shift!==previous && measured[shift.from] && shift.to===shift.from+1){
        result.push({...shift,observed:measured[shift.from],error:shift.kmh-measured[shift.from].kmh});
      }
      previous=shift;
    }
    return result;
  }

  return {LOADS,RPM,metrics,groups,stats,point,validate,validateRoad,validateShifts,fresh,step,traceTemp,idleSpeed,asPower,asBmep,asTorque,roadForce,brakeForce,brakeDistance,mass,clamp};
})();
