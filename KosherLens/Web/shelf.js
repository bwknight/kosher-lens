let shelfSession=null;
function endShelf(){
  stopShelfWorker();
  if(typeof retailStop==='function')retailStop();
  shelfSession=null;
  dlg.classList.remove('wideShelf');
}
function startShelf(){
  if(!market)return;
  endShelf();
  show("Scan a shelf",'<p class="note">'+esc(area().mode)+' · '+(market==='IT'?'Green requires an eligible exact listing or your confirmation.':'Package names are suggestions. Verify against the selected source.')+'</p><p>Frame a few products straight on. Leave space between packages and keep price tags out of view.</p>'+
    button('Live shelf view','liveShelf()','primary')+button('Take a shelf photo',"pick('shelfCamera')")+
    button('Choose shelf photo',"pick('shelfFile')")+
    button('Test camera speed','cameraDiagnostics()')+
    button('My package photos &amp; barcodes','photoLibrary()')+
    '<small>The first package scan downloads a 33 MB detector. Camera frames are processed on this device. '+link('retail/NOTICE.txt','Detector credits and source')+'</small>'+
    button('Try four sample barcodes','freezeShelf(sampleShelfCanvas(),true)')+
    '<p class="note">Live suggestions are tentative. Freeze for a closer check. Only an exact barcode can identify an item as matched. Check each package before relying on a listing.</p>');
}
async function loadShelf(input){
  const file=input.files[0];input.value='';
  if(!file)return;
  endShelf();show("Reading shelf…","<p>Preparing photo on this device…</p>");
  const t=run,url=URL.createObjectURL(file);
  try{
    const img=new Image();img.src=url;await img.decode();
    if(t===run)freezeShelf(img);
  }catch{if(t===run)show("Photo unavailable",button("Try another photo","startShelf()"))}
  finally{URL.revokeObjectURL(url)}
}
function shelfCanvas(img,limit){
  const w=img.videoWidth||img.naturalWidth||img.width,h=img.videoHeight||img.naturalHeight||img.height;
  const k=Math.min(1,limit/Math.max(w,h)),c=document.createElement('canvas');
  c.width=Math.round(w*k);c.height=Math.round(h*k);c.getContext('2d').drawImage(img,0,0,c.width,c.height);
  return c;
}
function tileStyle(b){
  return 'left:'+b.x*100+'%;top:'+b.y*100+'%;width:'+b.w*100+'%;height:'+b.h*100+'%;';
}
// A compact colour image supports camera-space searches without repeated canvas reads.
function trackingFrame(src){
  const c=shelfCanvas(src,360);
  return c.getContext('2d').getImageData(0,0,c.width,c.height);
}
function packagePatch(frame,b){
  const out=new Uint8Array(192);
  for(let j=0,n=0;j<8;j++)for(let i=0;i<8;i++){
    const x=Math.min(frame.width-1,Math.max(0,Math.floor((b.x+(i+.5)*b.w/8)*frame.width)));
    const y=Math.min(frame.height-1,Math.max(0,Math.floor((b.y+(j+.5)*b.h/8)*frame.height)));
    const k=(y*frame.width+x)*4;
    for(let ch=0;ch<3;ch++)out[n++]=frame.data[k+ch];
  }
  return out;
}
function patchError(a,b){
  let d=0;for(let i=0;i<a.length;i++)d+=Math.abs(a[i]-b[i]);
  return d/a.length;
}
function textured(patch){
  let variation=0;for(let i=3;i<patch.length;i++)variation+=Math.abs(patch[i]-patch[i-3]);
  return variation/(patch.length-3)>6;
}
function followPackage(frame,lock){
  const old=lock.box,cx=old.x+old.w/2,cy=old.y+old.h/2;
  let best=null,far=[];
  function tryBox(x,y,scale){
    const w=old.w*scale,h=old.h*scale,b={x:x-w/2,y:y-h/2,w,h};
    if(b.x<-.005||b.y<-.005||b.x+w>1.005||b.y+h>1.005)return;
    const patch=packagePatch(frame,b),recent=patchError(patch,lock.recent);
    const score=.65*recent+.35*patchError(patch,lock.anchor);
    if(!best||score<best.score)best={id:lock.id,box:b,recent:patch,anchor:lock.anchor,score};
    far.push([x,y,score]);
  }
  for(const scale of [1,.88,1.13,1.27])for(let i=-4;i<=4;i++)for(let j=-4;j<=4;j++)
    tryBox(cx+i*Math.min(.024,old.w*.16),cy+j*Math.min(.024,old.h*.16),scale);
  if(!best)return null;
  const coarse=best.box;
  for(const scale of [.97,1,1.03])for(let i=-2;i<=2;i++)for(let j=-2;j<=2;j++)
    tryBox(coarse.x+coarse.w/2+i*Math.min(.006,old.w*.04),coarse.y+coarse.h/2+j*Math.min(.006,old.h*.04),scale*coarse.w/old.w);
  if(best.score>32||patchError(best.recent,lock.anchor)>41||!textured(best.recent))return null;
  const x=best.box.x+best.box.w/2,y=best.box.y+best.box.h/2;
  if(far.some(([xx,yy,d])=>(Math.abs(xx-x)>old.w*.35||Math.abs(yy-y)>old.h*.35)&&d<=best.score+4))return null;
  return best;
}
function cameraMotion(previous,current){
  const box={x:.25,y:.25,w:.5,h:.5},anchor=packagePatch(previous,box);
  if(!textured(anchor))return null;
  const aligned=followPackage(current,{box,anchor,recent:anchor});
  return aligned&&aligned.score<24?aligned.box:null;
}
function followSelection(frame,lock,motion){
  if(!motion)return followPackage(frame,lock);
  const scale=motion.w/.5,b=lock.box;
  const predicted={x:motion.x+(b.x-.25)*scale,y:motion.y+(b.y-.25)*scale,w:b.w*scale,h:b.h*scale};
  const found=followPackage(frame,{...lock,box:predicted});
  if(!found)return null;
  const dx=Math.abs(found.box.x+found.box.w/2-predicted.x-predicted.w/2);
  const dy=Math.abs(found.box.y+found.box.h/2-predicted.y-predicted.h/2);
  return dx<=.012+b.w*.12&&dy<=.012+b.h*.12?found:null;
}
function frameVote(track,name){
  const votes=track.votes??=[];
  votes.push(name||"");
  const repeat=votes.filter(x=>x&&x===name).length>=2;
  track.name=repeat||votes.length===1?name:"";
  track.checked=repeat||votes.length>=3;
}
// Only reuse a recent read on an unscheduled frame with the same tightly
// aligned, textured patch. An attempted miss or a changed code breaks the link.
function readTrack(previous,scheduled,vertical,read,continuous,now){
  const attempts=(previous?.attempts||0)+(scheduled?1:0);
  const decoded=scheduled?read(vertical||attempts%3===2):'';
  const reset=!!(previous?.code&&decoded&&previous.code!==decoded);
  const held=!scheduled&&continuous&&previous?.code&&now-previous.readAt<=1850;
  return {attempts:reset?1:attempts,code:decoded||(held?previous.code:''),
    readAt:decoded?now:held?previous.readAt:0,reset,held:!!held};
}
// Each camera session owns its cache, keyed by endpoint, market and normalized GTIN.
function shelfReviews(){
  const cache=new Map();
  let active=0;
  return function check(detail){
    const api=globalThis.scanLog, country=market, code=detail.code;
    if(!api?.productStatus || !api.endpoint?.())return resolveScan(detail,null);
    const key=[api.endpoint(),country,code.padStart(14,'0')].join('|');
    let entry=cache.get(key);
    if(!entry || entry.until<=Date.now()){
      if(active>=4)return {...detail,type:'review',status:'Checking…',ready:Promise.race([...cache.values()].filter(x=>x.pending).map(x=>x.ready))};
      if(cache.size>=256)cache.delete(cache.keys().next().value);
      entry={until:Infinity,pending:true};
      cache.set(key,entry);
      active++;
      entry.ready=Promise.resolve().then(()=>api.productStatus(country,code,true))
        .catch(()=>null).then(value=>{
          active--;
          Object.assign(entry,{value,pending:false,until:Date.now()+(value?.unavailable?5000:60000)});
        });
    }
    if(entry.pending)return {...detail,type:'review',status:'Checking…',ready:entry.ready};
    return applyShelfReview(detail,entry.value);
  }
}
function applyShelfReview(detail,review){
  return resolveScan(detail,review);
}
async function liveShelf(){
  endShelf();
  show("Live shelf view",'<div id="shelfStage"><video playsinline muted></video><div id="liveBoxes"></div></div>'+
    '<p id="shelfInfo" aria-live="polite">Starting camera…</p>'+
    '<button id="freeze" class="primary" disabled>Freeze & check shelf</button>'+button('Choose photo instead',"pick('shelfFile')"));
  const t=run,v=$('#shelfStage video'),info=$('#shelfInfo');
  try{
    const cam=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1920}},audio:false});
    if(t!==run){cam.getTracks().forEach(track=>track.stop());return}
    stream=cam;v.srcObject=cam;await v.play();
    if(t!==run)return;
    const shared=new Map(),check=shelfReviews();
    const reader=createShelfReader(market,()=>t===run);
    $('#freeze').disabled=false;$('#freeze').onclick=()=>freezeShelf(v,false,shared);
    info.textContent="Hold still. Freeze for package recognition.";
    if(!italy)fetch("italy.json").then(r=>r.json()).then(data=>{if(t===run)italy=data}).catch(()=>{});
    const remembered=suggestions();
    let lock=null,lost=false,lastFrame=null,detected=null,detecting=false,lastDetect=-Infinity;
    const overlay=$('#liveBoxes');
    overlay.onclick=e=>{
      const id=e.target.closest?.('[data-track]')?.dataset.track;
      if(id==='selected'){lock=null;lost=false;return}
      const b=tracks.find(item=>String(item.id)===id);
      if(!b||!lastFrame)return;
      const patch=packagePatch(lastFrame,b);
      lock=textured(patch)?{id:b.id,box:b,anchor:patch,recent:patch}:null;lost=!lock;
      info.textContent=lock?'Package selected · Move closer':'Selection uncertain · Tap another package';
    };
    const seenCodes=new Set();let tracks=[],seq=0,frameNo=0,engine=null,pending=null,timer,disabled=false;
    function release(){
      clearTimeout(timer);engine?.terminate();engine=null;pending=null;
    }
    stopTracking=()=>{reader.close();release();if(typeof retailStop==='function')retailStop();overlay.onclick=null};
    function refreshDetector(src,frame){
      if(typeof retailDetect!=='function'||detecting||Date.now()-lastDetect<1800)return;
      detecting=true;lastDetect=Date.now();
      retailDetect(src).then(boxes=>{
        if(t===run)detected=boxes.slice(0,40).map(box=>({box,patch:packagePatch(frame,box)}));
      }).catch(()=>{}).finally(()=>{detecting=false});
    }
    function compare(track){
      if(disabled||pending||!italy)return;
      const c=track.image;
      if(market==='CO'){
        const hint=catalogPhoto(c);
        if(hint){frameVote(track,hint.q);return}
      }
      try{
        engine??=new Worker('vision/worker.js?v=21');
        pending=track.id;
        engine.onerror=()=>{disabled=true;release()};
        engine.onmessage=({data})=>{
          clearTimeout(timer);
          if(t!==run)return;
          const item=tracks.find(b=>b.id===pending);pending=null;
          if(data.error){disabled=true;release();return}
          if(!item||item.code)return;
          const extra=referenceScores(remembered,data.vector,data.views);
          const hint=item.observations.text||'';
          const candidates=visualNames(data.hits,italy.prodotti,hint,extra);
          frameVote(item,candidates[0]);
        };
        timer=setTimeout(()=>{disabled=true;release()},20000);
        const views=visualInputs(c);
        engine.postMessage(views,views.map(view=>view.buffer));
      }catch{disabled=true;release()}
    }
    function frame(){
      if(t!==run)return;
      try{
        if(v.videoWidth&&v.videoHeight){
          const src=shelfCanvas(v,1440),mini=trackingFrame(src),tags=[];
          if(lock){lock=followSelection(mini,lock,cameraMotion(lastFrame,mini));lost=!lock}
          lastFrame=mini;
          refreshDetector(src,mini);
          const current=(detected||[]).filter(d=>patchError(d.patch,packagePatch(mini,d.box))<21).map(d=>d.box);
          const visible=textured(packagePatch(mini,{x:0,y:0,w:1,h:1}));
          const boxes=!visible?[]:current.length?current:shelfLayout(src).slice(0,16);
          const old=tracks;frameNo++;
          tracks=boxes.map((b,i)=>{
            const image=shelfCrop(src,b,740),fingerprint=smallPrint(image);
            const previous=matchTrack(b,fingerprint,old);
            if(previous)previous.used=true;
            // Work through a bounded set per frame. Rotate on this package's
            // second attempt instead of a shared frame modulus.
            const scan=boxes.length<=4||i%Math.ceil(boxes.length/5)===frameNo%Math.ceil(boxes.length/5);
            const patch=packagePatch(mini,b);
            const continuous=previous&&textured(patch)&&patchError(previous.anchor,patch)<8&&
              Math.abs(previous.x-b.x)+Math.abs(previous.y-b.y)<.035;
            const read=readTrack(previous,scan,b.vertical,rotate=>decode(image)||(rotate?decode(turn(image)):''),continuous,Date.now());
            const keep=previous&&!read.reset&&continuous&&
              !(previous.lastCode&&read.code&&previous.lastCode!==read.code);
            const id=keep?previous.id:++seq;
            const same=keep&&!previous.code&&!read.code;
            return {...b,id,...read,image,patch,anchor:keep&&(!read.code||read.held)?previous.anchor:patch,
              observations:keep?previous.observations:{frames:0},stable:keep?previous.stable+1:1,
              lastCode:read.code||(keep?previous.lastCode:''),
              fingerprint,age:same?previous.age+1:1,
              votes:same?previous.votes:undefined,name:same?previous.name:null,checked:same&&previous.checked,
              quality:read.code?'':typeof b.vertical==='boolean'?'Show both ends':shelfQuality(image)};
          });
          const next=tracks.filter(b=>!b.code&&!b.checked&&b.age>=2)
            .sort((a,b)=>(a.votes?.length||0)-(b.votes?.length||0))[0];
          if(next)compare(next);
          const target=tracks.filter(b=>b.stable>=2&&b.observations.frames<2&&!b.observations.warning&&
              Math.min(b.image.width,b.image.height)>=96)
            .sort((a,b)=>Number(b.id===lock?.id)-Number(a.id===lock?.id)||
              Number(!!a.code)-Number(!!b.code)||a.observations.frames-b.observations.frames)[0];
          if(target)reader.read(target,()=>tracks.find(b=>b.id===target.id));
          let codes=0,names=0;
          globalThis.fieldTest?.unlock();
          for(const b of tracks){
            const obs=shelfObservation(b);
            const identity=observedProduct(b,obs);
            const local=identity?codeInfo(identity,italy?.prodotti,italy?.note,obs):null;
            let detail=local?check(local):null;
            if(detail&&!detail.ready&&(obs.warning||obs.confirmed))detail=resolveScan(detail,null,obs);
            if(!b.code&&market==='IL'&&!obs.warning&&obs.text&&jarText(obs.text).exact)
              b.name=peanutJar().name;
            if(detail){
              if(b.code)codes++;else names++;
              seenCodes.add(identity.padStart(14,"0"));
              globalThis.scanLog?.shelf({shared},detail);
              globalThis.fieldTest?.observe(detail,'live',obs,lock?.id===b.id);
            }else if(b.name)names++;
            const caption=obs.warning?esc(obs.warning):detail?esc(detail.name)+'<br>'+(b.code?'':'Label match · ')+esc(detail.status):obs.confirmed?
              esc(b.name||'Package')+'<br>'+esc(obs.marks[0].name+' · '+obs.marks[0].designation+' · Show barcode'):b.name?(b.checked?'Possible · repeated view · ':'Possible · ')+esc(b.name):esc(b.quality||'');
            tags.push('<button type="button" aria-label="Select package '+b.id+'" data-track="'+b.id+'" class="'+(obs.warning?'review':detail?.type||'review')+'" style="'+tileStyle(b)+'">'+caption+'</button>');
          }
          if(lock)tags.push('<button class="selectedPackage" data-track="selected" aria-label="Deselect package" style="'+tileStyle(lock.box)+'">Selected</button>');
          overlay.innerHTML=tags.join('');
          info.textContent=codes+' barcodes · '+seenCodes.size+' unique this session · '+names+' suggestions · '+(lock?'Tracking selected package':lost?'Selection lost · Tap the package again':'Tap a package to track it');
        }
      }catch{lost=!!lock||lost;lock=null;lastFrame=null;tracks=[];overlay.innerHTML='';info.textContent='Move closer or freeze to check the photo.'}
      if(t===run)setTimeout(frame,420);
    }
    frame();
  }catch{if(t===run)show("Camera unavailable","<p>Allow camera access or choose a shelf photo.</p>"+button('Choose photo',"pick('shelfFile')"))}
}
function freezeShelf(img,demo=false,shared=new Map()){
  const src=shelfCanvas(img,3000);
  original=photoSource=null;packageMarks=[];
  endShelf();
  shelfSession={src,demo,shared,rows:0,cols:0,boxes:shelfLayout(src),active:-1};
  renderShelf();
}
function resetShelfLayout(auto=false){
  const s=shelfSession;if(!s)return;
  const rows=auto?0:+$('#shelfRows').value,cols=auto?0:+$('#shelfCols').value;
  if(rows*cols>30){$('#shelfInfo').textContent='Choose up to 30 boxes.';return}
  s.groups=null;s.page=0;s.detectionChecked=!auto;
  s.rows=rows;s.cols=cols;s.boxes=shelfLayout(s.src,rows,cols);s.active=-1;
  renderShelf();
}
function changeShelfPage(page){
  const s=shelfSession;
  if(!s?.groups?.[page])return;
  s.page=page;
  s.boxes=s.groups[page];
  renderShelf();
}
function shelfPages(s){
  if(!s.groups)return '';
  const count=s.groups.reduce((sum,group)=>sum+group.length,0);
  const first=s.groups.slice(0,s.page).reduce((sum,group)=>sum+group.length,1),last=first+s.boxes.length-1;
  const controls=[];
  if(s.page)controls.push(button('Previous products','changeShelfPage('+(s.page-1)+')'));
  if(s.page+1<s.groups.length)controls.push(button('Next products','changeShelfPage('+(s.page+1)+')'));
  return '<p>Detected packages '+first+'–'+last+' of '+count+'</p><div class="shelfActions">'+controls.join('')+'</div>';
}
function groupDetectedPackages(boxes){
  // Read one horizontal shelf band at a time, from left to right.
  const heights=boxes.map(b=>b.h).sort((a,b)=>a-b);
  const band=Math.max(.015,heights[Math.floor(heights.length/2)]*.65);
  const sorted=boxes.slice().sort((a,b)=>{
    const row=box=>Math.floor((box.y+box.h/2)/band);
    return row(a)-row(b)||a.x-b.x;
  });
  const groups=[];
  for(let i=0;i<sorted.length;i+=30)groups.push(sorted.slice(i,i+30));
  return groups;
}
function shelfOptions(count,value){
  return Array.from({length:count},(_,i)=>'<option '+(i+1===value?'selected':'')+'>'+(i+1)+'</option>').join('');
}
function renderShelf(){
  const s=shelfSession;if(!s)return;
  s.active=-1;
  const rows=new Set(s.boxes.map(b=>b.y)).size;
  show("Shelf results",'<div class="shelfActions">'+button("New shelf","startShelf()")+
    button("Live view","liveShelf()")+'</div>'+shelfPages(s)+
    '<p id="shelfInfo" aria-live="polite">Finding products…</p>'+
    '<div id="shelfStage"><div id="tileLayer"></div></div>'+
    '<div class="key"><span>Listed / confirmed</span><span>Check</span><span>Unknown</span></div>'+
    '<p class="shelfHint">Tap a number to verify that package. Boxes are estimates. A shelf tag can belong to another item.</p>'+
    '<details id="editGrid"><summary>Adjust boxes</summary><div class="shelfActions">'+
    '<label>Rows <select id="shelfRows">'+shelfOptions(6,s.rows||rows)+'</select></label>'+
    '<label>Across <select id="shelfCols">'+shelfOptions(12,s.cols||Math.round(s.boxes.length/rows))+'</select></label>'+
    button("Apply grid","resetShelfLayout()")+button("Auto","resetShelfLayout(true)")+'</div>'+
    '<p>Changing the layout resets these results. You can also draw around a single package.</p></details>'+
    '<div class="shelfActions"><button id="align" class="white" onclick="alignShelf()">Straighten corners</button>'+button('Rotate 90°','freezeShelf(turn(shelfSession.src),shelfSession.demo,shelfSession.shared)')+'</div>'+
    '<button id="drawBox" class="white" onclick="drawShelfBox()">Draw a product box</button>'+
    '<div id="shelfList"></div><small>Visual suggestions use the limited package catalog. Listing rules and any required seal still apply.</small>');
  dlg.classList.add('wideShelf');
  $('#shelfStage').prepend(s.src);
  const layer=$('#tileLayer'),list=$('#shelfList');
  s.boxes.forEach((b,i)=>{
    const tile=document.createElement('button'),row=document.createElement('button');
    tile.style.cssText=tileStyle(b);tile.innerHTML='<b>'+(i+1)+'</b>';
    tile.onclick=row.onclick=()=>openShelfItem(i);
    layer.append(tile);list.append(row);
    b.tile=tile;b.row=row;paintShelfItem(b,i);
  });
  processShelf(s,run);
}
function paintShelfItem(b,i){
  if(b.done&&!shelfSession?.demo)globalThis.fieldTest?.observe(b,'frozen');
  const status=b.status||'Checking…',name=b.name||'Product '+(i+1);
  b.tile.className=b.type||'unknown';b.tile.setAttribute('aria-label',name+' · '+status);
  b.row.className='shelfRow '+b.tile.className;
  b.row.innerHTML='<b>'+(i+1)+'</b><div>'+esc(name)+'<small>'+esc(status)+'</small></div>';
}
function drawShelfBox(){
  const s=shelfSession,layer=$('#tileLayer');
  if(layer.classList.contains('drawing')){renderShelf();return}
  if(s.boxes.length>=30){$('#shelfInfo').textContent="30 boxes reached. Adjust the grid or use a closer photo.";return}
  s.detectionChecked=true;
  s.layoutGeneration=(s.layoutGeneration||0)+1;
  stop();
  layer.classList.add('drawing');
  $('#drawBox').textContent='Drag on the image or tap here to cancel';
  const rubber=document.createElement('div');layer.append(rubber);
  const point=e=>{
    const r=layer.getBoundingClientRect();
    return [Math.min(1,Math.max(0,(e.clientX-r.left)/r.width)),Math.min(1,Math.max(0,(e.clientY-r.top)/r.height))];
  };
  let start,b;
  layer.onpointerdown=e=>{e.preventDefault();start=point(e);layer.setPointerCapture(e.pointerId)};
  layer.onpointermove=e=>{
    if(!start)return;
    const [x,y]=point(e);
    b={x:Math.min(x,start[0]),y:Math.min(y,start[1]),w:Math.abs(x-start[0]),h:Math.abs(y-start[1])};
    rubber.style.cssText=tileStyle(b);
  };
  layer.onpointerup=layer.onpointercancel=e=>{
    if(e.type==='pointerup'&&b?.w>.045&&b.h>.05)s.boxes.push(b);
    renderShelf();
  };
  $('#shelfStage').scrollIntoView({block:'nearest'});
}
function openShelfItem(i){
  const s=shelfSession,b=s.boxes[i];s.active=i;globalThis.scanLog?.resume(b.scanEvent);
  globalThis.fieldTest?.focus(b);
  const c=shelfCrop(s.src,b,2200);
  original=photoSource=c;packageMarks=safeDetect(c);context={fromPhoto:true,marks:packageMarks,q:'',text:''};
  if(b.code)return lookup(b.code,true,'','',{marks:packageMarks,warning:b.warning},'shelf');
  if(b.needsRescan)return show("Barcode incomplete or unclear",
    "<p>Step back until both ends of one barcode are visible. If another package covers it, move the package or type all digits.</p>"+
    button("Scan again","scan(true)","primary")+button("Type barcode","manual()")+button("Read package label","readShelfLabel("+i+")"));
  if(!b.candidates?.length)return readPhoto(c,[0,0,c.width,c.height]);
  const choices=b.candidates.map((name,j)=>button(esc(name),'checkShelfSuggestion('+i+','+j+')')).join('');
  show("Which package is this?",'<p>Compare the brand, flavor and size with your package.</p>'+choices+
    button("Read package label","readShelfLabel("+i+")")+button("Scan its barcode","scan(true)"));
  const image=shelfCanvas(c,360);image.style.cssText='display:block;max-width:100%;max-height:24vh;margin:0 auto 12px';
  box.querySelector('p').before(image);
}
function readShelfLabel(i){
  const s=shelfSession,c=shelfCrop(s.src,s.boxes[i],2200);
  original=photoSource=c;return readPhoto(c,[0,0,c.width,c.height]);
}
function checkShelfSuggestion(i,j){
  const s=shelfSession,item=s?.boxes[i],name=item?.candidates?.[j];
  if(!name||s.active!==i)return;
  return checkName(name,"","","","Check the exact product in the selected country’s list.",true,false,false,packageMarks,name);
}
function syncShelfReview(code,review,observed){
  const s=shelfSession,key=code.padStart(14,'0');
  if(!s||s.demo||s.boxes[s.active]?.code?.padStart(14,'0')!==key)return;
  // A detail lookup is newer than the frozen shelf, including its in-flight checks.
  s.check=null;
  for(const group of s.groups||[s.boxes])for(const b of group){
    if(b.code?.padStart(14,'0')!==key)continue;
    const selected=b===s.boxes[s.active];
    if(!review&&!b.adminReviewed&&(!selected||!observed||b.pendingReview))continue;
    const local=codeInfo(b.code,italy?.prodotti);
    const next=selected&&observed&&(review||!b.adminReviewed)?{...observed}:review?applyShelfReview(local,review):
      {...local,type:'review',status:'Review required · Check again'};
    if(b.warning&&next.type==='listed'){
      next.type='review';
      next.status=b.warning+' · Check barcode';
    }
    Object.assign(b,next,{pendingReview:false,adminReviewed:!!next.adminReviewed});
  }
}
function shelfReturn(){
  if(!shelfSession)return;
  original=photoSource=null;
  renderShelf();
}
function shelfVerdict(status,name,code){
  const s=shelfSession,b=s?.boxes[s.active];if(!b)return;
  if(code && b.code && code.padStart(14,'0')!==b.code.padStart(14,'0'))return;
  b.pendingReview=false;
  if(status===0){
    Object.assign(b,{type:'review',status:'Unverified · Check again'});
    return;
  }
  Object.assign(b,{name,code:code||b.code,status:(status===1?'Kosher':'Non-kosher')+' · Confirmed by you',type:status===1?'listed':'negative',done:true});
}
function stopShelfWorker(){
  stopTracking?.();stopTracking=null;
  const s=shelfSession;
  if(s?.engine){s.cancel?.();s.engine.terminate();s.engine=null}
}
async function processShelf(s,t){
  const validView=()=>shelfSession===s&&t===run;
  function update(){
    const done=s.boxes.filter(b=>b.done&&!b.pendingReview).length;
    const listed=s.boxes.filter(b=>b.type==='listed').length;
    const check=s.boxes.filter(b=>b.type==='review').length;
    $('#shelfInfo').textContent=(done<s.boxes.length?'Checking '+done+'/'+s.boxes.length:'Checked '+done+' areas')+
      ' · '+listed+' listed or confirmed · '+check+' to review';
  }
  update();
  try{
    if(!italy)italy=await fetch('italy.json').then(r=>r.json());
  }catch{}
  if(!validView())return;
  function reviewBox(b,i,n){
    const check=s.check??=shelfReviews(),local=codeInfo(n,italy?.prodotti);
    const result=check(local);
    if(!result.ready){
      Object.assign(b,result,{pendingReview:false,adminReviewed:!!result.adminReviewed});
      if(result.adminReviewed||b.scanEvent)globalThis.scanLog?.shelf(s,b);
      return;
    }
    Object.assign(b,{pendingReview:true,status:result.status,type:'review'});
    result.ready.then(()=>{
      if(!validView()||s.boxes[i]!==b||b.code!==n||!b.pendingReview||b.status!==result.status)return;
      reviewBox(b,i,n);
      paintShelfItem(b,i);update();
    });
  }
  for(const [i,b] of s.boxes.entries()){
    if(b.pendingReview&&b.code){
      reviewBox(b,i,b.code);
      paintShelfItem(b,i);update();
      continue;
    }
    if(b.done||b.read)continue;
    const c=shelfCrop(s.src,b);
    const direct=shelfCode(c);
    const zones=direct?[]:(s.barcodeZones??=barZones(s.src));
    const n=direct||retryShelfZone(s.src,b,zones);
    b.warning=n&&!direct?"Read from wider crop":shelfQuality(c);
    if(!n&&zones.some(z=>Math.abs(z.x+z.w/2-b.x-b.w/2)<b.w/2&&Math.abs(z.y+z.h/2-b.y-b.h/2)<b.h/2)){
      b.warning="Barcode unclear · Tap to rescan both ends";
      b.needsRescan=true;
    }
    b.read=true;
    if(n){Object.assign(b,codeInfo(n,italy?.prodotti),{done:true});if(b.warning){b.type='review';b.status=b.warning+' · Check barcode'}}
    else b.status='Comparing package…';
    if(n&&!b.warning&&!s.demo)reviewBox(b,i,n);
    if(n)globalThis.scanLog?.shelf(s,b);
    paintShelfItem(b,i);update();
    await new Promise(r=>setTimeout(r,8));
    if(!validView())return;
  }
  if(!s.detectionChecked && !s.rows && !s.cols && s.boxes.some(b=>!b.code) && typeof retailDetect==='function'){
    const version=s.layoutGeneration||0;
    $('#shelfInfo').textContent='Locating packages on the shelf…';
    try{
      const detected=await retailDetect(s.src);
      if(!validView()||version!==(s.layoutGeneration||0))return;
      s.detectionChecked=true;
      if(detected.length){
        const located=detected.slice();
        for(const b of s.boxes.filter(b=>b.code)){
          const cx=b.x+b.w/2,cy=b.y+b.h/2;
          if(!located.some(q=>cx>=q.x&&cx<=q.x+q.w&&cy>=q.y&&cy<=q.y+q.h))located.push(b);
        }
        s.groups=groupDetectedPackages(located);
        return changeShelfPage(0);
      }
    }catch{
      if(!validView())return;
      s.detectionChecked=true;
    }
    update();
  }
  const saved=suggestions();
  let failed=!italy;
  for(const [i,b] of s.boxes.entries()){
    if(b.done)continue;
    let names=[];
    if(!failed){
      try{
        const c=shelfCrop(s.src,b,640);
        if(market==='CO'){
          const hint=catalogPhoto(c);
          if(hint)names.push(hint.q);
        }
        if(!names.length){
          const engine=s.engine??=new Worker('vision/worker.js?v=21');
          const views=visualInputs(c);
          const {hits,vector,views:alternates}=await new Promise((resolve,reject)=>{
            const timer=setTimeout(()=>reject(Error('timeout')),20000);
            s.cancel=engine.onerror=()=>{clearTimeout(timer);reject(Error('stopped'))};
            engine.onmessage=e=>{clearTimeout(timer);e.data.error?reject(Error('model')):resolve(e.data)};
            engine.postMessage(views,views.map(view=>view.buffer));
          });
          if(!validView())return;
          const extra=referenceScores(saved,vector,alternates);
          names=visualNames(hits,italy.prodotti,"",extra);
        }
      }catch{failed=true}
    }
    if(!validView())return;
    b.done=true;
    if(names.length)Object.assign(b,{candidates:names.slice(0,3),type:'review',status:(b.warning?b.warning+' · ':'')+'Looks similar · Verify',name:names[0]});
    else b.status=b.warning?b.warning:failed?'Visual search unavailable · Tap to check':'Unknown · Tap to check';
    globalThis.scanLog?.shelf(s,b);
    paintShelfItem(b,i);update();
  }
  stopShelfWorker();
}

