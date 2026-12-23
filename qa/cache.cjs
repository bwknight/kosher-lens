const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {Readable}=require('node:stream');
const {execFileSync}=require('node:child_process');
const code='7290004127800';
process.env.OPENAI_API_KEY='mock';
process.env.KL_AI_DAILY_LIMIT='50';
const folder=process.env.KL_STATE=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'kl-cache-'));
const ai=require('../server/ai.cjs'),scans=require('../server/scans.cjs'),cache=scans.aiCache;
let calls=0,clock=Date.now(),rev='v1',fail=false;
Date.now=()=>clock;
cache.setRevision(()=>rev);
function query(country='IL',barcode=code,photo=false){
  const pixels=Buffer.alloc(4+32*32*3);pixels.writeUInt16BE(32);pixels.writeUInt16BE(32,2);
  const req=Readable.from(photo?[pixels]:[]);
  req.headers={'content-type':'application/octet-stream','x-ai-consent':'yes'};
  return ai.run(req,new URLSearchParams({country,barcode,mode:'product'}),async()=>{
    calls++;
    await new Promise(resolve=>setTimeout(resolve,10));
    if(fail)throw Error('unavailable');
    const product={name:photo?'private':'Example',manufacturer:'Maker',code:'',mark:'',unclear:country==='GB',finding:'unknown'};
    return {ok:true,json:async()=>({status:'completed',usage:{input_tokens:100,output_tokens:50},
      output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(product)}]}]})};
  });
}
const list=()=>cache.list(new URLSearchParams());
async function test(){
  const [a,b]=await Promise.all([query(),query('IL','0'+code)]);
  assert.equal(calls,1);assert.equal(a.name,b.name);
  assert.equal((await query()).cached,true);assert.equal(calls,1);
  assert.equal(list().calls,2);assert.equal(list().micros,5600);
  assert.equal(cache.read('IL',code).manufacturer,'Maker');assert.equal(list().calls,2);
  assert.equal(ai.stats().calls,1);
  execFileSync(process.execPath,['-e',`
    const c=require('./server/scans.cjs').aiCache;c.setRevision(()=>'v1');
    require('node:assert/strict').equal(c.read('IL','7290004127800').name,'Example');
  `],{env:{...process.env,KL_STATE:folder}});
  await query('US');assert.equal(calls,2);
  await query('IL',code,true);assert.equal(calls,3);
  assert(!JSON.stringify(list()).includes('private'));
  await query('GB');assert((await query('GB')).cached);assert.equal(calls,4);
  clock+=3600001;await query('GB');assert.equal(calls,5);
  clock+=86400001;await query();assert.equal(calls,6);
  rev='v2';assert(!cache.read('IL',code));await query();assert.equal(calls,7);
  const token=list().rows[0].token;
  cache.edit({token,action:'correct',name:'New name'});
  assert.throws(()=>cache.edit({token,action:'delete'}),{status:409});
  assert.equal((await query()).name,'New name');
  assert.deepEqual(scans.productStatus({country:'IL',barcode:code}),{});
  cache.edit({token:list().rows[0].token,action:'kosher',name:'Approved'});
  assert((await query()).reviewed);assert.equal(calls,7);
  assert.equal(scans.productStatus({country:'IL',barcode:code}).decision,'kosher');
  cache.edit({token:list().rows[0].token,action:'delete'});
  assert.deepEqual(scans.productStatus({country:'IL',barcode:code}),{});
  fail=true;await assert.rejects(query(),{status:502});assert(!cache.read('IL',code));
  fail=false;await query();assert.equal(calls,9);
  const request=require('../server/basket.cjs').request('IL','milk','en',[],ai.domains('IL'));
  await ai.shopping('IL',{...request,model:'ignored'},async(url,opts)=>{
    const body=JSON.parse(opts.body);
    assert.equal(body.model,'gpt-5.4');assert.equal(body.tools[0].type,'web_search');
    return {ok:true,json:async()=>({status:'completed',usage:{input_tokens:1000,input_tokens_details:{cached_tokens:200},output_tokens:150},output:[{type:'web_search_call'}]})};
  });
  const [basket,scan]=ai.calls(new URLSearchParams({days:'7'})).rows;
  assert.equal(basket.mode,'basket');assert.equal(basket.model,'gpt-5.4');assert.equal(basket.nano,14300000);
  assert.equal(scan.model,'gpt-6.3-astra');assert.equal(scan.nano,2800000);
  console.log('Cache reuse, restart, concurrency, country, privacy, TTL, revisions, overrides and failure recovery passed');
}
test().finally(()=>fs.rmSync(folder,{recursive:true,force:true}));
