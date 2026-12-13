/* Prépare reco-data.js : les points de repère du poly, pour la reconnaissance par caméra (reco.js).
   Deux sortes de références : chaque page entière (téléphone tenu loin, page visible), et chaque figure encadrée seule,
   à plus haute définition (téléphone tenu près, la figure remplit l'image).
   Usage : node tools/build-reco.js <pages à 72 points par pouce> <pages à 200 points par pouce> <zones.json>
   (pages obtenues avec : pdftoppm -r 72 -gray -png poly.pdf p72/p et pdftoppm -r 200 -gray -png poly.pdf p200/p)
   zones.json : pour chaque page, le cadre « 3D » de chaque figure et la page qu'il ouvre, en points, origine en haut à gauche :
   {"2":[{"id":"carbone","x0":98,"y0":452,"x1":485,"y1":553}, …], …}. Les pages sans cadre ne sont pas retenues. */
const sharp=require(process.env.SHARP||'sharp'), fs=require('fs'), path=require('path'), R=require('../reco.js');
const COTE=800, MARGE=6;   // grand côté d'une figure seule, en pixels ; marge autour du cadre, en points
function union(a,b){const pts=new Float32Array(a.pts.length+b.pts.length), desc=new Uint32Array(a.desc.length+b.desc.length);
  pts.set(a.pts); pts.set(b.pts,a.pts.length); desc.set(a.desc); desc.set(b.desc,a.desc.length); return {n:a.n+b.n,pts,desc};}
(async()=>{const [d72,d200,fz]=process.argv.slice(2), PAGES=JSON.parse(fs.readFileSync(fz,'utf8')), out=[];
  for(const p of Object.keys(PAGES)){
    const {data,info}=await sharp(path.join(d72,'p-'+p+'.png')).greyscale().raw().toBuffer({resolveWithObject:true});
    const f=R.extract(new Uint8Array(data),info.width,info.height,+(process.env.NPAGE||1000)), r=R.pack(f);
    r.page=+p; r.w=info.width; r.h=info.height; r.zones=PAGES[p]; out.push(r);
    if(process.env.VERBOSE) console.log('page',p,f.n,'points');
    const k=200/72;
    for(const [i,z] of PAGES[p].entries()){
      // la figure avec son voisinage, tel que le voit le téléphone tenu près : le texte autour aide à la reconnaître
      const fw=z.x1-z.x0, fh=z.y1-z.y0, cx=(z.x0+z.x1)/2, cy=(z.y0+z.y1)/2, W=Math.min(595,fw*1.25+2*MARGE), Hh=Math.min(841,Math.max(fh*1.6,W*.75));
      const X0=Math.max(0,Math.min(595-W,cx-W/2)), Y0=Math.max(0,Math.min(841-Hh,cy-Hh/2));
      const x0=Math.round(X0*k), y0=Math.round(Y0*k), w=Math.round(W*k), hh=Math.round(Hh*k);
      const s=COTE/Math.max(w,hh), nw=Math.round(w*s), nh=Math.round(hh*s);
      // points pris sur l'image nette et sur une image floue (téléphone mal mis au point, ou un peu loin)
      const base=()=>sharp(path.join(d200,'p-'+p+'.png')).greyscale().extract({left:x0,top:y0,width:w,height:hh}).resize(nw,nh);
      const g1=await base().raw().toBuffer(), g2=await base().blur(1.8).raw().toBuffer(), N=+(process.env.NZONE||900);
      const ff=union(R.extract(new Uint8Array(g1),nw,nh,Math.round(N*.55)),R.extract(new Uint8Array(g2),nw,nh,Math.round(N*.45))), rz=R.pack(ff);
      rz.page=+p+(i+1)/100; rz.w=nw; rz.h=nh; rz.zones=[{id:z.id,x0:(z.x0-X0)*k*s,y0:(z.y0-Y0)*k*s,x1:(z.x1-X0)*k*s,y1:(z.y1-Y0)*k*s}]; out.push(rz);
      if(process.env.VERBOSE) console.log('  figure',z.id,nw+'x'+nh,ff.n,'points');}}
  fs.writeFileSync(path.join(__dirname,'..','reco-data.js'),'/* Fichier produit par tools/build-reco.js : ne pas modifier à la main. */\nself.POLY3D_RECO_DATA='+JSON.stringify(out)+';\n');
})();
