import test from 'node:test';
import assert from 'node:assert/strict';
import { handleLightControl } from './home-assistant-control.ts';

const identity = async () => 'user@example.test';
const config = { APP_CONTROL_ORIGIN:'https://app.example', HA_TRUSTED_ORIGIN:'http://ha.internal', HA_ENABLED:'true', HA_URL:'http://ha.internal', HA_TOKEN:'test-token', HA_ALLOWED_ENTITIES:'light.example', HA_CONTROL_LIGHTS:'light.example', HA_CONTROL_USERS:'user@example.test' };
const req = (body, origin = 'https://app.example') => new Request('https://app.example/api/home-assistant/control', {method:'POST', headers:{origin, host:'app.example', 'content-type':'application/json'}, body:JSON.stringify(body)});

test('explicit light command uses VPC and returns subsequently confirmed state', async () => {
 const calls=[];
 const response=await handleLightControl(req({entity_id:'light.example', action:'on', brightness:120}), {...config, HA_VPC:{fetch:async (url, init)=>{calls.push([url,init]); return calls.length === 1 ? Response.json([]) : Response.json({entity_id:'light.example',state:'on',attributes:{brightness:120}});}}}, identity);
 assert.equal(response.status,200); assert.deepEqual(await response.json(),{entity_id:'light.example',state:'on',brightness:120});
 assert.equal(calls[0][0],'http://ha.internal/api/services/light/turn_on'); assert.equal(calls[0][1].method,'POST'); assert.deepEqual(JSON.parse(calls[0][1].body),{entity_id:'light.example',brightness:120}); assert.equal(calls[1][1].method,'GET');
});

test('unauthorized, cross-origin, unconfigured and malformed commands never reach HA', async () => {
 let calls=0; const binding={fetch:async()=>{calls++; throw Error('unexpected');}};
 for (const [request, overrides, who, status] of [
   [req({entity_id:'light.example',action:'on'}),{},async()=>null,401],
   [req({entity_id:'light.example',action:'on'},'https://evil.example'),{},identity,403],
   [req({entity_id:'light.example',action:'on'}),{HA_CONTROL_USERS:'other@example.test'},identity,400],
   [req({entity_id:'light.other',action:'on'}),{},identity,400],
   [req({entity_id:'switch.example',action:'on'}),{HA_CONTROL_LIGHTS:'switch.example'},identity,400],
   [req({entity_id:'light.example',action:'toggle'}),{},identity,400],
   [req({entity_id:'light.example',action:'off',brightness:10}),{},identity,400],
   ...[0,256,1.5,'100',null].map(brightness=>[req({entity_id:'light.example',action:'on',brightness}),{},identity,400]),
   [req({entity_id:'light.example',action:'on',extra:true}),{},identity,400],
   [req({entity_id:'light.example',action:'on'}),{HA_URL:'http://evil.example/path'},identity,503],
   [req({entity_id:'light.example',action:'on'}),{HA_VPC:undefined},identity,503],
 ]) {
   const response=await handleLightControl(request,{...config,HA_VPC:binding,...overrides},who);
   assert.equal(response.status,status); assert.equal(response.headers.get('cache-control'),'no-store');
 }
 assert.equal(calls,0);
});

test('upstream failure and invalid confirmation do not claim success or disclose details', async () => {
 for (const fetch of [async()=>{throw Error('test-token')}, async()=>new Response(null,{status:302,headers:{location:'http://other'}}), async(_url, init)=>init.method==='POST'?Response.json([]):Response.json({entity_id:'light.other',state:'on'})]) {
  const response=await handleLightControl(req({entity_id:'light.example',action:'off'}),{...config,HA_VPC:{fetch}},identity);
  assert.equal(response.status,502); assert.equal((await response.text()).includes('test-token'),false);
 }
});

test('released plugs use the switch service, never brightness, and may confirm late', async () => {
 const plug={HA_ALLOWED_ENTITIES:'light.example,switch.plug,switch.other',HA_CONTROL_LIGHTS:'light.example,switch.plug'}; const urls=[];
 const fetch=async(url,init)=>{urls.push(url); return init.method==='POST'?Response.json([]):Response.json({entity_id:'switch.plug',state:urls.length<4?'off':'on'});};
 assert.deepEqual(await (await handleLightControl(req({entity_id:'switch.plug',action:'on'}),{...config,...plug,HA_VPC:{fetch}},identity)).json(),{entity_id:'switch.plug',state:'on'});
 assert.equal(urls[0],'http://ha.internal/api/services/switch/turn_on'); assert.equal(urls.length,4);
 for(const body of [{entity_id:'switch.plug',action:'on',brightness:10},{entity_id:'switch.other',action:'on'}]) assert.equal((await handleLightControl(req(body),{...config,...plug,HA_VPC:{fetch}},identity)).status,400);
 assert.equal(urls.length,4);
});
