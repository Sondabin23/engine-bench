import { writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';

await import('./dist/data.js');
await import('./dist/road-data.js');
await import('./dist/transmission-data.js');
await import('./dist/physics.js');

const p = globalThis.EngineBench;
const csv = (rows) => rows.map(row => row.map(value =>
  value == null ? '' : typeof value === 'string' && /[",\r\n]/.test(value) ? '"' + value.replaceAll('"','""') + '"' : value
).join(',')).join('\n')+'\n';
const groups = ['na','turbo'], bases = ['measured','mixed'];
const points = [['basis','group','rpm','load_wot_fraction','metric','unit','value','engines','min_engine','max_engine','direct','interpolated','epa_model']];
const engines = [['basis','group','rpm','load_wot_fraction','metric','unit','engine_id','engine_code','value','origin']];
for (const basis of bases) {
  for (const group of groups) {
    for (const rpm of p.RPM) {
      for (const load of p.LOADS) {
        for (const [metric,unit] of Object.entries(p.metrics)) {
          const q = p.stats(group,rpm,load,metric,basis);
          assert.equal(q.n,q.counts.reduce((acc,n)=>acc+n,0));
          assert.equal(q.n,new Set(q.individual.map(e=>e.id)).size);
          if (basis==='measured') assert.equal(q.counts[2],0);
          const prefix = [basis,group,rpm,load,metric,unit];
          points.push([...prefix,q.v,q.n,q.min,q.max,...q.counts]);
          for (const e of q.individual) engines.push([...prefix,e.id,e.code,e.v,['','measured','interpolated','epa_model'][e.s]]);
        }
      }
    }
  }
}
const base = new URL('./dist/measurements/',import.meta.url);
writeFileSync(new URL('average-points.csv',base),'\ufeff'+csv(points));
writeFileSync(new URL('engine-points.csv',base),'\ufeff'+csv(engines));

assert.equal(p.asTorque(p.asBmep(180,1998),1998),180);
assert.equal(p.stats('na',8500,1,'torque','mixed').n,0);
assert.ok(p.stats('na',2500,1,'torque','measured').n>=3);
assert.ok(p.stats('turbo',2500,-1,'torque','measured').v<0);
assert.ok(p.validate().every(row=>row.n>0 && row.rmse>=row.mae));
assert.ok(p.validateRoad().predicted>0 && p.validateRoad().seconds.length===5);
const shifts=p.validateShifts();
assert.deepEqual(shifts.map(s=>[s.from,s.to]),[[1,2],[2,3],[3,4]]);
assert.ok(shifts.every((s,i)=>s.observed.n===5 && Math.abs(s.error)<10 && s.time>(shifts[i-1]?.time??0)));
const gentle=p.fresh(), full=p.fresh();
for (const [s,request] of [[gentle,.25],[full,1]]) {
  for(let i=0;i<1200&&!s.lastShift;i++)p.step(s,{on:true,mode:'D',a:request,b:0},1/60,'na','measured');
}
assert.equal(gentle.lastShift?.to,2);
assert.equal(full.lastShift?.to,2);
assert.ok(full.lastShift.kmh>gentle.lastShift.kmh+10);
assert.equal(p.traceTemp(80,20,2600,40,1000,5),81);
assert.equal(p.traceTemp(80,20,null,40,1000,5),null);
for (const group of groups) {
  const s=p.fresh(), dt=1/60;
  for(let i=0;i<600;i++)p.step(s,{on:true,mode:'D',a:1,b:0},dt,group,'measured');
  assert.ok(s.v>9 && s.rpm>1000 && s.torque>0 && s.gear>0);
  const firstBrakeAt=s.elapsed;
  for(let i=0;i<600;i++)p.step(s,{on:true,mode:'D',a:0,b:1},dt,group,'measured');
  assert.equal(s.v,0);
  assert.equal(s.gear,0);
  assert.ok(s.lastShift.time>firstBrakeAt && s.lastShift.from>s.lastShift.to);
  assert.equal(s.temp,null);
}
console.log(JSON.stringify({operatingPoints:points.length-1, individualPoints:engines.length-1, holdout:p.validate(), road:p.validateRoad(), shifts},null,2));
