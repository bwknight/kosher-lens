// Identify ink components at two grouping distances, including detached seal lettering.
function detectMarks(src){
  const c=document.createElement('canvas'),scale=Math.min(1,1200/Math.max(src.width,src.height));
  c.width=Math.round(src.width*scale);c.height=Math.round(src.height*scale);
  const w=c.width,h=c.height,g=c.getContext('2d',{willReadFrequently:true});
  if(!w||!h)return [];
  g.drawImage(src,0,0,w,h);
  const rgba=g.getImageData(0,0,w,h).data,gray=new Uint8Array(w*h);
  const hist=new Uint32Array(256);
  for(let i=0;i<gray.length;i++)hist[gray[i]=(rgba[i*4]+2*rgba[i*4+1]+rgba[i*4+2])>>2]++;
  let count=0,total=0,threshold=128,best=0,all=hist.reduce((n,v,i)=>n+v*i,0);
  for(let i=0;i<255;i++){
    count+=hist[i];total+=i*hist[i];
    if(!count||count===gray.length)continue;
    const v=(total*gray.length-all*count)**2/(count*(gray.length-count));
    if(v>best){best=v;threshold=i}
  }
  const ink=gray.map(p=>+(p<=threshold)),stride=w+1,sums=new Int32Array(stride*(h+1));
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const j=(y+1)*stride+x+1;
    sums[j]=ink[y*w+x]+sums[j-1]+sums[j-stride]-sums[j-stride-1];
  }
  function classify(b,letter=false){
    const vec=new Float32Array(256);
    let sum=0,sq=0;
    for(let j=0;j<16;j++)for(let i=0;i<16;i++){
      const x=b.x+Math.floor(i*b.w/16),y=b.y+Math.floor(j*b.h/16);
      const r=b.x+Math.ceil((i+1)*b.w/16),d=b.y+Math.ceil((j+1)*b.h/16);
      const val=(sums[d*stride+r]-sums[y*stride+r]-sums[d*stride+x]+sums[y*stride+x])/((r-x)*(d-y));
      vec[j*16+i]=val;sum+=val;sq+=val*val;
    }
    const len=Math.sqrt(sq-sum*sum/256);
    if(len<2)return null;
    const scores={};
    for(const [name,v] of markWeights){
      if((name.length===1)!==letter)continue;
      if(!letter && (name.startsWith("Badatz") ? b.w/b.h<1.25 : b.w/b.h>1.52))continue;
      let dot=0;
      for(let i=0;i<256;i++)dot+=(vec[i]-sum/256)*v[i];
      scores[name]=Math.max(scores[name]||0,dot/(512*len));
    }
    const [[name,score],other]=Object.entries(scores).sort((a,b)=>b[1]-a[1]);
    // An empty ring or a closed O can score highly on the outer contour.
    // Require an open U with ink at the base in the inner area.
    if(name==='OU'){
      let bottom=0,top=0;
      for(let x=6;x<=9;x++)for(let y=3;y<=6;y++){
        top+=vec[y*16+x];bottom+=vec[(y+6)*16+x];
      }
      if(bottom<1.2||top>bottom*.8)return null;
    }
    return score>=(letter?.74:name.startsWith("Badatz")?.68:.76)&&score-(other?.[1]||0)>.055?{name,score}:null;
  }
  const stack=new Int32Array(w*h),candidates=[],letters=[];
  for(const bridge of [false,true]){
    const radius=1;
    const mask=ink.slice();
    // Reconnect the small detached strokes of multi-line seals.
    if(bridge){
      for(const [step,lines,length,offset] of [[1,h,w,w],[w,w,h,1]]){
        for(let l=0;l<lines;l++){
          let prev=-100;
          for(let a=0;a<length;a++){
            const j=l*offset+a*step;
            if(!mask[j])continue;
            if(a-prev<=10)for(let k=prev+1;k<a;k++)mask[l*offset+k*step]=1;
            prev=a;
          }
        }
      }
    }
    for(let pos=0;pos<mask.length;pos++){
      if(!mask[pos])continue;
      let start=0,n=1,x0=w,y0=h,x1=0,y1=0;
      stack[0]=pos;mask[pos]=0;
      while(start<n){
        const j=stack[start++],x=j%w,y=Math.floor(j/w);
        x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);
        for(let dy=-radius;dy<=radius;dy++)for(let dx=-radius;dx<=radius;dx++){
          const k=j+dy*w+dx;
          if(mask[k]&&x+dx>=0&&x+dx<w){mask[k]=0;stack[n++]=k}
        }
      }
      const b={x:x0,y:y0,w:x1-x0+1,h:y1-y0+1};
      if(!bridge&&b.h>=9&&b.w>=4)letters.push(b);
      if(b.h<19||b.w<16||b.w/b.h<.68||b.w/b.h>2.55||n/(b.w*b.h)<.06||n/(b.w*b.h)>.82)continue;
      const result=classify(b);
      if(result)candidates.push({...b,...result});
    }
  }
  const found=[];
  for(const b of candidates.sort((a,b)=>b.score-a.score)){
    if(found.some(o=>o.name===b.name))continue;
    const right=letters.filter(l=>l.x>=b.x+b.w && l.x<b.x+4.5*b.w &&
      l.h>=.21*b.h&&l.h<=1.18*b.h&&Math.abs(l.y+l.h/2-b.y-b.h/2)<.36*b.h).sort((a,b)=>a.x-b.x);
    let end=b.x+b.w,suffix='';
    for(const l of right.slice(0,7)){
      if(l.x-end>(suffix?.19:.53)*b.w)break;
      suffix+=classify(l,true)?.name||'?';end=l.x+l.w;
    }
    const designation=suffix==='D'?'D':/^(PAREVE|PARVE)$/.test(suffix)?'Pareve':'';
    found.push({...b,designation,width:w,height:h});
    if(found.length===3)break;
  }
  return found;
}
