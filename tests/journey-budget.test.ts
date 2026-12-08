import test from 'node:test';
import assert from 'node:assert/strict';
import { visitBudgetAllows } from '../src/lib/journey-budget';
import { journeyEnabled } from '../src/lib/journey-store';
test('optional visit budget rejects before database work and fails closed',async()=>{
 const previous={...process.env};
 try{
  Object.assign(process.env,{NODE_ENV:'production',VERCEL:'1',VERCEL_ENV:'production',VERCEL_REGION:'iad1',NATIVE_JOURNEY_EDGE_READY:'true',NATIVE_JOURNEY_ENABLED:'true',NATIVE_FORMS_RATE_SECRET:'r'.repeat(40),NATIVE_JOURNEY_COOKIE_SECRET:'s'.repeat(40)});
  const request=new Request('https://sosadmissions.com/api/journey/');let called=0;
  const check=async(id:string,options:any)=>{called++;assert.equal(id,'sos-journey-global');assert.equal(options.rateLimitKey,'all-optional-visits');return {rateLimited:true}};
  assert.equal(await visitBudgetAllows(request,check as any),false);assert.equal(called,1);
  assert.equal(await visitBudgetAllows(request,async()=>{throw Error('outage')}),false);
  assert.equal(await visitBudgetAllows(request,async()=>({rateLimited:false}) as any),true);
  assert.equal(await visitBudgetAllows(request,async()=>({rateLimited:false,error:'not-found'}) as any),false);
  process.env.VERCEL_REGION='sfo1';assert.equal(await visitBudgetAllows(request,check as any),false);assert.equal(called,1);
  process.env.VERCEL_ENV='preview';assert.equal(journeyEnabled(),false);
  process.env.VERCEL_ENV='production';process.env.NATIVE_JOURNEY_EDGE_READY='false';assert.equal(journeyEnabled(),false);
 }finally{for(const key of Object.keys(process.env))if(!(key in previous))delete process.env[key];Object.assign(process.env,previous);}
});
