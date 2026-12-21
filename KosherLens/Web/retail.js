let retailThread=null,retailJob=null;
function retailStop(){
  retailThread?.terminate();
  retailThread=null;
  retailJob?.([]);
}
async function retailDetect(canvas){
  const node=typeof module!=='undefined'&&module.exports;
  try{
    const c=node?require('@napi-rs/canvas').createCanvas(640,640):document.createElement('canvas');
    c.width=c.height=640;
    const scale=640/Math.max(canvas.width,canvas.height);
    const w=Math.max(1,Math.round(canvas.width*scale)),h=Math.max(1,Math.round(canvas.height*scale));
    const x=Math.floor((640-w)/2),y=Math.floor((640-h)/2),g=c.getContext('2d');
    g.fillStyle='#727272';g.fillRect(0,0,640,640);g.drawImage(canvas,x,y,w,h);
    const rgba=g.getImageData(0,0,640,640).data;
    const input={rgba,x,y,w,h};
    if(node)return require('./retail/detect.js')(input);
    if(retailJob)retailStop();
    const t=retailThread??=new Worker('retail/detect.js');
    return await new Promise(resolve=>{
      const timer=setTimeout(retailStop,35000);
      retailJob=result=>{clearTimeout(timer);retailJob=null;resolve(result)};
      t.onerror=()=>{if(t===retailThread)retailStop()};
      t.onmessage=e=>{
        if(t!==retailThread)return;
        if(!Array.isArray(e.data))retailStop();
        else retailJob(e.data);
      };
      t.postMessage(input,[rgba.buffer]);
    });
  }catch(err){retailStop();console.warn('Shelf detector unavailable',err);return []}
}
if(typeof module!=='undefined'&&module.exports)module.exports=retailDetect;
