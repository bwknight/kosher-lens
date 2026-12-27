import assert from 'node:assert/strict'
process.env.DB=':memory:'
process.env.ADMIN_TOKEN='test'.repeat(10)
const {server}=await import('./server.mjs')
import {Readable} from 'node:stream'
function post(path,body={},token=process.env.ADMIN_TOKEN){
 const req=Readable.from([JSON.stringify(body)])
 Object.assign(req,{url:'/'+path,method:path==='catalog'?'GET':'POST',socket:{},headers:{'content-type':'application/json',authorization:'Bearer '+token}})
 return new Promise(resolve=>{
  let status
  server.emit('request',req,{writeHead(s){status=s},end(data){resolve({status,json:()=>JSON.parse(data)})}})
 })
}
try {
 const scan={code:'4006381333931',mode:'Live'}
 assert.equal((await post('stats',{},'bad')).status,401)
 assert.equal((await post('scan',{...scan,code:'123'})).status,400)
 const p=await (await post('scan',scan)).json()
 assert.equal(p.status,'Unverified')
 const review={...p,status:'Kosher',source:'https://example.org',expiry:'2099-01-01',name:'Fixture'}
 assert.equal((await post('review',{...review,expiry:'2020-01-01'})).status,400)
 assert.equal((await post('review',review)).status,200)
 assert.equal((await post('review',review)).status,409)
 assert.equal((await (await post('scan',scan)).json()).status,'Kosher')
 assert.equal((await (await post('stats')).json()).products[0].scans,2)
 assert.ok((await (await post('catalog')).json()).length>500)
 const italy=await (await post('scan',{code:'8005613000005',mode:'Barcode'})).json()
 assert.equal(italy.status,'Listed')
 assert.match(italy.conditions,/KLBD/)
 assert.equal((await post('review',{...italy,status:'Unverified'})).status,200)
 assert.equal((await (await post('scan',{code:'7790260013195',mode:'Photo'})).json()).status,'Listed')
 assert.equal((await post('search',{q:'Alpina'},'bad')).status,401)
 assert.ok((await (await post('search',{q:'Alpina'})).json()).some(p=>p.market==='Colombia'))
 console.log('Review flow passed')
} finally {server.close()}

// Exercise browser assets without binding a socket.
for(const [url,pattern] of [['/',/Scan barcode/],['/admin',/Catalog administration/],['/scanner.js',/getUserMedia/],['/style.css',/Manrope/],['/basket.svg',/webp;base64/],['/home.js',/launch/],['/icons.js',/lucide/]]){
 const page=await new Promise(resolve=>server.emit('request',{method:'GET',url},{
  writeHead(status){assert.equal(status,200)},end(data){resolve(data.toString())}
 }))
 assert.match(page,pattern)
}

// Synthetic EAN-13 fixture for the browser fallback decoder.
globalThis.window={}
const {createRequire}=await import('node:module')
const {BrowserMultiFormatOneDReader}=createRequire(import.meta.url)('./web/z.js')
const L='0001101 0011001 0010011 0111101 0100011 0110001 0101111 0111011 0110111 0001011'.split(' ')
const inverse=s=>s.replace(/[01]/g,c=>c==='1'?'0':'1')
const ean='8005613000005'
const bits='0'.repeat(14)+'101'+[...ean.slice(1,7)].map((d,i)=>'LGLGGL'[i]==='L'?L[d]:inverse([...L[d]].reverse().join(''))).join('')+'01010'+[...ean.slice(7)].map(d=>inverse(L[d])).join('')+'101'+'0'.repeat(14)
const width=bits.length*4,height=160
const data=new Uint8ClampedArray(width*height*4).fill(255)
for(let i=0;i<width*height;i++)if(bits[Math.floor(i%width/4)]==='1')data.fill(0,i*4,i*4+3)
const image={width,height,getContext:()=>({getImageData:()=>({data,width,height})})}
assert.equal(new BrowserMultiFormatOneDReader().decodeFromCanvas(image).getText(),ean)
console.log('Scanner routes and EAN decoder passed')
