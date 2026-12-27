'use strict'
const dlg=$('dialog'), panel=$('#panel'),country=$('#country'),language=$('#language')
const markets={IT:'https://www.comunitaebraicabologna.it/it/cultura/casherut/prodotti-kosher',AR:'https://kosher.org.ar/',IL:'https://data.gov.il/he/datasets/rabanot/mazon',CO:'https://koshervkc.com/productos/'}
function read(key,fallback){
 try{return JSON.parse(localStorage.getItem('lens.'+key))??fallback}catch{return fallback}
}
function save(key,value){
 try{localStorage.setItem('lens.'+key,JSON.stringify(value))}catch{say('Browser storage is unavailable.')}
}
function openPanel(title,scanner=false){
 stop()
 panel.replaceChildren()
 results.replaceChildren()
 $('#notice').textContent=''
 $('#digits').value=''
 $('#heading').textContent=title
 $('#scanner').hidden=!scanner
 $('#manual').hidden=true
 start.hidden=false
 if(!dlg.open)dlg.showModal()
 dlg.scrollTop=0
 return epoch
}
$('.close').onclick=()=>dlg.close()
dlg.onclose=()=>stop()
function launch(i,manual=false){
 mode=i
 openPanel(manual?label('manual'):label(['scan','photo','startShelf'][i]),true)
 $('#manual').hidden=!manual
 start.hidden=manual
 if(manual)$('#digits').focus()
 else{say(hints[i]);start.click()}
}
function remember(p){
 if(read('keep',true))save('history',[{code:p.code,name:p.name},...read('history',[]).filter(x=>x.code!==p.code)].slice(0,50))
}
function shoppingButton(parent,p){
 const saved=()=>read('list',[]).some(x=>x.code===p.code)
 const button=add(parent,'button',saved()?'Remove from shopping list':'Add to shopping list')
 button.onclick=()=>{
  const list=read('list',[])
  if(saved())save('list',list.filter(x=>x.code!==p.code))
  else save('list',[...list,{code:p.code,name:p.name}])
  button.textContent=saved()?'Remove from shopping list':'Add to shopping list'
 }
}
function marketWarning(p){
 if(p.status!=='Listed'||!country.value)return ''
 const market=p.source.startsWith('https://kosher.org.ar/')?'AR':'IT'
 return market===country.value?'':'This listing is for a different market. It does not verify your package.'
}
function showRows(rows){
 if(!rows.length)add(panel,'p','No products here yet.')
 for(const p of rows){
  const btn=add(panel,'button',[p.name,p.code].filter(Boolean).join(' · '))
  btn.onclick=()=>{
   mode=0
   openPanel(p.name||p.code,true)
   start.hidden=true
   lookup(p.code,epoch)
  }
 }
}
function collection(key,title){
 openPanel(title)
 const rows=read(key,[])
 showRows(rows)
 if(rows.length)add(panel,'button','Clear '+title).onclick=()=>{save(key,[]);collection(key,title)}
}
function preference(key,title,initial){
 const row=add(panel,'label','')
 const box=add(row,'input','')
 box.type='checkbox'
 box.checked=read(key,initial)
 box.onchange=()=>save(key,box.checked)
 row.append(title)
}
function privacy(){
 openPanel('Dashboard sync')
 add(panel,'p','Lookups send the barcode and scan mode to the dashboard. Photos and camera frames stay in this browser. Product name search uses the downloaded catalog.')
 preference('keep','Save recent lookups on this device',true)
 add(panel,'a','Open dashboard').href='/admin'
}
function help(){
 openPanel('How it works')
 add(panel,'p','Choose your market, then scan a barcode, take a photo or pan across visible shelf barcodes. Text matches are suggestions. Confirm the printed digits before choosing a product.')
 add(panel,'p','Listed means the product appeared in a regional list. Verify the current source, origin, importer, lot and package markings. Unverified means no current verdict.')
 add(panel,'p','Barcode lookups are shared with the dashboard. Images stay on this device.')
 for(const [code,url] of Object.entries(markets)){
  const row=add(panel,'p','')
  Object.assign(add(row,'a',regionName(code)+' ↗'),{href:url,target:'_blank',rel:'noopener'})
 }
 add(panel,'a','Software licenses').href='/licenses.txt'
}
function guide(){
 openPanel(label('guide'))
 for(const [mark,name] of [['OU','Orthodox Union'],['OK','OK Kosher'],['STAR-K','Star-K Kosher Certification'],['KOF-K','Kof-K Kosher Supervision'],['KLBD','London Beth Din']]){
  const row=add(panel,'article','')
  add(row,'h3',mark)
  add(row,'small',name)
 }
 add(panel,'p','Check the full logo, dairy or meat designation and any Passover restrictions with the certifier. A similar mark alone is insufficient.')
}
$('#productSearch').onsubmit=async e=>{
 e.preventDefault()
 const q=$('#productName').value.trim().toLowerCase()
 if(!q)return
 const ticket=openPanel(q)
 const note=add(panel,'p','Searching…')
 try{
  const data=await fetch('/catalog').then(r=>r.json())
  if(ticket!==epoch)return
  const hits=data.filter(p=>q.split(/\s+/).every(s=>(p.name+' '+p.code).toLowerCase().includes(s))&&(!read('local',false)||!marketWarning(p)))
  note.textContent=hits.length+' barcode matches. Showing up to 40. Select the exact package to check it.'
  showRows(hits.slice(0,40))
 }catch{note.textContent='Search unavailable. Try again.'}
}
const actions={
 scan:()=>launch(0),photo:()=>launch(1),startShelf:()=>launch(2),manual:()=>launch(0,true),
 historyList:()=>collection('history','History'),'shoppingBasket.open':()=>collection('list',label('shoppingBasket.open')),
 help,guide,'scanLog.panel':privacy,openStandards:()=>{
  openPanel(label('openStandards'))
  preference('local','Hide listings from other countries in name search',false)
  add(panel,'p','This preference changes search results only. Always check package restrictions.')
 },
 search:()=>{
  if(markets[country.value])window.open(markets[country.value],'_blank','noopener')
  else $('#productName').focus()
 }
}
const translations={
 scan:['Scan barcode','סריקת ברקוד','Escanear código'],photo:['Take photo','צילום מוצר','Tomar foto'],startShelf:['Shelf mode','מצב מדף','Modo estante'],
 'shoppingBasket.open':['Shopping list','רשימת קניות','Lista de compras'],manual:['Enter barcode manually','הזנת ברקוד ידנית','Introducir código manualmente'],
 guide:['Symbol guide','מדריך סמלים','Guía de símbolos'],openStandards:['My kosher preferences','העדפות הכשרות שלי','Mis preferencias kosher'],
 country:['Choose a country','בחירת מדינה','Elige un país'],title:['Is it|kosher?','האם זה|כשר?','¿Es|kosher?'],
 search:['Search products','חיפוש מוצרים','Buscar productos'],submit:['Search','חיפוש','Buscar'],directory:['Open local directory','פתיחת רשימה מקומית','Abrir directorio local']
}
function label(key){return translations[key][language.selectedIndex]}
function regionName(code){return new Intl.DisplayNames([language.value],{type:'region'}).of(code)}
function market(){
 const code=country.value
 $('#flag').textContent=code?String.fromCodePoint(...[...code].map(c=>127397+c.charCodeAt(0))):'🌐'
 $('#source').textContent=({IT:'ARI · Italy',AR:'Ajdut · Argentina',IL:'Chief Rabbinate · Israel',CO:'VKC · Colombia'})[code]||''
 $('#browse').textContent=markets[code]?label('directory'):label('search')
 save('country',code)
}
function translate(){
 document.documentElement.lang=language.value
 document.documentElement.dir=language.value==='he'?'rtl':'ltr'
 save('language',language.value)
 const [a,b]=label('title').split('|')
 $('h1').replaceChildren(a,document.createElement('br'),b)
 for(const btn of document.querySelectorAll('[data-action]')){
  const key=btn.dataset.action
  btn.onclick=actions[key]
  if(translations[key]&&key!=='search'){
   const node=[...btn.childNodes].find(n=>n.nodeType===3&&n.textContent.trim())
   if(node)node.textContent=label(key)
  }
 }
 $('#productName').placeholder=label('search')
 $('#productSearch button').textContent=label('submit')
 country.options.length=1
 country.options[0].textContent=label('country')
 const codes='AR AU AT BE BR CA CL CN CO CR CZ DK FI FR DE GR HK HU IN IE IL IT JP MX NL NZ NO PA PE PL PT RO RU ZA ES SE CH TR UA GB US UY'.split(' ')
 for(const code of codes.sort((a,b)=>regionName(a).localeCompare(regionName(b),language.value)))country.add(new Option(regionName(code),code))
 country.value=read('country','')
 market()
}
country.onchange=market
language.onchange=translate
language.value=read('language','en')
translate()
lucide.createIcons()
