import {seed} from './import.mjs'
import {DatabaseSync} from 'node:sqlite'
import {createServer} from 'node:http'
import {readFileSync,readdirSync} from 'node:fs'
import {timingSafeEqual,createHash} from 'node:crypto'

const db=new DatabaseSync(process.env.DB || 'lens.sqlite')
const admin=readFileSync(new URL('admin.html',import.meta.url))
const files=new Map(readdirSync(new URL('web/',import.meta.url)).map(name=>[
 name==='index.html'?'/':'/'+name,readFileSync(new URL('web/'+name,import.meta.url))
]))
const secret=process.env.ADMIN_TOKEN
const hash=s=>createHash('sha256').update(s).digest()
db.exec(`PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS products(
 code TEXT PRIMARY KEY, name TEXT DEFAULT '', status TEXT DEFAULT 'Unverified',
 source TEXT DEFAULT '', conditions TEXT DEFAULT '', expiry TEXT DEFAULT '',
 scans INTEGER DEFAULT 0, updated INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS totals(mode TEXT PRIMARY KEY, n INTEGER);
CREATE TABLE IF NOT EXISTS history(code TEXT, time INTEGER, record TEXT);`)
const fields=`code,name,CASE WHEN status='Listed' THEN status WHEN expiry<date('now') THEN 'Unverified' ELSE status END status,source,conditions,expiry,updated`
const query=(sql,...args)=>db.prepare(sql).all(...args)
const run=(sql,...args)=>db.prepare(sql).run(...args)
function validate(ok){if(!ok)throw Object.assign(Error(),{status:400})}
function barcode(s){
 validate(typeof s==='string' && /^(?:\d{8}|\d{12,14})$/.test(s) && !/^0+$/.test(s))
 validate([...s].reverse().reduce((sum,d,i)=>sum+d*(i%2?3:1),0)%10===0)
 return s.padStart(14,'0')
}
function review(p){
 const code=barcode(p.code)
 for(const k of ['name','status','source','conditions','expiry'])validate(typeof p[k]==='string'&&p[k].length<=(k==="conditions"?2500:300))
 validate(Number.isSafeInteger(p.updated))
 validate(p.name.trim() && ['Kosher','Not kosher','Unverified'].includes(p.status))
 if(p.status!=='Unverified'){
  validate(URL.canParse(p.source)&&new URL(p.source).protocol==='https:')
  validate(/^\d{4}-\d\d-\d\d$/.test(p.expiry)&&Number.isFinite(Date.parse(p.expiry))&&
    new Date(p.expiry).toISOString().startsWith(p.expiry)&&p.expiry>=new Date().toISOString().slice(0,10))
 }
 const now=Date.now()
 db.exec('BEGIN IMMEDIATE')
 try{
  run('INSERT OR IGNORE INTO products(code) VALUES(?)',code)
  const result=run('UPDATE products SET name=?,status=?,source=?,conditions=?,expiry=?,updated=? WHERE code=? AND updated=?',
    p.name.trim(),p.status,p.source,p.conditions,p.expiry,now,code,p.updated)
  if(!result.changes)throw Object.assign(Error(),{status:409})
  run('INSERT INTO history VALUES(?,?,?)',code,now,JSON.stringify(p))
  db.exec('COMMIT')
  return {saved:true}
 }catch(e){db.exec('ROLLBACK');throw e}
}
const counts=seed(db,barcode)
const limits=new Map()
setInterval(()=>limits.clear(),60000).unref()
export const server=createServer(async(req,res)=>{
 const send=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data))}
 try{
  const path=req.url.split('?')[0]
  if(req.method==='GET'){
   if(path==='/health')return send(200,{ok:true})
   if(files.has(path)){
    const type=path==='/'?'text/html;charset=utf-8':({svg:'image/svg+xml',js:'text/javascript',css:'text/css',txt:'text/plain',woff2:'font/woff2',gz:'application/gzip'})[path.split('.').pop()]
    res.writeHead(200,{'Content-Type':type,'Permissions-Policy':'camera=(self)',
     'Content-Security-Policy':"default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; img-src 'self' blob: data:; media-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'"})
    return res.end(files.get(path))
   }
   if(path==='/admin'){
    res.writeHead(200,{'Content-Type':'text/html;charset=utf-8','Content-Security-Policy':"default-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'"})
    return res.end(admin)
   }
   if(path==='/catalog')return send(200,query('SELECT '+fields+' FROM products WHERE updated>0 OR status=\'Listed\''))
  }
  if(req.method!=='POST'||!['/scan','/stats','/review','/search'].includes(path))return send(404,{})
  const ip=req.headers['x-real-ip']||req.socket.remoteAddress
  const key=ip+(path==='/scan'?'scan':'admin')
  limits.set(key,(limits.get(key)||0)+1)
  if(limits.get(key)>(path==='/scan'?240:100))return send(429,{})
  if(path!=='/scan'&&(!secret||secret.length<20||!timingSafeEqual(hash(req.headers.authorization||''),hash('Bearer '+secret))))return send(401,{})
  if(path==='/stats')return send(200,{counts,products:query('SELECT '+fields+" ,scans FROM products ORDER BY status='Unverified' DESC,scans DESC"),totals:query('SELECT * FROM totals')})
  validate(req.headers['content-type']==='application/json')
  let body=''
  req.setEncoding('utf8')
  for await(const chunk of req){body+=chunk;validate(body.length<=4096)}
  const p=JSON.parse(body)
  validate(p&&typeof p==='object'&&!Array.isArray(p))
  if(path==='/search'){
   validate(typeof p.q==='string'&&p.q.trim().length>=2)
   return send(200,query("SELECT * FROM refs WHERE instr(lower(market||' '||name||' '||details),lower(?))>0 LIMIT 50",p.q.trim()))
  }
  if(path==='/review')return send(200,review(p))
  const code=barcode(p.code)
  validate(['Barcode','Photo','Live'].includes(p.mode))
  run('INSERT INTO products(code,scans) VALUES(?,1) ON CONFLICT(code) DO UPDATE SET scans=scans+1',code)
  run('INSERT INTO totals VALUES(?,1) ON CONFLICT(mode) DO UPDATE SET n=n+1',p.mode)
  send(200,query('SELECT '+fields+' FROM products WHERE code=?',code)[0])
 }catch(e){send(e.status||(e instanceof SyntaxError?400:500),{})}
})
if(import.meta.main || process.argv[1]===new URL(import.meta.url).pathname)
 server.listen(Number(process.env.PORT||8080),process.env.HOST||'127.0.0.1')
