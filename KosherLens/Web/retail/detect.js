// Retail detection in a dedicated worker. Input is a letterboxed RGBA image.
const inNode=typeof module!=='undefined'&&module.exports;
if(!inNode)importScripts('ort.wasm.min.js');
const rt=inNode?require('./ort.wasm.min.js'):self.ort;
rt.env.wasm.numThreads=1;
rt.env.wasm.wasmPaths=inNode?require('url').pathToFileURL(__dirname+'/').href:new URL('./',self.location.href).href;
let session;
async function loadShelfModel(){
  const parts=await Promise.all(['shelf.onnx.part00','shelf.onnx.part01'].map(async name=>{
    if(inNode)return require('fs').readFileSync(__dirname+'/'+name);
    const response=await fetch(new URL(name,self.location.href));
    if(!response.ok)throw Error('Missing shelf model part '+name);
    return new Uint8Array(await response.arrayBuffer());
  }));
  const model=new Uint8Array(parts[0].length+parts[1].length);
  model.set(parts[0]);model.set(parts[1],parts[0].length);
  return rt.InferenceSession.create(model,{executionProviders:['wasm']});
}
async function infer({rgba,w,h,x,y}){
  const pixels=640*640,data=new Float32Array(pixels*3);
  for(let i=0;i<pixels;i++)for(let j=0;j<3;j++)data[i+j*pixels]=rgba[4*i+j]/255;
  session??=loadShelfModel();
  const model=await session;
  const out=await model.run({images:new rt.Tensor('float32',data,[1,3,640,640])});
  const boxes=[];
  for(const {dims,data:a} of Object.values(out)){
    const n=dims[2],area=n*n,s=640/n;
    for(let i=0;i<area;i++){
      const logit=a[64*area+i];
      if(!(logit>=-2.197224577))continue;
      const score=1/(1+Math.exp(-logit)),cx=(i%n+.5)*s-x,cy=(Math.floor(i/n)+.5)*s-y;
      function distance(side){
        let sum=0,weight=0;
        for(let k=0;k<16;k++){
          const v=Math.exp(a[(side*16+k)*area+i]);
          sum+=v;weight+=k*v;
        }
        return s*weight/sum;
      }
      const l=Math.max(0,(cx-distance(0))/w),r=Math.min(1,(cx+distance(2))/w);
      const t=Math.max(0,(cy-distance(1))/h),b=Math.min(1,(cy+distance(3))/h);
      if(r-l>.015&&b-t>.02)boxes.push({x:l,y:t,w:r-l,h:b-t,score});
    }
  }
  const keep=[];
  for(const b of boxes.sort((a,b)=>b.score-a.score)){
    if(keep.some(k=>{
      const dx=Math.min(b.x+b.w,k.x+k.w)-Math.max(b.x,k.x),dy=Math.min(b.y+b.h,k.y+k.h)-Math.max(b.y,k.y);
      return dx>0&&dy>0&&dx*dy>.5*(k.w*k.h+b.w*b.h-dx*dy);
    }))continue;
    keep.push(b);
    if(keep.length===300)break;
  }
  return keep;
}
if(inNode)module.exports=infer;
else self.onmessage=async e=>{
  try{self.postMessage(await infer(e.data))}
  catch(err){console.warn('Shelf detector unavailable',err);self.postMessage(null)}
};
