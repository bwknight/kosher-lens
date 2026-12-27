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
