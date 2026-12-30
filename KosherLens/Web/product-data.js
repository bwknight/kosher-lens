// Reviewed offline seed. Retail links are identity evidence only.
// The server materializes the same rows into its product catalog.
const osemSnacks=[
  {name:"Classic",he:"קלאסית",aliases:/^(classic|original|קלאסי|קלאסית)$/,
   source:"במבה/חטיף-במבה-קלאסית",packs:{"7290001302279":60,"7290000066318":80,"7290104508943":200}},
  {name:"Nougat Cream",he:"במילוי קרם נוגט",aliases:/^(nougat|nugat|נוגט)$/,
   source:"חטיף-במבה-במילוי-קרם-נוגט",packs:{"7290107876889":45,"7290100687109":60,"7290111565656":150}},
  {name:"Sweet Strawberry",he:"מתוקה בטעם תות",aliases:/^(sweet|red|strawberry|מתוקה|אדומה|תות)$/,
   source:"במבה/חטיף-במבה-מתוקה-בטעם-תות",packs:{"7290000066295":30,"7290112966445":100}}
];
const packageSeed={
  peanut:{code:'7290000446547',name:'B&D · Natural Peanut Butter · 350 g',
    he:'B&D · חמאת בוטנים טבעית · 350 גרם',date:'2026-12-28',
    source:'https://bnd.co.il/אודות/',identity:'https://www.pricez.co.il/Product/64697',
    seal:'Badatz Yerushalayim',peanut:true},
  snacks:osemSnacks.flatMap(snack=>Object.entries(snack.packs).map(([code,g])=>({
    code,name:'Osem Bamba '+snack.name+' · '+g+' g',he:'במבה '+snack.he+' '+g+' גרם',
    date:'2026-12-21',seal:'Badatz Yerushalayim',snack,
    source:code==='7290000066318'?'https://shop.osem-nestle.co.il/products/במבה-80-קלאסית':
      'https://www.osem-nestle.co.il/brands/'+snack.source
  }))),
  identities:[
    {code:'7290004127800',name:'Tnuva · White cheese 5% · 500 g',hebrew:'תנובה · גבינה לבנה 5% · 500 גרם',
      identitySource:'https://www.pricez.co.il/Item-Prices.html?P=58434'},
    {code:'7290016104158',name:'Me’ule · 100% date syrup · 900 g',hebrew:'מעולה · סילאן תמרים 100% טבעי · 900 גרם',
      identitySource:'https://www.pricez.co.il/Item-Prices.html?P=974916'}
  ]
};
if(typeof module!=='undefined')module.exports=packageSeed;
