// Early Node 23 releases ship SQLite behind a startup flag. Keep the normal
// Node 24+ server single-process and relay shutdown on the compatibility path.
const [major,minor]=process.versions.node.split('.').map(Number);
if(major===23 && minor<4 && !process.execArgv.includes('--experimental-sqlite')){
  const child=require('node:child_process').spawn(process.execPath,
    ['--experimental-sqlite',__filename,...process.argv.slice(2)],{stdio:'inherit'});
  for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>child.kill(signal));
  child.on('error',error=>{console.error(error.message);process.exitCode=1});
  child.on('exit',(code,signal)=>{process.exitCode=code??(signal==='SIGINT'?130:143)});
  return;
}
if(!require('node:module').isBuiltin('node:sqlite')){
  console.error('KosherLens requires built-in SQLite. Use Node.js 24 with SQLite enabled, then run npm start.');
  process.exitCode=1;
  return;
}
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const catalog=require('./catalog-admin.cjs');
const types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.wasm':'application/wasm','.woff2':'font/woff2'};
const adminAssets=new Map([['/admin','index.html'],['/admin/','index.html'],['/admin/dashboard.js','dashboard.js'],['/admin/style.css','style.css']]);
const scans=require('./scans.cjs');
const ai=require('./ai.cjs');
const quality=require('./quality.cjs');
const field=require('./field.cjs');
adminAssets.set('/admin/quality.js','quality.js');
const israel=require('./israel.cjs').start();
const products=require('./product-store.cjs').createStore();
function refreshProducts(){products.refresh(catalog.active,israel.data)}
refreshProducts();
// These probes update the dashboard, never a certificate's validity.
if(process.env.RAILWAY_ENVIRONMENT_ID&&process.env.KL_SOURCE_CHECKS!=='off'){
  const probe=()=>catalog.checkSources().catch(err=>console.error('Catalog source check:',err.message));
  setTimeout(probe,120000).unref();
  setInterval(probe,24*3600000).unref();
}
setInterval(()=>{try{refreshProducts()}catch(e){console.error('Product refresh:',e.message)}},3600000).unref();
scans.aiCache.setRevision(country=>'v45:'+catalog.active.hash+(country==='IL'?':'+Object.values(israel.data).map(d=>d.date).join(','):''));
async function body(req){
  const chunks=[];let size=0;
  for await(const chunk of req){
    size+=chunk.length;
    if(size>32000)throw Object.assign(Error('Request too large'),{status:413});
    chunks.push(chunk);
  }
  try{return JSON.parse(Buffer.concat(chunks).toString())}
  catch{throw Object.assign(Error('Invalid JSON'),{status:400})}
}
let mobile;
function phoneRelease(live){
  const versions=Object.values(israel.data);
  if(mobile?.base!==live.hash||versions.some((g,i)=>mobile.versions[i]!==g)){
    const payload=JSON.stringify({...live.data,israelLocal:israel.data});
    if(Buffer.byteLength(payload)>32000000)return live;
    mobile={base:live.hash,versions,payload,hash:crypto.createHash('sha256').update(payload).digest('hex')};
  }
  return mobile;
}
let minute=0,requests=0,statusRequests=0;
function key(s){return crypto.createHash('sha256').update(s).digest()}
http.createServer(async(req,res)=>{
  const finish=(status,type,data)=>{res.writeHead(status,{'Content-Type':type,'X-Content-Type-Options':'nosniff'});res.end(req.method==='HEAD'?undefined:data)};
  const json=(s,x)=>finish(s,'application/json',JSON.stringify(x));
  try{
    res.setHeader('Cache-Control','no-cache');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Permissions-Policy','camera=(self), microphone=(), geolocation=()');
    res.setHeader('X-Frame-Options','DENY');
    const url=new URL(req.url,'http://localhost'),name=decodeURIComponent(url.pathname);
    if(name==='/api/field'){
      res.setHeader('Cache-Control','no-store');
      return json(200,await field.handle(req,res,body));
    }
    if(name==='/api/basket'||name==='/api/ai'||name==='/api/scans'||name==='/api/product-catalog'||name==='/api/product-status'||name==='/api/qa-photo'){
      res.setHeader('Cache-Control','no-store');
      if(['http://127.0.0.1:43871','https://appassets.androidplatform.net'].includes(req.headers.origin)){
        res.setHeader('Access-Control-Allow-Origin',req.headers.origin);
        res.setHeader('Access-Control-Allow-Methods','POST');
        res.setHeader('Access-Control-Allow-Headers','content-type,x-qa-consent,x-ai-consent');
        if(req.method==='OPTIONS')return finish(204,'text/plain','');
      }
      if(name==='/api/basket'){
        if(req.method!=='POST'||req.headers['content-type']!=='application/json')return json(400,{error:'JSON POST required'});
        const item=await body(req);
        if(item?.mode&&item.mode!=='catalog'&&req.headers['x-ai-consent']!=='yes')return json(400,{error:'Consent required'});
        return json(200,await require('./basket.cjs').find(item,catalog.active,israel.data,ai,scans.productStatus));
      }
      if(name==='/api/ai'){
        if(req.method==='GET')return json(200,{enabled:ai.enabled});
        if(req.method==='POST'&&url.searchParams.get('mode')==='cached'){
          const country=url.searchParams.get('country'),barcode=url.searchParams.get('barcode');
          return json(200,scans.aiCache.read(country,barcode)||{miss:true});
        }
        if(req.method!=='POST')return json(405,{});
        return json(200,await ai.run(req,url.searchParams));
      }
      if(name==='/api/qa-photo'){
        if(!process.env.KL_ADMIN_PASSWORD)return json(404,{error:'Photo reporting disabled'});
        return json(200,await quality.submit(req,url.searchParams.get('country')));
      }
      if(req.method!=='POST'||req.headers['content-type']?.split(';')[0]!=='application/json')return json(405,{error:'JSON POST required'});
      const now=Math.floor(Date.now()/60000);
      if(now!==minute){minute=now;requests=0;statusRequests=0}
      if((name==='/api/scans'?++requests:++statusRequests)>600)return json(429,{error:'Retry later'});
      const data=await body(req);
      if(name==='/api/product-catalog'){
        refreshProducts();
        return json(200,products.snapshot(data.country,data.revision));
      }
      if(name==='/api/scans')return json(200,scans.ingest(data));
      const decision=scans.productStatus(data);
      if(!decision.decision&&data.withCache===true){
        // Reuse public, server-generated barcode evidence only. No paid inference.
        const hit=scans.aiCache.read(data.country,data.barcode);
        if(hit&&!hit.unclear&&['listed','warning'].includes(hit.finding))
          return json(200,{listing:{name:hit.name,conditions:hit.conditions,finding:hit.finding,links:hit.links}});
      }
      return json(200,decision);
    }
    if(name==='/admin'||name.startsWith('/admin/')){
      res.setHeader('Cache-Control','no-store');
      res.setHeader('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'");
      const password=process.env.KL_ADMIN_PASSWORD;
      if(!password)return finish(404,'text/plain','Dashboard disabled');
      const expected='Basic '+Buffer.from('admin:'+password).toString('base64');
      if(!crypto.timingSafeEqual(key(req.headers.authorization||''),key(expected))){
        res.setHeader('WWW-Authenticate','Basic realm="KosherLens administration", charset="UTF-8"');return finish(401,'text/plain','Sign in to KosherLens');
      }
      if(req.method==='GET'||req.method==='HEAD'){
        if(adminAssets.has(name)){const f=adminAssets.get(name);return finish(200,types[path.extname(f)],fs.readFileSync(path.join(__dirname,'..','dashboard',f)))}
        if(name==='/admin/api/ai-calls')return json(200,ai.calls(url.searchParams));
        if(name==='/admin/api/ai-cache')return json(200,scans.aiCache.list(url.searchParams));
        if(name==='/admin/api/field')return json(200,field.list(url.searchParams.get('offset')));
        if(name==='/admin/api/quality')return json(200,{...quality.list(),ai:ai.stats()});
        if(name==='/admin/api/quality/photo'){
          const id=url.searchParams.get('id'),v=url.searchParams.get('variant');
          return v?finish(200,'image/png',await quality.preview(id,v)):finish(200,'application/octet-stream',quality.image(id));
        }
        if(name==='/admin/api/scans')return json(200,scans.list(url.searchParams));
        if(name==='/admin/api/israel')return json(200,israel.summary());
        if(name==='/admin/api/products')return json(200,require('./products.cjs').search(catalog.active,url.searchParams,israel.data));
        if(name==='/admin/api/status')return json(200,catalog.status());
        if(name==='/admin/api/changes'){
          if(url.searchParams.get('hash')!==catalog.status().pending)return json(409,{error:'Candidate changed. Reload the review.'});
          const country=url.searchParams.get('country'),q=(url.searchParams.get('q')||'').toLowerCase();
          const rows=catalog.changes.filter(r=>(!country||country===r.country)&&(!q||r.label.toLowerCase().includes(q)));
          const start=Math.max(0,parseInt(url.searchParams.get('start'),10)||0);
          return json(200,{total:rows.length,rows:rows.slice(start,start+25)});
        }
      }
      if(req.method==='POST'&&req.headers['x-kosherlens-action']==='review'){
        if(name==='/admin/api/ai-cache')return json(200,scans.aiCache.edit(await body(req)));
        if(name==='/admin/api/field/start')return json(200,field.start(res));
        if(name==='/admin/api/quality/review')return json(200,quality.review(await body(req)));
        if(name==='/admin/api/quality/run')return json(200,quality.start((await body(req)).full===true));
        if(name==='/admin/api/scans/review')return json(200,scans.review(await body(req)));
        if(name==='/admin/api/views'){
          const chunks=[];let bytes=0;
          for await(const part of req){bytes+=part.length;if(bytes>500000)return json(413,{error:'Export too large'});chunks.push(part)}
          let rows;try{rows=JSON.parse(Buffer.concat(chunks).toString())}catch{return json(400,{error:'Invalid export'})}
          catalog.stageViews(rows,req.headers['if-match']);return json(200,catalog.status());
        }
        if(name==='/admin/api/rollback'){catalog.rollback(req.headers['if-match']);return json(200,catalog.status())}
        if(name==='/admin/api/check'){await catalog.checkSources();return json(200,catalog.status())}
        if(name==='/admin/api/stage'){catalog.stage();return json(200,catalog.status())}
        if(['/admin/api/publish','/admin/api/reject'].includes(name)){catalog.decide(name.split('/').pop(),req.headers['if-match']);return json(200,catalog.status())}
      }
      return json(403,{error:'Unsupported dashboard request.'});
    }
    if(!['GET','HEAD'].includes(req.method))return finish(405,'text/plain','Read only');
    const live=catalog.active;
    if(name==='/israel-local.json')return json(200,israel.data);
    if(name==='/health')return json(200,{status:'ok',catalog:live.hash});
    if(name==='/catalog/v1.json'){
      const phone=phoneRelease(live);
      res.setHeader('ETag','"'+phone.hash+'"');
      if(req.headers['if-none-match']==='"'+phone.hash+'"')return finish(304,'application/json');
      return finish(200,'application/json',phone.payload);
    }
    const asset=name.slice(1),type=types[path.extname(asset)]||'application/octet-stream';
    if(live.assets.has(asset))return finish(200,type,live.assets.get(asset));
    if(/^r\d+\.bin$/.test(asset))return finish(404,'text/plain','Unknown segment');
    const file=path.resolve(catalog.root,'.'+(name==='/'?'/index.html':name));
    if(!file.startsWith(catalog.root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return finish(404,'text/plain','Unknown resource');
    res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','X-Content-Type-Options':'nosniff'});
    if(req.method==='HEAD')return res.end();
    fs.createReadStream(file).on('error',()=>res.destroy()).pipe(res);
  }catch(e){if(!res.headersSent)json(e.status||400,{error:e.status?e.message:'Could not complete the operation. Check the server log.'});if(!e.status)console.error(e.message)}
}).listen(Number(process.env.PORT||8080),process.env.HOST||'127.0.0.1');
