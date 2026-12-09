import assert from "node:assert/strict";
import { test } from "node:test";
import { formatRangePercent, parseRangePercent } from "./range-percent.ts";
test("all stick and trigger steps round-trip exactly", () => {
  for (const max of [128,255]) for (let raw=0; raw<=max;raw++)
    assert.equal(parseRangePercent(formatRangePercent(raw,max),max),raw);
});
test("typed percentages quantize to nearest available step",()=>{
  assert.equal(parseRangePercent("5%",128),6);
  assert.equal(formatRangePercent(6,128),"4.69%");
  assert.equal(parseRangePercent("5,0",255),13);
  assert.equal(formatRangePercent(13,255),"5.1%");
});
test("invalid percentages are rejected",()=>{
  for(const value of ["","%","-1","101","NaN","Infinity","5foo","0x20","1e1"])
    assert.equal(parseRangePercent(value,128),null);
  assert.equal(parseRangePercent(" 0 % ",128),0);
  assert.equal(parseRangePercent("100%",255),255);
});
