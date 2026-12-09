import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanTouch } from '../src/lib/attribution';
import { readId, signId, readWithdrawalProof, signWithdrawalProof } from '../src/lib/journey-store';
test('only allowed campaign data survives; URLs cannot carry arbitrary form answers',()=>{
 const t=cleanTouch({path:'/mba/?email=private@example.com',referrer:'https://ref.example/path?email=private@example.com',gclid:'opaque_123',utm_source:'Google',utm_term:'private@example.com',email:'private@example.com',at:'2099-01-01'},new Date('2026-12-08T12:00:00Z'));
 assert.equal(t.path,'/');assert.equal(t.referrer,'ref.example');assert.equal(t.gclid,'opaque_123');assert.equal(t.at,'2026-12-08T12:00:00.000Z');assert.ok(!JSON.stringify(t).includes('private'));});
test('visitor IDs reject tampering, expiry, malformed tokens while withdrawal works during disabled capture',()=>{
 process.env.NATIVE_FORMS_RATE_SECRET='x'.repeat(64);process.env.NATIVE_JOURNEY_COOKIE_SECRET='k'.repeat(64);process.env.NATIVE_JOURNEY_ENABLED='true';
 const now=Date.parse('2026-12-08T12:00:00Z'),id='bf02e770-867a-449f-99d1-c69869b14268',token=signId(id,90*86400,now);
 assert.equal(readId(token,now),id);assert.equal(readId(token+'0',now),undefined);assert.equal(readId(token,now+91*86400000),undefined);assert.equal(readId('bad',now),undefined);
 process.env.NATIVE_JOURNEY_ENABLED='false';assert.equal(readId(token,now),id);
});
test('cookie verification survives rate-key rotation and an explicitly retained previous signing key',()=>{
 const now=Date.parse('2026-12-08T12:00:00Z'),id='bf02e770-867a-449f-99d1-c69869b14268';
 process.env.NATIVE_JOURNEY_COOKIE_SECRET='a'.repeat(64);delete process.env.NATIVE_JOURNEY_PREVIOUS_COOKIE_SECRET;
 const token=signId(id,90*86400,now);
 process.env.NATIVE_FORMS_RATE_SECRET='rotated_rate_key'.repeat(4);assert.equal(readId(token,now),id);
 process.env.NATIVE_JOURNEY_COOKIE_SECRET='b'.repeat(64);process.env.NATIVE_JOURNEY_PREVIOUS_COOKIE_SECRET='a'.repeat(64);
 assert.equal(readId(token,now),id);assert.equal(readId(token,now+91*86400000),undefined);
 delete process.env.NATIVE_JOURNEY_PREVIOUS_COOKIE_SECRET;assert.equal(readId(token,now),undefined);
});

test('withdrawal proofs cannot authenticate collection cookies and cookies cannot authorize proof-only revocation',()=>{
 process.env.NATIVE_JOURNEY_COOKIE_SECRET='w'.repeat(64);
 const now=Date.parse('2026-12-08T12:00:00Z'),id='bf02e770-867a-449f-99d1-c69869b14268';
 const proof=signWithdrawalProof(id,86400,now),cookie=signId(id,86400,now);
 assert.equal(readWithdrawalProof(proof,now),id);assert.equal(readId(proof,now),undefined);
 assert.equal(readWithdrawalProof(cookie,now),undefined);assert.equal(readWithdrawalProof(proof,now+86400001),id,'Expired proof still permits withdrawal, never collection');
});
