const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const read=p=>fs.readFileSync(__dirname+'/../KosherLens/Web/'+p+'.js','utf8');
const app=read('app');
let release,terminated=0;
const mark={name:'OU',score:.97,designation:'D'};
const ctx=vm.createContext({location:{origin:'https://example.invalid'},market:'IL',
  Tesseract:{async createWorker(){return {setParameters:async()=>{},terminate(){terminated++},
    recognize(){return new Promise(r=>release=r)}}}}});
for(const p of ['resolution','signals','shelf-reader','visual'])vm.runInContext(read(p),ctx);
vm.runInContext(app.slice(app.indexOf('function valid('),app.indexOf('function photo('))+
  app.slice(app.indexOf('function photoCodes('),app.indexOf('function multiplePhotoCodes(')),ctx);
const code='7290004127800',data={marks:[mark],code,text:'Kosher\nDairy'};
const before={code,name:'Cheese',status:'Barcode read',type:'review'};
const state={};
const decide=()=>ctx.resolveScan(before,null,ctx.shelfObservation({code,observations:state}));
ctx.addShelfObservation(state,data);assert.equal(decide().type,'review');
ctx.addShelfObservation(state,data);assert.equal(decide().basis,'label');
assert.equal(ctx.resolveScan(before,{decision:'not-kosher'},ctx.shelfObservation({code,observations:state})).type,'negative');
assert(ctx.shelfObservation({observations:state,code:'7290000446547'}).warning);
ctx.addShelfObservation(state,{...data,text:'Certification revoked'});assert.equal(decide().type,'review');
vm.runInContext(read('product-data')+app.slice(app.indexOf('function peanutJar('),app.indexOf('function jarSuggestion(')),ctx);
ctx.today=()=> '2026-12-30';
const front={text:'B&D Natural Peanut Butter 350 g',marks:[{name:'Badatz Yerushalayim',score:.96}]};
const surface={observations:{}};
const frontId=()=>ctx.observedProduct(surface,ctx.shelfObservation(surface));
ctx.addShelfObservation(surface.observations,front);
assert(!frontId());
ctx.addShelfObservation(surface.observations,front);
assert.equal(frontId(),'7290000446547');
ctx.addShelfObservation(surface.observations,{...front,text:'Crunchy 450g'});
assert(!frontId());
const digits={};
const print={text:'EAN: '+code,marks:[]};
ctx.addShelfObservation(digits,print);
assert.equal(ctx.observedProduct({observations:digits},{}),'');
ctx.addShelfObservation(digits,print);
assert.equal(ctx.observedProduct({observations:digits},{}),code);
assert.equal(ctx.observedProduct({observations:digits},{warning:true}),'');
const multi={};ctx.addShelfObservation(multi,{...data,text:'Barcode: 7290000446547'});assert(multi.warning);
assert(!ctx.labelMatch({fromPhoto:true,n:code,...data,marks:[mark,{...mark,designation:'Pareve'}]}));
assert(ctx.labelMatch({fromPhoto:true,n:code,...data,marks:[mark,{...mark,name:'OK'}]}));
assert(!ctx.labelMatch({fromPhoto:true,n:code,...data,text:'Not kosher dairy'}));
const ref=[{name:'Cheese',vector:[1000,0]}];
assert.equal(ctx.referenceScores(ref,[0,1000],[[1000,0]])[0].name,'Cheese');
(async()=>{
  const reader=ctx.createShelfReader('IL',()=>true);
  const old={code,image:{},observations:{frames:0}};
  let tracked=old;
  const pending=reader.read(old,()=>tracked);
  await new Promise(r=>setImmediate(r));
  tracked={code:'7290000446547',observations:{frames:0}};
  release({data:{text:'Kosher Dairy'}});await pending;
  assert.equal(old.observations.frames,0);assert.equal(tracked.observations.frames,0);
  reader.close();assert.equal(terminated,1);
  console.log('Local shelf OCR consensus, seal conflicts, scene changes and embedding views passed');
  const memory=new Map();
  let origin='https://scanner.invalid',offline=false,requests=0;
  const snapshot={revision:'a'.repeat(64),country:'IL',version:'A',rows:[
    ['0'+code,'Example','import','2026-12-30','31/12/2027',3,'IL:3']
  ]};
  const client={window:{addEventListener(){}},document:{addEventListener(){}},setInterval(){},
    localStorage:{getItem:k=>memory.get(k)||null,setItem:(k,v)=>memory.set(k,v)},
    scanLog:{endpoint:()=>origin},listVersions:{IL:{version:'A'}},setTimeout,clearTimeout,AbortController,
    fetch:async(url,options)=>{
      requests++;if(offline)throw Error('offline');
      const req=JSON.parse(options.body);
      return {ok:true,json:async()=>req.revision?{unchanged:true}:snapshot};
    }};
  const open=()=>vm.runInNewContext(read('product-sync')+';packCatalog',{...client});
  const first=open();
  await Promise.all([first.sync('IL'),first.sync('IL')]);assert.equal(requests,1);
  assert.equal(first.get('IL',code).id,3);
  await first.sync('IL');assert.equal(first.get('IL',code).id,3);
  offline=true;
  const restart=open();await restart.sync('IL');
  assert.equal(restart.get('IL',code).id,3);
  client.listVersions.IL.version='B';assert(!restart.get('IL',code));
  client.listVersions.IL.version='A';origin='https://different.invalid';
  assert(!restart.get('IL',code));assert(!restart.get('IT',code));
  console.log('Coalesced catalog sync, offline restart, revision and server boundaries passed');
})().catch(e=>{console.error(e);process.exitCode=1});
