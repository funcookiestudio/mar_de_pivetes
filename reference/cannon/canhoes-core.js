// Núcleo dos canhões piratas: modelos (5 níveis), balística, munições e dano.
// Requer THREE (r128) como global. make(LV[i]) cria o modelo; launch/step/sim fazem a balística.
// Veja a seção DEMO do HTML de teste para impacto em alvos, efeitos e som.
const M=(c,r,m)=>new THREE.MeshStandardMaterial({color:c,roughness:r,metalness:m||0,flatShading:true,side:THREE.DoubleSide});
const box=(w,h,d)=>new THREE.BoxGeometry(w,h,d),cyl=(r,h,s)=>new THREE.CylinderGeometry(r,r,h,s||8);

const LV=[
{n:'Inicial',d:'Canhão de ferro simples sobre carreta leve.',dano:10,vel:20,rec:2.5,disp:.7,papel:'Equilibrado',
 cx:1,br:1,wr:1,u:1,bar:0x2e3338,bm:.35,ring:0x4a4f55,acc:0xb88a2e,acy:[.66],ry:[-.5,-.1,.3],wood:0x8a5a2e,plank:0x9a6a38,wheel:0x6b4423,rim:.014},
{n:'Reforçado',d:'Cano de bronze com cintas de ferro e carreta reforçada.',dano:16,vel:22,rec:2.8,disp:.6,papel:'Robusto',
 cx:1.12,br:1.08,wr:1.05,u:1.12,bar:0x8f5f2a,bm:.5,ring:0x2e3338,acc:0xd0a24a,acy:[.66,-.62],ry:[-.5,-.1,.3],wood:0x7d4f27,plank:0x8f6030,wheel:0x5a3a1f,studs:1,rim:.018},
{n:'Longo',d:'Cano comprido e fino: mais alcance e precisão.',dano:18,vel:30,rec:3.4,disp:.3,papel:'Longo alcance e preciso',
 cx:1.38,br:.92,wr:1.1,u:1.15,bar:0x23282d,bm:.5,ring:0x6a7078,acc:0xe0b84a,acy:[.66,-.62],ry:[-.55,-.3,-.05,.2,.4],wood:0x5f3a1e,plank:0x74482a,wheel:0x3f2815,studs:1,rim:.02},
{n:'Pesado',d:'Cano grosso, boca em sino e alça de golfinho dourada.',dano:32,vel:26,rec:4.2,disp:.9,papel:'Dano bruto',
 cx:1.15,br:1.28,wr:1.15,u:1.25,bar:0xb07a32,bm:.6,ring:0x2a2420,acc:0xf0c850,flare:1,acy:[.69,-.62],ry:[-.55,-.3,-.05,.2,.4],dolph:[.2],wood:0x6a3a20,plank:0x7a4a28,wheel:0x4a2a14,studs:1,rim:.022},
{n:'Lendário',d:'Cano negro com caveira, ouro e carreta laqueada de vermelho.',dano:50,vel:32,rec:5.5,disp:.5,papel:'Fim de jogo',
 cx:1.3,br:1.3,wr:1.2,u:1.3,bar:0x14161a,bm:.7,ring:0x8a6a22,acc:0xf2c94c,flare:1,acy:[.69,-.62],ry:[-.55,-.3,-.05,.2,.4],dolph:[.2,-.2],skull:1,wood:0x7a1f1a,plank:0x5a1512,wheel:0x2a1210,studs:1,rim:.025}];

