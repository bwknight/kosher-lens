// Layout proposals for upright items. Boundaries come from uniform gutters,
// repeated shelf edges and sustained changes in color along each axis.
function shelfLayout(src,rows=0,columns=0){
  const c=document.createElement("canvas"),ratio=640/Math.max(src.width,src.height);
  c.width=Math.max(1,Math.round(src.width*ratio));c.height=Math.max(1,Math.round(src.height*ratio));
  const w=c.width,h=c.height,g=c.getContext("2d",{willReadFrequently:true});
  g.drawImage(src,0,0,w,h);
  const p=g.getImageData(0,0,w,h).data;
  function bands(vertical,lo,hi,manual){
    const n=vertical?w:h,cross=hi-lo;
    const intervals=count=>Array.from({length:count},(_,i)=>[i*n/count,(i+1)*n/count]);
    if(manual)return intervals(manual);
    const min=vertical?Math.max(w/13,cross*.19):Math.max(h/6,w*.09);
    const max=vertical?Math.max(min*2,cross*.95):Math.max(h/3,w*.75);
    const line=[];
    for(let i=0;i<n;i++){
      let blank=0,dark=0,edge=0,s=0,s2=0;
      for(let j=lo;j<hi;j++){
        const k=vertical?(j*w+i)*4:(i*w+j)*4;
        const r=p[k],v=p[k+1],b=p[k+2],a=(r+v+b)/3;
        s+=a;s2+=a*a;
        if(Math.min(r,v,b)>228)blank++;
        if(a<55)dark++;
        if(i>1){
          const d=k-(vertical?8:8*w);
          edge+=Math.min(1,(Math.abs(p[d]-r)+Math.abs(p[d+1]-v)+Math.abs(p[d+2]-b))/165);
        }
      }
      const flat=Math.max(0,1-Math.sqrt(Math.max(0,s2/cross-(s/cross)**2))/46);
      line.push({gap:Math.max(blank,dark)/cross>.95||flat>.89,score:(edge*1.55+dark*.48+blank*.13)/cross+flat*.32});
    }
    const runs=[];
    for(let i=0;i<n;){
      if(!line[i].gap){i++;continue}
      let a=i;
      while(i<n&&line[i].gap)i++;
      if(i-a>=Math.max(2,n*.004))runs.push([a,i]);
    }
    const segments=[];let start=0;
    for(const [a,b] of [...runs,[n,n]]){
      if(a-start>=min*.67)segments.push([start,a]);
      start=b;
    }
    if(segments.length>1&&segments.reduce((a,[x,y])=>a+y-x,0)>.25*n)return segments;
    const peaks=[];
    for(let i=Math.ceil(min);i<n-min;i++){
      const score=(line[i-1].score+line[i].score+line[i+1].score)/3;
      if(score>(vertical?.72:.79))peaks.push({i,score});
    }
    const borders=[0,n];
    for(const {i} of peaks.sort((a,b)=>b.score-a.score)){
      if(borders.every(x=>Math.abs(i-x)>=min))borders.push(i);
    }
    borders.sort((a,b)=>a-b);
    const parts=[];
    for(let j=1;j<borders.length;j++){
      const a=borders[j-1],b=borders[j],span=b-a;
      const count=span>max?Math.max(1,Math.round(span/(vertical?cross*.56:w*.49))):1;
      for(let k=0;k<count;k++)parts.push([a+span*k/count,a+span*(k+1)/count]);
    }
    return parts;
  }
  const found=[];
  for(const [a,b] of bands(false,0,w,rows)){
    for(const [l,r] of bands(true,Math.floor(a),Math.ceil(b),columns)){
      found.push({x:l/w,y:a/h,w:(r-l)/w,h:(b-a)/h});
    }
  }
  if(!rows&&!columns){
    const zones=barZones(src);
    if(zones.length>=2&&zones.length<=30){
      const inside=(b,z)=>z.x+z.w/2>b.x&&z.x+z.w/2<b.x+b.w&&z.y+z.h/2>b.y&&z.y+z.h/2<b.y+b.h;
      const counts=found.map(b=>zones.filter(z=>inside(b,z)).length);
      if(counts.some(n=>n>1)||zones.some(z=>z.vertical)||zones.length>found.length){
        const other=found.filter((b,i)=>!counts[i]&&!zones.some(z=>Math.min(z.x+z.w,b.x+b.w)>Math.max(z.x,b.x)&&Math.min(z.y+z.h,b.y+b.h)>Math.max(z.y,b.y)));
        if(other.length+zones.length<=30)return zones.concat(other);
      }
    }
  }
  return found.length>30?shelfLayout(src,Math.min(5,rows||3),Math.min(6,columns||6)):found;
}
function shelfCrop(src,b,limit=1300){
  const c=document.createElement("canvas"),w=src.width*b.w,h=src.height*b.h;
  const k=Math.min(1,limit/Math.max(w,h));
  c.width=Math.max(1,Math.round(w*k));c.height=Math.max(1,Math.round(h*k));
  c.getContext("2d").drawImage(src,b.x*src.width,b.y*src.height,w,h,0,0,c.width,c.height);
  return c;
}
function shelfCode(canvas){
  const code=decode(canvas);
  if(code)return code;
  // White gaps around the bars help ZXing when the adjacent package is dark.
  const c=document.createElement('canvas');
  c.width=canvas.width+64;c.height=canvas.height+64;
  const g=c.getContext("2d");
  g.fillStyle="white";g.fillRect(0,0,c.width,c.height);g.drawImage(canvas,32,32);
  return softEAN(canvas)||decode(c)||decode(turn(c))||softEAN(turn(canvas));
}
// Retry only from a single centered bar zone in the original, uncut photo.
function retryShelfZone(src,box,zones){
  const inside=zones.filter(z=>{
    const x=(z.x+z.w/2-box.x)/box.w,y=(z.y+z.h/2-box.y)/box.h;
    return x>0&&x<1&&y>0&&y<1;
  });
  if(inside.length!==1)return "";
  const z=inside[0];
  if(z.w>box.w*1.7||z.h>box.h*1.7)return "";
  if(z.x>=box.x&&z.y>=box.y&&z.x+z.w<=box.x+box.w&&z.y+z.h<=box.y+box.h)return "";
  const crop=shelfCrop(src,z);
  return decode(z.vertical?turn(crop):crop);
}
// Find dense parallel bars independently of shelf boundaries, in either orientation.
// Each run must persist across adjacent scanlines to reject text and price labels.
function barZones(src,maxGap=.018){
  const c=document.createElement('canvas'),k=Math.min(1,1700/Math.max(src.width,src.height));
  const W=c.width=Math.max(1,Math.round(src.width*k)),H=c.height=Math.max(1,Math.round(src.height*k));
  const g=c.getContext('2d');g.drawImage(src,0,0,W,H);
  const rgba=g.getImageData(0,0,W,H).data,p=new Uint8Array(W*H);
  for(let j=0;j<p.length;j++)p[j]=(rgba[4*j]+2*rgba[4*j+1]+rgba[4*j+2])/4;
  const out=[];
  for(let vertical of [false,true]){
    const w=vertical?H:W,h=vertical?W:H,stride=vertical?W:1,step=Math.max(2,Math.round(h/360)),runs=[];
    for(let y=1;y<h;y+=step){
      const base=vertical?y:y*W;
      let edges=[],lo=255,hi=0;
      for(let x=0;x<w;x++){const v=p[base+x*stride];if(v<lo)lo=v;if(v>hi)hi=v}
      if(hi-lo<35)continue;
      const mid=(lo+hi)/2;
      for(let x=1;x<w;x++)if((p[base+x*stride]<mid)!==(p[base+(x-1)*stride]<mid))edges.push(x);
      for(let i=0;i+35<edges.length;){
        let start=i;while(i+1<edges.length&&edges[i+1]-edges[i]<=Math.max(7,Math.min(60,w*maxGap)))i++;
        const l=edges[start],r=edges[i],n=i-start+1;i++;
        if(n<36||r-l<68)continue;
        const center=(l+r)/2,span=r-l;
        let t=runs.find(a=>y-a.end<=step*2&&Math.abs(a.cx-center)<span*.14&&Math.abs(a.width-span)<span*.23);
        if(!t){t={cx:center,width:span,start:y,end:y,count:0};runs.push(t)}
        t.end=y;t.count++;t.cx+=(center-t.cx)/t.count;t.width+=(span-t.width)/t.count;
      }
    }
    for(const a of runs){
      const len=a.end-a.start;
      if(a.count<4||len<Math.max(12,.095*a.width)||len>a.width*1.7)continue;
      const cx=a.cx/w,cy=(a.start+a.end)/2/h,dx=.76*a.width/w,dy=Math.max(len*.85,a.width*.33)/h;
      let [x,y,bw,bh]=vertical?[cy,cx,dy,dx]:[cx,cy,dx,dy];
      const l=Math.max(0,x-bw),top=Math.max(0,y-bh);
      out.push({x:l,y:top,w:Math.min(1,x+bw)-l,h:Math.min(1,y+bh)-top,vertical});
    }
  }
  return out.sort((a,b)=>Math.abs(a.y-b.y)<.1?a.x-b.x:a.y-b.y);
}

