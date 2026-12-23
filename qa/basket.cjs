const assert=require('node:assert/strict');
const basket=require('../server/basket.cjs'),{parse,rank}=require('../KosherLens/Web/basket.js');
const {countries}=require('../server/check-sources.cjs'),ai=require('../server/ai.cjs');
assert.deepEqual(Object.keys(basket.stores).sort(),Object.keys(countries).sort());
assert.deepEqual(parse("קוטג׳ טרה\nקוטג' טרה, MILK; milk"),["קוטג' טרה",'milk']);
function mock(country){
  const shops=Object.keys(basket.stores[country]);
  const agencyUrl='https://'+ai.domains(country)[0]+'/product/123';
  const productPages=shops.map(host=>'https://'+host+'/item/123');
  const sources=[agencyUrl,...productPages,'https://'+shops[0]+'.invalid/item/123','https://'+shops[0]+'/search?q=milk'];
  const variants=[{name:'Item',localIndex:-1,agencyUrl,conditions:'Check symbol',productPages:[...sources,'https://'+shops[0]+'/fake']},
    {name:'Uncited',agencyUrl:'https://'+ai.domains(country)[0]+'/not-cited',productPages}];
  return {status:'completed',output:[{type:'web_search_call',action:{sources:sources.map(url=>({url}))}},{type:'message',content:[{type:'output_text',text:JSON.stringify({variants})}]}]};
}
for(const c of Object.keys(countries)){
  const items=basket.parse(mock(c),c,[],ai.domains(c));
  assert.equal(items.length,1,c);assert.equal(items[0].pages.length,Object.keys(basket.stores[c]).length);
  const rows=rank([{variants:[...items,...items]},{variants:[{pages:items[0].pages.slice(0,1)}]}]);
  assert.equal(rows[0][1],2);assert.equal(rows[1][1],1);
  const request=basket.request(c,'milk','en',[],ai.domains(c));
  assert.equal(request.store,false);
}
(async()=>{
  const release={hash:'test',lists:{IT:[],IL:[],CO:[]},data:{ajRows:[],codes:{},coCatalog:{}}};
  let calls=0;
  const mockAI={domains:ai.domains,shopping:async country=>{calls++;return mock(country)}};
  const params={term:'milk',country:'GB',lang:'en'};
  const catalog=await basket.find(params,release,{},mockAI);
  assert.equal(catalog.catalog,true);assert.equal(calls,0);
  const get=()=>basket.find({...params,mode:'missing'},release,{},mockAI);
  await Promise.all([get(),get()]);assert((await get()).cached);assert.equal(calls,1);
  await assert.rejects(basket.find({...params,country:'ZZ'},release,{},mockAI));
  const data=require('../server/dist/israel-local.json');
  const fresh={...data,tara:{...data.tara,date:new Date().toISOString().slice(0,10)}};
  for(const mode of ['catalog','missing']){
    const tara=await basket.find({country:'IL',lang:'he',term:'קוטג׳ טרה',mode},release,fresh,mockAI);
    assert.equal(tara.variants[0].kind,'maker');assert.equal(calls,1);
  }
  const tnuva=await basket.find({country:'IL',lang:'he',term:'קוטג תנובה'},release,data,mockAI);
  assert.equal(tnuva.variants.length,5);assert(tnuva.variants.every(x=>x.kind==='identity'));assert.equal(calls,1);
  const saved=await basket.find(params,release,{},mockAI);assert(saved.cached);assert.equal(calls,1);
  const fallback=await basket.find({...params,country:'IL',term:'קוטג תנובה',mode:'missing'},release,data,{domains:ai.domains,shopping:async()=>{throw Error()}});
  assert.equal(fallback.variants.length,5);assert.equal(fallback.error,'offline');
  console.log('Basket: all countries, duplicate handling, links, rankings, cache and offline checks passed');
})();
