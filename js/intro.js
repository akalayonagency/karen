/* Intro « Paillettes & Vernis » : WebGL2 sans bibliothèque.
   Acte 1 : des paillettes hexagonales se rassemblent en « P&V ».
   Acte 2 : un vrai pinceau photographié (images/pinceau.webp, voir
   images/CREDITS.txt) passe en bandes de laque, qui s'ouvrent sur le site.

   Tout l'état est une fonction du temps t (en secondes) : aucune simulation.
   Capture d'un instant : ?intro=1&t=2.4 */

const REGLAGES = {
  // --- Temps (secondes) ---
  rassemblement: {
    debut: 0.7,        // départ des premières paillettes
    etalement: 0.65,   // décalage entre la première et la dernière
    duree: 0.85,       // trajet le plus court
    variation: 0.3,    // durée ajoutée au hasard
  },
  contact: 2.7,        // le pinceau touche l'écran (début de l'acte 2)
  entree: 0.45,        // descente du pinceau avant le contact
  sortie: 0.45,        // remontée finale
  passages: { 5: 2.75, 7: 2.95, 9: 3.0 }, // durée cumulée des bandes, selon leur nombre
  raison: { 5: 0.82, 7: 0.84, 9: 0.89 },  // < 1 : chaque bande est plus rapide que la précédente
  poseBas: 0.32,       // temps en l'air en bas d'écran, en fraction d'une bande
  poseHaut: 0.2,       // idem en haut (hors champ)
  laqueVie: [0.8, 0.5], // temps avant que la laque s'ouvre : première bande, dernière
  laqueOuverture: 0.8, // durée minimale de l'ouverture d'une bande
  attentePhoto: 1500,  // ms : au-delà, l'intro se termine sans le pinceau
  sortieRapide: 280,   // ms, quand on passe l'intro (accordé à intro.css)

  // --- Paillettes ---
  nombreMobile: 6000,
  nombreBureau: 16000,
  partAmbiante: 0.14,  // part qui reste en fond sans rejoindre le monogramme
  flousMobile: 12,     // grosses paillettes floues au premier plan
  flousBureau: 20,
  couverture: 2.1,     // densité du monogramme (1 = surface couverte une fois)
  tailleLibre: 1.25,   // taille en vol, relative à la taille posée
  tourbillon: 1.3,     // rotation de la spirale d'arrivée, en radians
  eclat: 1.0,          // force des éclats
  halo: 0.34,          // force du halo des éclats les plus vifs (0 = aucun)
  monoLargeur: 0.86,   // largeur maximale du monogramme / largeur d'écran
  monoHauteur: 0.5,    // hauteur maximale du monogramme / hauteur d'écran

  // --- Pinceau et laque ---
  seuilsBandes: [700, 1800], // largeur CSS : 5 bandes, puis 7, puis 9
  recouvrement: 1.16,  // largeur d'une bande / pas (ne pas descendre sous 1,10)
  inclinaison: 0.13,   // radians

  // --- Performances ---
  densiteMobile: 1.5,
  densiteBureau: 2,
  pixelsMax: 5e6,
  pasMax: 0.05,        // pas de temps plafonné
  imageLente: 24,      // ms : au-delà (médiane), on réduit la qualité
  delaiPolice: 1000,   // ms
  abandonApres: 7000,  // ms : page trop lente, on n'impose plus l'intro
  graine: 20417,
};

const MAX_BANDES = 9;
const NUIT = [14 / 255, 7 / 255, 16 / 255];

/* ------------------------------------------------------------------ */
/* Shaders (ASCII uniquement)                                          */
/* ------------------------------------------------------------------ */

const ENTETE = `#version 300 es
precision highp float;
precision highp int;
`;

const BRUIT = `
float hasard(float p){ p=fract(p*.1031); p*=p+33.33; p*=p+p; return fract(p); }
float bruit1(float x){
  float i=floor(x), f=x-i;
  f=f*f*(3.-2.*f);
  return mix(hasard(i),hasard(i+1.),f);
}
float hasard2(vec2 p){ vec3 q=fract(p.xyx*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float bruit2(vec2 p){
  vec2 i=floor(p), f=p-i;
  f=f*f*(3.-2.*f);
  return mix(mix(hasard2(i),hasard2(i+vec2(1.,0.)),f.x),
    mix(hasard2(i+vec2(0.,1.)),hasard2(i+vec2(1.,1.)),f.x),f.y);
}
`;

/* Mouvement des paillettes, partage par les trois programmes */
const MOUVEMENT = `
layout(location=0) in vec2 aCoin;
layout(location=1) in vec4 aOrigine; // x,y normalises, z monde, graine
layout(location=2) in vec4 aCible;   // x,y, taille (demi-largeurs de mono), retard
layout(location=3) in vec4 aRot;     // axe, phase, vitesse, rotation propre
layout(location=4) in vec4 aDivers;  // couleur, facteur de taille, genre, trainage
uniform float uAsp, uT, uTf, uMono, uComp, uTailleLibre, uMinPx, uTourb, uHw;
uniform vec4 uRass;
uniform vec3 uLum;
uniform int uN;
uniform vec4 uBandes[${MAX_BANDES}]; // centre, front, sens, depart
const float D=3.;

vec3 gP, gN;
vec2 gAxe, gDec;
float gTheta, gTaille, gRepos, gPris;

/* chaque composante ignore sa propre coordonnee : divergence nulle */
vec3 flux(vec3 p,float t){
  return vec3(
    sin(1.7*p.y+.60*t)     +.5*sin(3.1*p.z-.80*t+1.3),
    sin(1.9*p.z+.50*t+2.)  +.5*sin(2.9*p.x+.70*t),
    sin(1.5*p.x+.55*t+4.)  +.5*sin(3.3*p.y-.60*t));
}

void calculer(){
  float g=aOrigine.w, genre=aDivers.z;
  float ep=(D-aOrigine.z)/D;
  vec3 o=vec3(aOrigine.xy*vec2(uAsp,1.)*ep, aOrigine.z);
  vec3 f=o+.17*flux(o*1.3+vec3(0.,0.,g*.4),uTf);
  f+=.065*flux(f*3.1+7.,uTf*1.5);
  f.y-=.05*uTf;

  gRepos=0.; gPris=0.; gDec=vec2(0.);
  gTaille=uTailleLibre*aDivers.y*uComp;
  gTheta=aRot.y+aRot.z*uT;
  gP=f;

  if(genre<.5){
    float t0=uRass.x+uRass.y*aCible.w;
    float dur=uRass.z+uRass.w*fract(g*7.31);
    float k=clamp((uT-t0)/dur,0.,1.);
    /* ressort amorti : depart et arrivee sans a-coup */
    float r=(1.+7.*k)*exp(-7.*k)*(1.-smoothstep(.65,1.,k));
    vec3 cible=vec3(aCible.xy*uMono,(fract(g*91.7)-.5)*.03);
    vec3 off=f-cible;
    float ang=uTourb*(.7+.7*fract(g*23.9))*(1.-r);
    float ca=cos(ang), sa=sin(ang);
    off.xy=vec2(ca*off.x-sa*off.y, sa*off.x+ca*off.y);
    gP=cible+off*r+flux(off*1.7+cible*2.,uT)*.5*r*(1.-r);
    gRepos=smoothstep(.55,1.,k);
    gTaille=mix(gTaille,aCible.z*uMono*uComp,smoothstep(.3,.95,k));
    float tfin=aRot.y+aRot.z*(t0+dur);
    float pose=floor(tfin/3.14159265+.5)*3.14159265
      +(fract(g*53.1)-.5)*1.05
      +.24*sin(uT*(1.5+2.5*fract(g*17.3))+g*40.);
    gTheta=mix(aRot.y+aRot.z*min(uT,t0+dur),pose,smoothstep(.35,1.,k));
  } else if(genre>1.5){
    float k=smoothstep(.6,2.6,uT);
    gP.xy*=1.+.6*k*k;
    gTaille=aCible.z*uMono;
    gTheta=.9*sin(aRot.y+aRot.z*uT*.4);
  }
  gTaille=max(gTaille,uMinPx*(D-gP.z)/D);
  gTaille*=smoothstep(0.,.5,uT-.35*fract(g*3.7));

  /* passage du pinceau, en espace ecran (hauteur = 1, y vers le bas) */
  if(uN>0 && genre<1.5){
    vec2 c=gP.xy*D/(D-gP.z)/vec2(uAsp,1.);
    vec2 s=vec2((c.x*.5+.5)*uAsp,.5-.5*c.y);
    for(int i=0;i<${MAX_BANDES};i++){
      if(i>=uN) break;
      vec4 b=uBandes[i];
      float xn=(s.x-b.x)/uHw;
      if(abs(xn)<1.03){
        float q=b.z>0.?s.y:1.-s.y;
        float arc=.3*uHw*(1.-sqrt(max(0.,1.-xn*xn)));
        float av=b.y-arc-q;
        if(av>0.){
          float lag=.02+.16*aDivers.w;
          float dq=av-lag*(1.-exp(-av/lag));
          float e=1.-exp(-av*7.);
          float x2=mix(xn,xn*.8+.06*sin(g*60.+av*18.),e);
          gDec=vec2((x2-xn)*uHw/uAsp*2.,-dq*b.z*2.);
          gPris=e;
          /* la laque en garde une partie, le reste disparait sous la couche */
          gTaille*=1.-e*(fract(g*77.7)<.72?1.:.35);
          gTheta+=av*(fract(g*31.3)-.5)*14.;
        }
        break;
      }
    }
  }
  gAxe=vec2(cos(aRot.x),sin(aRot.x));
  float st=sin(gTheta);
  gN=vec3(gAxe.y*st,-gAxe.x*st,cos(gTheta));
}

vec4 projeter(vec3 w){
  float p=D-w.z;
  return vec4(w.xy*D/p/vec2(uAsp,1.)+gDec, p*.2-1., 1.);
}

vec3 sommet(vec2 coin){
  float cs=cos(aRot.w), sn=sin(aRot.w);
  vec2 v=vec2(cs*coin.x-sn*coin.y, sn*coin.x+cs*coin.y)*gTaille;
  float ct=cos(gTheta), st=sin(gTheta);
  return gP+vec3(v*ct+gAxe*dot(gAxe,v)*(1.-ct),(gAxe.x*v.y-gAxe.y*v.x)*st);
}
`;

