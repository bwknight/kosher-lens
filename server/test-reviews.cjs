const vm=require('node:vm'),assert=require('node:assert/strict'),fs=require('node:fs');
let calls=0;
const ctx=vm.createContext({market:'IL',byGTIN:{},scanLog:{
  endpoint:()=>'https://example.org',
  productStatus:async country=>{calls++;return {decision:country==='IL'?'kosher':'not-kosher'}}
}});
vm.runInContext(fs.readFileSync(__dirname+'/../KosherLens/Web/shelf.js','utf8'),ctx);
(async()=>{
  const check=ctx.shelfReviews(), a={code:'8005613000005',type:'review',status:'Barcode read'};
  const pending=check(a);
  assert.equal(pending.ready,check(a).ready);
  await pending.ready;
  assert.equal(check(a).type,'listed');
  assert.equal(calls,1);
  ctx.regional=()=>true;
  assert.equal(check(a).type,'review');
  ctx.regional=()=>null;
  ctx.market='AR';
  await check(a).ready;
  assert.equal(check(a).type,'negative');
  assert.equal(calls,2);
  ctx.market='IT';ctx.byGTIN['08005613000005']=[[0,'sample']];
  assert.equal(ctx.applyShelfReview(a,{decision:'kosher'}).type,'review');
  assert.equal(ctx.applyShelfReview({...a,type:'listed'},{decision:'not-kosher'}).type,'review');
  assert.equal(ctx.applyShelfReview(a,null).status,'Unverified');
  ctx.market='IL';
  assert.equal(ctx.applyShelfReview(a,{decision:'kosher',previousScan:true}).type,'review');
  ctx.scanLog.productStatus=async()=>{throw Error('offline')};
  const offline=ctx.shelfReviews();
  await offline(a).ready;
  assert.equal(offline(a).type,'review');
  console.log('Shelf review tests passed');
})().catch(e=>{console.error(e);process.exitCode=1});
