const fs=require('fs'),vm=require('vm'),assert=require('assert'),{createCanvas}=require('@napi-rs/canvas');
global.window={};
const elements={},db={},el=()=>({classList:{add(){},remove(){}},value:'',focus(){},blur(){},showModal(){},querySelector(){},append(){},prepend(){},style:{},add(){},setAttribute(){}});
let env={ajdut:require("./ajdut-records.json").records,assert,console,document:{querySelector:s=>elements[s]??=el(),querySelectorAll:()=>[],createElement:t=>t==='canvas'?createCanvas(1,1):el()},lucide:{createIcons(){}},Option:class{},window:{addEventListener(){}},ZXingBrowser:require(process.cwd()+'/dist/z.js'),localStorage:{getItem:k=>db[k],setItem:(k,v)=>db[k]=v},setTimeout,clearTimeout,Response,DecompressionStream,AbortSignal,fetch:async p=>new Response(fs.readFileSync('dist/'+p))};
const run=s=>vm.runInNewContext(s,env);
for(let x of ['catalog','match','marks','detect','versions','product-data','resolution','signals','country-data','ajdut','local','visual','shelf-detect','shelf','app'])run(fs.readFileSync('dist/'+x+'.js','utf8'));

run(`
market="IL";
for(const n of ["7290000211503","7290001990087","7290003643387"]){
assert(valid(n));assert.equal(codeInfo(n,[]).type,"review");assert(domesticPackage(n).name.includes("Sugat"))}
assert(!domesticPackage("7290000211503").name.includes("jar"));
assert(israelGuides("123").includes("ikr.org.il"));market="IT";assert(!domesticPackage("7290000211503"));
const ref={name:"A",vector:[1000,0]};
assert.equal(referenceScores([ref,ref],[0,1000],[[1000,0]]).length,1);
assert.equal(referenceScores([ref],[0,1000]).length,0);
`);

run(`
const t={};frameVote(t,"A");assert(!t.checked);frameVote(t,"B");assert(!t.name);
frameVote(t,"B");assert(t.checked&&t.name==="B");
const u={};for(const n of ["X","Y","Z"])frameVote(u,n);assert(!u.name&&u.checked);
`);

run(`
assert(!standardReview());localStorage.setItem("standards-v1",JSON.stringify({items:["Pareve only"],authority:"<test>"}));
assert(standardReview().includes("Pareve only"));assert(!standardReview().includes("<test>"));
`);
