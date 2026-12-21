// Generated from reviewed Ajdut product records by import-ajdut.cjs.
// Partial coverage. Always show conditions and link to the current listing.
const ajdutLookup=(()=>{
  const items=new Map([
 [
  "07790260013195",
  [
   "324",
   "Tres Plumas Amaretto",
   "PARVE Parve"
  ]
 ],
 [
  "07891136057029",
  [
   "357",
   "Campari Aperol",
   "⚠ · Solamente industria Argentina · PARVE Parve"
  ]
 ],
 [
  "07790158229738",
  [
   "2014",
   "Aleluya Honey cacao",
   "M Mehadrin · PARVE Parve"
  ]
 ],
 [
  "07790070317483",
  [
   "2198",
   "Matarazzo Lasagna",
   "M Mehadrin · PARVE Parve"
  ]
 ],
 [
  "07790260013287",
  [
   "2275",
   "Tres Plumas Licor blue curaçao",
   "PARVE Parve"
  ]
 ],
 [
  "07797906001004",
  [
   "2469",
   "Mc Cain Noisettes",
   "M Mehadrin · PARVE Parve"
  ]
 ],
 [
  "07797906000991",
  [
   "2469",
   "Mc Cain Noisettes",
   "M Mehadrin · PARVE Parve"
  ]
 ],
 [
  "00038000846731",
  [
   "2887",
   "Pringles Papas fritas apiladas Original con sello OU",
   "OU mark required · Mehadrin · Pareve"
  ]
 ],
 [
  "00038000184970",
  [
   "2891",
   "Pringles Papas fritas apiladas sabor crema y cebolla con sello OU",
   "OU mark required · LP Leche en polvo"
  ]
 ],
 [
  "00038000185083",
  [
   "2895",
   "Pringles Papas fritas apiladas sabor pizza con sello OU",
   "OU mark required · LP Leche en polvo"
  ]
 ],
 [
  "00038000185014",
  [
   "2896",
   "Pringles Papas fritas apiladas sabor queso cheddar con sello OU",
   "OU mark required · LP Leche en polvo"
  ]
 ],
 [
  "00038000846755",
  [
   "2896",
   "Pringles Papas fritas apiladas sabor queso cheddar con sello OU",
   "OU mark required · LP Leche en polvo"
  ]
 ],
 [
  "08501110080248",
  [
   "3299",
   "Havana Club Ron añejo 3 años",
   "M Mehadrin · PARVE Parve"
  ]
 ],
 [
  "08501110080910",
  [
   "3300",
   "Havana Club Ron añejo especial",
   "M Mehadrin · PARVE Parve"
  ]
 ],
 [
  "07791078022737",
  [
   "4078",
   "Granix Aritos frutales",
   "M Mehadrin · PARVE Parve"
  ]
 ],
 [
  "07790045001591",
  [
   "4081",
   "Granix Copos de maíz",
   "M Mehadrin · PARVE Parve"
  ]
 ],
 [
  "07896004006352",
  [
   "4082",
   "Kelloggs Corn Flakes",
   "M Mehadrin · PARVE Parve"
  ]
 ],
 [
  "07896004006345",
  [
   "4082",
   "Kelloggs Corn Flakes",
   "M Mehadrin · PARVE Parve"
  ]
 ],
 [
  "07798048720150",
  [
   "4829",
   "Elio Porotos negros",
   "M Mehadrin · PARVE Parve"
  ]
 ],
 [
  "07798048722277",
  [
   "4829",
   "Elio Porotos negros",
   "M Mehadrin · PARVE Parve"
  ]
 ],
 [
  "07798048721744",
  [
   "4829",
   "Elio Porotos negros",
   "M Mehadrin · PARVE Parve"
  ]
 ],
 [
  "08445291738775",
  [
   "4905",
   "Nescafé Gold",
   "M Mehadrin · PARVE Parve"
  ]
 ]
]);
  return n=>{
    if(typeof n!=='string'||!/^(?:\d{8}|\d{12,14})$/.test(n))return null;
    const row=items.get(n.padStart(14,'0'));
    if(!row)return null;
    const [id,name,note]=row;
    return {name,note,source:'https://kosher.org.ar/producto/'+id,date:'2026-12-15',authority:'Ajdut'};
  };
})();
