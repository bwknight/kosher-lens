const {render,scanner}=require('./engine.cjs');const assert=require('node:assert/strict');
for(const name of ['U','K','D','O','empty']){
 const c=render(288,190,g=>{
  g.fillStyle='white';g.fillRect(0,0,288,190);
  g.strokeStyle='black';g.lineWidth=8;g.beginPath();g.arc(90,90,46,0,7);g.stroke();
  g.lineWidth=12;g.beginPath();
  if(name==='U'){g.moveTo(72,65);g.lineTo(72,98);g.arc(90,98,18,Math.PI,0,true);g.lineTo(108,65)}
  if(name==='K'){g.moveTo(74,65);g.lineTo(74,115);g.moveTo(109,65);g.lineTo(74,94);g.moveTo(88,82);g.lineTo(110,115)}
  if(name==='D'){g.moveTo(75,65);g.lineTo(75,115);g.lineTo(88,115);g.arc(88,90,25,Math.PI/2,-Math.PI/2,true);g.closePath()}
  if(name==='O')g.arc(90,90,22,0,7);
  g.stroke()
 });
 assert.deepEqual(scanner.detectMarks(c).map(x=>x.name),name==="U"?["OU"]:name==="K"?["OK"]:[],name);
}
console.log('Synthetic OU, OK, closed letters and empty ring passed')
