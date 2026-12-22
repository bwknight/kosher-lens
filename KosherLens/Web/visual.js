// Only product names cross from the visual index to the market-specific lookup.
let cancelVisual;
function referenceScores(examples,vector,views=[]){
  const best=new Map();
  for(const e of examples){
    if(!e.vector?.length||e.vector.length!==vector?.length)continue;
    const score=Math.max(...[vector,...views].map(v=>v.reduce((sum,x,j)=>sum+x*e.vector[j],0)/1e6));
    if(score>.90&&score<=1.025&&score>(best.get(e.name)||0))best.set(e.name,score);
  }
  return Array.from(best,([name,score])=>({name,score}));
}
function visualNames(hits,products,hint="",extra=[]){
  if(!hits.length&&!extra.length)return [];
  const choices=hits.map(({i,score})=>{
    const p=products[i];
    return {name:p?[p.marca,p.nome,p.formato].filter(Boolean).join(" "):"",score};
  }).concat(extra).filter(x=>x.name&&x.score>=.8);
  // Outside Italy the Italian image collection is only cross-market evidence.
  const minimum=typeof market!=="undefined" && market!=="IT" ? .90 : .85;
  const eligible=choices.map(x=>({...x,rank:x.score+variantScore(hint,x.name)}))
    .filter(x=>Number.isFinite(x.rank)).sort((a,b)=>b.rank-a.rank);
  if(!eligible.length||eligible[0].score<minimum)return [];
  const names=eligible.map(x=>x.name);
  return [...new Set(names)].slice(0,3);
}
function weakLabel(q,passes){
  return parts(q).length<2 || q.length>95 ||
    !passes.flat().some(l=>l.c>=65 && parts(l.name).length && norm(q).includes(norm(l.name)));
}
function visualInputs(src){
  const c=document.createElement('canvas');c.width=c.height=224;
  const g=c.getContext('2d',{willReadFrequently:true});
  g.imageSmoothingQuality='high';
  const extract=(left,top,width,height)=>{
    g.fillStyle='white';g.fillRect(0,0,224,224);
    g.drawImage(src,left,top,width,height,0,0,224,224);
    return new Uint8Array(g.getImageData(0,0,224,224).data.buffer);
  };
  const w=src.width,h=src.height,full=extract(0,0,w,h);
  const views=[full,extract(.12*w,.12*h,.76*w,.76*h)];
  // Trim pale studio backgrounds, keeping the complete package where possible.
  let x0=224,y0=224,x1=0,y1=0;
  for(let y=0;y<224;y++)for(let x=0;x<224;x++){
    const i=4*(224*y+x);
    if(Math.min(full[i],full[i+1],full[i+2])>202)continue;
    x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);
  }
  if(x1-x0>32&&y1-y0>32&&(x1-x0<203||y1-y0<203))
    views.push(extract(x0*w/224,y0*h/224,(x1-x0+1)*w/224,(y1-y0+1)*h/224));
  return views;
}
function runVision(src){
  const pixels=visualInputs(src);
  return new Promise((resolve,reject)=>{
    const w=new Worker('vision/worker.js?v=21');
    const timer=setTimeout(()=>finish(null),20000);
    function finish(hits){
      clearTimeout(timer);w.terminate();cancelVisual=null;
      if(hits)resolve(hits);else reject(new Error('Visual search unavailable'));
    }
    cancelVisual=()=>finish(null);
    w.onerror=()=>finish(null);
    w.onmessage=e=>{
      if(e.data.hits)Object.assign(e.data.hits,{vector:e.data.vector,views:e.data.views});
      finish(e.data.hits);
    };
    w.postMessage(pixels,pixels.map(p=>p.buffer));
  });
}
async function comparePhoto(){
  const panel=$('#visual'),src=photoSource,t=run,field=$('#term');
  if(!panel||!src||cancelVisual)return;
  const meter=globalThis.plans,id=meter?.photo;
  if(meter&&(!id||!meter.available(id))){panel.innerHTML=meter.limitMessage();return}
  const initial=field.value;
  panel.innerHTML='<p role="status">Comparing package photos on this device…</p>';
  try{
    const hits=await runVision(src);
    if(t!==run)return;
    if(!italy)italy=await fetch('italy.json').then(r=>r.json());
    if(t!==run)return;
    const extra=[];
    if(hits.vector){
      context.vector=hits.vector;
      extra.push(...referenceScores(typeof suggestions==="function"?suggestions():confirmedExamples(),hits.vector,hits.views));
      const memory=$('#memory');
      if(memory)memory.hidden=false;
    }
    if(field.value!==initial){panel.innerHTML='';return}
    if(context.familyOnly)extra.push({name:context.q,score:1.1});
    const names=visualNames(hits,italy.prodotti,context.evidence||initial,extra);
    if(!names.length){
      panel.innerHTML='<p>No reliable visual suggestion. Crop around one package or scan its barcode.</p>';
      return;
    }
    if(meter&&!meter.use(id)){panel.innerHTML=meter.limitMessage();return}
    panel.innerHTML='<strong>Looks similar · Unverified</strong><p>Confirm a product to search in '+esc(area().name)+'. Check the exact flavor and size.</p>';
    for(const name of names){
      const b=document.createElement('button');
      b.className='item';b.textContent="Use "+name;
      b.onclick=()=>{
        if(run!==t)return;
        panel.innerHTML='<p>Suggested by appearance. Check the name below before verifying.</p>';
        field.value=name;
        if(field.oninput)field.oninput();
        field.scrollIntoView({block:'nearest'});
      };
      panel.append(b);
    }
  }catch{
    if(t===run)panel.innerHTML='<p>Visual search unavailable. Try a barcode or enter the name.</p>';
  }
}
