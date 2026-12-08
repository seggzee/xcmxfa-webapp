// D019 isolated session integration. No credentials in localStorage/sessionStorage.
// All network calls are restricted to the configured backend; no automatic business-call replay.
type SessionResponse = {
  ok?: boolean; accessToken?: string | null; refreshToken?: string | null;
  accessTokenExpiresAt?: string | null; rememberDevice?: boolean; user?: any;
};
type Session = { accessToken:string; refreshToken:string|null; expires:number; remember:boolean; user:any };
let base="", current:Session|null=null, generation=0;
let pending:Promise<boolean>|null=null, logoutPending:Promise<boolean>|null=null;
const listeners=new Set<(s:Session|null)=>void>();
const marker="xcmxfa:d019:logout-suppressed";
const legacyKey="xcmxfa:refreshToken";
const bus=typeof BroadcastChannel!=="undefined"?new BroadcastChannel("xcmxfa:d019:session"):null;
function sameUser(a:any,b:any){return !!a&&!!b&&String(a.id)===String(b.id)&&String(a.username)===String(b.username);}
if(typeof window!=="undefined"){
  window.addEventListener("storage",e=>{if(e.key===marker&&e.newValue==="1"){++generation;publish(null);}});
  if(bus)bus.onmessage=e=>{
    const m=e.data;
    if(m?.kind==="logout"||m?.kind==="login"){++generation;publish(null);return;}
    if(m?.kind==="refresh"&&current?.remember&&sameUser(current.user,m.session?.user)&&m.session?.remember&&m.session.refreshToken===null&&typeof m.session.accessToken==="string"&&Number.isFinite(m.session.expires)){
      publish(m.session);
    }
  };
}
function suppress(value:boolean) {
  try {localStorage.removeItem(legacyKey);value?localStorage.setItem(marker,"1"):localStorage.removeItem(marker);}catch{/* fail closed on restore */}
}
function isSuppressed(){try{return localStorage.getItem(marker)==="1";}catch{return true;}}
function publish(s:Session|null){current=s;for(const fn of listeners)fn(s);}
function timestamp(value:string|null|undefined){return Date.parse(String(value||"").replace(" ","T")+"Z");}
function accept(r:SessionResponse,g:number){
  if(g!==generation||!r.ok||!r.accessToken||!r.user||typeof r.rememberDevice!=="boolean")return false;
  const expires=timestamp(r.accessTokenExpiresAt);
  if(!Number.isFinite(expires)||(r.rememberDevice?r.refreshToken!==null:!r.refreshToken))return false;
  publish({accessToken:r.accessToken,refreshToken:r.refreshToken||null,expires,remember:r.rememberDevice,user:r.user});return true;
}
async function exclusive<T>(work:()=>Promise<T>):Promise<T>{
  // Shared cookie rotation must be serialized across tabs as well as within one tab.
  if(!navigator.locks)throw new Error("Secure session coordination unavailable");
  return navigator.locks.request("xcmxfa:d019:session",work);
}
async function call(path:string,body:Record<string,unknown>){
  const res=await fetch(base+path,{method:"POST",credentials:"include",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
  if(!res.ok)throw new Error("Session request failed");
  return res.json();
}
export function configureD019Session(url:string){base=url.replace(/\/+$/,"");}
export function subscribeD019Session(fn:(s:Session|null)=>void){listeners.add(fn);return ()=>{listeners.delete(fn);};}
export function acceptD019Login(r:SessionResponse){
  if(logoutPending)throw new Error("Sign out in progress");
  if(!accept(r,++generation))throw new Error("Invalid session response");
  suppress(false);bus?.postMessage({kind:"login"});
}
export function renewD019(cold=false):Promise<boolean>{
  if(logoutPending||(cold&&isSuppressed())||(!cold&&!current))return Promise.resolve(false);
  if(pending)return pending;
  const g=generation,token=current?.refreshToken;
  pending=exclusive(async()=>{
    if(g!==generation||isSuppressed())return false;
    try {const r=await call("/auth/login/refresh.php",token?{refreshToken:token}:{});
      if(current&&!sameUser(current.user,r.user)){++generation;publish(null);return false;}
      if(!accept(r,g)){if(g===generation)publish(null);return false;}
      if(current?.remember)bus?.postMessage({kind:"refresh",session:current});return true;
    }catch{if(g===generation)publish(null);return false;}
  }).catch(()=>{if(g===generation)publish(null);return false;}).finally(()=>{pending=null;});
  return pending;
}
export function logoutD019():Promise<boolean>{
  if(logoutPending)return logoutPending;
  const token=current?.refreshToken;++generation;publish(null);suppress(true);bus?.postMessage({kind:"logout"});
  logoutPending=(async()=>{try{
    if(pending)await pending;
    return await exclusive(async()=>{const r=await call("/auth/login/logout.php",token?{refreshToken:token}:{});return r?.revoked===true;});
  }catch{return false;}finally{logoutPending=null;}})();
  return logoutPending;
}
export async function d019Headers(url:string,provided:Record<string,string>={}):Promise<Record<string,string>>{
  const target=new URL(url,location.href),backend=new URL(base);
  if(target.origin!==backend.origin||!current)return provided;
  const own=target.pathname.startsWith("/api/")||target.pathname==="/auth/password/change.php";
  if(!own)return provided;
  if(Date.now()>=current.expires-5000&&!await renewD019())throw new Error("Session expired. Please sign in again.");
  if(!current)throw new Error("Session expired");
  return {...provided,Authorization:"Bearer "+current.accessToken};
}
export function d019Credentials(url:string):RequestCredentials {
  return new URL(url,location.href).origin===new URL(base).origin?"include":"same-origin";
}
