const fs=require('fs'),vm=require('vm'),assert=require('assert'),{createCanvas}=require('@napi-rs/canvas');
global.window={};
const elements={},db={},el=()=>({classList:{add(){},remove(){}},value:'',focus(){},blur(){},showModal(){},querySelector(){},append(){},prepend(){},style:{},add(){},setAttribute(){}});
let env={ajdut:require("./ajdut-records.json").records,assert,console,document:{querySelector:s=>elements[s]??=el(),querySelectorAll:()=>[],createElement:t=>t==='canvas'?createCanvas(1,1):el()},lucide:{createIcons(){}},Option:class{},window:{addEventListener(){}},ZXingBrowser:require(process.cwd()+'/dist/z.js'),localStorage:{getItem:k=>db[k],setItem:(k,v)=>db[k]=v},setTimeout,clearTimeout,Response,DecompressionStream,AbortSignal,fetch:async p=>new Response(fs.readFileSync('dist/'+p))};
const run=s=>vm.runInNewContext(s,env);
for(let x of ['catalog','match','marks','detect','versions','product-data','resolution','signals','country-data','ajdut','local','visual','shelf-detect','shelf','israel','israel-ui','source-index','source-search','app'])run(fs.readFileSync('dist/'+x+'.js','utf8'));
run(`(async()=>{
for(const m of Object.keys(markets)){
 market=m;
 const d=extraSearch.render(m,"<img src=x>", "");
 assert(d.html.includes("More sources"),m);
 assert(!d.html.includes("<img"));
 assert(!d.html.includes("finish("));
}
for(const [m,q,expected] of [["IL","במבה","osem-nestle"],["IL","Bamba nougat","osem-nestle"],["IL","בן אנד ג׳ריס","benjerry"],["IL","Ben and Jerrys ice cream","benjerry"],["IL","רעננה","religion-office"],["US","chocolate","STAR-K"],["AR","Aperol","Solamente industria Argentina"],["CA","chocolate","?search=chocolate"],["IL","OU","Listed supervision"]]){
 market=m;
 $("#term").value=q;
 await checkName(q);
 assert($("#sourceHits").innerHTML.includes(expected),q);
 assert(!$("#sourceHits").innerHTML.includes('Matched by barcode'));
 if(q==="OU")assert($("#matches").innerHTML.includes("record("));
 $("#term").value="xyznotfound";$("#term").oninput();
 assert(!$("#sourceHits").innerHTML.includes('sourceCard" dir="auto"'));
}
assert.equal(extraSearch.find("IL","Bamba chocolate mint").length,0);
assert.equal(extraSearch.find("US","במבה").length,0);
assert.equal(extraSearch.find("IL","בן אנד ג׳ריס").length,36);
assert.equal(extraSearch.find("IL","במבה").length,10);
assert.equal(extraSearch.find("IL","Sugat white sugar jar").length,1);
assert.equal(sourceIndex.il.ids.length,listVersions.IL.rows);
assert.equal(supervisorAt(4524),"בד''צ אגודת ישראל");
sourceIndex.il.version="stale";assert(!supervisorAt(4524));
console.log("Supplemental search passed");
})()`).catch(e=>{console.error(e);process.exitCode=1})
