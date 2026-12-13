/* Stéréochimie 3D : moteur commun.
   Lit la scène désignée par <body data-scene="...">, construit la page et dessine les molécules.
   Trois modèles : boules et bâtons, compact, et « dessin » (représentation de Cram faite à partir de la 3D :
   triangle plein vers l'avant, tirets vers l'arrière ; projection de Newman quand on regarde dans l'axe d'une liaison).
   Aucune bibliothèque externe : canvas 2D, objets triés du plus loin au plus proche. */
(function(){
'use strict';
var ALL=window.STEREO_SCENES||[];
var AR_VERSION=1;   // à augmenter quand on refabrique les fichiers du dossier ar/
// rayons en ångströms : boule du modèle boules-bâtons, et rayon de van der Waals (modèle compact)
var EL={C:{b:.36,v:1.7},H:{b:.24,v:1.2},O:{b:.34,v:1.52},N:{b:.34,v:1.55}};

function sub(a,b){return [a[0]-b[0],a[1]-b[1],a[2]-b[2]];}
function add(a,b){return [a[0]+b[0],a[1]+b[1],a[2]+b[2]];}
function mul(a,k){return [a[0]*k,a[1]*k,a[2]*k];}
function dot(a,b){return a[0]*b[0]+a[1]*b[1]+a[2]*b[2];}
function cross(a,b){return [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];}
function len(a){return Math.sqrt(dot(a,a));}
function norm(a){var l=len(a);return [a[0]/l,a[1]/l,a[2]/l];}
function lerp(a,b,t){return [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];}
function qMul(a,b){return [a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1], a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0],
  a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3], a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2]];}
function qNorm(q){var l=Math.sqrt(q[0]*q[0]+q[1]*q[1]+q[2]*q[2]+q[3]*q[3]);return [q[0]/l,q[1]/l,q[2]/l,q[3]/l];}
function qSlerp(a,b,t){var c=a[0]*b[0]+a[1]*b[1]+a[2]*b[2]+a[3]*b[3]; if(c<0){b=[-b[0],-b[1],-b[2],-b[3]];c=-c;}
  if(c>.9995) return qNorm([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t,a[3]+(b[3]-a[3])*t]);
  var th=Math.acos(c), s=Math.sin(th), u=Math.sin((1-t)*th)/s, v=Math.sin(t*th)/s;
  return [a[0]*u+b[0]*v,a[1]*u+b[1]*v,a[2]*u+b[2]*v,a[3]*u+b[3]*v];}
function mFromQ(q){var x=q[0],y=q[1],z=q[2],w=q[3];
  return [1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w), 2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w), 2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)];}
function qFromM(m){var t=m[0]+m[4]+m[8],s;
  if(t>0){s=Math.sqrt(t+1)*2;return [(m[7]-m[5])/s,(m[2]-m[6])/s,(m[3]-m[1])/s,s/4];}
  if(m[0]>m[4]&&m[0]>m[8]){s=Math.sqrt(1+m[0]-m[4]-m[8])*2;return [s/4,(m[1]+m[3])/s,(m[2]+m[6])/s,(m[7]-m[5])/s];}
  if(m[4]>m[8]){s=Math.sqrt(1+m[4]-m[0]-m[8])*2;return [(m[1]+m[3])/s,s/4,(m[5]+m[7])/s,(m[2]-m[6])/s];}
  s=Math.sqrt(1+m[8]-m[0]-m[4])*2;return [(m[2]+m[6])/s,(m[5]+m[7])/s,s/4,(m[3]-m[1])/s];}
// orientation qui amène la direction n face à l'observateur, « up » vers le haut de l'écran
function quatLook(n,up){n=norm(n); var k=dot(up,n); up=norm([up[0]-n[0]*k,up[1]-n[1]*k,up[2]-n[2]*k]); var r=cross(up,n);
  return qNorm(qFromM([r[0],r[1],r[2],up[0],up[1],up[2],n[0],n[1],n[2]]));}
// rotation de p d'un angle a (radians) autour de l'axe passant par o, de direction unitaire u (formule de Rodrigues)
function rot(p,o,u,a){var v=sub(p,o), c=Math.cos(a), s=Math.sin(a);
  return add(o,add(add(mul(v,c),mul(cross(u,v),s)),mul(u,dot(u,v)*(1-c))));}
function h(tag,attrs,html){var e=document.createElement(tag); for(var k in attrs) e.setAttribute(k,attrs[k]); if(html!=null) e.innerHTML=html; return e;}
function fmt(x){return String(Math.round(x)).replace('-','−');}

/* ---------- Énergie potentielle en fonction de l'angle de rotation (kJ/mol) ---------- */
var ENERGIE={
  ethane:{f:function(t){return 6.25*(1-Math.cos(3*t*Math.PI/180));}, max:12.5, graduations:[0,12.5], nom:'12,5'},
  butene:{f:function(t){var r=t*Math.PI/180; return 250*Math.pow(Math.sin(r),2)+2*(1-Math.cos(r));}, max:254, graduations:[0,250], nom:'250'}
};

