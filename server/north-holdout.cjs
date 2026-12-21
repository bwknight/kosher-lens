// Retrieve independently uploaded OFF package fronts for the same barcode,
// using only public API URLs. Keep held-out photos separate from the builds.
const fs=require('fs'),vm=require('vm');
const data=vm.runInNewContext(fs.readFileSync('dist/country-data.js','utf8')+';identities');
const dir=process.argv[2],dest=dir+'/holdout';
fs.mkdirSync(dest,{recursive:true});
async function get(url){
 const r=await fetch(url,{headers:{'User-Agent':'KosherLens/1.0 (https://kosherlens-scan-7v3.yakov-abrams.chatgpt.site)'},signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw Object.assign(Error('HTTP '+r.status),{status:r.status});
 return r;
}
let stop=false;
async function collect(cc){
 const rows=JSON.parse(fs.readFileSync(dir+'/'+cc+'.json')).products;
 let n=0;
 for(const x of rows){
  if(stop||n>=6)return;
  const code=x.code,file=dest+'/'+cc+'-'+code+'.jpg';
  if(!data[cc][code.padStart(14,'0')]?.[2])continue;
  if(fs.existsSync(file)){n++;continue}
  try{
   const {product}=await (await get('https://world.openfoodfacts.org/api/v2/product/'+code+'.json?fields=code,images,selected_images')).json();
   const urls=product?.selected_images?.front?.small||{};
   const orig=Object.keys(urls).find(k=>urls[k]===x.image_front_small_url);
   if(!orig)continue;
   const id=k=>product.images['front_'+k]?.imgid;
   const alt=Object.keys(urls).find(k=>id(k)&&id(orig)&&id(k)!==id(orig)&&urls[k].startsWith('https://images.openfoodfacts.org/images/products/'));
   if(!alt)continue;
   const b=Buffer.from(await (await get(urls[alt])).arrayBuffer());
   if(b.readUInt16BE(0)!==0xffd8)continue;
   fs.writeFileSync(file,b);n++;console.log(cc,code,orig,alt,id(orig),id(alt));
  }catch(e){console.log(e.message);if([403,429].includes(e.status))stop=true}
  finally{await new Promise(r=>setTimeout(r,1350))}
 }
}
Promise.all(['CA','US'].map(collect)).catch(e=>{console.error(e);process.exitCode=1});
