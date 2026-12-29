const {DatabaseSync}=require('node:sqlite');
const path=require('node:path'),fs=require('node:fs');
const {countries}=require('./check-sources.cjs');
const day=86400000,retention=90*day;
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
function check(ok,message='Invalid scan',status=400){
  if(!ok)throw Object.assign(Error(message),{status});
}
function string(x,n){
  check(typeof x==='string'&&x.length<=n&&!/[\x00-\x1f]/.test(x),'Invalid text');
  return x.trim();
}
function gtin(s){
  return typeof s==='string'&&(s===''||(/^(?:\d{8}|\d{12,14})$/.test(s)&&!/^0+$/.test(s)&&
    [...s].reverse().reduce((a,x,i)=>a+Number(x)*(i%2?3:1),0)%10===0));
}
const dir=path.resolve(process.env.KL_STATE||path.join(__dirname,'../catalog-state'));
fs.mkdirSync(dir,{recursive:true,mode:0o700});
const db=new DatabaseSync(path.join(dir,'scans.sqlite'));
db.exec(`PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS scans(
 id TEXT PRIMARY KEY,device TEXT,at INTEGER,country TEXT,method TEXT,barcode TEXT,
 name TEXT,result TEXT,reported INTEGER,seq INTEGER,
 version INTEGER DEFAULT 0,decision TEXT DEFAULT 'pending',corrected TEXT DEFAULT '',
 correctedCode TEXT DEFAULT '',evidence TEXT DEFAULT '',note TEXT DEFAULT '',updated INTEGER);
CREATE INDEX IF NOT EXISTS by_time ON scans(at);
CREATE TABLE IF NOT EXISTS reviews(id TEXT REFERENCES scans(id) ON DELETE CASCADE,
 version INTEGER,at INTEGER,decision TEXT,name TEXT,barcode TEXT,evidence TEXT,note TEXT,
 PRIMARY KEY (id,version));`);
// Keep the current country/GTIN decision separate from private scan reports.
// A later reset is authoritative even if older approvals still exist.
db.exec(`CREATE TABLE IF NOT EXISTS product_status(
 country TEXT,gtin TEXT,decision TEXT,reviewed INTEGER,publicName TEXT,legacy INTEGER,
 PRIMARY KEY(country,gtin))`);
const setStatus=db.prepare('INSERT OR REPLACE INTO product_status VALUES(?,?,?,?,?,?)');
function publish(country,barcode,decision,at,label='',legacy=0){
  if(!barcode)return;
  const value=['kosher','not-kosher'].includes(decision)?decision:'';
  setStatus.run(country,barcode.padStart(14,'0'),value,at,value?label:'',legacy);
}
// Older decisions applied to one scan only. Never publish its name or notes.
transaction(()=>{
  if(db.prepare('PRAGMA user_version').get().user_version!==0)return;
  for(const r of db.prepare(`SELECT s.country,r.barcode,r.decision,r.at,
      lag(r.barcode) OVER (PARTITION BY r.id ORDER BY r.version) previous
      FROM reviews r JOIN scans s ON s.id=r.id ORDER BY r.at,r.rowid`).all()){
    if(r.previous && r.previous!==r.barcode)publish(r.country,r.previous,'',r.at);
    publish(r.country,r.barcode,r.decision,r.at,'',1);
  }
  db.exec('PRAGMA user_version=1');
});
function productStatus({country,barcode}={}){
  check(typeof country==='string'&&Object.hasOwn(countries,country)&&barcode&&gtin(barcode));
  const row=db.prepare('SELECT decision,publicName,legacy FROM product_status WHERE country=? AND gtin=? AND reviewed>?')
    .get(country,barcode.padStart(14,'0'),Date.now()-retention);
  return row?.decision?{decision:row.decision,name:row.publicName,previousScan:!!row.legacy}:{};
}
function purge(){
  db.prepare('DELETE FROM product_status WHERE reviewed<?').run(Date.now()-retention);
  db.prepare('DELETE FROM scans WHERE at<?').run(Date.now()-retention)}
purge();setInterval(purge,3600000).unref();
function transaction(fn){
  db.exec('BEGIN IMMEDIATE');
  try{const result=fn();db.exec('COMMIT');return result}
  catch(e){db.exec('ROLLBACK');throw e}
}
const upsert=db.prepare(`INSERT INTO scans(id,device,at,country,method,barcode,name,result,reported,seq)
 VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET
 name=excluded.name,result=excluded.result,reported=max(reported,excluded.reported),seq=excluded.seq
 WHERE scans.device=excluded.device AND scans.seq<excluded.seq AND scans.country=excluded.country
 AND scans.barcode=excluded.barcode AND scans.at=excluded.at AND scans.method=excluded.method`);
