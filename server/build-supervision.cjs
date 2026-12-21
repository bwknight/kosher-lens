const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),z=require('node:zlib'),crypto=require('node:crypto');
const read=file=>fs.readFileSync('dist/'+file);
const manifest=vm.runInNewContext(read('versions.js')+';listVersions').IL;
const hash=crypto.createHash('sha256');
for (const file of ['index.bin',...fs.readdirSync('dist').filter(f=>/^r\d+\.bin$/.test(f)).sort()])hash.update(read(file));
assert.equal(hash.digest('hex').slice(0,12),manifest.version);
const unpack=file=>JSON.parse(z.gunzipSync(read(file+'.bin')));
const index=unpack('index'),names=[],ids=[];
assert.equal(index.length,manifest.rows);
for(let start=0;start<index.length;start+=1000){
 const rows=unpack('r'+start/1000);
 assert.equal(rows.length,Math.min(1000,index.length-start));
 rows.forEach((r,i)=>{
   assert.equal(r.length,14);
   assert.deepEqual(index[start+i],[0,1,2,7,3,4].map(j=>r[j]));
   if(!names.includes(r[5]))names.push(r[5]);
   ids.push(names.indexOf(r[5]));
 });
}
const file='dist/source-index.js',db=vm.runInNewContext(read('source-index.js')+';sourceIndex');
db.il={version:manifest.version,names,ids};
const ar=require('./ajdut-records.json');
db.ajdut=Object.entries(ar.records).map(([id,[name,note]])=>[name,note,'https://kosher.org.ar/producto/'+id]);
db.ajdutDate=ar.date;
fs.writeFileSync(file,'const sourceIndex='+JSON.stringify(db)+';\n');
