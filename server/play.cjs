// Only the server holds Play Developer API credentials. No purchase tokens in logs.
const crypto=require('node:crypto');
const api='https://androidpublisher.googleapis.com/androidpublisher/v3/applications/com.yakovabrams.kosherlens/purchases/';
const oauth='https://oauth2.googleapis.com/token';
const encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
let cached;
async function authorization(){
  const now=Math.floor(Date.now()/1000);
  if(cached?.expires>now)return cached.token;
  const {client_email:iss,private_key}=JSON.parse(process.env.KL_PLAY_SERVICE_ACCOUNT);
  const data=encode({alg:'RS256',typ:'JWT'})+'.'+encode({iss,aud:oauth,scope:'https://www.googleapis.com/auth/androidpublisher',iat:now,exp:now+3600});
  const assertion=data+'.'+crypto.sign('RSA-SHA256',Buffer.from(data),private_key).toString('base64url');
  const r=await fetch(oauth,{method:'POST',body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion}),signal:AbortSignal.timeout(7000)});
  if(!r.ok)throw Error('Play authentication failed');
  const x=await r.json();
  if(!x.access_token)throw Error('Missing authorization');
  cached={expires:now+x.expires_in-120,token:x.access_token};
  return cached.token;
}
async function google(path,write=false){
  const r=await fetch(api+path,{headers:{Authorization:'Bearer '+await authorization(),'Content-Type':'application/json'},method:write?'POST':'GET',body:write?'{}':undefined,signal:AbortSignal.timeout(7000)});
  if(!write&&(r.status===404||r.status===410))return {};
  if(!r.ok)throw Error('Play unavailable');
  if(!write)return r.json();
}
async function verify({product,token},request=google,now=Date.now()){
  const free={tier:'free'};
  if(!['kl_travel14','kl_pro'].includes(product)||typeof token!=='string'||!/^[a-zA-Z0-9_.:-]{10,4096}$/.test(token))return free;
  const suffix=product+'/tokens/'+encodeURIComponent(token);
  if(product==='kl_travel14'){
    const path='products/'+suffix;
    const r=await request(path);
    if(r.purchaseState!==0||r.consumptionState!==0||r.productId&&r.productId!==product)return free;
    const start=Number(r.purchaseTimeMillis);
    if(!(start>0&&start<=now))return free;
    const until=start+14*86400000;
    // Keep the item owned for restoration on another Android device until it expires.
    if(until<=now){await request(path+':consume',true);return free}
    if(r.acknowledgementState===0)await request(path+':acknowledge',true);
    return {tier:'travel',until};
  }
  const r=await request('subscriptionsv2/tokens/'+encodeURIComponent(token));
  if(!['SUBSCRIPTION_STATE_ACTIVE','SUBSCRIPTION_STATE_CANCELED','SUBSCRIPTION_STATE_IN_GRACE_PERIOD'].includes(r.subscriptionState))return free;
  const item=r.lineItems?.find(x=>x.productId===product&&['monthly','annual'].includes(x.offerDetails?.basePlanId)&&Date.parse(x.expiryTime)>now);
  if(!item)return free;
  if(r.acknowledgementState==='ACKNOWLEDGEMENT_STATE_PENDING')await request('subscriptions/'+suffix+':acknowledge',true);
  return {tier:'pro',until:Date.parse(item.expiryTime),period:item.offerDetails.basePlanId};
}
module.exports={verify};
