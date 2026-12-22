const fs=require('node:fs'),path=require('node:path');
const {scanner,scan,canvas,fixture,variants,transform}=require('./engine.cjs');
const results=path.join(__dirname,'results',process.env.QA_RUN || '.');
const quick=['original','rotate 5','rotate 90','rotate 180','rotate 270','resolution 320','jpeg 3','dark 2','glare 2','clip 5','sticker 5','motion 1'];
const reference=['7290016104158','7290004127800','7290003643387','7290002564928','7290000066318','8019428000105'];
function codes(){
  const {codes}=JSON.parse(require('../server/release.cjs').build().payload);
  return [...new Set([...reference,...Object.keys(codes).sort().filter(k=>/^0[1-9]/.test(k)).map(k=>k.slice(1))])].filter(scanner.valid).slice(0,500);
}
async function check(input,expected,country,variantsToTest,report,onFailure){
  const start=performance.now();
  const row={expected,country,correct:0,wrong:0,missed:0,rescans:0,total:0,failures:[]};
  for(const name of variantsToTest){
    await new Promise(resolve=>setImmediate(resolve));
    if(global.gc && row.total%3===0)global.gc();
    const image=await transform(input,name);
    const before=performance.now(),actual=scan(image,country);
    const ms=Math.round(performance.now()-before);
    const group=name.split(' ')[0];
    const bucket=report.groups[group]??={total:0,correct:0,wrong:0,rescans:0};
    row.total++;bucket.total++;report.time+=ms;
    if(actual===expected){row.correct++;bucket.correct++;continue}
    const reason=actual?'Wrong barcode':/^(clip|sticker|finger) /.test(name)?'Safe rescan':'Missed barcode';
    if(actual){row.wrong++;bucket.wrong++}
    else if(reason==='Safe rescan'){row.rescans++;bucket.rescans++}
    else row.missed++;
    const failure={name,expected,actual,reason,ms};
    row.failures.push(failure);
    if(onFailure)onFailure(failure,image);
  }
  row.elapsed=Math.round(performance.now()-start);
  return row;
}
async function main(){
  const full=process.argv.includes('--full'),nightly=process.argv.includes('--nightly'),privateOnly=process.argv.includes('--private');
  fs.mkdirSync(results,{recursive:true});
  const pool=codes(),size=Number(process.env.QA_SHARDS||1),shard=Number(process.env.QA_SHARD||0);
  if(pool.length!==500||![size,shard].every(Number.isInteger)||shard<0||shard>=size||size>500)throw Error('Invalid benchmark configuration');
  const mode=privateOnly?'private':full?'full':nightly?'nightly':'quick';
  const report={mode,shard,size,at:new Date().toISOString(),groups:{},time:0,rows:[],blockers:[]};
  const chosen=full?pool:nightly?[...reference,...pool.slice(6,16)]:reference;
  let cases=chosen.map(code=>({code,country:code.startsWith('729')?'IL':'IT'}));
  if(privateOnly){
    const folder=path.resolve(process.env.QA_PRIVATE||path.join(__dirname,'private'));
    cases=fs.readdirSync(folder).filter(f=>/\.(webp|png|jpg|jpeg)$/i.test(f)).sort().map(file=>{
      const match=/^(?:([A-Z]{2})-)?(\d{8}|\d{12,14})(?:-[\w-]+)?\./.exec(file);
      if(!match||!scanner.valid(match[2]))throw Error('Expected COUNTRY-GTIN-view.ext or GTIN.ext');
      return {file:path.join(folder,file),code:match[2],country:match[1]||'IL'};
    });
  }
  const set=full||nightly?variants:quick;
  for(const [i,{file,code,country}] of cases.entries()){
    if(i%size!==shard)continue;
    const src=file?await canvas(fs.readFileSync(file)):fixture(code);
    const row=await check(src,code,country,set,report,(f,image)=>{
      if(file||process.env.QA_SAVE_IMAGES==='1'){
        const dir=path.join(results,mode+'-'+shard,String(i));
        fs.mkdirSync(dir,{recursive:true});
        fs.writeFileSync(path.join(dir,'original.png'),src.toBuffer('image/png'));
        fs.writeFileSync(path.join(dir,f.name+'.png'),image.toBuffer('image/png'));
      }
    });
    if(row.wrong||row.failures.some(x=>x.name==='original'))report.blockers.push(code);
    report.rows.push(row);
    console.log(mode,i,code,row.correct+'/'+row.total,'wrong',row.wrong,'rescan',row.rescans);
  }
  if(!report.rows.length)throw Error('No benchmark cases');
  const sum=k=>report.rows.reduce((s,r)=>s+r[k],0);
  const total=sum('total');
  report.summary={total,correct:sum('correct'),wrong:sum('wrong'),rescans:sum('rescans'),ms:Math.round(report.time/total)};
  if(mode==='private'&&full){
    const minimum={'7290004127800':44,'7290016104158':23};
    for(const row of report.rows)if(row.correct<(minimum[row.expected]||0))report.blockers.push('Private regression '+row.expected);
  }
  if(mode==='quick'&&size===1){
    const baseline=require('./baseline.json');
    for(const [key,min] of Object.entries(baseline)){
      const b=report.groups[key];
      if(!b||b.correct<min)report.blockers.push(key+' below baseline '+min);
    }
  }
  fs.writeFileSync(path.join(results,mode+'-'+shard+'.json'),JSON.stringify(report,null,2));
  console.log(report.summary,report.blockers);
  if(report.blockers.length)process.exitCode=1;
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1});
module.exports={check,quick};
