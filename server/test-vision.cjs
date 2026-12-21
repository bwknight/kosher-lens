// Run with @napi-rs/canvas installed. Usage: node test-vision.cjs <catalog input directory> [negative image]
const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict');
const {createCanvas,loadImage}=require('@napi-rs/canvas');
const read=p=>fs.readFileSync('dist/'+p,'utf8');
const document={createElement:()=>createCanvas(1,1)};
const sandbox={WorkerGlobalScope:class {},navigator:{userAgent:"worker"},Uint8Array,URL,TextEncoder,TextDecoder,Response,Request,Headers,console,
  performance,setTimeout,clearTimeout,location:new URL('https://test.example/vision/worker.js?v=11'),
  fetch:async url=>{
    const path=new URL(url,sandbox.location);
    assert.equal(path.host,'test.example');
    const res=new Response(fs.readFileSync('dist'+path.pathname),{status:200});res.json=async()=>vm.runInContext('('+await res.text()+')',sandbox);return res;
  }};
sandbox.self=sandbox;
sandbox.importScripts=p=>vm.runInContext(read('vision/'+p),sandbox);
vm.createContext(sandbox);
vm.runInContext(read('vision/worker.js').replace('catch{self.postMessage({error:true})}', 'catch(e){throw e}'),sandbox);
const ui={document,Uint8Array};
vm.runInNewContext(read('app.js').split('const norm = ')[1].split('function title(')[0].replace(/^/, 'const norm = ')+read('match.js'),ui);
vm.runInNewContext(read('signals.js')+read('visual.js'),ui);
const products=JSON.parse(read('italy.json')).prodotti;
async function check(file,angle,padding,cover=false){
  const img=file?await loadImage(file):null;
  const c=createCanvas(560,680),g=c.getContext('2d');
  g.fillStyle='white';g.fillRect(0,0,560,680);
  if(img){
    g.translate(280,340);g.rotate(angle);
    g.drawImage(img,-280*padding,-340*padding,560*padding,680*padding);
  }
  if(cover){
    g.resetTransform();
    g.fillStyle='#d4c3af';
    g.fillRect(138,123,291,84);
  }
  let hits;
  sandbox.postMessage=result=>{hits=result.hits};
  await sandbox.onmessage({data:ui.visualInputs(c)});
  const names=ui.visualNames(hits,products);
  console.log(file?.split('/').pop()||'blank',angle,padding,hits[0].score.toFixed(3),names);
  return names;
}
(async()=>{
  const dir=process.argv[2]+'/photos/';
  assert.equal((await check(null,0,1)).length,0);
  if(process.argv[3]){
    assert.equal((await check(process.argv[3],0,1)).length,0);
    vm.runInNewContext(read('catalog.js'),ui);
    const input=await loadImage(process.argv[3]);
    assert.equal(ui.catalogPhoto(input).q,'Alpina Baby Papilla');
    console.log('Alpina matched by the Colombian recognizer');
  }
  assert((await check(dir+'8008343235778.webp',0,1,true)).some(name=>name.includes('Rummo')));
  for(const [file,name] of [['8005613000005.webp','Tassoni'],['0613008733858.webp','Arizona'],['8008343235778.webp','Rummo']]){
    for(const [angle,padding] of [[0,1],[.05,1],[0,.76]]){
      const found=await check(dir+file,angle,padding);
      assert(found.some(x=>x.includes(name)));
    }
  }
})().catch(e=>{console.error(e);process.exitCode=1})
