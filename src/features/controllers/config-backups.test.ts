import assert from "node:assert/strict";
import { test } from "node:test";
import { BACKUP_LIMIT, readBackups, saveBackup } from "./config-backups.ts";
function storage() {
  const data = new Map<string,string>();
  return {getItem:(key:string)=>data.get(key)??null,setItem:(key:string,value:string)=>{data.set(key,value);}};
}
test("automatic backups preserve bytes and separate transport sizes",()=>{
  const store=storage(),raw=new Uint8Array(1652);raw[4]=123;
  saveBackup(store,"receiver",104,raw);raw[4]=0;
  assert.equal(readBackups(store,"receiver")[0].bytes[4],123);
  saveBackup(store,"wired",111,new Uint8Array(1940));
  assert.equal(readBackups(store,"wired")[0].bytes.length,1940);
});
test("backup history is bounded and identical snapshots are deduplicated",()=>{
  const store=storage(),raw=new Uint8Array(1652);
  for(let i=0;i<BACKUP_LIMIT+2;i++){raw[0]=i;saveBackup(store,"receiver",104,raw);}
  saveBackup(store,"receiver",104,raw);
  const history=readBackups(store,"receiver");
  assert.equal(history.length,BACKUP_LIMIT);
  assert.equal(history[0].bytes[0],BACKUP_LIMIT+1);
  assert.equal(history[BACKUP_LIMIT-1].bytes[0],2);
});
test("failed storage writes propagate before hardware write",()=>{
  const store={getItem:()=>null,setItem:()=>{throw Error("quota");}};
  assert.throws(()=>saveBackup(store,"receiver",104,new Uint8Array(1652)),/quota/);
  assert.throws(()=>saveBackup({getItem:()=>null,setItem:()=>{}},"receiver",104,new Uint8Array(1652)),/verified/);
});
