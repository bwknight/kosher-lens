// Only evaluate the bundled scanner source. Input images and labels are data.
const fs=require('node:fs'),path=require('node:path');
const {createCanvas,loadImage}=require('@napi-rs/canvas');
const root=path.resolve(__dirname,'../KosherLens/Web');
const read=name=>fs.readFileSync(path.join(root,name),'utf8');
const app=read('app.js');
function part(a,b){
  const start=app.indexOf(a),end=app.indexOf(b,start);
  if(start<0||end<0)throw Error('Update scanner harness: '+a);
  return app.slice(start,end);
}
global.window={};
const scanner=new Function('document','ZXingBrowser',[
  part('function valid(','function photo('),part('const reader =','async function toggleTorch('),
  part('function enhance(','function crop('),part('const today =','const markets ='),
  read('shelf-detect.js'),read('marks.js'),read('detect.js'),read('signals.js'),
  'return {valid,turn,decode,softEAN,enhance,photoBarcode,labelAboveBars,detectMarks,active,unconditionalItalianRecord,barcodeIds}'
].join('\n'))({createElement:()=>createCanvas(1,1)},require(path.join(root,'z.js')));
function render(w,h,draw){
  const c=createCanvas(Math.max(1,Math.round(w)),Math.max(1,Math.round(h)));
  draw(c.getContext('2d'),c.width,c.height);
  return c;
}
async function canvas(buffer){
  const img=await loadImage(buffer);
  return render(img.width,img.height,g=>g.drawImage(img,0,0));
}
function scan(original,country){
  const {width:w,height:h}=original,k=Math.min(3,1850/Math.max(w,h));
  const c=render(Math.floor(w*k),Math.floor(h*k),(g,W,H)=>g.drawImage(original,0,0,W,H));
  const {decode,turn,softEAN,enhance,photoBarcode}=scanner;
  const first=decode(c)||decode(turn(c))||decode(enhance(c))||softEAN(c)||softEAN(turn(c));
  const located=photoBarcode(original);
  return located.multiple||(first&&located.code&&located.code.padStart(14,'0')!==first.padStart(14,'0'))?'':first||located.code||'';
}
// Independent EAN-13 encoder; only the input digits come from the catalog.
function fixture(code){
  const runs=['3211','2221','2122','1411','1132','1231','1114','1312','1213','3112'];
  const parity=['000000','001011','001101','001110','010011','011001','011100','010101','010110','011010'];
  const widths='111'+[...code.slice(1,7)].map((d,i)=>parity[code[0]][i]==='1'?[...runs[d]].reverse().join(''):runs[d]).join('')+'11111'+[...code.slice(7)].map(d=>runs[d]).join('')+'111';
  return render(512,256,(g,w,h)=>{
    g.fillStyle='#faf9f3';g.fillRect(0,0,w,h);g.fillStyle='#1b2440';
    let x=66;[...widths].forEach((n,i)=>{if(!(i%2))g.fillRect(x,50,4*n,140);x+=4*n});
  });
}
const variants=['original',...[5,15,30,45,90,180,270].map(x=>'rotate '+x),
  ...[320,480,720,1080,2160,3840].map(x=>'resolution '+x),
  ...['jpeg','webp','dark','bright','shadow','defocus','motion','perspective','vertical','curve','glare','finger','sticker','clip','clutter','combined','shake'].flatMap(k=>[1,2,3,4,5].map(n=>k+' '+n)),'messaging'];
if(new Set(variants).size!==100)throw Error('Variant count');
async function transform(c,id){
  const [op,num]=id.split(' '),n=Number(num),{width:w,height:h}=c;
  if(id==='original')return c;
  if(op==='resolution'||op==='messaging'){
    const k=(n||640)/Math.max(w,h);
    const small=render(w*k,h*k,(g,W,H)=>g.drawImage(c,0,0,W,H));
    return n?small:canvas(small.toBuffer('image/webp',43));
  }
  if(op==='jpeg'||op==='webp')return canvas(c.toBuffer('image/'+op,95-16*n));
  if(op==='rotate'||op==='combined'){
    const a=(op==='rotate'?n:3*n)*Math.PI/180,s=Math.abs(Math.sin(a)),t=Math.abs(Math.cos(a));
    return render(w*t+h*s,h*t+w*s,(g,W,H)=>{
      g.fillStyle='white';g.fillRect(0,0,W,H);g.translate(W/2,H/2);g.rotate(a);
      if(op==='combined')g.filter='brightness(60%) blur('+n*.45+'px)';
      g.drawImage(c,-w/2,-h/2);
    });
  }
  if(op==='clutter')return render(w*1.5,h*1.4,(g,W,H)=>{
    for(let i=0;i<90;i++){g.fillStyle='hsl('+((i*n*37)%360)+',40%,54%)';g.fillRect(i*229%W,i*121%H,w/5,h/3)}
    g.drawImage(c,w*.25,h*.2);
  });
  return render(w,h,g=>{
    g.fillStyle='white';g.fillRect(0,0,w,h);
    if(['perspective','curve','vertical'].includes(op)){
      const vertical=op==='vertical',size=vertical?h:w;
      for(let i=0;i<size;i++){
        const v=i/size,l=1-n*.09*v;
        if(vertical)g.drawImage(c,0,i,w,1,w*(1-l)/2,i,w*l,1);
        else{
          const x=op==='curve'?Math.round(i+w*.009*n*Math.sin(v*Math.PI*2)):i;
          g.drawImage(c,x,0,1,h,i,h*(1-l)/2,1,h*l);
        }
      }
      return;
    }
    if(op==='dark'||op==='bright')g.filter='brightness('+(100+(op==='dark'?-16:25)*n)+'%)';
    if(op==='defocus')g.filter='blur('+(.6*n)+'px)';
    g.drawImage(c,0,0);
    if(op==='motion'||op==='shake')for(let i=1;i<=3*n;i++){
      g.globalAlpha=1/(i+1);g.drawImage(c,i,op==='shake'?Math.sin(i)*n:0);
    }
    if(op==='glare'||op==='shadow'){
      const grad=g.createLinearGradient(0,0,w,h*.1);
      grad.addColorStop(0,'transparent');grad.addColorStop(.5,(op==='glare'?'rgba(255,255,255,':'rgba(0,0,0,')+n*.19+')');grad.addColorStop(1,'transparent');
      g.fillStyle=grad;g.fillRect(0,0,w,h);
    }
    if(op==='clip')g.clearRect(0,0,w*(.1+.07*n),h);
    if(op==='sticker'){g.fillStyle='#f8bb34';g.fillRect(w*.43,h*.18,w*.22,h*n*.14)}
    if(op==='finger'){g.fillStyle='#ba845d';g.beginPath();g.ellipse(w*.54,h*.75,w*.04*n,h*.12*n,.5,0,Math.PI*2);g.fill()}
  });
}
module.exports={scanner,render,canvas,fixture,scan,variants,transform};
