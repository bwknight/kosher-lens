// No network, DOM or stored scan state in the policy. A listing describes the
// source, not a guarantee about a lot, the shopper's standards or Passover.
const scanPolicy=(()=>{
  function fresh(date,day){
    const age=Date.parse(day)-Date.parse(date);
    return age>=0&&age<=30*86400000;
  }
  function packageListing(pack,day,{marks=[],text='',warning=false,conflict=false}={}){
    if(warning||conflict)return {type:'review',reason:'conflict',status:'Check the label and certification'};
    const row=pack.ilRow||pack;
    const seal=marks.length===1&&marks[0];
    if(pack.peanut||pack.snack||row.key==='osem'){
      if(!fresh(row.date,day))return {type:'review',reason:'expired',status:'Check current manufacturer supervision'};
      if(marks.length&&row.seal&&(!seal||seal.name!==row.seal||!(seal.score>=.85)||
          (pack.peanut&&seal.designation&&seal.designation!=='Pareve')))
        return {type:'review',reason:'seal',status:'Check the exact seal and variety'};
      if(pack.peanut||pack.snack||(row.code&&row.claim)){
        const maker=pack.peanut?'B&D':'Osem';
        return {type:'listed',basis:'manufacturer',status:'Kosher according to '+maker+' · Check seal'};
      }
    }
    if(pack.authority==='Badatz Beit Yosef'&&seal&&seal.name===pack.authority&&seal.score>=.85&&
        (!seal.designation||seal.designation==='Pareve')&&!/חלבי|בשרי|לא\s+כשר|\b(?:dairy|meat|not kosher)\b/i.test(text))
      return {type:'listed',basis:'seal',status:'Matching seal · Check sealed package'};
    return {type:'review',reason:pack.identityOnly?'identity':'conditions',status:pack.shelfStatus||'Product identified · Check Badatz Beit Yosef seal'};
  }
  function decide(detail,review,{italian=false,restricted=false,preferences=false,warning=false}={}){
    const hold=(status,reason)=>({...detail,type:'review',status,reason});
    if(warning)return hold('Check barcode and package · '+warning,'conflict');
    if(review?.unavailable)return hold('Review required · Previous rejection · Retry online','offline');
    if(review?.previousScan)return hold('Review required · Check package','previous-scan');
    if(review?.decision==='not-kosher'){
      if(italian&&detail.type==='listed')return hold('Review required · Sources disagree','conflict');
      return {code:detail.code,name:review.name||detail.name,adminReviewed:true,type:'negative',basis:'admin',status:'✕ Not kosher · Admin'};
    }
    if(review?.listing?.finding==='warning')return hold('Certification warning · Check source','conflict');
    if(preferences&&(detail.type==='listed'||review?.decision==='kosher'||review?.listing))
      return hold('Listed · Check personal requirements','standards');
    if(review?.decision==='kosher'){
      // Supporting evidence must not downgrade a valid listing, or remove conditions.
      if(detail.type==='listed'&&detail.basis)return {...detail,adminReviewed:true};
      if(italian||restricted||detail.reason==='conflict')return hold('Review required · Check package','conditions');
      return {code:detail.code,name:review.name||detail.name,adminReviewed:true,type:'listed',basis:'admin',status:'✓ Kosher · Admin'};
    }
    if(!restricted&&!italian&&detail.type==='review'&&review?.listing?.finding==='listed'&&
       !review.listing.unclear&&review.listing.links?.length){
      const {code}=detail;
      return {code,name:review.listing.name||detail.name,basis:'certifier',type:'listed',
        status:'Certifier listing · '+(review.listing.conditions||'Check package')};
    }
    return detail.status==='Barcode read'?hold('Unverified','unknown'):detail;
  }
  return {fresh,packageListing,decide};
})();
if(typeof module!=='undefined')module.exports=scanPolicy;

function productEvidence(code,pack,photo={}){
  const text=photo.text||'';
  const warning=typeof certificationWarning==='function'&&certificationWarning(text);
  const conflict=pack.peanut&&typeof jarText==='function'&&jarText(text).conflict;
  return {code,name:pack.name,...scanPolicy.packageListing(pack,today(),{...photo,text,warning,conflict})};
}
function codeInfo(code,list,sectionNotes=typeof italy!=="undefined"?italy?.note:null,photo={}){
  const domestic=typeof domesticPackage==="function"&&domesticPackage(code);
  if(domestic)return productEvidence(code,domestic,photo);
  const local=typeof regional==='function'&&regional(code);
  if(local)return {code,name:local.name,status:'Matched by barcode · '+local.authority+' · Check conditions',type:'review'};
  const indexed=globalThis.packCatalog?.get(market,code);
  if(indexed?.kind==='import'&&Number.isInteger(indexed.id)&&market==='IL'&&active(indexed.expires)){
    return {code,name:indexed.name,importRow:indexed.id,restricted:true,type:'review',status:'Import record · Check lot, dates and seal'};
  }
  const rows=typeof byGTIN!=='undefined'&&byGTIN[code.padStart(14,'0')]||[];
  const saved=typeof savedProduct==='function'&&savedProduct(code);
  if(saved&&!rows.length)return {code,name:saved,status:'Saved name · Verify listing',type:'review'};
  const off=typeof catalogIdentity==='function'&&catalogIdentity(code);
  if(off&&!rows.length)return {code,name:off[0],status:'Open Food Facts · Verify listing',type:'review'};
  if(market!=="IT" && rows.length)return {code,name:rows.length===1?rows[0][1]:code,status:"Italian catalog · Identity only · Check local source",type:"review"};
  if(!rows.length&&indexed)return {code,name:indexed.name,catalogName:indexed.name,type:'review',
    restricted:indexed.kind!=='identity',status:'Product identified · Check current listing'};
  if(rows.length!==1)return {code,name:code,status:rows.length?'Several listings':'Barcode read',type:'review'};
  const [i,name]=rows[0],p=list?.[i];
  const listed=market==='IT'&&p&&barcodeIds([p],code).length&&unconditionalItalianRecord(p,sectionNotes);
  return {code,name,status:listed?'Matched · Listed by ARI':'Matched by barcode · Check',type:listed?'listed':'review',basis:listed?'registry':null};
}
function resolveScan(detail,review,photo={}){
  const code=detail.code;
  const domestic=typeof domesticPackage==='function'&&domesticPackage(code);
  const italian=market==='IT'&&typeof byGTIN!=='undefined'&&byGTIN[code.padStart(14,'0')]?.length;
  const restricted=(domestic&&!domestic.identityOnly)||(typeof regional==='function'&&regional(code))||detail.restricted;
  const preferences=typeof standardReview==='function'&&standardReview();
  const warning=photo.warning||((typeof certificationWarning==='function'&&certificationWarning(photo.text||''))?'Certification warning':'');
  const result=scanPolicy.decide(detail,review,{italian,restricted,preferences,warning});
  if(photo.confirmed&&!preferences&&!warning&&!italian&&!restricted&&!review?.decision&&
     ['identity','unknown'].includes(result.reason)&&typeof labelMatch==='function'){
    const mark=labelMatch({...photo,n:code});
    if(mark)return {...result,type:'listed',basis:'label',reason:'label',
      status:'Kosher according to label · '+mark.name+' · '+mark.designation};
  }
  return result;
}
