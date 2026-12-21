// Usage: node import-ajdut.cjs [reviewed-snapshot.json]
// Each id identifies https://kosher.org.ar/producto/{id}. Include only
// barcodes published by Ajdut. Copy every origin, mark and lot qualification.
// Replace the full snapshot after review, including removal of stale records.
const fs=require('node:fs'), assert=require('node:assert/strict');
const {records,date}=JSON.parse(fs.readFileSync(process.argv[2]||'ajdut-records.json','utf8'));
assert(/^\d{4}-\d\d-\d\d$/.test(date)&&new Date(date).toISOString().startsWith(date));
const entries=new Map(),blocked=new Set();
for(const [id,[name,note,codes]] of Object.entries(records)){
  assert(/^[1-9]\d*$/.test(id)&&typeof name==='string'&&name.trim()&&typeof note==='string'&&note.trim());
  assert(Array.isArray(codes)&&codes.length);
  for(const n of new Set(codes)){
    assert(typeof n==='string'&&/^(?:\d{8}|\d{12,14})$/.test(n)&&!/^0+$/.test(n)&&
      [...n].reverse().reduce((s,c,i)=>s+c*(i%2?3:1),0)%10===0,'Invalid barcode '+n);
    const key=n.padStart(14,'0');
    if(entries.has(key)&&entries.get(key)[0]!==id)blocked.add(key);
    entries.set(key,[id,name,note]);
  }
}
for(const key of blocked)entries.delete(key);
assert(entries.size);
const out=`// Generated from reviewed Ajdut product records by import-ajdut.cjs.
// Partial coverage. Always show conditions and link to the current listing.
const ajdutLookup=(()=>{
  const items=new Map(${JSON.stringify([...entries],null,1)});
  return n=>{
    if(typeof n!=='string'||!/^(?:\\d{8}|\\d{12,14})$/.test(n))return null;
    const row=items.get(n.padStart(14,'0'));
    if(!row)return null;
    const [id,name,note]=row;
    return {name,note,source:'https://kosher.org.ar/producto/'+id,date:'${date}',authority:'Ajdut'};
  };
})();
`;
fs.writeFileSync('dist/ajdut.js',out);
console.log('Ajdut',Object.keys(records).length,'products',entries.size,'codes',blocked.size,'ambiguous codes excluded');
