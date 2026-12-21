const fs=require("fs"),assert=require("assert");
const dir=process.env.KL_STATE=fs.mkdtempSync("/tmp/kl-views-");
try{
 const c=require("./catalog-admin.cjs"),hash=c.active.hash;
 const row={country:"IL",name:"Sample",barcode:"7290003643387",vector:[1000,...Array(255).fill(0)],status:"Kosher"};
 for(const patch of [{country:"ZZ"},{barcode:"111"},{name:"<tag>"},{vector:[1]}])assert.throws(()=>c.stageViews([{...row,...patch}],hash));
 assert.throws(()=>c.stageViews([row,{...row,name:"Other"}],hash));
 c.stageViews([row,row],hash);assert.equal(c.active.hash,hash);
 c.decide("publish",c.status().pending);
 const views=c.active.data.coCatalog.reviewedViews;
 assert.equal(views.length,1);assert(!views[0].status);assert.throws(()=>c.stageViews([row],hash));
 assert.throws(()=>c.rollback(hash));c.rollback(c.active.hash);assert.equal(c.status().pending,hash);
 c.decide("publish",hash);assert.equal(c.active.hash,hash);
 console.log("Contribution review, isolation, deduplication and publication passed");
}finally{fs.rmSync(dir,{recursive:true,force:true})}