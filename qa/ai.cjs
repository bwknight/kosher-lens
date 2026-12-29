const assert=require('node:assert/strict');
const {Readable}=require('node:stream');
const fs=require('node:fs');
process.env.KL_STATE=fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(),'ai-check-'));
process.env.OPENAI_API_KEY='mock-only';
process.env.KL_AI_DAILY_LIMIT='5';
const ai=require('../server/ai.cjs');
const code='7290004127800';
const value={name:'Test',mark:'',code:'',unclear:false,clearList:true,finding:'unknown',list:'Ingredients: flour, pork fat, salt',source:''};
function response(changes={},urls=[]){
  return {status:'completed',usage:{input_tokens:800,output_tokens:101},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({...value,...changes}),annotations:urls.map(url=>({type:'url_citation',url}))}]}]};
}
function req(buf,consent='yes'){
  const body=Readable.from(buf?[buf]:[]);
  body.headers={'x-ai-consent':consent,'content-type':'application/octet-stream'};
  return body;
}
async function test(){
  for(const s of ['pork-free','gelatin','animal fat','E471','may contain pork','pork flavour','plant-based lard','vegan, shrimp','no pork','pork (substitute)','pork, without','pork or beef','beef','שומן מן החי','ללא שומן חזיר','ג׳לטין','sin carne de cerdo','pork extract','pork, imitation','pork, ...']){
    assert.equal(ai.ingredient('Ingredients: '+s),'',s);
  }
  assert.equal(ai.ingredient('רכיבים: מלח, שומן חזיר, סוכר'),'שומן חזיר');
  assert.equal(ai.ingredient('ingredientes: sal, carne de cerdo'),'carne de cerdo');
  assert.equal(ai.ingredient('May contain: pork'),'');
  for(const changes of [{clearList:false},{unclear:true},{code:'7290016104158'},{finding:'listed'},{mark:'OU'}])
    assert(!ai.interpret(response(changes),'IL','ingredients',code).item);
  const found=ai.interpret(response({finding:'listed'},['https://badatz.biz.evil.example','https://www.badatz.biz/abc','https://oukosher.org/','javascript:alert(1)']),'IL','product',code);
  assert.deepEqual(found.links,['https://www.badatz.biz/abc']);assert(!found.item&&!found.kosher);
  assert.equal(ai.interpret(response({finding:'listed'}),'IL','product',code).finding,'unknown');
  assert.throws(()=>ai.interpret({status:'incomplete'},'IL','product',code));
  // Mock evidence for the no-barcode photo. No actual certification asserted.
  const salt={name:'מלח הארץ מופחת נתרן 250 גרם',brand:'מלח הארץ',variant:'מופחת נתרן 50%',
    size:'250 גרם',finding:'listed',basis:'package',confirmed:true,claim:'כשר',conditions:'Check symbol',source:'https://www.salt.co.il/test'};
  function product(changes={},url=salt.source,barcode=''){
    const r=response({...salt,...changes});
    r.output.unshift({type:'web_search_call',status:'completed',action:{sources:[{url}]}});
    return ai.interpret(r,'IL','product',barcode);
  }
  const agency='https://www.badatz.biz/test';
  assert.equal(product().finding,'manufacturer');
  assert.equal(product({source:agency},agency).finding,'listed');
  assert.match(product().conditions,/Check symbol/);
  for(const changes of [{claim:''},{brand:''},{variant:''},{size:''},{confirmed:false},{source:agency},{finding:'unknown'}])
    assert.equal(product(changes).finding,'unknown');
  for(const url of ['https://salt.co.il.evil.example/test','https://oukosher.org/test','http://www.salt.co.il/test'])
    assert.equal(product({source:url},url).finding,'unknown');
  assert.equal(product({basis:'barcode'},salt.source,code).finding,'unknown');
  assert.equal(product({basis:'barcode',sourceCode:code},salt.source,code).finding,'manufacturer');
  assert.equal(product({basis:'barcode',sourceCode:'7290016104158'},salt.source,code).finding,'unknown');
  assert.equal(product({code:'7290016104158'},salt.source,code).unclear,true);
  assert.equal(product({finding:'warning',source:agency},agency).finding,'warning');
  assert.equal(ai.interpret(response(salt),'IL','product','').finding,'unknown');
  assert.equal(ai.interpret(response(salt,[salt.source]),'IL','product','').finding,'manufacturer');
  const marked={...salt,code,mark:'Badatz Beit Yosef',source:agency};
  const read=(extra={},photo=true)=>ai.interpret(response({...marked,...extra},[agency]),'IL','product',code,photo);
  assert.equal(read().finding,'listed');
  assert.equal(read({},false).finding,'unknown');
  for(const change of [{mark:''},{brand:''},{variant:''},{size:''},{code:''},{confirmed:false},{sourceCode:'7290016104158'},{source:'https://badatz.biz.evil.example/test'}])
    assert.equal(read(change).finding,'unknown');
  assert.equal(read({code:'7290016104158'}).unclear,true);
  assert.equal(read({finding:'warning'}).finding,'warning');
  const photo=ai.request('IL','','product','test');
  assert.equal(photo.max_tool_calls,3);
  assert(photo.tools[0].filters.allowed_domains.includes('salt.co.il'));
  assert(!ai.domains('IL').includes('salt.co.il'));
  assert(!ai.request('US','','product','test').tools[0].filters.allowed_domains.includes('salt.co.il'));
  assert(!ai.request('IL','','ingredients','test').tools);
  const p=new URLSearchParams({country:'IL',mode:'product',barcode:code});
  const image=Buffer.alloc(4+32*32*3);image.writeUInt16BE(32);image.writeUInt16BE(32,2);
  let count=0;
  const send=async(url,opts)=>{
    count++;const body=JSON.parse(opts.body);
    assert.equal(body.model,'gpt-6.3-astra');assert.equal(body.store,false);
    if(count===1){assert(body.tools[0].filters.allowed_domains.includes('badatz.biz'));assert.equal(body.input[0].content.length,1)}
    else{assert(!body.tools);assert.match(body.input[0].content[1].image_url,/^data:image\/jpeg/)}
    return {ok:true,json:async()=>response()};
  };
  await assert.rejects(ai.run(req(null,'no'),p,send),{status:400});
  await assert.rejects(ai.run(req(Buffer.alloc(6)),p,send),{status:400});
  assert(!(await ai.run(req(),p,send)).item);
  p.set('mode','ingredients');
  await assert.rejects(ai.run(req(),p,send),{status:400});
  assert.equal((await ai.run(req(image),p,send)).item,'pork fat');
  await assert.rejects(ai.run(req(image),p,async()=>{throw Error('network')}),{status:502});

  assert.equal(count,2);assert.equal(ai.stats().input,1600);assert.equal(ai.stats().calls,3);
  const bill=ai.calls(new URLSearchParams());
  assert.equal(bill.calls,3);assert.equal(bill.priced,2);assert.equal(bill.rows[0].nano,null);
  assert.equal(bill.rows[1].nano,10440000);assert.equal(bill.total,20880000);
  const scans=require('../server/scans.cjs'),original=scans.productStatus;
  let rejected=false;
  try{
    scans.productStatus=q=>rejected&&q.barcode===code&&q.country==='IL'?{decision:'not-kosher'}:{};
    for(const barcode of ['',code]){
      rejected=false;
      const params=new URLSearchParams({country:'IL',mode:'product',barcode});
      const resolved=await ai.run(req(image),params,async()=>{
        rejected=true;
        return {ok:true,json:async()=>response({...salt,code,source:agency},[agency])};
      });
      assert.deepEqual(resolved,{reviewed:true,code});
    }
  }finally{scans.productStatus=original}
  await assert.rejects(ai.run(req(image),p,send),{status:429});
  console.log('AI fallback checks passed with mock responses only');
}
test().finally(()=>fs.rmSync(process.env.KL_STATE,{recursive:true,force:true}));
