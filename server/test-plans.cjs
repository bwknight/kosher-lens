const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const {verify}=require('./play.cjs');
(async()=>{
 const now=Date.UTC(2026,11,22),day=86400000;
 const token='test_1234567890';
 const calls=[];
 let row={purchaseState:0,consumptionState:0,purchaseTimeMillis:String(now-day),acknowledgementState:0};
 const request=async(path,post)=>{if(post)calls.push(path);return row};
 const pass=()=>verify({product:'kl_travel14',token},request,now);
 assert.deepEqual(await pass(),{tier:'travel',until:now+13*day});
 assert.match(calls.pop(),/:acknowledge$/);
 for(const state of [1,2]){row.purchaseState=state;assert.equal((await pass()).tier,'free')}
 row.purchaseState=0;row.purchaseTimeMillis=String(now-day*14);
 assert.equal((await pass()).tier,'free');assert.match(calls.pop(),/:consume$/);
 row={subscriptionState:'SUBSCRIPTION_STATE_ACTIVE',acknowledgementState:'ACKNOWLEDGEMENT_STATE_PENDING',
   lineItems:[{productId:'kl_pro',offerDetails:{basePlanId:'annual'},expiryTime:new Date(now+day).toISOString()}]};
 const pro=()=>verify({product:'kl_pro',token},request,now);
 assert.equal((await pro()).tier,'pro');assert.match(calls.pop(),/:acknowledge$/);
 row.acknowledgementState='ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED';
 for(const status of ['PENDING','ON_HOLD','PAUSED','EXPIRED','ACTIVE','CANCELED','IN_GRACE_PERIOD']){
   row.subscriptionState='SUBSCRIPTION_STATE_'+status;
   assert.equal((await pro()).tier,['ACTIVE','CANCELED','IN_GRACE_PERIOD'].includes(status)?'pro':'free');
 }
 row.lineItems[0].offerDetails.basePlanId='other';assert.equal((await pro()).tier,'free');
 row.lineItems[0].offerDetails.basePlanId='monthly';row.lineItems[0].expiryTime=new Date(now).toISOString();
 assert.equal((await pro()).tier,'free');
 assert.equal(calls.length,0);
 const script=fs.readFileSync('dist/plans.js','utf8'),header={},storage={};
 const plain={};vm.runInNewContext(script,plain);assert.equal(plain.plans,null);
 let reply={tier:'free'},html='';
 const ctx={setInterval(){},crypto:globalThis.crypto,Date,document:{querySelector:()=>header,addEventListener(){}},
   localStorage:{getItem:k=>storage[k],setItem:(k,v)=>storage[k]=v},
   webkit:{messageHandlers:{billing:{postMessage:async()=>reply}}},run:0,
   show:(name,body)=>html=body,button:x=>x,link:()=>'',esc:String};
 vm.runInNewContext(script,ctx);
 const p=ctx.plans;
 await p.refresh();
 assert.equal(p.paid(),false);
 const shelf=fs.readFileSync('dist/shelf.js','utf8');
 vm.runInNewContext(shelf.slice(shelf.indexOf("function shelfCredit"),shelf.indexOf("async function liveShelf")),ctx);
 const shared={credit:'shelf1'};
 for(let i=0;i<20;i++)assert(ctx.shelfCredit(shared));
 assert(ctx.shelfCredit({},true));
 assert.match(header.textContent,/9 of 10/);
 for(let i=1;i<=9;i++)assert(p.use('img'+i));
 assert(!p.available('new'));assert(!p.use('new'));assert(p.use('img1'));
 assert.match(header.textContent,/0 of 10/);
 reply={tier:'free',prices:{annual:'₪79.90',monthly:'₪12.90',travel:'₪9.90'}};
 await p.open();assert.match(html,/79.90/);assert.match(html,/Restore purchases/);
 reply={notice:'Pending'};await p.open('monthly');assert(!p.paid());
 reply={tier:'travel',until:Date.now()+10000};await p.refresh();assert(p.use('new'));
 reply.until=Date.now()-5;await p.refresh();assert(!p.paid());
 reply={tier:'pro'};await p.open('restore');assert(p.paid());
 reply={tier:'free'};await p.refresh();assert(!p.available('new'));
 storage['kl-advanced-v1']=JSON.stringify({month:'2001-01',ids:Array(10).fill('x')});
 assert(p.available('new'));
 console.log('Store verification, renewal, grace, expiry, shared shelf and photo allowance, restoration and web isolation passed');
})().catch(e=>{console.error(e);process.exitCode=1});