function viewer(S){
document.title='Stéréochimie 3D · '+S.nom;
var TOR=S.torsion||null, NEW=S.vues.newman||null;
var state={view:'poly',model:'boules',theta:0,prio:false,persp:false,zoom:1,play:false};
var mols=S.molecules.map(function(m){
  var M={el:m.atomes.map(function(a){return a[0];}), base:m.atomes.map(function(a){return [a[1],a[2],a[3]];}), L:m.liaisons, src:m,
    marques:m.marques||{}, groupes:m.groupes||[], voisins:m.atomes.map(function(){return [];}), cache:{}, ancre:{}};
  M.L.forEach(function(b){M.voisins[b[0]].push(b[1]); M.voisins[b[1]].push(b[0]);});
  // dans le dessin, les atomes d'un groupe (CO₂H, NH₂…) sont résumés par l'étiquette posée sur l'atome d'ancrage
  M.groupes.forEach(function(g){g.atomes.forEach(function(i){ if(i!==g.ancre) M.cache[i]=1;}); M.ancre[g.ancre]=g;});
  return M;});

/* ---------- Construction de la page ---------- */
var app=h('div',{'class':'app'});
var header=h('header',{},'<a class="back" href="index.html">← Retour au menu</a><i class="hbreak"></i><h1></h1><p class="sub"></p>');
header.querySelector('h1').textContent=S.nom;
header.querySelector('h1').appendChild(h('small',{})).textContent=S.formule;
header.querySelector('.sub').textContent=S.resume;
var stage=h('div',{'class':'stage'},'<canvas aria-label="Molécule en trois dimensions"></canvas><div class="caption"></div>');
var canvas=stage.querySelector('canvas'), ctx=canvas.getContext('2d'), captionEl=stage.querySelector('.caption');
var vues='<button data-view="free">3D</button><button data-view="poly">'+S.vues.poly.nom+'</button>'+(NEW?'<button data-view="newman">Newman</button>':'');
var panel=h('section',{'class':'panel','aria-label':'Commandes'},
  '<div class="row"><span>Vue</span><div class="seg" id="views">'+vues+'</div></div>'+
  '<div class="row"><span>Modèle</span><div class="seg" id="models"><button data-model="boules">Boules</button><button data-model="compact">Compact</button><button data-model="dessin">Dessin</button></div></div>'+
  '<p class="facts"></p>'+
  '<p class="help">Glisser pour tourner (quand il y a plusieurs molécules, celle qu\'on touche tourne seule), molette ou pincement pour zoomer. « Dessin » trace la représentation de Cram de la molécule telle qu\'on la voit, et la projection de Newman en vue Newman.</p>');
panel.querySelector('.facts').textContent=S.infos;
var slider=null, outTheta=null, playBtn=null, eCanvas=null;
if(TOR){
  var rowT=h('div',{'class':'row','id':'row-tor'},'<span>Rotation</span><div class="tor"><button class="play" aria-label="Animer la rotation">▶</button>'+
    '<input type="range" min="0" max="360" step="1" value="0" aria-label="'+TOR.nom+'"><output>0°</output></div>');
  panel.insertBefore(rowT,panel.querySelector('.facts'));
  slider=rowT.querySelector('input'); outTheta=rowT.querySelector('output'); playBtn=rowT.querySelector('.play');
  if(TOR.bloquee){playBtn.remove(); var rowEZ=h('div',{'class':'row'},'<span>Molécule</span><div class="seg" id="ez"><button data-ez="0">(E)</button><button data-ez="180">(Z)</button></div>');
    panel.insertBefore(rowEZ,panel.querySelector('.facts'));}
  if(TOR.energie){eCanvas=h('canvas',{'class':'energie','aria-label':'Énergie potentielle en fonction de l\'angle'}); panel.insertBefore(eCanvas,panel.querySelector('.facts'));}
}
if(S.prioritaires){var rowP=h('div',{'class':'row'},'<span>Afficher</span><div class="opts"><button id="o-prio">Groupes prioritaires</button></div>'); panel.insertBefore(rowP,panel.querySelector('.facts'));}

/* Réalité augmentée du téléphone : AR Quick Look sur iPhone et iPad (ar/<id>.usdz), WebXR dans Chrome sur Android (ar/<id>.glb) */
var arModule=null;
function chargerAR(){ if(!arModule) arModule=import('./lib/ar-android.js?v='+AR_VERSION); return arModule;}
var AR=(window.STEREO_AR||[]).indexOf(S.id)<0?null:(function(){var a=document.createElement('a');
  if(a.relList&&a.relList.supports&&a.relList.supports('ar')) return 'ios';
  var ua=navigator.userAgent; if(/iPad|iPhone|iPod/.test(ua)||(/Macintosh/.test(ua)&&navigator.maxTouchPoints>1)) return 'ios-lien';
  return /android/i.test(ua)?'android':null;})();
if(AR){var arb=h('button',{'class':'arbtn',type:'button'},'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 3 7v10l9 5 9-5V7l-9-5Zm0 2.3 6.6 3.7L12 11.7 5.4 8 12 4.3ZM5 9.7l6 3.4v6.6l-6-3.4V9.7Zm8 10v-6.6l6-3.4v6.6l-6 3.4Z"/></svg>Voir en réalité augmentée');
  arb.addEventListener('click',function(){
    var url=new URL('ar/'+S.id+(AR==='android'?'.glb':'.usdz')+'?v='+AR_VERSION,location.href).href;
    if(AR==='ios-lien'){location.href=url; return;}
    if(AR==='ios'){var a=document.createElement('a'); a.setAttribute('rel','ar'); a.href=url; a.appendChild(document.createElement('img')); a.click(); return;}
    chargerAR().then(function(m){return m.lancer(url);}).catch(function(){
      if(!panel.querySelector('.alerte')) panel.insertBefore(h('p',{'class':'facts alerte'},'La réalité augmentée n\'a pas pu démarrer sur cet appareil. Dans Chrome, il faut « Services Google Play pour la RA », que Chrome propose d\'installer s\'il manque.'),panel.firstChild);});});
  header.insertBefore(arb,header.querySelector('.hbreak'));
  if(AR==='android') setTimeout(chargerAR,800);
}
app.appendChild(header); app.appendChild(stage); app.appendChild(panel); document.body.appendChild(app);

/* ---------- Géométrie : positions courantes (rotation autour de la liaison choisie) ---------- */
var pos=mols.map(function(M){return M.base.slice();});
function geometrie(){
  mols.forEach(function(M,k){pos[k]=M.base.slice();});
  if(!TOR) return;
  var M=mols[TOR.mol], o=M.base[TOR.axe[0]], u=norm(sub(M.base[TOR.axe[1]],o)), a=(TOR.sens||1)*state.theta*Math.PI/180;
  TOR.mobile.forEach(function(i){pos[TOR.mol][i]=rot(M.base[i],o,u,a);});
}
// angle dièdre entre deux atomes repères, vu dans l'axe de la liaison (degrés, 0 à 360)
function diedre(){var P=pos[TOR.mol], A=P[TOR.axe[0]], B=P[TOR.axe[1]], u=norm(sub(B,A));
  function perp(p,o){var v=sub(p,o); return sub(v,mul(u,dot(v,u)));}
  var a=perp(P[TOR.repere[0]],A), b=perp(P[TOR.repere[1]],B), d=Math.atan2(dot(cross(a,b),u),dot(a,b))*180/Math.PI;
  return (d+360)%360;}
// centre de la scène et rayon à faire tenir dans la vue (sur un tour complet de rotation)
// une molécule seule : sa sphère englobante ; plusieurs côte à côte : leur encombrement en largeur et en hauteur
var centre=[0,0,0], nAt=0, Rmol=0, EX=0, EY=0;
mols.forEach(function(M){M.base.forEach(function(p){centre=add(centre,p); nAt++;});}); centre=mul(centre,1/nAt);
mols.forEach(function(M){var c=[0,0,0]; M.base.forEach(function(p){c=add(c,p);}); c=mul(c,1/M.base.length);
  M.base.forEach(function(p){Rmol=Math.max(Rmol,len(sub(p,c))); EX=Math.max(EX,Math.abs(p[0]-centre[0])); EY=Math.max(EY,Math.abs(p[1]-centre[1]));});});
Rmol+=1; EX=Math.max(EX+1,Rmol); EY=Math.max(EY+1.4,Rmol);
var Rgeo=Math.max(EX,EY);

/* ---------- Vues ---------- */
function quatFor(view){
  if(view==='poly') return [0,0,0,1];
  if(view==='newman'){var P=pos[0]; return quatLook(sub(P[NEW.avant],P[NEW.arriere]),[0,1,0]);}
  return quatLook([.55,.38,1],[0,1,0]);}
// chaque molécule a sa propre orientation et tourne sur place, autour de son centre (plusieurs molécules côte à côte)
var mcentre=mols.map(function(M){var c=[0,0,0]; M.base.forEach(function(p){c=add(c,p);}); return mul(c,1/M.base.length);});
var qs=mols.map(function(){return quatFor('poly');}), cible=-1, W=1, H=1, dpr=1, anim=null;
function scale(){return Math.min(W/2/EX,H/2/EY)*state.zoom*(state.model==='compact'?.72:1);}
function projector(k){var M=mFromQ(qs[k]), pers=state.view==='free'&&state.persp&&state.model!=='dessin', s=scale(), D=Rgeo*4,
    o=sub(mcentre[k],centre), cx=W/2+o[0]*s, cy=H/2-o[1]*s, c=mcentre[k];
  return function(p){p=sub(p,c); var z=M[6]*p[0]+M[7]*p[1]+M[8]*p[2], f=(pers?D/(D-z):1)*s;
    return {x:cx+(M[0]*p[0]+M[1]*p[1]+M[2]*p[2])*f, y:cy-(M[3]*p[0]+M[4]*p[1]+M[5]*p[2])*f, z:z+o[2], f:f};};}

/* ---------- Couleurs (feuille de style) ---------- */
var col={};
function css(n){return getComputedStyle(stage).getPropertyValue(n).trim();}
function rgb(hx){hx=hx.replace('#','');return [parseInt(hx.substr(0,2),16),parseInt(hx.substr(2,2),16),parseInt(hx.substr(4,2),16)];}
function mix(c,t,k){return 'rgb('+c.map(function(v,i){return Math.round(v+(t[i]-v)*k);}).join(',')+')';}
function applyTheme(){['C','H','O','N'].forEach(function(e){var c=rgb(css('--el-'+e.toLowerCase()));
    col[e]={hi:mix(c,[255,255,255],.6),mid:mix(c,[0,0,0],0),lo:mix(c,[0,0,0],.35),rim:mix(c,[0,0,0],.55),bond:mix(c,[0,0,0],.15)};});
  ['ink','surface','muted','bleu','rouge','accent','bond'].forEach(function(k){col[k]=css('--'+k);}); draw();}

/* ---------- Dessin en trois dimensions (boules et bâtons, compact) ---------- */
function render3D(s){
  var items=[], compact=state.model==='compact';
  mols.forEach(function(M,k){var P=pos[k], proj=projector(k);
    function rayon(i){var e=EL[M.el[i]]||EL.C; return compact?e.v:e.b;}
    P.forEach(function(p,i){var t=proj(p); items.push({k:'atom',x:t.x,y:t.y,z:t.z,r:rayon(i)*t.f,el:M.el[i],marque:M.marques[i],
      prio:state.prio&&(M.src.prioritaires||[]).indexOf(i)>=0});});
    if(compact) return;
    M.L.forEach(function(b){var A=P[b[0]], B=P[b[1]], d=norm(sub(B,A)), off=[[0,0,0]], w=.1;
      if(b[2]>1){ // liaison multiple : traits parallèles, dans le plan des substituants (double) ou face à l'écran (triple)
        var k3=M.voisins[b[0]].filter(function(j){return j!==b[1];})[0], n;
        if(b[2]===2&&k3!=null){n=norm(cross(d,cross(sub(P[k3],A),d)));}
        else {var Mq=mFromQ(qs[k]); n=norm(cross(d,[Mq[6],Mq[7],Mq[8]]));}
        off=b[2]===2?[mul(n,.17),mul(n,-.17)]:[[0,0,0],mul(n,.22),mul(n,-.22)]; w=.065;}
      off.forEach(function(o){var nseg=6;
        for(var i=0;i<nseg;i++){var a=proj(add(lerp(A,B,i/nseg),o)), c=proj(add(lerp(A,B,(i+1)/nseg),o));
          items.push({k:'bond',A:a,B:c,z:(a.z+c.z)/2-.05,w:2*w*(a.f+c.f)/2,el:M.el[i<nseg/2?b[0]:b[1]]});}});});});
  items.sort(function(a,b){return a.z-b.z;});
  items.forEach(function(it){
    if(it.k==='atom'){var c=col[it.el]||col.C, g=ctx.createRadialGradient(it.x-it.r*.35,it.y-it.r*.4,it.r*.05,it.x,it.y,it.r);
      g.addColorStop(0,c.hi); g.addColorStop(.55,c.mid); g.addColorStop(1,c.lo);
      ctx.beginPath(); ctx.arc(it.x,it.y,it.r,0,6.2832); ctx.fillStyle=g; ctx.fill(); ctx.lineWidth=.8; ctx.strokeStyle=c.rim; ctx.stroke();
      if(it.marque){ctx.beginPath(); ctx.arc(it.x,it.y,it.r+2.5,0,6.2832); ctx.lineWidth=3; ctx.strokeStyle=col[it.marque]; ctx.stroke();}
      if(it.prio){ctx.beginPath(); ctx.arc(it.x,it.y,it.r+4,0,6.2832); ctx.lineWidth=2.5; ctx.strokeStyle=col.accent; ctx.setLineDash([5,3]); ctx.stroke(); ctx.setLineDash([]);}}
    else{ctx.beginPath(); ctx.moveTo(it.A.x,it.A.y); ctx.lineTo(it.B.x,it.B.y); ctx.lineCap='round';
      ctx.lineWidth=it.w+1.6; ctx.strokeStyle=(col[it.el]||col.C).rim; ctx.stroke();
      ctx.lineWidth=it.w; ctx.strokeStyle=(col[it.el]||col.C).bond; ctx.stroke();}});
}

/* ---------- Dessin à plat : représentation de Cram, ou projection de Newman ---------- */
function texte(x,y,t,align,color,fs){ctx.font='500 '+fs+'px "IBM Plex Sans",system-ui,sans-serif'; ctx.textAlign=align; ctx.textBaseline='middle';
  ctx.lineJoin='round'; ctx.lineWidth=5; ctx.strokeStyle=col.surface; ctx.strokeText(t,x,y); ctx.fillStyle=color; ctx.fillText(t,x,y);}
function largeur(t,fs){ctx.font='500 '+fs+'px "IBM Plex Sans",system-ui,sans-serif'; return ctx.measureText(t).width;}
function renderDessin(s){
  var fs=Math.max(10,Math.min(22,.44*s)), newman=state.view==='newman'&&!anim&&NEW;
  ctx.lineCap='round';
  mols.forEach(function(M,k){var P=pos[k], T=P.map(projector(k)), vis=function(i){return !M.cache[i];};
    // graphe visible : un groupe compte pour un seul atome (son ancre)
    var deg=M.el.map(function(_,i){return vis(i)?M.voisins[i].filter(vis).length:0;});
    var D=T.map(function(t){return {x:t.x,y:t.y};}), L3=function(i,j){return len(sub(P[i],P[j]));};
    var etiquette={};   // atome -> texte affiché
    M.el.forEach(function(e,i){ if(vis(i)) etiquette[i]=e;});
    if(newman&&k===0){ // projection de Newman : carbone de devant = point, carbone de derrière = cercle
      var F=NEW.avant, B=NEW.arriere, c={x:T[F].x,y:T[F].y}, Rc=.5*s, avant=[], arriere=[];
      M.voisins[F].filter(vis).forEach(function(j){ if(j!==B) avant.push(j);});
      M.voisins[B].filter(vis).forEach(function(j){ if(j!==F) arriere.push(j);});
      function ang(j){return Math.atan2(T[j].y-c.y,T[j].x-c.x);}
      var angAv=avant.map(ang);
      ctx.beginPath(); ctx.arc(c.x,c.y,Rc,0,6.2832); ctx.lineWidth=1.8; ctx.strokeStyle=col[M.marques[B]]||col.ink; ctx.stroke();
      arriere.forEach(function(j){var a=ang(j); // substituant éclipsé : légèrement décalé, comme dans les dessins
        avant.forEach(function(f,n){var b=angAv[n], d=Math.atan2(Math.sin(a-b),Math.cos(a-b)); if(Math.abs(d)>=.3) return;
          // on décale du côté opposé au texte de l'étiquette de devant (« CO₂H » s'écrit vers la droite, « H₂N » vers la gauche)
          var versDroite=!(M.ancre[f]&&T[f].x<c.x-2), a1=b+.5, a2=b-.5;
          if(M.ancre[f]) a=(Math.cos(a1)<Math.cos(a2))===versDroite?a1:a2; else a=b+(d>=0?.5:-.5);});
        var r1=Rc, r2=Rc+.95*s; D[j]={x:c.x+Math.cos(a)*r2,y:c.y+Math.sin(a)*r2};
        ctx.beginPath(); ctx.moveTo(c.x+Math.cos(a)*r1,c.y+Math.sin(a)*r1); ctx.lineTo(c.x+Math.cos(a)*(r2-.3*fs*1.2),c.y+Math.sin(a)*(r2-.3*fs*1.2)); ctx.lineWidth=1.8; ctx.strokeStyle=col.ink; ctx.stroke();});
      avant.forEach(function(j){var a=ang(j), r2=Rc+.62*s; D[j]={x:c.x+Math.cos(a)*r2,y:c.y+Math.sin(a)*r2};
        ctx.beginPath(); ctx.moveTo(c.x,c.y); ctx.lineTo(c.x+Math.cos(a)*(r2-.36*fs*1.2),c.y+Math.sin(a)*(r2-.36*fs*1.2)); ctx.lineWidth=1.8; ctx.strokeStyle=col.ink; ctx.stroke();});
      ctx.beginPath(); ctx.arc(c.x,c.y,3.6,0,6.2832); ctx.fillStyle=col[M.marques[F]]||col.ink; ctx.fill();
      delete etiquette[F]; delete etiquette[B];
      avant.concat(arriere).forEach(function(j){ // autres liaisons du substituant (rare : chaîne plus longue), ignorées
        etiquetter(M,j,D,etiquette,fs,j,avant.indexOf(j)>=0?F:B);});
      return;}
    // Cram : longueur et écartement des liaisons terminales, comme on les dessine à la main
    M.el.forEach(function(_,i){ if(!vis(i)||deg[i]<2) return;
      var term=M.voisins[i].filter(function(j){return vis(j)&&deg[j]===1;});
      term.forEach(function(j){var dx=T[j].x-T[i].x, dy=T[j].y-T[i].y, l=Math.hypot(dx,dy), Lmin=Math.max(.8*L3(i,j)*s,2.1*fs);
        if(l<1e-6){dx=0;dy=-1;l=1;} var k2=Math.max(l,Lmin)/l; D[j]={x:T[i].x+dx*k2,y:T[i].y+dy*k2};});
      for(var it=0;it<4;it++){ // deux liaisons presque superposées à l'écran : on les écarte
        var nb=M.voisins[i].filter(vis);
        nb.forEach(function(j){ if(term.indexOf(j)<0) return;
          nb.forEach(function(m2){ if(m2===j) return;
            var aj=Math.atan2(D[j].y-T[i].y,D[j].x-T[i].x), am=Math.atan2(D[m2].y-T[i].y,D[m2].x-T[i].x), d=Math.atan2(Math.sin(aj-am),Math.cos(aj-am)), min=.8;
            if(Math.abs(d)<min){var push=(min-Math.abs(d))*(term.indexOf(m2)>=0?.5:1)*(d>=0?1:-1), l=Math.hypot(D[j].x-T[i].x,D[j].y-T[i].y), a=aj+push;
              D[j]={x:T[i].x+Math.cos(a)*l,y:T[i].y+Math.sin(a)*l};}});});}});
    // liaisons
    M.L.forEach(function(b){var i=b[0], j=b[1]; if(!vis(i)||!vis(j)) return;
      var c0=deg[i]>=deg[j]?i:j, c1=c0===i?j:i;   // le triangle part de l'atome le plus lié (centre stéréogène)
      var A=D[c0], Bp=D[c1], dx=Bp.x-A.x, dy=Bp.y-A.y, l=Math.hypot(dx,dy); if(l<1) return; dx/=l; dy/=l;
      var r0=retrait(M,c0,fs), r1=retrait(M,c1,fs), a={x:A.x+dx*r0,y:A.y+dy*r0}, e={x:Bp.x-dx*r1,y:Bp.y-dy*r1}, nx=-dy, ny=dx;
      var r=(T[c1].z-T[c0].z)/L3(c0,c1);
      ctx.strokeStyle=col.ink; ctx.fillStyle=col.ink; ctx.lineWidth=1.8;
      if(b[2]===1&&r>.3){ctx.beginPath(); ctx.moveTo(a.x,a.y); ctx.lineTo(e.x+nx*4.2,e.y+ny*4.2); ctx.lineTo(e.x-nx*4.2,e.y-ny*4.2); ctx.closePath(); ctx.fill();}
      else if(b[2]===1&&r<-.3){var n=7; for(var t=1;t<=n;t++){var f=t/n, px=a.x+(e.x-a.x)*f, py=a.y+(e.y-a.y)*f, w=4.2*f+.6;
        ctx.beginPath(); ctx.moveTo(px+nx*w,py+ny*w); ctx.lineTo(px-nx*w,py-ny*w); ctx.lineWidth=1.6; ctx.stroke();}}
      else {var offs=b[2]===1?[0]:b[2]===2?[-2.6,2.6]:[-4,0,4];
        offs.forEach(function(o){ctx.beginPath(); ctx.moveTo(a.x+nx*o,a.y+ny*o); ctx.lineTo(e.x+nx*o,e.y+ny*o); ctx.stroke();});}});
    Object.keys(etiquette).forEach(function(i){i=+i; var att=M.voisins[i].filter(vis)[0]; etiquetter(M,i,D,etiquette,fs,i,att);});
    if(state.prio) cadresPrio(M,D,fs,T);
  });
}
// recul du trait devant une étiquette (lettre ou groupe)
function retrait(M,i,fs){return .5*fs;}
function etiquetter(M,i,D,etiquette,fs,_,att){
  var g=M.ancre[i], col0=col[M.marques[i]]||col.ink;
  if(g){var gauche=att!=null&&D[i].x<D[att].x-2, t=gauche?g.g:g.d, w1=largeur(gauche?t.slice(-1):t[0],fs);
    texte(gauche?D[i].x+w1/2:D[i].x-w1/2,D[i].y,t,gauche?'right':'left',col0,fs); return;}
  texte(D[i].x,D[i].y,M.el[i],'center',col0,fs);
}
// groupes prioritaires encadrés (comme la figure 12) et axe de la double liaison
function cadresPrio(M,D,fs,T){
  var C=M.L.filter(function(b){return b[2]===2&&M.el[b[0]]==='C'&&M.el[b[1]]==='C';})[0];
  if(C){var a=D[C[0]], b=D[C[1]], dx=b.x-a.x, dy=b.y-a.y, l=Math.hypot(dx,dy)||1, ext=2.6*fs; dx/=l; dy/=l;
    ctx.save(); ctx.setLineDash([6,5]); ctx.lineWidth=1.4; ctx.strokeStyle=col.accent; ctx.beginPath();
    ctx.moveTo(a.x-dx*ext,a.y-dy*ext); ctx.lineTo(b.x+dx*ext,b.y+dy*ext); ctx.stroke(); ctx.restore();}
  (M.src.prioritaires||[]).forEach(function(i){var g=M.ancre[i], att=M.voisins[i].filter(function(j){return !M.cache[j];})[0];
    var gauche=D[i].x<D[att].x-2, t=g?(gauche?g.g:g.d):M.el[i], w=largeur(t,fs), w1=largeur(gauche?t.slice(-1):t[0],fs);
    var x0=gauche?D[i].x+w1/2-w:D[i].x-w1/2; ctx.beginPath(); ctx.lineWidth=1.8; ctx.strokeStyle=col.accent;
    if(ctx.roundRect) ctx.roundRect(x0-4,D[i].y-fs*.72,w+8,fs*1.44,5); else ctx.rect(x0-4,D[i].y-fs*.72,w+8,fs*1.44); ctx.stroke();});
}

function render(){
  ctx.setTransform(dpr,0,0,dpr,0,0); ctx.clearRect(0,0,W,H);
  geometrie(); var s=scale();
  if(state.model==='dessin') renderDessin(s); else render3D(s);
  // nom de chaque molécule, sous elle
  mols.forEach(function(M,k){ if(!M.src.etiquette) return; var T=pos[k].map(projector(k)), x=0, y=-1e9;
    T.forEach(function(t){x+=t.x/T.length; y=Math.max(y,t.y);});
    ctx.font='500 13px "IBM Plex Sans",system-ui,sans-serif'; ctx.textAlign='center'; ctx.textBaseline='top'; ctx.fillStyle=col.muted; ctx.fillText(M.src.etiquette,x,y+(state.model==='dessin'?Math.max(.6*s,2.6*Math.max(10,Math.min(22,.44*s))):.6*s));});
  caption(); if(eCanvas) courbe();
}
function nomConf(){var d=diedre(), m=((d%120)+120)%120;
  if(Math.min(m,120-m)<4) return 'éclipsée'; if(Math.abs(m-60)<4) return 'décalée'; return '';}
function caption(){var t='';
  if(TOR){var th=state.theta;
    if(TOR.bloquee){var E=ENERGIE.butene.f(th);
      t=th%360===0?'<b>(E)-but-2-ène</b>':th===180?'<b>(Z)-but-2-ène</b>':'θ = <b>'+fmt(th)+'°</b> · il faudrait ≈ <b>'+fmt(E)+' kJ·mol⁻¹</b> : impossible à température ambiante';
      if(th>60&&th<120) t+=' · liaison π rompue';}
    else {var n=nomConf(); t='θ = <b>'+fmt(th)+'°</b>'+(n?' · conformation <b>'+n+'</b>':'');}}
    captionEl.innerHTML=t;}

/* ---------- Courbe d'énergie ---------- */
function courbe(){var E=ENERGIE[TOR.energie], c=eCanvas, w=c.clientWidth||280, hh=c.clientHeight||130, x=c.getContext('2d');
  c.width=Math.round(w*dpr); c.height=Math.round(hh*dpr); x.setTransform(dpr,0,0,dpr,0,0);
  var L=34, R=16, Tp=12, B=22, X=function(t){return L+(w-L-R)*t/360;}, Y=function(e){return Tp+(hh-Tp-B)*(1-e/E.max);};
  x.font='11px "IBM Plex Mono",monospace'; x.fillStyle=col.muted; x.strokeStyle=col.muted; x.lineWidth=1;
  x.beginPath(); x.moveTo(L,Tp); x.lineTo(L,hh-B); x.lineTo(w-R,hh-B); x.stroke();
  x.textAlign='right'; x.textBaseline='middle'; E.graduations.forEach(function(g){x.fillText(g?E.nom:'0',L-4,Y(g));});
  x.textAlign='center'; x.textBaseline='top'; [0,60,120,180,240,300,360].forEach(function(t){x.fillText(t,X(t),hh-B+4);});
  x.textAlign='left'; x.fillText('Ep (kJ/mol)',L+4,0);
  x.beginPath(); for(var t=0;t<=360;t+=2){var px=X(t), py=Y(E.f(t)); if(t) x.lineTo(px,py); else x.moveTo(px,py);} x.lineWidth=1.8; x.strokeStyle=col.accent; x.stroke();
  var th=((state.theta%360)+360)%360; x.beginPath(); x.arc(X(th),Y(E.f(th)),5,0,6.2832); x.fillStyle=col.rouge; x.fill();}

var pending=false;
function draw(){ if(pending) return; pending=true; requestAnimationFrame(function(){pending=false; render();});}
function resize(){W=stage.clientWidth||1; H=stage.clientHeight||1; dpr=Math.min(window.devicePixelRatio||1,3);
  canvas.width=Math.round(W*dpr); canvas.height=Math.round(H*dpr); draw();}

/* ---------- Changement de vue ---------- */
var reduce=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
function goTo(view){geometrie(); var q1=quatFor(view); if(reduce){qs=qs.map(function(){return q1;});anim=null;draw();return;}
  anim={q0:qs.slice(),q1:q1,t0:performance.now()}; requestAnimationFrame(tick);}
function tick(now){ if(!anim) return; var t=Math.min(1,(now-anim.t0)/450), e=t*t*(3-2*t);
  qs=anim.q0.map(function(a){return qSlerp(a,anim.q1,e);}); if(t>=1){qs=qs.map(function(){return anim.q1;});anim=null;} else requestAnimationFrame(tick); draw();}

/* ---------- Commandes ---------- */
function press(el,on){el.setAttribute('aria-pressed',on?'true':'false');}
function sync(){
  panel.querySelectorAll('#views button').forEach(function(b){press(b,b.getAttribute('data-view')===state.view);});
  panel.querySelectorAll('#models button').forEach(function(b){press(b,b.getAttribute('data-model')===state.model);});
  panel.querySelectorAll('#ez button').forEach(function(b){press(b,+b.getAttribute('data-ez')===state.theta);});
  var op=panel.querySelector('#o-prio'); if(op) press(op,state.prio);
  if(slider){slider.value=state.theta; outTheta.textContent=fmt(state.theta)+'°'; if(playBtn){playBtn.textContent=state.play?'❚❚':'▶'; press(playBtn,state.play);}}
  draw();}
panel.addEventListener('click',function(e){var b=e.target.closest('button'); if(!b||b.disabled) return;
  if(b.hasAttribute('data-view')){state.view=b.getAttribute('data-view'); goTo(state.view);}
  else if(b.hasAttribute('data-model')) state.model=b.getAttribute('data-model');
  else if(b.hasAttribute('data-ez')){state.theta=+b.getAttribute('data-ez'); depart=state.theta;}
  else if(b.id==='o-prio') state.prio=!state.prio;
  else if(b===playBtn){state.play=!state.play; if(state.play){last=0; requestAnimationFrame(joue);}}
  sync();});
// rotation : en vue Newman, la vue suit la liaison (elle ne bouge pas), le carbone mobile tourne
var depart=0, retour=null;
if(slider){
  slider.addEventListener('pointerdown',function(){depart=TOR.bloquee?(state.theta>=90&&state.theta<270?180:0):state.theta; state.play=false; retour=null;});
  slider.addEventListener('input',function(){state.theta=+slider.value; state.play=false; sync();});
  // double liaison : lâchée, la molécule revient d'où elle est partie (la barrière n'est jamais franchie)
  slider.addEventListener('change',function(){ if(!TOR.bloquee) return; retour={de:state.theta,a:depart,t0:performance.now()}; requestAnimationFrame(revient);});
}
function revient(now){ if(!retour) return; var t=Math.min(1,(now-retour.t0)/700), e=1-Math.pow(1-t,3);
  state.theta=Math.round(retour.de+(retour.a-retour.de)*e); if(t>=1) retour=null; else requestAnimationFrame(revient); sync();}
var last=0;
function joue(now){ if(!state.play) return; if(last){state.theta=(state.theta+Math.min(50,now-last)*.06)%360;} last=now;
  state.theta=Math.round(state.theta*10)/10; slider.value=state.theta; outTheta.textContent=fmt(state.theta)+'°'; draw(); requestAnimationFrame(joue);}

/* ---------- Gestes : glisser = tourner, pincer ou molette = zoomer ---------- */
var pts={}, pinch=0, twist=0;
function count(){return Object.keys(pts).length;}
function spread(){var k=Object.keys(pts);return Math.hypot(pts[k[0]].x-pts[k[1]].x,pts[k[0]].y-pts[k[1]].y);}
function slant(){var k=Object.keys(pts);return Math.atan2(pts[k[1]].y-pts[k[0]].y,pts[k[1]].x-pts[k[0]].x);}
stage.addEventListener('pointerdown',function(e){pts[e.pointerId]={x:e.clientX,y:e.clientY};
  if(count()===1){cible=-1; if(mols.length>1){var b=stage.getBoundingClientRect(), x=e.clientX-b.left, bd=Infinity; // la molécule la plus proche du doigt
    mols.forEach(function(M,k){var t=projector(k)(mcentre[k]), d=Math.abs(t.x-x); if(d<bd){bd=d;cible=k;}});}}
  try{stage.setPointerCapture(e.pointerId);}catch(_){ } stage.classList.add('dragging'); if(count()===2){pinch=spread(); twist=slant();}});
stage.addEventListener('pointermove',function(e){var p=pts[e.pointerId]; if(!p) return;
  var dx=e.clientX-p.x, dy=e.clientY-p.y; p.x=e.clientX; p.y=e.clientY;
  if(count()===2){var s=spread(), a=slant(), da=a-twist; if(da>Math.PI) da-=2*Math.PI; else if(da<-Math.PI) da+=2*Math.PI;
    if(pinch>0){anim=null; tourne([0,0,Math.sin(-da/2),Math.cos(-da/2)]); setZoom(state.zoom*s/pinch);}
    pinch=s; twist=a; return;}
  if(count()!==1||(!dx&&!dy)) return;
  if(state.view!=='free'){state.view='free'; sync();}
  anim=null; var l=Math.hypot(dx,dy), hf=l*.005, sn=Math.sin(hf)/l;
  tourne([dy*sn,dx*sn,0,Math.cos(hf)]); draw();});
// rotation de la molécule touchée (de toutes, si le doigt n'est sur aucune en particulier)
function tourne(r){qs=qs.map(function(q,k){return cible<0||cible===k?qNorm(qMul(r,q)):q;});}
function up(e){delete pts[e.pointerId]; pinch=0; if(!count()) stage.classList.remove('dragging');}
stage.addEventListener('pointerup',up); stage.addEventListener('pointercancel',up);
stage.addEventListener('wheel',function(e){e.preventDefault(); setZoom(state.zoom*Math.exp(-e.deltaY*.0015));},{passive:false});
function setZoom(z){state.zoom=Math.max(.5,Math.min(5,z)); draw();}

/* ---------- Démarrage ---------- */
if(window.ResizeObserver) new ResizeObserver(resize).observe(stage); else window.addEventListener('resize',resize);
if(window.matchMedia) matchMedia('(prefers-color-scheme: dark)').addEventListener('change',applyTheme);
resize(); applyTheme(); sync();
window.stereo={state:state,set:function(o){for(var k in o) state[k]=o[k]; if(o.view){geometrie(); var q1=quatFor(o.view); qs=qs.map(function(){return q1;}); anim=null;} sync(); render();}};   // pour les contrôles
}

/* ---------- Démarrage selon la page ---------- */
function find(id){return ALL.filter(function(s){return s.id===id;})[0];}
var id=document.body.getAttribute('data-scene'), liste=document.getElementById('liste');
if(id){var S=find(id); if(S) viewer(S); else document.body.textContent='Page inconnue : '+id;}
else if(liste){
  (window.STEREO_FAMILLES||[]).forEach(function(f){var ids=ALL.filter(function(s){return s.famille===f.id;}); if(!ids.length) return;
    var h2=document.createElement('h2'); h2.textContent=f.nom; liste.appendChild(h2);
    var ul=document.createElement('ul'); liste.appendChild(ul);
    ids.forEach(function(s){var li=document.createElement('li'), a=document.createElement('a');
      a.href=s.id+'.html'; a.textContent=s.nom; var c=document.createElement('code'); c.textContent=s.formule; a.appendChild(c);
      var sm=document.createElement('small'); sm.textContent=s.resume; a.appendChild(sm); li.appendChild(a); ul.appendChild(li);});});
}
})();
