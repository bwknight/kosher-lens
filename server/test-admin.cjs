const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto'),cp=require('node:child_process'),net=require('node:net');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'kosher-admin-')),stage=path.join(tmp,'stage'),root=require('./release.cjs').root;
let server,base;
const auth='Basic '+Buffer.from('admin:temporary-integration-test').toString('base64');
async function start(password='temporary-integration-test'){
  const port=await new Promise(resolve=>{const s=net.createServer().listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>resolve(p))})});
  base='http://127.0.0.1:'+port;
  server=cp.spawn(process.execPath,[path.join(__dirname,'server.cjs')],{env:{...process.env,PORT:String(port),HOST:'127.0.0.1',KL_STATE:path.join(tmp,'state'),KL_STAGING:stage,KL_ADMIN_PASSWORD:password}});
  for(let i=0;i<100;i++){try{if((await fetch(base+'/health')).ok)return}catch{}await new Promise(r=>setTimeout(r,50))}
  throw Error('Server did not start');
}
async function stop(){if(server){const done=new Promise(r=>server.once('exit',r));server.kill();await done;server=null}}
const post=(action,hash)=>fetch(base+'/admin/api/'+action,{method:'POST',headers:{authorization:auth,'x-kosherlens-action':'review','if-match':hash||''}});
const get=n=>fetch(base+n,{headers:{authorization:auth}});
(async()=>{
  fs.cpSync(root,stage,{recursive:true});await start('');
  assert.equal((await get('/admin')).status,404);await stop();await start();
  assert.equal((await fetch(base+'/admin')).status,401);assert.equal((await get('/admin')).status,200);
  assert.equal((await fetch(base+'/admin/api/products')).status,401);
  const sugar=await (await get('/admin/api/products?country=IL&q=Sugat%20white%20sugar')).json();
  assert(sugar.rows.some(r=>r.details.Importer?.includes('סוגת')));
  assert(sugar.rows.every(r=>r.country==='IL'&&(r.details.Importer?.includes('סוגת')||r.details.Source==='Sugat · סוגת')));
  const local=await (await get('/admin/api/products?country=IL&q=7290000066141')).json();
  assert(local.rows.some(r=>r.details.Barcode==='7290000066141'&&r.details.Label.includes('העדה החרדית')));
  assert.equal((await fetch(base+'/admin/api/israel')).status,401);
  assert((await (await get('/admin/api/israel')).json()).some(g=>g.key==='beit'&&g.count>0));
  const barcode=await (await get('/admin/api/products?q=8008343235778')).json();
  assert(barcode.rows.some(r=>r.name.includes('Rummo')&&r.details['Symbol required']==='Yes'));
  assert.equal((await (await get('/admin/api/products?country=US')).json()).total,0);
  const status=await (await get('/admin/api/status')).json();assert.equal(status.countries.length,14);
  const readScans=async(q='')=>(await get('/admin/api/scans?'+q)).json();
  const submit=rows=>fetch(base+'/api/scans',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(rows)});
  const review=row=>fetch(base+'/admin/api/scans/review',{method:'POST',headers:{authorization:auth,'x-kosherlens-action':'review','content-type':'application/json'},body:JSON.stringify(row)});
  assert.equal((await fetch(base+'/admin/api/scans')).status,401);
  const event={id:crypto.randomUUID(),device:crypto.randomUUID(),country:'IL',at:Date.now(),name:'Sugar',barcode:'7290003643387',result:'unverified',seq:1,method:'barcode',reported:false};
  assert.equal((await submit([event,{...event,barcode:'123'}])).status,400);
  assert.equal((await readScans()).stats.total,0);
  assert.equal((await submit([event,event])).status,200);
  const first=await readScans();assert.equal(first.total,1);assert.equal(first.stats.devices,1);
  assert(!first.rows[0].device);assert.equal(first.stats.products,1);
  const update={...first.rows[0],name:'Sugat white sugar',decision:'kosher',evidence:'',note:''};
  assert.equal((await review({...update,evidence:'http://example.org'})).status,400);
  assert.equal((await review({...update,barcode:'123'})).status,400);
  update.evidence='https://example.org/test';update.note='Test lot only';
  assert.equal((await review(update)).status,200);
  assert.equal((await review(update)).status,409);
  await submit([{...event,seq:2,reported:true}]);await submit([event]);
  assert.equal((await readScans()).total,0);
  const latest=(await readScans('mode=reported&q=sugat')).rows[0];
  assert.equal(latest.decision,'kosher');assert.equal(latest.name,'Sugar');assert.equal(latest.history.length,1);
  assert.equal((await review({...update,seq:2,version:1,decision:'pending'})).status,200);
  assert.equal((await readScans('country=IL')).rows[0].history.length,2);
  assert.equal((await readScans('country=IT')).total,0);
  const change={id:event.id,version:2,seq:2,decision:'not-kosher'};
  assert.equal((await review(change)).status,200);
  const edited=(await readScans('mode=reviewed')).rows[0];
  assert.equal(edited.decision,change.decision);
  assert.equal(edited.corrected,update.name);
  assert.equal(edited.correctedCode,event.barcode);
  assert.equal(edited.evidence,update.evidence);
  assert.equal(edited.note,update.note);
  assert.equal(edited.history[0].name,update.name);
  assert.equal((await review(change)).status,409);
  const india={...event,id:crypto.randomUUID(),country:'IN',name:'Tea'};
  assert.equal((await submit([india])).status,200);
  assert.equal((await readScans('country=IN')).rows[0].id,india.id);
  assert.equal((await submit([{...india,id:crypto.randomUUID(),barcode:'0'+india.barcode,name:'Tea 250 g'}])).status,200);
  const ranked=await readScans('country=IN');
  assert.equal(ranked.stats.products,1);
  assert.equal(ranked.top.length,1);
  assert.equal(ranked.top[0].total,2);
  const blank={...event,id:crypto.randomUUID(),method:'photo',name:'',barcode:''};
  assert.equal((await submit([blank])).status,200);
  for(const [version,decision] of ['kosher','not-kosher','unresolved','pending'].entries()){
    assert.equal((await review({id:blank.id,seq:1,version,decision})).status,200);
  }
  assert.equal((await review({id:blank.id,seq:1,version:4,decision:'invalid'})).status,400);
  assert.equal((await (await get('/health')).json()).catalog,status.active);
  {
  const barcode='7290016104158';
  const status=async(code=barcode,country='IL')=>{
    const response=await fetch(base+'/api/product-status',{method:'POST',headers:{'content-type':'application/json',origin:'https://appassets.androidplatform.net'},body:JSON.stringify({country,barcode:code})});
    assert.equal(response.headers.get('cache-control'),'no-store');
    assert.equal(response.headers.get('access-control-allow-origin'),'https://appassets.androidplatform.net');
    return response.json();
  };
  const jar={...event,id:crypto.randomUUID(),barcode,name:'private scan'};
  await submit([jar]);
  const edit={id:jar.id,version:0,seq:1,decision:'kosher',note:'private lot'};
  assert.deepEqual(await status(),{});
  assert.equal((await review(edit)).status,200);
  const approved={decision:'kosher',name:'',previousScan:false};
  assert.deepEqual(await status('0'+barcode),approved);
  assert.deepEqual(await status(barcode,'IT'),{});
  await stop();await start();
  assert.deepEqual(await status(),approved);
  assert.equal((await review({...edit,version:1,decision:'not-kosher'})).status,200);
  assert.equal((await status()).decision,'not-kosher');
  assert.equal((await review({...edit,version:2,decision:'unresolved'})).status,200);
  assert.deepEqual(await status(),{});
  }
  console.log('Scans passed: authentication, validation, duplicate sync, review, history, stale edits, catalog isolation');

  assert.equal((await fetch(base+'/admin/api/stage',{method:'POST',headers:{authorization:auth}})).status,403);
  assert.equal((await post('stage')).status,409);
  const co=JSON.parse(fs.readFileSync(path.join(stage,'colombia.json')));co[0].note='TEST · approved package marking required';
  const bytes=JSON.stringify(co);fs.writeFileSync(path.join(stage,'colombia.json'),bytes);
  assert.equal((await post('stage')).status,400); // stale version hash
  const versions=path.join(stage,'versions.js');
  fs.writeFileSync(versions,fs.readFileSync(versions,'utf8').replace(JSON.parse(require('./release.cjs').build().payload).versions.CO.version,crypto.createHash('sha256').update(bytes).digest('hex').slice(0,12)));
  const staged=await (await post('stage')).json();assert(staged.pending);
  const diff=await (await get('/admin/api/changes?country=CO&hash='+staged.pending)).json();
  assert(diff.rows.some(r=>r.after?.note===co[0].note&&r.before.note!==r.after.note));
  assert.equal((await (await get('/health')).json()).catalog,status.active);
  assert.equal((await post('publish','stale')).status,409);
  assert.equal((await post('reject',staged.pending)).status,200);
  assert.equal((await (await get('/health')).json()).catalog,status.active);
  await post('stage');await stop();await start();
  assert.equal((await (await get('/admin/api/status')).json()).pending,staged.pending);
  assert.equal((await post('publish',staged.pending)).status,200);assert.equal((await post('publish',staged.pending)).status,409);
  await stop();await start();
  const mobile=await get('/catalog/v1.json'),release=await mobile.json();
  assert.deepEqual(release.israelLocal,await (await fetch(base+'/israel-local.json')).json());
  assert.equal(JSON.parse(Buffer.from(release.files['colombia.json'],'base64'))[0].note,co[0].note);
  assert.equal((await (await get('/colombia.json')).json())[0].note,co[0].note);
  assert.equal((await fetch(base+'/catalog/v1.json',{headers:{'if-none-match':mobile.headers.get('etag')}})).status,304);
  assert.equal((await (await get('/admin/api/status')).json()).history.length,2);
  console.log('Passed: disabled and private dashboard, 14 countries, staged validation, condition diff, rejection, stale approval, persistence, web and phone publication, ETag.');
})().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{await stop();fs.rmSync(tmp,{recursive:true,force:true})});
