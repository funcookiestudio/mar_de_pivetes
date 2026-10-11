/* canhoes-sistema.js — requer canhoes-core.js carregado antes (THREE global).
   Só canhões: sem navio, mar, plataforma ou ilha. O seu jogo fornece alvos e terreno.
   USO:
     BAL.WY=nivelDoMar; BAL.ground=(x,z)=>alturaDoChao; BAL.wind.set(vx,0,vz);
     const rig=new CannonRig(grupoDoNavio,{level:0,
        hit:(q,p,bala)=>[{point,normal,type:'hull'|'mast'|'sail',target,stop:true}] ou null, // sua colisão (segmento q→p)
        onDamage:(h,bala,dano)=>{...}, onLand:(bala,'water'|'ground'|'lost')=>{...}, onShot:(rig)=>{...}});
     rig.root.position.set(...); rig.root.rotation.y=...;   // posição e lado da bordada
     rig.aim(elevGraus,giroGraus); rig.fire(velocidadeDoNavioNoMundo);
     a cada quadro: rig.update(dt); FX.update(dt);           // FX.update uma vez só por quadro
     guia de mira: rig.preview(velocidadeDoNavio).pts        // pontos no mundo
   Escala do mundo k vezes maior: root.scale.setScalar(k); BAL.g*=k; BAL.CD/=k.            */
const FX=(()=>{const mat={},bx=new THREE.BoxGeometry(1,1,1),ps=[],rs=[];let sc,AC,mute=false;
 const rv=k=>new THREE.Vector3((Math.random()-.5)*k,(Math.random()-.2)*k,(Math.random()-.5)*k);
 return{rv,init(s){sc=s},mute(v){mute=v},
  spark(p,v,col,sz,life,gr){const m=new THREE.Mesh(bx,mat[col]||(mat[col]=new THREE.MeshBasicMaterial({color:col})));m.position.copy(p);m.scale.setScalar(sz);sc.add(m);ps.push({m,v:v.clone(),t:0,life,gr,sz})},
  splash(p,s){const mt=()=>new THREE.MeshBasicMaterial({color:0xe8f6ff,transparent:true,side:THREE.DoubleSide}),ring=new THREE.Mesh(new THREE.RingGeometry(.2,.35,8),mt()),cone=new THREE.Mesh(new THREE.ConeGeometry(.35,1,6),mt());
   ring.rotation.x=-Math.PI/2;ring.position.set(p.x,BAL.WY+.03,p.z);sc.add(ring,cone);rs.push({ring,cone,p:p.clone(),t:0,s})},
  update(dt){for(let i=ps.length-1;i>=0;i--){const p=ps[i];p.t+=dt;p.v.y-=p.gr*dt;p.m.position.addScaledVector(p.v,dt);p.m.scale.setScalar(Math.max(.001,p.sz*(1-p.t/p.life)));if(p.t>p.life){sc.remove(p.m);ps.splice(i,1)}}
   for(let i=rs.length-1;i>=0;i--){const x=rs[i];x.t+=dt;const o=Math.max(0,1-x.t),sy=(1+x.t*3)*x.s;x.ring.scale.setScalar((1+x.t*6)*x.s);x.ring.material.opacity=o;
    x.cone.scale.set(x.s,sy,x.s);x.cone.position.set(x.p.x,BAL.WY+.5*sy,x.p.z);x.cone.material.opacity=o*.8;
    if(x.t>1){sc.remove(x.ring,x.cone);x.ring.material.dispose();x.cone.material.dispose();rs.splice(i,1)}}},
  snd(k,v){if(mute)return;try{AC=AC||new(window.AudioContext||window.webkitAudioContext)();const t=AC.currentTime,sr=AC.sampleRate,dur=k=='boom'?1.4:.45,buf=AC.createBuffer(1,sr*dur|0,sr),d=buf.getChannelData(0);
   for(let i=0;i<d.length;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/d.length,k=='boom'?2.5:4);
   const s=AC.createBufferSource(),f=AC.createBiquadFilter(),gn=AC.createGain();s.buffer=buf;f.type='lowpass';f.frequency.value=k=='boom'?700-(v||0)*100:k=='hit'?500:1500;gn.gain.value=k=='boom'?.5+(v||0)*.12:.3;s.connect(f);f.connect(gn);gn.connect(AC.destination);s.start(t);
   if(k=='boom'){const o=AC.createOscillator(),g2=AC.createGain();o.frequency.setValueAtTime(110-(v||0)*12,t);o.frequency.exponentialRampToValueAtTime(30,t+.4);g2.gain.setValueAtTime(.6,t);g2.gain.exponentialRampToValueAtTime(.001,t+.5);o.connect(g2);g2.connect(AC.destination);o.start(t);o.stop(t+.5)}}catch(e){}}}})();

