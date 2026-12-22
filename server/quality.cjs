// Private opt-in holdout. Never consult these examples for product approval.
const {DatabaseSync}=require('node:sqlite');
const {randomUUID,createHash}=require('node:crypto');
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const {countries}=require('./check-sources.cjs');
const dir=path.resolve(process.env.KL_STATE||path.join(__dirname,'../catalog-state'));
const db=new DatabaseSync(path.join(dir,'quality.sqlite'));
db.exec("CREATE TABLE IF NOT EXISTS samples(id TEXT PRIMARY KEY,at INTEGER,country TEXT,image BLOB,code TEXT,stage TEXT,version INTEGER)");
db.exec("CREATE TABLE IF NOT EXISTS reports(at INTEGER PRIMARY KEY, report TEXT)");
let busy=false,progress='',error='',requests=0,minute=0;
const max=3000000,day=86400000;
function ensure(ok,message,status=400){if(!ok)throw Object.assign(Error(message),{status})}
function purge(){
  db.prepare("DELETE FROM samples WHERE at < ? OR (stage='pending' AND at < ?)").run(Date.now()-90*day,Date.now()-14*day);
  db.prepare('DELETE FROM reports WHERE at < ?').run(Date.now()-90*day);
}
purge();setInterval(purge,3600000).unref();
function valid(code){
  return typeof code==='string'&&/^(?:\d{8}|\d{12,14})$/.test(code)&&!/^0+$/.test(code)&&
    [...code].reverse().reduce((s,x,i)=>s+x*(i%2?3:1),0)%10===0;
}
// A fixed pixel buffer has no metadata, active content or decompression step.
async function submit(req,country){
  ensure(req.method==='POST'&&req.headers['content-type']==='application/octet-stream'&&req.headers['x-qa-consent']==='holdout-v1'&&Object.hasOwn(countries,country),'Photo consent and country required.');
  const now=Math.floor(Date.now()/60000);
  if(now!==minute){minute=now;requests=0}
  ensure(++requests<=12,'Too many photos. Try later.',429);
  const parts=[];let bytes=0;
  for await(const part of req){bytes+=part.length;ensure(bytes<=max,'Photo too large.',413);parts.push(part)}
  const image=Buffer.concat(parts);
  ensure(bytes>=4,'Missing photo.');
  const w=image.readUInt16BE(0),h=image.readUInt16BE(2);
  ensure(w>=32&&h>=32&&w<=1280&&h<=1280&&bytes===4+w*h*3,'Invalid photo dimensions.');
  ensure(db.prepare("SELECT count(*) n FROM samples WHERE stage='pending'").get().n<40,'Review queue full.',429);
  const id=randomUUID();
  db.prepare("INSERT INTO samples VALUES(?,?,?,?,?,'pending',0)").run(id,Date.now(),country,image,'');
  return {received:true};
}
function review({id,version,code,action}){
  ensure(typeof id==='string'&&Number.isInteger(version),'Invalid review.');
  if(action==='remove'){
    ensure(db.prepare('DELETE FROM samples WHERE id=? AND version=?').run(id,version).changes,'Refresh the queue.',409);
    // No images in reports. Remove identifying case references upon deletion.
    for(const {at,report} of db.prepare('SELECT * FROM reports').all()){
      const r=JSON.parse(report);
      if(r.rows.some(x=>x.id===id))db.prepare('DELETE FROM reports WHERE at=?').run(at);
    }
    return {removed:true};
  }
  ensure(action==='approve'&&valid(code),'Enter the complete barcode including its check digit.');
  ensure(db.prepare("UPDATE samples SET stage='test',code=?,version=version+1 WHERE id=? AND version=?").run(code,id,version).changes,'Refresh the queue.',409);
  return {approved:true};
}
function image(id){
  const row=db.prepare('SELECT image FROM samples WHERE id=?').get(id);
  ensure(row,'Photo no longer available.',404);return Buffer.from(row.image);
}
function list(){
  purge();
  const rows=db.prepare('SELECT id,country,code,stage,at,version FROM samples ORDER BY at DESC').all();
  const reports=db.prepare('SELECT report FROM reports ORDER BY at DESC LIMIT 2').all().map(x=>JSON.parse(x.report));
  const release=path.join(__dirname,'../qa/results/quick-0.json');
  return {busy,error,progress,rows,reports,release:fs.existsSync(release)?JSON.parse(fs.readFileSync(release)):null};
}
function start(full){
  ensure(!busy,'A benchmark is running.',409);
  const cases=db.prepare("SELECT id,version,country,code FROM samples WHERE stage='test' ORDER BY id").all();
  ensure(cases.length,'Approve a test photo first.');
  const signature=createHash('sha256').update(JSON.stringify([full,cases])).digest('hex');
  const report={signature,full,at:Date.now(),groups:{},time:0,rows:[],revision:process.env.RAILWAY_GIT_COMMIT_SHA?.slice(0,10)||'local'};
  busy=true;error='';progress='0 / '+cases.length;
  (async()=>{
    try{
      for(const item of cases){
        const row=await runChild(item.id,full);
        report.rows.push({...row.row,id:item.id});report.time+=row.time;
        for(const [name,stats] of Object.entries(row.groups)){
          const dest=report.groups[name]??={};
          for(const [k,v] of Object.entries(stats))dest[k]=(dest[k]||0)+v;
        }
        progress=report.rows.length+' / '+cases.length;
      }
      for(const c of cases)ensure(db.prepare('SELECT 1 FROM samples WHERE id=? AND version=?').get(c.id,c.version),'A case changed. Rerun.');
      db.prepare('INSERT INTO reports VALUES(?,?)').run(report.at,JSON.stringify(report));
      db.exec('DELETE FROM reports WHERE at NOT IN (SELECT at FROM reports ORDER BY at DESC LIMIT 10)');
    }catch(e){error='Benchmark interrupted. Check the reviewed cases and rerun.'}
    finally{busy=false}
  })();
  return {started:true};
}
function runChild(id,full,variant){
  return new Promise((resolve,reject)=>{
    const child=cp.fork(path.join(__dirname,'../qa/worker.cjs'),[id,full?'full':'quick',variant||''],{
      env:{KL_STATE:dir,PATH:process.env.PATH,NODE_PATH:process.env.NODE_PATH},execArgv:['--expose-gc','--max-old-space-size=192'],serialization:'advanced',timeout:480000});
    child.once('error',reject);
    child.once('message',resolve);
    child.once('exit',()=>reject(Error('No benchmark result')));
  });
}
let previewing=false;
async function preview(id,variant){
  ensure(!previewing,'Preview busy.',429);ensure(/^[a-z]+( \d{1,4})?$/.test(variant),'Invalid transformation.');
  previewing=true;try{return await runChild(id,false,variant)}finally{previewing=false}
}
module.exports={submit,list,review,image,start,preview,valid};
