// At most one local OCR job in flight. No shelf pixels, templates or
// OCR text leave the device. Losing a track discards its observations.
function addShelfObservation(state,reading){
  state.frames=(state.frames||0)+1;
  const text=String(reading.text||'').slice(0,2500);
  const marks=reading.marks||[];
  const codes=photoCodes(text,reading.code||'');
  state.text=[state.text,text].filter(Boolean).join('\n').slice(-5000);
  if(codes.length>1||certificationWarning(state.text))state.warning='Check the label and barcode';
  if(codes.length){
    const key=codes[0].padStart(14,'0');
    if(state.key&&state.key!==key)state.warning='Different barcodes · Rescan';
    state.key=key;
  }
  if(marks.length)state.marks=marks;
  const match=labelMatch({fromPhoto:true,n:reading.code,q:reading.name,text,marks,warning:state.warning});
  if(match){
    if(state.designation&&state.designation!==match.designation)state.warning='Conflicting labels';
    state.designation=match.designation;
    state.seals=(state.seals||0)+1;
  }
  state.confirmed=!!(!state.warning&&state.seals>=2&&labelMatch({
    fromPhoto:true,n:reading.code,q:reading.name,text:state.text,marks:state.marks
  }));
  return state;
}
function createShelfReader(country,isCurrent){
  let worker,busy=false,stopped=false,failed=false,last=0;
  const pending=new Set();
  function close(){
    stopped=true;
    for(const state of pending)state.busy=false;
    pending.clear();
    worker?.terminate();worker=null;
  }
  async function read(track,locate){
    if(stopped||failed||busy||!track||typeof Tesseract==='undefined'||Date.now()-last<900)return;
    const state=track.observations;
    if(!state||state.frames>=2||state.warning)return;
    last=Date.now();busy=state.busy=true;pending.add(state);
    const current=()=>!stopped&&isCurrent()&&locate()?.observations===state;
    const image=track.image;
    try{
      if(!worker){
        const lang=({IL:'heb',IT:'ita',CO:'spa',AR:'spa',AL:'sqi',AT:'deu',CH:'deu',FR:'fra',NL:'nld',CA:'fra'})[country];
        const created=await Tesseract.createWorker(lang?[lang,'eng']:'eng',1,{
          workerPath:location.origin+'/worker.min.js',corePath:location.origin+'/tesseract-core-lstm.wasm.js',
          langPath:location.origin,workerBlobURL:false});
        if(stopped||!isCurrent()){created.terminate();return}
        worker=created;
        await worker.setParameters({tessedit_pageseg_mode:'11'});
      }
      if(!current())return;
      const marks=safeDetect(image);
      const {data}=await worker.recognize(image);
      if(!current())return;
      addShelfObservation(state,{code:track.code,name:track.name,marks,text:data.text});
    }catch{failed=true;worker?.terminate();worker=null}
    finally{pending.delete(state);busy=state.busy=false}
  }
  return {read,close};
}
function shelfObservation(track){
  const state=track.observations||{};
  const different=state.key&&track.code&&state.key!==track.code.padStart(14,'0');
  return {fromPhoto:true,marks:state.marks||[],text:state.text||'',
    warning:different?'Different barcodes · Rescan':state.warning,confirmed:state.confirmed};
}
