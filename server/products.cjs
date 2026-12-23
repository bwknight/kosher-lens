// Only expose actual list rows. Product identity hints do not establish certification.
const normalize=name=>name.normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ');
const caches=new WeakMap();
function index(release){
  if(caches.has(release))return caches.get(release);
  const rows=[];
  function add(country,name,details){
    const key=[country,name,...Object.values(details)].join(' ').normalize('NFKC').toLowerCase();
    rows.push({key,normalized:normalize(name),item:{country,name,details}});
  }
  for(const p of release.lists.IT)add('IT',[p.marca,p.nome,p.formato].filter(Boolean).join(' '),{
    Classification:p.stato,Supervisor:p.hekhsher,Barcodes:p.codici?.join(', '),
    'Symbol required':p.simbolo?'Yes':'See source',Conditions:p.note_en||p.note,
    Section:p.sezione,Guidance:release.italy.note.filter(n=>n.sezione===p.sezione).map(n=>n.en||n.it).join(' · ')
  });
  for(const p of release.lists.CO)add('CO',p.brand+' '+p.name,{Maker:p.maker,Classification:p.status,Conditions:p.note});
  for(const r of release.lists.IL)add('IL',r[0]||r[1],Object.fromEntries(
    ['Hebrew','Manufacturer','Importer','Origin','Supervisor','Certificate','Expires','Classification','Codes','Lot','Additional date','Date restrictions','Label and conditions'].map((k,i)=>[k,r[i+1]])));
  for(const [barcode,[reference,name,conditions]] of release.data.ajRows)add('AR',name,{Barcode:barcode,Reference:reference,Conditions:conditions});
  caches.set(release,rows);return rows;
}
const israelIndex=require('../KosherLens/Web/israel.js');
let cachedIL,previous=[];
function localRows(data,query){
  if(!cachedIL||Object.values(data).some((g,i)=>previous[i]!==g)){
    cachedIL=israelIndex.build(data);
    previous=Object.values(data);
  }
  return query.trim()?cachedIL.search(query):cachedIL.rows;
}
function search(release,params,data,preferExact=false){
  const country=params.get('country'),words=(params.get('q')||'').slice(0,150).normalize('NFKC').toLowerCase().split(/\s+/).filter(Boolean);
  const offset=Math.max(0,Number.parseInt(params.get('start'),10)||0);
  const page=[],rows=index(release),exact=[];
  const query=preferExact?normalize(params.get('q')||''):'';
  const today=preferExact&&country==='IL'?new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Jerusalem'}):'';
  function collect(item,normalized){
    if(query&&normalized===query&&exact.length<15)exact.push(item);
    else if(total>=offset&&page.length<15)page.push(item);
    total++;
  }
  let total=0;
  for(const {key,item,normalized} of rows){
    if(country&&country!==item.country)continue;
    if(!words.every(w=>key.includes(item.country==='IL'&&w==='sugat'?'סוגת':w)))continue;
    if(today&&item.details.Expires.split('/').reverse().join('-')<today)continue;
    collect(item,normalized);
  }
  if(data&&(!country||country==='IL')){
    for(const r of localRows(data,(params.get('q')||'').slice(0,150))){
      collect({country:'IL',name:r.display,details:{
        Coverage:r.kind,Source:r.source,Category:r.category,Barcode:r.code,Label:r.claim,Date:r.date,URL:r.url}},normalize(r.display));
    }
  }
  return {total,rows:exact.concat(page).slice(0,15),records:rows.length,barcodes:Object.keys(release.data.codes).length,views:release.data.coCatalog.reviewedViews?.length||0,hash:release.hash};
}
module.exports={search};
