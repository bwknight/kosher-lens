// Rebuild from Google TFJS MobileNet 0.25/224 weights and catalog photos.
// Input directory has model.json, group shards named g1..g55 and photos/<foto>.
const fs=require('node:fs'), tf=require('@tensorflow/tfjs'), {createCanvas,loadImage}=require('@napi-rs/canvas');
const path=process.argv[2], dest='dist/vision/';
const model=JSON.parse(fs.readFileSync(path+'/model.json'));
const cfg=model.modelTopology.model_config.config;
cfg.layers=cfg.layers.slice(0,cfg.layers.findIndex(l=>l.name==='global_average_pooling2d_1')+1);
cfg.output_layers=[['global_average_pooling2d_1',0,0]];
const weights=[],chunks=[];
model.weightsManifest.forEach((m,i)=>{
 if(m.weights[0].name.startsWith('conv_preds/'))return;
 weights.push(...m.weights);chunks.push(fs.readFileSync(path+'/g'+(i+1)));
});
model.weightsManifest=[{paths:['weights.bin'],weights}];
const data=Buffer.concat(chunks);
fs.writeFileSync(dest+'weights.bin',data);
fs.writeFileSync(dest+'model.json',JSON.stringify(model));
const products=require('./dist/italy.json').prodotti;
const index={},cache=path+'/vectors.json';
if(fs.existsSync(cache)) Object.assign(index,JSON.parse(fs.readFileSync(cache)));
(async()=>{
 const net=await tf.loadLayersModel(tf.io.fromMemory({modelTopology:model.modelTopology,weightSpecs:weights,weightData:data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength)}));
 const canvas=createCanvas(224,224),g=canvas.getContext('2d');
 const entries=[];
 for(const [i,p] of products.entries()){
   if(!p.foto||p.sezione.includes('Bevande alcoliche'))continue;
   const file=path+'/photos/'+p.foto;
   if(!fs.existsSync(file))continue;
   if(!index[p.foto]){
     const im=await loadImage(file).catch(()=>null);
     if(!im||im.width<30)continue;
     g.fillStyle='white';g.fillRect(0,0,224,224);g.drawImage(im,0,0,224,224);
     const pixels=g.getImageData(0,0,224,224);
     index[p.foto]=tf.tidy(()=>{
       const f=net.predict(tf.tensor3d(new Uint8Array(pixels.data.buffer),[224,224,4]).slice([0,0,0],[224,224,3]).toFloat().div(127.5).sub(1).expandDims());
       return Array.from(f.div(f.norm()).mul(1000).round().dataSync())
     });
   }
   entries.push([i,index[p.foto]]);
 }
 fs.writeFileSync(cache,JSON.stringify(index));
 fs.writeFileSync(dest+'index.json',JSON.stringify(entries));
 console.log(entries.length,'entries');
})()
