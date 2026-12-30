// Run with @napi-rs/canvas. Optional folder of catalog WebPs for six front images.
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
global.window={};
const Z=require('./dist/z.js');
ui.ZXingBrowser=Z;
const code=read("app.js"),part=(a,b)=>code.slice(code.indexOf(a),code.indexOf(b));
vm.runInNewContext([read('versions.js'),read('product-data.js'),read('resolution.js'),part('function valid(', 'function photo('),part('const reader =','async function scan('),part('function turn(','function crop('),read('shelf-detect.js'),read('shelf.js'),'let market="IT";'].join('\n'),ui);
(async()=>{
  const demo=ui.sampleShelfCanvas();
  const grid=ui.shelfLayout(demo);
  console.log("Demo regions",grid.length);
  const codes=grid.map(b=>ui.shelfCode(ui.shelfCrop(demo,b)));
  console.log(codes);
  assert.equal(grid.length,4);
  assert.deepEqual([...codes],['8005613000005','8019428000105','1234567890128','5411188122890']);
  assert.equal(ui.codeInfo(codes[0],products).type,'review');
  assert.equal(ui.codeInfo(codes[1],products,JSON.parse(read("italy.json")).note).type,'listed');
  assert.equal(ui.codeInfo(codes[2],products).type,'review');
  vm.runInNewContext('market="GB"',ui);
  assert.equal(ui.codeInfo(codes[1],products,JSON.parse(read("italy.json")).note).type,'review');
  if(!process.argv[2])return;
  const files=['0613008733858','5411188122890','8005613000005','8008343235778','8019428000105','8019428007234'];
  const sheet=createCanvas(1020,860),g=sheet.getContext('2d');g.fillStyle='white';g.fillRect(0,0,1020,860);
  for(let i=0;i<files.length;i++)g.drawImage(await loadImage(process.argv[2]+'/'+files[i]+'.webp'),i%3*340+20,Math.floor(i/3)*430+18,300,390);
  const boxes=ui.shelfLayout(sheet);
  assert.equal(boxes.length,6);assert.equal(ui.shelfLayout(sheet,1,4).length,4);
  for(const [i,b] of boxes.entries()){
    const c=ui.shelfCrop(sheet,b);
    const views=ui.visualInputs(c);
    let hits;
    sandbox.postMessage=r=>hits=r.hits;
    await sandbox.onmessage({data:[views[0],...views.slice(2)]});
    const names=ui.visualNames(hits,products);
    console.log(i+1,names[0],hits[0].score);
    assert(products[hits[0].i].codici.includes(files[i]));
    assert(names.length>0);
  }
})().catch(e=>{console.error(e);process.exitCode=1});