// Local demonstration with standard EAN-13 test labels, no external image requests.
function sampleShelfCanvas(){
  const c=document.createElement('canvas');c.width=1000;c.height=740;
  const g=c.getContext('2d');g.fillStyle='white';g.fillRect(0,0,1000,740);
  const L=['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011'];
  const invert=s=>s.replace(/[01]/g,d=>d==='1'?'0':'1');
  const parity=['LLLLLL','LLGLGG','LLGGLG','LLGGGL','LGLLGG','LGGLLG','LGGGLL','LGLGLG','LGLGGL','LGGLGL'];
  ['8005613000005','8019428000105','1234567890128','5411188122890'].forEach((code,i)=>{
    const x=i%2*500+20,y=Math.floor(i/2)*370+20;
    g.fillStyle=['#155394','#12695d','#944933','#534091'][i];g.fillRect(x,y,460,330);
    g.fillStyle='white';g.font='bold 26px sans-serif';g.fillText('SAMPLE 0'+(i+1),x+40,y+55);
    g.fillRect(x+32,y+80,396,226);g.fillStyle='black';
    const bits='101'+[...code.slice(1,7)].map((d,j)=>parity[code[0]][j]==='L'?L[d]:invert([...L[d]].reverse().join(''))).join('')+'01010'+[...code.slice(7)].map(d=>invert(L[d])).join('')+'101';
    [...bits].forEach((d,j)=>{if(d==='1')g.fillRect(x+88+j*3,y+101,3,144)});
    g.font='24px monospace';g.fillText(code,x+134,y+282);
  });
  return c;
}

