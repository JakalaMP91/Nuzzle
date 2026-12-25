import test from 'node:test';
import assert from 'node:assert/strict';
import { handleLightControl } from './home-assistant-control.ts';
const config = { APP_CONTROL_ORIGIN:'https://app.example', HA_TRUSTED_ORIGIN:'http://ha.internal', HA_ENABLED:'true', HA_URL:'http://ha.internal', HA_TOKEN:'test-token', HA_ALLOWED_ENTITIES:'light.example', HA_CONTROL_LIGHTS:'light.example', HA_CONTROL_USERS:'user@example.test' };
const identity=async()=> 'user@example.test';
const body=JSON.stringify({entity_id:'light.example',action:'on'});
const make=(url='https://app.example/x',origin='https://app.example',host='app.example')=>new Request(url,{method:'POST',headers:{'content-type':'application/json',...(origin === null?{}:{origin}),...(host?{host}:{})},body});
test('requires canonical app and HA origins independently of request-controlled host', async () => {
 let calls=0; const binding={fetch:async()=>{calls++; throw Error()}};
 for(const [request,override] of [
  [make('https://evil.example/x','https://evil.example'),{}], [make('https://evil.example/x','https://app.example'),{}],
  [make(undefined,'null'),{}], [make(undefined,null),{}], [make(undefined,undefined,'evil.example'),{}], [make(undefined,undefined,null),{}],
  [make(),{APP_CONTROL_ORIGIN:undefined}], [make(),{APP_CONTROL_ORIGIN:'https://app.example/path'}],
  [make(),{HA_TRUSTED_ORIGIN:undefined}], [make(),{HA_URL:'http://other.internal'}], [make(),{HA_TRUSTED_ORIGIN:'http://ha.internal/path'}],
 ]) {
  const response=await handleLightControl(request,{...config,HA_VPC:binding,...override},identity);
  assert.ok([403,503].includes(response.status), `unexpected ${response.status}`);
 }
 assert.equal(calls,0);
});
test('unmatched state, missing or different brightness and post-write timeout are unconfirmed', async () => {
 for(const confirmation of [
  {entity_id:'light.example',state:'off',attributes:{brightness:120}}, {entity_id:'light.example',state:'on'},
  {entity_id:'light.example',state:'on',attributes:{brightness:119}}, new Error('timeout test-token'),
 ]) {
  let calls=0;
  const request=new Request('https://app.example/x',{method:'POST',headers:{origin:'https://app.example',host:'app.example','content-type':'application/json'},body:JSON.stringify({entity_id:'light.example',action:'on',brightness:120})});
  const response=await handleLightControl(request,{...config,HA_VPC:{fetch:async()=>{calls++; if(calls===1)return Response.json([]); if(confirmation instanceof Error)throw confirmation; return Response.json(confirmation);}}},identity);
  assert.equal(calls,confirmation instanceof Error?2:5); assert.equal(response.status,502); assert.match((await response.text()),/nicht bestätigt/i);
 }
});
test('malformed lists and oversized streaming body cannot trigger a command', async () => {
 let calls=0; const binding={fetch:async()=>{calls++;throw Error()}};
 for(const override of [
  {HA_CONTROL_USERS:''},{HA_CONTROL_USERS:'user@example.test,'},{HA_CONTROL_USERS:'user@example.test,USER@example.test'},
  {HA_CONTROL_LIGHTS:'light.example,'},{HA_CONTROL_LIGHTS:'light.example,light.example'},
  {HA_ALLOWED_ENTITIES:'light.example,../bad'}, {HA_ALLOWED_ENTITIES:'light.example,light.example'},
 ]) {
  const response=await handleLightControl(make(),{...config,HA_VPC:binding,...override},identity);
  assert.ok(response.status >= 400 && response.status < 500, `unexpected ${response.status}`);
 }
 const stream=new ReadableStream({start(controller){controller.enqueue(new Uint8Array(600));controller.enqueue(new Uint8Array(600));controller.close()}});
 const request=new Request('https://app.example/x',{method:'POST',headers:{origin:'https://app.example',host:'app.example','content-type':'application/json'},body:stream,duplex:'half'});
 assert.equal((await handleLightControl(request,{...config,HA_VPC:binding},identity)).status,400);
 assert.equal(calls,0);
});

test('accepted write followed by actual confirmation timeout is unconfirmed', async () => {
 let calls=0, aborted=false;
 const response=await handleLightControl(make(),{...config,HA_VPC:{fetch:async (_url, init)=>{
  calls++; if(calls===1) return Response.json([]);
  return new Promise((_resolve,reject)=>{const guard=setTimeout(()=>reject(new Error('abort not observed')),6000); init.signal.addEventListener('abort',()=>{aborted=true;clearTimeout(guard);reject(new Error('timeout'));},{once:true});});
 }}},identity);
 assert.equal(calls,2); assert.equal(aborted,true); assert.equal(response.status,502); assert.match(await response.text(),/nicht bestätigt/i);
});

test('only explicitly configured identities are authorized, with case-insensitive email match', async () => {
 for (const [user, allowed] of [['USER@example.test',true],['other@example.test',false]]) {
  let calls=0;
  const response=await handleLightControl(make(),{...config,HA_VPC:{fetch:async (_url,init)=>{calls++;return init.method==='POST'?Response.json([]):Response.json({entity_id:'light.example',state:'on'});}}},async()=>user);
  assert.equal(response.status,allowed ? 200 : 400); assert.equal(calls,allowed ? 2 : 0);
 }
});