const TEINTE = `
vec3 teinte(float c,float g){
  if(c<.5) return mix(vec3(.88,.13,.54),vec3(1.,.42,.72),fract(g*29.)*.6);
  if(c<1.5) return vec3(.92,.83,.65);
  return vec3(.79,.80,.84);
}
float hexa(vec2 p){
  vec2 a=abs(p);
  return max(a.y,a.x*.8660254+a.y*.5)/.8660254;
}
`;

const VS_PAILLETTE = ENTETE + MOUVEMENT + `
out vec3 vN, vP;
out vec2 vL;
flat out vec4 vInfo; // couleur, graine, repos, pris
flat out float vFin; // finesse du liseret en px inverses
void main(){
  calculer();
  vec3 w=sommet(aCoin);
  vN=gN; vP=w; vL=aCoin;
  vInfo=vec4(aDivers.x,aOrigine.w,gRepos,gPris);
  vFin=uMinPx*(D-gP.z)/D/max(gTaille,1e-5);
  gl_Position=projeter(w);
}`;

const FS_PAILLETTE = ENTETE + TEINTE + `
uniform vec3 uLum;
uniform float uEclat;
in vec3 vN, vP;
in vec2 vL;
flat in vec4 vInfo;
flat in float vFin;
out vec4 sortie;
void main(){
  vec3 V=normalize(vec3(0.,0.,3.)-vP);
  vec3 N=normalize(vN+vec3(vL*.05,0.));
  if(dot(N,V)<0.) N=-N;
  float nv=max(dot(N,V),0.);
  float nh=clamp(dot(N,normalize(normalize(uLum-vP)+V)),0.,1.);
  float nh2=clamp(dot(N,normalize(normalize(vec3(1.9,-.8,2.2)-vP)+V)),0.,1.);
  vec3 R=reflect(-V,N);
  float boite=1.-smoothstep(.04,.2,abs(R.x+.5));

  vec3 t=teinte(vInfo.x,vInfo.y);
  /* film irise : la teinte glisse avec l'angle de vue */
  vec3 iris=.5+.5*cos(6.2831853*(vec3(0.,.33,.67)+nv*1.25+vInfo.y*.35));
  t*=mix(vec3(1.),.45+1.1*iris,.30);

  float base=mix(.20,.38,vInfo.z)+.55*pow(nh,10.)+.18*pow(nh2,14.)+.14*boite;
  vec3 c=t*base+t*.55*pow(nh,60.);
  /* arete biseautee, seulement sur les plaques assez grandes */
  float bord=smoothstep(.80,.93,hexa(vL))*(1.-smoothstep(.10,.25,vFin));
  c+=t*bord*(.10+.35*nv*nh);
  /* profondeur */
  c*=mix(.42,1.,smoothstep(-3.6,.2,vP.z));
  /* eclat bref : melange vers le blanc, jamais d'addition */
  float fl=clamp((1.4*pow(nh,420.)+.8*pow(nh2,520.))*uEclat,0.,1.);
  c=mix(c,mix(t,vec3(1.,.98,.97),.8),fl);
  /* prise dans la laque */
  c=mix(c,c*vec3(1.,.55,.8)+vec3(.12,0.,.06),vInfo.w*.6);
  sortie=vec4(min(c,vec3(1.)),1.);
}`;

const VS_HALO = ENTETE + MOUVEMENT + TEINTE + `
uniform float uHalo;
out vec2 vL;
flat out vec3 vC;
void main(){
  calculer();
  vec3 V=normalize(vec3(0.,0.,D)-gP);
  vec3 N=dot(gN,V)<0.?-gN:gN;
  float nh=clamp(dot(N,normalize(normalize(uLum-gP)+V)),0.,1.);
  float f=smoothstep(.45,1.,pow(nh,420.));
  vL=aCoin;
  vC=mix(teinte(aDivers.x,aOrigine.w),vec3(1.),.35)*f*uHalo;
  if(f<=0. || fract(aOrigine.w*13.7)>.55){
    gl_Position=vec4(2.,2.,2.,1.);
  } else {
    float px=uMinPx*(D-gP.z)/D;
    float r=clamp(gTaille*6.,6.*px,34.*px);
    gl_Position=projeter(gP+vec3(aCoin*r,.03));
  }
}`;

const FS_HALO = ENTETE + `
in vec2 vL;
flat in vec3 vC;
out vec4 sortie;
void main(){
  float a=max(0.,1.-length(vL));
  vec3 c=vC*a*a*a;
  sortie=vec4(c,max(c.r,max(c.g,c.b)));
}`;

const VS_FLOU = ENTETE + MOUVEMENT + `
out vec2 vL;
out vec3 vN, vP;
flat out vec2 vInfo;
void main(){
  calculer();
  vec2 coin=aCoin*1.6;
  vec3 w=sommet(coin);
  vL=coin; vN=gN; vP=w;
  vInfo=vec2(aDivers.x,aOrigine.w);
  gl_Position=projeter(w);
  gl_Position.z=0.;
}`;