// A second EAN-13 reader for very narrow bars or soft focus. Align the
// guards, then fit the observed module intensities to blurred digit templates.
// Never infer a check digit. Require agreement across independent scan lines.
function softEAN(c){
  const w=c.width,h=c.height;
  if(w<90||h<20)return '';
  const g=c.getContext('2d'),votes={};
  for(const pos of [.49,.58,.39,.66,.28]){
    const data=g.getImageData(0,Math.floor(h*pos),w,1).data;
    let lo=255,hi=0,line=[];
    for(let x=0;x<w;x++){const v=(data[x*4]+data[x*4+1]*2+data[x*4+2])/4;lo=Math.min(v,lo);hi=Math.max(v,hi);line.push(v)}
    if(hi-lo<60)continue;
    const a=line.map(v=>(hi-v)/(hi-lo)),starts=[],ends=[];
    let last=-1;
    for(let x=0;x<=w;x++)if(x===w||a[x]>.27){
      if(x-last>=5){if(last>=0)ends.push(last+1);if(x<w)starts.push(x)}
      last=x;
    }
    if(starts.length>45)continue;
    let hit='';
    outer:for(const l of starts)for(const r of ends){
      if(r-l<Math.max(90,w*.32)||r-l>w*.98)continue;
      let n=0;for(let x=l+1;x<r;x++)if((a[x]>.5)!==(a[x-1]>.5))n++;
      if(n<24||n>65)continue;
      // A projective warp changes module spacing across a receding
      // barcode. Try small horizontal vanishing-point corrections only
      // on well-sampled strips with the expected edge count.
      const perspective=r-l>=185&&n>=52&&n<=62?[0,.04,-.04,.08,-.08,.12,-.12,.16,-.16,.20,-.20]:[0];
      for(const skew of perspective)for(const [pad,right] of (r-l<135 ? [0,.25,-.25,.5,-.5].flatMap(x=>[0,.25,-.25,.5,-.5].map(y=>[x,y])) : [0,1,1.5,.5,-.5,2].map(x=>[x,x]))){
        const step=(r-l-pad-right)/95;
        const v=Array.from({length:95},(_,i)=>{
          const u=(i+.5)/95;let p=l+pad+(i+.5)*step*(1+skew)/(1+skew*u)-.5,j=Math.floor(p);return a[j]+(a[j+1]-a[j])*(p-j);
        });
        hit=readModules(v)||readModules(v.reverse());
        if(hit)break outer;
      }
    }
    if(hit&&(votes[hit]=(votes[hit]||0)+1)>=2)return hit;
  }
  return '';
}
const eanDigit=['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011'];
const eanParity=['LLLLLL','LLGLGG','LLGGLG','LLGGGL','LGLLGG','LGGLLG','LGGGLL','LGLGLG','LGLGGL','LGGLGL'];
const digitFits=[0,.12,.21,.245].map(k=>eanDigit.concat(eanDigit.map(d=>[...d].reverse().map(x=>1-x).join(''))).map(d=>{
  const p=[0,1,...[...d].map(Number),0,1],t=k>.22?.032:k>.17?.012:0;
  return p.slice(2,9).map((x,i)=>x*(1-2*k-2*t)+k*(p[i+1]+p[i+3])+t*(p[i]+p[i+4]));
}));
function readModules(v){
  const guards=[v[0],1-v[1],v[2],1-v[45],v[46],1-v[47],v[48],1-v[49],v[92],1-v[93],v[94]];
  if(guards.some(x=>!Number.isFinite(x)||x<.28)||guards.reduce((a,b)=>a+b)<5.5)return '';
  for(const fits of digitFits){
    let digits='',parity='',error=0;
    for(let j=0;j<12;j++){
      const start=(j<6?3:8)+j*7;
      let best=9,id=0;
      for(let d=0;d<(j<6?20:10);d++){
        let e=0;
        for(let b=0;b<7;b++)e+=((j<6?v[start+b]:1-v[start+b])-fits[d][b])**2;
        if(e<best){best=e;id=d}
      }
      if(best>.31)break;
      error+=best;digits+=id%10;if(j<6)parity+=id<10?'L':'G';
    }
    const first=eanParity.indexOf(parity);
    if(first>=0&&digits.length===12&&error<1.15&&valid(first+digits))return first+digits;
  }
  return '';
}
function shelfQuality(c){
  if(c.width<220||c.height<120)return 'Small label · Move closer';
  const w=c.width,h=c.height,g=c.getContext('2d');
  let sharp=0,total=0;
  for(let i=1;i<=8;i++){
    const p=g.getImageData(0,Math.floor(h*i/9),w,1).data;
    for(let j=4;j<p.length-4;j+=4){
      sharp+=Math.abs(2*p[j]-p[j-4]-p[j+4]);total+=Math.abs(p[j]-p[j+4]);
    }
  }
  return total<8*w||sharp/total<.65?'Low detail · Refocus and hold still':'';
}

