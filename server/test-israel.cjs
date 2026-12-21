const assert=require('node:assert/strict');
const {valid,validate,hosts,product,businesses}=require('./israel.cjs');
const data=require('./dist/israel-local.json'),api=require('./dist/israel.js');
const index=api.build(data);
assert.equal(index.rows.length,Object.values(data).reduce((n,d)=>n+d.rows.length,0));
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
