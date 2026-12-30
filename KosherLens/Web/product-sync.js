// Only public source rows are synchronized. A lookup still checks for
// withdrawals and personal requirements, including when a cached row exists.
globalThis.packCatalog=(()=>{
  const stores=new Map(),jobs=new Map();
  const key=(origin,country)=>'kl-catalog-v1:'+origin+'|'+country;
  function install(k,data,country){
    if(data?.country!==country||!Array.isArray(data.rows)||data.rows.length>120000||
       !/^[0-9a-f]{64}$/.test(data.revision))return false;
    const index=new Map();
    for(const row of data.rows){
      if(!Array.isArray(row)||row.length!==7||!/^\d{14}$/.test(row[0])||
         typeof row[1]!=='string'||typeof row[6]!=='string'||!row[6].startsWith(country+':'))return false;
      const [code,name,kind,checked,expires,id]=row;
      index.set(code,index.has(code)?null:{name,kind,checked,expires,id});
    }
    stores.set(k,{index,revision:data.revision,version:data.version});
    return true;
  }
  function get(country,barcode){
    const origin=globalThis.scanLog?.endpoint?.();
    if(!origin)return null;
    const found=stores.get(key(origin,country));
    if(!found||typeof listVersions==='undefined'||found.version!==listVersions[country]?.version)return null;
    return found.index.get(barcode.padStart(14,'0'))||null;
  }
  async function sync(country){
    const origin=globalThis.scanLog?.endpoint?.();
    if(!origin||!['IL','IT','AR','CO'].includes(country))return;
    const k=key(origin,country);
    if(jobs.has(k))return jobs.get(k);
    if(!stores.has(k))try{install(k,JSON.parse(localStorage.getItem(k)),country)}catch{}
    const task=(async()=>{
      const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8000);
      try{
        const res=await fetch(origin+'/api/product-catalog',{method:'POST',credentials:'omit',redirect:'error',
          headers:{'Content-Type':'application/json'},signal:controller.signal,
          body:JSON.stringify({country,revision:stores.get(k)?.revision})});
        if(!res.ok)return;
        const data=await res.json();
        if(origin!==scanLog.endpoint()||data.unchanged)return;
        if(install(k,data,country)){
          try{localStorage.setItem(k,JSON.stringify(data))}catch{}
        }
      }catch{}finally{clearTimeout(timer)}
    })();
    jobs.set(k,task);
    try{await task}finally{jobs.delete(k)}
  }
  // Revalidate after reconnecting or resuming the app. Expiry is also checked
  // at lookup time, so offline use never extends an expired certificate.
  let lastCheck=0;
  function resume(){
    if(typeof market==='undefined'||!market||document.hidden||Date.now()-lastCheck<60000)return;
    lastCheck=Date.now();
    sync(market);
    if(market==='IL')globalThis.ilLocal?.load(true);
  }
  window.addEventListener('online',resume);
  document.addEventListener('visibilitychange',resume);
  setInterval(resume,6*3600000);
  return {sync,get};
})();
