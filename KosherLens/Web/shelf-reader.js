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
  // Never promote a single OCR guess or mix two products' evidence.
  const printed=photoCodes(text);
  if(printed.length===1&&printed[0].length>=12){
    if(state.printed&&state.printed.padStart(14,'0')===printed[0].padStart(14,'0'))state.repeatedCode=printed[0];
    state.printed=printed[0];
  }
  for(const mark of marks){
    const prior=(state.marks??=[]).find(x=>x.name===mark.name&&x.designation===mark.designation);
    if(prior)prior.score=Math.max(prior.score,mark.score);
    else state.marks.push({...mark});
  }
  if(market==='IL'&&typeof jarText==='function'&&jarText(text).exact)
    state.jarReads=(state.jarReads||0)+1;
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
function observedProduct(track,obs){
  if(track.code)return track.code;
  if(obs.warning)return '';
  const state=track.observations;
  // A stable track may show printed digits across frames even if glare hides the bars.
  if(state.repeatedCode)return state.repeatedCode;
  if(market==='IL'&&state.jarReads>=2&&jarText(obs.text).exact){
    const jar=peanutJar();
    if((!state.key||state.key===jar.code.padStart(14,'0'))&&obs.marks.length===1&&
       obs.marks[0].name===jar.seal&&obs.marks[0].score>=.85)return jar.code;
  }
  return '';
}
function shelfObservation(track){
  const state=track.observations||{};
  const different=state.key&&track.code&&state.key!==track.code.padStart(14,'0');
  return {fromPhoto:true,marks:state.marks||[],text:state.text||'',
    warning:different?'Different barcodes · Rescan':state.warning,confirmed:state.confirmed};
}
