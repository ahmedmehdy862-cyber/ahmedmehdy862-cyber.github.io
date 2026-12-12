'use strict';
const assert=require('node:assert/strict');const {generateKeyPairSync}=require('node:crypto');
const slot=require.resolve('../api/_lib/store');require.cache[slot]={id:slot,loaded:true,exports:{kv:{getJson:async()=>null,setJson:async()=>{}}}};
const m=require('../api/_lib/dashboard-metrics');
const connect=(q)=>new Response(JSON.stringify(q),{status:200,headers:{'content-type':'application/json'}});
(async()=>{
 assert.deepEqual(await m.traffic(),{connected:false,reason:'missing'});assert.deepEqual(await m.search(),{connected:false,reason:'missing'});
 process.env.VERCEL_ANALYTICS_TOKEN='fixture-api-token';process.env.VERCEL_ANALYTICS_PROJECT_ID='fixture-project';
 global.fetch=async (x,i)=>{const u=new URL(x);assert.equal(u.hostname,'api.vercel.com');assert.equal(i.headers.Authorization,'Bearer fixture-api-token');return u.pathname.endsWith('/count')?connect({data:{pageviews:7,visitors:3}}):connect({data:[{requestPath:'/en',pageviews:2},{requestPath:'/',pageviews:5}]});};
 assert.deepEqual(await m.traffic(),{connected:true,pageviews:7,visitors:3,pages:[{path:'/',pageviews:5},{path:'/en',pageviews:2}]});
 global.fetch=async()=>new Response('',{status:401});assert.deepEqual(await m.traffic(),{connected:false,reason:'unavailable'});
 process.env.GSC_SITE_URL='https://example.com/';process.env.GSC_SERVICE_ACCOUNT_JSON=JSON.stringify({type:'service_account',client_email:'fixture@test.iam.gserviceaccount.com',private_key:generateKeyPairSync('rsa',{modulusLength:2048}).privateKey.export({format:'pem',type:'pkcs8'})});
 global.fetch=async (x,i)=>{const u=new URL(x);if(u.hostname==='oauth2.googleapis.com'){const payload=JSON.parse(Buffer.from(i.body.get('assertion').split('.')[1],'base64url'));assert.equal(payload.scope,'https://www.googleapis.com/auth/webmasters.readonly');return connect({access_token:'test'});}assert.equal(i.headers.Authorization,'Bearer test');assert.equal(JSON.parse(i.body).dataState,'final');assert(u.pathname.includes('https%3A%2F%2Fexample.com%2F'));return connect({rows:[{clicks:5,impressions:20,ctr:.25,position:9.1}]});};
 const s=await m.search();assert(s.connected&&s.clicks===5&&s.impressions===20&&s.ctr===.25&&s.position===9.1);
 console.log('Traffic data, missing/error states and read-only Google request passed.');
})().catch(e=>{console.error(e.message);process.exitCode=1});
