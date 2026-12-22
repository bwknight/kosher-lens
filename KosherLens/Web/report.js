// A new, explicit selection and consent are required for every upload.
function attachQAReport(box){
  const server=globalThis.scanLog?.endpoint?.(),country=market;
  if(!server||!country)return;
  const root=document.createElement('details');
  root.innerHTML='<summary>Report incorrect recognition</summary>'+
    '<p>Choose a product-only photo you have permission to share. Exclude people and personal details.</p>'+
    '<input type="file" aria-label="Choose a product photo" accept="image/*">'+
    '<canvas hidden></canvas><label><input type="checkbox"> I agree to send this photo and country to the administrator for private scanner tests. Pending photos expire in 14 days, approved examples in 90 days. No training or public sharing.</label>'+
    '<small dir="auto"></small><button type="button" disabled>Send test photo</button><p role="status"></p>';
  const [file,consent]=root.querySelectorAll('input'),send=root.querySelector('button'),preview=root.querySelector('canvas'),notice=root.querySelector('p[role]');
  root.querySelector('small').textContent=server+' · '+country;
  let pixels,seq=0;
  function ready(){send.disabled=!consent.checked||!pixels}
  consent.onchange=ready;
  file.onchange=async()=>{
    const ticket=++seq,f=file.files[0];
    consent.checked=false;preview.hidden=true;pixels=null;notice.textContent='';ready();
    if(!f)return;
    const url=URL.createObjectURL(f);
    try{
      const img=new Image();img.src=url;await img.decode();
      if(ticket!==seq)return;
      const scale=Math.min(1,1280/Math.max(img.width,img.height),Math.sqrt(980000/(img.width*img.height)));
      const w=preview.width=Math.floor(img.width*scale),h=preview.height=Math.floor(img.height*scale);
      if(Math.min(w,h)<32)throw Error();
      const ctx=preview.getContext('2d');ctx.drawImage(img,0,0,w,h);
      const rgba=ctx.getImageData(0,0,w,h).data;
      pixels=new Uint8Array(4+3*w*h);
      const view=new DataView(pixels.buffer);view.setUint16(0,w);view.setUint16(2,h);
      for(let i=0,j=4;i<rgba.length;i+=4){pixels[j++]=rgba[i];pixels[j++]=rgba[i+1];pixels[j++]=rgba[i+2]}
      preview.hidden=false;
    }catch{notice.textContent='Choose another photo.'}
    finally{URL.revokeObjectURL(url)}
  };
  send.onclick=async()=>{
    if(!pixels||!consent.checked||send.disabled)return;
    send.disabled=file.disabled=consent.disabled=true;
    try{
      await scanLog.submitPhoto(pixels,country,server);
      pixels=null;preview.width=1;preview.hidden=true;file.value='';
      notice.textContent='Photo received for review.';
    }catch(e){notice.textContent=e.message;file.disabled=consent.disabled=false;ready()}
  };
  box.append(root);
}
