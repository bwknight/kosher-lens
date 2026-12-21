// Public directories and product labels are separate from the import register.
// A directory entry alone never certifies a consumer package.
const fs=require('node:fs'),path=require('node:path');
const {setTimeout:pause}=require('node:timers/promises');
const categories={27:'מפעלים',28:'פירות וירקות',29:'מאפיות',40:'יקבים ומשקאות',147:'פיצוחים ותבלינים',156:'גלידריות',203:'בשר',310:'דגים'};
const hosts={osem:'shop.osem-nestle.co.il',tara:'www.tara.co.il',beit:'www.badatz.biz',council:'data.gov.il',sugat:'www.sugat.com',strauss:'www.strauss-group.co.il'};
const entities={amp:'&',quot:'"',apos:"'",lt:'<',gt:'>',nbsp:' '};
function clean(x=''){
  return x.replace(/<[^>]*>/g,' ').replace(/&(#\d+|\w+);/g,(s,k)=>k[0]==='#'?String.fromCodePoint(+k.slice(1)):entities[k]??s).replace(/\s+/g,' ').trim()
}
function safe(url,key){
  const u=new URL(url);
  if(u.origin!=='https://'+hosts[key]||u.username||u.password)throw Error('Invalid source');
  return decodeURI(u.href);
}
function valid(code){
  return /^(?:\d{8}|\d{12,14})$/.test(code)&&!/^0+$/.test(code)&&[...code].reverse().reduce((a,b,i)=>a+Number(b)*(i%2?3:1),0)%10===0;
}
function product(key,url,html){
  const name=clean(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1]);
  if(!name||name.length>160||!/[א-ת]/.test(name))return;
  const row={name,url:safe(url,key)};
  if(key==='osem'){
    const list=html.match(/class="product-form__text"[^>]*>\s*<ul>([\s\S]*?)<\/ul>/)?.[1]||'';
    const [size,claim]=Array.from(list.matchAll(/<li>(.*?)<\/li>/gs),m=>clean(m[1]));
    if(size&&size.length<60)row.size=size;
    if(claim&&claim.length<240&&!/אין כשרות|ללא כשרות|לא כשר|הוסר|בוטל|פג תוקף/.test(claim)&&/בד["״]?צ|רבנות|בית דין|חתם סופר|שארית ישראל|הרב |סטאר|\bOU\b/.test(claim))row.claim=claim;
    const codes=new Set(Array.from(html.matchAll(/"gtin(?:13|14|12|8)"\s*:\s*"(\d+)"/g),m=>m[1]));
    if(codes.size===1&&valid([...codes][0]))row.code=[...codes][0];
  }
  if(key==='tara'&&/בהשגחת הבד["״]ץ/.test(clean(html)))row.claim='בהשגחת הבד״ץ';
  return row;
}
function businesses(html,category){
  const entries=[];
  for(const m of html.matchAll(/<h4>\s*<a href="(https:\/\/www\.badatz\.biz\/biz\/[^"]+)">([^<]+)<\/a>/g)){
    const name=clean(m[2]);
    if(name&&name.length<=160)entries.push({name,category,url:safe(m[1],'beit')});
  }
  if(!entries.length)throw Error('Empty business directory');
  return entries;
}
async function download(url,key){
  safe(url,key);
  const r=await fetch(url,{signal:AbortSignal.timeout(25000),redirect:'error',headers:{'User-Agent':'KosherLens/34 public directory refresh'}});
  if(!r.ok)throw Error('HTTP '+r.status);
  let len=0,chunks=[];
  for await(const c of r.body){len+=c.length;if(len>6000000)throw Error('Oversized response');chunks.push(c)}
  return Buffer.concat(chunks).toString();
}
function links(xml){
  return [...new Set(Array.from(xml.matchAll(/<loc>(.*?)<\/loc>/g),m=>clean(m[1].replace(/<!\[CDATA\[(.*?)\]\]>/,'$1'))))];
}
async function collect(key,get=download){
  const root='https://'+hosts[key],read=(url,id)=>{safe(url,key);return get(url,key,id)};
  let rows=[];
  if(key==='beit'){
    const seen=new Set();
    for(const [c,category] of Object.entries(categories)){
      const html=await read(root+'/search/?qclass='+c+'&at-print=true','b'+c);
      for(const r of businesses(html,category)){
        if(!seen.has(r.url)){seen.add(r.url);rows.push(r)}
      }
      if(get===download)await pause(1100);
    }
  }else if(key==='council'){
    const meta=JSON.parse(await read(root+'/api/3/action/package_show?id=kosherbusiness','gov')).result;
    if(meta.name!=='kosherbusiness'||meta.organization.name!=='religion-office')throw Error('Unexpected publisher');
    for(const r of meta.resources){
      if(!/^[0-9a-f-]{36}$/.test(r.id)||!r.datastore_active)continue;
      for(let offset=0;offset<20000;offset+=500){
        const data=JSON.parse(await read(root+'/api/3/action/datastore_search?resource_id='+r.id+'&limit=500&offset='+offset,'yok2')).result;
        if(!data.records?.length||data.total>20000)throw Error('Incomplete council data');
        for(const x of data.records){
          if(x.business_name&&x.council_name)rows.push({name:clean(x.business_name),category:clean(x.council_name)+' · '+clean(x.business_type||''),url:root+'/he/datasets/religion-office/kosherbusiness',date:r.last_modified?.slice(0,10)});
        }
        if(offset+data.records.length>=data.total)break;
      }
    }
  }else if(key==='strauss'){
    for(const [type,id] of [['product','sp'],['brand','stmap']]){
      const xml=await read(root+'/'+type+'-sitemap.xml',id);
      for(const u of links(xml))if(u.startsWith(root+'/'+type+'/')){
        rows.push({name:safe(u,key).split('/')[4].replace(/[-_]/g,' '),url:safe(u,key),category:type});
      }
    }
  }else{
    let xml=await read(root+(key==='sugat'?'/products-sitemap.xml':'/sitemap.xml'),key==='osem'?'shop':key==='tara'?'tarm':'sg');
    if(key==='osem')xml=await read(links(xml).find(x=>x.includes('/sitemap_products_')),'op');
    const urls=links(xml).filter(u=>key==='tara'?u.endsWith('.html'):u.startsWith(root+'/products/')&&u.length>(root+'/products/').length);
    if(!urls.length||urls.length>1200)throw Error('Unexpected product sitemap');
    const prefix={osem:'opages',tara:'tpages',sugat:'spages'}[key];
    for(const [i,url] of urls.entries()){
      let html;
      try{html=await read(url,prefix+'/'+i)}
      catch(error){
        if(get!==download)throw error;
        await pause(4000);
        html=await read(url,prefix+'/'+i);
      }
      const row=product(key,url,html);
      if(row)rows.push(row);
      if(get===download)await pause(1100);
    }
    const codes=new Set(),ambiguous=new Set();
    for(const r of rows)if(r.code){if(codes.has(r.code))ambiguous.add(r.code);codes.add(r.code)}
    for(const r of rows)if(ambiguous.has(r.code))delete r.code;
  }
  if(!rows.length)throw Error('Empty source');
  return {date:new Date().toISOString().slice(0,10),rows};
}
module.exports={collect,valid,hosts,product,businesses};

const week=7*86400000,day=86400000;
const state=path.resolve(process.env.KL_STATE||path.join(__dirname,'../catalog-state'));
const file=path.join(state,'israel-local.json');
const seed=path.resolve(__dirname,'../KosherLens/Web/israel-local.json');
function validate(key,data,prior){
  if(!data?.rows?.length||!/^\d{4}-\d\d-\d\d$/.test(data.date))throw Error('Missing data');
  const urls=new Set(),codes=new Set();
  for(const row of data.rows){
    safe(row.url,key);
    if(!row.name||row.name.length>180||/[<>]/.test(row.name))throw Error('Invalid name');
    if(row.claim&&(!['osem','tara'].includes(key)||/[<>]/.test(row.claim)))throw Error('Invalid claim');
    if(row.code){
      if(!valid(row.code)||codes.has(row.code))throw Error('Invalid or repeated barcode');
      codes.add(row.code);
    }
    urls.add(row.url);
  }
  if(!prior)return;
  const count=(data,k)=>data.rows.filter(r=>r[k]).length;
  if(data.rows.length<prior.rows.length*.85||data.rows.length>prior.rows.length*1.5||
     count(data,'claim')<count(prior,'claim')*.85||codes.size<count(prior,'code')*.85||
     prior.rows.filter(r=>urls.has(r.url)).length<prior.rows.length*.75)throw Error('Large change needs review');
  const byCode=new Map(prior.rows.map(r=>[r.code,r]));
  for(const row of data.rows){
    const old=row.code&&byCode.get(row.code);
    if(key==='osem'&&row.claim&&!old)throw Error('New supervision needs review');
    if(old&&(old.name!==row.name||old.claim!==row.claim||old.size!==row.size))
      throw Error('Barcode or supervision changed. Review required.');
  }
}
function start(){
  const data=JSON.parse(fs.readFileSync(seed)),status={};
  if(fs.existsSync(file)){
    const saved=JSON.parse(fs.readFileSync(file));
    for(const k of Object.keys(hosts)){
      const d=saved.data[k];
      if(d&&d.date>=data[k].date){validate(k,d);data[k]=d;status[k]=saved.status[k]}
    }
  }
  function persist(){
    const temp=file+'.tmp';
    fs.writeFileSync(temp,JSON.stringify({data,status}),{mode:0o600});
    fs.renameSync(temp,file);
  }
  let running=false;
  async function refresh(){
    if(running)return;
    running=true;
    try{
      for(const key of Object.keys(hosts)){
        const before=data[key];
        if(Date.now()-Date.parse(before.date)<week||Date.now()-(status[key]?.attempt||0)<day)continue;
        try{
          const next=await collect(key);
          validate(key,next,before);
          data[key]=next;
          status[key]={attempt:Date.now()};
        }catch(e){
          status[key]={attempt:Date.now(),error:'Refresh failed or needs review. Previous snapshot retained.'};
          console.error('IL source',key,e.message);
        }
        persist();
      }
    }finally{running=false}
  }
  const tick=()=>refresh().catch(e=>console.error('IL refresh',e.message));
  if(process.env.KL_IL_REFRESH!=='off'){
    setTimeout(tick,60000).unref();
    setInterval(tick,6*3600000).unref();
  }
  return {data,summary:()=>Object.entries(data).map(([key,d])=>({key,date:d.date,count:d.rows.length,
    codes:d.rows.filter(x=>x.code).length,claims:d.rows.filter(x=>x.claim).length,
    status:status[key]?.error||(!hosts[key]?'Manual review':Date.now()-Date.parse(d.date)>=week?'Update due':'Weekly')}))};
}
module.exports.start=start;
module.exports.validate=validate;
