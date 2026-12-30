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
const Z=require(process.cwd()+'/dist/z.js');
ui.ZXingBrowser=Z;
const code=read("app.js"),part=(a,b)=>code.slice(code.indexOf(a),code.indexOf(b));
vm.runInNewContext([read('versions.js'),read('product-data.js'),read('resolution.js'),part('function valid(', 'function photo('),part('const reader =','async function scan('),part('function turn(','function crop('),read('shelf-detect.js'),read('shelf.js'),'let market="IT";'].join('\n'),ui);
(async()=>{
let img=ui.sampleShelfCanvas(),codes=['8005613000005','8019428000105','1234567890128','5411188122890'];
for(let [name,scale,angle,filter,q] of [['base',1,0],['small',.6,0],['tiny',.35,0],['jpeg',1,0,'none',30],['dark',1,0,'brightness(40%)'],['blur',1,0,'blur(2px)'],['tilt',1,6],['rotate',1,90],['flip',1,180]]){
let c=createCanvas(1000*scale,740*scale),g=c.getContext('2d');g.fillStyle='white';g.fillRect(0,0,c.width,c.height);g.scale(scale,scale);g.filter=filter||'none';
for(let i=0;i<4;i++){let x=i%2*500,y=(i>>1)*370;g.save();g.translate(x+250,y+185);g.rotate(angle*Math.PI/180);g.drawImage(img,x,y,500,370,-250,-185,500,370);g.restore()}
if(q)g.drawImage(await loadImage(c.toBuffer('image/jpeg',q)),0,0);
let auto=ui.shelfLayout(c),manual=ui.shelfLayout(c,2,2);
let read=(boxes,fn)=>boxes.map(b=>fn(ui.shelfCrop(c,b))).filter(Boolean);
let out=[read(auto,ui.decode),read(auto,ui.shelfCode),read(manual,ui.shelfCode)];
if(name==="rotate"){
  assert.deepEqual([...out[1]],codes.slice(2));
  for(const b of auto.slice(0,2))assert(!ui.retryShelfZone(c,b,ui.barZones(c)));
}
assert(out.flat().every(x=>codes.includes(x)));assert(new Set(out[1]).size>=(name==='rotate'?2:4));
console.log(name,out[1],ui.barZones(c).length,auto.length,...out.map(a=>new Set(a).size),'wrong',out.flat().filter(x=>!codes.includes(x)).length)
}
for(let rows=1;rows<=6;rows++)for(let cols=1;cols<=12;cols++)if(rows*cols<=30)assert.equal(ui.shelfLayout(img,rows,cols).length,rows*cols)
console.log('grids passed')
const angled=ui.straighten(img,[[0,0],[1000,60],[1000,685],[0,740]]); const projective=ui.shelfLayout(angled,2,2).map(b=>ui.shelfCode(ui.shelfCrop(angled,b))); console.log('perspective',projective);assert.deepEqual([...projective],codes);
const rotated=ui.turn(img);const detected=ui.shelfLayout(rotated).map(b=>ui.shelfCode(ui.shelfCrop(rotated,b)));console.log('whole shelf rotated',detected);assert.equal(new Set(detected.filter(Boolean)).size,4);
for(const source of [img,rotated,ui.turn(rotated),ui.turn(ui.turn(rotated))]){
  const zones=ui.barZones(source);assert.equal(zones.length,4);
  for(const z of zones){
    const cut={...z,x:z.x+.2*z.w,y:z.y+.2*z.h,w:z.w*.6,h:z.h*.6};
    const expected=ui.shelfCode(ui.shelfCrop(source,z));
    assert(expected);assert(!ui.shelfCode(ui.shelfCrop(source,cut)));
    assert.equal(ui.retryShelfZone(source,cut,zones),expected);
    assert(!ui.retryShelfZone(source,cut,[z,z]));
  }
}
console.log("16 truncated crop recoveries across four orientations passed");
const mapped=ui.straighten(img,[[0,0],[1000,0],[1000,740],[0,740]]);assert.deepEqual([...ui.shelfLayout(mapped).map(b=>ui.shelfCode(ui.shelfCrop(mapped,b)))],codes);assert.equal(ui.straighten(img,[[0,0],[1,0],[1,1],[0,1]]),null);
for(let label of ['white','black','text','stripes']){
let c=createCanvas(340,390),g=c.getContext('2d');g.fillStyle=label==='black'?'black':'white';g.fillRect(0,0,340,390);g.fillStyle='black';g.font='32px sans-serif';if(label==='text')g.fillText('Milk 200g',30,150);if(label==='stripes')for(let i=0;i<330;i+=9)g.fillRect(i,0,5,390);
assert(!ui.shelfCode(c));let views=ui.visualInputs(c);sandbox.postMessage=r=>console.log(label,ui.visualNames(r.hits,products),r.hits[0]?.score);await sandbox.onmessage({data:[views[0],...views.slice(2)]})
}
})()
