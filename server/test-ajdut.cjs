const fs=require('node:fs'),assert=require('node:assert/strict'),vm=require('node:vm');
const lookup=vm.runInNewContext(fs.readFileSync('dist/ajdut.js','utf8')+';ajdutLookup');
const {records,date}=require('./ajdut-records.json');
for(const [id,[name,note,codes]] of Object.entries(records))for(const code of codes){
  const result=lookup(code);
  assert.equal(result.name,name);
  assert.equal(result.note,note);
  assert.equal(result.date,date);
  assert.equal(result.source,'https://kosher.org.ar/producto/'+id);
  assert.equal(lookup(code.padStart(14,'0')).source,result.source);
  assert.equal(lookup(code.slice(0,-1)+(Number(code.slice(-1))+1)%10),null);
}
assert.match(lookup('038000846731').note,/OU mark required/);
assert.match(lookup('7891136057029').note,/Argentina/);
for(const n of [null,'380018496','77900260013249','',{},'1234567890128'])assert.equal(lookup(n),null);
console.log('Ajdut barcode, restriction, ambiguity and provenance checks passed');
