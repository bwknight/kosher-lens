// Private incident regression, requires tesseract locally. No image or OCR text is logged.
const assert=require('node:assert/strict'),os=require('node:os'),fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),z=require('node:zlib');
const {canvas,scanner,scan}=require('./engine.cjs');
(async()=>{
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'kl-ocr-'));
  try{
    const dir=process.env.QA_PRIVATE||path.join(__dirname,'private');
    for(const code of ['7290016104158','7290004127800']){
      const input=await canvas(fs.readFileSync(path.join(dir,code+'.webp')));
      assert.equal(scan(input,'IL'),code);
      if(code==='7290016104158'){
        const {zone}=scanner.photoBarcode(input);
        const crop=scanner.labelAboveBars(input,zone);
        fs.writeFileSync(path.join(tmp,'heb.traineddata'),z.gunzipSync(fs.readFileSync(path.join(__dirname,'../KosherLens/Web/heb.traineddata.gz'))));
        const raw=cp.execFileSync('tesseract',['stdin','stdout','--tessdata-dir',tmp,'-l','heb','--psm','6'],{input:crop.toBuffer('image/png'),timeout:30000,env:{...process.env,OMP_THREAD_LIMIT:'1'}});
        assert(raw.toString().includes('כשר לפסח'),'Expected Hebrew Passover wording');
      }
    }
    console.log('Two private original photos and exact Hebrew wording passed');
  }finally{fs.rmSync(tmp,{force:true,recursive:true})}
})().catch(e=>{console.error(e);process.exitCode=1});