class CannonRig{
 constructor(scene,o={}){this.scene=scene;this.root=new THREE.Group();this.yaw=new THREE.Group();this.root.add(this.yaw);scene.add(this.root);
  Object.assign(this,{level:0,ammo:0,charge:1,elev:15,az:0,reload:0,rtot:1,recT:9,kick:9,acc:0,flash:0,progress:1,stageName:'',balls:[],puffs:[],hit:null,onDamage:null,onLand:null,onShot:null},o);
  FX.init(scene);this.fl=new THREE.Mesh(new THREE.IcosahedronGeometry(.35,0),new THREE.MeshBasicMaterial({color:0xffd27a}));this.fl.visible=false;scene.add(this.fl);
  this.ballM=M(0x1c1f22,.6,.3);this.pg=new THREE.IcosahedronGeometry(.18,0);this.setLevel(this.level)}
 get c(){return LV[this.level]}
 get k(){return this.root.getWorldScale(new THREE.Vector3()).x}
 setLevel(i){this.level=i;const c=this.c;if(this.G)this.yaw.remove(this.G);this.G=make(c);this.G.scale.setScalar(c.u);this.yaw.add(this.G);
  ({B:this.B,L:this.Lb,W:this.WH}=this.G.userData);this.rod=new THREE.Mesh(new THREE.CylinderGeometry(.025,.025,.9,6),M(0x5a3a1f,.9));this.rod.rotation.z=Math.PI/2;this.rod.visible=false;this.B.add(this.rod);this.aim(this.elev,this.az)}
 aim(e,a){this.elev=e;this.az=a;this.B.rotation.z=e*Math.PI/180;this.yaw.rotation.y=a*Math.PI/180}
 launchW(sv){const l=launch(this.c,this.charge,this.ammo,this.elev,this.az,0);this.root.updateMatrixWorld(true);
  const p=this.root.localToWorld(l.p.clone()),d=l.d.clone().transformDirection(this.root.matrixWorld),vn=l.vn*this.k;
  return{p,d,vn,v:d.clone().multiplyScalar(vn).add(sv||new THREE.Vector3())}}
 preview(sv){const l=this.launchW(sv);return sim(l.p.clone(),l.v.clone(),AMMO[this.ammo].cd)}
 fire(sv){if(this.reload>0)return false;const c=this.c,am=AMMO[this.ammo],l=this.launchW(sv),n=am.pel||1,k=this.k,u=c.u*k,side=new THREE.Vector3().crossVectors(l.d,BAL.UP).normalize(),gs=()=>Math.random()+Math.random()-1;
  for(let i=0;i<n;i++){const v=l.v.clone(),e=(c.disp+(am.cone||0))*Math.PI/180;if(n>1)v.multiplyScalar(.95+Math.random()*.1);v.applyAxisAngle(BAL.UP,gs()*e);v.applyAxisAngle(side,gs()*e);
   let m;if(n>1)m=new THREE.Mesh(new THREE.SphereGeometry(.035*u,5,4),this.ballM);
   else if(this.ammo==1){m=new THREE.Group();[-1,1].forEach(s=>{const q=new THREE.Mesh(new THREE.SphereGeometry(.06*u*c.br,6,5),this.ballM);q.position.y=s*.14*u;m.add(q)});m.add(new THREE.Mesh(new THREE.CylinderGeometry(.01*u,.01*u,.28*u,4),this.ballM))}
   else m=new THREE.Mesh(new THREE.SphereGeometry(.09*u*c.br,6,5),this.ballM);
   m.position.copy(l.p);this.scene.add(m);this.balls.push({m,p:l.p.clone(),v,o:l.p.clone(),t:0,s:u,am:this.ammo,cd:am.cd,dano:c.dano,vn:l.vn,hits:new Set(),bounce:0,chain:this.ammo==1,pel:n>1})}
  this.recT=0;this.kick=0;this.reload=this.rtot=c.rec*am.rec;this.flash=1;FX.snd('boom',this.level);
  const fp=l.p.clone().addScaledVector(l.d,.25*u);this.fl.position.copy(fp);
  for(let i=0;i<10;i++){const pm=new THREE.Mesh(this.pg,new THREE.MeshStandardMaterial({color:0xcfcfcf,transparent:true,opacity:.7,flatShading:true}));pm.position.copy(l.p).addScaledVector(l.d,.1);this.scene.add(pm);
   this.puffs.push({m:pm,s:u,v:l.d.clone().multiplyScalar((1.5+Math.random()*3)*u).add(FX.rv(.8)),t:0,life:1.8})}
  const vp=this.B.localToWorld(new THREE.Vector3(-.45*c.cx,.2*c.br,0));for(let i=0;i<6;i++)FX.spark(vp,FX.rv(3).add(new THREE.Vector3(0,2,0)),0xffd27a,.05*u,.5,6);
  if(this.onShot)this.onShot(this);return true}
 end(b,kind){this.scene.remove(b.m);if(this.onLand)this.onLand(b,kind);return true}
 stepBall(b){const q=b.p.clone();step(b.p,b.v,b.cd);b.t+=BAL.DT;
  const hs=this.hit?this.hit(q,b.p,b):null;
  if(hs)for(const h of hs){const key=h.target||h;if(h.stop===false){if(b.hits.has(key))continue;b.hits.add(key)}
   const d=Math.max(1,Math.round(dmgOf(b,h.type)));if(h.point)for(let i=0;i<(b.pel?2:8);i++)FX.spark(h.point,(h.normal||new THREE.Vector3(0,1,0)).clone().multiplyScalar(2.5).add(FX.rv(4)),0x9a6a38,.1*b.s,.9,8);
   if(!b.pel)FX.snd('hit');if(this.onDamage)this.onDamage(h,b,d);if(h.stop!==false){if(h.point)b.p.copy(h.point);return this.end(b,'target')}}
  const gy=BAL.ground(b.p.x,b.p.z);
  if(b.p.y<gy){if(gy>BAL.WY+.05){b.p.y=gy;for(let i=0;i<(b.pel?2:12);i++)FX.spark(b.p,FX.rv(5).add(new THREE.Vector3(0,3,0)),0xb09a6a,.18*b.s,1,9);FX.snd('hit');return this.end(b,'ground')}
   const sp=b.v.length(),ang=Math.asin(Math.min(1,-b.v.y/sp));
   if(!b.pel&&ang<.24&&b.bounce<3&&sp>8*this.k){b.p.y=BAL.WY+.02;b.v.y=-b.v.y*.4;b.v.x*=.8;b.v.z*=.8;b.bounce++;FX.splash(b.p,b.s*.6);FX.snd('splash');b.m.position.copy(b.p);return false}
   b.p.y=BAL.WY;FX.splash(b.p,b.s*(b.pel?.35:1));if(!b.pel)FX.snd('splash');return this.end(b,'water')}
  if(b.t>40)return this.end(b,'lost');b.m.position.copy(b.p);if(b.chain)b.m.rotation.z+=.5;return false}
 update(dt){const c=this.c,k=this.k;this.acc+=dt;
  while(this.acc>=BAL.DT){this.acc-=BAL.DT;for(let i=this.balls.length-1;i>=0;i--)if(this.stepBall(this.balls[i]))this.balls.splice(i,1)}
  this.reload=Math.max(0,this.reload-dt);this.recT+=dt;this.kick+=dt;const f=1-this.reload/this.rtot,ST=['Limpando','Pólvora','Bala','Socando'];
  this.progress=f;this.stageName=this.reload>0?ST[Math.min(3,f*4|0)]:'';
  if(this.reload>0){const si=Math.min(3,f*4|0),sp=f*4-si,x0=.72*c.cx+.5;this.rod.visible=si==0||si==3;this.rod.position.x=si==0?x0-Math.sin(sp*Math.PI)*.7:x0-sp*.65}else this.rod.visible=false;
  const rt=this.recT,kt=this.kick;this.G.position.x=(rt<.12?-.45*rt/.12:-.45*Math.pow(Math.max(0,1-(rt-.12)/18),2))*c.u;
  this.Lb.position.x=-(kt<.06?.2*kt/.06:.2*Math.pow(Math.max(0,1-(kt-.06)/.7),2));
  this.WH.forEach(w=>w.rotation.z=-this.G.position.x/(c.u*.2*c.wr));
  this.flash-=dt*8;this.fl.visible=this.flash>0;this.fl.scale.setScalar(Math.max(.01,this.flash)*c.u*k);
  for(let i=this.puffs.length-1;i>=0;i--){const p=this.puffs[i];p.t+=dt;p.v.x+=(BAL.wind.x*.3-p.v.x)*dt*.8;p.v.z+=(BAL.wind.z*.3-p.v.z)*dt*.8;p.v.y+=.6*dt*k;p.m.position.addScaledVector(p.v,dt);
   p.m.scale.setScalar((1+p.t*1.5)*p.s);p.m.material.opacity=Math.max(0,.7*(1-p.t/p.life));if(p.t>p.life){this.scene.remove(p.m);p.m.material.dispose();this.puffs.splice(i,1)}}}
}
