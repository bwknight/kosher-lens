// Public catalog projection. Private scan history and revocable reviewer decisions
// stay in scans.sqlite, and are only consulted for individual requested codes.
const {DatabaseSync}=require('node:sqlite');
const path=require('node:path'),fs=require('node:fs'),{createHash}=require('node:crypto');
const seed=require('../KosherLens/Web/product-data.js');
const israel=require('../KosherLens/Web/israel.js');
function normalize(n){
  n=String(n??'');
  return /^(?:\d{8}|\d{12,14})$/.test(n)&&!/^0+$/.test(n)&&
    [...n].reverse().reduce((s,d,i)=>s+Number(d)*(i%2?3:1),0)%10===0?n.padStart(14,'0'):null;
}
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
function createStore(dir=process.env.KL_STATE||path.join(__dirname,'../catalog-state')){
  fs.mkdirSync(dir,{recursive:true,mode:0o700});
  const db=new DatabaseSync(path.join(dir,'products.sqlite'));
  db.exec(`PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS catalog_revision(id INTEGER PRIMARY KEY, value TEXT);
    CREATE TABLE IF NOT EXISTS products(id TEXT PRIMARY KEY, country TEXT NOT NULL, name TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS product_barcodes(product TEXT REFERENCES products ON DELETE CASCADE, gtin TEXT, PRIMARY KEY(product,gtin));
    CREATE INDEX IF NOT EXISTS gtins ON product_barcodes(gtin);
    CREATE TABLE IF NOT EXISTS product_aliases(product TEXT REFERENCES products ON DELETE CASCADE, name TEXT, PRIMARY KEY(product,name));
    CREATE TABLE IF NOT EXISTS certifications(product TEXT PRIMARY KEY REFERENCES products ON DELETE CASCADE, source TEXT, kind TEXT, checked TEXT, expires TEXT, conditions TEXT);
    CREATE TABLE IF NOT EXISTS certification_symbols(product TEXT REFERENCES products ON DELETE CASCADE, symbol TEXT, PRIMARY KEY(product,symbol));
    CREATE TABLE IF NOT EXISTS product_images(product TEXT REFERENCES products ON DELETE CASCADE, vector TEXT, PRIMARY KEY(product,vector));`);
  let last,groups=[],revision='',snapshots=new Map();
  function refresh(release,data){
    const next=Object.values(data);
    if(release===last&&groups.length===next.length&&groups.every((x,i)=>x===next[i]))return revision;
    const version=hash([1,release.hash,data,seed]);
    if(db.prepare('SELECT value FROM catalog_revision WHERE id=1').get()?.value!==version){
      const put=db.prepare('INSERT INTO products VALUES(?,?,?)'),
        barcode=db.prepare('INSERT OR IGNORE INTO product_barcodes VALUES(?,?)'),
        alias=db.prepare('INSERT OR IGNORE INTO product_aliases VALUES(?,?)'),
        claim=db.prepare('INSERT INTO certifications VALUES(?,?,?,?,?,?)'),
        seal=db.prepare('INSERT OR IGNORE INTO certification_symbols VALUES(?,?)'),
        image=db.prepare('INSERT OR IGNORE INTO product_images VALUES(?,?)');
      function add(id,name,codes,kind,source,date,conditions,expires='',other='',symbol=''){
        put.run(id,id.slice(0,2),String(name||id));
        if(other)alias.run(id,String(other));
        for(const n of codes){const key=normalize(n);if(key)barcode.run(id,key)}
        if(symbol)seal.run(id,String(symbol));
        if(kind!=='identity')claim.run(id,source||'',kind,date||'',expires,JSON.stringify(conditions||{}));
      }
      db.exec('BEGIN IMMEDIATE');
      try{
        db.exec('DELETE FROM products');
        const versions=release.data.versions;
        release.lists.IT.forEach((r,i)=>add('IT:'+i,[r.marca,r.nome,r.formato].filter(Boolean).join(' '),
          r.codici||[],'registry',versions.IT.source,versions.IT.date,{status:r.stato,mark:r.simbolo,note:r.note_en||r.note,
            section:release.italy.note.filter(x=>x.sezione===r.sezione)},'','',r.hekhsher));
        release.lists.CO.forEach((r,i)=>add('CO:'+i,[r.brand,r.name].join(' '),[],'registry',versions.CO.source,versions.CO.date,{status:r.status,note:r.note}));
        release.data.ajRows.forEach(([code,[id,name,note]],i)=>add('AR:'+i,name,[code],'conditional','https://kosher.org.ar/producto/'+id,release.data.ajDate,{note}));
        release.lists.IL.forEach((r,i)=>{
          const codes=String(r[9]||'').match(/\d+/g)||[];
          add('IL:'+i,r[0]||r[1],codes,'import',versions.IL.source,versions.IL.date,
            {row:i,supervisor:r[5],ref:r[6],lot:r[10],dates:[r[11],r[12]],label:r[13],status:r[8]},
            String(r[7]||''),r[1],r[5]);
        });
        for(const r of israel.build(data).rows){
          if(!r.code)continue;
          add('IL:local:'+r.id,r.display,[r.code],r.key==='osem'&&r.claim?'manufacturer':'identity',r.url,r.date,{claim:r.claim},'',r.name);
        }
        for(const r of [seed.peanut,...seed.snacks,...seed.identities])
          add('IL:seed:'+r.code,r.name,[r.code],r.seal?'manufacturer':'identity',r.source,r.date,{seal:r.seal},'',r.he||r.hebrew,r.seal);
        for(const [i,v] of release.vision)image.run('IT:'+i,JSON.stringify(v));
        db.prepare('INSERT OR REPLACE INTO catalog_revision VALUES(1,?)').run(version);
        db.exec('COMMIT');
      }catch(err){db.exec('ROLLBACK');throw err}
    }
    revision=version;last=release;groups=next;snapshots.clear();
    return version;
  }
  function snapshot(country,known){
    if(!revision||!['IL','IT','AR','CO'].includes(country))throw Object.assign(Error('Unsupported catalog'),{status:400});
    if(known===revision)return {country,revision,unchanged:true};
    if(!snapshots.has(country)){
      // Keep all collisions. Never silently select the first result.
      const rows=db.prepare(`SELECT b.gtin,p.id,p.name,c.kind,c.checked,c.expires,c.conditions
        FROM products p JOIN product_barcodes b ON b.product=p.id
        LEFT JOIN certifications c ON c.product=p.id WHERE p.country=? ORDER BY b.gtin,p.id`).all(country)
        .map(r=>[r.gtin,r.name,r.kind||'identity',r.checked,r.expires,r.kind==='import'?JSON.parse(r.conditions).row:null,r.id]);
      snapshots.set(country,{country,revision,version:last.data.versions[country]?.version||last.data.ajDate,rows});
    }
    return snapshots.get(country);
  }
  return {refresh,snapshot,close:()=>db.close()};
}
module.exports={createStore,normalize};
