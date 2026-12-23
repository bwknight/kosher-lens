// Integer nanodollars preserve the cached-input rate without rounding per call.
const rates=new Map([
  ['gpt-6.3-astra',{input:8000,cached:400,output:40000}],
  ['gpt-5.4',{input:2500,cached:250,output:15000}]
]);
module.exports=function ledger(db){
  db.exec(`CREATE TABLE IF NOT EXISTS ai_calls(
    id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER, day TEXT, mode TEXT, country TEXT,
    model TEXT, status TEXT, input INTEGER, cached INTEGER, output INTEGER, searches INTEGER, nano INTEGER);
    CREATE INDEX IF NOT EXISTS ai_calls_day ON ai_calls(day)`);
  function begin(day,mode,country,model){
    db.prepare('DELETE FROM ai_calls WHERE at<?').run(Date.now()-90*86400000);
    return db.prepare("INSERT INTO ai_calls(at,day,mode,country,model,status) VALUES(?,?,?,?,?,'pending')")
      .run(Date.now(),day,mode,country,model).lastInsertRowid;
  }
  function finish(id,r){
    const usage=r?.usage, input=usage?.input_tokens,output=usage?.output_tokens,cached=usage?.input_tokens_details?.cached_tokens??0;
    const searches=Array.isArray(r?.output)?r.output.filter(x=>x.type==='web_search_call').length:0;
    const priced=[input,output,cached].every(n=>Number.isSafeInteger(n)&&n>=0)&&cached<=input;
    const rate=rates.get(db.prepare('SELECT model FROM ai_calls WHERE id=?').get(id)?.model);
    const nano=priced&&rate?(input-cached)*rate.input+cached*rate.cached+output*rate.output+searches*10000000:null;
    const status=r?.status==='completed'?'completed':r?.status==='incomplete'?'incomplete':'error';
    db.prepare('UPDATE ai_calls SET status=?,input=?,cached=?,output=?,searches=?,nano=? WHERE id=?')
      .run(status,input??null,priced?cached:null,output??null,r?searches:null,nano,id);
    return nano;
  }
  function list(params){
    const days=[1,7,30,90].includes(+params.get('days'))?+params.get('days'):1;
    const since=new Date(Date.now()-(days-1)*86400000).toISOString().slice(0,10);
    const offset=Math.max(0,parseInt(params.get('offset'),10)||0);
    const summary=db.prepare('SELECT count(*) AS logged,count(nano) AS priced,coalesce(sum(nano),0) AS total FROM ai_calls WHERE day>=?').get(since);
    const calls=db.prepare('SELECT coalesce(sum(calls),0) AS n FROM usage WHERE day>=?').get(since).n;
    const rows=db.prepare('SELECT * FROM ai_calls WHERE day>=? ORDER BY id DESC LIMIT 25 OFFSET ?').all(since,offset);
    return {...summary,calls,rows};
  }
  return {begin,finish,list};
};
