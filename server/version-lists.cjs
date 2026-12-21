// Generate versioned, source-linked entry ranges. Row IDs are stable within a snapshot.
const fs=require("node:fs"),crypto=require("node:crypto"),z=require("node:zlib"),vm=require("node:vm");
const code=fs.readFileSync('dist/app.js','utf8');
const markets=vm.runInNewContext(code.slice(code.indexOf("const markets ="),code.indexOf("const picker ="))+";markets");
const groups={
  IT:["2026-12-14",["italy.json"],require('./dist/italy.json').prodotti.length],
  CO:["2026-12-14",["colombia.json"],require('./dist/colombia.json').length],
  IL:["2026-12-17",["index.bin",...fs.readdirSync('dist').filter(f=>/^r\d+\.bin$/.test(f)).sort()],JSON.parse(z.gunzipSync(fs.readFileSync('dist/index.bin'))).length]
};
const versions={};
for(const [country,[date,files,count]] of Object.entries(groups)){
 const hash=crypto.createHash("sha256");
 for(const file of files)hash.update(fs.readFileSync('dist/'+file));
 versions[country]={authority:markets[country][1],source:markets[country][2],date,rows:count,version:hash.digest('hex').slice(0,12)};
}
fs.writeFileSync('dist/versions.js','const listVersions='+JSON.stringify(versions,null,2)+';\n');
// Cross-market identity hints contain no certification fields.
const byGTIN={};
const valid=vm.runInNewContext('('+code.slice(code.indexOf('function valid('),code.indexOf('function photo('))+')');
for(const [i,row] of require('./dist/italy.json').prodotti.entries()){
  for(const barcode of row.codici||[]){
    if(!valid(barcode))continue;
    const key=barcode.padStart(14,'0');
    (byGTIN[key]??=[]).push([i,[row.marca,row.nome,row.formato].filter(Boolean).join(' ')]);
  }
}
fs.appendFileSync('dist/versions.js','const byGTIN='+JSON.stringify(byGTIN)+';\n');
console.log(Object.keys(byGTIN).length,'distinct GTINs');
