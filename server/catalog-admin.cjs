const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),z=require('node:zlib');
const {build,root}=require('./release.cjs');
const {countries,check,ilMeta}=require('./check-sources.cjs');
const stateDir=path.resolve(process.env.KL_STATE||path.join(__dirname,'../catalog-state'));
const staging=path.resolve(process.env.KL_STAGING||path.join(__dirname,'../staging/Web'));
fs.mkdirSync(stateDir,{recursive:true,mode:0o700});
function store(file,data){
  const dest=path.join(stateDir,file),temp=dest+'.'+crypto.randomUUID();
  fs.writeFileSync(temp,data,{mode:0o600});fs.renameSync(temp,dest);
}
function load(file,fallback){
  try{return JSON.parse(fs.readFileSync(path.join(stateDir,file),'utf8'))}
  catch(e){if(e.code==='ENOENT')return fallback;throw e}
}
function failure(message,status=400){throw Object.assign(Error(message),{status})}
function digest(value){return crypto.createHash('sha256').update(value).digest('hex')}
function openRelease(payload){
  const data=JSON.parse(payload),assets=new Map();
  if(payload.length>32000000||Buffer.byteLength(payload)>32000000||data.schema!==1||!/^\d{4}-\d\d-\d\d$/.test(data.ajDate)||!data.ajRows.length)failure('Catalog is incompatible with the phone.');
  for(const [name,encoded] of Object.entries(data.files)){
    if(!/^(?:italy\.json|colombia\.json|vision\/index\.json|index\.bin|r\d{1,4}\.bin)$/.test(name))failure('Unexpected catalog file.');
    assets.set(name,Buffer.from(encoded,'base64'));
  }
  const json=n=>JSON.parse(assets.get(n));
  const zipped=n=>JSON.parse(z.gunzipSync(assets.get(n),{maxOutputLength:32000000}));
  const italy=json('italy.json'),co=json('colombia.json'),index=zipped('index.bin'),vision=json('vision/index.json');
  const chunks=[...assets.keys()].filter(n=>/^r\d+\.bin$/.test(n)).sort((a,b)=>parseInt(a.slice(1))-parseInt(b.slice(1)));
  const il=chunks.flatMap((n,i)=>{if(n!=='r'+i+'.bin')failure('Missing registry segment');const batch=zipped(n);if(!batch.length||batch.length>1000||(i<chunks.length-1&&batch.length!==1000))failure("Invalid registry segment size");return batch});
  if(index.length!==il.length||!il.length||!co.length||!italy.prodotti.length)failure('Missing or incomplete product list.');
  if(index.some((row,i)=>il[i].length!==14||![4,6].includes(row.length)||row.some((x,j)=>x!==il[i][[0,1,2,7,3,4][j]])))failure('Registry search index is out of sync.');
  const lists={IT:italy.prodotti,CO:co,IL:il};
  for(const [k,list] of Object.entries(lists)){
    const v=data.versions[k];if(v.rows!==list.length||!/^\d{4}-\d\d-\d\d$/.test(v.date)||v.source!==countries[k][2])failure('Invalid source metadata for '+k);
    const hash=crypto.createHash('sha256'),names=k==='IT'?['italy.json']:k==='CO'?['colombia.json']:['index.bin',...chunks.slice().sort()];
    for(const n of names)hash.update(assets.get(n));
    if(hash.digest('hex').slice(0,12)!==v.version)failure('Regenerate the version index for '+k);
  }
  for(const [code,rows] of Object.entries(data.codes))for(const [i] of rows){
    if(!italy.prodotti[i]?.codici?.some(c=>String(c).padStart(14,'0')===code))failure('Barcode index points to the wrong product.');
  }
  for(const [i] of vision)if(!italy.prodotti[i])failure('Invalid visual reference.');
  assets.set('versions.js','const listVersions='+JSON.stringify(data.versions)+';const byGTIN='+JSON.stringify(data.codes)+';');
  assets.set('country-data.js','const identities='+JSON.stringify(data.identities)+';');
  assets.set('catalog.js','const coCatalog='+JSON.stringify(data.coCatalog)+';');
  assets.set('ajdut.js',"const ajdutLookup=(()=>{const m=new Map("+JSON.stringify(data.ajRows)+");return n=>{if(typeof n!=='string')return null;const r=m.get(n.padStart(14,'0'));return r?{name:r[1],note:r[2],source:'https://kosher.org.ar/producto/'+encodeURIComponent(r[0]),date:"+JSON.stringify(data.ajDate)+",authority:'Ajdut'}:null}})();");
  return {payload,hash:digest(payload),data,assets,lists,italy,index,vision};
}
function records(r){
  const out=new Map();
  function add(country,group,id,label,value){
    const base=JSON.stringify([country,group,id]);let key=base,i=1;
    while(out.has(key))key=base+'#'+(++i);
    out.set(key,{country,group,label,value});
  }
  for(const v of r.data.coCatalog.reviewedViews||[])add(v.country,'Reviewed view',digest(JSON.stringify(v.vector)),v.name,{name:v.name,barcode:v.barcode,view:digest(JSON.stringify(v.vector)).slice(0,12)});
  for(const x of r.lists.IT)add('IT','Product',x.id,[x.marca,x.nome,x.formato].filter(Boolean).join(' '),x);
  for(const x of r.lists.CO)add('CO','Product',[x.brand,x.name,x.maker],[x.brand,x.name].join(' '),x);
  for(const x of r.lists.IL)add('IL','Import record',[x[0],x[2],x[6]],x[0]||x[1],x);
  for(const [code,x] of r.data.ajRows)add('AR','Barcode',code,x[1],x);
  for(const [country,v] of Object.entries(r.data.versions))add(country,'Source metadata',country,v.authority,v);
  for(const [country,rows] of Object.entries(r.data.identities))for(const [id,x] of Object.entries(rows))add(country,'Identity reference',id,x[0],x);
  for(const [k,v] of Object.entries(r.italy))if(k!=='prodotti')add('IT','Guide information',k,k,v);
  for(const [k,v] of Object.entries(r.data.codes))add('IT','Barcode index',k,k,v);
  // Index-only changes are reported even when the associated product text is identical.
  for(const [country,label,value] of [['IL','Registry search index',r.index],['IT','Visual index',r.vision],['CO','Visual references',r.data.coCatalog]])add(country,'Index',label,label,digest(JSON.stringify(value)));
  add('AR','Source metadata','date','Ajdut snapshot date',r.data.ajDate);
  return out;
}
function diff(a,b){
  const old=records(a),next=records(b),result=[];
  for(const k of new Set([...old.keys(),...next.keys()])){
    const x=old.get(k),y=next.get(k);
    if(JSON.stringify(x?.value)===JSON.stringify(y?.value))continue;
    const {country,group,label}=y||x;
    result.push({country,group,label,kind:!x?'Added':!y?'Removed':'Changed',before:x?.value??null,after:y?.value??null});
  }
  return result;
}
let state=load('state.json',{active:null,pending:null,history:[]}),checks=load('checks.json',{}),checking=false;
function readRelease(hash){const p=fs.readFileSync(path.join(stateDir,hash+'.json'),'utf8');if(digest(p)!==hash)throw Error('Catalog integrity check failed');return openRelease(p)}
function persist(r){store(r.hash+'.json',r.payload)}
function commit(s){store('state.json',JSON.stringify(s));state=s}
let active=state.active?readRelease(state.active):openRelease(build().payload);
if(!state.active){persist(active);commit({...state,active:active.hash})}
let pending=state.pending?readRelease(state.pending):null,changes=pending?diff(active,pending):[];
function stage(){
  if(pending)failure('Review or reject the existing candidate first.',409);
  if(!fs.existsSync(path.join(staging,'versions.js')))failure('Place the prepared catalog files in staging/Web first.');
  const data=JSON.parse(build(staging).payload);
  if(active.data.coCatalog.reviewedViews)data.coCatalog.reviewedViews=active.data.coCatalog.reviewedViews;
  stageData(data);
}
function stageViews(rows,expected){
  if(expected!==active.hash||pending)failure('Refresh the dashboard and finish any pending review first.',409);
  if(!Array.isArray(rows)||!rows.length||rows.length>180)failure('Select 1 to 180 examples.');
  const data=JSON.parse(active.payload),views=data.coCatalog.reviewedViews??=[];
  const known=new Map(views.map(v=>[v.country+JSON.stringify(v.vector),v]));
  for(const row of rows){
    const {country,name,barcode,vector}=row||{};
    if(typeof country!=="string"||!Object.hasOwn(countries,country)||typeof name!=="string"||!name.trim()||name.length>180||/[<>\x00-\x1f]/.test(name)||
      typeof barcode!=="string"||!/^(?:\d{8}|\d{12,14})$/.test(barcode)||/^0+$/.test(barcode)||[...barcode].reverse().reduce((s,x,i)=>s+Number(x)*(i%2?3:1),0)%10||
      !Array.isArray(vector)||vector.length!==256||!vector.every(Number.isInteger)||Math.abs(Math.hypot(...vector)-1000)>12)
      failure('Each example needs a valid barcode, name, country and photo fingerprint.');
    const key=country+JSON.stringify(vector),prior=known.get(key);
    if(prior){
      if(prior.name!==name.trim()||prior.barcode!==barcode)failure('Conflicting labels for the same photo.');
      continue;
    }
    const entry={country,name:name.trim(),barcode,vector};
    views.push(entry);known.set(key,entry);
  }
  stageData(data);
}
function stageData(data){
  const r=openRelease(JSON.stringify(data));
  require('./catalog-quality.cjs').audit(r);
  if(r.hash===active.hash)failure('The staged catalog matches the published catalog.',409);
  const d=diff(active,r);if(!d.length)failure('No reviewable catalog changes.',409);
  persist(r);commit({...state,pending:r.hash});pending=r;changes=d;
}
function rollback(expected){
  const prior=state.history.find(h=>h.action==="publish"&&h.hash===active.hash)?.previous;
  if(!prior||pending||expected!==active.hash)failure('No previous release available or state changed.',409);
  stageData(readRelease(prior).data);
}
function decide(action,expected){
  if(!pending||pending.hash!==expected)failure('This candidate changed. Refresh before reviewing.',409);
  const entry={action,previous:active.hash,hash:pending.hash,time:new Date().toISOString(),changes:changes.length};
  const selected=action==='publish'?pending:active;
  if(action==='publish')require('./catalog-quality.cjs').audit(selected);
  commit({active:selected.hash,pending:null,history:[entry,...state.history].slice(0,100)});
  active=selected;pending=null;changes=[];
}
async function checkSources(){
  if(checking)failure('Source checks are already running.',409);
  checking=true;
  try{
    const seen=new Map(),next={};
    await Promise.all(Object.entries(countries).map(async ([k,[,,url]])=>{
      if(!seen.has(url))seen.set(url,check(k,url));
      let message=await seen.get(url);
      if(k==='IL'){const date=await check(k,ilMeta);message+=' · registry metadata '+date}
      next[k]={time:new Date().toISOString(),message};
    }));
    store('checks.json',JSON.stringify(next));checks=next;
  }finally{checking=false}
}
function expiryReport(){
  const today=new Date().toLocaleDateString("sv-SE",{timeZone:"Asia/Jerusalem"});
  const limit=new Date(Date.parse(today)+30*86400000).toISOString().slice(0,10);
  let expired=0,soon=0;const records=[];
  for(const r of active.lists.IL){
    const date=r[7].split("/").reverse().join("-");
    if(date<today)expired++;
    else if(date<=limit){soon++;records.push({date,name:r[0],certificate:r[6]})}
  }
  return {expired,soon,records:records.sort((a,b)=>a.date.localeCompare(b.date)).slice(0,20)};
}
function status(){return {expiry:expiryReport(),active:active.hash,pending:pending?.hash,total:changes.length,checking,history:state.history,countries:Object.entries(countries).map(([id,[name,authority,url]])=>({id,name,authority,url,snapshot:active.data.versions[id]?.date||(id==='AR'?active.data.ajDate:null),check:checks[id]}))}}
module.exports={get active(){return active},get changes(){return changes},stage,rollback,stageViews,decide,checkSources,status,root};
