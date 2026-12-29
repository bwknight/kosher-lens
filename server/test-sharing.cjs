const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const values=new Map(),requests=[];
const env={
 crypto:require('node:crypto'),location:{origin:'http://127.0.0.1:43871'},market:'IL',
 window:{webkit:{messageHandlers:{catalogUpdate:{}}},addEventListener(){}},
 localStorage:{getItem:k=>values.get(k),removeItem:k=>values.delete(k),setItem:(k,v)=>values.set(k,v)},
 document:{getElementById(){return null}},URL,AbortController,show(){},button(){},esc:s=>s,
 clearTimeout(){},setTimeout(){},fetch:async(url,{body})=>{
   const rows=JSON.parse(body);requests.push({url,rows});
   return {ok:true,json:async()=>({received:rows.length})};
 }
};
vm.runInNewContext(fs.readFileSync('dist/analytics.js','utf8'),env);
const log=env.scanLog;
(async()=>{
 log.configure('https://scanner.example/catalog/v1.json');
 log.begin('barcode','7290003643387');log.save('Sugar','Unverified','7290003643387');
 await log.sync();assert.equal(requests.length,1);assert(!("device" in requests[0].rows[0]));
 const first=requests.pop().rows[0];
 log.begin("barcode",first.barcode);log.save("Sugar","Unverified",first.barcode);
 await log.sync();assert.notEqual(requests.pop().rows[0].id,first.id);
 const session={shared:new Map()},box={name:'Sugar',code:'7290003643387',type:'review'};
 log.shelf({demo:true},{...box});
 const padded={...box,code:'0'+box.code};
 log.shelf(session,{...box});log.shelf(session,box);log.shelf(session,padded);
 assert.equal(padded.scanEvent,box.scanEvent);
 await log.sync();assert.equal(requests[0].url,'https://scanner.example/api/scans');
 assert.equal(requests[0].rows.length,1);assert.equal(requests[0].rows[0].method,'shelf');
 log.resume(box.scanEvent);log.save('Sugar','Kosher · user confirmed',box.code);
 await log.sync();assert.equal(requests[1].rows[0].id,requests[0].rows[0].id);
 assert.equal(requests[1].rows[0].seq,2);
 log.selectListing('DELICA milk chocolate');
 await log.sync();assert.equal(requests[2].rows[0].method,'selection');
 assert.equal(requests[2].rows[0].result,'unverified');
 log.save('DELICA milk chocolate','Kosher · user confirmed','');
 await log.sync();assert.equal(requests[3].rows[0].id,requests[2].rows[0].id);
 assert.equal(requests[3].rows[0].result,'user-confirmed');
 log.begin('photo');log.save('Photo','Unverified','');
 log.configure('https://another.example/catalog/v1.json');
 await log.sync();assert.equal(requests.length,4);log.configure("https://scanner.example/catalog/v1.json");await log.sync();assert.equal(requests.length,5);
 log.resume(padded.scanEvent);
 log.save('Sugar','Not kosher · user confirmed',padded.code);
 await log.sync();
 const correction=requests.at(-1).rows[0];
 assert.equal(correction.seq,3);assert.equal(correction.id,requests[0].rows[0].id);
 assert.equal(correction.barcode,box.code);assert.equal(correction.result,'user-rejected');
 assert(!('server' in correction));
 log.shelf(session,{...box,adminReviewed:true});
 await log.sync();assert.equal(requests.length,6);
 const fresh={shared:new Map()},item={code:box.code,name:'Sugar',type:'review'};
 log.shelf(fresh,item);await log.sync();
 log.shelf(fresh,{...item,adminReviewed:true,name:'Reviewed sugar'});
 await log.sync();assert.equal(requests.at(-1).rows[0].result,'admin-reviewed');
 assert.equal(requests.at(-1).rows[0].id,item.scanEvent.id);
 assert.equal(requests.at(-1).rows[0].seq,2);
 env.historyList=()=>{};
 const flagBox={name:'Sugar',code:box.code,type:'review'};
 log.shelf({shared:new Map()},flagBox);
 log.resume(flagBox.scanEvent);
 env.hist=[{scanEvent:log.save('Sugar','Unverified',box.code)}];
 log.flag(0);
 log.save('Sugar','Not kosher · user confirmed',box.code);
 await log.sync();
 const flagged=requests.at(-1).rows[0];
 assert.equal(flagged.reported,true);assert.equal(flagged.seq,4);
 assert.equal(flagged.result,'user-rejected');
 log.begin('barcode',box.code);
 env.hist=[{scanEvent:log.save('Sugar','Unverified',box.code)}];
 log.save('Sugar','Kosher · user confirmed',box.code);
 log.flag(0);await log.sync();
 assert.equal(requests.at(-1).rows[0].result,'user-confirmed');
 assert.equal(requests.at(-1).rows[0].reported,true);
 let response={decision:'not-kosher'};
 env.fetch=async()=>({ok:true,json:async()=>response});
 await log.productStatus('IL',box.code);
 env.fetch=async()=>{throw Error('offline')};
 const last=await log.productStatus('IL','0'+box.code);
 assert(last.unavailable&&last.previousScan);
 assert.equal(await log.productStatus('AR',box.code),null);
 env.fetch=async()=>({ok:true,json:async()=>({})});
 assert.equal(await log.productStatus('IL',box.code),null);
 env.fetch=async()=>{throw Error('offline')};
 assert.equal(await log.productStatus('IL',box.code),null);
 console.log('Automatic reporting, repeat scans, native server isolation, demo exclusion and shelf deduplication passed');
})().catch(e=>{console.error(e);process.exitCode=1});
