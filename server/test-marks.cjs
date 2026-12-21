// Supply the same source renders as train-marks.py, plus Kosher Australia
// Pesach Guide 2026 p.13 rendered at 4080px and a negative product photo.
const fs=require('fs'),assert=require('node:assert/strict'),{createCanvas,loadImage}=require('@napi-rs/canvas');
const document={createElement:()=>createCanvas(1,1)};
eval(fs.readFileSync('dist/marks.js','utf8')+fs.readFileSync('dist/detect.js','utf8')+';globalThis.detect=detectMarks');
(async()=>{
 const imgs=await Promise.all(process.argv.slice(2).map(x=>loadImage(x)));
 for(const [f,x,y,w,h,name] of [
 [0,116,455,45,43,'OU'],[0,115,537,45,44,'OK'],[0,369,121,42,38,'Star-K'],
 [0,364,254,45,32,'Badatz Beit Yosef'],[0,365,455,79,41,'Badatz Yerushalayim'],[1,82,196,58,51,'Kof-K'],
 [2,432,216.9,16,13.6,'OU'],[2,432,174.7,16,13.2,'OK'],[2,432,202.5,16,13.8,'Star-K'],[2,432,160.6,16,13.3,'Kof-K']]){
   for(const suffix of ['D','PAREVE','P']){
     const c=createCanvas(500,220),g=c.getContext('2d');
     g.fillStyle='white';g.fillRect(0,0,500,220);g.drawImage(imgs[f],x*6,y*6,w*6,h*6,50,50,w/h*86,86);
     g.fillStyle='black';g.font='bold '+(suffix==='D'?56:32)+'px DejaVu Sans';g.fillText(suffix,50+w/h*86+2,112);
     const result=detect(c)[0];
     assert.equal(result?.name,name);
     if(suffix==='P')assert.equal(result.designation,'');
     else assert.equal(result.designation,suffix==='D'?'D':'Pareve');
   }
 }
 assert.equal(detect(imgs[3]).length,0);
 console.log('Reference symbols, independent guide and negative image passed');
})().catch(e=>{console.error(e);process.exitCode=1})
