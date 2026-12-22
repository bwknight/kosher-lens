// Run in the checkout during refreshes. Send only public authority URLs.
const fs=require('node:fs'),vm=require('node:vm');
const app=fs.readFileSync(require('node:path').join(__dirname,'../KosherLens/Web/app.js'),'utf8');
const countries=vm.runInNewContext('('+app.split('const markets = ')[1].split(';\nconst picker')[0]+')');
const ilMeta='https://data.gov.il/api/3/action/package_show?id=mazon';
const checks={
  IN:/OK Kosher Product Search/i,
  AT:/Kosher Guide auf Deutsch/i,CH:/Koscherliste aktuell/i,
  MT:/Sign\s+Kosher/i,IL:/מוצרי מזון וחומרי גלם מיובאים/,
  CA:/Kosher Product Search/i,US:/OU Kosher Certification/i,AL:/OU Kosher Certification/i,
  GB:/KLBD/i
};
function validatePage(id,body){
  if(body.length<120||/captcha challenge|<title>just a moment/i.test(body))throw Error('Check page manually');
  const words=body.replace(/<[^>]*>/g,' ').replace(/&nbsp;|&#160;/g,' ').replace(/\s+/g,' ');
  if(checks[id]&&!checks[id].test(words))throw Error('Missing guide or page content');
  if(id==='MT'&&(!/Kosher list/i.test(words)||!/<img\b/i.test(body)||!/McCain|Alpro|Kellogg|rice cakes/i.test(words)))
    throw Error('Review product photos and symbol rows manually');
}
function israelDate(json){
  const p=json.result;
  if(!json.success||p?.name!=='mazon'||p.organization?.name!=='rabanot'||p.state!=='active')
    throw Error('Check register owner and publication status');
  const dates=p.resources.filter(r=>r.datastore_active&&r.format?.toUpperCase()==='CSV'&&
    /^https:\/\/(?:e\.)?data\.gov\.il\//.test(r.url)&&/^\d{4}-\d\d-\d\dT/.test(r.last_modified))
    .map(r=>r.last_modified.slice(0,10)).sort();
  if(!dates.length)throw Error('No current CSV resource');
  return dates.at(-1);
}
async function probe(id,url){
  const r=await fetch(url,{signal:AbortSignal.timeout(18000)});
  if(!r.ok)throw Error('HTTP '+r.status);
  if(new URL(r.url).hostname!==new URL(url).hostname)throw Error('Review redirect '+r.url);
  if(url===ilMeta)return israelDate(await r.json());
  if(url.endsWith('.pdf')){
    const reader=r.body.getReader();
    try{
      let header=Buffer.alloc(0);
      while(header.length<5){const {done,value}=await reader.read();if(done)break;header=Buffer.concat([header,value])}
      if(header.toString('ascii',0,5)!=='%PDF-')throw Error('Expected PDF');
    }finally{await reader.cancel()}
  }else validatePage(id,await r.text());
  return 'reachable';
}
async function check(id,url){
  for(let i=0;i<2;i++){
    try{return await probe(id,url)}
    catch(e){
      if(i||/^HTTP 40[134]|Check page manually/.test(e.message))return 'review '+e.message;
    }
  }
}
async function main(){
  const seen=new Map([[ilMeta,check('IL',ilMeta)]]);
  for(const [id,[,,url]] of Object.entries(countries)){
    if(!seen.has(url))seen.set(url,check(id,url));
  }
  for(const [id,[label,,url]] of Object.entries(countries)){
    const result=await seen.get(url);
    console.log(label,result,url);
    if(result!=='reachable'){
      process.exitCode=1;
      if(id==='MT')console.log('  Check Chabad Malta in public web search for the Product and Sign Kosher columns and current photo rows.');
    }
    if(id==='IL'){
      const fresh=await seen.get(ilMeta);
      const stored=JSON.parse(fs.readFileSync('dist/versions.js','utf8').split('const listVersions=')[1].split(';')[0]).IL.date;
      console.log('  Israeli registry API',fresh,'local snapshot',stored,ilMeta);
      if(fresh!==stored){process.exitCode=1;console.log('  Review source metadata before refreshing.')}
    }
  }
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1});
module.exports={validatePage,israelDate,countries,check,ilMeta};
