// Independent expected records from source rows, never selected from search hits.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createHash}=require('node:crypto'),assert=require('node:assert/strict');
const {countries}=require('../server/check-sources.cjs');
const basket=require('../server/basket.cjs'),{parse}=require('../KosherLens/Web/basket.js');
const {scanner,fixture}=require('./engine.cjs');
const {audit,valid}=require('../server/catalog-quality.cjs');
const target=2000;
const seed=process.env.KL_SEED||'kl-1000-v1';
const day=new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Jerusalem'});
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'kl-known-'));
process.env.KL_STATE=dir;
process.on('exit',()=>fs.rmSync(dir,{recursive:true,force:true}));
const release=require('../server/catalog-admin.cjs').active;
const data=require('../KosherLens/Web/israel-local.json');
const markets=Object.keys(countries).sort();
assert.deepEqual(Object.keys(basket.stores).sort(),markets);
const clean=s=>s.normalize('NFKC').replace(/\s+/g,' ').trim().toLowerCase();
const hash=s=>createHash('sha256').update(seed+'\0'+s).digest('hex');
const pools={AR:[],CO:[],IL:[],IT:[]},seen=new Set();
function add(country,name,ref,kind,notes,codes=[],source=countries[country][2]){
  if(!name)return;
  const term=name.replace(/\s+/g,' ').trim(),key=clean(term);
  if(term.length<2||term.length>100||parse(term)[0]!==term||seen.has(key))return;
  seen.add(key);
  pools[country].push({country,term,ref,kind,notes:notes.filter(Boolean),codes,source,order:hash(country+key)});
}
for(const [code,[id,name,note]] of release.data.ajRows)
  add('AR',name,id,'conditional',[note],[code],'https://kosher.org.ar/producto/'+id);
release.lists.CO.forEach((p,i)=>{
  if(['Lácteo','Cárnico','Parve'].includes(p.status))
    add('CO',p.brand+' '+p.name,i,p.note?'conditional':'list',[p.status,p.note]);
});
release.lists.IT.forEach(p=>{
  if(!['P','P Pesce','L'].includes(p.stato))return;
  const restrictions=[p.note_en||p.note,p.simbolo?'Symbol required':'',
    ...release.italy.note.filter(n=>n.sezione===p.sezione).map(n=>n.en||n.it)];
  add('IT',[p.marca,p.nome,p.formato].filter(Boolean).join(' '),p.id,
    restrictions.some(Boolean)?'conditional':'list',[p.stato,...restrictions],(p.codici||[]).filter(valid));
});
const iso=s=>s.split('/').reverse().join('-');
for(const r of release.lists.IL){
  if(!r[5]||!r[6]||!r[8]||!r[13]?.includes('כשר')||iso(r[7])<day||r[10]||r[11]||r[12])continue;
  add('IL',r[0]||r[1],r[6],'conditional',[r[2],r[4],r[7],r[8],r[13]]);
}
const report={seed,day,release:release.hash,versions:release.data.versions,ajDate:release.data.ajDate,
  audit:audit(release),markets,coverage:{},queries:0,barcodes:0,identities:0,errors:[],samples:[]};
