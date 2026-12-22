const el=id=>document.getElementById(id);
const make=(tag,text)=>Object.assign(document.createElement(tag),{textContent:text});
let state,start=0,version=0,timer;
async function api(route,options){const r=await fetch('/admin/api/'+route,options);const x=await r.json();if(!r.ok)throw Error(x.error||'Request failed');return x}
function date(value){return new Date(value).toLocaleString()}
function describe(row,side){
  const value=row[side];
  if(value===null)return 'No entry';
  let fields=value;
  if(row.group==='Import record'){
    const names=['Product','Hebrew name','Manufacturer','Importer','Origin','Supervisor','Reference','End date','Classification','Codes','Lot details','Additional date','Date restrictions','Label and conditions'];
    fields=Object.fromEntries(value.map((v,i)=>[names[i]||String(i),v]));
  }
  if(row.group==='Barcode'&&row.country==='AR')fields={Reference:value[0],Product:value[1],Conditions:value[2]};
  if(typeof fields!=='object'||Array.isArray(fields))return JSON.stringify(fields,null,2);
  return Object.entries(fields).map(([key,v])=>key+'  '+(typeof v==='string'?v:JSON.stringify(v))).join('\n');
}
async function renderRows(){
  if(!state?.pending)return;
  const token=++version,params=new URLSearchParams({start,hash:state.pending,country:el('country').value,q:el('search').value});
  const data=await api('changes?'+params);if(token!==version)return;
  el('rows').replaceChildren();for(const row of data.rows){
    const item=document.createElement('details'),pair=document.createElement('div');pair.className='pair';
    item.append(make('summary',row.kind+' · '+row.country+' · '+row.label+' ('+row.group+')'));
    for(const [label,key] of [['Published','before'],['Proposed','after']]){
      const side=document.createElement('div');
      side.append(make('strong',label),make('pre',describe(row,key)));pair.append(side);
    }
    item.append(pair);el('rows').append(item);
  }
  el('page').textContent=data.total?(start+1)+'–'+Math.min(start+25,data.total)+' of '+data.total:'No matching changes';
  el('prev').disabled=!start;el('next').disabled=start+25>=data.total;
}
async function render(s){
  el('expiry').textContent=s.expiry.expired+' expired entries · '+s.expiry.soon+' expire within 30 days';
  el('soon').replaceChildren(...s.expiry.records.map(r=>make('p',r.date+' · '+r.name+' · #'+r.certificate)));
  el('rollback').disabled=!!s.pending||!s.history.find(h=>h.action==='publish'&&h.hash===s.active)?.previous;
  state=s;version++;start=0;
  el("markets").textContent=s.countries.length;el("due").textContent=s.expiry.soon.toLocaleString();reloadProducts();
  el('active').textContent='Published catalog '+s.active.slice(0,12);
  el('review').hidden=!s.pending;el('stage').disabled=!!s.pending;
  el('scope').textContent='Decision applies to all '+s.total+' changes.';
  el('candidate').textContent=s.pending?s.total+' changes in candidate '+s.pending.slice(0,12):'No release awaiting review.';
  el('sources').replaceChildren();el('country').replaceChildren(new Option('All countries',''));
  for(const c of s.countries.sort((a,b)=>a.name.localeCompare(b.name))){
    if(!Array.from(el('scanCountry').options).some(o=>o.value===c.id))el('scanCountry').add(new Option(c.name,c.id));
    el('country').add(new Option(c.name,c.id));const tr=document.createElement('tr'),td=document.createElement('td'),link=make('a',c.authority);
    link.href=c.url;link.target='_blank';link.rel='noopener noreferrer';td.append(link);
    const checked=make('td',c.check?.message||'Never checked here');if(c.check)checked.append(make('small',date(c.check.time)));
    tr.append(make('td',c.name),td,make('td',c.snapshot||'Guided lookup'),checked);el('sources').append(tr);
  }
  el('history').replaceChildren(...s.history.map(h=>make('p',(h.action==='publish'?'Published':'Rejected')+' · '+h.hash.slice(0,12)+' · '+h.changes+' changes · '+date(h.time))));
  if(!s.history.length)el('history').textContent='No release decisions yet.';
  if(s.pending)await renderRows();
}
function error(e){el('msg').textContent=e.message}
for(const id of ['stage','check','publish','reject'])el(id).onclick=async()=>{
  const hash=state?.pending;
  if(['publish','reject'].includes(id)&&!confirm((id==='publish'?'Publish to phones':'Reject the entire candidate')+' · '+hash.slice(0,12)+'?'))return;
  el(id).disabled=true;el('msg').textContent=id==='check'?'Checking official sources…':'Working…';
  try{await render(await api(id,{method:'POST',headers:{'X-KosherLens-Action':'review','If-Match':hash||''}}));el('msg').textContent=({stage:'Candidate ready for review.',publish:'Catalog published.',reject:'Candidate rejected.',check:'Source checks saved.'})[id]}
  catch(e){error(e)}finally{el(id).disabled=id==='stage'&&!!state?.pending}
};
el('country').onchange=()=>{start=0;renderRows().catch(error)};
el('search').oninput=()=>{start=0;clearTimeout(timer);timer=setTimeout(()=>renderRows().catch(error),150)};
for(const [id,step] of [['prev',-25],['next',25]])el(id).onclick=()=>{start+=step;renderRows().catch(error)};
api('status').then(render).catch(error);


