import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'

export function seed(db,barcode){
 const read=file=>readFileSync(new URL('./data/'+file,import.meta.url))
 const italy=JSON.parse(read('italy.json'))
 const argentina=JSON.parse(read('ajdut-records.json'))
 const counts={}
 db.exec(`BEGIN IMMEDIATE;
 DROP TABLE IF EXISTS refs;
 CREATE TABLE refs(market TEXT,name TEXT,details TEXT,source TEXT);
 DELETE FROM products WHERE updated=0 AND scans=0 AND status='Listed';
 UPDATE products SET name='',source='',conditions='',status='Unverified' WHERE updated=0 AND status='Listed';`)
 const insert=db.prepare('INSERT INTO refs VALUES(?,?,?,?)')
 const codes=new Map()
 function add(market,name,details,source,ids=[]){
  insert.run(market,name,details,source)
  counts[market]=(counts[market]||0)+1
  for(const raw of new Set(ids)){
   let code
   try{code=barcode(raw)}catch{continue}
   codes.set(code,codes.has(code)?null:[name,details,source])
  }
 }
 for(const p of italy.prodotti){
  const section=italy.note.filter(n=>n.sezione===p.sezione).map(n=>n.en||n.it)
  add('Italy',[p.marca,p.nome,p.formato].filter(Boolean).join(' '),
   ['Italy only · ARI '+italy.anno+' · snapshot 2026-12-14',p.sezione,p.stato,p.hekhsher,p.simbolo?'Check required symbol':'',p.note,...section].filter(Boolean).join(' · '),
   'https://www.comunitaebraicabologna.it/it/cultura/casherut/prodotti-kosher',p.codici)
 }
 for(const [id,[name,note,ids]] of Object.entries(argentina.records)){
  add('Argentina',name,'Argentina only · Ajdut snapshot '+argentina.date+' · '+note,'https://kosher.org.ar/producto/'+id,ids)
 }
 for(const p of JSON.parse(read('colombia.json'))){
  add('Colombia',p.brand+' '+p.name,['VKC snapshot 2026-12-14',p.maker,p.category,p.status,p.note].filter(Boolean).join(' · '),'https://koshervkc.com/productos/')
 }
 for(let i=0;i<30;i++){
  for(const r of JSON.parse(gunzipSync(read('r'+i+'.bin')))){
   const keys=['Hebrew','Maker','Importer','Origin','Supervisor','Certificate','Expiry','Classification','Codes','Lot','Additional date','Date restrictions','Label']
   add('Israel',r[0]||r[1],['Chief Rabbinate snapshot 2026-12-17',...keys.map((k,j)=>r[j+1]?k+' '+r[j+1]:'')].filter(Boolean).join(' · '),'https://data.gov.il/he/datasets/rabanot/mazon')
  }
 }
 const save=db.prepare(`INSERT INTO products(code,name,conditions,source,status) VALUES(?,?,?,?,'Listed')
 ON CONFLICT(code) DO UPDATE SET name=excluded.name,conditions=excluded.conditions,source=excluded.source,status='Listed'
 WHERE products.updated=0 AND products.status='Unverified'`)
 let matched=0
 for(const [code,item] of codes)if(item)matched+=save.run(code,...item).changes
 db.exec('COMMIT')
 console.log({counts,matched})
 return counts
}
