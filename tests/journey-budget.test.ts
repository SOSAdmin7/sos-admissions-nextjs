import test from 'node:test';
import assert from 'node:assert/strict';
import { visitBudgetAllows, withdrawalBudgetAllows } from '../src/lib/journey-budget';
import { journeyEnabled, revokeVisit } from '../src/lib/journey-store';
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

test('withdrawal admission rejects known and unknown identities before any database call',async()=>{
 const { Pool }=await import('pg');let queries=0;
 const original=Pool.prototype.query;
 Pool.prototype.query=function(){queries++;throw new Error('Database must not be used')} as any;
 try{
  for(const id of ['bf02e770-867a-449f-99d1-c69869b14268','b002e770-867a-449f-99d1-c69869b14268'])
   await assert.rejects(()=>revokeVisit(id,'192.0.2.1',async()=>true,async()=>false),/WITHDRAWAL_RESERVE_LIMIT/);
  assert.equal(queries,0);
 }finally{Pool.prototype.query=original}
});

test('withdrawal reserve is independent of collection budget',async()=>{
 const previous={...process.env};
 try{
  Object.assign(process.env,{NODE_ENV:'production',VERCEL:'1',VERCEL_ENV:'production',VERCEL_REGION:'iad1',NATIVE_JOURNEY_EDGE_READY:'true'});
  const request=new Request('https://sosadmissions.com/api/journey/');
  const checker=async(id:string)=>({rateLimited:id==='sos-journey-global'});
  assert.equal(await visitBudgetAllows(request,checker as any),false);
  assert.equal(await withdrawalBudgetAllows(request,checker as any),true);
  assert.equal(await withdrawalBudgetAllows(request,async()=>({rateLimited:true}) as any),false);
 }finally{for(const key of Object.keys(process.env))if(!(key in previous))delete process.env[key];Object.assign(process.env,previous)}
});