const ai={domains(){throw Error('Unexpected AI fallback')},shopping(){throw Error('Unexpected AI request')}};
global.fetch=()=>{throw Error('Unexpected network access')};
function check(ok,reason,s,country=s.country){
  if(!ok)report.errors.push({reason,country,term:s.term,origin:s.country,ref:s.ref});
}
function validOrigin(country,v){
  const url=new URL(v.source);
  if(url.protocol!=='https:')return false;
  if(v.kind==='identity'){
    if(country==='IL'&&v.code&&url.hostname!=='world.openfoodfacts.org')return true;
    return v.source==='https://world.openfoodfacts.org/product/'+v.code&&
      release.data.identities[country]?.[v.code.padStart(14,'0')]?.[0]===v.name;
  }
  if(v.kind==='maker')return country==='IL'&&['www.tara.co.il','shop.osem-nestle.co.il'].includes(url.hostname);
  if(country==='AR')return v.kind==='conditional'&&release.data.ajRows.some(([barcode,[id,name]])=>
    v.source==='https://kosher.org.ar/producto/'+id&&barcode===v.code&&name===v.name);
  if(v.source!==countries[country][2])return false;
  if(country==='IL')return v.kind==='conditional';
  return ['IT','CO'].includes(country)&&['list','conditional'].includes(v.kind);
}
async function main(){
  for(const [country,pool] of Object.entries(pools)){
    assert(pool.length,country+' missing evidence');
    pool.sort((a,b)=>a.order.localeCompare(b.order));
    report.coverage[country]={eligible:pool.length,selected:0,found:0};
  }
  const sample=report.samples;
  for(let i=0;sample.length<target;i++){
    assert(i<seen.size,'Not enough distinct products');
    for(const pool of Object.values(pools))if(pool[i]&&sample.length<target)sample.push(pool[i]);
  }
  assert.equal(new Set(sample.map(s=>clean(s.term))).size,target);
  for(const [i,s] of sample.entries()){
    const stats=report.coverage[s.country];stats.selected++;
    for(const country of markets){
      const args={country,term:s.term,lang:['he','es','en'][i%3]};
      const res=await basket.find(args,release,data,ai);report.queries++;
      check(res.catalog&&!res.cached&&res.variants.length<=6,'catalog response',s,country);
      for(const v of res.variants){
        check(!v.pages.length,'unverified retailer',s,country);
        check(validOrigin(country,v),'wrong market or source',s,country);
        if(country!==s.country&&v.source===s.source)check(false,'foreign evidence',s,country);
      }
      if(country!==s.country)continue;
      const match=v=>clean(v.name)===clean(s.term)&&v.source===s.source&&v.kind===s.kind&&
        s.notes.every(n=>v.note.includes(n))&&s.codes.every(code=>v.code.split(', ').includes(code));
      s.rank=res.variants.findIndex(match)+1;
      if(s.rank)stats.found++;
      check(s.rank>0,'missing product or restrictions',s);
      const alternate=s.term.toUpperCase().replaceAll(' ','  ');
      const edited=await basket.find({...args,term:alternate.length<=100?alternate:s.term.toUpperCase()},release,data,ai);
      check(edited.variants.some(match),'case and whitespace',s);
      if(s.kind==='list')check((await basket.find({...args,mode:'missing'},release,data,ai)).catalog,'unnecessary fallback',s);
    }
    for(const code of s.codes){
      const gtin=code.padStart(14,'0');
      if(!gtin.startsWith('0')||code.length<12)continue;
      const ean=gtin.slice(1),bad=ean.slice(0,-1)+(Number(ean.at(-1))+1)%10;
      check(scanner.valid(ean)&&!scanner.valid(bad),'checksum',s);
      check(String(scanner.decode(fixture(ean))||'').padStart(14,'0')===gtin,'barcode image',s);
      report.barcodes++;
    }
  }
  for(const country of markets){
    const term='klmissing'+hash(country).slice(0,16);
    const search=term=>basket.find({country,term,lang:'en'},release,data,ai);
    check(!(await search(term)).variants.length,'invented product',{term,country});
    for(const [name,code] of Object.values(release.data.identities[country]||{})){
      const hits=(await search(code)).variants;
      check(hits.length>0&&hits.every(v=>validOrigin(country,v)),'identity promoted',{term:name,country});
      report.identities++;
    }
  }
  assert.equal(report.queries,target*markets.length);
  assert(report.barcodes>0&&report.identities>0);
  const output=path.join(__dirname,'results','known-products.json');
  fs.mkdirSync(path.dirname(output),{recursive:true});fs.writeFileSync(output,JSON.stringify(report,null,2));
  console.log({seed,coverage:report.coverage,queries:report.queries,barcodes:report.barcodes,identities:report.identities,errors:report.errors.length});
  if(report.errors.length){console.error(report.errors.slice(0,4));process.exitCode=1}
}
main().catch(e=>{console.error(e);process.exitCode=1});
