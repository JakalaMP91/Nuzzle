import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { commandStatus, detachCommand, executeCommand, reconcileCommand, acknowledgeCommand } from './dashboard-command-coordinator.ts';
const data=new Map();let held=false;
Object.defineProperty(globalThis,'window',{value:new EventTarget(),configurable:true});
Object.defineProperty(globalThis,'localStorage',{value:{getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value),removeItem:key=>data.delete(key)},configurable:true});
Object.defineProperty(globalThis,'navigator',{value:{locks:{async request(_name,_options,fn){if(held)return fn(null);held=true;try{return await fn({});}finally{held=false;}}}},configurable:true});
beforeEach(()=>{data.clear();held=false;});

test('detached command stays locked until it settles and explicit reconciliation succeeds', async()=>{
 let finish;const pending=executeCommand('first',()=>new Promise(resolve=>{finish=resolve;}),'light.synthetic');
 assert.equal(commandStatus(),'pending');detachCommand('first');
 await assert.rejects(reconcileCommand(async()=>true));assert.equal(commandStatus(),'pending');
 finish('ok');assert.equal(await pending,'ok');assert.equal(commandStatus(),'uncertain');
 await assert.rejects(reconcileCommand(async()=>{throw new Error('offline')}));assert.equal(commandStatus(),'uncertain');
 const snapshot=await reconcileCommand(async()=>'fresh');assert.equal(snapshot.result,'fresh');assert.equal(snapshot.token,'first');assert.equal(snapshot.entity,'light.synthetic');assert.equal(commandStatus(),'uncertain');
 await assert.rejects(acknowledgeCommand('another'));assert.equal(commandStatus(),'uncertain');
 await acknowledgeCommand(snapshot.token);assert.equal(commandStatus(),'idle');
});
test('an old completion never clears a newer command record',async()=>{
 let finish;const pending=executeCommand('old',()=>new Promise(resolve=>{finish=resolve;}));
 localStorage.setItem('nuzzle-dashboard-command-v1',JSON.stringify({token:'new',detached:false,state:'pending'}));
 finish('ok');await pending;assert.equal(JSON.parse(localStorage.getItem('nuzzle-dashboard-command-v1')).token,'new');
});
test('a stale review cannot acknowledge a new command and legacy records remain readable',async()=>{
 localStorage.setItem('nuzzle-dashboard-command-v1',JSON.stringify({token:'old',detached:true,state:'uncertain'}));
 const snapshot=await reconcileCommand(async()=>'fresh');assert.equal(snapshot.entity,null);assert.equal(commandStatus(),'uncertain');
 localStorage.setItem('nuzzle-dashboard-command-v1',JSON.stringify({token:'new',detached:false,state:'pending',entity:'light.synthetic'}));
 await assert.rejects(acknowledgeCommand(snapshot.token));assert.equal(commandStatus(),'pending');
});
