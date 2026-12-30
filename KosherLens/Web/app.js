const $ = (s) => document.querySelector(s),
  dlg = $("dialog"),
  box = $("#content"),
  esc = (s) =>
    String(s ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
const link = (u, t) =>
    '<a target="_blank" rel="noopener noreferrer" href="' +
    u +
    '">' +
    t +
    "</a>",
  button = (t, fn, c = "white") =>
    '<button class="' + c + '" onclick="' + fn + '">' + t + "</button>";
let run = 0,
  stream,
  worker,
  hist = [],
  idx,
  found;
try {
  hist = JSON.parse(localStorage.kosherLens || "[]");
} catch {}
function stop() {
  if(typeof stopDiagnostics==="function")stopDiagnostics();
  run++;
  cancelVisual?.();
  stopShelfWorker();
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  worker?.terminate();
  worker = null;
}
dlg.onclose = () => {
  // The browser may deliver a previous close after the next scan has opened.
  if(dlg.open)return;
  endShelf();
  stop();
  original = photoSource = null;
};
window.addEventListener("pagehide", stop);
document.addEventListener?.("visibilitychange",()=>{
  if(document.hidden&&stream){
    stop();
    if(dlg.open)show("Camera paused","<p>Camera stopped while the app was in the background. Reopen the scanner to resume.</p>");
  }
});
function show(title, body, authority = null) {
  stop();
  dlg.classList.remove("wideShelf");
  box.innerHTML =
    (shelfSession?.active>=0 ? button("← Back to shelf","shelfReturn()","backShelf") : "") +
    '<h2 id="heading">' +
    esc(title) +
    "</h2>" +
    (market
      ? '<div class="provider">' +
        esc(area().name) +
        " · " +
        esc(authority || area().authority) +
        "</div>"
      : "") +
    (["Compare your package","Product check","Product identified","Check the sealed package","Scan a shelf","Live shelf view","Package check"].includes(title)?standardReview():"") + body;
  if(typeof attachQAReport==='function' && box.querySelector('.verdict,.registryVerdict,#term'))attachQAReport(box);
  if (!dlg.open) dlg.showModal();
  dlg.scrollTop = 0;
  if (!box.querySelector(".verdict")) box.querySelector("input")?.focus();
}
function guide() {
  show(
    "Kosher symbol guide",
    "<p>Look for the full certifier’s mark near the ingredients. These text descriptions help identify common marks.</p>" +
      [
        ["Ⓤ", "OU", "A U inside a circle. A plain OU usually means pareve."],
        ["OU-D", "Dairy", "OU with a D can also indicate dairy equipment."],
        ["OU-P", "Passover", "P beside the OU means Passover, not pareve."],
        [
          "כשר",
          "Kosher",
          "Look for the supervising agency. חלבי means dairy, בשרי meat and פרווה pareve.",
        ],
      ]
        .map(
          ([a, b, c]) =>
            '<div class="row"><b style="width:70px;font-size:1.15rem">' +
            a +
            '</b><div><strong style="font-size:1rem">' +
            b +
            "</strong><small>" +
            c +
            "</small></div></div>",
        )
        .join("") +
      "<p>A plain K is ambiguous. Check the exact item in the " +
      official() +
      ".</p>" +
      (market
        ? button("Check a label", "photo()", "primary")
        : button("Choose a country", "photo()", "primary")),
  );
}
function manual(sample = false) {
  show(
    "Enter barcode",
    '<form id="form"><label for="code">Number below the barcode</label><input id="code" inputmode="numeric" autocomplete="off" placeholder="8, 12, 13 or 14 digits" value="' +
      (sample ? "8005613000005" : "") +
      '"><small id="err" role="alert"></small><button class="primary">Check product</button></form>' +
      (market === "IT" ? button("Try an Italian barcode", "manual(true)") : ""),
  );
  $("#form").onsubmit = (e) => {
    e.preventDefault();
    let n = $("#code").value.replace(/[\s-]/g, "");
    if (valid(n)) lookup(n,false,"","",null,sample?"skip":"manual");
    else
      $("#err").textContent =
        "Invalid barcode. Check every digit, including the last one.";
  };
}
function valid(n) {
  return (
    typeof n==="string" && /^(?:\d{8}|\d{12,14})$/.test(n) &&
    !/^0+$/.test(n) &&
    [...n].reverse().reduce((s, x, i) => s + Number(x) * (i % 2 ? 3 : 1), 0) %
      10 ===
      0
  );
}
function photo() {
  if (!market) {
    dlg.close();
    picker.focus();
    return;
  }
  show(
    "Take a photo",
    "<p>Photograph the front of the package. Include the brand, flavor and size, or take a close-up of the barcode.</p>" +
      button("Open camera", "pick('snap')", "primary") +
      button("Choose photo", "pick('file')") +
      "<details><summary>Try sample images</summary>" +
      button("Read a barcode image", "example(true)") +
      button("Read a label image", "example(false)") +
      button("Compare a vanilla variant", "example(2)") +
      "</details>",
  );
}
function pick(id) {
  let f = document.getElementById(id);
  f.value = "";
  f.click();
}
for (let el of [$("#file"), $("#snap")])
  el.onchange = () => {
    if (el.files[0]) {
      readPhoto(el.files[0]);
      el.value = "";
    }
  };
const reader = new ZXingBrowser.BrowserMultiFormatOneDReader();
function decode(c) {
  try {
    let n = reader.decodeFromCanvas(c).getText();
    return valid(n) ? n : "";
  } catch {
    return "";
  }
}
async function toggleTorch(el) {
  const on = el.getAttribute("aria-pressed") !== "true";
  try {
    await stream.getVideoTracks()[0].applyConstraints({advanced:[{torch:on}]});
    el.setAttribute("aria-pressed",String(on));
  } catch { el.hidden=true; }
}
async function scan(samePackage=false) {
  const previous=samePackage ? context : null;
  if(!samePackage && shelfSession)shelfSession.active=-1;
  show(
    "Scan barcode",
    '<div class="lens"><video autoplay playsinline muted></video><div class="aim"></div>'+
      '<button id="torch" hidden aria-pressed="false" onclick="toggleTorch(this)">Flash</button>'+
      '<span>Align barcode in frame</span></div>'+
      '<div class="modes"><strong>Barcode</strong>'+button("Photo","photo()","mode")+button("Shelf","startShelf()","mode")+'</div>'+
      '<small>Keep both ends visible with space around them.</small>'+
      button("Enter barcode manually", "manual()") + button("Search products","search()"),
  );
  let t = run,
    v = $("video"),
    c = document.createElement("canvas");
  try {
    let st = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" }, width: { ideal: 1600 } },
      audio: false,
    });
    if (run !== t) {
      st.getTracks().forEach((k) => k.stop());
      return;
    }
    stream = st;
    v.srcObject = st;
    if (st.getVideoTracks?.()[0]?.getCapabilities?.().torch) $("#torch").hidden=false;
    await v.play();
    let attempts=0;
    function frame() {
      if (t !== run) return;
      if (v.videoWidth) {
        c.width = v.videoWidth;
        // Periodically restore the full frame for upright codes cut by the guide.
        const wide=++attempts%3===0;
        c.height = wide?v.videoHeight:Math.floor(v.videoHeight * 0.55);
        c.getContext("2d").drawImage(
          v,
          0,
          (v.videoHeight - c.height) / 2,
          c.width,
          c.height,
          0,
          0,
          c.width,
          c.height,
        );
        let n = wide ? decode(turn(c)) || decode(c) : decode(c);
        if(!n && wide && attempts%9===0 && typeof photoBarcode==="function")n=photoBarcode(c).code;
        if (n) return lookup(n,!!previous?.fromPhoto,previous?.q||"",previous?.text||"",previous);
      }
      setTimeout(frame, 230);
    }
    frame();
  } catch {
    if (run === t)
      show(
        "Camera unavailable",
        "<p>Allow camera access in your browser or choose a photo of the barcode.</p>" +
          button("Use photo", "photo()", "primary") +
          button("Enter manually", "manual()"),
      );
  }
}
let original, photoSource, packageMarks=[];
function enhance(c) {
  let copy = document.createElement("canvas");
  copy.width = c.width;
  copy.height = c.height;
  let g = copy.getContext("2d");
  g.drawImage(c, 0, 0);
  let d = g.getImageData(0, 0, c.width, c.height),
    a = d.data,
    h = new Uint32Array(256);
  for (let i = 0; i < a.length; i += 4) {
    a[i] = 0.299 * a[i] + 0.587 * a[i + 1] + 0.114 * a[i + 2];
    h[a[i]]++;
  }
  let count = a.length / 4,
    lo = 0,
    hi = 255,
    total = 0;
  while (lo < 253 && (total += h[lo]) < count * 0.025) lo++;
  total = 0;
  while (hi > lo + 1 && (total += h[hi]) < count * 0.025) hi--;
  for (let i = 0; i < a.length; i += 4)
    a[i] = a[i + 1] = a[i + 2] = ((a[i] - lo) * 255) / (hi - lo);
  g.putImageData(d, 0, 0);
  return copy;
}
function turn(c) {
  let r = document.createElement("canvas");
  r.width = c.height;
  r.height = c.width;
  let g = r.getContext("2d");
  g.translate(r.width, 0);
  g.rotate(Math.PI / 2);
  g.drawImage(c, 0, 0);
  return r;
}
function crop() {
  if (!original) return photo();
  show(
    "Focus on the name",
    '<p>Drag a box around the brand, product name, flavor and size.</p><canvas id="crop"></canvas>' +
      button("Read selection", "readPhoto(original,selection)", "primary") +
      button("Rotate photo", "rotatePhoto()") +
      button("Use another photo", "photo()"),
  );
  let c = $("#crop"),
    g = c.getContext("2d");
  c.width = original.width;
  c.height = original.height;
  g.drawImage(original, 0, 0);
  window.selection = null;
  let start;
  function point(e) {
    let b = c.getBoundingClientRect();
    return [
      Math.max(
        0,
        Math.min(c.width, ((e.clientX - b.left) * c.width) / b.width),
      ),
      Math.max(
        0,
        Math.min(c.height, ((e.clientY - b.top) * c.height) / b.height),
      ),
    ];
  }
  c.onpointerdown = (e) => {
    start = point(e);
    c.setPointerCapture(e.pointerId);
  };
  c.onpointermove = (e) => {
    if (!start) return;
    let [a, b] = start,
      [x, y] = point(e),
      rect = [Math.min(a, x), Math.min(b, y), Math.abs(x - a), Math.abs(y - b)];
    g.drawImage(original, 0, 0);
    window.selection = null;
    if (rect[2] < 22 || rect[3] < 22) return;
    window.selection = rect;
    g.fillStyle = "#04122799";
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(original, ...rect, ...rect);
    g.strokeStyle = "#3eaaff";
    g.lineWidth = c.width / 110;
    g.strokeRect(...rect);
  };
  c.onpointerup = c.onpointercancel = () => (start = null);
  window.rotatePhoto = () => {
    original = turn(original);
    crop();
  };
}
function photoCodes(text,decoded=''){
  const ids=new Map();
  if(valid(decoded))ids.set(decoded.padStart(14,'0'),decoded);
  for(const line of text.split(/\r?\n/)){
    // Require a label for short OCR codes so a date cannot act as an EAN-8.
    const match=line.trim().match(/^(?:(EAN(?:[- ]?(?:8|13))?|GTIN(?:[- ]?14)?|UPC|Barcode|ברקוד)\s*[:#]\s*)?([\d \t-]+)$/i);
    if(!match)continue;
    const code=match[2].replace(/[ \t-]/g,'');
    if((code.length>=12||match[1])&&valid(code)&&!ids.has(code.padStart(14,'0')))
      ids.set(code.padStart(14,'0'),code);
  }
  return [...ids.values()];
}
function multiplePhotoCodes(){
  return show("Multiple barcodes",button("Crop &amp; retry","crop()","primary")+button("Scan barcode","scan()"));
}
async function readPhoto(f, rect) {
  if(!rect)globalThis.scanLog?.begin("photo");
  show(
    "Reading photo…",
    '<canvas></canvas><p id="progress" role="status">Looking for a barcode…</p>',
  );
  let t = run, knownPhoto;
  photoSource = null;
  packageMarks=[];
  try {
    if (f instanceof Blob) {
      let im = new Image(),
        url = URL.createObjectURL(f);
      im.src = url;
      try {
        await im.decode();
      } finally {
        URL.revokeObjectURL(url);
      }
      if (t !== run) return;
      original = document.createElement("canvas");
      let factor = Math.min(1, 3100 / Math.max(im.width, im.height));
      original.width = im.width * factor;
      original.height = im.height * factor;
      original
        .getContext("2d")
        .drawImage(im, 0, 0, original.width, original.height);
    }
    let c = $("canvas"),
      bounds = rect || [0, 0, original.width, original.height],
      scale = Math.min(3, 1850 / Math.max(bounds[2], bounds[3]));
    c.width = bounds[2] * scale;
    c.height = bounds[3] * scale;
    c.getContext("2d").drawImage(original, ...bounds, 0, 0, c.width, c.height);
    photoSource = c;
    packageMarks=safeDetect(c);
    let gray = enhance(c),
      n = decode(c) || decode(turn(c)) || decode(gray) || softEAN(c) || softEAN(turn(c));
    const source=rect?c:original;
    const located=typeof photoBarcode==='function' ? photoBarcode(source):{};
    if(located.multiple||(located.code&&n&&located.code.padStart(14,'0')!==n.padStart(14,'0')))return multiplePhotoCodes();
    n=n||located.code;
    if(n){
      let label="";
      const readSeal=packageMarks.length>0;
      if(readSeal || (market==="IL" && located.zone && !located.zone.vertical && (!located.code||located.code===n))){
        const panel=readSeal?c:labelAboveBars(source,located.zone);
        if(panel){
          $("#progress").textContent="Reading the label…";
          try{
            const w=await Tesseract.createWorker(readSeal?(market==="IL"?["heb","eng"]:"eng"):"heb",1,{
              workerPath:location.origin+"/worker.min.js",corePath:location.origin+"/tesseract-core-lstm.wasm.js",
              langPath:location.origin,workerBlobURL:false});
            if(t!==run)return w.terminate();
            worker=w;
            await w.setParameters({tessedit_pageseg_mode:readSeal?"11":"6"});
            label=(await w.recognize(panel)).data.text;
          }catch{/* OCR is optional. Preserve the decoded barcode. */}
          if(t!==run)return;
        }
      }
      if(photoCodes(label,n).length>1)return multiplePhotoCodes();
      return lookup(n,true,"",label);
    }
    if(market==="CO" && typeof coCatalog!=="undefined"){
      const visual=catalogPhoto(c);
      if(visual){
        const cup=visual.q==="Alpina Baby Papilla";
        const reason=cup
          ? "Looks like the red cup. Check the flavor printed below Papilla."
          : "The Noel logo is visible. Enter the product and variety for a VKC search.";
        knownPhoto={q:visual.q,reason};
      }
    }
    $("#progress").textContent = "Reading the label…";
    let lang = {
        AL: "sqi",
        AR: "spa",
        CO: "spa",
        IT: "ita",
        IL: "heb",
        CH: "deu",
        AT: "deu",
        NL: "nld",
        FR: "fra",
        CA: "fra",
      }[market],
      langs = lang ? [lang, "eng"] : ["eng"],
      pass = 1;
    let w = await Tesseract.createWorker(langs, 1, {
      workerPath: location.origin + "/worker.min.js",
      corePath: location.origin + "/tesseract-core-lstm.wasm.js",
      langPath: location.origin,
      workerBlobURL: false,
      logger: (m) => {
        if (run === t && m.status === "recognizing text")
          $("#progress").textContent =
            "Reading label · Pass " +
            pass +
            " of 2 · " +
            Math.round(m.progress * 100) +
            "%";
      },
    });
    if (run !== t) return w.terminate();
    worker = w;
    let passes = [],
      texts = [];
    const native = !rect && original.width<c.width && original.height>=400 ? original : c;
    for (let img of [native, gray]) {
      await w.setParameters({ tessedit_pageseg_mode: pass === 1 ? "11" : "6" });
      let { data } = await w.recognize(img, {}, { text: true, blocks: true });
      if (t !== run) return;
      passes.push(readLines(data));
      texts.push(data.text);
      pass++;
    }
    let text = [
      ...new Set(
        texts
          .join("\n")
          .split("\n")
          .map((s) => s.trim())
          .filter(Boolean),
      ),
    ].join("\n");
    text=text.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,"");
    const codes=photoCodes(text);
    if(codes.length>1)return multiplePhotoCodes();

    if(knownPhoto && !codes.length)
      return checkName(knownPhoto.q,"",text,"",knownPhoto.reason,true,true,true,packageMarks,knownPhoto.q);
    if(market==="CO" && !codes.length && !rect && !/\b(?:no|nº)\.?\s*\d+/i.test(text)){
      $("#progress").textContent="Checking the central package…";
      try {
        const lines=await panelScan(native,w);
        if(t!==run)return;
        if(lines){
          const list=await loadList();
          if(t!==run)return;
          const family=catalogFamily(lines,list.map(r=>r.brand));
          if(family)return checkName(family,"",lines.join("\n"),"",
            "Possible product family. The flavor is unclear. Crop the cup or enter the exact variety. Nearby captions cannot confirm kosher status.",true,true);
        }
      } catch {
        if(t!==run)return;
      } finally {
        if(t===run)await w.setParameters({tessedit_char_whitelist:""});
      }
    }
    let logo = "";
    if (/(?:\bN[°ºo02.]*|פא|#|№)\s*\d{1,3}\b/i.test(text)) {
      $("#progress").textContent = "Checking logo and pack size…";
      const strip = logoStrip(native);
      if (strip) {
        if (lang) await w.reinitialize("eng", 1);
        await w.setParameters({tessedit_pageseg_mode:"7",tessedit_char_whitelist:"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"});
        logo = (await w.recognize(strip)).data.text.trim();
        if(run!==t)return;
        if(logo)text+="\n"+logo;
      }
      if (!/^\s*[1-9]\d*\s*(?:g|kg|ml|oz)\b/im.test(text)){
        await w.setParameters({tessedit_pageseg_mode:"11",tessedit_char_whitelist:"0123456789kgmlGL"});
        let bottom=await w.recognize(native,{rectangle:{left:0,top:Math.floor(native.height*.83),width:native.width,height:Math.floor(native.height*.17)}});
        if(run!==t)return;
        text+='\n'+bottom.data.text;
      }
    }
    let q = numberedLabel(text,logo) || labelName(passes);
    const standalone=passes.flat().filter(l=>l.c>55 && /^(?:milk|dark|white|fondente|latte|chocolate|vanilla|vainilla|\d+\s*(?:g|kg|ml|oz))$/i.test(l.name));
    if(!numberedLabel(text,logo))for(const {name} of standalone){
      if(!norm(q).includes(norm(name)))q=(q+" "+name).trim();
    }
    if (codes.length === 1) return lookup(codes[0], true, q, text);
    if(market==='IL'&&!codes.length&&typeof israelIndex!=='undefined'){
      const hint=israelIndex.photoQuery(text,native);
      if(hint)return checkName(hint,'',text,'','',true);
    }
    return checkName(q, "", text || "No clear text", "", "", true, false, weakLabel(q,passes));
  } catch {
    if(t===run && knownPhoto)return checkName(knownPhoto.q,"","","",knownPhoto.reason,true,true);
    if(t===run && photoSource)
      return checkName("", "", "Text recognition unavailable", "", "", true, false, true);
    if (t === run)globalThis.scanLog?.save("","Unverified","");
    if (t === run)
      show(
        "Could not read photo",
        "<p>Try a close-up of the package or enter the barcode manually.</p>" +
          button("Try again", "photo()") +
          button("Enter barcode", "manual()"),
      );
  }
}
async function unpack(file) {
  let r = await fetch(file + ".bin");
  if (!r.ok) throw Error();
  return new Response(
    r.body.pipeThrough(new DecompressionStream("gzip")),
  ).json();
}
const today = () =>
  new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Jerusalem" });
function active(d, day = today()) {
  const match=typeof d==="string"&&/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(d);
  if(!match)return false;
  const iso=match[3]+"-"+match[2]+"-"+match[1];
  if(iso<day)return false;
  const date=new Date(iso+"T00:00:00Z");
  return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===iso;
}
const markets = {
  AL: [
    "Albania",
    "OU Kosher",
    "https://oukosher.org/product-search/",
    "OU-marked packages only · No verified local list",
    "copy",
  ],
  IN: [
    "India",
    "OK Kosher India",
    "https://indiakoshercertification.in/consumers/kosher-food-guide/",
    "Guided product search · OK symbol",
    "?search-area=Products&S=",
  ],
  MT: [
    "Malta",
    "Chabad Jewish Center of Malta",
    "https://www.jewishmalta.com/templates/articlecco_cdo/aid/5393685/jewish/Kosher-list.htm",
    "Guided photo and symbol check",
    "copy",
  ],
  AR: [
    "Argentina",
    "Ajdut Kosher",
    "https://kosher.org.ar/listakosher",
    "Live directory · Guided check",
    "/",
  ],
  IL: [
    "Israel",
    "Chief Rabbinate of Israel",
    "https://data.gov.il/he/datasets/rabanot/mazon",
    "Import register, manufacturers and local directories",
  ],
  IT: [
    "Italy",
    "Italian Rabbinical Assembly (ARI) / UCEI",
    "https://www.comunitaebraicabologna.it/it/cultura/casherut/prodotti-kosher",
    "Barcode lookup · Name suggestions",
  ],
  AT: [
    "Austria",
    "Misrachi Österreich",
    "https://misrachi.at/index.php/koscher-in-wien/2-kosher-guide-der-misrachi-oesterreich",
    "Current guide · Manual check",
    "copy",
  ],
  CO: [
    "Colombia",
    "Vaad HaKashrut Colombia (VKC)",
    "https://koshervkc.com/productos/",
    "Product list · Name suggestions",
  ],
  CA: [
    "Canada",
    "Kashruth Council of Canada (COR)",
    "https://cor.ca/consumers/kosher-product-search/",
    "Guided directory check",
    "copy",
  ],
  FR: [
    "France",
    "Consistoire de Paris",
    "https://www.consistoire.org/pdf/Produits2026-2027.pdf",
    "Guided PDF check",
    "pdf",
  ],
  NL: [
    "Netherlands",
    "NIK Kasjroetlijst",
    "https://kasjroet.nik.nl/nl",
    "Guided directory check",
    "/search?query=",
  ],
  CH: [
    "Switzerland",
    "IRG Zürich Rabbinate",
    "https://www.irgz.ch/koscherliste/",
    "Current guide · Manual check",
    "copy",
  ],
  GB: [
    "United Kingdom",
    "London Beth Din (KLBD)",
    "https://isitkosher.uk/",
    "Guided directory check",
    "#",
  ],
  US: [
    "United States",
    "Orthodox Union (OU Kosher)",
    "https://oukosher.org/product-search/",
    "Guided directory check",
    "copy",
  ],
};
const picker = $("#country"),
  area = () => {
    let [name, authority, url, mode, kind] = markets[market];
    return { name, authority, url, mode, kind };
  },
  official = () =>
    market ? link(area().url, area().authority) : "local certifier";
const matchIndexes = {};
let market = "",
  italy,
  context;
for (let [k, m] of Object.entries(markets).sort((a, b) =>
  a[1][0].localeCompare(b[1][0]),
))
  picker.add(new Option(m[0], k));
function change() {
  stop();
  endShelf();
  original=photoSource=null; packageMarks=[];
  market = picker.value;
  const flag=document.getElementById?.("flag");
  if(flag)flag.textContent=market ? String.fromCodePoint(...[...market].map(c=>127397+c.charCodeAt(0))) : "◎";
  if(market==="IL")globalThis.ilLocal?.load();
  context = null;
  globalThis.scanLog?.resume(null);
  found = "";
  hist = [];
  try {
    hist = JSON.parse(localStorage.getItem("kl-" + market) || "[]");
  } catch {}
  document
    .querySelectorAll(
      "#productSearch input,#productSearch button,.actions button,.shelfStart,.manual,.grid button:first-child,nav button:first-of-type",
    )
    .forEach((b) => (b.disabled = !market && b.id!=="shareControl"));
  $("#source").innerHTML = market ? official() + " · " + area().mode : "";
  $("#browse").textContent = market
    ? area().authority
    : "Choose a country above to search";
}
picker.onchange = change;
picker.value = "";
change();
function save(name, state, code = "", query = "", reportName = name) {
  const scanEvent=globalThis.scanLog?.save(reportName,state,code);
  hist = [
    { name, state, code, query, scanEvent, entry:context?.entry, date:new Date().toISOString() },
    ...hist.filter((h) => h.name !== name || h.code !== code),
  ].slice(0, 25);
  try {
    localStorage.setItem("kl-" + market, JSON.stringify(hist));
  } catch {}
}
function historyList() {
  show(
    "History",
    hist.length || confirmedExamples().length
      ? (confirmedExamples().length?button("Export saved examples","exportExamples()"):"") + hist
          .map((h, i) =>
            button(
              esc(h.name) +
                "<small>" +
                esc(h.state + " · " + (h.code || h.query)) +
                "</small>",
              "revisit(" + i + ")",
              "item",
            )+(globalThis.scanLog?.reportButton(h,i)||""),
          )
          .join("") + button("Clear history and saved examples", "clearAll()")
      : "<p>Your last 25 checks in this country will appear here.</p>" +
          button("Scan barcode", "scan()", "primary"),
  );
}
function clearAll() {
  hist = [];
  try {
    localStorage.removeItem("kl-" + market);
    localStorage.removeItem("examples-"+market);
  } catch {}
  historyList();
}
function revisit(i) {
  let h = hist[i];
  if (h.code) lookup(h.code,false,"","",null,"skip");
  else search(h.query || h.name);
}
function help() {
  show(
    "How it works",
    "<p>Choose the country where the product was sold. A barcode prefix does not determine the market. The dropdown includes local lists, which may cover only part of each market. India uses OK Kosher India’s international product directory. Check the OK symbol and designation on the package. Malta uses Chabad’s photo list. Albania uses the international OU directory for packages bearing the OU mark. No Albanian product list has been verified.</p><h3>In-app checks</h3><p>Italy uses the 5786 / 2026 ARI and UCEI list. Barcode links by " +
      link(markets.IT[2], "Comunità Ebraica di Bologna") +
      " and Open Food Facts are available as " +
      link("italy.json", "original data") +
      " under " +
      link("https://opendatacommons.org/licenses/odbl/1-0/", "ODbL") +
      ". Israel uses the " +
      link(markets.IL[2], "Chief Rabbinate import register") +
      " dated "+esc(listVersions.IL.date)+". It has no barcode field. For Colombia, visual references and vocabulary from the Bogotá list help identify packages. Only VKC records are used for current checks. Colombia uses the " + link(markets.CO[2], "VKC product list") + " dated 14 Dec 2026. It has no barcode field and coverage is incomplete. All three lists are snapshots. Check for updates and compare every package condition.</p><h3>Guided checks</h3><p>Argentina includes a limited set of Ajdut barcodes. In Argentina, open Ajdut Kosher to search by barcode or name and confirm the exact entry. For other markets, open the authority’s directory or PDF and compare the exact entry. The app records what you confirm. A missing record never means non-kosher.</p><h3>Shelf mode · Beta</h3><p>Live view detects barcodes and suggests package names while the camera is steady. Suggestions are temporary and may move between similar packages. Freeze or upload a photo to review detected packages in groups of 30. Package boxes come from the shelf detector or the simpler fallback and can be adjusted. Check shelf tags against the package. Green indicates an eligible barcode listing or your own confirmation. Orange asks for review. Gray is unknown. Red is reserved for an explicit negative result you confirmed. Closing the shelf removes the image.</p><h3>Visual suggestions</h3><p>For photos without a barcode, MobileNet compares packaging on this device against Italian catalog photos, Open Food Facts examples and your saved references. Guided markets also get a visual check. Similar packaging can have different contents. Choose a suggestion to search your selected country. Appearance alone never confirms kosher status.</p>"+dataCredit()+"<h3>Privacy</h3><p>The package library can request a name and photo from Open Food Facts by barcode. Optional corrections and visual fingerprints stay on this device. Export or erase them through History. Symbol suggestions use experimental local detection and never certify a package. Optional AI checks send the selected package photo or barcode and country through the server to OpenAI for identification and source search. Photos are otherwise read locally with English and an additional language where supported. Argentina sends the search term to Ajdut when you open its directory. Other unmatched barcodes go to " +
      link("https://world.openfoodfacts.org/", "Open Food Facts") +
      " (ODbL) for identification only. A guided search can send the query to your chosen authority when you open its link. Your history is local. Each new scan and selected listing sends a product report to the admin dashboard for 90 days. See Dashboard sync for details.</p><p>For everyday use only. Check current alerts and consult your rabbi if unsure.</p>",
  );
}
const again = button("Scan next product", "scan()", "primary");
let colombia;
function verdict(state,reason,status=0){
  return '<div role="status" class="status verdict '+(status===1?'yes':status===-1?'no':'unknown')+'">'+
    esc(state)+'<small>'+esc(reason)+'</small></div>';
}

async function loadList() {
  if (market === "CO") {
    if (!colombia) colombia = await (await fetch("colombia.json")).json();
    return colombia;
  }
  if (market === "IT") {
    if (!italy) {
      let r = await fetch("italy.json");
      italy = await r.json();
    }
    return italy.prodotti;
  }
  if (!idx) idx = await unpack("index");
  return idx;
}
const norm = (s) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\d]+/gu, " ")
    .trim();
function title(x) {
  if (market === "CO") return [x.brand,x.name].filter(Boolean).join(" · ");
  return market === "IT"
    ? [x.marca, x.nome, x.formato].filter(Boolean).join(" · ")
    : x[0] || x[1];
}
// Older offline catalogs require a chunk lookup for importer and origin.
let importSearchPromise;
function registryAligned(row,r){
  if(!row||!r||r.length!==14||![4,6].includes(row.length))return false;
  return row.every((value,i)=>value===r[[0,1,2,7,3,4][i]]);
}
function importSearchRows(index){
  if(index.every(row=>row.length===6))return index;
  if(!importSearchPromise){
    importSearchPromise=(async()=>{
      const result=index.slice();
      for(let base=0;base<index.length;base+=4000){
        const starts=[base,base+1000,base+2000,base+3000].filter(i=>i<index.length);
        await Promise.all(starts.map(async start=>{
          const records=await unpack("r"+start/1000);
          if(records.length!==Math.min(1000,index.length-start))throw Error("Registry size mismatch");
          records.forEach((r,j)=>{
            const row=index[start+j];
            if(!registryAligned(row,r))throw Error("Registry row mismatch");
            result[start+j]=[...row,r[3],r[4]];
          });
        }));
      }
      return result;
    })().catch(()=>{importSearchPromise=null;return index});
  }
  return importSearchPromise;
}
function sugatImporter(row){return norm(row[4]||"").split(" ").includes("סוגת")}
function importSearchKey(row){return [row[0],row[1],row[2],row[4],row[5],sugatImporter(row)?"Sugat":""].filter(Boolean).join(" ")}
function candidate(x, i) {
  return button(
    esc(title(x)) +
      '<small dir="auto">' +
      esc(
        market === "IT"
          ? x.tipologia + " · " + x.hekhsher
          : market === "CO" ? [x.status,x.category,x.maker].filter(Boolean).join(" · ")
          : [x[1],x[2]&&"Manufacturer: "+x[2],x[4]&&"Importer: "+x[4],x[5]&&"Origin: "+x[5],typeof supervisorAt==="function"&&supervisorAt(i)].filter(Boolean).join(" · "),
      ) +
      "</small>",
    "record(" + i + ")",
    "item",
  );
}
// Domestic factory listings supplement the import register. Never infer a flavor or GTIN.
const localIceCream={
  name:"Ben & Jerry’s ice cream",hebrew:"גלידת בן אנד ג׳ריס",
  authority:"Badatz Beit Yosef",source:"https://www.badatz.biz/biz/בן-אנד-גריס/",
  reviewed:"2026-12-21",
};
function isLocalIceCream(query){
  const key=norm(query.replace(/['’‘׳`]/gu,""));
  return market==="IL"&&/(?:^| )(?:ben ?(?:(?:and|n) ?)?jerrys?|בן ?(?:(?:אנד|ו) ?)?גריס?)(?: |$)/u.test(key);
}
function openIceCreamListing(){
  if(!context||!isLocalIceCream(context.q))return;
  const {name,hebrew,authority,source,reviewed}=localIceCream;
  const {n,fromPhoto}=context;
  context.exact=false;
  context.selected=name;
  context.until="";
  context.entry={country:market,source,date:reviewed,barcodes:[]};
  context.summary="Be’er Tuvia · Check dairy or pareve on the sealed package.";
  context.localSource=link(source,authority);
  if(!n&&!fromPhoto)globalThis.scanLog?.selectListing(name,true);
  else save(name,"Kosher listing · Check package",n,name);
  show("Check your ice cream",
    '<div class="status yes registryVerdict"><div>Kosher factory listing<small>Sealed packages with the Badatz Beit Yosef seal only</small></div></div>'+
    '<h3>'+esc(name)+'</h3><small dir="rtl">'+esc(hebrew)+'</small>'+
    '<p>For ice cream made in Be’er Tuvia, Israel. Check the tub for the בד״ץ בית יוסף seal and the dairy or pareve designation. This listing does not verify a specific flavor, imported tub or scoop shop.</p>'+
    context.localSource+'<small>Factory listing checked '+reviewed+'</small>'+
    (globalThis.scanLog?.deliveryStatus(n||"")||"")+
    button("I checked the factory, seal and designation","finish(1)","primary")+
    button("Unsure or different package","finish(0)")+
    button("Back to search","back()"),authority);
}
// Osem's product pages give supervision by variety. Package codes identify size only.
// https://www.osem-nestle.co.il/sites/site.prod.osem-nestle.co.il/files/2023-04/תקנון%20מבצע%20חטיפים%20קנה%20קבל.pdf#page=5
const osemSnacks=[
  {name:"Classic",he:"קלאסית",aliases:/^(classic|original|קלאסי|קלאסית)$/,
   source:"במבה/חטיף-במבה-קלאסית",packs:{"7290001302279":60,"7290000066318":80,"7290104508943":200}},
  {name:"Nougat Cream",he:"במילוי קרם נוגט",aliases:/^(nougat|nugat|נוגט)$/,
   source:"חטיף-במבה-במילוי-קרם-נוגט",packs:{"7290107876889":45,"7290100687109":60,"7290111565656":150}},
  {name:"Sweet Strawberry",he:"מתוקה בטעם תות",aliases:/^(sweet|red|strawberry|מתוקה|אדומה|תות)$/,
   source:"במבה/חטיף-במבה-מתוקה-בטעם-תות",packs:{"7290000066295":30,"7290112966445":100}}
];
function snackPack(code){
  const gtin=String(code||"").replace(/^0(?=\d{13}$)/,"");
  const snack=osemSnacks.find(s=>Object.hasOwn(s.packs,gtin));
  if(!snack)return null;
  return {snack,name:"Osem Bamba "+snack.name+" · "+snack.packs[gtin]+" g",gtin,
    shelfStatus:"Osem product · Check Badatz Edah HaChareidis seal"};
}
function snackSuggestions(query){
  if(market!=="IL")return "";
  const words=norm(query).split(" ");
  if(!words.some(w=>["במבה","במבא","bamba","bambah"].includes(w)))return "";
  const specific=osemSnacks.filter(s=>words.some(w=>s.aliases.test(w)));
  const size=words.map(w=>w.match(/^(\d+)(?:g|גרם)?$/)?.[1]).find(Boolean);
  const options=(specific.length?specific:osemSnacks).filter(s=>!size||Object.values(s.packs).includes(+size));
  if(!options.length)return '<p>Osem Bamba · Check this size and variety on the original package. No matching size in this catalog.</p>';
  return '<small>Osem · Choose the exact variety on your bag. Other varieties are unverified.</small>'+
    options.map(s=>button('Osem Bamba '+s.name+'<small dir="rtl">אסם · במבה '+s.he+'</small>',
      'openSnack('+osemSnacks.indexOf(s)+')','item')).join("");
}
function openSnack(index,pack=null){
  if(market!=="IL"||!context)return;
  const s=osemSnacks[index],n=context.n||"";
  if(!s||pack&&pack.snack!==s)return;
  const name=pack?.name||"Osem Bamba "+s.name;
  const classic80=pack?.gtin==="7290000066318";
  const source=classic80?"https://shop.osem-nestle.co.il/products/במבה-80-קלאסית":
    "https://www.osem-nestle.co.il/brands/"+s.source;
  const authority="Osem-Nestlé Israel";
  Object.assign(context,{exact:!!pack,selected:name,until:"",localSource:link(source,authority),localAuthority:authority,
    summary:"Badatz Edah HaChareidis Jerusalem · Check the designation on the bag.",
    entry:{country:"IL",source,date:"2026-12-21",barcodes:Object.keys(s.packs)}});
  if(!n&&!context.fromPhoto)globalThis.scanLog?.selectListing(name,true);
  else save(name,"Kosher listing · Check package",n,name);
  show("Check your Bamba",
    '<div class="status yes registryVerdict"><div>Kosher listing'+(classic80?' · Pareve':'')+
    '<small>Badatz Edah HaChareidis Jerusalem</small><small>Check the seal on your bag</small></div></div>'+
    markReport(context.marks||[])+'<h3>'+esc(name)+'</h3><small dir="rtl">אסם · במבה '+s.he+'</small>'+
    (pack?'<p>Matched by barcode · '+esc(n)+'</p>':'<p>Selected by name · Package not verified</p>')+
    '<p>Check the variety and the בד״ץ העדה החרדית ירושלים mark. Follow the package for dairy or pareve status and Passover restrictions.</p>'+
    context.localSource+'<small>Manufacturer listing checked 2026-12-21</small>'+
    (globalThis.scanLog?.deliveryStatus(n)||"")+
    button("I checked the variety and seal","finish(1)","primary")+
    button("Unsure or different bag","finish(0)")+button("Back to search","back()"),authority);
}
function israelGuides(n){
  if(market!=="IL")return "";
  return '<details><summary>Israeli-made product? Check local directories</summary><p>Local results include manufacturer labels and business directories. Check the actual seal. Search by name or paste '+(n?'<bdi>'+esc(n)+'</bdi>':"the package barcode")+' in '+link("https://www.ikr.org.il/index2.php?id=2&lang=HEB","IKR")+' or '+link("https://www.kosharot.co.il/index2.php?id=49&lang=HEB","Kosharot recommendations")+'. Compare the exact package and supervision.</p><p>'+link("https://cust-info.bdzjr.org/","Edah HaChareidis inquiries")+' · '+link("https://www.badatz.biz/search/?qclass=27","Beit Yosef factories")+' · '+link("https://data.gov.il/he/datasets/religion-office/kosherbusiness","Religious councils")+' · '+link("https://cbcsales.co.il/cashrut/","CBC certificates")+'</p></details>';
}
// Israeli natural 350 g jar. The barcode source identifies the SKU.
// Supervision is a manufacturer statement, not a lot or Passover certificate.
function peanutJar(day=today()){
  const date='2026-12-28',age=Date.parse(day)-Date.parse(date),fresh=age>=0&&age<=30*86400000;
  return {code:'7290000446547',name:'B&D · Natural Peanut Butter · 350 g',
    he:'B&D · חמאת בוטנים טבעית · 350 גרם',date,fresh,
    source:'https://bnd.co.il/אודות/',identity:'https://www.pricez.co.il/Product/64697',
    shelfStatus:fresh?'Kosher according to B&D · Check seal':'Check current B&D supervision',peanut:true};
}
function jarText(value){
  const raw=String(value||'').normalize('NFKC').replace(/[\u200e\u200f]/g,'').toLowerCase();
  const product=/חמאת\s*בוטנים|peanut\s*butter/.test(raw);
  const brand=/(?:^|[^a-z])b\s*(?:&|and|n)\s*d(?![a-z])|\bbetter\s*(?:&|and)\s*different\b|בטר\s*אנד\s*דיפרנט|בי\s*אנד\s*די/.test(raw);
  // Compare package weights only. Nutrition lines may contain several weights
  // (fat, serving size, per 100 g) even on a correctly identified 350 g jar.
  const weights=[];
  for(const line of raw.split(/[\r\n]+/)){
    const net=/(?:net\s*(?:wt\.?|weight|contents?)|משקל(?:\s*נקי)?|תכולה)\s*[:\-]?\s*/i.exec(line);
    const part=net?line.slice(net.index+net[0].length):line;
    const amounts=part.matchAll(/(\d+(?:[.,]\d+)?)\s*(kg\b|ק["״]ג|g(?:rams?|r)?\b|גרם|גר['׳])/g);
    for(const m of amounts){
      const before=part.slice(0,m.index);
      if(!net&&/(?:\b(?:per|serving|fat|protein|sugars?|carbohydrates?|fiber|fibre|sodium)|שומנים?|שומן|חלבונים?|חלבון|פחמימות|סוכרים|סיבים|נתרן|למנה|ל\s*[-־]?)\s*[:\-]?\s*$/.test(before))continue;
      weights.push(Number(m[1].replace(',','.'))*(/^(k|ק)/.test(m[2])?1000:1));
      if(net)break;
    }
  }
  const size=weights.includes(350);
  const natural=/טבעית|\bnatural\b/.test(raw);
  const conflict=certificationWarning(raw)||/\br\s*(?:&|and)\s*b\b|קראנ|שברי|חתיכות|שוקולד|דבש|פריך|crunch|chunk|chocolate|honey|powder|לא\s+כשר|not\s+kosher|חלבי|\bdairy\b/.test(raw) ||
    weights.some(w=>w!==350);
  return {candidate:product&&!conflict,exact:brand&&product&&natural&&size&&!conflict,conflict};
}
function jarSuggestion(q,n){
  if(market!=='IL'||n||!jarText(q).candidate)return '';
  const jar=peanutJar();
  return button(esc(globalThis.document?.documentElement?.lang==='he'?jar.he:jar.name),'openPeanutJar()','item');
}
async function openPeanutJar(n='',photo={}){
  if(market!=='IL')return;
  const jar=peanutJar(),lang=globalThis.document?.documentElement?.lang,he=lang==='he',es=lang==='es';
  if(n&&n.padStart(14,'0')!==jar.code.padStart(14,'0'))return;
  if(!n){
    photo={fromPhoto:!!context?.fromPhoto,marks:context?.marks||[],text:context?.text||''};
    const ticket=run,review=await globalThis.scanLog?.productStatus?.('IL',jar.code);
    if(ticket!==run||market!=='IL')return;
    if(review?.decision==='not-kosher')return show('Product check',verdict('Review required','Admin · Not kosher · Check the exact barcode and package'));
  }
  const marks=photo.marks||[],seal=marks.length===1&&marks[0];
  const matched=seal&&seal.name==='Badatz Yerushalayim'&&seal.score>=.85&&seal.designation!=='D';
  const listed=jar.fresh&&!jarText(photo.text).conflict&&(!marks.length||matched);
  const name=he?jar.he:jar.name;
  const title=he?'כשר לפי היצרן B&D':es?'Kosher según B&D':'Kosher according to B&D';
  const note=he?'בד״ץ העדה החרדית ירושלים ורבנות מעלה אדומים. יש לבדוק את החותמת על הצנצנת. אין כאן אישור לפסח.':es?'Badatz Edah HaChareidis de Jerusalén y el rabinato de Ma’ale Adumim. Comprueba el sello del frasco. No confirma el uso en Pésaj.':'Badatz Edah HaChareidis Jerusalem and Ma’ale Adumim rabbinate. Check the jar’s seal. Passover status is separate.';
  context={...photo,n,q:name,selected:name,summary:note,localSource:link(jar.source,'B&amp;D'),
    entry:{country:'IL',source:jar.source,date:jar.date,barcodes:[jar.code]}};
  if(!n&&!photo.fromPhoto)globalThis.scanLog?.selectListing(name,listed);
  else save(name,listed?'Kosher listing · Check package':'Unverified',n,name);
  show('Product check','<div class="status'+(listed?' yes registryVerdict':'')+'"><div>'+
    esc(listed?title:he?'נדרשת בדיקה מול היצרן':'Review required · Check current source')+
    '<small>'+esc(note)+'</small></div></div><h3 dir="auto">'+esc(name)+'</h3>'+
    '<small>'+esc(n?(he?'התאמה לפי ברקוד':es?'Código de barras coincidente':'Matched by barcode'):he?'יש להשוות לברקוד שעל האריזה':es?'Comprueba el código impreso':'Compare the printed barcode')+' · '+jar.code+'</small>'+
    markReport(marks)+context.localSource+' · '+link(jar.identity,'Pricez')+' · '+jar.date+
    (globalThis.scanLog?.deliveryStatus(n)||'')+
    (listed?button(he?'בדקתי את המוצר ואת החותמת':es?'Comprobé el frasco y el sello':'I checked the jar and seal','finish(1)','primary'):'')+
    button(he?'לא בטוח או מוצר אחר':es?'Tengo dudas o es otro producto':'Unsure or different product','finish(0)')+again);
}
function domesticPackage(n){
  if(market!=="IL")return null;
  if(n&&n.padStart(14,'0')==='07290000446547')return peanutJar();
  const pack=snackPack(n);
  if(pack)return pack;
  if(n.padStart(14,"0")==="07290004127800")return {
    name:"Tnuva · White cheese 5% · 500 g",hebrew:"תנובה · גבינה לבנה 5% · 500 גרם",
    identityOnly:true,identitySource:"https://www.pricez.co.il/Item-Prices.html?P=58434",
    shelfStatus:"Product identified · Check the package"};
  if(n.padStart(14,"0")==="07290016104158")return {
    name:"Me’ule · 100% date syrup · 900 g",hebrew:"מעולה · סילאן תמרים 100% טבעי · 900 גרם",
    identityOnly:true,identitySource:"https://www.pricez.co.il/Item-Prices.html?P=974916",
    shelfStatus:"Product identified · Check the package"};
  const indexed=globalThis.ilLocal?.pack(n);
  if(indexed)return indexed;
  if(["7290000211503","07290000211503","7290001990087","07290001990087"].includes(n))return {
    name:"Sugat White Sugar · 1 kg",hebrew:"סוגת · סוכר לבן · 1 ק״ג",
    importer:"סוגת",identitySource:"https://www.sugat.com/products/white-sugar/",
    shelfStatus:"Product identified · Check manufacturer and origin"};
  if(["7290003643387","07290003643387"].includes(n))return {
    name:"Sugat White Sugar · 1 kg jar",hebrew:'סוגת · סוכר לבן בצנצנת · 1 ק״ג',
    importer:"סוגת",identitySource:"https://www.sugat.com/products/white-sugar-jar/",
    shelfStatus:"Product identified · Check manufacturer and origin"};
  if(!["7290002564928","07290002564928"].includes(n))return null;
  return {name:"Oppenheimer Chocolate Flavored Chips · 250 g",authority:"Badatz Beit Yosef",
    source:"https://www.badatz.biz/biz/שוקולד-אופנהיימר/",
    identitySource:"https://wizstore.co.il/p/7290002564928"};
}
async function checkSugatSugar(n,product,photo={}){
  context={...photo,n,q:product.name,exact:false};
  save(product.name,product.shelfStatus,n,product.name);
  show("Product identified",(globalThis.scanLog?.resultStatus(product.name,n)||"")+markReport(photo.marks||[])+'<h3>'+esc(product.name)+'</h3><p dir="rtl" lang="he">'+esc(product.hebrew)+'</p><small>'+esc(n)+' · '+link(product.identitySource,"Sugat product page")+'</small>'+
    '<p>Sugat is the importer on these records. Compare the manufacturer and country of origin on your package, then check the conditions in that record.</p><div id="sugarRecords" aria-live="polite">Checking the import register…</div>');
  const ticket=run;
  try{
    const list=await loadList(),chunks=new Map(),matches=[];
    if(run!==ticket)return;
    for(const [i,row] of list.entries()){
      if(norm(row[0])!=="white sugar"||!active(row[3]))continue;
      const chunk=Math.floor(i/1000);
      if(!chunks.has(chunk))chunks.set(chunk,await unpack("r"+chunk));
      if(run!==ticket)return;
      const r=chunks.get(chunk)[i%1000];
      if(registryAligned(row,r)&&norm(r[3]).split(" ").includes(product.importer))
        matches.push(button(esc(r[2])+"<small>"+esc(r[4])+" · "+esc(r[3])+" · "+esc(r[7])+"</small>","record("+i+")","item"));
    }
    $("#sugarRecords").innerHTML=matches.length?'<strong>Which manufacturer and origin are printed on your package?</strong>'+matches.join("")+'<p>Different or missing details? Kosher status remains unverified.</p>':'<p>No current Sugat white sugar record found in this snapshot. Check the package and the authority.</p>';
  }catch{if(run===ticket)$("#sugarRecords").textContent="Certification lookup unavailable. Check the package and the authority."}
}
function checkDomesticPackage(n,product,photo={}){
  context={...photo,n,q:product.name,exact:false};
  const marks=photo.marks||[],seal=marks.length===1&&marks[0];
  const matched=photo.fromPhoto && seal && seal.name===product.authority &&
    seal.score>=.85 && (!seal.designation||seal.designation==='Pareve') &&
    !/חלבי|בשרי|לא\s+כשר|\b(?:dairy|meat|not kosher)\b/i.test(photo.text||'');
  const label=matched?'Kosher listing · Matching seal detected · Check sealed package':'Product identified · Check package seal';
  save(product.name,label,n,product.name);
  const details='<h3>'+esc(product.name)+'</h3><small>'+esc(n)+' · '+link(product.identitySource,'Product identification')+'</small>'+
    '<p>Badatz Beit Yosef lists Oppenheimer Chocolate as <strong>mehadrin pareve</strong>. Its supervision covers sealed packages bearing its own seal (בד״ץ בית יוסף).</p>'+
    '<p>'+link(product.source,'Read the manufacturer listing and seal requirement')+'</p>';
  show("Check the sealed package",'<div class="status'+(matched?' yes registryVerdict':'')+'">'+label+'</div>'+markReport(marks)+(globalThis.scanLog?.resultStatus(product.name,n)||'')+details+
    '<p>Is this the sealed 250 g package with the Badatz Beit Yosef seal?</p>'+
    '<button id="packageYes" class="primary">Yes, I see the seal</button><button id="packageUnsure" class="white">No or unsure</button>',product.authority);
  const resolve=confirmed=>{
    const status=confirmed?"Kosher · Pareve · Seal confirmed by you":"Unverified · Package seal unconfirmed";
    save(product.name,status,n,product.name);
    if(shelfSession?.active>=0){
      const tile=shelfSession.boxes[shelfSession.active];
      if(tile?.code===n)Object.assign(tile,{name:product.name,status,type:confirmed?'listed':'review'});
    }
    show("Package check",'<div class="status'+(confirmed?' yes':'')+'">'+status+'</div>'+details+
      button("Scan another package","scan()"),product.authority);
  };
  $("#packageYes").onclick=()=>resolve(true);$("#packageUnsure").onclick=()=>resolve(false);
}
async function lookup(n, fromPhoto = false, hint = "", raw = "", previous=null, method="barcode") {
  const marks=previous?.marks || (fromPhoto && typeof packageMarks!=="undefined" ? packageMarks : []);
  const evidence=previous?.evidence || hint;
  if (!valid(n)) return manual();
  if(method==="skip")globalThis.scanLog?.resume(null);
  else if(method!=="shelf"&&method!=="reviewed")globalThis.scanLog?.begin(fromPhoto?"photo":method,n);
  if(fromPhoto&&typeof certificationWarning==='function'&&certificationWarning(raw))return photoWarning(n);
  rememberBarcode(n,previous);
  let reviewed=null;
  if(globalThis.scanLog?.productStatus){
    show("Checking barcode…","<p>"+esc(n)+"</p>");
    const ticket=run,country=market;
    reviewed=await scanLog.productStatus(country,n);
    if(ticket!==run||country!==market)return;
    if((method==="shelf"||method==="reviewed")&&typeof syncShelfReview==="function")syncShelfReview(n,reviewed);
  }
  if(!reviewed&&method==="reviewed")return show("Product check",verdict("Review required","Could not confirm the latest review. Retry.",0)+again);
  if(market==="IL"&&globalThis.ilLocal){
    const ticket=run;
    await ilLocal.load();
    if(ticket!==run||market!=="IL")return;
  }
  const domestic=domesticPackage(n);
  if(reviewed){
    const positive=reviewed.decision==="kosher";
    let needsReview=!!reviewed.previousScan;
    // Never let an approval silently bypass a more specific package restriction.
    if(market==='IT' && byGTIN[n.padStart(14,'0')]?.length){
      const ticket=run;
      try{
        const rows=await loadList();
        if(ticket!==run)return;
        const ids=barcodeIds(rows,n);
        const clear=ids.length===1&&unconditionalItalianRecord(rows[ids[0]],italy.note);
        if(positive!==clear||ids.length!==1)needsReview=true;
      }catch{if(ticket!==run)return;needsReview=true}
    }
    if(positive && ((domestic&&!domestic.identityOnly)||regional(n)))needsReview=true;
    const status=positive?"Kosher":"Not kosher";
    const name=reviewed.name||domestic?.name||identityFor(n)||globalThis.catalogIdentity?.(n)?.[0]||"";
    const scope=reviewed.previousScan?"Admin review of a previous scan · Check this package":"Admin review · Barcode and country";
    context={n,q:name,text:raw,marks,evidence,fromPhoto};
    save(name||n,"Admin · "+status,n,name,name);
    return show("Product check",(needsReview?verdict("Review required",scope+" · "+status+" · Sources disagree or package conditions apply",0):verdict(status,scope,positive?1:-1))+
      (name?'<h3 dir="auto">'+esc(name)+'</h3>':'')+'<bdi>'+esc(n)+'</bdi>'+
      (globalThis.scanLog?.deliveryStatus(n)||"")+labelEvidence(raw)+markReport(marks)+
      '<p>Verify the seal, lot and expiry on this package. Check the official list for restrictions.</p>'+
      official()+again);
  }
  const photo={fromPhoto,marks,evidence,text:raw};
  if(domestic?.peanut)return openPeanutJar(n,photo);
  if(domestic?.identityOnly){
    const note=domestic.identityProvider==="Top Pharm"?ilLocal.saltNote():"Check the original package";
    return checkName(domestic.hebrew,n,raw,domestic.name,note,fromPhoto,false,false,marks,evidence,domestic.identityProvider||"Pricez");
  }
  if(domestic?.ilRow){
    context={...photo,n,q:domestic.ilRow.name};
    return ilLocal.open(domestic.ilRow.id);
  }
  if(domestic?.snack){
    context={...photo,n,q:domestic.name};
    return openSnack(osemSnacks.indexOf(domestic.snack),domestic);
  }
  if(domestic?.importer)return checkSugatSugar(n,domestic,photo);
  if(domestic)return checkDomesticPackage(n,domestic,photo);
  const local=typeof regional==="function"&&regional(n);
  if(local?.row!=null){
    show("Checking import record…","");const ticket=run;
    try{
      const rows=await loadList();if(ticket!==run)return;
      const entry=rows[local.row];
      if(entry[1].includes(n.replace(/^0+/,""))&&active(entry[3])){
        context={n,q:local.name,text:raw,exact:true,marks,evidence,fromPhoto};
        return record(local.row);
      }
    }catch{if(ticket!==run)return}
  }
  if(local&&market==="AR")return checkName(local.name,n,raw,local.name,"Check the current Ajdut entry and all restrictions.",fromPhoto,false,false,marks,evidence);
  const saved=typeof savedProduct==="function"&&savedProduct(n);
  if(saved&&market!=="IT"&&!identityFor(n))return checkName(saved,n,raw,saved,"Saved on this device. Verify against the current list.",fromPhoto,false,false,marks,evidence);
  if (market === "AR")
    return checkName("", n, raw, "",
      "Search Ajdut by barcode first. If there’s no match, type the brand and product below to search by name.", fromPhoto,false,false,marks,evidence);
  show("Checking barcode…", "<p>" + n + "</p>");
  let t = run;
  if (market === "IT")
    try {
      let list = await loadList();
      if (t !== run) return;
      let ids = barcodeIds(list,n);
      if (ids.length) {
        context = { n, q: hint, text: raw, exact: ids.length === 1, marks, evidence, fromPhoto };
        if (ids.length === 1) return record(ids[0]);
        globalThis.scanLog?.save("","Unverified",n);
        return show(
          "Several records share this barcode",
          "<p>Choose the exact package.</p>" +
            ids.map((i) => candidate(list[i], i)).join(""),
        );
      }
    } catch {
      if (t !== run) return;
    }
  const off=typeof catalogIdentity==="function"&&catalogIdentity(n);
  const known=identityFor(n)||saved||off?.[0];
  if(known)return checkName(known,n,raw,known,"Check the exact package against the selected country’s list.",fromPhoto,false,false,marks,evidence,!identityFor(n)&&!saved&&off?"OFF":"");
  if (t === run) checkName(hint,n,raw,"","Barcode not found in this offline catalog. Check the exact package name or consult the listed authority.",fromPhoto,false,false,marks,evidence);
}
function searchByName(){
  if(!market){picker.focus();return}
  const field=$("#productName"),name=field.value.trim().replace(/\s+/g," ");
  if(norm(name).length<2){
    $("#nameHint").textContent="Enter at least two letters or numbers.";
    field.focus();
    return;
  }
  $("#nameHint").textContent="";
  const digits=name.replace(/[\s-]/g,"");
  if(/^\d+$/.test(digits)&&valid(digits))return lookup(digits,false,"","",null,"manual");
  search(name);
  $("#term")?.blur();
}
function search(q = "") {
  globalThis.scanLog?.resume(null);
  checkName(q);
}
function photoWarning(n){
  context={n,q:'',fromPhoto:true,warning:true};
  save(n||'Photo','Unverified',n,'','');
  const lang=globalThis.document?.documentElement?.lang;
  const reason=lang==='he'?'זוהתה אזהרת כשרות אפשרית. בדקו מול גוף הכשרות.':
    lang==='es'?'Posible aviso de certificación. Consulta al certificador.':
    'Possible certification warning. Check with the certifier.';
  show('Product check','<div id="initialResult">'+verdict('Review required',reason)+'</div>'+again);
}
async function checkName(
  q = "",
  n = "",
  text = "",
  label = "",
  reason = "",
  fromPhoto = false,
  familyOnly = false,
  tryVisual = false,
  marks = fromPhoto && typeof packageMarks!=="undefined" ? packageMarks : [],
  evidence = fromPhoto ? q : "",
  identificationSource = "",
) {
  if(fromPhoto&&typeof certificationWarning==='function'&&certificationWarning(text))return photoWarning(n);
  const saltHint=market==="IL"&&fromPhoto&&!n&&typeof israelIndex!=="undefined"&&israelIndex.photoQuery(q);
  const retailID=["Pricez","ShopListil","Top Pharm"].includes(identificationSource);
  if(market==="IL"&&snackSuggestions(q))tryVisual=false;
  context = { q, n, text, label, reason, fromPhoto, familyOnly, marks, evidence, identificationSource };
  if(market==='IL'&&fromPhoto&&!n&&!familyOnly&&jarText(text).exact)return openPeanutJar();
  let { kind } = area(),
    intro = n || text;
  const claim=fromPhoto&&typeof printedKosher==='function'?printedKosher(context):'';
  if (intro || fromPhoto) save(label || q || n || "Photo", claim?"Label claim · Check package":"Unverified", n, q, label || "");
  show(
    saltHint ? "Possible product" : retailID ? "Product identified" : familyOnly ? "Possible product" : kind ? "Check official list" : "Search products",
    '<div id="packageClaim">'+claim+'</div><div id="initialResult"'+(claim?' hidden':'')+'>'+
    (saltHint ? verdict(saltHint+(document.documentElement?.lang==="he"?" · 50% · 250 גרם":" · 50% · 250 g"),ilLocal.saltNote()) : retailID ? verdict(document.documentElement?.lang==="he"?q:label,"Kosher status unverified") : intro || fromPhoto ? verdict("Unverified",n ? "Check the exact package listing" : "Photo identification only") : "") +
      '</div>'+((intro||fromPhoto)&&(!saltHint||marks.length||fromPhoto)?signalSummary():'') +
      (globalThis.scanLog?.deliveryStatus(n)||"") +
      (n
        ? '<div dir="auto">' +
          esc(label || "Barcode") +
          "</div><small>" +
          esc(n) +
          (retailID ? " · "+link(domesticPackage(n).identitySource,identificationSource+" · ID only") : identificationSource==="OFF"
            ? " · " +
              link(
                "https://world.openfoodfacts.org/product/" + n,
                "Open Food Facts · ID only",
              )
            : "") +
          '</small><p class="note">' +
          esc(reason || "Verify the brand and size before matching.") +
          "</p>"
        : "") +
      (typeof standardReview==="function"?standardReview():"") +
      (market==="IL"?israelGuides(n):"") +
      (familyOnly ? '<h3>'+esc(q)+'</h3><p class="note">'+esc(reason)+'</p>' : "") +
      (fromPhoto && tryVisual && !n && !familyOnly ? '<small>Text uncertain. Review the package suggestions below.</small>' : "") +
      (fromPhoto && !n ? button("Scan this package’s barcode","scan(true)","primary") : "") +
      (fromPhoto
        ? '<div id="photoTools">' +
          button("Crop &amp; retry", "crop()") +
          button("New photo", "photo()") +
          "</div>" +
          (!saltHint && typeof photoSource!=="undefined" && photoSource && !n ?
            '<div id="visual" aria-live="polite">'+button("Compare packaging", "comparePhoto()")+'</div>' : "")
        : "") +
      (text
        ? '<details><summary>Recognized label text</summary><small dir="auto">' +
          esc(text.slice(0, 1000)) +
          "</small></details>"
        : "") +
      '<label for="term">' +
      (fromPhoto ? "Product name · edit if needed" : "Brand or product name") +
      '</label><input aria-label="Product name" dir="auto" id="term" placeholder="Product, brand or kosher agency" value="' +
      esc(q) +
      '"><small>' +
      official() +
      " · " +
      area().mode +
      '</small>' + versionNote() +

      (fromPhoto&&!n ? '<details hidden id="memory"><summary>Remember a confirmed or corrected name</summary><p>Check the name above. Save the name and a visual fingerprint on this device for future suggestions. No photo is saved. Add more angles by repeating the scan.</p>'+button("Save confirmed name","rememberExample()")+'<small id="memoryNotice" role="status"></small></details>' : "")+
      '<div id="sourceHits" aria-live="polite"></div>' +
      '<div id="matches" aria-live="polite">Loading records…</div>' +
      (intro || fromPhoto ? button("Scan next product", "scan()", "primary") : ""),
    saltHint||identificationSource==="Top Pharm" ? "Top Pharm" : null,
  );
  let t = run,
    input = $("#term"),
    out = $("#matches");
  if((n||fromPhoto)&&typeof attachAI==='function'&&!shelfSession?.demo)
    attachAI(input,n,fromPhoto?photoSource:null,t);
  let extraCount=0;
  function supplement(){
    if(typeof extraSearch==="undefined" || run!==t)return;
    const panel=$("#sourceHits");
    if(!panel)return;
    const result=extraSearch.render(market,input.value,n);
    extraCount=result.count;
    panel.innerHTML=result.html;
  }
  supplement();
  input.oninput=supplement;
  if (fromPhoto) input.blur();
  if(fromPhoto && !n && !saltHint && typeof photoSource!=="undefined" && photoSource)comparePhoto();
  if (kind) {
    input.oninput = () => {
      context.q = input.value.trim();
      supplement();
      guided(out);
    };
    return guided(out);
  }
  if(market==="IL"){
    const preview=()=>{
      context.q=input.value.trim();
      const local=context.q.length>=2?globalThis.ilLocal?.suggestions(context.q,n):"";
      out.innerHTML=(jarSuggestion(context.q,n)+snackSuggestions(context.q)+(local||""))||"Loading records…";
    };
    input.oninput=()=>{supplement();preview()};
    preview();
    if(globalThis.ilLocal){
      await ilLocal.load();
      if(run!==t)return;
      preview();
    }
  }
  try {
    let list = await loadList();
    if (run !== t) return;
    if(market==="IL"){list=await importSearchRows(list);if(run!==t)return}
    let day = today(),
      rows = list.map((r, i) => ({
        i,
        key:
          market === "IT"
            ? norm(title(r) + " " + r.tipologia)
            : market === "CO" ? norm(title(r) + " " + r.maker)
            : active(r[3], day)
              ? norm(importSearchKey(r))
              : "",
      }));
    let rank =
      matchIndexes[market]?.day === day && matchIndexes[market].list === list
        ? matchIndexes[market].rank
        : buildIndex(
            list.map((r, i) => ({
              i,
              key:
                market === "IT"
                  ? title(r) + " " + r.tipologia
                  : market === "CO" ? rows[i].key
                  : rows[i].key
                    ? importSearchKey(r)
                    : "",
            })),
            market==="CO" && typeof coCatalog!=="undefined" ? coCatalog.freq : {},
          );
    matchIndexes[market] = { day, rank, list };
    function draw(limit = 15) {
      context.q = input.value.trim();
      let term = norm(context.q),
        words = term.split(" ");
      if (term.length < 2) {
        out.innerHTML =
          "<p>Type at least two characters. " +
          (market === "IT"
            ? "ARI / UCEI · "+esc(italy.anno)
            : market === "CO" ? "VKC · Partial list · "+esc(listVersions.CO.date)
            : "Selected local listings and import register · "+esc(listVersions.IL.date)) +
          "</p>";
        return;
      }
      const local=market==="IL"?jarSuggestion(context.q,n)+(globalThis.ilLocal?.suggestions(context.q,n)||""):"";
      if(saltHint&&context.q===q&&local){out.innerHTML=local;return}
      const jar=jarSuggestion(context.q,n);
      if(jar&&/b\s*(?:&|and|n)\s*d|בטר|בי אנד די/i.test(context.q)){out.innerHTML=local;return}
      const snacks=snackSuggestions(context.q);
      if(snacks){
        const specific=/ביסלי|מיקס|מאנצ|יום הולדת|biss?li|mix|birthday/i.test(context.q);
        out.innerHTML=specific&&local?local:snacks+local;
        return;
      }
      if(isLocalIceCream(context.q)){
        out.innerHTML=button(esc(localIceCream.name)+'<small dir="rtl">'+esc(localIceCream.hebrew)+'</small>'+
          '<small>Separate factory listing · Only for Be’er Tuvia packages bearing the Badatz Beit Yosef seal</small>',"openIceCreamListing()","item");
        return;
      }
      if(market==="CO" && /\b(?:alpina|papilla)\b/.test(term) &&
          /\b(?:papilla|porridge|trigo miel|tres cereales|arroz con vainilla)\b/.test(term) &&
          !rows.some(r=>r.key.split(" ").includes("papilla"))){
        const variants=[
          ["Trigo Miel","Honey wheat",/trigo miel|honey wheat/],
          ["Tres Cereales","Three cereals",/tres cereales|three cereal/],
          ["Arroz con Vainilla","Vanilla rice",/arroz con vainilla|vanilla rice/]
        ];
        const choice=variants.find(v=>v[2].test(term));
        out.innerHTML='<div class="status">Unverified · Current VKC list</div>'+
          (choice ? '<h3>Alpina Baby Papilla · '+choice[0]+'</h3>' :
            '<p>Which flavor is on the cup?</p>'+variants.map(([name,en])=>
              button(name+" · "+en,"choosePapilla('"+name+"')")).join(""))+
          '<p>The Bogotá community list groups these three porridges under <strong>Dairy</strong>. The pareve section covers fruit compotes. Current certification is unverified.</p>'+
          link("https://www.scribd.com/document/746637553/List-of-Kosher-Products-in-Colombia","View the older list on Scribd")+
          "<p>Check for updates with "+official()+".</p>";
        window.choosePapilla=name=>{
          input.value="Alpina Baby Papilla "+name;
          draw();
        };
        return;
      }
      if(familyOnly && term===norm(q)){
        out.innerHTML='<div class="status">Unverified · Exact variety needed</div><p>Check the package against '+official()+'.</p>';
        return;
      }
      let ids = rank(context.q);
      if (!ids.length && !intro)
        ids = rows.filter((r) => words.every((w) => r.key.includes(w)));
      if (!familyOnly && text && context.q === q && (!ids.length || parts(q).length < 2))
        ids = rank(text);

      if(market==="IL"){
        const terms=parts(context.q).filter(w=>!/^\d+(g|ml|oz)$/.test(w)&&!/^(manufacturing|marketing|company|ltd|inc|corporation|g|kg|ml|[0-9]+)$/.test(w));
        const needed=Math.min(2,terms.length);
        ids=ids.filter(o=>{
          const tokens=new Set(parts(rows[o.i].key));
          return needed>0 && terms.filter(w=>tokens.has(w)||(!n&&w.length>=5&&[...tokens].some(k=>typo(w,k)))).length>=needed;
        });
      }
      if(market==="IT" && n)ids=ids.filter(o=>!list[o.i].codici?.length||barcodeIds([list[o.i]],n).length);
      if(!n && typeof supervisionSearch==="function"){
        const filtered=supervisionSearch(context.q,rows,list,market);
        if(filtered)ids=filtered;
      }
      const numbered = numberedResults(context.q,rows,market);
      if(numbered){
        ids=numbered.exact.filter(o=>Number.isFinite(variantScore(context.q,title(list[o.i]))) && (market!=="IT" || !n || !list[o.i].codici?.length || barcodeIds([list[o.i]],n).length));
        if(!ids.length){

          out.innerHTML='<p class="note">No exact entry for this variety in the selected list. A brand or product family alone cannot verify this package.</p>';
          if(numbered.related.length && market==="IT"){
            out.innerHTML+='<details><summary>Related brand entries only</summary>'+numbered.related.map(x=>'<p>'+esc(title(list[x.i]))+'<small>'+esc(list[x.i].hekhsher)+(list[x.i].simbolo?' · Symbol required':'')+'</small></p>').join('')+'</details>';
          }
          return;
        }
      }
      if(market==="IL" && (words.includes("sugat")||words.includes("סוגת"))){
        const productWords=words.filter(w=>!["sugat","סוגת","kg","קג","jar","1"].includes(w));
        ids=rows.filter(({i,key})=>key && sugatImporter(list[i]) &&
          productWords.every(w=>key.split(" ").includes(w)));
      }
      out.innerHTML = local + (ids.length
        ? "<small>" +
          ids.length +
          " suggestions · Check label details</small>" +
          ids
            .slice(0, limit)
            .map((o) => candidate(list[o.i], o.i))
            .join("") +
          (ids.length > limit ? button("Show more", "more()") : "")
        : local || extraCount ? "" : '<div class="status">Unverified · No listing</div><p>Try a shorter brand name or check ' +
          official() +
          ".</p>");
      window.more = () => draw(limit + 25);
    }
    input.oninput = () => {supplement();draw()};
    draw();
  } catch {
    if (t === run) out.innerHTML = (market==="IL"?(globalThis.ilLocal?.suggestions(context.q,n)||""):"")+"Register unavailable. Check " + official();
  }
}
function back() {
  const domestic=domesticPackage(context.n);
  if(domestic?.importer)return checkSugatSugar(context.n,domestic);
  let { q, n, text, label, reason, fromPhoto, familyOnly } = context;
  checkName(q, n, text, label, reason, fromPhoto, familyOnly,false,context.marks,context.evidence,context.identificationSource);
}
function guided(out) {
  let { url, kind } = area(),
    q = market==="IN" ? (context.q || "").trim() : context.q || context.n,
    copy = kind === "copy",
    pdf = kind === "pdf",
    frenchCode = market === "FR" && context.n && valid(context.n) ? context.n : "",
    direct=market==="AR"&&typeof regional==="function"&&regional(context.n),
    useDirect=direct&&context.q===direct.name,
    href = useDirect ? direct.source :
      url +
      (q && !copy ? (pdf ? "#search=" : kind) + encodeURIComponent(q) : "");
  out.innerHTML =
    (useDirect?'<p><b>Matched by barcode · Ajdut</b><br>'+esc(direct.note)+' · '+direct.date+'</p>':'')+
    '<p class="note">' +
    (market === "IN"
      ? (q ? "" : "Enter the brand or product name. A barcode alone cannot confirm this listing. ") +
        "Check the exact variety, manufacturer and OK symbol, including any dairy, meat or Passover designation. This directory covers OK-certified products worldwide. If the item or mark is missing, leave it unverified."
      : market === "AL"
      ? "Use OU search only for a package bearing the OU mark. Check the exact variety and designation. For other marks, leave the result unverified and contact " + link("https://www.chabad.org/jewish-centers/location/1-1041","Chabad in Tirana") + "."
      : market === "MT"
      ? "Compare the product photo and the kosher symbol on your package with the same row in Malta’s list. Check all dairy notes. The list is partial and some entries are photos only."
      : market === "AR"
      ? "Compare the product, variety, required seal and any conditions in Ajdut’s list. A missing result stays unverified."
      : market==="AT" || market==="CH"
      ? "Open the guide page and choose "+(market==="CH"?"Koscherliste aktuell":"Kosher Guide auf Deutsch")+". Search the latest PDF for the brand and read the package conditions."
      : frenchCode
      ? "Search the PDF for " + esc(frenchCode) + " using Find if the viewer does not search automatically. Only some entries include barcodes. Also check the name, variety, dairy notes and introductory rules. Leave uncertain results unverified."
      : pdf
      ? "Open the official PDF and use Find with the product name. Check the introductory rules, size and batch."
      : copy
        ? "Copy the product name into the official search. Check the exact product and any required logo."
        : "Search the official directory. Check the exact product and any required logo.") +
    "</p>" +
    (q ? button("Copy search term", "copyTerm()") : "") +
    (frenchCode && q !== frenchCode ? '<a id="frCode" class="white" target="_blank" rel="noopener noreferrer" href="'+esc(url+'#search='+frenchCode)+'">Search PDF for '+esc(frenchCode)+'</a>' : '') +
    '<a id="external" class="white" target="_blank" rel="noopener noreferrer" href="' +
    esc(href) +
    '">Open ' +
    (market === "IN" ? "OK India product search"
      : market === "MT" ? "Malta’s photo list"
      : market === "AL" ? "OU product search"
      : market === "AR" ? useDirect?"Ajdut product record":"Ajdut " + (context.q ? "name search" : context.n ? "barcode search" : "directory")
      : frenchCode ? (q === frenchCode ? "PDF by barcode" : "PDF by name")
      : pdf ? "official PDF" : "official search") +
    '</a><div id="verify"></div>';
  $("#external").onclick = () => {
    if (!q) return;
    $("#verify").innerHTML =
      '<p class="note">What does the official source say about this exact package? Only confirm if all conditions match.</p>' +
      button(market === "IN" ? "OK mark and exact listing match" : market === "AL" ? "OU mark and exact listing match" : "Listed as kosher · all details match", "finish(1)", "primary") +
      button("Explicitly listed as non-kosher", "finish(-1)") +
      button("Missing or uncertain", "finish(0)");
  };
  if (frenchCode && q !== frenchCode) $("#frCode").onclick = $("#external").onclick;
}
async function copyTerm() {
  try {
    await navigator.clipboard.writeText(context.q || context.n);
    $("#matches button").textContent = "Copied";
  } catch {
    $("#term").select();
    $("#matches button").textContent = "Select and copy manually";
  }
}
async function record(i) {
  show("Checking record…", "<p>Loading conditions…</p>");
  let t = run;
  try {
    let it = market === "IT", co = market === "CO",
      r = it
        ? italy.prodotti[i]
        : co ? colombia[i]
        : (await unpack("r" + Math.floor(i / 1000)))[i % 1000];
    if (run !== t) return;
    if(!it&&!co&&(!registryAligned(idx?.[i],r)||!active(r[7]))){
      context.exact=false;
      return show("Unverified","<p>The record expired or the list changed. Reload and scan again.</p>");
    }
    let cls = it
      ? { P: "Pareve", L: "Dairy", "P Pesce": "Pareve · Fish" }[r.stato] ||
        "See list"
      : co ? {Parve:"Pareve", "Lácteo":"Dairy", "Cárnico":"Meat"}[r.status] : r[8];
    let name = title(r),
      fields = it
        ? [
            ["Category", r.sezione + " · " + r.tipologia],
            ["Supervision", r.hekhsher],
            ["Classification", cls],
            [
              "Required marking",
              r.simbolo
                ? "Look for the supervising agency’s symbol on the package."
                : "",
            ],
            ["Conditions", r.note_en || r.note],
            ["Original note", r.note_en ? r.note : ""],
            [
              "Section guidance",
              italy.note
                .filter((a) => a.sezione === r.sezione)
                .map((a) => a.en || a.it)
                .join(" "),
            ],
            ["Edition", "ARI / UCEI · "+italy.anno],
          ]
        : co ? [
            ["Classification", cls + " · " + r.status],
            ["Category", r.category],
            ["Manufacturer", r.maker],
            ["VKC conditions (Spanish)", r.note],
          ]
        : [
            "Product",
            "Hebrew name",
            "Manufacturer",
            "Importer",
            "Origin",
            "Supervisor",
            "Reference",
            "End date",
            "Classification",
            "Codes",
            "Lot details",
            "Additional date",
            "Date restrictions",
            "Label and conditions",
          ].map((f, j) => [f, r[j]]);
    const meta=listVersions[market];
    context.entry={country:market,row:i,source:meta.source,date:meta.date,version:meta.version,barcodes:it?r.codici||[]:[]};
    if(it)context.exact=!!context.n && byGTIN[context.n.padStart(14,"0")]?.length===1 && barcodeIds([r],context.n).length===1;
    fields.push(["Source version",meta.date+" · "+meta.version+" · #"+(i+1)]);
    if(market==="IL"&&context.exact&&context.n)context.entry.barcodes=[context.n];
    if(it && r.codici?.length)fields.push(["Listed barcodes",r.codici.join(", ")]);
    context.summary = it
      ? cls + " · " + r.hekhsher + " · ARI "+italy.anno
      : co ? cls + " · VKC · "+meta.date
      : cls + " · " + r[5] + " · " + r[6] + " · Through " + r[7];
    context.until = it || co ? "" : r[7];
    if(context.until && !active(context.until,new Date(Date.now()+30*86400000).toLocaleDateString("sv-SE",{timeZone:"Asia/Jerusalem"})))fields.unshift(["Expiry warning","Expires within 30 days. Check the date before use."]);
    let listing="";
    if(market==="IL"){
      const tags=cls.split("|").map(x=>x.trim());
      const category=["חלבי","פרווה","בשרי"].filter(x=>tags.includes(x));
      const kind=category.length===1?{"חלבי":"Dairy","פרווה":"Pareve","בשרי":"Meat"}[category[0]]:"";
      const mark=r[5]==="משולש K"?"Triangle K":r[5];
      const powder=/אבקת חלב (?:נוכרי|נכרי|עכו"ם)/.test(cls+" "+r[13]);
      listing='<div class="status yes registryVerdict" role="status"><div>Kosher listing'+(kind?' · '+kind:'')+
        '<small>'+esc([mark,r[7]].filter(Boolean).join(" · Through "))+'</small><small>Check the original package</small></div></div>'+
        '<h3 dir="auto">'+esc(name)+'</h3><div dir="auto">'+esc([r[2],r[4],r[3]].filter(Boolean).join(" · "))+'</div>'+
        '<p class="note"><strong>Package not verified.</strong> Check the original package for the required mark, manufacturer, origin and all conditions below.'+
        (powder?' For those who accept non-Chalav Yisrael milk powder.':'')+'</p>';
    }
    const sharedName=market==="IL"?[name,r[2]].filter(Boolean).join(" · "):name;
    context.selected=sharedName;
    const recordState=listing?"Kosher listing · Check package":"Unverified · check conditions";
    if(!context.n&&!context.fromPhoto)globalThis.scanLog?.selectListing(sharedName,!!listing);
    else if(!context.n)globalThis.scanLog?.save(sharedName,recordState,"");
    const direct=it && context.exact && unconditionalItalianRecord(r,italy.note);
    if (context.n)
      save(
        sharedName,
        direct ? "Matched by barcode · listed by ARI" : recordState,
        context.n,
        name,
      );
    show(
      "Compare your package",
      listing + (direct ? verdict("Kosher",cls+" · Barcode matches ARI listing",1) : "") + (globalThis.scanLog?.resultStatus(sharedName,context.n||"")||"") +
        (direct ? markReport(context.marks||[]) : signalSummary(!!listing)) +
        (direct ? '<small>Listed by ARI · Review the current package</small>' : '') +
        (listing?"":'<h3 dir="auto">'+esc(name)+'</h3>') +
        "<small>" +
        esc(context.n || "") +
        "</small>" +
        fields
          .filter(([k, v]) => v)
          .map(
            ([k, v]) =>
              "<small>" +
              esc(k) +
              '</small><div dir="auto" style="overflow-wrap:anywhere">' +
              esc(v) +
              "</div>",
          )
          .join("") +
        '<p class="note">' +
        official() +
        " · Confirm the exact product, origin, marks and any lot restrictions. Check for updates.</p>" +
        (it
          ? "<small>Barcode links by Comunità Ebraica di Bologna and Open Food Facts · " +
            link("italy.json", "ODbL data") +
            "</small>"
          : co ? "<small>VKC · Partial list · "+esc(meta.date)+" snapshot</small>"
          : "<small>Import register · "+esc(meta.date)+" snapshot</small>") +
        button("I verified the details", "finish(1)", "primary") +
        button("Unsure or different item", "finish(0)") +
        button("Search by name", "back()"),
    );
  } catch {
    if (run === t) show("Record unavailable", official());
  }
}
function finish(status) {
  let { n, q, selected, summary, until, label } = context;
  if (until && !active(until)) status = 0;
  let name = selected || q || label || n,
    state =
      status === 1 ? "Kosher" : status === -1 ? "Not kosher" : "Unverified";
  shelfVerdict(status,name,n);
  save(name, state + (status ? " · user confirmed" : ""), n, q || name, selected || label || "");
  show(
    "Product check",
    verdict(state,status ? "Confirmed by you" : "Exact package not verified",status) +
      (globalThis.scanLog?.deliveryStatus(n||"")||"") + markReport(context.marks||[]) + '<h3 dir="auto">' +
      esc(name) +
      "</h3><small>" +
      esc(n || "") +
      "</small><p>" +
      esc(
        status
          ? summary ||
              "You reported the result from the official directory. The app did not independently verify it."
          : "The exact package has not been verified. A missing entry does not mean non-kosher.",
      ) +
      "</p>" +
      (context.localSource || official()) +
      button("Search by name", "back()") +
      again,
    context.localAuthority || (context.localSource ? localIceCream.authority : null),
  );
}
lucide.createIcons();
function example(bar) {
  let c = document.createElement("canvas");
  c.width = 900;
  c.height = 330;
  let g = c.getContext("2d");
  g.fillStyle = "white";
  g.fillRect(0, 0, 900, 330);
  g.fillStyle = "black";
  g.font = "bold 46px Arial";
  if (bar === 2) {
    g.fillText("ALPRO", 50, 65);
    g.fillText("Soya Drink", 50, 135);
    g.fillText("Vanilla Light", 50, 210);
    g.fillText("1 L", 50, 280);
  } else if (bar) {
    [
      ..."00000000000010100011010100111011000100001010110011011110101010111001011100101110010111001011100101001110101",
    ].forEach((v, i) => {
      if (v === "1") g.fillRect(60 + i * 7, 45, 7, 190);
    });
    g.fillText("8005613000005", 287, 290);
  } else {
    g.fillText("Tassoni", 55, 106);
    g.fillText("Cedrata", 55, 196);
  }
  c.toBlob(readPhoto);
}


const standardOptions=["Mehadrin","Chalav Yisrael","Pat Yisrael","Bishul Yisrael","Kosher for Passover","No kitniyot","Pareve only"];
function getStandards(){
  try{
    const s=JSON.parse(localStorage.getItem("standards-v1"));
    return {items:standardOptions.filter(x=>s.items.includes(x)),authority:String(s.authority||"").slice(0,120)};
  }catch{return {items:[],authority:""}}
}
function openStandards(){
  const s=getStandards();
  show("My kosher preferences",'<p>Saved on this device for every country. Confirm these requirements separately from the listing.</p>'+
    standardOptions.map((x,i)=>'<label style="display:flex;gap:12px;align-items:center;padding:8px 0"><input style="width:22px;height:22px" type="checkbox" id="pref'+i+'" '+(s.items.includes(x)?'checked':'')+'>'+x+'</label>').join("")+
    '<label for="preferredAgency">Accepted certifiers (optional)</label><input maxlength="120" id="preferredAgency" value="'+esc(s.authority)+'">'+
    button("Save preferences","storeStandards()","primary")+button("Reset","storeStandards(true)")+'<p id="prefError"></p>');
}
function storeStandards(reset=false){
  try{
    localStorage.setItem("standards-v1",JSON.stringify({items:reset?[]:standardOptions.filter((_,i)=>$("#pref"+i).checked),authority:reset?"":$("#preferredAgency").value.trim()}));
    dlg.close();
  }catch{$("#prefError").textContent="Could not save preferences."}
}
function standardReview(){
  const {items,authority}=getStandards();
  if(!items.length&&!authority)return "";
  return '<div class="status">Personal requirements unverified<small>'+esc([...items,authority].filter(Boolean).join(" · "))+'</small></div>';
}

