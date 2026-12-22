const {DatabaseSync}=require('node:sqlite');
const {render,variants,transform}=require('./engine.cjs');
const {quick,check}=require('./benchmark.cjs');
const [id,mode,variant]=process.argv.slice(2);
const db=new DatabaseSync(process.env.KL_STATE+'/quality.sqlite',{readOnly:true});
const sample=db.prepare("SELECT * FROM samples WHERE id=? AND stage='test'").get(id);
if(!sample)throw Error('No approved sample');
const data=Buffer.from(sample.image);
const c=render(data.readUInt16BE(),data.readUInt16BE(2),(g,w,h)=>{
  const d=g.createImageData(w,h);
  for(let i=4,j=0;i<data.length;i+=3,j+=4){
    d.data[j]=data[i];d.data[j+1]=data[i+1];d.data[j+2]=data[i+2];d.data[j+3]=255;
  }
  g.putImageData(d,0,0);
});
(async()=>{
  if(variant){
    if(!variants.includes(variant))throw Error('Unknown transformation');
    return process.send((await transform(c,variant)).toBuffer('image/png'));
  }
  const report={groups:{},time:0};
  report.row=await check(c,sample.code,sample.country,mode==='full'?variants:quick,report);
  process.send(report);
})().catch(()=>{process.exitCode=1});
