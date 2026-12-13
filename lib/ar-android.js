/* Stéréochimie 3D : réalité augmentée sur Android, dans Chrome (WebXR).
   La molécule apparaît tout de suite à 45 cm devant le téléphone, un peu sous le regard, et reste fixe dans la pièce :
   on peut tourner autour en bougeant le téléphone, sans attendre qu'une table ou le sol soit repéré.
   Un doigt fait tourner la molécule sur place, deux doigts la zooment ; « Ramener devant moi » la replace.
   Utilise three.js (lib/three-ar.min.js, licence MIT) et le modèle ar/<id>.glb fait par tools/build-ar.py. */
import {WebGLRenderer,Scene,PerspectiveCamera,HemisphereLight,DirectionalLight,Group,Vector3,Box3,Quaternion,GLTFLoader} from './three-ar.min.js';

const DISTANCE=.45, BAISSE=.12, TAILLE=.6;   // mètres devant et sous le téléphone ; échelle (modèle de 25 cm × 0,6 = 15 cm)

export async function supporte(){
  try{return !!(navigator.xr&&await navigator.xr.isSessionSupported('immersive-ar'));}catch(_){return false;}
}

export async function lancer(url,fin){
  const couche=document.createElement('div'); couche.className='xrcouche';
  couche.innerHTML='<div class="xrbarre"><button type="button" class="xrquitter">Quitter</button><button type="button" class="xrrecentrer">Ramener devant moi</button></div>'+
    '<p class="xraide">Chargement de la molécule…</p>';
  document.body.appendChild(couche);
  let session;
  try{ // en premier, tant que le geste du doigt est encore valable
    session=await navigator.xr.requestSession('immersive-ar',{requiredFeatures:['local'],optionalFeatures:['dom-overlay'],domOverlay:{root:couche}});
  }catch(e){couche.remove(); throw e;}
  const aide=couche.querySelector('.xraide');
  const renderer=new WebGLRenderer({alpha:true,antialias:true});
  renderer.xr.enabled=true; renderer.xr.setReferenceSpaceType('local');
  await renderer.xr.setSession(session);
  const scene=new Scene(), camera=new PerspectiveCamera();
  scene.add(new HemisphereLight(0xffffff,0x9aa0a8,2.2));
  const soleil=new DirectionalLight(0xffffff,1.6); soleil.position.set(.5,1,.4); scene.add(soleil);
  const pivot=new Group(); pivot.visible=false; scene.add(pivot);
  let pret=false, aPlacer=true;
  new GLTFLoader().load(url,function(g){
    const m=g.scene, c=new Box3().setFromObject(m).getCenter(new Vector3());
    m.position.sub(c); pivot.add(m); pivot.scale.setScalar(TAILLE); pret=true;
    aide.textContent='Un doigt : tourner la molécule · deux doigts : zoomer · ou tournez autour avec le téléphone';
  },undefined,function(){aide.textContent='La molécule n\'a pas pu être chargée.';});

  let vue=null;   // position et orientation du téléphone, d'après la dernière image
  function placer(){ // devant le téléphone, à l'horizontale
    const p=new Vector3().copy(vue.position), q=new Quaternion().copy(vue.orientation);
    const devant=new Vector3(0,0,-1).applyQuaternion(q); devant.y=0;
    if(devant.lengthSq()<1e-4) devant.set(0,0,-1); devant.normalize();
    pivot.position.copy(p).addScaledVector(devant,DISTANCE); pivot.position.y-=BAISSE;
    pivot.quaternion.setFromUnitVectors(new Vector3(0,0,1),devant.clone().negate());
    pivot.visible=true; aPlacer=false;
  }
  renderer.setAnimationLoop(function(t,frame){
    const pose=frame&&frame.getViewerPose(renderer.xr.getReferenceSpace());
    if(pose) vue=pose.transform;
    if(vue&&pret&&aPlacer) placer();
    renderer.render(scene,camera);
  });

  // gestes sur la couche : un doigt tourne la molécule (axe vertical, et bascule), deux doigts zooment
  const doigts=new Map(); let ecart=0;
  const dist=()=>{const [a,b]=[...doigts.values()]; return Math.hypot(a.x-b.x,a.y-b.y);};
  couche.addEventListener('pointerdown',function(e){ if(e.target.closest('button')) return;
    doigts.set(e.pointerId,{x:e.clientX,y:e.clientY}); if(doigts.size===2) ecart=dist();});
  couche.addEventListener('pointermove',function(e){const d=doigts.get(e.pointerId); if(!d) return;
    const dx=e.clientX-d.x, dy=e.clientY-d.y; d.x=e.clientX; d.y=e.clientY;
    if(doigts.size===2){const s=dist(); if(ecart>0){const k=Math.min(3,Math.max(.25,pivot.scale.x*s/ecart)); pivot.scale.setScalar(k);} ecart=s; return;}
    if(doigts.size!==1) return;
    pivot.rotateOnWorldAxis(new Vector3(0,1,0),dx*.01);
    if(!vue) return; const q=new Quaternion().copy(vue.orientation);
    const droite=new Vector3(1,0,0).applyQuaternion(q); droite.y=0;
    if(droite.lengthSq()>1e-4) pivot.rotateOnWorldAxis(droite.normalize(),dy*.01);});
  const lever=function(e){doigts.delete(e.pointerId); ecart=0;};
  couche.addEventListener('pointerup',lever); couche.addEventListener('pointercancel',lever);
  couche.querySelector('.xrrecentrer').addEventListener('click',function(){aPlacer=true;});
  couche.querySelector('.xrquitter').addEventListener('click',function(){session.end();});
  session.addEventListener('end',function(){renderer.setAnimationLoop(null); renderer.dispose(); couche.remove(); if(fin) fin();});
}
