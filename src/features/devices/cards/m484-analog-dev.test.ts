import assert from "node:assert/strict";
import { test } from "node:test";
import { m484AnalogEndpoint } from "./m484-analog-dev.ts";
const token="abcdefghijklmnopqrstuvwxyzABCDEF";
test("analog bench only accepts a loopback WebSocket endpoint and strips the token from the URL",()=>{
  assert.deepEqual(m484AnalogEndpoint("ws://127.0.0.1:8765/stream#"+token),{url:"ws://127.0.0.1:8765/stream",token});
  for(const url of ["https://127.0.0.1:8765/stream","ws://evil.example:8765/stream","ws://127.0.0.1:8765/other","ws://127.0.0.1:8765/stream?token=bad","ws://user@127.0.0.1:8765/stream","ws://127.0.0.1:9999/stream"]){
    assert.throws(()=>m484AnalogEndpoint(url+"#"+token));
  }
  assert.throws(()=>m484AnalogEndpoint("ws://127.0.0.1:8765/stream#short"));
});
