// Sharing is per server and device. Only explicitly selected fields leave the scanner.
globalThis.scanLog=(()=>{
  const native=!!window.webkit?.messageHandlers?.catalogUpdate;
  let origin=native?'':location.origin,current=null,busy=false,timer,controller;
  const key='kl-share-1',queueKey='kl-pending-1';
  function read(k,fallback){try{return JSON.parse(localStorage.getItem(k))??fallback}catch{return fallback}}
  function settings(){
    const s=read(key,{});
    return origin&&s.origin===origin&&s.device?s:null;
  }
  function queue(){
    const device=settings()?.device;
    return read(queueKey,[]).filter(x=>device&&x.device===device&&Date.now()-x.at<89*86400000);
  }
  let failed=false,offered=null;
  function selectListing(name){
    current=settings()?.listings?start('selection'):null;
    send(current,name,'unverified');
  }
  function deliveryStatus(barcode){
    if(current?.seq&&current.country===market&&current.barcode===barcode&&current.device===settings()?.device){
      return '<small id="delivery" role="status">Sending to dashboard…</small>';
    }
    return '';
  }
  function resultStatus(name,barcode){
    const status=deliveryStatus(barcode);
    if(status)return status;
    offered={name,barcode,country:market};
    return button('Share this product with dashboard','scanLog.panel(true)');
  }
  function renderSharing(){
    const on=settings(),count=queue().length;
    const control=document.getElementById('shareControl');
    if(control)control.textContent='Scan sharing · '+(!on?'Off':count?count+(failed?' waiting to retry':' pending'):'On');
    const delivery=document.getElementById('delivery');
    if(delivery&&current&&current.device===on?.device){
      delivery.textContent=queue().some(e=>e.id===current.id)?
        (failed?'Upload pending · Retrying automatically':'Sending to dashboard…'):'Received by dashboard';
    }
    const status=document.getElementById('queueSize');
    if(status)status.textContent=count+(failed&&count?' pending · Sync failed. Retrying automatically.':' pending');
  }
  function schedule(ms=600){clearTimeout(timer);timer=setTimeout(sync,ms)}
  async function sync(){
    if(!settings()||busy)return;
    const rows=queue().slice(0,25);
    if(!rows.length){renderSharing();return}
    busy=true;controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),12000);
    let retry=60000;
    try{
      const r=await fetch(origin+'/api/scans',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'omit',redirect:'error',
        body:JSON.stringify(rows),signal:controller.signal});
      if(!r.ok||(await r.json()).received!==rows.length)return;
      if(settings()?.device!==rows[0].device)return;
      const remaining=queue().filter(x=>!rows.some(y=>x.id===y.id&&x.seq===y.seq));
      localStorage.setItem(queueKey,JSON.stringify(remaining));retry=300;
    }catch{}finally{
      clearTimeout(timeout);busy=false;
      if(queue().length)schedule(retry);
      failed=retry===60000&&settings()?.device===rows[0].device;
      renderSharing();
    }
  }
  function disable(){
    controller?.abort();clearTimeout(timer);current=null;
    localStorage.removeItem(key);localStorage.removeItem(queueKey);failed=false;renderSharing();
  }
  function configure(url){
    if(!native)return;
    const next=url?new URL(url):null;
    origin=next?.protocol==='https:'?next.origin:'';
    if(!settings())disable();
    renderSharing();schedule();
  }
  function panel(include=false){
    if(!include)offered=null;
    const on=settings();
    show('Share scan results',!origin?'<p>Configure your HTTPS catalog server with Update offline catalog first.</p>':
      '<p>Sharing is optional. Send future scans and product listings you select to <b>'+esc(origin)+'</b> for product reviews and statistics.</p>'+
      '<p>Includes the country, time, input method, barcode, product name or photo-derived suggestion when available, result, flags and a random device ID. Photos and full OCR text stay on your device.</p>'+
      '<p>Server retention is 90 days. Up to 200 pending events are stored locally for offline sync. Turning this off clears pending events and your sharing ID. Already sent scans remain until expiry.</p>'+
      (include&&offered?'<p>Include this product: '+esc(offered.name)+'</p>'+button('Enable sharing &amp; send this product','scanLog.toggle(true,true)','primary'):
      on?'<p>Sharing on · <span id="queueSize">'+queue().length+' pending</span></p>'+button('Sync now','scanLog.sync()')+button('Turn off sharing','scanLog.toggle(false)'):
        button('Enable sharing','scanLog.toggle(true)','primary')));
    renderSharing();
  }
  function toggle(on,include=false){
    try{
      if(on&&origin&&crypto.randomUUID){
        localStorage.setItem(key,JSON.stringify({origin,device:settings()?.device||crypto.randomUUID(),listings:true}));
        if(include&&offered?.country===market){
          current=start('selection',offered.barcode);
          if(!send(current,offered.name,'unverified'))throw Error();
        }
      }
      else if(on)throw Error();
      else disable();
      panel();
      if(include){document.getElementById('queueSize')?.insertAdjacentHTML('afterend','<small id="delivery" role="status">Sending to dashboard…</small>');sync()}
    }catch{show('Sharing unavailable','<p>Check secure connection and local storage.</p>')}
  }
  function start(method,barcode=''){
    const s=settings();
    return s?{id:crypto.randomUUID(),device:s.device,country:market,method,barcode,at:Date.now(),seq:0,reported:false}:null;
  }
  function send(event,name,result){
    if(!event||event.device!==settings()?.device||event.country!==market)return;
    event.name=(name===event.barcode||name==='Photo'?'':String(name||'')).replace(/[\x00-\x1f]/g,' ').slice(0,180);
    event.result=result;event.seq++;
    try{
      const pending=queue().filter(x=>x.id!==event.id);pending.push(event);
      localStorage.setItem(queueKey,JSON.stringify(pending.slice(-200)));renderSharing();schedule();
      return {...event};
    }catch{return null}
  }
  function save(name,state,code){
    if(!current||current.barcode!==code)return;
    const result=state.startsWith('Matched by barcode · listed by ARI')?'listed':
      state.startsWith('Kosher')?'user-confirmed':state.startsWith('Not kosher')?'user-rejected':'unverified';
    return send(current,name,result);
  }
  function shelf(s,b){
    if(s.demo||b.scanEvent)return;
    if(b.code&&s.shared?.has(b.code)){b.scanEvent=s.shared.get(b.code);return}
    b.scanEvent=send(start('shelf',b.code||''),b.name,b.type==='listed'?'listed':'unverified');
    if(b.code&&b.scanEvent)s.shared?.set(b.code,b.scanEvent);
  }
  function flag(i){
    const e=hist[i]?.scanEvent;
    if(!e||e.device!==settings()?.device)return;
    e.reported=true;send(e,e.name,e.result);
    try{localStorage.setItem('kl-'+market,JSON.stringify(hist))}catch{}
    historyList();
  }
  window.addEventListener('online',sync);
  renderSharing();
  if(!native)schedule();
  return {selectListing,deliveryStatus,resultStatus,panel,toggle,configure,sync,flag,save,shelf,
    begin(method,code=''){current=start(method,code)},
    resume(e){current=e||null},
    reportButton(h,i){return h.scanEvent&&h.scanEvent.device===settings()?.device?
      (h.scanEvent.reported?'<small>Flagged for review</small>':button('Report incorrect result','scanLog.flag('+i+')')):''}
  };
})();
