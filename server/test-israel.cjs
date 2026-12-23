const assert=require('node:assert/strict');
const {valid,validate,hosts,product,businesses}=require('./israel.cjs');
const data=require('./dist/israel-local.json'),api=require('./dist/israel.js');
const index=api.build(data);
const hint=api.photoQuery('מופחת נפרן\nתערובת מלחים\n50%\nפחות נתרן\n0 גרם');
assert.equal(index.search(hint)[0].code,'7290000523514');
assert.equal(api.photoQuery('Salt of the Earth Reduced sodium salt 250g'),hint);
for(const text of ['מלח הארץ','מלח הארץ מופחת נתרן 500 גרם','מלח הארץ 25% פחות נתרן','מופחת נתרן','תערובת מלחים'])
  assert.equal(api.photoQuery(text),'');
assert.equal(index.rows.filter(r=>r.key!=='tnuvaCottage'&&r.key!=='salt').length,Object.values(data).reduce((n,d)=>n+d.rows.length,0));
// Browser OCR lost the brand, part of the mixture text and the weight.
const partial='חלח ה\noon תערובת =\nפחות נתרן\nזורם\n-\nבקלות\n0 גרם\nמופחת נפרן\n50%';
const bands=require('@napi-rs/canvas').createCanvas(96,128),ctx=bands.getContext('2d');
assert.equal(api.photoQuery(partial,bands),'');
for(const [y,color] of [[28,'#369e36'],[55,'#15639a'],[97,'#307d44']]){
  ctx.fillStyle=color;ctx.fillRect(25,y,46,12);
}
assert.equal(api.photoQuery(partial,bands),hint);
for(const text of ['50%',partial+' 500 גרם',partial+' Salsana',partial+' 25%'])
  assert.equal(api.photoQuery(text,bands),'');
for(const key in hosts)validate(key,data[key],data[key]);
for(const r of index.rows){
  if(r.code){assert(valid(r.code));assert.equal(index.code(r.code).url,r.url);assert.equal(index.code(r.code.padStart(14,'0')).name,r.name)}
  if(r.claim)assert(['osem','tara'].includes(r.key));
  assert(!/phone|supervisor_name|business_phone/.test(JSON.stringify(r)));
}
for(const q of ['ביסלי גריל','Bisli grill','אסם קטשופ','tara milk','קוקה קולה','עלית','milky','תנובה','אוסם','רולדין','יקנעם','סוגת'])assert(index.search(q).length,q);
assert(index.search('קוקה קולה').every(r=>!r.claim));
assert(!index.search('zzzzzzz').length);
assert.throws(()=>validate('osem',{...data.osem,rows:data.osem.rows.slice(1,4)},data.osem));
const first=data.osem.rows[0];
assert.throws(()=>validate('osem',{...data.osem,rows:[first,first]}));
assert.throws(()=>validate('osem',{...data.osem,rows:[{...first,url:'https://example.com/'}]}));
assert.throws(()=>businesses('<h1>blocked</h1>','test'));
const item=product('osem',first.url,'<h1>מוצר לדוגמה</h1> "gtin13": "7290000066142"');
assert(!item.code&&!item.claim);
console.log('Israel directory, manufacturer labels, barcode integrity, source boundaries and refresh safeguards passed');
for(const q of ["קוטג׳ תנובה","תנובה קוטג'","Tnuva cottage cheese 250g"]){
  const items=index.search(q);
  assert.equal(items.length,5);
  assert(items.every(r=>r.kind==='Identity only'&&!r.claim&&index.code(r.code)===r));
}
assert.equal(index.search('קוטג תנובה 5% בד״ץ')[0].code,'7290000041445');
const tara=index.search("Tara cottage cheese 5% 250g").find(r=>r.key==='tara');
assert(tara?.claim==='בהשגחת הבד״ץ'&&!tara.code);
const vm=require('node:vm');
const ui={save:()=>{},israelIndex:api,market:'IL',context:{},fetch:async()=>({ok:true,json:async()=>data}),
  today:()=>data.tara.date,URL,link:()=>'',esc:x=>x||'',button:t=>t,show:(title,body)=>ui.result=body};
vm.runInNewContext(require('node:fs').readFileSync(require.resolve('./dist/israel-ui.js'),'utf8'),ui);
(async()=>{
  await ui.ilLocal.load();
  const salt=ui.ilLocal.pack('07290000523514');assert(salt.identityOnly&&salt.name.includes('Reduced sodium salt'));
  assert.equal(index.search('מלח הארץ מופחת נתרן 250 גרם')[0].code,'7290000523514');
  assert.equal(ui.ilLocal.pack('7290004127329').identityProvider,'ShopListil');
  ui.ilLocal.open(index.code('7290004127329').id);
  assert(!ui.result.includes('registryVerdict'));
  ui.document={documentElement:{lang:'he'}};
  for(const q of ["קוטג׳ טרה","קוטג' טרה","טרה קוטג","Tara cottage cheese 5% 250g"])
    assert.match(ui.ilLocal.suggestions(q,''),/✓ כשר לפי טרה/);
  ui.ilLocal.open(tara.id);
  assert.match(ui.result,/כשר לפי טרה/);
  assert.match(ui.result,/yes registryVerdict/);
  assert(!ui.context.exact);
  ui.context.n='7290004127800';
  assert(!ui.ilLocal.suggestions("קוטג׳ טרה",ui.context.n).includes('taraListing'));
  ui.ilLocal.open(tara.id);
  assert.match(ui.result,/Tara reports Badatz supervision/);
  assert.match(ui.result,/I verified the package and seal/);
  assert(!ui.context.exact&&!ui.result.includes('registryVerdict'));
  ui.context.n='';ui.context.fromPhoto=true;
  ui.ilLocal.open(tara.id);assert(!ui.result.includes('registryVerdict'));
  ui.context.fromPhoto=false;
  ui.today=()=>'2099-01-01';ui.ilLocal.open(tara.id);
  assert(!ui.ilLocal.suggestions('קוטג׳ טרה','').includes('taraListing'));
  assert(!ui.result.includes('I verified the package and seal'));
  console.log('Tara manufacturer claim, missing code and freshness passed');
})();
