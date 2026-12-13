/* Stéréochimie 3D : page scanner (reprise de Poly3D Cristallochimie). La caméra envoie des images au module de reconnaissance (reco.js, dans un worker).
   Quand deux images de suite désignent la même page, on l'ouvre, comme si on l'avait choisie dans la liste.
   La caméra s'arrête alors ; le bouton retour du téléphone ramène au scanner. */
(function(){
'use strict';
var video=document.getElementById('video'), msg=document.getElementById('msg'), mesure=document.getElementById('mesure'),
    start=document.getElementById('start'), etat=document.getElementById('etat'), viseur=document.getElementById('viseur');
var NOMS={}; (window.STEREO_SCENES||[]).forEach(function(s){NOMS[s.id]=s.nom;});
var canvas=document.createElement('canvas'), ctx=canvas.getContext('2d',{willReadFrequently:true}), worker=null, busy=false, timer=null;
var candidat=null, suite=0, debut=0, parti=false;   // reconnaissance en cours de confirmation

function fail(text){start.hidden=false; start.firstElementChild.innerHTML='<p></p><a class="lien" href="index.html">Choisir dans la liste</a>'; start.querySelector('p').textContent=text; etat.hidden=true; viseur.hidden=true;}
function next(ms){clearTimeout(timer); timer=setTimeout(tick,ms);}

function tick(){
  if(parti) return;
  if(busy||!video.videoWidth||document.hidden){next(300); return;}
  // image réduite : petit côté de 720 pixels au plus, grand côté limité à 1280 (recadré au centre) : assez fin pour des figures au trait vues de près
  var vw=video.videoWidth, vh=video.videoHeight, k=Math.min(1,720/Math.min(vw,vh)), w=Math.round(Math.min(vw*k,1280)), h=Math.round(Math.min(vh*k,1280));
  canvas.width=w; canvas.height=h; ctx.drawImage(video,(vw-w/k)/2,(vh-h/k)/2,w/k,h/k,0,0,w,h);
  var d=ctx.getImageData(0,0,w,h); busy=true; worker.postMessage({rgba:d.data,w:w,h:h},[d.data.buffer]);
}
function arreter(){var st=video.srcObject; if(st) st.getTracks().forEach(function(t){t.stop();}); video.srcObject=null; clearTimeout(timer); lance=false;}
function ouvrir(id){ // ouvre la fiche de la structure reconnue, après avoir éteint la caméra
  parti=true; msg.className='msg ok'; msg.textContent=(NOMS[id]||id)+' reconnu';
  arreter(); setTimeout(function(){location.href=id+'.html';},350);
}
function onResult(e){var r=e.data; busy=false; if(parti) return;
  if(r.id&&r.id===candidat) suite++; else {candidat=r.id; suite=r.id?1:0;}
  mesure.textContent=''; msg.className='msg'; if(!debut) debut=Date.now();
  // sans résultat au bout de quelques secondes, le plus souvent le téléphone est trop près de la feuille
  msg.textContent=r.id?'Figure repérée, ne bougez plus…':(Date.now()-debut>5000?'Reculez un peu, ou rapprochez-vous : la figure encadrée au centre du rectangle':'Recherche d\'une figure…');
  if(candidat&&suite>=2){ouvrir(candidat); return;}   // deux reconnaissances de suite sont demandées
  next(150);
}
var lance=false;
function run(){
  if(lance) return; lance=true; parti=false; candidat=null; suite=0; debut=0;
  if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){fail('Ce navigateur ne donne pas accès à la caméra.'); return;}
  navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1080}}}).then(function(stream){
    video.srcObject=stream; start.hidden=true; etat.hidden=false; viseur.hidden=false; msg.className='msg'; msg.textContent='Recherche d\'une figure…';
    if(!worker){worker=new Worker('reco.js?v=2'); worker.onmessage=onResult; worker.onerror=function(){fail('La reconnaissance n\'a pas pu démarrer.');};}
    var p=video.play(); if(p&&p.catch) p.catch(function(){});
    busy=false; next(0);
  }).catch(function(){lance=false; fail('La caméra n\'est pas accessible. Autorisez-la dans le navigateur, ou choisissez la molécule dans la liste.');});
}
document.getElementById('go').addEventListener('click',run);
// caméra déjà autorisée : on démarre sans redemander, après avoir laissé le temps de lire le message
function auto(){ if(navigator.permissions&&navigator.permissions.query) navigator.permissions.query({name:'camera'}).then(function(s){ if(s.state==='granted') setTimeout(run,1500);}).catch(function(){});}
auto();
// retour au scanner par le bouton retour du téléphone : la page peut revenir de la mémoire, caméra éteinte
window.addEventListener('pageshow',function(e){ if(e.persisted){lance=false; start.hidden=false; etat.hidden=true; viseur.hidden=true; auto();}});
})();
