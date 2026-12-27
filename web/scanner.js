'use strict'
const $=s=>document.querySelector(s)
const video=$('video'),canvas=$('canvas'),results=$('#results'),tags=$('#tags'),start=$('#start')
const ctx=canvas.getContext('2d',{willReadFrequently:true})
const modes=['Barcode','Photo','Live']
const titles=['Scan a barcode','Read a package','Scan a shelf']
const hints=['Center the barcode in the camera view.','Take or choose a clear photo of the label or barcode.','Pan slowly across visible barcodes. Check restrictions below.']
const colors={'Kosher':'green','Not kosher':'red',Listed:'amber',Unverified:'gray'}
let mode=0,epoch=0,stream,reader,detector,ocr,loading
const seen=new Map()
function say(message){
 $('#notice').textContent=message
 $('#hint').textContent=message=== 'Your results will appear here.'?hints[mode]:message
}
function add(parent,tag,text,style=''){
 const el=document.createElement(tag)
 el.textContent=text
 el.className=style
 parent.append(el)
 return el
}
function stop(){
 loading=false
 epoch++
 stream?.getTracks().forEach(t=>t.stop())
 stream=null
 video.srcObject=null
 video.hidden=canvas.hidden=true
 $('#art').removeAttribute('hidden')
 tags.replaceChildren()
 start.textContent=mode===1?'Choose or take photo':'Start camera'
 seen.clear()
}
function select(i){
 mode=i
 stop()
 document.querySelectorAll('nav button').forEach((b,n)=>b.setAttribute('aria-pressed',String(n===mode)))
 $('h1').textContent=titles[i]
 $('#hint').textContent=hints[i]
 say('Your results will appear here.')
}
document.querySelectorAll('nav button').forEach((b,i)=>b.onclick=()=>select(i))
$('#clear').onclick=()=>{stop();results.replaceChildren();$('#digits').value='';say('Your results will appear here.')}
document.addEventListener('visibilitychange',()=>{if(document.hidden&&stream)stop()})
window.addEventListener('pagehide',stop)
function valid(n){
 return /^(?:\d{8}|\d{12,14})$/.test(n)&&!/^0+$/.test(n)&&[...n].reverse().reduce((s,d,i)=>s+d*(i%2?3:1),0)%10===0
}
async function lookup(code,ticket){
 if(seen.has(code))return seen.get(code)
 const task=(async()=>{
  say('Checking barcode…')
  const response=await fetch('/scan',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code,mode:modes[mode]}),signal:AbortSignal.timeout(12000)})
  if(!response.ok)throw Error(response.status===429?'Please wait a minute and try again.':'Lookup failed. Try again.')
  const p=await response.json()
  if(ticket!==epoch)return
  const card=document.createElement('article')
  add(card,'span',p.status,colors[p.status])
  add(card,'h3',p.name||'Unknown product')
  add(card,'small',code)
  if(p.status==='Listed')add(card,'b','Regional listing only. Confirm current eligibility.')
  if(p.status!=='Unverified'){
   if(p.conditions)add(card,'p',p.conditions)
   if(p.expiry)add(card,'p','Valid through '+p.expiry+' UTC')
   if(p.source.startsWith('https://'))Object.assign(add(card,'a','Check source ↗'),{href:p.source,target:'_blank',rel:'noopener'})
  }else add(card,'p','No current verdict. This barcode is available for admin review.')
  results.prepend(card)
  results.scrollTop=0
  say('Check the exact variant, market and package markings.')
  if(mode!==2&&!stream)card.scrollIntoView({block:'nearest'})
  return p
 })()
 seen.set(code,task)
 try{return await task}catch(e){
  if(ticket===epoch){say(e.message);seen.delete(code)}
 }
}
$('form').onsubmit=e=>{
 e.preventDefault()
 stop()
 const code=$('#digits').value.replace(/[ -]/g,'')
 if(!valid(code))return say('Check the barcode length and last digit.')
 lookup(code,epoch)
}
function draw(image){
 const w=image.videoWidth||image.naturalWidth||image.width,h=image.videoHeight||image.naturalHeight||image.height
 const ratio=Math.min(1,(mode===1?2000:1280)/Math.max(w,h))
 canvas.width=w*ratio;canvas.height=h*ratio
 ctx.drawImage(image,0,0,canvas.width,canvas.height)
}
async function detect(){
 const hits=[]
 if('BarcodeDetector' in window){
  try{
   detector??=new BarcodeDetector({formats:['ean_13','ean_8','upc_a']})
   for(const b of await detector.detect(canvas)){
    if(valid(b.rawValue))hits.push({code:b.rawValue,x:b.boundingBox.x,y:b.boundingBox.y})
   }
  }catch{}
 }
 if(hits.length)return hits
 reader??=new ZXingBrowser.BrowserMultiFormatOneDReader()
 const w=canvas.width,h=canvas.height
 const crops=[[0,0,w,h]]
 if(mode!==0)for(const y of [0,.42])for(const x of [0,.42])crops.push([x*w,y*h,w*.58,h*.58])
 for(const [x,y,width,height] of crops){
  const area=document.createElement('canvas')
  area.width=width;area.height=height
  area.getContext('2d').drawImage(canvas,-x,-y)
  try{
   const result=reader.decodeFromCanvas(area),code=result.getText()
   const point=result.getResultPoints()?.[0]
   if(valid(code)&&!hits.some(b=>b.code===code))hits.push({code,x:x+(point?.getX()??0),y:y+(point?.getY()??0)})
  }catch{}
 }
 return hits
}
async function frame(ticket){
 if(ticket!==epoch)return
 try{
  draw(video)
  const hits=await detect()
  if(ticket!==epoch)return
  tags.replaceChildren()
  if(!mode&&hits.length){
   stop()
   await lookup(hits[0].code,epoch)
   return
  }
  for(const b of hits){
   const p=await lookup(b.code,ticket)
   if(ticket!==epoch)return
   if(!p)continue
   const ratio=Math.min(tags.clientWidth/canvas.width,tags.clientHeight/canvas.height)
   const label=add(tags,'span',p.status+' · '+b.code.slice(-4),colors[p.status])
   label.style.left=Math.max(0,Math.min(tags.clientWidth-label.offsetWidth,(tags.clientWidth-canvas.width*ratio)/2+b.x*ratio))+'px'
   label.style.top=Math.max(0,(tags.clientHeight-canvas.height*ratio)/2+b.y*ratio-26)+'px'
  }
  setTimeout(()=>frame(ticket),mode===2?360:180)
 }catch{if(ticket===epoch){stop();say('Camera reading failed. Try a photo or enter the barcode.')}}
}
start.onclick=async()=>{
 if(mode===1)return $('#file').click()
 if(stream||loading){stop();loading=false;say('Camera stopped.');return}
 stop()
 const ticket=epoch
 loading=true
 start.textContent='Stop camera'
 try{
  const media=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1600}},audio:false})
  if(ticket!==epoch){media.getTracks().forEach(t=>t.stop());return}
  stream=media
  video.srcObject=media
  video.hidden=false
  $('#art').setAttribute('hidden','')
  await video.play()
  if(ticket===epoch){say('Looking for barcodes…');frame(ticket)}
 }catch{if(ticket===epoch){stop();say('Camera unavailable. Allow camera access or choose Photo.')}}
 finally{if(ticket===epoch)loading=false}
}
function words(s){return s.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').split(/[^a-z0-9]+/).filter(w=>w.length>=3)}
async function readLabel(ticket){
 say('Reading package text on this device…')
 ocr??=new Promise((resolve,reject)=>{
  const script=document.createElement('script')
  script.src='/tesseract.min.js'
  script.onerror=reject
  script.onload=()=>resolve(Tesseract.createWorker('eng',1,{workerPath:location.origin+'/worker.min.js',corePath:location.origin+'/tesseract-core-lstm.wasm.js',langPath:location.origin,workerBlobURL:false}))
  document.head.append(script)
 })
 const worker=await ocr
 if(ticket!==epoch)return
 const [scan,products]=await Promise.all([worker.recognize(canvas),fetch('/catalog').then(r=>r.json())])
 if(ticket!==epoch)return
 const found=new Set(words(scan.data.text))
 const matches=products.filter(p=>{
  const name=new Set(words(p.name))
  return name.size>=2&&[...name].every(w=>found.has(w))
 }).slice(0,8)
 if(!matches.length)return say('No clear match. Photograph the barcode or enter its digits.')
 say('Possible matches only. Compare all barcode digits before choosing.')
 const choices=document.createElement('article')
 results.prepend(choices)
 for(const p of matches)add(choices,'button',p.name+' · '+p.code).onclick=()=>{
  choices.remove();stop();lookup(p.code,epoch)
 }
}
$('#file').onchange=async e=>{
 const file=e.target.files[0]
 if(!file)return
 stop()
 const ticket=epoch,url=URL.createObjectURL(file)
 e.target.value=''
 try{
  const image=new Image()
  image.src=url
  await image.decode()
  if(ticket!==epoch)return
  draw(image)
  canvas.hidden=false
  $('#art').setAttribute('hidden','')
  const hits=await detect()
  if(ticket!==epoch)return
  if(!hits.length)await readLabel(ticket)
  else await Promise.all(hits.map(b=>lookup(b.code,ticket)))
 }catch{if(ticket===epoch){ocr=null;say('Could not read this image. Try a clear barcode photo or type its digits.')}}
 finally{URL.revokeObjectURL(url)}
}
