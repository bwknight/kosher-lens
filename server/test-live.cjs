const fs=require('fs'),vm=require('vm'),assert=require('assert'),{createCanvas}=require('@napi-rs/canvas');
global.window={};
const elements={},db={},el=()=>({classList:{add(){},remove(){}},value:'',focus(){},blur(){},showModal(){},querySelector(){},append(){},prepend(){},style:{},add(){},setAttribute(){}});
let env={ajdut:require("./ajdut-records.json").records,assert,console,document:{querySelector:s=>elements[s]??=el(),querySelectorAll:()=>[],createElement:t=>t==='canvas'?createCanvas(1,1):el()},lucide:{createIcons(){}},Option:class{},window:{addEventListener(){}},ZXingBrowser:require(process.cwd()+'/dist/z.js'),localStorage:{getItem:k=>db[k],setItem:(k,v)=>db[k]=v},setTimeout,clearTimeout,Response,DecompressionStream,AbortSignal,fetch:async p=>new Response(fs.readFileSync('dist/'+p))};
const run=s=>vm.runInNewContext(s,env);
for(let x of ['catalog','match','marks','detect','versions','product-data','resolution','signals','country-data','ajdut','local','visual','shelf-detect','shelf-reader','shelf','app'])run(fs.readFileSync('dist/'+x+'.js','utf8'));
// The stream uses a real canvas and the production barcode reader. Visual
// inference is stubbed here to exercise frame scheduling and cancellation.
const video=env.sampleShelfCanvas();video.play=async()=>{};video.videoWidth=video.width;video.videoHeight=video.height;
elements['#shelfStage video']=video;
let ended=0,terminated=0,next,model;
env.navigator={mediaDevices:{getUserMedia:async()=>({getTracks:()=>[{stop:()=>ended++}]})}};
env.setTimeout=(cb,delay)=>{if(delay===420)next=cb};
env.Worker=class{constructor(){model=this}postMessage(){}terminate(){terminated++}};
(async()=>{
  let deliver,requests=0;
  env.retailDetect=()=>{requests++;return new Promise(resolve=>deliver=resolve)};
  run('market="IT";');await run('loadList()');await env.liveShelf();
  assert(elements['#shelfInfo'].textContent.includes('4 barcodes'));assert(elements['#liveBoxes'].innerHTML.includes('Listed by ARI'));
  assert.equal(requests,1);
  deliver(env.shelfLayout(video).slice(0,2));await Promise.resolve();await Promise.resolve();next();
  assert.equal((elements['#liveBoxes'].innerHTML.match(/data-track=/g)||[]).length,2);
  const overlay=elements['#liveBoxes'];
  const select=id=>overlay.onclick({target:{closest:()=>({dataset:{track:id}})}});
  const id=overlay.innerHTML.match(/data-track="(\d+)"/)[1];
  select(id);next();assert(overlay.innerHTML.includes('Deselect package'));
  const g=video.getContext('2d');g.fillStyle='#777';g.fillRect(0,0,video.width,video.height);
  next();assert(!elements['#liveBoxes'].innerHTML.includes('Listed by ARI'));next();assert(!overlay.innerHTML);assert(!model);assert(elements['#shelfInfo'].textContent.includes('Selection lost'));
  const sample=env.sampleShelfCanvas();
  g.drawImage(sample,0,0);next();assert(!overlay.innerHTML.includes('Deselect package'));
  // Leave package texture present while obscuring the printed barcodes.
  for(const x of [0,500])for(const y of [0,370])g.fillRect(x+85,y+96,325,176);
  next();next();assert(model);
  model.onmessage({data:{hits:[{i:0,score:.97}],vector:Array(256).fill(0)}});next();
  assert(elements['#liveBoxes'].innerHTML.includes('Possible'));assert(!elements['#liveBoxes'].innerHTML.includes('Listed by ARI'));
  env.stop();assert.equal(ended,1);assert.equal(terminated,1);
  const html=elements['#liveBoxes'].innerHTML;next();assert.equal(elements['#liveBoxes'].innerHTML,html);
  const upright=env.turn(env.shelfCrop(sample,{x:0,y:0,w:.5,h:.5}));
  upright.videoWidth=upright.width;upright.videoHeight=upright.height;upright.play=async()=>{};
  elements.video=upright;let found="";
  env.lookup=n=>{found=n};env.setTimeout=(cb,delay)=>{if(delay===230)next=cb};
  await env.scan();next();assert(!found);next();assert.equal(found,"8005613000005");env.stop();
  console.log("Full-frame vertical barcode recovery passed");
  env.navigator.mediaDevices.getUserMedia=async()=>{throw Error('denied')};
  await env.liveShelf();assert(elements['#content'].innerHTML.includes('Camera unavailable'));
  console.log('Live barcode, scene change, suggestion, camera denial and cleanup passed')
})().catch(e=>{console.error(e);process.exitCode=1});
