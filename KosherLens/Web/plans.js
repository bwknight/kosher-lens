// Only installed apps have a store. The web checker keeps its existing behavior.
globalThis.plans=(()=>{
  const apple=globalThis.webkit?.messageHandlers?.billing, play=globalThis.KLPlay;
  if(!apple&&!play)return null;
  let tier="free",until=0,revision=0,photo=null;
  const limit=10, key="kl-advanced-v1";
  const month=()=>new Date().toISOString().slice(0,7);
  const paid=()=>tier==="pro"&&(!until||until>Date.now())||tier==="travel"&&until>Date.now();
  function read(){
    try {
      const data=JSON.parse(localStorage.getItem(key)||"null");
      return data?.month===month()&&Array.isArray(data.ids)?data.ids:[];
    }catch{return []}
  }
  const label=()=>paid()?tier==="pro"?"Pro":"Travel":"Free · "+Math.max(0,limit-read().length)+" of 10 advanced scans left";
  const header=document.querySelector("#plans");
  function render(){header.hidden=false;header.textContent=label()+" · Plans"}
  function available(id){const ids=read();return paid()||ids.length<limit||ids.includes(id)}
  function use(id){
    if(!id||paid())return true;
    const ids=read();
    if(ids.includes(id))return true;
    if(ids.length>=limit)return false;
    try{localStorage.setItem(key,JSON.stringify({month:month(),ids:[...ids,id]}))}
    catch{return false}
    render();return true;
  }
  async function fingerprint(file){
    const hash=await crypto.subtle.digest("SHA-256",await file.arrayBuffer());
    return Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,"0")).join("");
  }
  let seq=0;
  const pending=new Map();
  if(play)play.onmessage=e=>{
    const {id,...data}=JSON.parse(e.data);
    pending.get(id)?.(data);
  };
  function call(action){
    if(apple)return apple.postMessage(action);
    return new Promise((resolve,reject)=>{
      const id=++seq;
      const timer=setTimeout(()=>{pending.delete(id);reject(Error())},30000);
      pending.set(id,data=>{clearTimeout(timer);pending.delete(id);resolve(data)});
      play.postMessage(JSON.stringify({action,id}));
    });
  }
  async function refresh(){
    const ticket=++revision;
    try{
      const data=await call("status");
      if(ticket===revision&&data.tier){tier=data.tier;until=data.until||0;render()}
    }catch{if(ticket===revision){tier="free";render()}}
  }
  async function open(action="offers"){
    const ticket=++revision;
    show("Plans",'<p role="status">Checking your store…</p>');
    const t=run;
    let data;
    try{data=await call(action)}catch{data={notice:"Store unavailable. Try again when connected."}}
    if(data.tier&&ticket===revision){tier=data.tier;until=data.until||0;render()}
    else if(ticket!==revision&&t===run)await refresh();
    if(t!==run)return;
    const offers=[["travel","Travel · 14 days, once"],["annual","Pro · per year"],["monthly","Pro · per month"]];
    const buttons=offers.filter(([id])=>data.prices?.[id]).map(([id,title])=>
      button(title+" · "+esc(data.prices[id]),"plans.open('"+id+"')",id==="annual"?"primary":"white")).join("");
    const store=apple?"App Store":"Google Play";
    show("Your plan",'<h3>'+esc(label())+'</h3>'+
      (data.notice?'<p role="status">'+esc(data.notice)+'</p>':'')+
      (paid()?'<p>Unlimited advanced scanning'+(tier==="travel"?" until "+esc(new Date(until).toLocaleString()):"")+'.</p>':
      '<p>Free barcode, text recognition and name searches. Get 10 successful advanced scans per device each calendar month (UTC). No credit is used for failed attempts or repeat checks of the identical file.</p>'+
      '<p>Travel and Pro include unlimited packaging comparisons, symbol detection and shelf scanning. A shelf photo or up to five minutes of live scanning counts once. A visual suggestion counts even when kosher status is unverified.</p>'+
      (buttons||button(action==="offers"?"Prices unavailable · Retry":"View plans","plans.open()")))+
      '<small>Travel ends after 14 days. Pro renews automatically at the displayed price each period until cancelled in '+store+' subscriptions. Payment is charged to your store account on confirmation.</small>'+
      button("Restore purchases","plans.open('restore')")+button("Manage subscriptions","plans.open('manage')")+
      '<p>'+link(apple?"https://www.apple.com/legal/internet-services/itunes/dev/stdeula/":"https://play.google.com/intl/en_us/about/play-terms/","Store terms")+' · <button class="policy" onclick="scanLog.panel()">Privacy and scan reports</button></p>'+
      button("Continue scanning","dlg.close()","primary"));
  }
  function limitMessage(){return '<p>Advanced scan allowance used. Barcode and text searches are still free.</p>'+button("View plans","plans.open()")}
  render();refresh();
  setInterval(refresh,15*60*1000);
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)refresh()});
  return {refresh,open,available,use,fingerprint,limitMessage,paid,
    get photo(){return photo},set photo(id){photo=id}};
})();
