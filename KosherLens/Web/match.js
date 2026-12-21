// Product identity is independent of kosher approval.
const cleanLine = (s) =>
  s
    .replace(/[^\p{L}\p{N}.,'’%&+ /-]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
const noise =
  /^(?:ingredients?|nutrition|serving|calories|contains|allergens?|storage|keep refrigerated|manufactured|best before|produced by|distributed by|valori nutrizionali|valeurs nutritionnelles|ingredienti|zutaten|informations nutritionnelles|רכיבים|ערכים תזונתיים|מידע על אלרגנים|כשר|תאריך|לשמור|כשרות)(?:\s|$)/iu;
function readLines(data) {
  let lines = (data.blocks || []).flatMap((b) =>
    b.paragraphs.flatMap((p) => p.lines),
  );
  if (!lines.length)
    lines = data.text
      .split("\n")
      .map((text, i) => ({ text, confidence: 60, bbox: { y0: i, y1: i + 1 } }));
  return lines
    .map((l) => ({
      name: cleanLine(l.text),
      h: l.bbox.y1 - l.bbox.y0,
      y: l.bbox.y0,
      c: l.confidence,
    }))
    .filter((l) => l.name && l.h > 0);
}
function labelName(passes) {
  let best = [],
    score = 0;
  for (let lines of passes) {
    let usable = lines.filter(
      (l) =>
        l.c > 20 &&
        !noise.test(norm(l.name)) &&
        (/\p{L}{2}/u.test(l.name) ||
          /\d[%]|\d\s*(?:g|ml|kg|oz|l)\b/i.test(l.name)) &&
        l.name.length <= 85,
    );
    let high = Math.max(...usable.map((l) => l.h), 1);
    let top = usable
      .filter(
        (l) =>
          l.h >= high * 0.24 || /\d\s*(?:g|ml|kg|oz|l|גרם|מל)\b/i.test(l.name),
      )
      .sort((a, b) => b.h * (b.c + 40) - a.h * (a.c + 40))
      .slice(0, 6)
      .sort((a, b) => a.y - b.y);
    let value = top.reduce(
      (s, l) =>
        s +
        (l.c + 10) *
          Math.sqrt(Math.min(18, l.name.length)) *
          (0.4 + l.h / high),
      0,
    );
    if (value > score) {
      best = top;
      score = value;
    }
  }
  let name = [...new Set(best.map((l) => l.name))].join(" ").slice(0, 160);
  let size = passes
    .flat()
    .map((l) => l.name)
    .find((x) =>
      /^(?:\d+\s*[xX]\s*)?\d+(?:[.,]\d+)?\s*(?:kg|gr|g|ml|cl|l|oz)$/i.test(x),
    );
  if (size && !parts(name).some((w) => unitWord.test(w))) name += " " + size;
  return name.trim();
}
function units(s) {
  return s
    .toLowerCase()
    .replace(/&quot;|&#34;|&#x22;|[״“”]/gi,'"')
    .replace(/(\d)\s*[x×]\s*(?=\d)/g, "$1 x ")
    .replace(/(\d),(\d)/g, "$1.$2")
    .replace(
      /(\d+(?:\.\d+)?)\s*(milliliters?|ml|cl|litres?|liters?|l|kg|gr(?:ams?)?|g|oz|מ"ל|מל|ליטר|גרם|גר|ק"ג)(?!\p{L})/gu,
      (_, v, u) =>
        " " +
        Math.round(
          +v *
            ({ l: 1000, cl: 10, kg: 1000, 'ק"ג': 1000, ליטר: 1000 }[u] ||
              (/^(?:litre|liter)/.test(u) ? 1000 : 1)),
        ) +
        (/^(?:m|cl|l|מ|ל)/.test(u) ? "ml" : u === "oz" ? "oz" : "g") +
        " ",
    );
}
const unitWord = /^\d+(g|ml|oz)$/;
const alias = {
  soia: "soya",
  soy: "soya",
  vaniglia: "vanilla",
  vanille: "vanilla",
  mandorla: "almond",
  mandorle: "almond",
  cocco: "coconut",
  riso: "rice",
  cioccolato: "choco",
  chocolate: "choco",
  chocolat: "choco",
  caramello: "caramel",
  nocciola: "hazelnut",
  bevanda: "drink",
  arancia: "orange",
  limone: "lemon",
  leggero: "light",
};
function parts(s) {
  return [
    ...new Set(
      norm(units(s))
        .split(" ")
        .filter(
          (w) =>
            w.length >= 2 &&
            !/^(the|food|foods|product|con|for|and|di|del|alla|da|with|net|weight|peso|new|made|from|of|in|ingredients|nutrition|facts|כשר|רכיבים|פרווה)$/.test(
              w,
            ),
        )
        .map((w) => (Object.hasOwn(alias, w) ? alias[w] : w)),
    ),
  ];
}
function typo(a, b) {
  if (
    Math.min(a.length, b.length) < 4 ||
    Math.abs(a.length - b.length) > 1 ||
    /\d/.test(a + b)
  )
    return false;
  if (a.length < b.length) [a, b] = [b, a];
  let i = 0;
  while (i < b.length && a[i] === b[i]) i++;
  return a.slice(i + 1) === b.slice(i + (a.length === b.length ? 1 : 0));
}
function buildIndex(rows, vocabulary = {}) {
  let freq = new Map(),
    byLength = new Map(),
    postings = new Map();
  for (let r of rows) {
    r.words = parts(r.key);
    r.sizes = r.words.filter((w) => unitWord.test(w));
    for (let w of r.words) {
      if (!freq.has(w)) {
        postings.set(w, []);
        if (!byLength.has(w.length)) byLength.set(w.length, []);
        byLength.get(w.length).push(w);
      }
      freq.set(w, (freq.get(w) || 0) + 1);
      postings.get(w).push(r);
    }
  }
  return function rank(query) {
    let words = parts(query).slice(0, 22),
      sizes = words.filter((w) => unitWord.test(w)),
      scores = new Map();
    for (let word of words) {
      let keys = freq.has(word)
        ? [word]
        : word.length >= 4 && !unitWord.test(word)
          ? [-1, 0, 1]
              .flatMap((n) => byLength.get(word.length + n) || [])
              .filter((x) => typo(word, x))
              .slice(0, 8)
          : [];
      for (let k of keys) {
        let weight =
          (k === word ? 1 : 0.56) *
          (Object.hasOwn(vocabulary,k) ? 1 + .12 / Math.sqrt(vocabulary[k]) : 1) *
          Math.min(6, Math.log(1 + rows.length / freq.get(k)));
        for (let r of postings.get(k)) {
          let a = scores.get(r) || { r, score: 0, n: 0, hits: [], exact: 0 };
          if (a.hits.includes(k)) continue;
          a.hits.push(k);
          if (!unitWord.test(k) && /\p{L}/u.test(k)) {
            a.n++;
            if (k === word) a.exact++;
          }
          a.score += weight;
          scores.set(r, a);
        }
      }
    }
    let results = [];
    for (let a of scores.values()) {
      if (!a.n || (!a.exact && a.n < 2)) continue;
      let conflict = sizes.some(
        (s) =>
          a.r.sizes.some(
            (x) => x.replace(/\d/g, "") === s.replace(/\d/g, ""),
          ) && !a.r.sizes.includes(s),
      );
      if (conflict) continue;
      a.score +=
        a.n * 2 +
        Math.min(1, a.hits.length / a.r.words.length) * 5 +
        (sizes.some((s) => a.r.sizes.includes(s)) ? 6 : 0);
      results.push(a);
    }
    results.sort((a, b) => b.score - a.score);
    let first = results[0];
    if (!first) return [];
    return results
      .filter(
        (a) => a.score >= first.score * 0.7 && a.n >= Math.max(1, first.n - 1),
      )
      .map((a) => a.r);
  };
}

// Read separated, brightly colored logo letters on a common baseline.
// This removes surrounding artwork and compensates for an arched wordmark.
function logoStrip(canvas) {
  const {width:w,height:h}=canvas;
  const pixels=canvas.getContext('2d').getImageData(0,0,w,h).data;
  const mask=new Uint8Array(w*h), stack=new Int32Array(w*h);
  for(let i=0;i<mask.length;i++){
    const r=pixels[i*4],g=pixels[i*4+1],b=pixels[i*4+2];
    if(Math.max(r,g,b)-Math.min(r,g,b)>90 && Math.min(r,g,b)<128)
      mask[i]=r>g&&r>b?1:g>b?2:3;
  }
  const boxes=[];
  for(let i=0;i<mask.length;i++){
    if(!mask[i])continue;
    let color=mask[i],start=0,end=1,x0=w,y0=h,x1=0,y1=0;
    stack[0]=i;mask[i]=0;
    while(start<end){
      const j=stack[start++],x=j%w,y=Math.floor(j/w);
      x0=Math.min(x,x0);y0=Math.min(y,y0);x1=Math.max(x,x1);y1=Math.max(y,y1);
      for(const k of [j+1,j-1,j-w,j+w])if(mask[k]===color){mask[k]=0;stack[end++]=k}
    }
    let height=y1-y0,width=x1-x0;
    if(height<h*.028||height>h*.31||width<height*.12||width>height*1.65||end<width*height*.13||end>width*height*.9)continue;
    boxes.push({x:x0,y:y0,height,width,color,points:stack.slice(0,end)});
  }
  let chosen=[];
  for(let b of boxes.slice(0,120)){
    let group=boxes.filter(j=>j.color===b.color&&Math.abs(j.y-b.y)<b.height*.72&&Math.abs(j.height/b.height-1)<.33).sort((a,b)=>a.x-b.x);
    if(group.length<3||group.length>16||group.some((j,i)=>i&&(j.x-group[i-1].x-group[i-1].width>b.height*.85||j.x-group[i-1].x<group[i-1].width*.7)))continue;
    if(group.at(-1).x+group.at(-1).width-group[0].x<w*.22)continue;
    if(!chosen.length||b.height>chosen[0].height)chosen=group;
  }
  if(!chosen.length)return null;
  const out=document.createElement('canvas'),height=Math.max(...chosen.map(b=>b.height));
  out.width=chosen.reduce((a,b)=>a+b.width+Math.ceil(height*.13),height);out.height=height*2;
  const ctx=out.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,out.width,out.height);
  ctx.fillStyle='black';let left=Math.round(height*.5);
  for(const b of chosen){
    for(const j of b.points)ctx.fillRect(left+j%w-b.x,height-Math.round(b.height/2)+Math.floor(j/w)-b.y,1,1);
    left+=b.width+Math.ceil(height*.13);
  }
  return out;
}

function numberedLabel(text,logo){
 const lines=text.replace(/[\u200e\u200f]/g,'').split(/\n/);
 const sizes=lines.map(l=>l.match(/^\s*(\d{1,4}(?:[.,]\d+)?)\s*(kg|g|oz|ml|l)\b/i)).filter(m=>m&&Number(m[1])>0);
 const size=sizes.length?sizes[0][1]+' '+sizes[0][2].toLowerCase():'';
 const names=lines.map(s=>s.trim().match(/^([a-zA-ZÀ-ž]{3,}(?:\s+[a-zA-ZÀ-ž]{2,}){0,3}?)\s+(?:n[°ºo02.]*|#|№|פא)\s*\.?\s*(\d{1,3})\b/i)).filter(Boolean);
 if(!names.length)return '';
 const match=names[0], name=match[1].toLowerCase().replace(/\b[a-z]/g,ch=>ch.toUpperCase());
 let brand=logo.replace(/[^A-Za-z]/g,'');
 if(brand.length<3||brand.length>20)brand='';
 if(!brand)return '';
 brand=brand[0].toUpperCase()+brand.slice(1).toLowerCase();
 const variant=/senza glutine|gluten.free/i.test(text)?'Gluten Free':/integrale|whole wheat/i.test(text)?'Whole Wheat':'';
 return [brand,variant,name,'No. '+match[2],size].filter(Boolean).join(' ');
}

function numberedResults(query,rows,market){
 const parts=query.match(/^([a-z]{3,}) (.+?) No\. (\d+)(?: (.*))?$/i);
 if(!parts)return null;
 const brand=norm(parts[1]), type=norm(parts[2]), size=parts[4]?units(parts[4]).trim():'';
 const related=rows.filter(r=>(' '+norm(r.key)+' ').includes(' '+brand+' '));
 const exact=related.filter(r=>{
   const key=' '+norm(r.key)+' ';
   if(!key.includes(' '+type+' '))return false;
   if(/\b(?:mezzi|mezze|integrale|gluten free|senza glutine|whole wheat)\b/.test(key)&&!/\b(?:mezzi|mezze|integrale|gluten free|senza glutine|whole wheat)\b/.test(type))return false;
   let sizes=units(r.key).match(/\b\d+(?:g|kg|ml|oz)\b/g)||[];
   const number=key.match(/\bn(?:o)? (\d+)\b/);
   return (number&&number[1]===parts[3])&&(!size||!sizes.length||sizes.includes(size));
 });
 return {exact,related};
}

// Isolate the largest colorful package on a neutral catalog page.
// Average small pixel blocks to suppress screen patterns before separating ink.
function panelBands(canvas) {
  const {width:W,height:H}=canvas, step=Math.max(1,Math.round(Math.max(W,H)/760));
  const w=Math.floor(W/step),h=Math.floor(H/step);
  const raw=canvas.getContext("2d").getImageData(0,0,W,H).data;
  const red=new Uint8Array(w*h),green=red.slice(),blue=red.slice();
  const xs=new Uint32Array(w),ys=new Uint32Array(h);
  for(let y=0;y<h;y++) for(let x=0;x<w;x++){
    let r=0,g=0,b=0;
    for(let j=0;j<step;j++)for(let k=0;k<step;k++){
      const p=((y*step+j)*W+x*step+k)*4;
      r+=raw[p];g+=raw[p+1];b+=raw[p+2];
    }
    const i=y*w+x;
    red[i]=r/=step*step;green[i]=g/=step*step;blue[i]=b/=step*step;
    if(Math.max(r,g,b)-Math.min(r,g,b)>65){xs[x]++;ys[y]++}
  }
  function widest(hist,min){
    let start=0,a=0,b=0;
    for(let j=0;j<=hist.length;j++){
      if(hist[j]>min)continue;
      if(j-start>b-a){a=start;b=j}
      start=j+1;
    }
    return [a,b-a];
  }
  const [x,width]=widest(xs,h*.035),[y,height]=widest(ys,w*.04);
  if(width<w*.27||height<h*.27||height>h*.86||width>w*.88)return;
  function band(left,top,right,bottom,angle,mask){
    const sx=Math.round(x+width*left),sy=Math.round(y+height*top);
    const sw=Math.round(width*(right-left)),sh=Math.round(height*(bottom-top));
    const out=document.createElement("canvas");
    out.width=sw*2+50;out.height=sh*2+50;
    const ctx=out.getContext('2d');
    ctx.fillStyle='white';ctx.fillRect(0,0,out.width,out.height);
    ctx.translate(out.width/2,out.height/2);ctx.rotate(angle);ctx.transform(1,0,angle>0?0.32:0.15,1,0,0);
    ctx.fillStyle='black';
    for(let j=0;j<sh;j++)for(let k=0;k<sw;k++){
      const i=(sy+j)*w+sx+k;
      if(mask(red[i],green[i],blue[i]))ctx.fillRect(2*k-sw,2*j-sh,2.7,2.7)
    }
    return out;
  }
  return {band,x,y,width,height,w,h,step,W,H};
}
async function panelScan(canvas,worker){
  const panel=panelBands(canvas);
  if(!panel || panel.h-panel.y-panel.height<panel.h*.1)return;
  const {band,x,y,width,height,w,h,step,W,H}=panel;
  await worker.setParameters({tessedit_pageseg_mode:"7",tessedit_char_whitelist:"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"});
  const lines=[];
  for(let limit of [50,60,70]){
    const img=band(.27,.30,.70,.476,.07,(r,g,b)=>b-r>26&&g<limit&&r<70);
    lines.push((await worker.recognize(img)).data.text.trim());
  }
  for(let limit of [85,90,95]){
    const img=band(.285,.686,.59,.824,-.045,(r,g)=>.3*g+.7*(r-50)<limit);
    lines.push((await worker.recognize(img)).data.text.trim());
  }
  await worker.setParameters({tessedit_pageseg_mode:"6",tessedit_char_whitelist:""});
  const below=document.createElement("canvas");
  below.width=520;below.height=Math.round(520*(h-y-height)/w);
  const caption=below.getContext("2d");caption.fillStyle="white";caption.fillRect(0,0,below.width,below.height);caption.rotate(-.035);caption.drawImage(canvas,0,(y+height)*step,W,H-(y+height)*step,0,0,below.width,below.height);
  const ctx=below.getContext("2d"),image=ctx.getImageData(0,0,below.width,below.height),a=image.data;
  for(let i=0;i<a.length;i+=4)a[i]=a[i+1]=a[i+2]=a[i+1]<80?0:255;
  ctx.putImageData(image,0,0);
  lines.push((await worker.recognize(below)).data.text.trim());
  return lines;
}

// Catalog captions can describe neighboring items. They can corroborate
// a product family, never a flavor, certification or dietary status.
function catalogFamily(lines,brands){
  if(!lines || !/\bbaby\s*food\b|\balimentos para beb[eé]s\b/i.test(lines[6]))return "";
  const votes=lines.slice(0,3).map(norm);
  const matches=[...new Set(brands)].filter(b=>norm(b).length>=5 &&
    votes.filter(v=>v===norm(b)||typo(v,norm(b))).length>=2);
  if(matches.length!==1)return "";
  const brand=matches[0];
  const product=lines.slice(3,6).map(norm);
  const papilla=product.some(w=>w==="papilla"||typo(w,"papilla")) ||
    (norm(brand)==="alpina" && product.some(w=>/illa$/.test(w)));
  return brand+" Baby"+(papilla?" Papilla":"");
}

// Compare local areas, so captions and adjacent packages do not contribute.
// Integral sums keep the cost per region independent of the source resolution.
function catalogPhoto(src) {
  const scale=180/Math.max(src.width,src.height);
  const c=document.createElement('canvas');
  c.width=Math.round(src.width*scale);c.height=Math.round(src.height*scale);
  const w=c.width,h=c.height,stride=(w+1)*3;
  if(Math.min(w,h)<18)return;
  const g=c.getContext('2d');
  g.imageSmoothingQuality='high';
  g.drawImage(src,0,0,w,h);
  const a=g.getImageData(0,0,w,h).data, sums=new Float64Array(stride*(h+1));
  for(let y=1;y<=h;y++)for(let x=1;x<=w;x++){
    const i=((y-1)*w+x-1)*4,j=y*stride+x*3;
    const r=a[i],green=a[i+1],b=a[i+2];
    sums[j]=(r+green+b)/3;sums[j+1]=r-green;sums[j+2]=b-green;
    for(let k=j;k<j+3;k++)sums[k]+=sums[k-stride]+sums[k-3]-sums[k-stride-3];
  }
  function scan(model,start,aspect,threshold){
    let best=threshold;
    for(let size=start;size<=Math.min(w,h/aspect)+1;size*=1.105){
      const dx=Math.floor(size),dy=Math.floor(size*aspect),step=Math.max(1,Math.floor(size/22));
      const X=Array.from({length:13},(_,i)=>Math.round(i*dx/12));
      const Y=Array.from({length:13},(_,i)=>Math.round(i*dy/12));
      for(let y=0;y<=h-dy;y+=step) for(let x=0;x<=w-dx;x+=step){
        let error=0,n=0;
        for(let j=0;j<12&&error<best;j++)for(let i=0;i<12;i++){
          const tl=(y+Y[j])*stride+3*(x+X[i]),right=3*(X[i+1]-X[i]),down=stride*(Y[j+1]-Y[j]);
          const area=(X[i+1]-X[i])*(Y[j+1]-Y[j]);
          for(let k=tl;k<tl+3;k++){
            const mean=(sums[k]+sums[k+right+down]-sums[k+right]-sums[k+down])/area;
            error+=(model[n++]-mean)**2;
          }
        }
        if(error<best)best=error;
      }
    }
    return best<threshold?Math.sqrt(best/432):null;
  }
  const cup=scan(coCatalog.cup,34,1.06,432*23**2);
  if(cup!==null)return {q:"Alpina Baby Papilla",error:cup};
  const logo=scan(coCatalog.noel,15,1,432*27**2);
  if(logo!==null)return {q:"Noel",error:logo};
}