function make(c){
 const G=new THREE.Group(),{cx,br}=c,cz=Math.max(.24,.23*br+.03),r=.2*c.wr;
 const add=(g,m,x,y,z,p)=>{const o=new THREE.Mesh(g,m);o.position.set(x,y,z);(p||G).add(o);return o};
 const wood=M(c.wood,.9),plank=M(c.plank,.9),wh=M(c.wheel,.9),bar=M(c.bar,.45,c.bm),ring=M(c.ring,.5,.4),acc=M(c.acc,.4,.55),dark=M(0x0c0d0e,1),iron=M(0x2e3338,.55,.35);
 /* carreta */
 const sh=new THREE.Shape();
 [[-.9,.28],[.72,.28],[.72,.62],[.38,.62],[.38,.9],[-.28,.9],[-.28,.74],[-.6,.74],[-.6,.58],[-.9,.58]].forEach((p,i)=>i?sh.lineTo(p[0]*cx,p[1]):sh.moveTo(p[0]*cx,p[1]));
 const cg=new THREE.ExtrudeGeometry(sh,{depth:.12,bevelEnabled:false});
 add(cg,wood,0,0,cz);add(cg,wood,0,0,-cz-.12);
 const bw=2*cz+.02;
 add(box(1.3*cx,.06,bw),plank,-.2*cx,.39,0);
 add(box(.1,.16,bw),wh,-.82*cx,.44,0);
 add(box(.1,.14,bw),wh,.55*cx,.47,0);
 /* eixos e rodas */
 const wz=cz+.26,WH=[];
 [-.58*cx,.52*cx].forEach(x=>{
  add(box(.2,.12,2*(cz+.14)),wh,x,.27,0);
  add(cyl(.04,2*(cz+.41),6),iron,x,r,0).rotation.x=PI/2;
  [1,-1].forEach(s=>{const W=new THREE.Group();W.position.set(x,r,s*wz);G.add(W);WH.push(W);
   const w=add(cyl(r,.14,8),wh,0,0,0,W);w.rotation.x=PI/2;w.rotation.y=PI/8;
   add(cyl(.07,.19,8),ring,0,0,0,W).rotation.x=PI/2;
   add(cyl(.045,.04,6),iron,0,0,s*.1,W).rotation.x=PI/2;
   add(new THREE.TorusGeometry(r,c.rim,4,8),ring,0,0,s*.075,W).rotation.z=PI/8})});
 /* ferragens */
 [1,-1].forEach(s=>{const z=s*(cz+.132);
  [[.6,.45],[.55,.35],[.2,.82],[-.1,.82],[-.45,.66],[-.78,.5],[-.45,.34]].forEach(p=>add(cyl(.022,.03,6),c.studs?acc:ring,p[0]*cx,p[1],z).rotation.x=PI/2);
  if(c.studs)[-.7,-.35,0,.35,.6].forEach(x=>add(cyl(.02,.03,6),acc,x*cx,.33,z).rotation.x=PI/2);
  add(new THREE.TorusGeometry(.045,.013,4,8),ring,-.78*cx,.42,s*(cz+.13));
  add(box(.06,.3,.014),ring,.69*cx,.45,s*(cz+.125))});
 /* cano */
 const B=new THREE.Group();B.position.set(.05*cx,.9,0);B.rotation.z=.03;G.add(B);
 const L=new THREE.Group();L.rotation.z=-PI/2;B.add(L);
 const P0=[[.001,-.72],[.13,-.72],[.19,-.66],[.21,-.56],[.2,-.2],[.17,.25],[.14,.55]].concat(c.flare?[[.16,.64],[.215,.72]]:[[.17,.6],[.17,.72]]);
 const P=P0.map(p=>[p[0]*br,p[1]*cx]);
 const rAt=y=>{for(let i=0;i<P.length-1;i++){const a=P[i],b=P[i+1];if(y>=a[1]&&y<=b[1])return a[0]+(b[0]-a[0])*(y-a[1])/(b[1]-a[1]||1)}return .2*br};
 const prof=P.concat([[.1*br,.72*cx],[.1*br,.45*cx],[.001,.45*cx]]).map(p=>new THREE.Vector2(p[0],p[1]));
 add(new THREE.LatheGeometry(prof,8),bar,0,0,0,L);
 c.ry.forEach(y=>add(cyl(rAt(y*cx)+.02*br,.05,8),ring,0,y*cx,0,L));
 c.acy.forEach(y=>add(cyl(rAt(y*cx)+.02*br,.04,8),acc,0,y*cx,0,L));
 add(cyl(.045*br,c.skull?.14:.1,6),bar,0,-.74*cx,0,L);
 if(!c.skull)add(new THREE.SphereGeometry(.075*br,6,5),bar,0,-.82*cx,0,L);
 add(box(.06,.07,.07),dark,-rAt(-.45*cx)+.01,-.45*cx,0,L);
 add(new THREE.CircleGeometry(.098*br,8),dark,0,.451*cx,0,L).rotation.x=-PI/2;
 (c.dolph||[]).forEach(y=>{const y0=y*cx;add(new THREE.TorusGeometry(.1,.025*br,4,6,PI),acc,-rAt(y0),y0,0,L).rotation.z=PI/2});
 if(c.skull){const SK=new THREE.Group();SK.position.set(0,-.74*cx-.17,0);L.add(SK);const s=br,bone=M(0xe8e0c8,.8),eye=new THREE.MeshBasicMaterial({color:0xff3b1f});
  add(new THREE.IcosahedronGeometry(.13*s,1),bone,-.02*s,0,0,SK);
  add(box(.05*s,.04*s,.045*s),eye,-.035*s,-.115*s,.05*s,SK);add(box(.05*s,.04*s,.045*s),eye,-.035*s,-.115*s,-.05*s,SK);
  add(box(.03*s,.04*s,.02*s),dark,0,-.125*s,0,SK);add(box(.07*s,.05*s,.1*s),bone,.075*s,-.07*s,0,SK)}
 /* munhões e cintas */
 add(cyl(.07*br,2*(cz+.16),8),iron,0,0,0,B).rotation.x=PI/2;
 [1,-1].forEach(s=>add(new THREE.TorusGeometry(.095*br,.035,4,8,PI),acc,0,0,s*(cz+.06),B));
 G.userData={B,L,W:WH};return G}

