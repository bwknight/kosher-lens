const assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm'),path=require('path');
const {createCanvas,loadImage}=require('@napi-rs/canvas');
const ui={document:{createElement:()=>createCanvas(1,1)}};
vm.runInNewContext(fs.readFileSync('dist/shelf.js','utf8'),ui);
const dir=process.argv[2];
function overlap(a,b){
  const area=Math.max(0,Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x))*Math.max(0,Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y));
  return area/(a.w*a.h+b.w*b.h-area);
}
(async()=>{
 const rows=JSON.parse(fs.readFileSync(path.join(dir,'rows.json'))).rows.slice(8,16),totals={};
 for(const {row_idx:id,row} of rows){
  const image=await loadImage(path.join(dir,'sku'+id+'.jpg')),W=image.width,H=image.height;
  let tracks=[],previous;
  for(const [stage,dx,zoom] of [['initial',0,1],['steady',0,1],['pan',.023,1],['zoom',.023,1.13],['covered',.023,1.13]]){
    const w=W/(3*zoom),h=H/(3*zoom),x=(W-w)/2+dx*W,y=(H-h)/2;
    const c=createCanvas(640,Math.round(640*h/w)),g=c.getContext('2d');
    g.drawImage(image,x,y,w,h,0,0,c.width,c.height);
    if(stage==='covered'){g.fillStyle='#555';g.fillRect(0,0,c.width,c.height)}
    const frame=ui.trackingFrame(c);
    const motion=previous&&ui.cameraMotion(previous,frame);previous=frame;
    const truth=row.objects.bbox.map(([X,Y,A,B])=>({x:(X-x)/w,y:(Y-y)/h,w:A/w,h:B/h}));
    const inside=b=>b.x>=0&&b.y>=0&&b.x+b.w<=1&&b.y+b.h<=1;
    if(stage==='initial'){
      truth.forEach((box,i)=>{const anchor=ui.packagePatch(frame,box);if(inside(box)&&ui.textured(anchor))tracks.push({i,lock:{box,anchor,recent:anchor}})});
      continue;
    }
    const r=totals[stage]??={correct:0,wrong:0,cleared:0};
    tracks=tracks.filter(t=>inside(truth[t.i])).filter(t=>{
      t.lock=ui.followSelection(frame,t.lock,motion);
      if(!t.lock){r.cleared++;return false}
      if(overlap(t.lock.box,truth[t.i])>=.5)r.correct++;else r.wrong++;
      return true;
    });
  }
 }
 console.log(totals);
 assert(totals.steady.correct>0&&totals.pan.correct>0&&totals.zoom.correct>0);
 assert.equal(totals.covered.correct+totals.covered.wrong,0);
})().catch(e=>{console.error(e);process.exitCode=1});