function ingest(rows){
  check(Array.isArray(rows)&&rows.length&&rows.length<=25);
  return transaction(()=>{
    for(const r of rows){
      check(r&&typeof r.id==='string'&&uuid.test(r.id));
      // Older clients send a device ID. New reports are scoped to a single event.
      if(r.device===undefined)r.device=r.id;
      check(typeof r.device==='string'&&uuid.test(r.device));
      check(Object.hasOwn(countries,r.country)&&typeof r.country==='string'&&gtin(r.barcode));
      check(['barcode','photo','shelf','manual','selection'].includes(r.method)&&['admin-reviewed','unverified','listed','kosher-listing','user-confirmed','user-rejected'].includes(r.result));
      check(Number.isSafeInteger(r.at)&&r.at>Date.now()-retention&&r.at<=Date.now()+300000);
      check(Number.isSafeInteger(r.seq)&&r.seq>0&&typeof r.reported==='boolean');
      upsert.run(r.id,r.device,r.at,r.country,r.method,r.barcode,string(r.name,180),r.result,+r.reported,r.seq);
    }
    return {received:rows.length};
  });
}
function review(r){
  check(r&&uuid.test(r.id)&&Number.isInteger(r.version)&&['pending','kosher','not-kosher','unresolved'].includes(r.decision),'Invalid review');
  return transaction(()=>{
    const prior=db.prepare('SELECT * FROM scans WHERE id=? AND version=? AND seq=?').get(r.id,r.version,r.seq??-1);
    check(prior,'Scan changed or expired. Refresh and review again.',409);
    const name=r.name===undefined?(prior.version?prior.corrected:prior.name):string(r.name,180);
    const barcode=r.barcode===undefined?(prior.version?prior.correctedCode:prior.barcode):r.barcode;
    const note=r.note===undefined?prior.note:string(r.note,500);
    const evidence=r.evidence===undefined?prior.evidence:string(r.evidence,500);
    check(gtin(barcode),'Check the barcode and its check digit.');
    if(r.evidence!==undefined && evidence)
      check(/^https:\/\//i.test(evidence)&&URL.canParse(evidence),'Use an HTTPS authority link or leave it blank.');
    const at=Date.now();
    const changed=db.prepare(`UPDATE scans SET version=version+1,decision=?,corrected=?,correctedCode=?,evidence=?,note=?,updated=?
      WHERE id=? AND version=? AND seq=?`).run(r.decision,name,barcode,evidence,note,at,r.id,r.version,r.seq??-1);
    check(changed.changes===1,'Scan changed or expired. Refresh and review again.',409);
    db.prepare('INSERT INTO reviews VALUES(?,?,?,?,?,?,?,?)').run(r.id,r.version+1,at,r.decision,name,barcode,evidence,note);
    const label=r.publicName===undefined?'':string(r.publicName,180);
    if(prior.version && prior.correctedCode!==barcode){
      db.prepare('DELETE FROM product_status WHERE country=? AND gtin=? AND reviewed=?')
        .run(prior.country,prior.correctedCode.padStart(14,'0'),prior.updated);
    }
    aiCache.invalidate(prior.country,barcode);
    publish(prior.country,barcode,r.decision,at,label);
    return {version:r.version+1};
  });
}
function list(params){
  const days=[1,7,30,90].includes(+params.get('days'))?+params.get('days'):30;
  const since=Date.now()-days*day,country=params.get('country')||'';
  const args=[since,country,country];
  const scope=" FROM scans WHERE at>=? AND (?='' OR country=?)";
  const filters={
    pending:"decision='pending' AND (result IN ('unverified','kosher-listing') OR reported=1)",
    missing:"name='' AND corrected=''",reported:'reported=1',reviewed:"decision<>'pending'",all:'1'
  };
  const stats=db.prepare(`SELECT count(*) total,count(distinct CASE WHEN device<>id THEN device END) devices,
    count(distinct CASE WHEN barcode<>'' THEN printf('%014d',cast(barcode as integer)) END) products,
    count(*) FILTER(WHERE ${filters.pending}) pending,count(*) FILTER(WHERE reported=1) reports,
    count(*) FILTER(WHERE name<>'') named,count(*) FILTER(WHERE result IN ('listed','kosher-listing')) listed,
    count(*) FILTER(WHERE decision='kosher') approved`+scope).get(...args);
  const breakdown=db.prepare("SELECT country,count(*) total,count(*) FILTER(WHERE name<>'') named,count(*) FILTER(WHERE result IN ('unverified','kosher-listing')) unverified"+scope+" GROUP BY country ORDER BY total DESC").all(...args);
  // Use the same product identity as stats. Keep name-only scans separate.
  const top=extra=>db.prepare("SELECT country,max(barcode) barcode,max(name) name,count(*) total"+scope+extra+
    " GROUP BY country,CASE WHEN scans.barcode='' THEN 'name:'||scans.name ELSE printf('%014d',cast(scans.barcode as integer)) END"+
    " ORDER BY total DESC,country,barcode,name LIMIT 10").all(...args);
  const q=(params.get('q')||'').slice(0,150).toLowerCase();
  const mode=params.get('mode')||'pending',start=Math.max(0,parseInt(params.get('start'),10)||0);
  check(Object.hasOwn(filters,mode),'Invalid filter');
  const where=scope+" AND "+filters[mode]+" AND instr(lower(name||' '||barcode||' '||corrected||' '||correctedCode),?)>0";
  const total=db.prepare('SELECT count(*) n'+where).get(...args,q).n;
  const rows=db.prepare('SELECT id,at,country,method,barcode,name,result,reported,seq,version,decision,corrected,correctedCode,evidence,note,updated'+where+' ORDER BY at DESC,id LIMIT 20 OFFSET ?').all(...args,q,start);
  for(const row of rows){
    const barcode=row.version?row.correctedCode:row.barcode;
    if(barcode){
      const status=productStatus({country:row.country,barcode});
      row.publicName=status.name||'';
      row.barcodeDecision=status.decision||'';
    }
  }
  const history=db.prepare('SELECT * FROM reviews WHERE id=? ORDER BY version DESC LIMIT 10');
  for(const row of rows)if(row.version)row.history=history.all(row.id);
  return {stats,breakdown,top:top(" AND (name<>'' OR barcode<>'')"),missing:top(" AND name='' AND corrected='' AND barcode<>''"),rows,total};
}
const aiCache=require('./ai-cache.cjs')({db,transaction,productStatus,publish,check,string});
module.exports={aiCache,ingest,review,list,productStatus};