/*MOD2_START — balística, munições e dano (sem dependência de DOM) */
const BAL={g:9.8,CD:.004,DT:1/120,WY:-4,CH:[.7,1,1.3],wind:new THREE.Vector3(),UP:new THREE.Vector3(0,1,0),ground:()=>-4};
// k = multiplicador de dano por tipo de parte (casco / mastro / vela)
const AMMO=[
 {n:'Maciça',vel:1,rec:1,cd:1,k:{hull:1,mast:1,sail:.4}},
 {n:'Corrente',vel:.85,rec:1.1,cd:1.3,k:{hull:.25,mast:.8,sail:3}},
 {n:'Metralha',vel:1,rec:.9,cd:3,k:{hull:.14,mast:.1,sail:.5},pel:7,cone:3.5}];
// saída do cano: posição, direção e velocidade (soma a velocidade do navio no eixo z)
function launch(c,ch,am,ev,a,sv){const e=ev*Math.PI/180,aa=a*Math.PI/180,len=.72*c.cx*c.u,px=.05*c.cx*c.u,py=.9*c.u,vn=c.vel*BAL.CH[ch]*AMMO[am].vel;
 const p=new THREE.Vector3(px+len*Math.cos(e),py+len*Math.sin(e),0).applyAxisAngle(BAL.UP,aa),d=new THREE.Vector3(Math.cos(e),Math.sin(e),0).applyAxisAngle(BAL.UP,aa);
 return{p,d,vn,v:d.clone().multiplyScalar(vn).add(new THREE.Vector3(0,0,sv))}}
// um passo: gravidade + arrasto relativo ao vento
function step(p,v,cd){const w=BAL.wind,rx=v.x-w.x,ry=v.y-w.y,rz=v.z-w.z,s=Math.hypot(rx,ry,rz)*BAL.CD*cd,D=BAL.DT;
 v.x-=s*rx*D;v.y+=(-BAL.g-s*ry)*D;v.z-=s*rz*D;p.addScaledVector(v,D)}
// trajetória completa até o chão/água (para a guia de mira e tabelas)
function sim(p,v,cd){const pts=[p.clone()];let t=0,land=p.clone(),ang=0;
 for(let i=0;i<4000;i++){const q=p.clone();step(p,v,cd);t+=BAL.DT;const gq=BAL.ground(q.x,q.z),gp=BAL.ground(p.x,p.z);
  if(p.y<gp){const hq=q.y-gq,fr=hq/(hq-(p.y-gp));land=q.lerp(p,fr);land.y=BAL.ground(land.x,land.z);ang=Math.atan2(-v.y,Math.hypot(v.x,v.z))*180/Math.PI;pts.push(land.clone());break}
  if(i%6==5)pts.push(p.clone());land=p.clone()}
 return{pts,land,t,ang,rng:Math.hypot(land.x-pts[0].x,land.z-pts[0].z)}}
// dano no impacto: dano do canhão × multiplicador da munição × (energia restante)
function dmgOf(b,type){return b.dano*AMMO[b.am].k[type]*Math.pow(Math.min(1.3,b.v.length()/b.vn),2)}
/*MOD2_END*/