let stopTracking;
function smallPrint(src){
  const c=document.createElement('canvas');c.width=c.height=8;
  const g=c.getContext('2d');g.drawImage(src,0,0,8,8);
  return g.getImageData(0,0,8,8).data;
}
function matchTrack(b,fingerprint,old){
  let best,score=.19;
  for(const o of old){
    if(o.used)continue;
    const delta=Math.abs(o.x-b.x)+Math.abs(o.y-b.y)+Math.abs(o.w-b.w)+Math.abs(o.h-b.h);
    if(delta>.16)continue;
    let d=0;
    for(let i=0;i<fingerprint.length;i++)d+=Math.abs(fingerprint[i]-o.fingerprint[i]);
    d/=64*3*255;
    if(d<.085&&d+delta<score){score=d+delta;best=o}
  }
  return best;
}
function alignShelf(){
  const s=shelfSession,points=[],layer=$('#tileLayer'),note=$('#shelfInfo');
  if(layer.classList.contains('drawing'))return renderShelf();
  stop();layer.classList.add('drawing');
  const tips=['top left','top right','bottom right','bottom left'];
  note.textContent='Tap the top left corner of the shelf area.';
  $('#align').textContent='Cancel';
  layer.onpointerdown=e=>{
    e.preventDefault();
    const r=layer.getBoundingClientRect(),x=(e.clientX-r.left)/r.width,y=(e.clientY-r.top)/r.height;
    points.push([x*s.src.width,y*s.src.height]);
    const mark=document.createElement('div');
    mark.style.cssText='border:3px solid white;background:#1656d3;border-radius:50%;width:18px;height:18px;transform:translate(-50%,-50%);left:'+100*x+'%;top:'+100*y+'%';
    layer.append(mark);
    if(points.length<4){note.textContent='Tap the '+tips[points.length]+' corner.';return}
    const img=straighten(s.src,points);
    if(img)freezeShelf(img,s.demo,s.shared);
    else {renderShelf();$('#align').textContent='Invalid corners · Try again'}
  };
  $('#shelfStage').scrollIntoView({block:'center'});
}
