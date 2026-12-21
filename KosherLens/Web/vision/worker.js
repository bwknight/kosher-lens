// Compare package embeddings locally. This worker never returns certification data.
importScripts('tf.min.js');
function feature(model,pixels) {
  return tf.tidy(()=>{
    const rgb=tf.tensor3d(pixels,[224,224,4]).slice([0,0,0],[224,224,3]);
    const f=model.predict(rgb.toFloat().div(127.5).sub(1).expandDims());
    return f.div(f.norm().maximum(1e-6)).dataSync();
  });
}
function nearest(index,features){
  return index.map(([i,vec])=>{
    let score=0;
    for(const f of features){
      let dot=0;
      for(let j=0;j<vec.length;j++)dot+=vec[j]*f[j];
      score=Math.max(score,dot/1000);
    }
    return {i,score};
  }).sort((a,b)=>b.score-a.score).slice(0,8);
}
let resources;
self.onmessage=async ({data})=>{
  try {
    await tf.setBackend('cpu');
    const [net,index]=await (resources??=Promise.all([
      tf.loadLayersModel(new URL('model.json',self.location.href).href),
      fetch('index.json').then(r=>r.json())
    ]));
    const features=data.map(pixels=>feature(net,pixels));
    const hits=nearest(index,features);
    const vector=Array.from(features[0],x=>Math.round(x*1000));
    self.postMessage({hits,vector,views:features.slice(1).map(f=>Array.from(f,x=>Math.round(x*1000)))});
  }catch{self.postMessage({error:true})}
};
