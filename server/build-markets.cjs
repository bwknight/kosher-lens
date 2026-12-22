// Country identity data only. ODbL, Open Food Facts contributors. Use a temporary cache outside dist.
const fs=require('node:fs'),cache=process.argv[2],wait=ms=>new Promise(r=>setTimeout(r,ms));
if(!cache)throw Error('Supply a cache directory');
fs.mkdirSync(cache,{recursive:true});
const markets={IN:'India',CO:'Colombia',AL:'Albania',MT:'Malta',AR:'Argentina',IL:'Israel',AT:'Austria',CA:'Canada',FR:'France',NL:'Netherlands',CH:'Switzerland',GB:'United Kingdom',US:'United States',IT:'Italy'};
const headers={'User-Agent':'KosherLens/1.0 (https://kosherlens-scan-7v3.yakov-abrams.chatgpt.site)'};
async function download(url,file){
  if(fs.existsSync(file))return;
  const r=await fetch(url,{headers,signal:AbortSignal.timeout(18000)});
  if(!r.ok)throw Error('HTTP '+r.status);
  const data=Buffer.from(await r.arrayBuffer());fs.writeFileSync(file,data);
}
(async()=>{
  const pending=[];
  for(const [key,country] of Object.entries(markets)){
    if(process.argv[3]&&!process.argv[3].split(",").includes(key))continue;
    const file=cache+'/'+key+'.json';
    try{
      const fresh=!fs.existsSync(file);
      await download('https://world.openfoodfacts.org/api/v2/search?countries_tags=en:'+country.toLowerCase().replaceAll(' ','-')+'&fields=code,brands,product_name,quantity,image_front_small_url&page_size='+(Number(process.argv[4])||20),file);
      const a=JSON.parse(fs.readFileSync(file)).products.filter(x=>x.product_name&&x.code&&x.image_front_small_url?.startsWith('https://images.openfoodfacts.org/'));
      console.log(key,a.length,a[0]?.product_name);
      pending.push((async()=>{let n=0;for(const x of a.slice(0,25)){
        if(!/^\d{8,14}$/.test(x.code))continue;
        try{await download(x.image_front_small_url,cache+'/'+x.code+'.jpg');if(++n>=14)break}catch{}
        await wait(260);
      }console.log(key,'photos',n)})());
      if(fresh)await wait(6300);
    }catch(e){console.log(key,e.message);await wait(6500)}
  }
  await Promise.all(pending);
})();