el('reviewViews').onclick=async()=>{
  try{
    const file=el('examples').files[0];if(!file||file.size>500000)throw Error('Choose a JSON export under 500 KB.');
    const rows=JSON.parse(await file.text());
    if(!Array.isArray(rows))throw Error('Choose an example export.');
    const views=rows.filter(r=>r?.barcode&&r.vector?.length);
    if(!views.length)throw Error('No examples with both a barcode and a photo.');
    await render(await api('views',{method:'POST',headers:{'x-kosherlens-action':'review','if-match':state.active},body:JSON.stringify(views)}));
    el('msg').textContent='Review the candidate above. Skipped '+(rows.length-views.length)+' incomplete entries.';
    window.scrollTo(0,0);
  }catch(e){error(e)}
};

el('rollback').onclick=async()=>{
  try{await render(await api('rollback',{method:'POST',headers:{'x-kosherlens-action':'review','if-match':state.active}}));el('msg').textContent='Previous release staged. Review dates and conditions before publishing.'}
  catch(e){error(e)}
};

api('israel').then(groups=>{
  const panel=el('localSources');
  panel.append(make('p','Local references are counted separately. Business and brand entries do not certify products.'));
  for(const g of groups){
    panel.append(make('p',[g.key,g.count+' entries',g.codes+' barcodes',g.claims+' label statements',g.date,g.status].join(' · ')));
  }
}).catch(()=>el('localSources').textContent='Local source status unavailable');
let offset=0,requestId=0,delay;
async function browse(){
  const id=++requestId;
  const params=new URLSearchParams({country:el('market').value,q:el('query').value,start:offset});
  el('range').textContent='Loading…';
  const results=await api('products?'+params);
  if(id!==requestId)return;
  if(results.hash!==state.active){await render(await api('status'));return}
  el('count').textContent=results.records.toLocaleString();
  el('gtins').textContent=results.barcodes.toLocaleString();
  el('release').textContent=results.hash.slice(0,12);
  el('products').replaceChildren();
  for(const row of results.rows){
    const item=make('details',''),title=make('summary',''),list=make('dl','');
    title.append(make('b',row.country),make('bdi',row.name));
    for(const [k,v] of Object.entries(row.details)){
      if(v==null||v==='')continue;
      const dd=make('dd',String(v));dd.dir='auto';
      list.append(make('dt',k),dd);
    }
    item.append(title,list);el('products').append(item);
  }
  el('range').textContent=results.total?(offset+1)+'–'+(offset+results.rows.length)+' of '+results.total.toLocaleString():'No records found';
  el('back').disabled=!offset;
  el('forward').disabled=offset+results.rows.length>=results.total;
}
function reloadProducts(){offset=0;browse().catch(error)}
el('query').oninput=()=>{++requestId;clearTimeout(delay);delay=setTimeout(reloadProducts,180)};
el('market').onchange=reloadProducts;
el('forward').onclick=()=>{offset+=15;browse().catch(error)};
el('back').onclick=()=>{offset=Math.max(0,offset-15);browse().catch(error)};

