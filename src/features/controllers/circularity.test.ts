import assert from "node:assert/strict";
import { test } from "node:test";
import { CIRCULARITY_SECTORS, newCircularity, recordCircularity, circularityStats, normalizeDiagnosticAxis } from "./circularity.ts";
function circle(radius:number) {
  const bins=newCircularity();
  for(let i=0;i<CIRCULARITY_SECTORS;i++){
    const a=(i+.5)*2*Math.PI/CIRCULARITY_SECTORS;
    recordCircularity(bins,radius*Math.cos(a),radius*Math.sin(a));
  }
  return bins;
}
test("ideal circle and undersized circle",()=>{
  assert.ok(circularityStats(circle(1)).errorPercent!<1e-10);
  assert.ok(Math.abs(circularityStats(circle(.8)).errorPercent!-20)<1e-10);
});
test("partial sweep cannot report a misleading score",()=>{
  const bins=newCircularity();
  recordCircularity(bins,0,0); recordCircularity(bins,NaN,0);
  assert.equal(circularityStats(bins).covered,0);
  recordCircularity(bins,.5,0); recordCircularity(bins,1,0);
  assert.equal(circularityStats(bins).covered,1);
  assert.equal(bins[0],1);
  assert.equal(circularityStats(bins).errorPercent,null);
});
test("square edge retains overshoot instead of clamping the radius",()=>{
  const bins=newCircularity();
  for(let i=0;i<CIRCULARITY_SECTORS;i++){
    const a=(i+.5)*2*Math.PI/CIRCULARITY_SECTORS,x=Math.cos(a),y=Math.sin(a),s=Math.max(Math.abs(x),Math.abs(y));
    recordCircularity(bins,x/s,y/s);
  }
  assert.ok(circularityStats(bins).errorPercent!>10);
});

test("diagnostic normalization preserves endpoints and centered symmetry",()=>{
  assert.equal(normalizeDiagnosticAxis(0),-1);
  assert.equal(normalizeDiagnosticAxis(255),1);
  assert.equal(normalizeDiagnosticAxis(127),-normalizeDiagnosticAxis(128));
  assert.ok(Number.isNaN(normalizeDiagnosticAxis(256)));
  assert.ok(Number.isNaN(normalizeDiagnosticAxis(1.5)));
});

test("overshoot and undershoot decompose raw error",()=>{
  const bins=Array.from({length:CIRCULARITY_SECTORS},(_,i)=>i%2===0?1.2:.8);
  const stats=circularityStats(bins);
  assert.ok(Math.abs(stats.overshootPercent!-10)<1e-10);
  assert.ok(Math.abs(stats.undershootPercent!-10)<1e-10);
  assert.ok(Math.abs(stats.errorPercent!-20)<1e-10);
  assert.ok(Math.abs(stats.clampedErrorPercent!-10)<1e-10);
  assert.ok(Math.abs(stats.normalizedErrorPercent!-20)<1e-10);
});
test("uniform gain is removed by normalization, not undershoot clamping",()=>{
  for(const radius of [.8,1,1.1]){
    const stats=circularityStats(Array<number>(CIRCULARITY_SECTORS).fill(radius));
    assert.ok(stats.normalizedErrorPercent!<1e-10);
    assert.ok(Math.abs(stats.clampedErrorPercent!-Math.max(0,1-radius)*100)<1e-10);
  }
});
test("normalization preserves square distortion and incomplete scores remain absent",()=>{
  const square=Array.from({length:CIRCULARITY_SECTORS},(_,i)=>{
    const a=(i+.5)*2*Math.PI/CIRCULARITY_SECTORS;
    return 1/Math.max(Math.abs(Math.cos(a)),Math.abs(Math.sin(a)));
  });
  const stats=circularityStats(square);
  assert.equal(stats.clampedErrorPercent,0);
  assert.ok(stats.normalizedErrorPercent!>5);
  square[0]=-1;
  const partial=circularityStats(square);
  for(const key of ["errorPercent","overshootPercent","undershootPercent","clampedErrorPercent","normalizedErrorPercent"] as const)
    assert.equal(partial[key],null);
});