const FS_FLOU = ENTETE + TEINTE + `
uniform vec3 uLum;
uniform float uFondu;
in vec2 vL;
in vec3 vN, vP;
flat in vec2 vInfo;
out vec4 sortie;
void main(){
  float fl=.22+.25*fract(vInfo.y*5.3);
  /* hexagone qui s'arrondit avec le flou, comme un diaphragme */
  float h=mix(hexa(vL),length(vL)*1.06,.45);
  float a=1.-smoothstep(1.-fl,1.+fl,h);
  vec3 V=normalize(vec3(0.,0.,3.)-vP);
  vec3 N=normalize(vN);
  if(dot(N,V)<0.) N=-N;
  float nh=clamp(dot(N,normalize(normalize(uLum-vP)+V)),0.,1.);
  float l=pow(nh,9.);
  vec3 c=teinte(vInfo.x,vInfo.y)*(.30+.75*l);
  c+=c*.25*smoothstep(.5,.95,h);
  a*=(.34+.42*l)*uFondu;
  sortie=vec4(min(c,vec3(1.))*a,a);
}`;

const VS_PLEIN = ENTETE + `
layout(location=0) in vec2 aCoin;
void main(){ gl_Position=vec4(aCoin,0.,1.); }`;

/* Cache nuit + laque. Sortie en alpha premultiplie.
   La laque est une hauteur : bords, bourrelets, stries et ouverture sont dans
   la meme surface, et tout l'eclairage vient de ses normales.
   Longueurs en demi-largeurs de bande. Sert aussi a calculer images/laque.webp. */
const FS_LAQUE = ENTETE + BRUIT + `
uniform vec2 uRes;
uniform vec4 uNuit;
uniform float uHw;
uniform int uN;
uniform vec4 uBandes[${MAX_BANDES}];
uniform vec4 uOuvert[${MAX_BANDES}]; // ligne d'ouverture, lisere gauche, lisere droit
out vec4 sortie;

float smin(float a,float b,float k){ float h=max(k-abs(a-b),0.)/k; return min(a,b)-h*h*k*.25; }

/* x : distance au bord peint, y : distance au bord de l'ouverture, z : distance au front */
vec3 bords(vec2 p,vec4 b,vec4 o,float k){
  float xn=(p.x-b.x)/uHw, q=(b.z>0.?p.y:1.-p.y)/uHw;
  float l=1.+.17*(bruit1(q*.6+k*17.+50.)-.5)+.04*(bruit1(q*2.1+k*5.+90.)-.5);
  vec2 v=vec2(xn/l,min(0.,(q-b.w/uHw-.8)/.8));
  float lat=(1.-length(v))*l;
  float f=b.y/uHw-.3*(1.-sqrt(max(0.,1.-xn*xn)))-.08*bruit1(xn*9.+k*3.+70.)-q;
  /* la laque se retire vers le bas, en langues continues d'une bande a l'autre */
  float gx=p.x/uHw;
  float ret=(p.y-o.x)/uHw+2.5*(bruit1(gx*1.35+9.)-.5)+.45*(bruit1(gx*3.1+31.)-.5);
  /* lisere epais garde le long du cache, jusqu'au passage de la bande voisine */
  float cote=xn<0.?o.y:o.z;
  float lis=(.12+.22*bruit1(q*1.25+k*7.+(xn<0.?40.:0.)))*cote-(1.-cote)-lat;
  return vec3(smin(lat,f,.2),-smin(-ret*.5,-lis,.12),f);
}
float hauteur(vec2 p,vec4 b,vec4 o,float k){
  vec3 d=bords(p,b,o,k);
  float e=max(0.,smin(d.x,d.y,.1));
  float xn=(p.x-b.x)/uHw, g=(e-.15)/.085;
  float frais=.05+.95*exp(-max(0.,d.z)*.38);
  float x2=xn+.05*(bruit1(p.y/uHw*.9+k*11.)-.5);
  return .15*(1.-exp(-e*8.))+.034*exp(-g*g)-.05*xn*xn
    +(.030*bruit1(x2*11.+k*31.+200.)+.009*bruit1(x2*31.+k*7.+400.))*frais*smoothstep(.05,.3,e)
    +.075*bruit2(vec2(p.x/uHw*1.3,p.y/uHw*.45)+k*3.);
}
float panneau(vec2 p,vec2 c,vec2 d,float s){
  vec2 q=abs(p-c)-d;
  return (1.-smoothstep(-s,s,q.x))*(1.-smoothstep(-s,s,q.y));
}
/* studio : une grande boite a lumiere, une rampe etroite, un plafond doux */
float studio(vec3 R){
  vec2 r=R.xy/(.6+max(R.z,0.));
  r.x+=.22*r.y;
  return 14.*panneau(r,vec2(-.27,.12),vec2(.075,.50),.018)*(.75+.5*r.y)
    +7.*panneau(r,vec2(-.155,.12),vec2(.012,.50),.010)
    +4.*panneau(r,vec2(.16,-.05),vec2(.03,.42),.02)
    +9.*panneau(r,vec2(.47,.05),vec2(.035,.62),.02)
    +.7*smoothstep(-.35,.5,r.y)
    +3.*smoothstep(.35,.9,r.y);
}
vec3 laquer(vec3 N,vec2 p,float ep){
  float asp=uRes.x/uRes.y;
  vec3 V=normalize(vec3((.5*asp-p.x)*.85/asp,(p.y-.5)*.8,1.7));
  float nv=max(dot(N,V),0.);
  float fres=.045+.955*pow(1.-nv,5.);
  vec3 L=normalize(vec3(-.5,.65,.8));
  float nl=max(dot(N,L),0.);
  vec3 c=mix(vec3(.97,.15,.61),vec3(.56,.01,.30),ep)*(.50+.74*nl);
  c+=vec3(.35,.0,.16)*pow(1.-nv,2.);
  /* paillettes prises dans l'epaisseur */
  float pas=max(uHw*.062,4.5/uRes.y);
  vec2 cel=p/pas, id=floor(cel);
  float h=hasard2(id+7.);
  if(h>.80){
    vec2 w=abs(cel-id-.5-.3*(vec2(hasard2(id+31.),hasard2(id+57.))-.5));
    float hex=max(w.y,w.x*.866+w.y*.5), r=.12+.22*hasard2(id+11.);
    vec3 Nf=normalize(vec3(hasard2(id+3.)-.5,hasard2(id+5.)-.5,.85)+.5*vec3(N.xy,0.));
    float ecl=pow(max(dot(Nf,normalize(L+V)),0.),26.);
    vec3 tf=h>.9?vec3(1.,.90,.70):vec3(1.,.52,.80);
    c=mix(c,tf*(.35+1.1*ecl),(1.-smoothstep(r-.07,r+.07,hex))*(.35+.6*ecl));
  }
  float refl=fres*studio(reflect(-V,N));
  return mix(c,vec3(1.,.965,.985),1.-exp(-1.7*refl));
}

void main(){
  vec2 p=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y)/uRes.y;
  float px=1./(uRes.y*uHw);
  vec4 col=vec4(uNuit.rgb,1.)*uNuit.a;
  for(int i=0;i<${MAX_BANDES};i++){
    if(i>=uN) break;
    vec4 b=uBandes[i], o=uOuvert[i];
    float k=float(i), q=b.z>0.?p.y:1.-p.y;
    if(abs(p.x-b.x)>uHw*1.5 || q>b.y+.4*uHw) continue;
    vec3 d=bords(p,b,o,k);
    /* ombre de l'epaisseur sur ce qui est a cote */
    float om=.45*exp(min(0.,d.x)*9.)*smoothstep(0.,.1,d.y)*step(0.,uNuit.a-.5);
    col=vec4(col.rgb*(1.-om),col.a+(1.-col.a)*om);
    float m=smoothstep(-px,px,d.x);
    if(m<=0.) continue;
    float e=smin(d.x,d.y,.1);
    float a=smoothstep(0.,max(.035,2.*px),e);
    vec4 couche=vec4(0.,0.,0.,.5*exp(min(0.,d.y)*7.)*(1.-a));
    if(a>0.){
      float s=max(1.2/uRes.y,uHw*.006);
      float h0=hauteur(p,b,o,k);
      vec2 g=vec2(hauteur(p+vec2(s,0.),b,o,k)-h0,hauteur(p+vec2(0.,s),b,o,k)-h0)*uHw/s;
      vec3 N=normalize(vec3(-g.x,g.y,1.));
      couche+=vec4(laquer(N,p,smoothstep(.06,.24,h0))*a,a);
    }
    /* remplace ce qui est dessous : cache nuit ou site deja decouvert */
    col=mix(col,couche,m);
  }
  sortie=col;
}`;

