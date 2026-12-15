// The iOS native app owns the read-only HealthKit permission. Safari/PWA cannot request it.
type NativeReply = { ok?:boolean; steps?:unknown; code?:string; error?:string };
type NativeAction = "requestPermission" | "readRecentSteps" | "disconnect";
type NativeHandler = { postMessage(request:{action:NativeAction}):Promise<NativeReply> };
type HealthWindow = Window & { webkit?:{messageHandlers?:{forgefitHealth?:NativeHandler}} };

function healthHandler() {
  return typeof window === "undefined" ? undefined : (window as HealthWindow).webkit?.messageHandlers?.forgefitHealth;
}
export function isHealthBridgeAvailable() { return typeof healthHandler()?.postMessage === "function"; }

async function callNative(action:NativeAction,timeoutMs=15000):Promise<NativeReply> {
  const bridge=healthHandler();
  if(!bridge) throw new Error("Apple Health needs the native ForgeFit iPhone app, not Safari.");
  let timer:ReturnType<typeof setTimeout> | undefined;
  try {
    const reply=await Promise.race([
      bridge.postMessage({action}),
      new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new Error("Apple Health did not respond. Open the iPhone app and try again.")),timeoutMs);}),
    ]);
    if(reply?.ok!==true) {
      if(action==="readRecentSteps"&&(reply?.code==="unsupported"||/unknown|unsupported/i.test(reply?.error??""))) throw new Error("Update the ForgeFit iPhone app to use the new Apple Health import.");
      throw new Error(reply?.error||"Apple Health could not complete the request.");
    }
    return reply;
  } finally {if(timer!==undefined)clearTimeout(timer);}
}
export async function requestAppleHealthAccess() { await callNative("requestPermission",120000); }
export async function disconnectAppleHealth() { await callNative("disconnect"); }
export async function fetchRecentAppleHealthSteps(dates:readonly string[]):Promise<Record<string,number>> {
  const raw=(await callNative("readRecentSteps")).steps;
  if(!raw||typeof raw!=="object"||Array.isArray(raw)) throw new Error("Apple Health returned an invalid step response.");
  const values=raw as Record<string,unknown>;
  const accepted:Record<string,number>={};
  for(const date of dates) {
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Object.hasOwn(values,date)) continue;
    const count=values[date];
    if(typeof count==="number"&&Number.isInteger(count)&&count>=0&&count<=100000) accepted[date]=count;
  }
  return accepted;
}
export type StepSource="manual"|"csv"|"healthkit";
export function mergeAppleHealthSteps(current:Record<string,number>, sources:Record<string,StepSource>, imported:Record<string,number>) {
  const steps={...current};
  const stepSources={...sources};
  let updated=0,kept=0;
  for(const [date,count] of Object.entries(imported)) {
    if(Object.hasOwn(current,date)&&sources[date]!=="healthkit"){kept++;continue;}
    steps[date]=count;
    stepSources[date]="healthkit";
    updated++;
  }
  return {steps,stepSources,updated,kept};
}
