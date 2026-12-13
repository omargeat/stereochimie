/* Prépare reco-data.js : les points de repère de chaque page du poly, pour la reconnaissance par caméra (reco.js).
   Usage : node tools/build-reco.js <dossier des pages en PNG, 72 points par pouce : p-1.png, p-2.png…> <zones.json>
   (pages obtenues avec : pdftoppm -r 72 -gray -png poly.pdf dossier/p)
   zones.json : pour chaque page, le cadre « 3D » de chaque figure et la page qu'il ouvre, en points, origine en haut à gauche :
   {"2":[{"id":"carbone","x0":98,"y0":452,"x1":485,"y1":553}, …], …}
   Les pages sans cadre ne sont pas retenues. */
const sharp=require(process.env.SHARP||'sharp'), fs=require('fs'), path=require('path'), R=require('../reco.js');
(async()=>{const dir=process.argv[2], PAGES=JSON.parse(fs.readFileSync(process.argv[3],'utf8')), out=[];
  for(const p of Object.keys(PAGES)){
    const {data,info}=await sharp(path.join(dir,'p-'+p+'.png')).greyscale().raw().toBuffer({resolveWithObject:true});
    const f=R.extract(new Uint8Array(data),info.width,info.height,+(process.env.NREF||1500)), r=R.pack(f);
    r.page=+p; r.w=info.width; r.h=info.height; r.zones=PAGES[p]; out.push(r);
    if(process.env.VERBOSE) console.log('page',p,info.width+'x'+info.height,f.n,'points');}
  fs.writeFileSync(path.join(__dirname,'..','reco-data.js'),'/* Fichier produit par tools/build-reco.js : ne pas modifier à la main. */\nself.POLY3D_RECO_DATA='+JSON.stringify(out)+';\n');
})();
