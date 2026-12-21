// Supplement a build-markets cache from public country pages, using only
// explicitly listed front photos and product names. Keep existing identity rows.
// Run node import-north-america.cjs CACHE, then node build-fingerprints.cjs CACHE.
const fs=require('node:fs'),path=require('node:path');
const dir=process.argv[2];if(!dir)throw Error('Supply cache path');
const headers={'User-Agent':'KosherLens/1.0 (https://kosherlens-scan-7v3.yakov-abrams.chatgpt.site)'};
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function load(url,dest){
  if(fs.existsSync(dest))return;
  const r=await fetch(url,{headers,signal:AbortSignal.timeout(15000)});
  if(!r.ok)throw Object.assign(Error('HTTP '+r.status),{status:r.status});
  const bytes=Buffer.from(await r.arrayBuffer());
  if(dest.endsWith('.jpg')&&bytes.readUInt16BE(0)!==0xffd8)throw Error('expected JPEG');
  fs.writeFileSync(dest,bytes);
}
(async()=>{
  const queue=new Map();
  for(const cc of ['ca','us']){
    const base='https://'+cc+'.openfoodfacts.org/',html=path.join(dir,cc+'.html');
    await load(base,html);
    const script=fs.readFileSync(html,'utf8').split('var products = ')[1];
    const list=JSON.parse(script.slice(0,script.indexOf('\n]')+2));
    const file=path.join(dir,cc.toUpperCase()+'.json');
    const products=fs.existsSync(file)?JSON.parse(fs.readFileSync(file)).products:[];
    const unique=new Set(products.map(p=>p.code));
    for(const {code,url,image_front_small_url,product_display_name} of list){
      if(!/^\d{8,14}$/.test(code)||!url?.startsWith(base+'product/'+code+'/')||!product_display_name||!image_front_small_url?.startsWith('https://images.openfoodfacts.org/images/products/'))continue;
      if(!unique.has(code)){
        products.push({code,product_name:product_display_name,image_front_small_url,url});
        unique.add(code);
      }
      queue.set(code,image_front_small_url);
    }
    if(unique.size<10)throw Error('Review country listing format');
    fs.writeFileSync(file,JSON.stringify({products}));
    console.log(cc,unique.size);
  }
  const pending=queue.entries();
  let stopped=false;
  async function work(){
    for(const [code,url] of pending){
      if(stopped)return;
      try{await load(url,path.join(dir,code+'.jpg'))}catch(e){
        console.error(code,e.message);
        if([403,429].includes(e.status))stopped=true;
      }
      await pause(450);
    }
  }
  await Promise.all([work(),work(),work(),work()]);
})().catch(e=>{console.error(e);process.exitCode=1});
