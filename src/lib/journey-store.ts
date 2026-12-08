import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { Pool } from "pg";
let visitPool:Pool|undefined;
function getVisitPool(){
 if(!visitPool){const url=new URL(process.env.NATIVE_FORMS_DATABASE_URL??"");for(const k of ["sslmode","sslcert","sslkey","sslrootcert"])url.searchParams.delete(k);
  const local=process.env.NODE_ENV!=="production" && ["localhost","127.0.0.1"].includes(url.hostname);
  visitPool=new Pool({connectionString:url.toString(),ssl:local?false:{rejectUnauthorized:true},max:1,connectionTimeoutMillis:800,idleTimeoutMillis:1000,statement_timeout:1000,allowExitOnIdle:true});
  visitPool.on("error",()=>console.error("Optional visit store unavailable"));
 }return visitPool;
}
import { ATTRIBUTION_DAYS, cleanTouch } from "./attribution";
export const visitorCookie = "sos_journey";
export const sessionCookie = "sos_journey_session";
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
export function journeyEnabled() { return (process.env.NODE_ENV !== "production" || (process.env.VERCEL === "1" && process.env.VERCEL_ENV === "production" && process.env.NATIVE_JOURNEY_EDGE_READY === "true")) && process.env.NATIVE_JOURNEY_ENABLED === "true" && (process.env.NATIVE_FORMS_RATE_SECRET?.length ?? 0) >= 32 && (process.env.NATIVE_JOURNEY_COOKIE_SECRET?.length ?? 0) >= 32; }
export function signId(id: string, ttl: number, now = Date.now()) {
  return signCapability(id,ttl,now,"journey");
}
export function signWithdrawalProof(id:string,ttl:number,now=Date.now()) {
  return signCapability(id,ttl,now,"withdrawal");
}
function signCapability(id:string,ttl:number,now:number,purpose:string) {
  const current=process.env.NATIVE_JOURNEY_COOKIE_SECRET;
  const secret=current && current.length>=32 ? current : purpose==="withdrawal" ? process.env.NATIVE_JOURNEY_PREVIOUS_COOKIE_SECRET : undefined;
  if(!secret || secret.length<32) throw new Error("JOURNEY_SIGNING_UNAVAILABLE");
  const payload = `${id}.${Math.floor(now / 1000) + ttl}`;
  return `${payload}.${createHmac("sha256", secret).update(purpose+":" + payload).digest("hex")}`;
}
export function readId(value: string | undefined, now = Date.now()): string | undefined {
  return readCapability(value,now,"journey");
}
export function readWithdrawalProof(value:string|undefined,now=Date.now()):string|undefined {
  return readCapability(value,now,"withdrawal");
}
function readCapability(value:string|undefined,now:number,purpose:string):string|undefined {
  // Verification must remain available for withdrawal while capture is disabled.
  if (!value) return;
  const [id, expiry, sig, extra] = value.split(".");
  if (extra || !uuid.test(id ?? "") || !/^\d{10}$/.test(expiry ?? "") || !/^[a-f0-9]{64}$/.test(sig ?? "")) return;
  // Expiry ends permission to collect, not the holder's ability to withdraw it.
  // A withdrawal proof is purpose-bound and cannot authorize collection.
  if ((purpose !== "withdrawal" && Number(expiry) * 1000 <= now) || Number(expiry) * 1000 > now + (ATTRIBUTION_DAYS * 86400 + 60) * 1000) return;
  // Retain the previous signing key for the 90-day cookie lifetime during rotation.
  // Rate-limit key rotation is independent and cannot strand withdrawal.
  for(const secret of [process.env.NATIVE_JOURNEY_COOKIE_SECRET,process.env.NATIVE_JOURNEY_PREVIOUS_COOKIE_SECRET]){
    if(!secret || secret.length<32)continue;
    const expected=createHmac("sha256",secret).update(`${purpose}:${id}.${expiry}`).digest();
    if(timingSafeEqual(expected,Buffer.from(sig,"hex")))return id;
  }
}
// A client creates this random capability only on an explicit Allow click. Its
// one-way identity lets withdrawal tombstone even a first POST still in flight.
export function consentIdentity(token:unknown):string|undefined {
  if(typeof token!=="string" || !/^[a-f0-9]{64}$/.test(token))return;
  const hash=createHash("sha256").update("consent-generation:"+token).digest("hex");
  return `${hash.slice(0,8)}-${hash.slice(8,12)}-4${hash.slice(13,16)}-8${hash.slice(17,20)}-${hash.slice(20,32)}`;
}
export async function revokeVisit(id:string,ip:string,admitUnknown:()=>Promise<boolean>=async()=>false,admitWithdrawal:()=>Promise<boolean>=async()=>false) {
  // Admission precedes even a lookup: random identities must not consume DB work.
  if(!await admitWithdrawal())throw new Error("WITHDRAWAL_RESERVE_LIMIT");
  const pool=getVisitPool();
  const existing=await pool.query("UPDATE native_journey_visitors SET revoked_at=COALESCE(revoked_at,now()),updated_at=now() WHERE id=$1 RETURNING id",[id]);
  if(existing.rowCount)return;
  if(!await admitUnknown())throw new Error("WITHDRAWAL_ADMISSION_LIMIT");
  // Unknown generations need a tombstone for the first-request race. Bound new
  // tombstones separately from the reserved withdrawal request budget.
  const bucket=createHmac("sha256",process.env.NATIVE_FORMS_RATE_SECRET!).update("withdrawal:"+ip).digest("hex");
  const rate=await pool.query(`INSERT INTO native_form_rate_limits(bucket,window_start,attempts)
    VALUES($1,date_bin('15 minutes',now(),'2026-01-01'::timestamptz),1)
    ON CONFLICT(bucket,window_start) DO UPDATE SET attempts=native_form_rate_limits.attempts+1 RETURNING attempts`,[bucket]);
  if(rate.rows[0].attempts>90)throw new Error("WITHDRAWAL_LIMIT");
  const touch=JSON.stringify({path:"/",referrer:"",at:new Date().toISOString()});
  await getVisitPool().query(`INSERT INTO native_journey_visitors(id,first_touch,last_touch,revoked_at)
    VALUES($1,$2::jsonb,$2::jsonb,now()) ON CONFLICT(id) DO UPDATE
    SET revoked_at=COALESCE(native_journey_visitors.revoked_at,now()),updated_at=now()`,[id,touch]);
}
export async function recordVisit(visitor: string | undefined, _session: string | undefined, input: unknown, ip: string, priorId?:string) {
  const touch = cleanTouch(input);
  const id = visitor ?? randomUUID();
  let sessionId: string;
  const pool = getVisitPool(), client = await pool.connect();
  try {
    const bucket = createHmac("sha256", process.env.NATIVE_FORMS_RATE_SECRET!).update("journey:" + ip).digest("hex");
    const rate = await client.query(`INSERT INTO native_form_rate_limits(bucket, window_start, attempts)
      VALUES($1, date_bin('15 minutes', now(), '2026-01-01'::timestamptz), 1)
      ON CONFLICT(bucket,window_start) DO UPDATE SET attempts=native_form_rate_limits.attempts+1 RETURNING attempts`, [bucket]);
    if (rate.rows[0].attempts > 90) throw new Error("VISIT_LIMIT");
    await client.query("BEGIN");
    // Serialize a visitor across server instances before observing the clock.
    // Otherwise a delayed first save can overwrite a later visit's chronology.
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",["journey:"+id]);
    // Visits and submissions share the database clock for cutoff comparisons.
    const clock=await client.query("SELECT clock_timestamp() AS observed_at");
    touch.at=new Date(clock.rows[0].observed_at).toISOString();
    if (visitor) {
      const previous = await client.query("SELECT revoked_at,first_seen_at FROM native_journey_visitors WHERE id=$1", [visitor]);
      if (previous.rows[0]?.revoked_at) throw new Error("CONSENT_REVOKED");
      if(previous.rows[0] && Date.parse(touch.at)-new Date(previous.rows[0].first_seen_at).getTime()>=ATTRIBUTION_DAYS*86400000)throw new Error("CONSENT_EXPIRED");
      // Only the first save of a new explicit opt-in can supersede its observed
      // predecessor. A stale request for an existing generation cannot revoke
      // a later opt-in. Both changes commit together before the new cookie.
      if(!previous.rowCount && priorId && priorId!==visitor) {
        await client.query("UPDATE native_journey_visitors SET revoked_at=COALESCE(revoked_at,now()),updated_at=now() WHERE id=$1",[priorId]);
      }
    }
    // One active session per browser, including simultaneous cookie-less tabs.
    // A cookie from another visitor cannot supply a session ID. Database activity
    // defines the 30-minute inactivity boundary under this visitor's lock.
    const active=await client.query(`SELECT s.id FROM native_journey_sessions s
      JOIN native_journey_visitors v ON v.id=s.visitor_id
      WHERE v.id=$1 AND v.last_seen_at>$2::timestamptz-interval '30 minutes'
      ORDER BY s.started_at DESC,s.id DESC LIMIT 1`,[id,touch.at]);
    sessionId=active.rows[0]?.id??randomUUID();
    // A fresh explicit opt-in has a different identity. Click references belong to the
    // browser that first observed them; copied URLs cannot backdate another browser.
    const observed: Array<{ name: "gclid"|"gbraid"|"wbraid"; value: string; at: number }> = [];
    for (const name of ["gclid", "gbraid", "wbraid"] as const) {
      if (!touch[name]) continue;
      const digest = createHash("sha256").update(`${name}:${touch[name]}`).digest("hex");
      const row = await client.query(`INSERT INTO native_journey_ad_references(id,visitor_id,first_seen_at) VALUES($1,$2,$3)
        ON CONFLICT(id) DO UPDATE SET first_seen_at=native_journey_ad_references.first_seen_at RETURNING visitor_id,first_seen_at`, [digest,id,touch.at]);
      const at = new Date(row.rows[0].first_seen_at).getTime();
      if (row.rows[0].visitor_id === id && Date.now()-at < ATTRIBUTION_DAYS*86400000) observed.push({name,value:touch[name]!,at});
    }
    // Keep only owned references in raw touch records as well as paid evidence.
    for(const name of ["gclid","gbraid","wbraid"] as const){
      if(!observed.some(reference=>reference.name===name))delete touch[name];
    }
    const newest = observed.sort((a,b)=>b.at-a.at)[0];
    const adTouch = newest ? {...touch, gclid:undefined,gbraid:undefined,wbraid:undefined,
      [newest.name]:newest.value, at:new Date(newest.at).toISOString()} : null;
    const saved = await client.query(`INSERT INTO native_journey_visitors(id,first_touch,last_touch,ad_touch,first_seen_at,last_seen_at)
      VALUES($1,$2::jsonb,$2::jsonb,$3::jsonb,$4,$4)
      ON CONFLICT(id) DO UPDATE SET last_touch=EXCLUDED.last_touch,
        ad_touch=CASE WHEN native_journey_visitors.ad_touch IS NULL OR (EXCLUDED.ad_touch->>'at')::timestamptz>(native_journey_visitors.ad_touch->>'at')::timestamptz THEN COALESCE(EXCLUDED.ad_touch,native_journey_visitors.ad_touch) ELSE native_journey_visitors.ad_touch END,last_seen_at=EXCLUDED.first_seen_at,updated_at=now()
      WHERE native_journey_visitors.revoked_at IS NULL AND native_journey_visitors.first_seen_at > EXCLUDED.first_seen_at - interval '90 days' RETURNING id,first_seen_at`,[id,JSON.stringify(touch),adTouch?JSON.stringify(adTouch):null,touch.at]);
    if (!saved.rowCount) throw new Error("CONSENT_REVOKED");
    await client.query(`INSERT INTO native_journey_sessions(id,visitor_id,started_at) VALUES($1,$2,$3) ON CONFLICT(id) DO NOTHING`,[sessionId,id,touch.at]);
    await client.query("COMMIT"); return { id, sessionId, remainingSeconds:Math.max(1,Math.floor((new Date(saved.rows[0].first_seen_at).getTime()+ATTRIBUTION_DAYS*86400000-Date.parse(touch.at))/1000)) };
  } catch(error) { await client.query("ROLLBACK").catch(()=>undefined); throw error; }
  finally { client.release(); }
}
