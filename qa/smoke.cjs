const assert=require('node:assert/strict');
const url=process.argv[2]||'https://kosher-lens-production.up.railway.app';
async function probe(){
  const get=path=>fetch(url+path,{signal:AbortSignal.timeout(12000),redirect:'error'});
  const health=await get('/health');assert.equal(health.status,200);assert.equal((await health.json()).status,'ok');
  const page=await (await get('/')).text();assert.match(page,/basket\.js\?v=44/);assert.match(page,/israel-ui\.js\?v=46/);assert.match(page,/ai\.js\?v=46/);assert.match(page,/id="country"/);assert.match(page,/report\.js\?v=39/);
  assert.equal((await get('/admin/api/quality')).status,401);
  for(const path of ['/app.js?v=47','/israel.js?v=47','/ai.js?v=46','/report.js?v=39','/analytics.js?v=39','/shelf-detect.js?v=46'])assert.equal((await get(path)).status,200);
  const config=await get('/api/ai');assert.equal(config.status,200);assert.equal(typeof (await config.json()).enabled,'boolean');
  const r=await fetch(url+'/api/product-status',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({country:'IL',barcode:'7290016104158'}),signal:AbortSignal.timeout(10000)});
  assert(r.ok);assert.equal(r.headers.get('cache-control'),'no-store');
  for(const k of Object.keys(await r.json()))assert(['decision','name','previousScan'].includes(k));
}
(async()=>{for(let i=0;;i++){try{await probe();console.log('Production smoke passed without submitting a scan');break}catch(e){if(i>=29)throw e;await new Promise(r=>setTimeout(r,20000))}}})()