// Map a four-corner selection back to a rectangle with inverse projective sampling.
function straighten(src,pts){
  const [a,b,c,d]=pts;
  const dist=(x,y)=>Math.hypot(x[0]-y[0],x[1]-y[1]);
  const W=Math.round(Math.max(dist(a,b),dist(c,d))),H=Math.round(Math.max(dist(a,d),dist(b,c)));
  if(W<40||H<40||W*H>12000000)return null;
  for(let i=0;i<4;i++){
    let [x,y]=pts[i],p=pts[(i+1)%4],q=pts[(i+2)%4];
    if((p[0]-x)*(q[1]-y)-(p[1]-y)*(q[0]-x)<W*H*.035)return null;
  }
  const [u,v]=[b[0]-c[0],b[1]-c[1]],[j,k]=[d[0]-c[0],d[1]-c[1]];
  const X=a[0]-b[0]+c[0]-d[0],Y=a[1]-b[1]+c[1]-d[1],det=u*k-j*v;
  const g=(X*k-j*Y)/det,h=(u*Y-X*v)/det;
  const A=b[0]*(1+g)-a[0],B=d[0]*(1+h)-a[0],D=b[1]*(1+g)-a[1],E=d[1]*(1+h)-a[1];
  const result=document.createElement('canvas');result.width=W;result.height=H;
  const ctx=result.getContext('2d'),dest=ctx.createImageData(W,H);
  const w=src.width,rgba=src.getContext('2d').getImageData(0,0,w,src.height).data;
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){
    const s=(x+.5)/W,t=(y+.5)/H,r=1+g*s+h*t;
    const px=Math.max(0,Math.min(w-1.001,(A*s+B*t+a[0])/r-.5)),py=Math.max(0,Math.min(src.height-1.001,(D*s+E*t+a[1])/r-.5));
    const ix=Math.floor(px),iy=Math.floor(py),dx=px-ix,dy=py-iy;
    for(let m=0;m<3;m++){
      const o=(iy*w+ix)*4+m,f=o+4*w;
      dest.data[(y*W+x)*4+m]=((1-dx)*rgba[o]+dx*rgba[o+4])*(1-dy)+((1-dx)*rgba[f]+dx*rgba[f+4])*dy;
    }
    dest.data[(y*W+x)*4+3]=255;
  }
  ctx.putImageData(dest,0,0);return result;
}

