// Shared by the optional visit recorder and native intake; never blocks intake indefinitely.
let pending:Promise<unknown>=Promise.resolve();
export function setJourneyPending(value:Promise<unknown>){pending=value.catch(()=>undefined);}
export async function awaitJourneyAttribution(hasConsent=true){
 if(!hasConsent)return;
 let timer:ReturnType<typeof setTimeout>|undefined;
 try{await Promise.race([pending,new Promise(resolve=>{timer=setTimeout(resolve,5500);})]);}
 finally{if(timer)clearTimeout(timer);}
}
