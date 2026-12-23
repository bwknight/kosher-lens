const assert=require('node:assert/strict');
const {Readable}=require('node:stream');
const fs=require('node:fs');
process.env.KL_STATE=fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(),'ai-check-'));
process.env.OPENAI_API_KEY='mock-only';
process.env.KL_AI_DAILY_LIMIT='3';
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
  await assert.rejects(ai.run(req(image),p,send),{status:429});
  assert.equal(count,2);assert.equal(ai.stats().input,1600);assert.equal(ai.stats().calls,3);
  const bill=ai.calls(new URLSearchParams());
  assert.equal(bill.calls,3);assert.equal(bill.priced,2);assert.equal(bill.rows[0].nano,null);
  assert.equal(bill.rows[1].nano,10440000);assert.equal(bill.total,20880000);
  console.log('AI fallback checks passed with mock responses only');
}
test().finally(()=>fs.rmSync(process.env.KL_STATE,{recursive:true,force:true}));
