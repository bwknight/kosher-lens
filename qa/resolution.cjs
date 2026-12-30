const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const policy=require('../KosherLens/Web/resolution.js');
const seed=require('../KosherLens/Web/product-data.js');
const {normalize,createStore}=require('../server/product-store.cjs');
const today='2026-12-30',approved={decision:'kosher'},blocked={decision:'not-kosher'};
for(const pack of [seed.peanut,...seed.snacks]){
  assert(normalize(pack.code));
  const local={code:pack.code,name:pack.name,...policy.packageListing(pack,today)};
  assert.equal(local.type,'listed');
  assert.equal(policy.decide(local,approved,{restricted:true}).type,'listed');
  assert.equal(policy.decide(local,blocked).type,'negative');
  assert.equal(policy.decide(local,approved,{preferences:true}).type,'review');
  assert.equal(policy.packageListing(pack,today,{marks:[{name:'other',score:.99}]}).type,'review');
  assert.equal(policy.packageListing(pack,'2027-03-01').type,'review');
}
const ctx=vm.createContext({});
vm.runInContext(fs.readFileSync(__dirname+'/../KosherLens/Web/shelf.js','utf8'),ctx);
let total=0;
for(let size=1;size<=40;size++){
  const tracks=Array.from({length:size},()=>({tries:0}));
  for(let frame=1;frame<=24;frame++)for(const [i,t] of tracks.entries()){
    const scheduled=i%Math.ceil(size/5)===frame%Math.ceil(size/5);
    const read=ctx.readTrack(t,scheduled,false,rotate=>{if(rotate)t.tries++;return ''},true,frame*420);
    Object.assign(t,read);
  }
  for(const t of tracks){assert(t.tries>0);total++}
}
assert.equal(total,820);
assert.equal(policy.decide({type:'review',status:'Barcode read'},{listing:{finding:'listed',name:'Test',links:['https://test.invalid']}}).type,'listed');
assert.equal(policy.decide({type:'review',status:'Barcode read'},{listing:{finding:'listed',links:['https://test.invalid']}},{restricted:true}).type,'review');
assert.equal(policy.decide({type:'listed',basis:'manufacturer'},{listing:{finding:'warning'}}).type,'review');
const prev={attempts:1,readAt:100,code:seed.peanut.code};
for(const [continuous,time,expected] of [[true,520,prev.code],[false,520,''],[true,3000,'']])
  assert.equal(ctx.readTrack(prev,false,false,null,continuous,time).code,expected);
assert(!ctx.readTrack(prev,true,false,()=>'',true,520).code);
assert(ctx.readTrack(prev,true,false,()=>seed.snacks[0].code,true,520).reset);
const dir=fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(),'kl-store-'));
try{
  const data={},release={hash:'a',data:{versions:{IT:{},IL:{version:'A'},CO:{}},ajRows:[]},
    lists:{IT:[],CO:[],IL:[]},italy:{note:[]},vision:[]};
  let store=createStore(dir);
  const v=store.refresh(release,data);
  const rows=store.snapshot('IL').rows;
  assert(rows.some(([code])=>code===normalize(prev.code)));
  assert(store.snapshot('IL',v).unchanged);assert.deepEqual(store.snapshot('IT').rows,[]);
  store.close();store=createStore(dir);
  assert.equal(store.refresh(release,data),v);
  assert.deepEqual(store.snapshot('IL').rows,rows);
  assert.notEqual(store.refresh({...release,hash:'b'},data),v);
  assert.throws(()=>store.snapshot('invalid'));store.close();
}finally{fs.rmSync(dir,{recursive:true,force:true})}
console.log('Public catalog restart, guarded decisions and 820 rotation positions passed');
