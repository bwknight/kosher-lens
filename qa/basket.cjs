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
  const ui=require('../KosherLens/Web/basket.js');
  assert.deepEqual(ui.entries('1. 2 x Milk\n- [ ] Pasta x 3\n• 1,5 L yogurt; rice'),[
    {term:'Milk',amount:2},{term:'Pasta',amount:3},{term:'1,5 L yogurt',amount:1},{term:'rice',amount:1}]);
  assert.equal(basket.chainFor('IT','Carrefour Classic Pasta'),'Carrefour');
  assert.equal(basket.chainFor('IL','קרפור שוקולד'),'Carrefour');
  assert.equal(basket.chainFor('US','Carrefour Classic'),'');
  assert.equal(basket.chainFor('FR','Carrefourish pasta'),'');
  const catalogIT={...release,hash:'stores-test',italy:{note:[]},
    lists:{...release.lists,IT:[{sezione:'X',marca:'Carrefour',nome:'Riso',stato:'P',codici:['8019428000105']},
      {sezione:'X',marca:'Other',nome:'Riso',stato:'P'}]}};
  const item={country:'IT',lang:'en',planning:true,term:'Carrfour rice'};
  const savedCalls=calls;
  const found=await basket.find(item,catalogIT,{},mockAI);
  assert.equal(calls,savedCalls);assert.equal(found.variants.length,1);
  assert.equal(found.variants[0].storeBrand,'Carrefour');
  assert.deepEqual(found.variants[0].pages,[]);
  assert.deepEqual(rank([found]),[['Carrefour',1]]);
  const removed=await basket.find(item,catalogIT,{},mockAI,()=>({decision:'not-kosher'}));
  assert.deepEqual(removed.variants,[]);
  const jar=await basket.find({...item,country:'IL',term:'peanut butter'},release,{},mockAI);
  if(require('../KosherLens/Web/resolution.js').fresh('2026-12-28',new Date().toISOString().slice(0,10)))
    assert(jar.variants.some(v=>v.code==='7290000446547'&&v.kind==='maker'));
  const copied=ui.summary([{term:'rice',amount:2,...found}],x=>x);
  assert(copied.includes('2 × rice')&&copied.includes('Store brand · Carrefour')&&copied.includes('Kosher list'));
  console.log('Basket: all countries, duplicate handling, links, rankings, cache and offline checks passed');
})();