// Preserve native pixels for narrow bars. A shelf with multiple zones needs
// explicit selection, not a guess about which product the user meant.
// A curved, reflective label can fragment into several overlapping detections.
// Compare every pair. Disjoint regions (even with the same GTIN) require selection.
function sameBarRegion(a,b){
  if(a.vertical!==b.vertical)return false;
  const overlap=(x,w,y,h)=>Math.min(x+w,y+h)-Math.max(x,y);
  const x=overlap(a.x,a.w,b.x,b.w)/Math.min(a.w,b.w);
  const y=overlap(a.y,a.h,b.y,b.h)/Math.min(a.h,b.h);
  return a.vertical?y>=.75&&x>=.25:x>=.75&&y>=.25;
}
function photoBarcode(src){
  let zones=barZones(src);
  if(!zones.length)return {multiple:barZones(src,.045).length>1};
  if(zones.length>5||zones.some(a=>zones.some(b=>!sameBarRegion(a,b))))return {multiple:true};
  // A second segmentation can restore quiet margins lost to compression.
  if(zones.length>1){
    const wider=barZones(src,.045);
    if(wider.length<=3&&wider.every(a=>zones.every(b=>sameBarRegion(a,b))))
      zones=zones.concat(wider);
  }
  const hits=new Map();
  for(const zone of zones){
    const strip=shelfCrop(src,zone),bars=zone.vertical?turn(strip):strip;
    const code=shelfCode(bars)||contrastBarcode(bars)||localContrastCode(bars);
    if(!code)continue;
    const key=code.padStart(14,'0');
    if(!hits.has(key))hits.set(key,{zone,code,count:0});
    hits.get(key).count++;
  }
  const hit=hits.values().next().value;
  if(zones.length>1&&(hits.size!==1||hit.count<2))return {multiple:true};
  return hit?{zone:hit.zone,code:hit.code}:{zone:zones[0]};
}