/* Pinceau : une photographie detouree. Repere local en demi-largeurs de bande :
   x en travers, y = 0 a la pointe des poils et croissant vers le bouchon. */
const VS_PINCEAU = ENTETE + `
layout(location=0) in vec2 aCoin;
uniform vec2 uPointe;
uniform float uAsp, uEch, uAngle, uFlexion, uLong;
out vec2 vB;
void main(){
  vec2 b=vec2(aCoin.x*3.4,mix(-1.2,uLong,aCoin.y*.5+.5));
  vB=b;
  vec2 u=vec2(sin(uAngle),-cos(uAngle));
  vec2 v=vec2(cos(uAngle),sin(uAngle));
  vec2 p=uPointe+uEch*(v*(b.x-uFlexion)+u*b.y);
  gl_Position=vec4(p.x/uAsp*2.-1.,1.-p.y*2.,0.,1.);
}`;

const PHOTO = { l: 640, h: 1330, pointe: 1307, virole: 347, reprise: [747, 1277], echelle: 124 };

const FS_PINCEAU = ENTETE + BRUIT + `
uniform sampler2D uPhoto;
uniform float uFlexion, uAppui, uModeOmbre, uLeve;
in vec2 vB;
out vec4 sortie;
const float PX=${PHOTO.echelle}.;                 /* pixels de la photo par unite */
const float LP=${PHOTO.virole}./PX;               /* poils, sous la virole */
const float S0=${PHOTO.reprise[0]}., S1=${PHOTO.reprise[1]}.; /* bouchon prolonge en miroir */

/* x, y : point de la photo ; z : ecrasement des poils */
vec3 versPhoto(vec2 b){
  float c=clamp(1.-b.y/LP,0.,1.15);
  float ev=smoothstep(0.,.95,c)*uAppui;
  float x=(b.x-uFlexion*c*c)/(1.+.52*ev);
  float s=(b.y-.13*ev*c*c*(bruit1(x*15.+20.)+.4*bruit1(x*37.)-.5))*PX;
  if(s>S1) s=S0+abs(mod(s-S1,2.*(S1-S0))-(S1-S0));
  return vec3(.5+x*PX/${PHOTO.l}.,(${PHOTO.pointe}.-s)/${PHOTO.h}.,ev);
}
void main(){
  if(uModeOmbre>.5){
    /* la tige s'eloigne de la surface : l'ombre s'ecarte et s'adoucit */
    float y=max(0.,vB.y);
    vec2 b=vB-vec2(.12+.4*uLeve+.06*min(y,8.),-.08-.35*uLeve-.04*min(y,8.));
    float r=.07+.3*uLeve+.05*min(y,8.), a=0.;
    for(int i=0;i<12;i++){
      float t=float(i)*2.399963;
      a+=textureLod(uPhoto,versPhoto(b+r*sqrt((float(i)+.5)/12.)*vec2(cos(t),sin(t))).xy,max(0.,log2(r*PX*.5))).a;
    }
    sortie=vec4(0.,0.,0.,a/12.*.42);
    return;
  }
  vec3 q=versPhoto(vB);
  vec4 c=texture(uPhoto,q.xy);
  /* les poils ecrases s'ecartent : des sillons dans la matiere photographiee */
  float u=(q.x-.5)*${PHOTO.l}./PX;
  float poils=bruit1(u*27.+vB.y*.5+90.)*.6+bruit1(u*58.+vB.y*.9+10.)*.4;
  c.rgb*=1.+.6*q.z*(poils-.5);
  sortie=c;
}`;

/* ------------------------------------------------------------------ */
/* Outils                                                              */
/* ------------------------------------------------------------------ */

