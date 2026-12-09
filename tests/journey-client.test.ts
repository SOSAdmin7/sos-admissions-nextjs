import test from 'node:test';
import assert from 'node:assert/strict';
import { setJourneyPending,awaitJourneyAttribution } from '../src/lib/journey-client';
test('intake waits for the pending visit response and continues after tracking failure',async()=>{
 let resolve!:()=>void;const pending=new Promise<void>(r=>{resolve=r});setJourneyPending(pending);let intake=false;
 const wait=awaitJourneyAttribution().then(()=>{intake=true});await new Promise(r=>setTimeout(r,10));assert.equal(intake,false);resolve();await wait;assert.equal(intake,true);
 setJourneyPending(Promise.reject(new Error('optional tracking unavailable')));await assert.doesNotReject(awaitJourneyAttribution());
});

test('declined permission skips unresolved optional tracking',async()=>{
 setJourneyPending(new Promise(()=>{}));
 const result=await Promise.race([awaitJourneyAttribution(false).then(()=>true),new Promise<boolean>(resolve=>setTimeout(()=>resolve(false),50))]);
 assert.equal(result,true);setJourneyPending(Promise.resolve());
});
