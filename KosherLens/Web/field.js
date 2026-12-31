// Enabled on this browser only by an authenticated, explicit dashboard action.
(()=>{
  const activeKey='kl-field-active',prefix='kl-field-out:';
  try{if(localStorage.getItem(activeKey)!=='1'||!crypto.randomUUID)return}catch{return}
  const bar=document.getElementById('fieldBar'),count=document.getElementById('fieldCount');
  const stop=document.getElementById('fieldStop'),link=document.getElementById('fieldRenew');
  const tr=(en,he,es)=>document.documentElement.lang==='he'?he:document.documentElement.lang==='es'?es:en;
  const retry=new Map(),shelf=new Map();
  let active=true,busy=false,expired=false,offline=false,progress,timer,current,live,selected,demo=false;
  const build=document.querySelector('footer span').textContent;
  function pending(){
    const rows=new Map();
    try{
      for(const k of Object.keys(localStorage)){
        if(!k.startsWith(prefix))continue;
        const entry=JSON.parse(localStorage.getItem(k));
        if(Date.now()-entry.at>89*86400000)localStorage.removeItem(k);
        else rows.set(k,entry);
      }
    }catch{}
    return [...new Map([...rows,...retry]).values()];
  }
  function render(){
    const queued=pending().length;
    bar.hidden=!active&&!queued;
    const title=tr('Field test','בדיקה בשטח','Prueba en tienda');
    const tally=progress?progress.pending+'/10 · '+progress.batches+' '+tr('batches','קבוצות','lotes'):'…';
    count.textContent=(active?title:tr('Stopped','הופסק','Detenida'))+' · '+tally+
      (queued?' · '+queued+' '+tr('pending','ממתינים','pendientes'):'')+
      (offline?' · '+tr('Retrying','ניסיון חוזר','Reintentando'):'');
    link.hidden=!expired;
    link.textContent=tr('Sign in again','כניסה מחדש','Inicia sesión');
    stop.hidden=!active;
    stop.textContent=tr('Stop','הפסקה','Detener');
  }
  function schedule(ms=150){clearTimeout(timer);timer=setTimeout(sync,ms)}
  async function post(body){
    const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),12000);
    try{
      const res=await fetch('/api/field',{method:'POST',credentials:'same-origin',cache:'no-store',keepalive:true,
        headers:{'Content-Type':'application/json','X-Field-Test':'v1'},redirect:'error',signal:controller.signal,body:JSON.stringify(body)});
      if(res.status===403)expired=true;
      if(!res.ok)throw Error();
      return await res.json();
    }finally{clearTimeout(timeout)}
  }
  async function sync(){
    if(busy||expired)return;
    busy=true;
    try{
      const entries=pending().slice(0,25);
      progress=await post(entries.map(x=>x.row));
      if(progress.received!==entries.length)throw Error();
      for(const entry of entries){
        const k=prefix+entry.row.id;
        if(retry.get(k)===entry)retry.delete(k);
        try{if(localStorage.getItem(k)===JSON.stringify(entry))localStorage.removeItem(k)}catch{}
      }
      if(!active&&!pending().length)await post({stop:true});
      offline=false;
    }catch{offline=!expired}
    finally{
      busy=false;render();
      if(!expired&&(offline||pending().length))schedule(offline?15000:150);
    }
  }
  function report(item,reason,expected=''){
    if(!active||expired||!item||item.sent||item.ignored)return;
    const row={...item.data,reason,expected};
    const entry={at:Date.now(),row},k=prefix+row.id;
    try{localStorage.setItem(k,JSON.stringify(entry))}catch{retry.set(k,entry)}
    item.sent=true;render();schedule();
  }
  function make(method,stage,code='',id=crypto.randomUUID()){
    return {data:{id,method,stage,barcode:code,country:market,build,seal:false,label:false,observed:'none'}};
  }
  function finalize(item){
    if(!item||!item.failure||item.data.observed==='listed'||item.data.observed==='negative')return;
    report(item,item.failure);
  }
  function finish(){
    finalize(current);
    for(const item of shelf.values())finalize(item);
    shelf.clear();current=live=selected=null;demo=false;
  }
  function begin(event){
    if(!event||!active||demo||shelfSession?.demo)return;
    if(current?.data.method==='shelf'&&event.method==='photo'){
      if(event.barcode)current.data.barcode=event.barcode;
      return;
    }
    if(current?.data.method==='photo'&&event.method==='photo'&&event.barcode){
      current.data.barcode=event.barcode;
      current.data.id=event.id;return;
    }
    finalize(current);
    current=make(event.method,event.method==='photo'?'photo':'lookup',event.barcode,event.id);
  }
  function evidence(item,info){
    if(!item||!info)return;
    item.data.seal||=!!info.marks?.length;
    item.data.label||=!!info.text&&!['No clear text','Text recognition unavailable'].includes(info.text);
  }
  function result(event,state){
    if(!current||!event||demo||shelfSession?.demo)return;
    const data=current.data;
    evidence(current,context);
    data.observed=state.startsWith('Not kosher')||state.startsWith('Admin · Not kosher')?'negative':
      ['listed','kosher-listing','user-confirmed'].includes(event.result)||state.startsWith('Admin · Kosher')?'listed':'review';
    current.failure=data.observed==='review'?'unverified':'';
    current.saved=true;
  }
  // Use the scanner's per-session identity across camera frames and freeze.
  // Tentative boxes and asynchronous review placeholders aren't products.
  function observe(b,stage,info,locked=false){
    if(!active||demo||shelfSession?.demo)return;
    if(locked)selected=null;
    if(!b?.scanEvent||b.ready||b.pendingReview)return;
    const id=b.scanEvent.id;
    let item=shelf.get(id);
    if(!item){item=make('shelf',stage,b.code||'',id);shelf.set(id,item)}
    if(locked)selected=item;
    evidence(item,info);
    item.data.observed=b.type==='listed'?'listed':b.type==='negative'?'negative':'review';
    item.data.stage=stage;
    item.failure=item.data.observed==='review'&&(b.code||b.needsRescan)?(b.code?'unverified':'no-read'):'';
    if(item.data.observed==='review'&&b.status?.includes('unavailable'))item.failure='scanner-error';
    return item;
  }
  function focus(b){
    if(shelfSession?.demo)return;
    current=observe(b,'frozen')||make('shelf','frozen',b.code||'');
  }
  function controls(getItem,reader=false){
    const root=document.createElement('details');
    root.className='fieldFeedback';root.setAttribute('translate','no');
    const summary=document.createElement('summary');
    summary.textContent=tr('Report a scan error','דיווח על שגיאת סריקה','Informar de un error');
    root.append(summary);
    const options=document.createElement('div');
    const code=document.createElement('input');
    code.inputMode='numeric';code.maxLength=18;
    code.placeholder=tr('Correct barcode (optional)','ברקוד נכון (לא חובה)','Código correcto (opcional)');
    code.setAttribute('aria-label',code.placeholder);
    const status=document.createElement('small');status.role='status';
    let target;
    root.ontoggle=()=>{
      if(!root.open)return;
      target=getItem();
      status.textContent=target?.data.barcode||'';
    };
    const choices=[
      ['missed-kosher',tr('Missed kosher','פספס כשרות','No detectó kosher')],
      ['wrong-green',tr('Wrong green check','סימון ירוק שגוי','Verde incorrecto')],
      ['wrong-product',tr('Wrong product','מוצר שגוי','Producto incorrecto')],
      ['no-read',tr('No read','לא נקרא','Sin lectura')],
      ['other',tr('Other error','שגיאה אחרת','Otro error')]
    ];
    if(!reader)choices.push(['skip',tr('Expected review','נדרשת בדיקה','Revisión prevista')]);
    for(const [reason,title] of choices){
      const button=document.createElement('button');button.type='button';button.textContent=title;
      button.dataset.fieldReason=reason;
      button.onclick=()=>{
        const item=target||getItem();
        if(!item)return;
        const digits=code.value.replace(/[\s-]/g,'');
        if(digits&&!valid(digits)){status.textContent=tr('Check barcode digits','בדקו את הספרות','Revisa el código');return}
        if(reason==='skip')item.ignored=true;
        else report(item,reason,digits);
        summary.textContent=item.ignored?tr('Excluded','לא נספר','Excluido'):
          item.sent?tr('Report saved','הדיווח נשמר','Informe guardado'):tr('Sign in again','כניסה מחדש','Inicia sesión');
        root.open=false;
        if(!reader){options.remove();code.remove();status.remove()}
        code.value='';target=null;
      };
      options.append(button);
    }
    root.append(status,code,options);
    const anchor=box.querySelector('#shelfInfo,.lens,.verdict,.registryVerdict,.status,.provider');
    (reader?box.querySelector('#shelfInfo,.lens'):box.querySelector('.provider'))?.after(root);
    if(!root.isConnected)(anchor||box).append(root);
  }
  function view(title){
    if(!active||expired||!market||shelfSession?.demo||demo)return;
    if(['Scan barcode','Live shelf view','Reading shelf…','Scan a shelf','Take a photo','Enter barcode'].includes(title)){
      finish();
      if(title==='Scan barcode'||title==='Live shelf view'||title==='Reading shelf…'){
        const isShelf=title!=='Scan barcode';
        current=make(isShelf?'shelf':'barcode',isShelf?title==='Reading shelf…'?'frozen':'live':'camera');
        if(title!=='Reading shelf…'){
          live=current;
          controls(()=>selected||live,true);
        }
      }
      return;
    }
    if(title==='Shelf results'){
      if(current?.data.method==='shelf'&&current.saved)finalize(current);
      current=null;live=make('shelf','frozen');selected=null;
      controls(()=>live,true);return;
    }
    if(!current)return;
    if(['Camera unavailable','Could not read photo','Photo unavailable','Record unavailable'].includes(title)){
      current.failure=title==='Camera unavailable'?'camera':'scanner-error';
      current.data.observed='none';
      report(current,current.failure);
      return;
    }
    if(['Multiple barcodes','Barcode incomplete or unclear','Which package is this?','Check barcode','Unverified'].includes(title)){
      current.failure='no-read';current.data.observed='review';
    }else if(!current.saved&&!box.querySelector('.verdict,.registryVerdict'))return;
    if(box.querySelector('.verdict.no'))current.data.observed='negative';
    else if(box.querySelector('.verdict.yes,.registryVerdict.yes,#packageClaim .yes'))current.data.observed='listed';
    else if(box.querySelector('.verdict.unknown')&&current.data.observed==='none'){
      current.data.observed='review';current.failure='unverified';
    }
    current.saved=false;
    controls(()=>current);
  }
  function error(){
    if(!active||!market||!dlg.open||demo||shelfSession?.demo)return;
    if(current||live)report(current||live,'scanner-error');
  }
  globalThis.fieldTest={begin,result,view,finish,observe,focus,
    sample(){finish();demo=true},
    unlock(){selected=null},
    ai(failed=false){
      if(!current)return;
      current.data.stage='ai';
      if(failed&&current.data.observed==='review')current.failure='scanner-error';
    },
    flag(e){
      if(!e||!['barcode','photo','manual','shelf'].includes(e.method))return;
      const item=make(e.method,'review',e.barcode,e.id);
      item.data.country=e.country;
      item.data.observed=e.result==='unverified'?'review':e.result==='user-rejected'?'negative':'listed';
      report(item,'other');
    }
  };
  stop.onclick=()=>{
    finish();active=false;
    try{localStorage.removeItem(activeKey)}catch{}
    globalThis.fieldTest=undefined;render();schedule();
  };
  window.addEventListener('error',error);
  window.addEventListener('unhandledrejection',error);
  window.addEventListener('pagehide',()=>{finish();if(pending().length)sync()});
  window.addEventListener('online',()=>{if(active||pending().length)sync()});
  window.addEventListener('storage',e=>{
    if(e.key===activeKey&&!e.newValue){active=false;globalThis.fieldTest=undefined;render()}
  });
  document.getElementById('language').addEventListener('change',render);
  render();sync();
})();
