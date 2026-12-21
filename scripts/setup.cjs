const fs=require('node:fs');
const crypto=require('node:crypto');
fs.mkdirSync('staging/Web',{recursive:true});
try {
  fs.writeFileSync('.env','KL_ADMIN_PASSWORD='+crypto.randomBytes(24).toString('base64url')+'\n',{flag:'wx',mode:0o600});
  console.log('Created .env. Use admin and the password stored there for the dashboard.');
} catch(e) {
  if(e.code!=='EEXIST')throw e;
  console.log('Existing .env preserved. Check KL_ADMIN_PASSWORD to enable the dashboard.');
}
console.log('Run npm start and visit http://127.0.0.1:8080/admin');
