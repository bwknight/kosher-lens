// Isolated from the certification and product stores. This module cannot publish a verdict.
const {DatabaseSync}=require('node:sqlite');
const {randomBytes,randomUUID,createHash}=require('node:crypto');
const fs=require('node:fs'),path=require('node:path');
const {countries}=require('./check-sources.cjs');
const day=86400000,target=10;
const dir=path.resolve(process.env.KL_STATE||path.join(__dirname,'../catalog-state'));
fs.mkdirSync(dir,{recursive:true,mode:0o700});
const db=new DatabaseSync(path.join(dir,'field.sqlite'));
db.exec([
  'PRAGMA busy_timeout=5000',
  'CREATE TABLE IF NOT EXISTS sessions(digest TEXT PRIMARY KEY,expires INTEGER)',
  'CREATE TABLE IF NOT EXISTS batches(id TEXT PRIMARY KEY,at INTEGER,announced INTEGER)',
  'CREATE TABLE IF NOT EXISTS failures(id TEXT PRIMARY KEY,at INTEGER,country TEXT,method TEXT,barcode TEXT,observed TEXT,reason TEXT,stage TEXT,seal INTEGER,label INTEGER,build TEXT,expected TEXT,batch TEXT)',
  'CREATE INDEX IF NOT EXISTS by_batch ON failures(batch,at)'
].join(';\n'));
const hash=token=>createHash('sha256').update(token).digest('hex');
function cookie(res,token){
  res.setHeader('Set-Cookie','klField='+token+'; HttpOnly; Path=/api/field; SameSite=Strict; Max-Age='+
    (token?30*86400:0)+(process.env.RAILWAY_ENVIRONMENT_ID||process.env.NODE_ENV==='production'?'; Secure':''));
}
function start(res){
  const token=randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sessions VALUES(?,?)').run(hash(token),Date.now()+30*day);
  cookie(res,token);
  return {started:true};
}
function ensure(ok,status=400){
  if(!ok)throw Object.assign(Error(status===403?'Start a field test from the dashboard.':'Invalid field report'),{status});
}
function validate(row){
  ensure(row&&typeof row==='object'&&Object.keys(row).sort().join(',')==='barcode,build,country,expected,id,label,method,observed,reason,seal,stage');
  const {id,country,method,barcode,observed,reason,stage,seal,label,build}=row;
  ensure(typeof id==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id));
  ensure(typeof country==='string'&&Object.hasOwn(countries,country));
  ensure(['barcode','manual','photo','shelf'].includes(method)&&['listed','negative','review','none'].includes(observed));
  ensure(['unverified','no-read','camera','wrong-product','missed-kosher','wrong-green','other','scanner-error'].includes(reason));
  ensure(['live','frozen','camera','lookup','photo','ai','review'].includes(stage));
  ensure(typeof seal==='boolean'&&typeof label==='boolean'&&typeof build==='string'&&/^v\d{1,5}$/.test(build));
  ensure([barcode,row.expected].every(code=>typeof code==='string'&&(!code||(/^(?:\d{8}|\d{12,14})$/.test(code)&&!/^0+$/.test(code)&&
    [...code].reverse().reduce((sum,n,i)=>sum+Number(n)*(i%2?3:1),0)%10===0))));
  ensure(reason!=='unverified'||observed==='review');
}
function progress(){
  const pending=db.prepare('SELECT count(*) n FROM failures WHERE batch IS NULL').get().n;
  const batches=db.prepare('SELECT count(*) n FROM batches').get().n;
  return {pending,batches,target};
}
// Only enumerated signals and optional product codes go to private runtime logs.
// No camera pixels, OCR, user-supplied names, scan IDs or session credentials.
function announce(id){
  const cases=db.prepare('SELECT country,method,barcode,observed,reason,stage,seal,label,build,expected FROM failures WHERE batch=? ORDER BY rowid').all(id);
  if(cases.length!==target)return;
  console.log('KL_FIELD_BATCH '+JSON.stringify({id,cases}));
  db.prepare('UPDATE batches SET announced=? WHERE id=?').run(Date.now(),id);
}
function maintain(){
  const now=Date.now(),cutoff=now-90*day;
  db.prepare('DELETE FROM sessions WHERE expires<=?').run(now);
  db.prepare('DELETE FROM failures WHERE at<?').run(cutoff);
  db.prepare('DELETE FROM batches WHERE at<?').run(cutoff);
  // Recover a committed batch after interruption and cover missed watcher runs.
  for(const row of db.prepare('SELECT id FROM batches WHERE announced=0 OR (at>? AND announced<?)').all(now-14*day,now-2*day))announce(row.id);
}
maintain();setInterval(maintain,3600000).unref();
if(process.env.RAILWAY_ENVIRONMENT_ID)console.log('KL_FIELD_READY v1 threshold=10');
function ingest(rows){
  ensure(Array.isArray(rows)&&rows.length<=25);
  rows.forEach(validate);
  const ready=new Set();
  db.exec('BEGIN IMMEDIATE');
  try{
    for(const r of rows){
      const inserted=db.prepare('INSERT OR IGNORE INTO failures VALUES(?,?,?,?,?,?,?,?,?,?,?,?,NULL)')
        .run(r.id,Date.now(),r.country,r.method,r.barcode,r.observed,r.reason,r.stage,+r.seal,+r.label,r.build,r.expected).changes;
      if(!inserted){
        // Explicit feedback wins over a retry of an automatic report.
        if(['missed-kosher','wrong-green','wrong-product','other'].includes(r.reason)){
          const changed=db.prepare("UPDATE failures SET reason=?,expected=? WHERE id=? AND reason IN ('unverified','no-read','camera','scanner-error') RETURNING batch").get(r.reason,r.expected,r.id);
          if(changed?.batch)ready.add(changed.batch);
        }
        continue;
      }
      if(progress().pending===target){
        const id=randomUUID();
        db.prepare('INSERT INTO batches VALUES(?,?,0)').run(id,Date.now());
        db.prepare('UPDATE failures SET batch=? WHERE batch IS NULL').run(id);
        ready.add(id);
      }
    }
    db.exec('COMMIT');
  }catch(e){db.exec('ROLLBACK');throw e}
  for(const id of ready)announce(id);
  return {...progress(),received:rows.length};
}
async function handle(req,res,read){
  const token=req.headers.cookie?.match(/(?:^|;\s*)klField=([a-f0-9]{64})(?:;|$)/)?.[1];
  ensure(process.env.KL_ADMIN_PASSWORD&&token&&db.prepare('SELECT 1 FROM sessions WHERE digest=? AND expires>?').get(hash(token),Date.now()),403);
  ensure(req.method==='POST'&&req.headers['content-type']==='application/json'&&req.headers['x-field-test']==='v1',405);
  const body=await read(req);
  if(body?.stop===true){
    db.prepare('DELETE FROM sessions WHERE digest=?').run(hash(token));
    cookie(res,'');
    return {stopped:true};
  }
  return ingest(body);
}
function list(offset){
  const start=Math.max(0,parseInt(offset,10)||0);
  return {...progress(),total:db.prepare('SELECT count(*) n FROM failures').get().n,
    rows:db.prepare('SELECT at,country,method,barcode,observed,reason,stage,seal,label,build,expected,batch FROM failures ORDER BY rowid DESC LIMIT 30 OFFSET ?').all(start)};
}
module.exports={start,handle,list,ingest};
