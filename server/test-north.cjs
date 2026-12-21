// Pass the local Open Food Facts photo cache used by build-fingerprints.cjs.
// Perturb the package images before inference. This measures robustness to
// simple transforms, not generalization to independent supermarket images.
const fs=require('fs'),vm=require('vm'),tf=require('./dist/vision/tf.min.js');
const {createCanvas,loadImage}=require('@napi-rs/canvas');
const read=p=>fs.readFileSync('dist/'+p,'utf8');
const {modelTopology,weightsManifest}=JSON.parse(read('vision/model.json')),weights=fs.readFileSync('dist/vision/weights.bin');
const feature=new Function('tf',read("vision/worker.js").split("function feature")[1].split("function nearest")[0].replace(/^/,"return function feature"))(tf);
// Optional independent photos obtained by running node north-holdout.cjs CACHE.
// Run node test-north.cjs CACHE. Keep the stress and independent sets separate.
const assert=require('assert'),dir=process.argv[2];
const env={document:{createElement:()=>createCanvas(1,1)},Uint8Array,confirmedExamples:()=>[]};
const nearest=new Function(read('vision/worker.js').split('function nearest')[1].split('let resources')[0].replace(/^/,'return function nearest'))();
const code=read('app.js');
vm.runInNewContext([code.slice(code.indexOf('const norm = '),code.indexOf('function title(')),...['match.js','visual.js','signals.js','country-data.js','local.js'].map(read)].join('\n'),env);
const italy=JSON.parse(read('italy.json')).prodotti,index=JSON.parse(read('vision/index.json'));
(async()=>{
 await tf.setBackend('cpu');
 const net=await tf.loadLayersModel(tf.io.fromMemory({modelTopology,weightSpecs:weightsManifest[0].weights,weightData:weights.buffer.slice(weights.byteOffset,weights.byteOffset+weights.byteLength)}));
 for(const market of ['CA','US']){
  env.market=market;
  const refs=Object.values(vm.runInContext('identities[market]',env)).filter(x=>x[2]);
  const saved=env.suggestions();
  assert(refs.length>=40);
  for(const kind of ['perturbed','independent']){
   let total=0,correct=0,unknown=0,top3=0;
   for(const [name,n] of refs){
    const original=dir+'/'+n+'.jpg';
    const path=kind==='perturbed'?original:dir+'/holdout/'+market+'-'+n+'.jpg';
    if(!fs.existsSync(path))continue;
    if(kind==='independent')assert(!fs.readFileSync(original).equals(fs.readFileSync(path)));
    const img=await loadImage(path);
    const c=createCanvas(224,224),g=c.getContext('2d');
    g.fillStyle='white';g.fillRect(0,0,224,224);
    if(kind==='perturbed'){g.translate(112,112);g.rotate(.045);g.filter='brightness(80%)';g.drawImage(img,-110,-110,220,220)}
    else g.drawImage(img,0,0,224,224);
    const input=env.visualInputs(c),features=[input[0],...input.slice(2)].map(p=>feature(net,p));
    const v=Array.from(features[0],x=>Math.round(x*1000));
    const extra=saved.map(({name,vector})=>({name,score:v.reduce((s,x,i)=>s+x*vector[i],0)/1e6})).filter(x=>x.score>.9);
    const names=env.visualNames(nearest(index,features),italy,'',extra);
    total++;if(names[0]===name)correct++;if(names.includes(name))top3++;if(!names.length)unknown++;
    if(kind==='independent')console.log(market,n,names.indexOf(name),names[0]||'unknown');
   }
   console.log(market,kind,{total,correct,top3,unknown,wrongFirst:total-correct-unknown});
   assert(total>0,'Run north-holdout.cjs first');
  }
 }
})().catch(e=>{console.error(e);process.exitCode=1});
