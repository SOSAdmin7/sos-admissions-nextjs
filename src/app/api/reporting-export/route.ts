import { createHash, timingSafeEqual } from "node:crypto";
import { NextRequest } from "next/server";
import { getReportingExportPool } from "@/lib/reporting-export-store";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store","X-Robots-Tag":"noindex, nofollow"};
export async function GET(request:NextRequest){
  const secret=process.env.NATIVE_REPORTING_EXPORT_SECRET;
  const supplied=request.headers.get("authorization")??"";
  if(!secret || secret.length<32 || !timingSafeEqual(createHash("sha256").update(supplied).digest(),createHash("sha256").update(`Bearer ${secret}`).digest()))return Response.json({error:"Unauthorized"},{status:401,headers});
  const kind=request.nextUrl.searchParams.get("kind");
  const id=request.nextUrl.searchParams.get("id");
  const validUuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
  const after=request.nextUrl.searchParams.get("after")??"00000000-0000-0000-0000-000000000000";
  if(!["visitors","submissions"].includes(kind??"") || !validUuid.test(after) || (id!==null && (!validUuid.test(id) || kind!=="submissions" || request.nextUrl.searchParams.has("after"))))return Response.json({error:"Invalid cursor"},{status:400,headers});
  try{
    const rows=kind==="visitors" ? (await getReportingExportPool().query(`SELECT v.id,v.first_touch,v.last_touch,v.ad_touch,v.first_seen_at,v.last_seen_at,v.revoked_at,
      (SELECT count(*)::int FROM native_journey_sessions s WHERE s.visitor_id=v.id) AS sessions
      FROM native_journey_visitors v WHERE v.id>$1::uuid
      AND (EXISTS(SELECT 1 FROM native_journey_sessions s WHERE s.visitor_id=v.id)
        OR EXISTS(SELECT 1 FROM native_form_attribution a WHERE a.visitor_id=v.id))
      ORDER BY v.id LIMIT 100`,[after])).rows
      : (await getReportingExportPool().query(`SELECT s.id,s.kind,s.created_at,s.measurement_consent,s.fields->>'Field4' AS email,
      s.fields->>'Field323' AS name,CASE WHEN s.kind='ordering' THEN s.fields->>'Field326' ELSE s.fields->>'Field8' END AS phone,
      a.visitor_id,a.snapshot,v.revoked_at FROM native_form_submissions s
      LEFT JOIN native_form_attribution a ON a.submission_id=s.id LEFT JOIN native_journey_visitors v ON v.id=a.visitor_id
      WHERE s.id>$1::uuid AND ($2::uuid IS NULL OR s.id=$2::uuid) ORDER BY s.id LIMIT 100`,[after,id])).rows;
    return Response.json({version:1,kind,rows,next:rows.length===100?rows[rows.length-1].id:null,observedAt:new Date().toISOString()},{headers});
  }catch{return Response.json({error:"Export unavailable"},{status:503,headers});}
}