const borne = (v, a, b) => Math.min(b, Math.max(a, v));
const lisse = (a, b, v) => { const k = borne((v - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };

/* Courbe d'Hermite : positions et vitesses imposées aux deux bouts */
function hermite(p0, v0, p1, v1, T, s) {
  const s2 = s * s, s3 = s2 * s;
  return (2 * s3 - 3 * s2 + 1) * p0 + (s3 - 2 * s2 + s) * T * v0
    + (3 * s2 - 2 * s3) * p1 + (s3 - s2) * T * v1;
}

function creerHasard(graine) {
  let a = graine >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function melanger(liste, rnd) {
  for (let i = liste.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    const x = liste[i]; liste[i] = liste[j]; liste[j] = x;
  }
  return liste;
}

function chargerPolice() {
  if (!document.fonts || !document.fonts.load) return Promise.resolve();
  return Promise.race([
    document.fonts.load('400 300px "Kaushan Script"', 'P&V').catch(() => {}),
    new Promise((ok) => setTimeout(ok, REGLAGES.delaiPolice)),
  ]);
}

async function chargerPhoto() {
  const image = new Image();
  image.src = new URL('../images/pinceau.webp', import.meta.url).href;
  await image.decode();
  return image;
}

/* Dessine « P&V » et renvoie des points répartis régulièrement dans l'encre,
   plus une couche de petites plaques le long du contour pour des bords nets. */
function echantillonnerMonogramme(nombre, rnd) {
  const toile = document.createElement('canvas');
  const police = '400 300px "Kaushan Script", "Segoe Script", "Brush Script MT", cursive';
  let c = toile.getContext('2d', { willReadFrequently: true });
  if (!c) throw new Error('canvas 2D indisponible');
  c.font = police;
  const marge = 100, serre = 30; // lettres rapprochées : un sigle, pas trois initiales
  const xEt = c.measureText('P').width - serre;
  const xV = c.measureText('P&').width - serre * 2 - 8;
  const L = Math.ceil(xV + c.measureText('V').width + marge * 2);
  const H = 560;
  toile.width = L;
  toile.height = H;
  c = toile.getContext('2d', { willReadFrequently: true });
  c.font = police;
  c.textBaseline = 'alphabetic';
  c.fillStyle = '#f00';
  c.fillText('P', marge, 380);
  c.fillText('V', marge + xV, 380);
  c.fillStyle = '#0f0';
  c.fillText('&', marge + xEt, 380);
  const px = c.getImageData(0, 0, L, H).data;
  const dedans = (x, y) => {
    x |= 0; y |= 0;
    return x >= 0 && y >= 0 && x < L && y < H && px[(y * L + x) * 4 + 3] > 127;
  };

  const encre = [];
  let x0 = L, x1 = 0, y0 = H, y1 = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < L; x++) {
      if (px[(y * L + x) * 4 + 3] > 127) {
        encre.push(y * L + x);
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (encre.length < 500) throw new Error('monogramme vide');

  const aire = encre.length;
  const rayon = Math.sqrt((REGLAGES.couverture * aire) / (nombre * 2.2));
  const libre = (x, y, r) => {
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      if (!dedans(x + Math.cos(a) * r + 0.5, y + Math.sin(a) * r + 0.5)) return false;
    }
    return true;
  };

  const points = [];
  const ajouter = (x, y, taille) => {
    const i = ((y | 0) * L + (x | 0)) * 4;
    points.push({ x, y, taille, et: px[i + 1] > px[i] });
  };

  // Contour : plaques qui tiennent juste dans l'encre
  const voulusContour = Math.round(nombre * 0.32);
  const contour = encre.filter((i) => {
    const x = i % L, y = (i / L) | 0;
    return libre(x, y, rayon * 0.5) && !libre(x, y, rayon * 1.1);
  });
  melanger(contour, rnd);
  for (let i = 0; i < contour.length && i < voulusContour; i++) {
    ajouter((contour[i] % L) + rnd() * 0.9, ((contour[i] / L) | 0) + rnd() * 0.9, rayon * (0.5 + 0.1 * rnd()));
  }

  // Remplissage : grille en quinconce bruitée, sans trou ni paquet
  const reste = nombre - points.length;
  const pas = Math.sqrt(aire / reste) * 0.985;
  const grille = [];
  let ligne = 0;
  for (let y = y0; y <= y1; y += pas, ligne++) {
    for (let x = x0 + (ligne % 2 ? pas / 2 : 0); x <= x1; x += pas) {
      const gx = x + (rnd() - 0.5) * pas * 0.7;
      const gy = y + (rnd() - 0.5) * pas * 0.7;
      if (dedans(gx, gy)) grille.push([gx, gy]);
    }
  }
  melanger(grille, rnd);
  while (grille.length < reste) {
    const i = encre[Math.floor(rnd() * aire)];
    grille.push([i % L, (i / L) | 0]);
  }
  for (let i = 0; i < reste; i++) {
    const [x, y] = grille[i];
    let t;
    if (!libre(x, y, rayon * 0.5)) t = 0.4;
    else if (!libre(x, y, rayon)) t = 0.62;
    else if (rnd() < 0.05 && libre(x, y, rayon * 2)) t = 1.8;
    else t = 0.8 + 0.45 * rnd();
    ajouter(x, y, rayon * t);
  }
  melanger(points, rnd);

  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, demi = (x1 - x0) / 2;
  for (const p of points) {
    p.x = (p.x - cx) / demi;
    p.y = -(p.y - cy) / demi;
    p.taille /= demi;
  }
  return { points, rayon: rayon / demi, ratio: (y1 - y0) / (x1 - x0) };
}

function tirerCouleur(rnd, pf, pc) {
  const v = rnd();
  return v < pf ? 0 : v < pf + pc ? 1 : 2;
}

function construirePaillettes(total, rnd) {
  const nbCibles = Math.round(total * (1 - REGLAGES.partAmbiante));
  const mono = echantillonnerMonogramme(nbCibles, rnd);
  // Ordre mélangé : on peut en dessiner moins sans vider une lettre
  const ordre = melanger(Array.from({ length: total }, (_, i) => i), rnd);
  const d = new Float32Array(total * 16);
  for (let i = 0; i < total; i++) {
    const o = i * 16;
    const p = ordre[i] < nbCibles ? mono.points[ordre[i]] : null;
    const a = rnd() * 2 - 1, b = rnd() * 2 - 1;
    d[o] = a * 1.15;
    d[o + 1] = b * 1.15;
    d[o + 2] = p ? -2.8 + 4.1 * Math.pow(rnd(), 1.3) : -3.8 + 3.1 * rnd();
    d[o + 3] = rnd();
    if (p) {
      d[o + 4] = p.x;
      d[o + 5] = p.y;
      d[o + 6] = p.taille;
      d[o + 7] = 0.5 * (p.x * 0.5 + 0.5) + 0.5 * rnd();
    }
    d[o + 8] = rnd() * Math.PI * 2;
    d[o + 9] = rnd() * Math.PI * 2;
    d[o + 10] = (1.4 + 4.2 * rnd() * rnd()) * (rnd() < 0.5 ? -1 : 1);
    d[o + 11] = rnd() * Math.PI * 2;
    d[o + 12] = !p ? tirerCouleur(rnd, 0.55, 0.28)
      : p.et ? tirerCouleur(rnd, 0.06, 0.7) : tirerCouleur(rnd, 0.82, 0.1);
    d[o + 13] = 0.8 + 0.9 * rnd() + 4.5 * Math.pow(rnd(), 9);
    d[o + 14] = p ? 0 : 1;
    d[o + 15] = rnd();
  }
  return { donnees: d, rayon: mono.rayon, ratio: mono.ratio };
}

function construireFlous(total, rnd) {
  const d = new Float32Array(total * 16);
  for (let i = 0; i < total; i++) {
    const o = i * 16;
    const ang = ((i + 0.7 * rnd()) / total) * Math.PI * 2;
    const r = 0.45 + 0.65 * rnd();
    d[o] = Math.cos(ang) * r;
    d[o + 1] = Math.sin(ang) * r;
    d[o + 2] = 1.1 + 0.8 * rnd();
    d[o + 3] = rnd();
    d[o + 6] = 0.032 + 0.05 * rnd() * rnd();
    d[o + 8] = rnd() * Math.PI * 2;
    d[o + 9] = rnd() * Math.PI * 2;
    d[o + 10] = 1.5 + 3 * rnd();
    d[o + 11] = rnd() * Math.PI * 2;
    d[o + 12] = tirerCouleur(rnd, 0.6, 0.25);
    d[o + 13] = 1;
    d[o + 14] = 2;
    d[o + 15] = rnd();
  }
  return d;
}

/* ------------------------------------------------------------------ */
/* Chorégraphie du pinceau                                             */
/* ------------------------------------------------------------------ */

const ATTAQUE = 0.35; // vitesse initiale relative d'une bande (le reste accélère)
const DEPART = 0.045; // la bande démarre juste dans l'écran : départ arrondi visible

/* Bandes par paires : on descend d'un côté et on remonte sur la voisine.
   Les grands déplacements latéraux se font donc hors champ, en haut. */
const DECALAGES = [0, -1, 1, 2, -2, -3, 3, 4, -4];

function composerTraits(n) {
  const raison = REGLAGES.raison[n];
  const poids = [], pauses = [];
  let somme = 0;
  for (let k = 0; k < n; k++) {
    poids[k] = Math.pow(raison, k);
    pauses[k] = k < n - 1 ? poids[k] * (k % 2 ? REGLAGES.poseHaut : REGLAGES.poseBas) : 0;
    somme += poids[k] + pauses[k];
  }
  const u = REGLAGES.passages[n] / somme;
  const traits = [];
  let t = REGLAGES.contact;
  for (let k = 0; k < n; k++) {
    const duree = poids[k] * u;
    traits.push({
      decalage: DECALAGES[k],
      sens: k % 2 ? -1 : 1, // 1 : descend, -1 : remonte
      debut: t,
      duree,
      fin: t + duree,
      angle: REGLAGES.inclinaison + 0.035 * ((k % 3) - 1),
      ouvre: t + REGLAGES.laqueVie[0] + (REGLAGES.laqueVie[1] - REGLAGES.laqueVie[0]) * (k / (n - 1)),
      ouverture: Math.max(REGLAGES.laqueOuverture, duree * 1.5),
    });
    t += duree + pauses[k] * u;
  }
  // Bande voisine à gauche et à droite : elle recouvre le liseré
  for (const tr of traits) {
    tr.voisins = [-1, 1].map((c) => traits.find((v) => v.decalage === tr.decalage + c));
  }
  const fin = Math.max(traits[n - 1].fin + REGLAGES.sortie,
    ...traits.map((tr) => tr.ouvre + tr.ouverture)) + 0.04;
  return { n, traits, fin };
}

/* geo = { asp, hw } en hauteurs d'écran */
const centreTrait = (tr, geo, n) => (0.5 + tr.decalage / n) * geo.asp;
const courseTrait = (geo) => 1.06 + 0.5 * geo.hw - DEPART;
const ecranY = (q, sens) => (sens > 0 ? q : 1 - q);

function positionPinceau(t, choreo, geo) {
  const { traits, n } = choreo;
  const course = courseTrait(geo);
  const vDebut = (tr) => (ATTAQUE * course * tr.sens) / tr.duree;
  const vFin = (tr) => ((2 - ATTAQUE) * course * tr.sens) / tr.duree;
  const un = traits[0];
  if (t < un.debut) {
    const T = REGLAGES.entree;
    const s = borne((t - un.debut + T) / T, 0, 1);
    return {
      x: centreTrait(un, geo, n),
      y: hermite(-0.22, 1.2, DEPART, vDebut(un), T, s),
      appui: lisse(0.7, 1, s),
      angle: un.angle + 0.1 * (1 - lisse(0, 1, s)),
    };
  }
  for (let k = 0; k < n; k++) {
    const tr = traits[k];
    const x = centreTrait(tr, geo, n);
    if (t <= tr.fin) {
      const s = (t - tr.debut) / tr.duree;
      const q = DEPART + course * (ATTAQUE * s + (1 - ATTAQUE) * s * s);
      return { x, y: ecranY(q, tr.sens), appui: 1, angle: tr.angle };
    }
    const yFin = ecranY(DEPART + course, tr.sens);
    const suivant = traits[k + 1];
    if (!suivant) {
      const s = borne((t - tr.fin) / REGLAGES.sortie, 0, 1);
      return {
        x: x + 0.25 * geo.hw * s * s,
        y: hermite(yFin, Math.min(3.5, vFin(tr)), -0.2 - 0.5 * geo.hw, -4, REGLAGES.sortie, s),
        appui: 1 - lisse(0, 0.35, s),
        angle: tr.angle + 0.1 * lisse(0, 1, s),
      };
    }
    if (t < suivant.debut) {
      const T = suivant.debut - tr.fin;
      const s = (t - tr.fin) / T;
      const e = lisse(0, tr.sens < 0 ? 0.65 : 1, s);
      return {
        x: x + (centreTrait(suivant, geo, n) - x) * e,
        y: hermite(yFin, vFin(tr), ecranY(DEPART, suivant.sens), vDebut(suivant), T, s),
        appui: 1 - Math.sin(Math.PI * s),
        angle: tr.angle + (suivant.angle - tr.angle) * lisse(0, 1, s),
      };
    }
  }
  return { x: 0, y: -2, appui: 0, angle: 0 };
}

function etatPinceau(t, choreo, geo) {
  const p = positionPinceau(t, choreo, geo);
  const h = 0.004;
  const a = positionPinceau(t - h, choreo, geo);
  const b = positionPinceau(t + h, choreo, geo);
  const vx = (b.x - a.x) / (2 * h), vy = (b.y - a.y) / (2 * h);
  // Poils (longueur 2,8) : redressés dans l'axe de la bande, courbés par la
  // vitesse verticale, en retard sur le déplacement latéral.
  p.flexion = 1.4 * Math.tan(p.angle) * p.appui
    + 0.2 * Math.tanh(vy / 3) * p.appui
    - 0.42 * Math.tanh(vx / 4);
  return p;
}

/* Remplit [centre, front, sens, départ] pour chaque bande */
function remplirBandes(sortie, t, choreo, geo) {
  const course = courseTrait(geo);
  choreo.traits.forEach((tr, k) => {
    const o = k * 4;
    // En montant, la laque commence sous les poils, plus haut que leur pointe
    const avance = tr.sens > 0 ? -0.04 * geo.hw : 0.9 * geo.hw;
    const f0 = DEPART + avance;
    let front = -9, depart = 9;
    if (t >= tr.debut) {
      const s = (t - tr.debut) / tr.duree;
      if (s <= 1) {
        front = f0 + course * (ATTAQUE * s + (1 - ATTAQUE) * s * s);
      } else {
        const v = borne((0.75 * (2 - ATTAQUE) * course) / tr.duree, 2.8, 4.5);
        front = f0 + course + v * (t - tr.fin); // front virtuel : la traînée finit de passer
      }
      // Le départ arrondi s'étale ensuite au-delà du bord : aucun trou
      depart = f0 - lisse(0.02, 0.24, t - tr.debut) * (f0 + geo.hw + 0.06);
    }
    sortie[o] = centreTrait(tr, geo, choreo.n);
    sortie[o + 1] = front;
    sortie[o + 2] = tr.sens;
    sortie[o + 3] = depart;
  });
}

/* Remplit [ligne d'ouverture, liseré gauche, liseré droit, 0] pour chaque bande */
function remplirOuvertures(sortie, t, choreo, geo) {
  const marge = 2.1 * geo.hw; // amplitude des langues de laque (voir FS_LAQUE)
  choreo.traits.forEach((tr, k) => {
    const s = borne((t - tr.ouvre) / tr.ouverture, 0, 1);
    sortie[k * 4] = -marge + (1 + 2 * marge) * (0.45 * s + 0.55 * s * s);
    tr.voisins.forEach((v, c) => {
      // Voisine déjà passée : pas de liseré. Sinon il tient jusqu'à ce qu'elle le couvre.
      sortie[k * 4 + 1 + c] = v && v.debut < tr.debut ? 0
        : 1 - (v ? lisse(v.fin, v.fin + 0.25, t) : lisse(tr.ouvre, tr.ouvre + 0.4, t));
    });
  });
}

/* ------------------------------------------------------------------ */
/* Rendu                                                               */
/* ------------------------------------------------------------------ */

function creerProgrammes(gl, sources) {
  const prets = {};
  for (const nom of Object.keys(sources)) {
    const prog = gl.createProgram();
    const shaders = [gl.VERTEX_SHADER, gl.FRAGMENT_SHADER].map((type, i) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, sources[nom][i]);
      gl.compileShader(s);
      gl.attachShader(prog, s);
      return s;
    });
    gl.linkProgram(prog);
    prets[nom] = { prog, shaders, u: {} };
  }
  for (const nom of Object.keys(prets)) {
    const p = prets[nom];
    if (!gl.getProgramParameter(p.prog, gl.LINK_STATUS)) {
      const details = p.shaders.map((s) => gl.getShaderInfoLog(s) || '').join('\n');
      throw new Error(`shader « ${nom} » : ${gl.getProgramInfoLog(p.prog) || ''}\n${details}`);
    }
    p.shaders.forEach((s) => gl.deleteShader(s));
    const nb = gl.getProgramParameter(p.prog, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < nb; i++) {
      const cle = gl.getActiveUniform(p.prog, i).name;
      p.u[cle.replace('[0]', '')] = gl.getUniformLocation(p.prog, cle);
    }
  }
  return prets;
}

function creerRendu(canvas, gl, options) {
  const rnd = creerHasard(REGLAGES.graine);
  const total = options.mobile ? REGLAGES.nombreMobile : REGLAGES.nombreBureau;
  const nbFlous = options.mobile ? REGLAGES.flousMobile : REGLAGES.flousBureau;

  const P = creerProgrammes(gl, {
    paillette: [VS_PAILLETTE, FS_PAILLETTE],
    halo: [VS_HALO, FS_HALO],
    flou: [VS_FLOU, FS_FLOU],
    laque: [VS_PLEIN, FS_LAQUE],
    pinceau: [VS_PINCEAU, FS_PINCEAU],
  });

  const semis = construirePaillettes(total, rnd);
  const tampon = (donnees) => {
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, donnees, gl.STATIC_DRAW);
    return b;
  };
  // Hexagone en bande de triangles : sommets 0 1 5 2 4 3
  const hex = new Float32Array([0, 1, 5, 2, 4, 3].flatMap((i) => [
    Math.cos((i * Math.PI) / 3), Math.sin((i * Math.PI) / 3)]));
  const bHex = tampon(hex);
  const bCarre = tampon(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]));
  const bSemis = tampon(semis.donnees);
  const bFlous = tampon(construireFlous(nbFlous, rnd));
  const geometrie = (forme, instances) => {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, forme);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    if (instances) {
      gl.bindBuffer(gl.ARRAY_BUFFER, instances);
      for (let i = 0; i < 4; i++) {
        gl.enableVertexAttribArray(i + 1);
        gl.vertexAttribPointer(i + 1, 4, gl.FLOAT, false, 64, i * 16);
        gl.vertexAttribDivisor(i + 1, 1);
      }
    }
    return vao;
  };
  const vPaillettes = geometrie(bHex, bSemis);
  const vHalos = geometrie(bCarre, bSemis);
  const vFlous = geometrie(bCarre, bFlous);
  const vCarre = geometrie(bCarre, null);

  // La photo remplace ce pixel transparent dès qu'elle est chargée
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  let photoPrete = false;

  const bandes = new Float32Array(MAX_BANDES * 4);
  const ouvertures = new Float32Array(MAX_BANDES * 4);
  const geo = { asp: 1, hw: 0.1 };
  let choreo = null;
  let qualite = 1;   // multiplie la densité de pixels
  let part = 1;      // part des paillettes dessinées
  let partVisee = 1;

  function dimensionner(t) {
    const l = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight);
    let dens = Math.min(window.devicePixelRatio || 1,
      options.mobile ? REGLAGES.densiteMobile : REGLAGES.densiteBureau) * qualite;
    dens *= Math.min(1, Math.sqrt(REGLAGES.pixelsMax / (l * h * dens * dens)));
    const L = Math.max(1, Math.round(l * dens)), H = Math.max(1, Math.round(h * dens));
    if (canvas.width !== L || canvas.height !== H) {
      canvas.width = L;
      canvas.height = H;
    }
    // Une fois le pinceau entré, le nombre de bandes ne change plus :
    // une rotation d'écran les étire sans casser la chorégraphie.
    if (!choreo || t < REGLAGES.contact - REGLAGES.entree) {
      const [s1, s2] = REGLAGES.seuilsBandes;
      const n = l < s1 ? 5 : l < s2 ? 7 : 9;
      if (!choreo || choreo.n !== n) choreo = composerTraits(n);
    }
    geo.asp = L / H;
    geo.hw = (geo.asp / choreo.n) * 0.5 * REGLAGES.recouvrement;
  }

  function communs(p, t, tf, lum, mono) {
    const u = p.u;
    gl.useProgram(p.prog);
    gl.uniform1f(u.uAsp, geo.asp);
    gl.uniform1f(u.uT, t);
    gl.uniform1f(u.uTf, tf);
    gl.uniform1f(u.uMono, mono);
    gl.uniform1f(u.uComp, 1 / Math.sqrt(part));
    gl.uniform1f(u.uTailleLibre, semis.rayon * mono * REGLAGES.tailleLibre);
    gl.uniform1f(u.uMinPx, 2 / canvas.height);
    gl.uniform1f(u.uTourb, REGLAGES.tourbillon);
    gl.uniform1f(u.uHw, geo.hw);
    const r = REGLAGES.rassemblement;
    gl.uniform4f(u.uRass, r.debut, r.etalement, r.duree, r.variation);
    gl.uniform3f(u.uLum, lum[0], lum[1], lum[2]);
    gl.uniform1i(u.uN, t >= REGLAGES.contact ? choreo.n : 0);
    gl.uniform4fv(u.uBandes, bandes);
  }

  function dessiner(t) {
    if (part > partVisee) part = Math.max(partVisee, part - 0.03);
    const acte2 = t >= REGLAGES.contact;
    const mono = Math.min(geo.asp * REGLAGES.monoLargeur, REGLAGES.monoHauteur / semis.ratio);
    // Le flottement ralentit et s'arrête quand le pinceau arrive
    const arret = REGLAGES.contact - 0.6;
    const k = borne((t - arret) / 0.6, 0, 1);
    const tf = Math.min(t, arret) + 0.6 * (k - 0.5 * k * k);
    // La lumière traverse le monogramme : une vague d'éclats
    const lum = [-2.2 + 4.4 * lisse(1.9, 3.3, t) + 0.5 * Math.sin(t * 0.9), 1.5, 2.6];
    const nb = Math.round(total * part);
    remplirBandes(bandes, t, choreo, geo);

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.clearColor(NUIT[0], NUIT[1], NUIT[2], 1);
    gl.clearDepth(1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // Cache et laque
    if (acte2) {
      const { prog, u } = P.laque;
      gl.disable(gl.DEPTH_TEST);
      gl.useProgram(prog);
      gl.uniform2f(u.uRes, canvas.width, canvas.height);
      gl.uniform4f(u.uNuit, NUIT[0], NUIT[1], NUIT[2], 1);
      gl.uniform1f(u.uHw, geo.hw);
      gl.uniform1i(u.uN, choreo.n);
      gl.uniform4fv(u.uBandes, bandes);
      remplirOuvertures(ouvertures, t, choreo, geo);
      gl.uniform4fv(u.uOuvert, ouvertures);
      gl.bindVertexArray(vCarre);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    // Paillettes opaques, triées par le tampon de profondeur
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LESS);
    communs(P.paillette, t, tf, lum, mono);
    gl.uniform1f(P.paillette.u.uEclat, REGLAGES.eclat);
    gl.bindVertexArray(vPaillettes);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 6, nb);

    // Halos en mode « écran » : ne dépasse jamais le blanc
    gl.depthMask(false);
    gl.enable(gl.BLEND);
    if (REGLAGES.halo > 0) {
      gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_COLOR, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      communs(P.halo, t, tf, lum, mono);
      gl.uniform1f(P.halo.u.uHalo, REGLAGES.halo);
      gl.bindVertexArray(vHalos);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, nb);
    }

    gl.disable(gl.DEPTH_TEST);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    // Grosses paillettes floues du premier plan, parties avant la pause
    const fondu = 1 - lisse(1.6, 2.35, t);
    if (fondu > 0) {
      communs(P.flou, t, tf, lum, mono);
      gl.uniform1f(P.flou.u.uFondu, fondu);
      gl.bindVertexArray(vFlous);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, nbFlous);
    }

    // Ombre portée, puis pinceau
    if (t > REGLAGES.contact - REGLAGES.entree) {
      const { prog, u } = P.pinceau;
      const e = etatPinceau(t, choreo, geo);
      const leve = 1 - e.appui;
      const ech = geo.hw * (1 + 0.09 * leve);
      gl.useProgram(prog);
      gl.uniform2f(u.uPointe, e.x, e.y);
      gl.uniform1f(u.uAsp, geo.asp);
      gl.uniform1f(u.uEch, ech);
      gl.uniform1f(u.uAngle, e.angle);
      gl.uniform1f(u.uFlexion, e.flexion);
      gl.uniform1f(u.uLong, 1.6 / ech); // le bouchon sort toujours du cadre
      gl.uniform1f(u.uAppui, e.appui);
      gl.uniform1f(u.uLeve, leve);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.bindVertexArray(vCarre);
      gl.uniform1f(u.uModeOmbre, 1);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.uniform1f(u.uModeOmbre, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.bindVertexArray(null);
  }

  return {
    dimensionner,
    dessiner,
    get fin() { return choreo.fin; },
    get photoPrete() { return photoPrete; },
    poserPhoto(image) {
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
      gl.generateMipmap(gl.TEXTURE_2D);
      photoPrete = true;
    },
    reduire(niveau, t) {
      qualite = niveau === 1 ? 0.75 : 0.55;
      partVisee = niveau === 1 ? 0.6 : 0.4;
      dimensionner(t);
    },
  };
}

