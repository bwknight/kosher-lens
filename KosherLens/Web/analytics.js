// One random ID per scan. Retries and later confirmations update the same row.
globalThis.scanLog=(()=>{
  const native=!!window.webkit?.messageHandlers?.catalogUpdate;
  let origin=native?'':location.origin,current=null,busy=false,timer,failed=false;
  const memory=new Map(),lifetime=89*86400000;
  const key=()=> 'kl-outbox-31:'+origin;
  function read(k,fallback){try{return JSON.parse(localStorage.getItem(k))??fallback}catch{return fallback}}
  function queue(){
    const rows=memory.get(key())||read(key(),[]);
    return rows.filter(x=>Date.now()-x.at<lifetime);
  }
  function store(rows){
    try{localStorage.setItem(key(),JSON.stringify(rows));memory.delete(key())}
    catch{memory.set(key(),rows)}
  }
  function migrate(){
    const previous=read('kl-share-1',null);
    if(!previous||previous.origin!==origin)return;
    // Preserve only already queued reports to this server, never local history.
    const rows=read('kl-pending-1',[]).filter(e=>e.device===previous.device&&Date.now()-e.at<lifetime);
    store([...rows,...queue()].slice(-200));
    if(!memory.has(key()))try{localStorage.removeItem('kl-share-1');localStorage.removeItem('kl-pending-1')}catch{}
  }
  function status(){
    if(!current)return '';
    return queue().some(x=>x.id===current.id)?
      (failed?'Upload pending · Retrying automatically':'Sending to dashboard…'):'Received by dashboard';
  }
  function sameCode(a,b){
    return a===b || !!(a&&b&&a.padStart(14,'0')===b.padStart(14,'0'));
  }
  function deliveryStatus(barcode){
    return current?.seq&&current.country===market&&sameCode(current.barcode,barcode)?
      '<small id="delivery" role="status">'+status()+'</small>':'';
  }
  function render(){
    const count=queue().length;
    const control=document.getElementById('shareControl');
    if(control)control.textContent=!origin?'Dashboard unavailable':count?'Dashboard · '+count+(failed?' waiting to retry':' pending'):'Dashboard sync · Automatic';
    const delivery=document.getElementById('delivery');
    if(delivery)delivery.textContent=status();
    const label=document.getElementById('queueSize');
    if(label)label.textContent=count+' pending'+(count&&failed?' · Retrying automatically':'');
  }
  function schedule(ms=250){clearTimeout(timer);timer=setTimeout(sync,ms)}
  async function sync(){
    if(!origin||busy)return;
    const rows=queue().slice(0,25);
    if(!rows.length){render();return}
    busy=true;
    const server=origin,controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),12000);
    try{
      const r=await fetch(server+'/api/scans',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'omit',redirect:'error',
        body:JSON.stringify(rows),signal:controller.signal,keepalive:!native});
      if(!r.ok||(await r.json()).received!==rows.length)throw Error();
      if(origin===server){
        store(queue().filter(x=>!rows.some(y=>x.id===y.id&&x.seq===y.seq)));
        failed=false;
      }
    }catch{if(origin===server)failed=true}
    finally{
      clearTimeout(timeout);busy=false;
      if(queue().length)schedule(failed?15000:100);
      render();
    }
  }
  function configure(url){
    if(!native)return;
    const next=url?new URL(url):null;
    const server=next?.protocol==='https:'?next.origin:'';
    if(origin!==server){current=null;failed=false}
    origin=server;
    if(origin)migrate();
    if(typeof market!=='undefined')globalThis.packCatalog?.sync(market);
    render();schedule();
  }
  function panel(){
    show('Dashboard sync',!origin?'<p>Configure an HTTPS catalog server using Update offline catalog.</p>':
      '<p>Each scan and selected listing is automatically reported to the administrator at <b>'+esc(origin)+'</b>.</p>'+
      '<p>Reports include country, time, method, barcode, available product name, result, flags and a random scan ID. Photos, raw label text, typed queries and preferences stay out of reports.</p>'+
      '<p>The server keeps scans for 90 days. This device queues up to 200 pending reports for offline retries.</p>'+
      '<p id="queueSize" role="status"></p>'+button('Sync now','scanLog.sync()'));
    render();
  }
  function start(method,barcode=''){
    if(!origin||!crypto.randomUUID)return null;
    return {id:crypto.randomUUID(),country:market,method,barcode,at:Date.now(),seq:0,reported:false};
  }
  // A history snapshot can be older than an offline correction for the same scan.
  const latest=new Map();
  function send(e,name,result,flagOnly=false){
    if(!e||!origin||e.country!==market)return;
    const queued=queue();
    const prior=[latest.get(e.id),current,queued.find(x=>x.id===e.id)]
      .filter(x=>x&&x.id===e.id&&x.country===market&&(!x.server||x.server===origin))
      .reduce((a,b)=>b.seq>a.seq?b:a,e);
    if(flagOnly){name=prior.name;result=prior.result}
    e.seq=prior.seq;
    e.reported=!!(flagOnly||e.reported||prior.reported);
    e.name=(name===e.barcode||name==='Photo'?'':String(name||'')).replace(/[\x00-\x1f]/g,' ').slice(0,180);
    e.result=result;e.seq++;
    const pending=queued.filter(x=>x.id!==e.id);
    const snapshot={...e,server:origin};
    if(current?.id===e.id)Object.assign(current,snapshot);
    latest.delete(e.id);
    latest.set(e.id,snapshot);
    if(latest.size>250)latest.delete(latest.keys().next().value);
    const {server,...payload}=e;
    pending.push(payload);
    store(pending.slice(-200));render();schedule();
    return {...e,server:origin};
  }
  function begin(method,code=''){
    current=start(method,code);
    globalThis.fieldTest?.begin(current);
    if(code)send(current,'','unverified');
  }
  function selectListing(name,listed=false){
    current=start('selection');
    send(current,name,listed?'kosher-listing':'unverified');
  }
  function resume(e){
    if(!e||e.server!==origin){current=null;return}
    // Retain the session event so a second visit continues its sequence.
    current=e;
  }
  function save(name,state,code){
    if(!current||!sameCode(current.barcode,code))return;
    const result=state.startsWith('Admin')?'admin-reviewed':state.startsWith('Matched by barcode · listed by ARI')?'listed':
      state.startsWith('Kosher listing')?'kosher-listing':
      state.startsWith('Kosher')?'user-confirmed':state.startsWith('Not kosher')?'user-rejected':'unverified';
    const saved=send(current,name,result);
    globalThis.fieldTest?.result(saved,state);
    return saved;
  }
  function shelf(s,b){
    if(s.demo||!origin)return;
    const key=b.code?.padStart(14,'0');
    const prior=b.scanEvent||(key&&s.shared?.get(key));
    if(prior&&prior.server===origin&&prior.country===market){
      b.scanEvent=prior;
      if(b.adminReviewed&&['listed','unverified'].includes(prior.result))
        send(prior,b.name,'admin-reviewed');
      else if(!b.adminReviewed&&b.type==='listed'&&prior.result==='unverified')
        send(prior,b.name,'listed');
      return;
    }
    b.scanEvent=send(start('shelf',b.code||''),b.name,
      b.adminReviewed?'admin-reviewed':b.type==='listed'?'listed':'unverified');
    if(key&&b.scanEvent)s.shared?.set(key,b.scanEvent);
  }
  function flag(i){
    const e=hist[i]?.scanEvent;
    if(!e||e.server!==origin)return;
    const {server,...row}=e;
    hist[i].scanEvent=send(row,row.name,row.result,true);
    globalThis.fieldTest?.flag(hist[i].scanEvent);
    try{localStorage.setItem('kl-'+market,JSON.stringify(hist))}catch{}
    historyList();
  }
  window.addEventListener('online',sync);
  window.addEventListener('pagehide',sync);
  if(origin){migrate();schedule()}
  render();
  // A failed refresh must not silently clear a rejection seen in this session.
  const rejections=new Set();
  async function productStatus(country,barcode,withCache=false){
    const server=origin;
    if(!server)return null;
    const key=[server,country,barcode.padStart(14,'0')].join('|');
    const unavailable=()=>server===origin&&rejections.has(key)?
      {decision:'not-kosher',previousScan:true,unavailable:true}:null;
    const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),2400);
    try{
      const res=await fetch(server+'/api/product-status',{method:'POST',cache:'no-store',credentials:'omit',redirect:'error',
        headers:{'Content-Type':'application/json'},body:JSON.stringify(withCache?{country,barcode,withCache:true}:{country,barcode}),signal:abort.signal});
      if(!res.ok)return unavailable();
      const data=await res.json();
      if(server!==origin)return null;
      if(!data||typeof data!=='object'||Array.isArray(data))return unavailable();
      if(data.decision==='not-kosher')rejections.add(key);
      else if(data.decision==='kosher'||Object.keys(data).length===0||withCache&&data.listing)rejections.delete(key);
      else return unavailable();
      return data.decision||withCache&&data.listing?data:null;
    }catch{return unavailable()}
    finally{clearTimeout(timer)}
  }
  async function submitPhoto(pixels,country,server){
    if(!origin||server!==origin||country!==market)throw Error('Check your country and server.');
    const res=await fetch(server+'/api/qa-photo?country='+encodeURIComponent(country),{
      method:'POST',credentials:'omit',redirect:'error',headers:{'Content-Type':'application/octet-stream','X-QA-Consent':'holdout-v1'},body:pixels});
    if(!res.ok||!(await res.json()).received)throw Error('Could not send this example. Try later.');
  }
  return {submitPhoto,endpoint:()=>origin,productStatus,selectListing,deliveryStatus,resultStatus:(_,code)=>deliveryStatus(code),panel,configure,sync,flag,save,shelf,begin,resume,
    reportButton(h,i){return h.scanEvent?.server===origin?
      (h.scanEvent.reported?'<small>Flagged for review</small>':button('Report incorrect result','scanLog.flag('+i+')')):''}
  };
})();
