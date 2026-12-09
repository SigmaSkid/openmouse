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
