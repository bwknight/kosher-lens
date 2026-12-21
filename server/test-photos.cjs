// Pass the local Open Food Facts photo cache used by build-fingerprints.cjs.
// Perturb the package images before inference. This measures robustness to
// simple transforms, not generalization to independent supermarket images.
const fs=require('fs'),vm=require('vm'),tf=require('./dist/vision/tf.min.js');
const {createCanvas,loadImage}=require('@napi-rs/canvas');
const read=p=>fs.readFileSync('dist/'+p,'utf8');
const {modelTopology,weightsManifest}=JSON.parse(read('vision/model.json')),weights=fs.readFileSync('dist/vision/weights.bin');
const feature=new Function('tf',read("vision/worker.js").split("function feature")[1].split("function nearest")[0].replace(/^/,"return function feature"))(tf);
const data=vm.runInNewContext(read('country-data.js')+';identities');
const examples=Object.values(data).flatMap(x=>Object.values(x)).filter(x=>x[2]);
const all=examples.concat(JSON.parse(read('vision/index.json')).map(([i,v])=>['',null,v]));
(async()=>{
 await tf.setBackend('cpu');
 const net=await tf.loadLayersModel(tf.io.fromMemory({modelTopology,weightSpecs:weightsManifest[0].weights,weightData:weights.buffer.slice(weights.byteOffset,weights.byteOffset+weights.byteLength)}));
 let correct=0,n=0,unknown=0;
 for(const [k,group] of Object.entries(data)){
  const ref=Object.values(group).find(x=>x[2]);if(!ref)continue;
  const img=await loadImage(process.argv[2]+'/'+ref[1]+'.jpg');
  const c=createCanvas(224,224),g=c.getContext('2d');
  g.fillStyle='white';g.fillRect(0,0,224,224);g.translate(112,112);g.rotate(.045);g.filter='brightness(80%)';g.drawImage(img,-110,-110,220,220);
  const v=feature(net,new Uint8Array(g.getImageData(0,0,224,224).data.buffer));
  const best=all.map(([name,code,a])=>[v.reduce((p,x,i)=>p+x*a[i],0)/1000,code,name]).sort((a,b)=>b[0]-a[0])[0];
  n++;if(best[0]<=.90)unknown++;else if(best[1]===ref[1])correct++;
  console.log(k,ref[0].slice(0,35),best[0].toFixed(3),best[1]===ref[1]);
 }
 console.log({correct,n,unknown});
})()