// Normalize each row locally so glare and wraparound shadows do not set
// one threshold for the entire label. Never synthesize missing digits.
function localContrastCode(strip){
  const w=strip.width,h=strip.height;
  if(w<95||h<15)return '';
  const c=document.createElement('canvas');c.width=w+60;c.height=h;
  const ctx=c.getContext('2d'),out=ctx.createImageData(c.width,h);
  const px=strip.getContext('2d').getImageData(0,0,w,h).data;
  const radius=Math.max(8,Math.round(w/23));
  const values=new Uint8Array(w*h);
  for(let y=0;y<h;y++){
    const row=y*w;
    for(let x=0;x<w;x++){
      let lo=255,hi=0;
      for(let k=Math.max(0,x-radius);k<=Math.min(w-1,x+radius);k++){
        const v=px[4*(row+k)+1];lo=Math.min(lo,v);hi=Math.max(hi,v);
      }
      values[row+x]=hi-lo>28?255*(px[4*(row+x)+1]-lo)/(hi-lo):255;
    }
  }
  out.data.fill(255);
  let prior='';
  for(const threshold of [102,128]){
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const i=4*(y*c.width+30+x);
      out.data[i]=out.data[i+1]=out.data[i+2]=values[y*w+x]<threshold?0:255;
    }
    ctx.putImageData(out,0,0);
    const code=decode(c);
    if(!code||!valid(code)||prior&&code!==prior)return '';
    prior=code;
  }
  return prior;
}
function labelAboveBars(src,z){
  const x=Math.round(src.width*z.x),bottom=Math.round(src.height*z.y);
  const w=Math.round(src.width*z.w),h=Math.min(bottom,Math.round(w*.8));
  if(h<18||w<50)return null;
  const c=document.createElement('canvas'),scale=Math.min(4,1050/w);
  c.width=Math.round(w*scale);c.height=Math.round(h*scale);
  c.getContext('2d').drawImage(src,x,bottom-h,w,h,0,0,c.width,c.height);
  return c;
}

// Dark ink can bleed across narrow white gaps after phone compression.
// Require the same valid code from at least two thresholds.
function contrastBarcode(strip){
  const w=strip.width,h=strip.height;
  if(w<95||h<15)return "";
  const out=document.createElement('canvas');out.width=w;out.height=h;
  const g=out.getContext('2d'),pixels=strip.getContext('2d').getImageData(0,0,w,h);
  const p=pixels.data,gray=new Uint8Array(w*h);
  for(let j=0,i=0;j<gray.length;j++,i+=4)gray[j]=(p[i]+2*p[i+1]+p[i+2])/4;
  const votes=new Map();
  for(const threshold of [85,105,75,135,165]){
    for(let j=0,i=0;j<gray.length;j++,i+=4)p[i]=p[i+1]=p[i+2]=gray[j]<threshold?0:255;
    g.putImageData(pixels,0,0);
    const code=decode(out);
    if(code&&valid(code))votes.set(code,1+(votes.get(code)||0));
  }
  if(votes.size===1)for(const [code,count] of votes)if(count>=2)return code;
  return "";
}
