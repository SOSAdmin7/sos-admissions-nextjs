import { isIP } from "node:net";
import { NextRequest, NextResponse } from "next/server";
import { ATTRIBUTION_DAYS } from "@/lib/attribution";
import { checkOrigin } from "@/lib/native-forms/validation";
import { consentIdentity, revokeVisit, journeyEnabled, readId, recordVisit, signId, visitorCookie, sessionCookie } from "@/lib/journey-store";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };
export async function GET(request:NextRequest) {
  // Public boolean only; dynamic so a static-page build never owns the capture switch.
  return NextResponse.json({enabled:journeyEnabled(),hasIdentity:Boolean(readId(request?.cookies.get(visitorCookie)?.value))},{headers});
}
export async function POST(request: NextRequest) {
  if (!journeyEnabled()) return NextResponse.json({ enabled:false }, {status:503,headers});
  try {
    checkOrigin(request,process.env.NATIVE_FORMS_ORIGIN!);
    // Bound the streamed body, not merely a caller-supplied content-length header.
    const reader=request.body?.getReader(); if(!reader) throw new Error();
    const chunks:Uint8Array[]=[]; let size=0;
    try { for(;;) { const {done,value}=await reader.read(); if(done)break; size+=value.length; if(size>4096){await reader.cancel();throw new Error();} chunks.push(value); } } finally {reader.releaseLock();}
    const input=JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if(input.consent!==true) throw new Error();
    const ip=process.env.VERCEL === "1" ? request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() : "127.0.0.1";
    if(!ip || !isIP(ip) || (process.env.NODE_ENV==="production" && process.env.VERCEL!=="1")) throw new Error();
    const visitor=consentIdentity(input.consentToken);
    if(!visitor)throw new Error("CONSENT_GENERATION_REQUIRED");
    const cookieVisitor=readId(request.cookies.get(visitorCookie)?.value);
    const session=visitor===cookieVisitor ? readId(request.cookies.get(sessionCookie)?.value) : undefined;
    const visit=await recordVisit(visitor,session,input,ip);
    const response=NextResponse.json({saved:true},{headers});
    const options={httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"lax" as const,path:"/"};
    if(visit.id!==cookieVisitor) response.cookies.set(visitorCookie,signId(visit.id,ATTRIBUTION_DAYS*86400),{...options,maxAge:ATTRIBUTION_DAYS*86400});
    response.cookies.set(sessionCookie,signId(visit.sessionId,1800),{...options,maxAge:1800});
    return response;
  } catch { return NextResponse.json({saved:false},{status:400,headers}); }
}
export async function DELETE(request:NextRequest) {
  try {
    checkOrigin(request,process.env.NATIVE_FORMS_ORIGIN!);
    // The capability is bounded and never logged. An old withdrawal must not
    // revoke a later explicit opt-in merely because its cookie has arrived.
    const token=request.headers.get("x-sos-consent-generation");
    const id=token ? consentIdentity(token) : readId(request.cookies.get(visitorCookie)?.value);
    if(token && !id)throw new Error("INVALID_CONSENT_GENERATION");
    const ip=process.env.VERCEL === "1" ? request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() : "127.0.0.1";
    if(!ip || !isIP(ip) || (process.env.NODE_ENV==="production" && process.env.VERCEL!=="1"))throw new Error();
    if(id)await revokeVisit(id,ip);
    const response=NextResponse.json({saved:true},{headers});
    if(!token)for(const name of [visitorCookie,sessionCookie]) response.cookies.set(name,"",{path:"/",maxAge:0,httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"lax"});
    // Token-based withdrawal retains the signed cookie, pointing only to a
    // revoked row. Clearing cookies here could erase a concurrent new opt-in.
    return response;
  } catch { return NextResponse.json({saved:false},{status:503,headers}); }
}
