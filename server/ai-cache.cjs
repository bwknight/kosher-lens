// Share only results of server-generated barcode queries, never user-provided media.
const {randomUUID}=require('node:crypto');
const hour=3600000;
module.exports=function createCache({db,transaction,productStatus,publish,check,string}){
  db.exec(`
    CREATE TABLE IF NOT EXISTS ai_cache(
      country TEXT,gtin TEXT,revision TEXT,token TEXT UNIQUE,result TEXT,at INTEGER,
      expires INTEGER,hits INTEGER,cost INTEGER,approved INTEGER,PRIMARY KEY(country,gtin));
    CREATE INDEX IF NOT EXISTS ai_expiry ON ai_cache(expires);
    CREATE TABLE IF NOT EXISTS ai_savings(id INTEGER PRIMARY KEY,calls INTEGER,micros INTEGER,views INTEGER);
    INSERT OR IGNORE INTO ai_savings VALUES(1,0,0,0);`);
  const get=db.prepare('SELECT * FROM ai_cache WHERE country=? AND gtin=?');
  const remove=db.prepare('DELETE FROM ai_cache WHERE token=?');
  const inFlight=new Map();
  let revision=()=> 'initial';
  function active(row){
    return row && row.expires>Date.now() && (row.approved || row.revision===revision(row.country));
  }
  function hit(row,paid){
    db.prepare('UPDATE ai_cache SET hits=hits+1 WHERE token=?').run(row.token);
    db.prepare('UPDATE ai_savings SET views=views+1,calls=calls+?,micros=micros+? WHERE id=1')
      .run(+paid,paid?row.cost:0);
    return {...JSON.parse(row.result),cached:true,checkedAt:row.at,expires:row.expires};
  }
  function read(country,barcode,paid=false){
    if(productStatus({country,barcode}).decision)return {reviewed:true};
    const row=get.get(country,barcode.padStart(14,'0'));
    if(!active(row)||row.approved)return null;
    return hit(row,paid);
  }
  async function resolve(country,barcode,provider){
    const gtin=barcode.padStart(14,'0'),rev=revision(country);
    const prior=read(country,barcode,true);
    if(prior)return prior;
    const key=JSON.stringify([country,gtin,rev]);
    if(inFlight.has(key)){
      await inFlight.get(key);
      return read(country,barcode,true)||{unclear:true};
    }
    const task=(async()=>{
      const {result,cost}=await provider();
      if(productStatus({country,barcode}).decision)return {reviewed:true};
      if(revision(country)!==rev)return {unclear:true};
      const at=Date.now(),ttl=result.unclear||!result.name?1:result.finding==='unknown'?24:168;
      db.prepare('DELETE FROM ai_cache WHERE expires<=?').run(at);
      db.prepare('INSERT OR REPLACE INTO ai_cache VALUES(?,?,?,?,?,?,?,0,?,0)')
        .run(country,gtin,rev,randomUUID(),JSON.stringify(result),at,at+ttl*hour,cost);
      return result;
    })();
    inFlight.set(key,task);
    try{return await task}finally{inFlight.delete(key)}
  }
  function list(params){
    const offset=Math.max(0,parseInt(params.get('offset'),10)||0);
    const q=(params.get('q')||'').trim().toLowerCase().slice(0,100);
    const rows=[],now=Date.now();
    let total=0,pending=0;
    for(const row of db.prepare('SELECT * FROM ai_cache WHERE expires>? ORDER BY approved, at DESC,token').iterate(now)){
      if(!active(row))continue;
      const result=JSON.parse(row.result);
      if(!row.approved)pending++;
      if(q&&![row.country,row.gtin,result.name,result.manufacturer].join(' ').toLowerCase().includes(q))continue;
      if(total++<offset||rows.length>=25)continue;
      rows.push({country:row.country,gtin:row.gtin,token:row.token,at:row.at,expires:row.expires,hits:row.hits,
        result,approved:!!row.approved});
    }
    return {rows,total,pending,...db.prepare('SELECT calls,micros,views FROM ai_savings').get()};
  }
  function edit({token,action,name,manufacturer}){
    return transaction(()=>{
      const row=db.prepare('SELECT * FROM ai_cache WHERE token=?').get(string(token,50));
      check(active(row),'Result changed or expired. Refresh.',409);
      const {country,gtin}=row;
      const current=db.prepare('SELECT * FROM product_status WHERE country=? AND gtin=?').get(country,gtin);
      if(action==='delete'){
        if(row.approved)db.prepare('DELETE FROM product_status WHERE country=? AND gtin=? AND reviewed=?').run(country,gtin,row.approved);
        remove.run(token);return {ok:true};
      }
      check(['correct','kosher','not-kosher'].includes(action),'Invalid action');
      check(!current?.decision||current.reviewed===row.approved||current.reviewed<Date.now()-90*24*hour,'Review changed. Refresh.',409);
      const result=JSON.parse(row.result);
      result.name=string(name,120);result.manufacturer=string(manufacturer||'',120);
      check(result.name,'Enter a product name');
      result.unclear=false;
      const now=Date.now();
      if(action==='correct'){
        check(!row.approved,'Delete the approval before resetting it.',409);
        Object.assign(result,{finding:'unknown',links:[],mark:'',corrected:true});
      }else{
        publish(country,gtin,action,now,result.name);
        result.decision=action;
      }
      db.prepare('UPDATE ai_cache SET token=?,result=?,at=?,expires=?,approved=? WHERE token=?')
        .run(randomUUID(),JSON.stringify(result),now,now+(action==='correct'?7:90)*24*hour,action==='correct'?0:now,token);
      return {ok:true};
    });
  }
  function invalidate(country,barcode){
    if(barcode)db.prepare('DELETE FROM ai_cache WHERE country=? AND gtin=?').run(country,barcode.padStart(14,'0'));
  }
  return {resolve,read,list,edit,invalidate,setRevision(fn){revision=fn}};
};
