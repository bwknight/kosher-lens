// Run on staged data, including reloaded candidates, before any publication.
function valid(s){
  return typeof s==='string'&&/^(?:\d{8}|\d{12,14})$/.test(s)&&!/^0+$/.test(s)&&
    [...s].reverse().reduce((t,x,i)=>t+Number(x)*(i%2?3:1),0)%10===0;
}
function audit({lists,data,italy}){
  const check=(ok,msg)=>{if(!ok)throw Object.assign(Error('Catalog QA: '+msg),{status:400})};
  const seen=new Set();
  for(const [code,rows] of Object.entries(data.codes)){
    check(valid(code)&&code.length===14&&rows.length,'invalid Italian GTIN');
    for(const [i] of rows){
      const k=code+':'+i;
      check(!seen.has(k)&&italy.prodotti[i]?.codici?.some(c=>valid(c)&&c.padStart(14,'0')===code),'ambiguous index link');
      seen.add(k);
    }
  }
  for(const [i,row] of italy.prodotti.entries())for(const c of row.codici||[]){
    if(valid(c))check(seen.has(c.padStart(14,'0')+':'+i),'missing barcode link');
  }
  for(const group of Object.values(data.identities))for(const [code,value] of Object.entries(group))
    check(valid(code)&&valid(value[1])&&value[1].padStart(14,'0')===code,'identity barcode mismatch');
  for(const [code] of data.ajRows)check(valid(code),'invalid Ajdut barcode');
  let expired=0;
  const today=new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Jerusalem'});
  for(const row of lists.IL){
    const m=/^(\d\d)\/(\d\d)\/(\d{4})$/.exec(row[7]);
    check(m,'missing expiry');const iso=m[3]+'-'+m[2]+'-'+m[1];
    check(Number.isFinite(Date.parse(iso))&&new Date(iso).toISOString().startsWith(iso),'invalid expiry');
    if(iso<today)expired++;
  }
  return {links:seen.size,expired};
}
module.exports={valid,audit};