let scanOffset=0,scanRequest=0,reviewing,searchTimer;
function reportedResult(r){
  if(r.barcodeDecision)return 'Barcode review · '+r.barcodeDecision;
  if(r.result==='admin-reviewed')return 'Previous review · Check again';
  return r.result==='kosher-listing'?'✓ Kosher listing · Check package':r.result;
}
function observed(r){
  return [date(r.at),r.country,r.method,r.name||'Unknown product',r.barcode,reportedResult(r),r.reported?'Flagged by user':''].filter(Boolean).join(' · ');
}
function openReview(r){
  reviewing=r;
  el('publicName').value=r.publicName||'';
  el("optionalFields").open=false;
  el('observed').textContent='Original · '+observed(r);
  el('editName').value=r.version?r.corrected:r.name;
  el('editCode').value=r.version?r.correctedCode:r.barcode;
  el('evidence').value=r.evidence;el('decision').value=r.decision;el('reviewNote').value=r.note;
  el('reviewError').textContent='';
  el('audit').replaceChildren(...(r.history||[]).map(a=>make('p',[date(a.at),a.decision,a.name,a.barcode,a.evidence,a.note].filter(Boolean).join(' · '))));
  if(!r.version)el('audit').textContent='No previous decisions';
  el('scanDialog').showModal();
}
async function scans(reset=true){
  if(reset)scanOffset=0;
  const token=++scanRequest;
  const params=new URLSearchParams({days:el('scanDays').value,country:el('scanCountry').value,mode:el('scanMode').value,q:el('scanQuery').value,start:scanOffset});
  const data=await api('scans?'+params);
  if(token!==scanRequest)return;
  if(scanOffset&&scanOffset>=data.total){scanOffset=Math.max(0,scanOffset-20);return scans(false)}
  const s=data.stats;
  el('scanStats').replaceChildren(...Object.entries({'Scans':s.total,'Unique barcodes':s.products,'Awaiting review':s.pending,'With names':s.named,'Client listed':s.listed,'User reports':s.reports,'Admin kosher':s.approved}).map(([label,value])=>{
    const item=make('div','');item.append(make('small',label),make('strong',value.toLocaleString()));return item;
  }));
  const trends=el('scanTrends');trends.replaceChildren();
  for(const r of data.breakdown)trends.append(make('p',r.country+' · '+r.total+' scans · '+Math.round(100*r.named/r.total)+'% named · '+r.unverified+' unverified'));
  for(const [title,rows] of [['Most scanned',data.top],['Missing names by barcode',data.missing]]){
    trends.append(make('h3',title));for(const r of rows)trends.append(make('p',[r.total+' ×',r.country,r.name,r.barcode].filter(Boolean).join(' · ')));
    if(!rows.length)trends.append(make('p','No scans in this period.'));
  }
  const hint=el('scanHelp');
  hint.hidden=data.total>0;
  hint.textContent=s.total?'No scans match these filters. Choose All scans and clear the search field.':
    'No scans received for this period and country. Scan with the latest scanner at '+location.origin+' or check Dashboard sync on your device. Earlier local history is excluded.';
  el('scanRows').replaceChildren(...data.rows.map(r=>{
    const b=make('button','');
    b.append(make('small',date(r.at)+' · '+r.country+' · '+r.method),make('bdi',[r.corrected||r.name||'Unknown product',r.correctedCode||r.barcode].filter(Boolean).join(' · ')),
      make('span',(r.reported?'Flagged · ':'')+(r.decision==='pending'?reportedResult(r):'Admin · '+r.decision)+' ›'));
    b.onclick=()=>openReview(r);return b;
  }));
  el('scanRange').textContent=data.total?(scanOffset+1)+'–'+(scanOffset+data.rows.length)+' of '+data.total:'No matching scans';
  el('scanPrev').disabled=!scanOffset;el('scanNext').disabled=scanOffset+20>=data.total;
}
let loadingScans=0;
async function loadScans(reset=true){
  const request=++loadingScans;
  try{
    await scans(reset);
    if(request===loadingScans&&el('scanStatus').textContent.startsWith('Refresh failed'))el('scanStatus').textContent='';
  }catch(e){
    if(request===loadingScans)el('scanStatus').textContent='Refresh failed. '+e.message;
  }
}
function refreshRecent(){
  if(!document.hidden&&!scanOffset&&!el('scanDialog').open&&!el('scanRows').contains(document.activeElement))loadScans(false);
}
setInterval(refreshRecent,15000);
document.addEventListener('visibilitychange',refreshRecent);
el('cancelReview').onclick=()=>el('scanDialog').close();
el('scanForm').addEventListener('invalid',()=>{el('optionalFields').open=true},true);
el('scanForm').onsubmit=async event=>{
  event.preventDefault();const {id,version,seq}=reviewing;
  const changes={id,version,seq,publicName:el('publicName').value,decision:el('decision').value};
  const fields={name:'editName',barcode:'editCode',evidence:'evidence',note:'reviewNote'};
  const initial={name:version?reviewing.corrected:reviewing.name,barcode:version?reviewing.correctedCode:reviewing.barcode,evidence:reviewing.evidence,note:reviewing.note};
  for(const [field,input] of Object.entries(fields)){
    if(el(input).value!==initial[field])changes[field]=el(input).value;
  }
  el('saveReview').disabled=true;
  try{
    await api('scans/review',{method:'POST',headers:{'Content-Type':'application/json','X-KosherLens-Action':'review'},
      body:JSON.stringify(changes)});
    if(reviewing.id===id)el('scanDialog').close();
    el('scanStatus').textContent=el('editCode').value?'Scan and country barcode status updated.':'Scan updated. Add a barcode for future matches.';
    await loadScans(false);
  }catch(e){el('reviewError').textContent=e.message}
  finally{el('saveReview').disabled=false}
};
for(const id of ['scanMode','scanCountry','scanDays'])el(id).onchange=()=>loadScans();
el('reloadScans').onclick=()=>loadScans();
el('scanQuery').oninput=()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>loadScans(),220)};
el('scanNext').onclick=()=>{scanOffset+=20;loadScans(false)};
el('scanPrev').onclick=()=>{scanOffset=Math.max(0,scanOffset-20);loadScans(false)};
loadScans();
