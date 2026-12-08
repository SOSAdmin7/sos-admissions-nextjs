import { isIP } from "node:net";
import { NextRequest, NextResponse } from "next/server";
import { visitBudgetAllows, withdrawalBudgetAllows } from "@/lib/journey-budget";
import { checkOrigin } from "@/lib/native-forms/validation";
import { consentIdentity, revokeVisit, journeyEnabled, readId, readWithdrawalProof, signWithdrawalProof, recordVisit, signId, visitorCookie, sessionCookie } from "@/lib/journey-store";
export const runtime = "nodejs";
export const preferredRegion = "iad1";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };
export async function GET(request:NextRequest) {
  // Runtime capture switch and a purpose-bound proof for this browser only.
  const cookie=request.cookies.get(visitorCookie)?.value;
  const id=readId(cookie);
  const ttl=cookie?Number(cookie.split(".")[1])-Math.floor(Date.now()/1000):0;
  return NextResponse.json({enabled:journeyEnabled(),hasIdentity:!!id,withdrawalProof:id?signWithdrawalProof(id,ttl):null},{headers});
}
export async function POST(request: NextRequest) {
  if (!journeyEnabled()) return NextResponse.json({ enabled:false }, {status:503,headers});
  try {
    checkOrigin(request,process.env.NATIVE_FORMS_ORIGIN!);
    if(!await visitBudgetAllows(request))return NextResponse.json({saved:false},{status:429,headers});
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
    const priorId=readWithdrawalProof(typeof input.previousProof==="string"?input.previousProof:undefined);
    const visit=await recordVisit(visitor,session,input,ip,priorId);
    const response=NextResponse.json({saved:true},{headers});
    const options={httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"lax" as const,path:"/"};
    if(visit.id!==cookieVisitor) response.cookies.set(visitorCookie,signId(visit.id,visit.remainingSeconds),{...options,maxAge:visit.remainingSeconds});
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
    const proof=request.headers.get("x-sos-withdrawal-proof");
    const tokenId=token?consentIdentity(token):undefined;
    const proofId=proof?readWithdrawalProof(proof):undefined;
    // One obsolete capability must not block a valid, explicitly named target.
    // Never substitute the cookie that happens to arrive with this request.
    if((token || proof) && !tokenId && !proofId)throw new Error("INVALID_WITHDRAWAL_CAPABILITY");
    const ip=process.env.VERCEL === "1" ? request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() : "127.0.0.1";
    if(!ip || !isIP(ip) || (process.env.NODE_ENV==="production" && process.env.VERCEL!=="1"))throw new Error();
    for(const id of new Set([proofId,tokenId].filter((value):value is string=>!!value))) {
      await revokeVisit(id,ip,()=>visitBudgetAllows(request),()=>withdrawalBudgetAllows(request));
    }
    const response=NextResponse.json({saved:true},{headers});
    // Never target or clear whichever cookie happens to arrive later. The
    // explicit generation/proof identifies the identity observed at withdrawal.
    return response;
  } catch { return NextResponse.json({saved:false},{status:503,headers}); }
}
