// These results are leads only. Never pass them to record(), finish() or shelf ratings.
const extraSearch = (() => {
  sourceIndex.directory.IN = [
    ["Source","OK India · Symbol guide","https://indiakoshercertification.in/about/mission/rights/"],
    ["Source","OK India · Consumer inquiries","https://indiakoshercertification.in/contact/"]
  ];
  const clean = value => String(value || "").toLowerCase().normalize("NFD")
    .replace(/\p{M}|['’״"'׳`]/gu,"").replace(/[^\p{L}\d]+/gu," ").trim();
  const tokens = q => clean(q).split(" ").filter(Boolean);
  const fits = (words,key) => words.every(w=>key.includes(w));
  const brands = sourceIndex.products.map(([name,alias,note,url])=>{
    const key=clean(name+" "+alias+" "+note+(url.includes("benjerry.co.il")?" ice cream גלידה":"")).replace(/\bjerrys\b/g,"jerrys jerry");
    return {name,note,url,key};
  });
  const firms = Object.entries(sourceIndex.star).map(([category,companies])=>({
    category, key:clean(category),companies:companies.map(name=>[name,clean(name)])
  }));
  function find(code,term) {
    const q=clean(term);
    if(q.length<2)return [];
    if(code==="IL"){
      const words=tokens(q.replace(/(\d+)\s*(?:kg|קג)/g,"$1").replace(/\b(?:and|ltd|israel|industries|inc|kg)\b|אנד|וג[׳']?ריס|קג/g,
        s=>s.startsWith("וג")?" גריס ":" ").replace(/גליד(?:ת|ות)/g,"גלידה").replace(/icecream/g,"ice cream").replace(/benjerrys/g,"ben jerrys"));
      if(!words.length)return [];
      return brands.filter(x=>fits(words,x.key)).map(x=>[x.name,x.note,x.url]);
    }
    if(code==="AR"){
      return sourceIndex.ajdut.filter(([name])=>fits(tokens(q),clean(name)));
    }
    if(code!=="US" || q.length<3)return [];
    const words=tokens(q);
    const hits=[];
    for(const {category,key,companies} of firms){
      if(fits(words,key)){
        hits.push([category,companies.length+" company entries"]);
      }else{
        for(const [name,company] of companies)
          if(fits(words,company+" "+key))hits.push([name,category]);
      }
    }
    return hits;
  }
  function render(code,term,number){
    const query=term.trim()||number||"";
    const hits=find(code,query);
    const words=tokens(query);
    let html="";
    if(hits.length){
      const usa=code==="US", ar=code==="AR";
      const label=usa?"STAR-K companies & categories":ar?"Ajdut name suggestions":"Manufacturer suggestions";
      const prompt=usa?"Company or category only. Check the specific item and symbol.":ar?"Check the barcode, origin and required marks in Ajdut.":"Check the exact variety, size and seal on the package.";
      const cards=hits.map(([title,note,url])=>'<div class="sourceCard" dir="auto">'+
        (url?link(url,title):esc(title))+(note?'<small dir="auto">'+esc(note)+'</small>':"")+'</div>');
      html='<section class="extraResults"><h3>'+label+' · '+hits.length+'</h3><small>Unverified · '+prompt+'</small>'+
        cards.slice(0,3).join("")+
        (cards.length>3?'<details><summary>Show '+(cards.length-3)+' more</summary>'+cards.slice(3).join("")+'</details>':"")+
        (usa?link("https://www.star-k.org/listings/product","Check STAR-K directory"):"")+
        '<small>Source review · '+(ar?sourceIndex.ajdutDate:sourceIndex.checked)+'</small></section>';
    }
    const direct=[], related=[];
    for(const [type,name,url] of sourceIndex.directory[code]||[]){
      const relevant=query.length>=2&&fits(words,clean(name));
      const address=code==="CA"&&url==="https://mk.ca/companies-and-products/"&&query
          ?url+"?search="+encodeURIComponent(query):url;
      const item='<div class="sourceCard">'+link(address,name)+'<small>'+esc(type==="Council"?"Local council directory · 2023":type==="Label"?"Listed supervision · check original register":type==="Directory"?"Agency directory":type)+'</small></div>';
      if(relevant)related.push(item);
      else if(["Guide","Source"].includes(type))direct.push(item);
    }
    if(related.length)html+='<details open><summary>Related sources · '+related.length+'</summary>'+related.join("")+'</details>';
    if(direct.length)html+='<details><summary>More sources in '+esc(markets[code][0])+' · '+direct.length+'</summary>'+
      '<small>Use these links to check the package. A directory entry alone cannot confirm certification.</small>'+
      (query?button("Copy search term","copySourceQuery(this)"):"")+direct.join("")+'</details>';
    return {html,count:hits.length};
  }
  return {find,render};
})();
async function copySourceQuery(btn){
  try{await navigator.clipboard.writeText($("#term").value.trim()||context.n);btn.textContent="Copied"}
  catch{btn.textContent="Select the search term to copy it manually"}
}
// Resolve the supervisor through the same version and row as the product index.
function supervisorAt(i){
  const il=sourceIndex.il;
  return listVersions.IL.version===il.version ? il.names[il.ids[i]]||"" : "";
}
function supervisionSearch(query,rows,list,code){
  if(!["IL","IT"].includes(code))return null;
  const clean=s=>norm(String(s||"").replace(/['׳״"’]/g,""));
  const q=clean(query);
  if(q.length<2)return null;
  const names=code==="IL"?sourceIndex.il.names:[...new Set(list.map(r=>r.hekhsher))];
  const hits=new Set(names.filter(name=>{
    const key=clean(name);
    return key && (key===q || (q.length>=3 && (" "+key+" ").includes(" "+q+" ")));
  }));
  if(!hits.size)return null;
  return rows.filter(r=>r.key&&hits.has(code==="IL"?supervisorAt(r.i):list[r.i].hekhsher));
}
