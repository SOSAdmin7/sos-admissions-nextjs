import { checkRateLimit } from "@vercel/firewall";
// All optional writes execute in iad1 and share one pre-database budget. A
// provider failure pauses this optional collection, never the intake endpoint.
export async function visitBudgetAllows(request:Request,check=checkRateLimit){
  if(process.env.NODE_ENV!=="production")return true;
  if(process.env.VERCEL!=="1" || process.env.VERCEL_ENV!=="production" || process.env.VERCEL_REGION!=="iad1" || process.env.NATIVE_JOURNEY_EDGE_READY!=="true")return false;
  try{
    const result=await check("sos-journey-global",{request,rateLimitKey:"all-optional-visits",timeout:1000});
    return !result.rateLimited && !result.error;
  }
  catch{return false;}
}
