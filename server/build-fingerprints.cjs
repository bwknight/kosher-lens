// Run with @napi-rs/canvas on a cache from build-markets.cjs.
const fs=require('fs'),vm=require('vm'),tf=require('./dist/vision/tf.min.js');
const {createCanvas,loadImage}=require('@napi-rs/canvas');
const read=p=>fs.readFileSync('dist/'+p,'utf8');
const {modelTopology,weightsManifest}=JSON.parse(read('vision/model.json')),weights=fs.readFileSync('dist/vision/weights.bin');
const feature=new Function('tf',read("vision/worker.js").split("function feature")[1].split("function nearest")[0].replace(/^/,"return function feature"))(tf);
const dir=process.argv[2],cache=dir+'/vectors.json';
const index=fs.existsSync(cache)?JSON.parse(fs.readFileSync(cache)):{};
const valid=vm.runInNewContext('('+read('app.js').split('function valid(')[1].split('function photo(')[0].replace(/^/,'function valid(')+')');
(async()=>{
 await tf.setBackend('cpu');
 const net=await tf.loadLayersModel(tf.io.fromMemory({modelTopology,weightSpecs:weightsManifest[0].weights,weightData:weights.buffer.slice(weights.byteOffset,weights.byteOffset+weights.byteLength)}));
 const catalogs={};
 for(const file of fs.readdirSync(dir).filter(f=>/^[A-Z]{2}\.json$/.test(f))){
  const country=file.slice(0,2),items=catalogs[country]={};
  for(const x of JSON.parse(fs.readFileSync(dir+'/'+file)).products){
    const code=x.code;
    if(!valid(code)||!x.product_name)continue;
    const name=[x.brands?.split(',')[0],x.product_name,x.quantity].filter(Boolean).join(' ').replace(/\s+/g,' ').trim().slice(0,140);
    if(!name||name.length<3||/cosmetic|dermo system|retinol|maquillaje|niacinamida|sun protection|hialurónico|shampoo|shower gel|toothpaste/i.test(name))continue;
    const src=dir+'/'+code+'.jpg';
    if(!index[code]&&fs.existsSync(src)){
      const img=await loadImage(src).catch(()=>null);
      if(img&&img.width>=36&&img.height>=36){
        const c=createCanvas(224,224),g=c.getContext('2d');
        g.fillStyle='white';g.fillRect(0,0,224,224);g.drawImage(img,0,0,224,224);
        index[code]=Array.from(feature(net,new Uint8Array(g.getImageData(0,0,224,224).data.buffer)),v=>Math.round(v*1000));
      }
    }
    items[code.padStart(14,'0')]=[name,code,index[code]||null];
  }
  fs.writeFileSync(cache,JSON.stringify(index));
  console.log(country,Object.keys(items).length,Object.values(items).filter(x=>x[2]).length);
 }
 fs.writeFileSync('dist/country-data.js','// Open Food Facts contributors, ODbL. Package fingerprints CC BY-SA 3.0. '+new Date().toISOString().slice(0,10)+'\nconst identities='+JSON.stringify(catalogs)+';\n');
})().catch(e=>{console.error(e);process.exitCode=1});
