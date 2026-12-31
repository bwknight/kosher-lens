// The session preference applies to barcode numbers only. A photo always needs a tap.
let autoAIServer='';
async function attachAI(input,n,photo,ticket){
  const server=globalThis.scanLog?.endpoint?.(),country=market;
  const current=()=>ticket===run&&country===market&&dlg.open&&input.isConnected&&server===scanLog.endpoint();
  if(!server||(!n&&!photo))return;
  try{
    const config=await fetch(server+'/api/ai',{cache:'no-store',credentials:'omit',redirect:'error'});
    if(!(await config.json()).enabled||!current())return;
  }catch{return}
  const lang=document.documentElement.lang;
  const tr=(en,he,es)=>lang==='he'?he:lang==='es'?es:en;
  const area=document.createElement('div');
  area.dir=lang==='he'?'rtl':'ltr';
  area.className='aiCheck';
  area.setAttribute('aria-live','polite');
  const target=box.querySelector('#initialResult .verdict')||box.querySelector('.verdict');
  const claim=box.querySelector('#packageClaim');
  const result=box.querySelector('#initialResult');
  if(result)result.after(area);else if(target)target.after(area);else input.before(area);
  function add(tag,text,cls=''){
    const el=document.createElement(tag);el.textContent=text;el.className=cls;area.append(el);return el;
  }
  function button(text,fn){
    const b=add('button',text,'white');b.type='button';b.onclick=fn;return b;
  }
  const privacy=tr('AI sends country and barcode or the chosen photo to OpenAI via KosherLens. Use product-only photos.','בדיקת AI שולחת מדינה וברקוד או תמונה שנבחרה ל־OpenAI דרך KosherLens. צלמו רק את המוצר.','La IA envía país y código o foto elegida a OpenAI mediante KosherLens. Usa solo fotos del producto.');
  const unknown=tr('Kosher status unverified','הכשרות טרם אומתה','Estado kosher sin verificar');
  let conflict=!!labelEvidence(context?.text),busy=false;
  function controls(){
    add('small',privacy);
    if(n){
      const label=add('label',''),toggle=document.createElement('input');
      toggle.type='checkbox';toggle.style.width='auto';toggle.checked=autoAIServer===server;
      toggle.onchange=()=>{autoAIServer=toggle.checked?server:''};
      label.append(toggle,document.createTextNode(tr(' Automatically check unresolved barcodes this session (no photos)',' בדיקה אוטומטית של ברקודים שלא הוכרעו עד סגירת הדף, ללא תמונות',' Revisar automáticamente códigos sin resolver durante esta sesión, sin fotos')));
    }
  }
  function picker(){
    const f=add('input','');f.type='file';f.accept='image/*';f.hidden=true;f.style.display='none';
    button(tr('Photograph ingredients','צילום רשימת הרכיבים','Fotografiar ingredientes'),()=>f.click());
    f.onchange=async()=>{
      const file=f.files[0];if(!file||!current()||busy)return;
      const url=URL.createObjectURL(file);
      try{
        const img=new Image();img.src=url;await img.decode();if(!current()||busy)return;
        area.replaceChildren();controls();
        add('p',tr('Use the complete ingredients list from this same package.','יש לצלם את רשימת הרכיבים המלאה מאותה אריזה.','Usa la lista completa de este mismo envase.'));
        img.style.display="block";img.style.maxWidth='100%';img.style.maxHeight='180px';area.append(img);
        button(tr('Send this label to AI','שליחת התווית ל־AI','Enviar etiqueta a la IA'),()=>send('ingredients',img));
        picker();
      }catch{add('small',tr('Unreadable image','תמונה לא קריאה','Imagen ilegible'))}
      finally{URL.revokeObjectURL(url)}
    };
  }
  function start(){
    area.replaceChildren();controls();
    if(n)button(tr('Check barcode with AI','בדיקת ברקוד עם AI','Consultar código con IA'),()=>send('product'));
    if(photo)button(tr('Send product photo to AI','שליחת תמונת המוצר ל־AI','Enviar foto del producto a la IA'),()=>send('product',photo));
    picker();
  }
  function pixels(src){
    const c=document.createElement('canvas'),width=src.naturalWidth||src.width,height=src.naturalHeight||src.height;
    const scale=Math.min(1,1024/Math.max(width,height));
    const w=c.width=Math.floor(width*scale),h=c.height=Math.floor(height*scale);
    if(Math.min(w,h)<32)throw Error();
    const ctx=c.getContext('2d');ctx.drawImage(src,0,0,w,h);
    const rgba=ctx.getImageData(0,0,w,h).data,data=new Uint8Array(4+3*w*h),view=new DataView(data.buffer);
    view.setUint16(0,w);view.setUint16(2,h);
    for(let i=0,j=4;i<rgba.length;i+=4){data[j++]=rgba[i];data[j++]=rgba[i+1];data[j++]=rgba[i+2]}
    return data;
  }
  async function send(mode,img){
    if(busy||!current())return;
    const initialName=input.value;
    busy=true;area.replaceChildren();
    if(target?.classList.contains('unknown'))target.style.display='';
    if(mode!=='cached')add('p',tr('Checking with AI…','בודק בעזרת AI…','Consultando con IA…'));
    const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),60000);
    try{
      const params=new URLSearchParams({country,barcode:n,mode});
      const res=await fetch(server+'/api/ai?'+params,{method:'POST',credentials:'omit',redirect:'error',signal:abort.signal,
        headers:{'Content-Type':'application/octet-stream','X-AI-Consent':mode==='cached'?'cache-only':'yes'},body:img?pixels(img):new Uint8Array()});
      if(!res.ok)throw Error(String(res.status));
      const data=await res.json();if(!current())return;
      if(data.miss){start();return}
      globalThis.fieldTest?.ai();
      if(data.reviewed){
        area.replaceChildren();
        claim?.replaceChildren();
        if(result)result.hidden=false;
        const code=n||data.code;
        if(!code||!valid(code)){add('p',unknown);return}
        const checkReview=()=>current()&&lookup(code,!!photo,context.q||'',context.text||'',
          {marks:context.marks,evidence:context.evidence},'reviewed');
        if(n)return checkReview();
        add('p',tr('Review found. Confirm the barcode on this package.','נמצאה בדיקה. ודאו שהברקוד תואם לאריזה.','Hay una revisión. Confirma el código del envase.'));
        button(tr('Check printed number','בדיקת המספר המודפס','Comprobar número')+' '+code,checkReview);
        return;
      }
      area.replaceChildren();
      if(data.cached)add('small',tr('Saved result','תוצאה שמורה','Resultado guardado')+' · '+new Date(data.checkedAt).toLocaleString());
      if(data.unclear){
        if(mode==='product'){
          context.warning=true;conflict=true;
          claim?.replaceChildren();
          if(result)result.hidden=false;
        }
        add('p',tr('Unclear or conflicting package. Retry.','האריזה לא ברורה או שיש סתירה. נסו שוב.','Envase dudoso o datos contradictorios.'));
        controls();
        if(photo)button(tr('Send photo to AI','שליחת תמונה ל־AI','Enviar foto a la IA'),()=>send('product',photo));
        picker();return;
      }
      const maker=data.finding==='manufacturer';
      const decision=scanPolicy.decide({code:n,name:data.name,type:'review',status:'Barcode read'},
        {listing:data},{preferences:!!standardReview(),warning:context.warning});
      const listed=decision.basis==='certifier';
      if(data.finding==='listed'&&!listed)add('p',decision.status);
      if((listed||data.finding==='warning')&&claim)claim.replaceChildren();
      if(result)result.hidden=!!claim?.textContent;
      if((listed||maker)&&target?.classList.contains('unknown'))target.style.display='none';
      if(listed||maker){
        context.sourceListing=listed;
        const name=context.label||context.q||n||"Photo";
        save(name,listed?'Kosher listing · Check package':'Manufacturer states kosher · Check package',n,context.q,context.label||'');
      }
      const headline=listed?tr('Kosher · Certifier listing','כשר · רישום גוף כשרות','Kosher · Lista del certificador'):
        maker?tr('Manufacturer states kosher','כשר לפי היצרן','Kosher según el fabricante'):unknown;
      add('strong','AI · '+headline,listed?'verdict yes':'');
      if(listed||maker){
        add('p',tr('Check the package and the conditions below.','בדקו את האריזה ואת התנאים שלהלן.','Comprueba el envase y las condiciones indicadas.'));
        if(data.conditions)add('p',data.conditions).dir='auto';
      }
      if(data.name){
        add('p',data.name).dir='auto';
        if(mode==='product'&&img&&!n&&!data.code&&data.finding==='unknown'&&input.value===initialName){
          const hint=country==='IL'&&typeof israelIndex!=='undefined'&&israelIndex.photoQuery(data.name);
          input.value=hint||data.name;
          input.dispatchEvent(new Event('input',{bubbles:true}));
          if(hint)add('p',ilLocal.saltNote());
        }
        button(tr('Search lists for this name','חיפוש השם במאגרים','Buscar nombre en listas'),()=>{
          input.value=data.name;input.dispatchEvent(new Event('input',{bubbles:true}));input.scrollIntoView();
        });
      }
      if(data.manufacturer)add('small',data.manufacturer).dir='auto';
      if(data.mark)add('p',tr('Possible mark','סמל אפשרי','Posible símbolo')+' · '+data.mark);
      if(!n&&data.code)button(tr('Check printed number','בדיקת המספר המודפס','Comprobar número')+' '+data.code,()=>lookup(data.code));
      if(listed||maker||data.mark)conflict=true;
      if(data.finding==='warning'){context.warning=true;conflict=true}
      if(data.finding==='warning')add('p',tr('Possible alert. Review the source.','התראה אפשרית. בדקו את המקור.','Posible alerta. Consulta la fuente.'));
      for(const url of data.links||[]){
        const a=add('a',new URL(url).hostname);a.href=url;a.target='_blank';a.rel='noopener noreferrer';a.style.display='block';
      }
      if(data.item){
        add('p',data.list).dir='auto';
        add('strong',data.item).dir='auto';
        if(conflict||context?.marks?.length){
          add('p',tr('Conflicting evidence. Check with the certifier.','יש סתירה. יש לבדוק מול גוף הכשרות.','Datos contradictorios. Consulta al certificador.'));
        }else{
          button(tr('I confirm this exact ingredient on this package','אישרתי שהרכיב הזה מופיע במפורש באריזה זו','Confirmo este ingrediente en este envase'),async e=>{
            e.currentTarget.disabled=true;
            if(n){
              const review=await scanLog.productStatus(country,n);
              if(!current())return;
              if(review)return lookup(n);
            }
            if(!current())return;
            const name=context.label||data.name||n||data.item;
            save(name,'Not kosher · '+data.item,n);
            show(tr('Ingredient check','בדיקת רכיבים','Ingredientes'),verdict(tr('Not kosher','לא כשר','No kosher'),data.item,-1)+
              '<p dir="auto">'+esc(name)+'</p><p dir="auto">'+esc(data.list)+'</p><small>'+
              tr('Based on the ingredient you confirmed.','לפי הרכיב שאישרתם על האריזה.','Según el ingrediente que confirmaste.')+'</small>');
          });
        }
      }
      controls();
      if(photo&&!img)button(tr('Send photo to AI','שליחת תמונה ל־AI','Enviar foto a la IA'),()=>send('product',photo));
      picker();
    }catch(e){
      if(!current())return;
      start();if(mode==='cached')return;globalThis.fieldTest?.ai(true);add('p',e.message==='429'?tr('AI limit reached','מכסת ה־AI מוצתה','Límite de IA alcanzado'):
        tr('AI unavailable. Check the label.','בדיקת AI אינה זמינה. בדקו את התווית.','IA no disponible. Comprueba la etiqueta.'));
    }finally{busy=false;clearTimeout(timer)}
  }
  if(n)send(autoAIServer===server?'product':'cached');
  else start();
}
