const assert=require('node:assert/strict');
const url=process.argv[2]||'https://kosher-lens-production.up.railway.app';
const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'../KosherLens/Web/index.html'),'utf8');
const scripts=[...html.matchAll(/src="([\w-]+\.js\?v=\d+)"/g)].map(m=>m[1]);
const required=['product-data','resolution','product-sync','shelf-reader','signals','app','israel','israel-ui','ai','report','analytics','shelf-detect','basket','field'].map(name=>{
  const src=scripts.find(s=>s.startsWith(name+'.js?'));
  assert(src,'Missing release script: '+name);
  return src;
});
async function probe(){
  const get=path=>fetch(url+path,{signal:AbortSignal.timeout(12000),redirect:'error'});
  const health=await get('/health');assert.equal(health.status,200);assert.equal((await health.json()).status,'ok');
  const page=await (await get('/')).text();
  assert.match(page,/id="country"/);
  for(const src of required)assert(page.includes('src="'+src+'"'),'Waiting for '+src);
  assert.equal((await get('/admin/api/quality')).status,401);
  assert.equal((await get('/admin/api/field')).status,401);
  assert.equal((await get('/api/field')).status,403);
  for(const src of required)assert.equal((await get('/'+src)).status,200,src);
  const catalog=await fetch(url+'/api/product-catalog',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({country:'IL'}),signal:AbortSignal.timeout(12000)});
  assert(catalog.ok);
  assert((await catalog.json()).rows.some(r=>r[0]==='07290000446547'));
  const config=await get('/api/ai');assert.equal(config.status,200);assert.equal(typeof (await config.json()).enabled,'boolean');
  const r=await fetch(url+'/api/product-status',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({country:'IL',barcode:'7290016104158'}),signal:AbortSignal.timeout(10000)});
  assert(r.ok);assert.equal(r.headers.get('cache-control'),'no-store');
  for(const k of Object.keys(await r.json()))assert(['decision','name','previousScan'].includes(k));
}
(async()=>{for(let i=0;;i++){try{await probe();console.log('Production smoke passed without submitting a scan');break}catch(e){if(i>=29)throw e;await new Promise(r=>setTimeout(r,20000))}}})()