/* ------------------------------------------------------------------ */
/* Cycle de vie (voir CONTRAT.md)                                      */
/* ------------------------------------------------------------------ */

const racine = document.documentElement;
const annoncerFin = () => document.dispatchEvent(new CustomEvent('pv:intro-fin'));

function lancer() {
  const hote = document.getElementById('intro');
  const site = document.getElementById('site');
  const params = new URLSearchParams(location.search);
  const force = params.get('intro') === '1';
  const tFige = force && params.has('t') ? parseFloat(params.get('t')) : NaN;
  const fige = Number.isFinite(tFige);

  let termine = false, enSortie = false;
  let boucle = 0, minuterie = 0;
  let gl = null, canvas = null, rendu = null, observateur = null, bouton = null;
  let t = 0, precedent = 0, aRedimensionner = false;
  let mesures = [], niveau = 0, aIgnorer = 5;
  let photoPerdue = false, attente = 0;

  function finir() {
    if (termine) return;
    termine = true;
    cancelAnimationFrame(boucle);
    clearTimeout(minuterie);
    if (observateur) observateur.disconnect();
    window.removeEventListener('keydown', surTouche);
    window.removeEventListener('resize', surTaille);
    document.removeEventListener('visibilitychange', surVisibilite);
    if (canvas) canvas.removeEventListener('webglcontextlost', finir);
    try { sessionStorage.setItem('pv-intro', '1'); } catch (e) { /* navigation privée */ }
    racine.classList.remove('intro-active', 'intro-prise', 'intro-prete', 'intro-sortie');
    if (site) site.removeAttribute('inert');
    if (hote) {
      hote.removeEventListener('click', passer);
      hote.hidden = true;
      hote.replaceChildren();
      hote.removeAttribute('role');
      hote.removeAttribute('aria-label');
    }
    if (gl) {
      const perte = gl.getExtension('WEBGL_lose_context');
      if (perte && !gl.isContextLost()) perte.loseContext();
    }
    gl = null;
    rendu = null;
    annoncerFin();
  }

  function echouer(erreur) {
    if (termine) return;
    console.warn('Intro ignorée :', erreur && erreur.message ? erreur.message : erreur);
    finir();
  }

  function passer() {
    if (termine || enSortie) return;
    enSortie = true;
    racine.classList.add('intro-sortie');
    minuterie = setTimeout(finir, REGLAGES.sortieRapide);
  }

  function surTouche(e) {
    if (e.key === 'Escape') passer();
  }

  function surTaille() {
    aRedimensionner = true;
    if (fige) planifier();
  }

  function surVisibilite() {
    cancelAnimationFrame(boucle);
    boucle = 0;
    precedent = 0;
    if (!document.hidden) planifier();
  }

  function planifier() {
    if (!termine && rendu && !boucle) boucle = requestAnimationFrame(image);
  }

  /* Médiane des premières images : on allège si l'appareil peine */
  function surveiller(ms) {
    if (niveau > 2 || t > REGLAGES.contact + 1) return;
    if (aIgnorer > 0) { aIgnorer--; return; }
    mesures.push(ms);
    if (mesures.length < 20) return;
    const mediane = mesures.sort((a, b) => a - b)[10];
    mesures = [];
    if (mediane <= REGLAGES.imageLente) return;
    niveau++;
    aIgnorer = 4;
    if (niveau <= 2) rendu.reduire(niveau, t);
    else if (mediane > 120 && !force) passer();
  }

  function image(maintenant) {
    boucle = 0;
    if (termine) return;
    try {
      if (precedent && !fige) {
        const ms = maintenant - precedent;
        t += Math.min(ms / 1000, REGLAGES.pasMax);
        surveiller(ms);
        // Sans la photo, l'acte 2 n'a pas lieu : fondu vers le site
        const seuil = REGLAGES.contact - REGLAGES.entree;
        if (!rendu.photoPrete && t > seuil) {
          t = seuil;
          attente += ms;
          if (photoPerdue || attente > REGLAGES.attentePhoto) passer();
        }
      }
      precedent = maintenant;
      if (aRedimensionner) {
        aRedimensionner = false;
        rendu.dimensionner(t);
      }
      if (!fige && t >= rendu.fin) {
        finir();
        return;
      }
      rendu.dessiner(t);
      racine.classList.add('intro-prete');
      if (t > REGLAGES.contact + 1.2) bouton.classList.add('est-discret');
      if (!fige) planifier();
    } catch (e) {
      echouer(e);
    }
  }

  async function demarrer() {
    if (!hote || !site) throw new Error('#intro ou #site absent');
    if (!force && performance.now() > REGLAGES.abandonApres) {
      finir();
      return;
    }
    racine.classList.add('intro-prise');
    site.setAttribute('inert', '');

    canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    bouton = document.createElement('button');
    bouton.type = 'button';
    bouton.className = 'intro-passer';
    bouton.textContent = 'Passer l’intro';
    hote.replaceChildren(canvas, bouton);
    hote.setAttribute('role', 'region');
    hote.setAttribute('aria-label', 'Introduction animée');
    hote.hidden = false;

    hote.addEventListener('click', passer); // couvre aussi le bouton
    window.addEventListener('keydown', surTouche);
    canvas.addEventListener('webglcontextlost', finir);

    gl = canvas.getContext('webgl2', {
      alpha: true,
      premultipliedAlpha: true,
      antialias: true,
      depth: true,
      stencil: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: fige,
    });
    if (!gl) throw new Error('WebGL2 indisponible');

    const photo = chargerPhoto();
    photo.catch(() => { photoPerdue = true; });
    await chargerPolice();
    if (termine) return;

    const petit = Math.min(hote.clientWidth, hote.clientHeight);
    const mobile = petit < 600 || (matchMedia('(pointer: coarse)').matches && petit < 900);
    rendu = creerRendu(canvas, gl, { mobile });
    rendu.dimensionner(0);
    const poser = photo.then((image) => {
      if (!termine && rendu) rendu.poserPhoto(image);
    }).catch(() => { photoPerdue = true; });
    if (fige) await poser;
    // Préchauffage : toutes les passes sont exécutées une fois, sans être
    // affichées, pour éviter un à-coup à l'entrée du pinceau.
    rendu.dessiner(REGLAGES.contact + 0.2);
    if (gl.isContextLost()) throw new Error('contexte WebGL perdu');
    if (fige) t = borne(tFige, 0, rendu.fin);
    rendu.dessiner(t);

    window.addEventListener('resize', surTaille);
    document.addEventListener('visibilitychange', surVisibilite);
    if ('ResizeObserver' in window) {
      observateur = new ResizeObserver(surTaille);
      observateur.observe(hote);
    }
    if (!document.hidden) planifier();
  }

  demarrer().catch(echouer);
}

if (racine.classList.contains('intro-active')) {
  lancer();
} else if (document.readyState === 'complete') {
  annoncerFin();
} else {
  // Les autres modules ont ainsi le temps de poser leurs écouteurs
  document.addEventListener('DOMContentLoaded', annoncerFin, { once: true });
}
