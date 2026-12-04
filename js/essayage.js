/* Essayage de vernis par caméra : Paillettes & Vernis by Karen.
   Aucune image n'est envoyée ni stockée : tout se passe dans le navigateur.
   MediaPipe (≈ 23 Mo) n'est téléchargé qu'au clic sur « Activer la caméra » ou « Utiliser une photo ». */

const RACINE_ID = 'essayage-app';
const TEL_HREF = 'tel:+33764197974';
const TEL_TEXTE = '07 64 19 79 74';
const URL_VENDOR = new URL('./vendor/mediapipe/', import.meta.url).href;
const URL_MODELE = new URL('../modeles/hand_landmarker.task', import.meta.url).href;
const TAILLE_WASM = 14936533;
const TAILLE_MODELE = 7819105;

/* ---------- Données ---------- */
const TEINTES = [
  { id: 'nude-rose', nom: 'Nude rosé', hex: '#D9A596' },
  { id: 'beige-sable', nom: 'Beige sable', hex: '#C9A27F' },
  { id: 'blanc-lait', nom: 'Blanc lait', hex: '#F1E9E0' },
  { id: 'rose-poudre', nom: 'Rose poudré', hex: '#E8A6B8' },
  { id: 'corail', nom: 'Corail vif', hex: '#F0614F' },
  { id: 'rouge-cerise', nom: 'Rouge cerise', hex: '#C8102E' },
  { id: 'bordeaux', nom: 'Bordeaux profond', hex: '#6B0F2A' },
  { id: 'fuchsia', nom: 'Fuchsia éclatant', hex: '#E0218A' },
  { id: 'prune', nom: 'Prune', hex: '#5A1F55' },
  { id: 'champagne', nom: 'Champagne', hex: '#EBD3A7' },
  { id: 'bleu-nuit', nom: 'Bleu nuit', hex: '#1B2757' },
  { id: 'noir', nom: 'Noir brillant', hex: '#0C0A0E' },
];
const FINITIONS = [
  { id: 'creme', nom: 'Crème' },
  { id: 'pailletes', nom: 'Pailleté' },
  { id: 'chrome', nom: 'Chrome' },
  { id: 'holo', nom: 'Holo' },
];
const FORMES = [
  { id: 'naturelle', nom: 'Naturelle' },
  { id: 'amande', nom: 'Amande' },
  { id: 'carree', nom: 'Carrée' },
];
/* tip/prev : repères MediaPipe ; b : position de la base de l'ongle (fraction du segment, en retrait du bout) ;
   e : retrait du bord libre (négatif : devant le repère, qui tombe au milieu de l'ongle) ; w : largeur de l'ongle / longueur 3D du segment ; ext : part de l'allongement appliquée. */
const DOIGTS = [
  { id: 'pouce', tip: 4, prev: 3, pp: 2, b: 0.34, e: -0.32, w: 0.44, ext: 0.7 },
  { id: 'index', tip: 8, prev: 7, pp: 6, b: 0.34, e: -0.32, w: 0.47, ext: 1 },
  { id: 'majeur', tip: 12, prev: 11, pp: 10, b: 0.34, e: -0.32, w: 0.47, ext: 1 },
  { id: 'annulaire', tip: 16, prev: 15, pp: 14, b: 0.34, e: -0.32, w: 0.46, ext: 1 },
  { id: 'auriculaire', tip: 20, prev: 19, pp: 18, b: 0.34, e: -0.34, w: 0.46, ext: 0.9 },
];
const OS_BONES = [[0, 1], [1, 2], [2, 3], [3, 4], [5, 6], [6, 7], [7, 8], [9, 10], [10, 11], [11, 12], [13, 14], [14, 15], [15, 16], [17, 18], [18, 19], [19, 20], [5, 9], [9, 13], [13, 17], [0, 5], [0, 17]];
/* Signe de la normale dorsale selon l'étiquette renvoyée par MediaPipe sur une image NON miroir (voir le rapport). */
const SIGNE = { Left: 1, Right: -1 };

const MESSAGES_CAMERA = {
  refuse: "L'accès à la caméra est refusé. Autorisez-la dans les réglages de votre navigateur, ou utilisez une photo de votre main.",
  absente: "Aucune caméra n'a été trouvée sur cet appareil. Utilisez une photo de votre main.",
  occupee: "La caméra semble utilisée par une autre application. Fermez-la puis réessayez, ou utilisez une photo de votre main.",
  securite: "La caméra ne fonctionne que sur une page sécurisée (adresse en https). Utilisez une photo de votre main.",
  autre: "La caméra n'a pas pu démarrer. Utilisez une photo de votre main.",
};
const TXT_PAUME = 'Tournez la main pour montrer le dos';
const TXT_AUCUNE = 'Montrez le dos de votre main, doigts écartés.';
const TXT_PHOTO_VIDE = 'Aucune main trouvée sur cette photo. Prenez le dos de la main à plat, doigts écartés, bien éclairé, sur un fond uni.';

/* ---------- Outils ---------- */
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const lisse = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hexRgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mixRgb = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)].map(Math.round);
const rgba = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const luma = (c) => (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255;
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm3 = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* Filtre One Euro : pas de tremblement au repos, peu de retard en mouvement. */
class OneEuro {
  constructor(minCutoff, beta, dCutoff = 1) { this.mc = minCutoff; this.b = beta; this.dc = dCutoff; this.x = null; this.dx = 0; this.t = 0; }
  static alpha(cut, dt) { const tau = 1 / (2 * Math.PI * cut); return 1 / (1 + tau / dt); }
  filtre(v, t) {
    if (this.x === null) { this.x = v; this.t = t; return v; }
    const dt = Math.max(1e-3, (t - this.t) / 1000);
    this.t = t;
    const dv = (v - this.x) / dt;
    this.dx += OneEuro.alpha(this.dc, dt) * (dv - this.dx);
    const cut = this.mc + this.b * Math.abs(this.dx);
    this.x += OneEuro.alpha(cut, dt) * (v - this.x);
    return this.x;
  }
}
const PARAM_FILTRE = {
  pos: [1.3, 0.014],
  angle: [1.1, 0.7],
  taille: [0.9, 0.012],
  lisse: [1.2, 0.2],
};

/* Grains de paillettes fixes dans le repère de l'ongle (u, v dans [0,1]). */
const GRAINS = (() => {
  const rnd = mulberry32(20241204);
  const g = [];
  const palette = [[255, 255, 255], [255, 244, 214], [255, 214, 232], [214, 232, 255]];
  const n = 96;
  for (let i = 0; i < n; i++) {
    const classe = i < 62 ? 0 : i < 90 ? 1 : 2;
    g.push({
      u: rnd(), v: rnd(),
      s: [0.016, 0.03, 0.055][classe] * (0.7 + rnd() * 0.6),
      a: rnd() * Math.PI,
      ph: rnd() * 6.28, f: 2 + rnd() * 5, sp: 0.8 + rnd() * 2.2,
      c: palette[Math.floor(rnd() * palette.length)],
      classe,
    });
  }
  return g;
})();

/* ---------- Moteur MediaPipe ---------- */
let moteur = null;          // { landmarker, delegue, mode }
let moteurPromesse = null;
let progresRappel = null;
let compteurConsole = 0;
let consoleOrigine = null;
const BRUIT_MEDIAPIPE = /^\s*(INFO:|I\d{4}\s|Created TensorFlow Lite XNNPACK delegate|Initialized TensorFlow Lite runtime)|Feedback manager requires a model with a single signature|^\s*W\d{4}\s.*(gl_context|landmark_projection_calculator)/;

/* Filtre uniquement les messages d'information de MediaPipe, le temps de l'initialisation. */
function filtrerConsole(actif) {
  if (actif) {
    if (compteurConsole++ > 0) return;
    consoleOrigine = {};
    ['log', 'info', 'warn', 'error', 'debug'].forEach((n) => {
      consoleOrigine[n] = console[n];
      console[n] = (...args) => {
        if (typeof args[0] === 'string' && BRUIT_MEDIAPIPE.test(args[0])) return;
        consoleOrigine[n].apply(console, args);
      };
    });
  } else {
    if (compteurConsole === 0 || --compteurConsole > 0) return;
    Object.keys(consoleOrigine).forEach((n) => { console[n] = consoleOrigine[n]; });
    consoleOrigine = null;
  }
}

async function telecharger(url, tailleEstimee, surFraction) {
  const rep = await fetch(url);
  if (!rep.ok) throw new Error('Téléchargement impossible : ' + url);
  const total = Number(rep.headers.get('content-length')) || tailleEstimee;
  if (!rep.body || !rep.body.getReader) {
    const buf = await rep.arrayBuffer();
    surFraction(1);
    return buf;
  }
  const lecteur = rep.body.getReader();
  const morceaux = [];
  let recu = 0;
  for (;;) {
    const { done, value } = await lecteur.read();
    if (done) break;
    morceaux.push(value);
    recu += value.length;
    surFraction(Math.min(1, recu / total));
  }
  const sortie = new Uint8Array(recu);
  let o = 0;
  for (const m of morceaux) { sortie.set(m, o); o += m.length; }
  surFraction(1);
  return sortie.buffer;
}

async function creerLandmarker(vision, fileset, modele, delegue) {
  return vision.HandLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetBuffer: new Uint8Array(modele), delegate: delegue },
    runningMode: 'VIDEO',
    numHands: 2,
    minHandDetectionConfidence: 0.5,
    minHandPresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
  });
}

function chargerMoteur(surProgres) {
  progresRappel = surProgres;
  if (moteur) return Promise.resolve(moteur);
  if (moteurPromesse) return moteurPromesse;
  moteurPromesse = (async () => {
    filtrerConsole(true);
    let urlWasm = null;
    try {
      const frac = { w: 0, m: 0, b: 0 };
      const maj = () => {
        const p = (frac.w * TAILLE_WASM + frac.m * TAILLE_MODELE) / (TAILLE_WASM + TAILLE_MODELE);
        if (progresRappel) progresRappel(Math.round(p * 98 + frac.b * 2));
      };
      const [vision, wasm, modele] = await Promise.all([
        import(URL_VENDOR + 'vision_bundle.mjs').then((m) => { frac.b = 1; maj(); return m; }),
        telecharger(URL_VENDOR + 'vision_wasm_internal.wasm', TAILLE_WASM, (f) => { frac.w = f; maj(); }),
        telecharger(URL_MODELE, TAILLE_MODELE, (f) => { frac.m = f; maj(); }),
      ]);
      urlWasm = URL.createObjectURL(new Blob([wasm], { type: 'application/wasm' }));
      let fileset = { wasmLoaderPath: URL_VENDOR + 'vision_wasm_internal.js', wasmBinaryPath: urlWasm };
      let landmarker; let delegue = 'GPU';
      try {
        landmarker = await creerLandmarker(vision, fileset, modele, 'GPU');
      } catch (e) {
        delegue = 'CPU';
        landmarker = await creerLandmarker(vision, fileset, modele, 'CPU');
      }
      moteur = { vision, landmarker, delegue, mode: 'VIDEO', modele, wasmUrl: URL_VENDOR + 'vision_wasm_internal.wasm' };
      return moteur;
    } finally {
      if (urlWasm) URL.revokeObjectURL(urlWasm);
      setTimeout(() => filtrerConsole(false), 120000); // couvre aussi la première détection
    }
  })();
  moteurPromesse.catch(() => { moteurPromesse = null; });
  return moteurPromesse;
}

async function basculerMode(mode) {
  if (moteur.mode === mode) return;
  await moteur.landmarker.setOptions({ runningMode: mode });
  moteur.mode = mode;
}

async function repliCPU() {
  filtrerConsole(true);
  try {
    try { moteur.landmarker.close(); } catch (e) { /* déjà fermé */ }
    const wasm = await telecharger(moteur.wasmUrl, TAILLE_WASM, () => {});
    const url = URL.createObjectURL(new Blob([wasm], { type: 'application/wasm' }));
    try {
      moteur.landmarker = await creerLandmarker(moteur.vision, { wasmLoaderPath: URL_VENDOR + 'vision_wasm_internal.js', wasmBinaryPath: url }, moteur.modele, 'CPU');
    } finally { URL.revokeObjectURL(url); }
    moteur.delegue = 'CPU';
    moteur.mode = 'VIDEO';
  } finally { setTimeout(() => filtrerConsole(false), 120000); }
}

/* ---------- Rendu du vernis ---------- */
const LW = 96;
const LH = 144;
const PAD = 0.08;

function creerCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

function tracerForme(c, forme, r) {
  c.beginPath();
  c.moveTo(-0.5, 0.22);
  c.bezierCurveTo(-0.5, 0.07, -0.3, 0, 0, 0);
  c.bezierCurveTo(0.3, 0, 0.5, 0.07, 0.5, 0.22);
  if (forme === 'carree') {
    c.lineTo(0.5, r - 0.1);
    c.quadraticCurveTo(0.5, r, 0.4, r);
    c.lineTo(-0.4, r);
    c.quadraticCurveTo(-0.5, r, -0.5, r - 0.1);
  } else if (forme === 'amande') {
    c.bezierCurveTo(0.5, r * 0.55, 0.32, r * 0.84, 0.11, r * 0.965);
    c.quadraticCurveTo(0, r * 1.012, -0.11, r * 0.965);
    c.bezierCurveTo(-0.32, r * 0.84, -0.5, r * 0.55, -0.5, 0.22);
  } else {
    const h = Math.max(0.3, r - 0.34);
    c.lineTo(0.5, h);
    c.bezierCurveTo(0.5, r - 0.1, 0.3, r, 0, r);
    c.bezierCurveTo(-0.3, r, -0.5, r - 0.1, -0.5, h);
  }
  c.closePath();
}

function creerRendu(canvasPrincipal) {
  const ctx = canvasPrincipal.getContext('2d', { alpha: false });
  const cL = creerCanvas(LW, LH);
  const cM = creerCanvas(LW, LH);
  const cLum = creerCanvas(LW, LH);
  const L = cL.getContext('2d');
  const M = cM.getContext('2d');
  const U = cLum.getContext('2d');

  function ellipse(c, K, cx, cy, rx, ry, stops) {
    c.setTransform(K.kx * rx, 0, 0, K.ky * ry, K.kx * cx + K.ox, K.ky * cy + K.oy);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
    stops.forEach(([p, col]) => g.addColorStop(p, col));
    c.fillStyle = g;
    c.fillRect(-1, -1, 2, 2);
  }

  /* p : { B, d, W, r, rNat, vis, tilt, lum }, o : { teinte, finition, forme, temps } */
  function peindre(p, o) {
    const { W, r } = p;
    const K = { kx: LW / (1 + 2 * PAD), ky: LH / (r + 2 * PAD) };
    K.ox = (0.5 + PAD) * K.kx; K.oy = PAD * K.ky;
    const [dx, dy] = p.d; const nx = -dy; const ny = dx;
    const teinte = o.teinte;

    /* 1. Luminance de la vraie main sous l'ongle (échantillon étiré si l'ongle dépasse). */
    const s = Math.min(1, p.rNat / r);
    const ts = new DOMMatrix([nx * W, ny * W, dx * W * s, dy * W * s, p.B[0], p.B[1]]);
    const loc = new DOMMatrix([K.kx, 0, 0, K.ky, K.ox, K.oy]).multiply(ts.inverse());
    U.setTransform(1, 0, 0, 1, 0, 0);
    U.globalCompositeOperation = 'source-over';
    U.globalAlpha = 1;
    U.fillStyle = 'rgb(128,128,128)';
    U.fillRect(0, 0, LW, LH);
    U.setTransform(loc);
    U.globalAlpha = 0.72;
    U.drawImage(canvasPrincipal, 0, 0);
    U.setTransform(1, 0, 0, 1, 0, 0);
    U.globalAlpha = 1;
    U.globalCompositeOperation = 'saturation';
    U.fillStyle = '#808080';
    U.fillRect(0, 0, LW, LH);
    const m = clamp(p.lum, 0.12, 0.92);
    if (m < 0.5) {
      U.globalCompositeOperation = 'lighter';
      const v = Math.round((0.5 - m) * 255);
      U.fillStyle = `rgb(${v},${v},${v})`;
    } else {
      U.globalCompositeOperation = 'multiply';
      const v = Math.round((0.5 / m) * 255);
      U.fillStyle = `rgb(${v},${v},${v})`;
    }
    U.fillRect(0, 0, LW, LH);
    U.globalCompositeOperation = 'source-over';

    /* 2. Fond de couleur selon la finition. */
    L.setTransform(1, 0, 0, 1, 0, 0);
    L.globalCompositeOperation = 'source-over';
    L.globalAlpha = 1;
    L.setTransform(K.kx, 0, 0, K.ky, K.ox, K.oy);
    const sombre = mixRgb(teinte, [12, 8, 16], 0.55);
    const clair = mixRgb(teinte, [255, 255, 255], 0.45);
    const tilt = p.tilt;
    let forceLum = 0.9;

    if (o.finition === 'chrome') {
      const sh = tilt * 0.35;
      const g = L.createLinearGradient(-0.95 + sh, 0, 0.95 + sh, 0);
      const moyen = mixRgb(teinte, [150, 154, 168], 0.35);
      const blanc = mixRgb(teinte, [255, 255, 255], 0.9);
      const ombre = mixRgb(teinte, [8, 8, 12], 0.8);
      const stops = [[0, moyen], [0.12, clair], [0.26, blanc], [0.36, moyen], [0.48, ombre], [0.58, moyen], [0.7, clair], [0.82, blanc], [0.92, moyen], [1, ombre]];
      stops.forEach(([q, col]) => g.addColorStop(q, rgba(col)));
      L.fillStyle = g;
      L.fillRect(-0.7, -0.2, 1.4, r + 0.4);
      forceLum = 0.35;
    } else if (o.finition === 'holo') {
      const base = mixRgb(teinte, [200, 204, 214], 0.45);
      L.fillStyle = rgba(mixRgb(base, [30, 28, 40], 0.25));
      L.fillRect(-0.7, -0.2, 1.4, r + 0.4);
      forceLum = 0.7;
    } else {
      const g = L.createLinearGradient(0, 0, 0, r);
      g.addColorStop(0, rgba(mixRgb(teinte, [0, 0, 0], 0.12)));
      g.addColorStop(1, rgba(mixRgb(teinte, [255, 255, 255], 0.06)));
      L.fillStyle = g;
      L.fillRect(-0.7, -0.2, 1.4, r + 0.4);
    }

    /* 3. Lumière de la vraie main. */
    L.setTransform(1, 0, 0, 1, 0, 0);
    L.globalCompositeOperation = 'overlay';
    L.globalAlpha = forceLum;
    L.drawImage(cLum, 0, 0);
    L.globalCompositeOperation = 'multiply';
    const gain = Math.round(255 * clamp(0.62 + 0.9 * p.lum, 0.62, 1));
    L.globalAlpha = 1;
    L.fillStyle = `rgb(${gain},${gain},${gain})`;
    L.fillRect(0, 0, LW, LH);
    L.globalCompositeOperation = 'source-over';
    L.setTransform(K.kx, 0, 0, K.ky, K.ox, K.oy);

    /* 4. Effets de finition. */
    if (o.finition === 'holo') {
      const sh = tilt * 0.55;
      const g = L.createLinearGradient(-0.75 + sh, -0.1, 0.75 + sh, r * 0.7);
      const N = 60;
      for (let i = 0; i <= N; i++) g.addColorStop(i / N, `hsl(${300 + (i / N) * 360 * 1.25},62%,66%)`);
      L.globalCompositeOperation = 'color';
      L.globalAlpha = 0.42;
      L.fillStyle = g;
      L.fillRect(-0.7, -0.2, 1.4, r + 0.4);
      L.globalCompositeOperation = 'screen';
      L.globalAlpha = 0.18;
      L.fillRect(-0.7, -0.2, 1.4, r + 0.4);
      L.globalCompositeOperation = 'source-over';
      L.globalAlpha = 1;
    } else if (o.finition === 'pailletes') {
      for (const gr of GRAINS) {
        const tw = Math.sin(gr.ph + tilt * gr.f * 3 + o.temps * gr.sp);
        const a = 0.28 + 0.72 * Math.pow(Math.max(0, tw), 5);
        const gx = (gr.u - 0.5) * 0.94;
        const gy = 0.04 + gr.v * (r - 0.08);
        const co = Math.cos(gr.a); const si = Math.sin(gr.a);
        L.setTransform(K.kx * co, K.ky * si, -K.kx * si, K.ky * co, K.kx * gx + K.ox, K.ky * gy + K.oy);
        const col = gr.classe === 0 ? mixRgb(gr.c, teinte, 0.2) : gr.c;
        L.fillStyle = rgba(col, a * (gr.classe === 2 ? 0.9 : 0.8));
        L.fillRect(-gr.s / 2, -gr.s / 2, gr.s, gr.s);
        if (a > 0.85 && gr.classe > 0) {
          L.fillStyle = rgba([255, 255, 255], (a - 0.8) * 3);
          L.fillRect(-gr.s * 1.6, -gr.s * 0.12, gr.s * 3.2, gr.s * 0.24);
          L.fillRect(-gr.s * 0.12, -gr.s * 1.6, gr.s * 0.24, gr.s * 3.2);
        }
      }
      L.setTransform(K.kx, 0, 0, K.ky, K.ox, K.oy);
    }

    /* 5. Reflets : traînée allongée selon l'axe, reflet secondaire, voile de brillance. */
    const lt = luma(teinte);
    const kr = 1 - 0.35 * lt;
    L.globalCompositeOperation = 'source-over';
    ellipse(L, K, -0.2 + tilt * 0.1, r * 0.5, 0.085, r * 0.34, [[0, `rgba(255,255,255,${0.72 * kr})`], [0.55, `rgba(255,255,255,${0.26 * kr})`], [1, 'rgba(255,255,255,0)']]);
    ellipse(L, K, 0.27 - tilt * 0.06, r * 0.74, 0.045, r * 0.09, [[0, `rgba(255,255,255,${0.35 * kr})`], [1, 'rgba(255,255,255,0)']]);
    ellipse(L, K, 0, r * 0.16, 0.34, 0.1, [[0, 'rgba(255,255,255,0.12)'], [1, 'rgba(255,255,255,0)']]);
    L.setTransform(K.kx, 0, 0, K.ky, K.ox, K.oy);
    const vg = L.createLinearGradient(0, 0, 0, r);
    vg.addColorStop(0, 'rgba(255,255,255,0)');
    vg.addColorStop(1, 'rgba(255,255,255,0.10)');
    L.fillStyle = vg;
    L.fillRect(-0.7, -0.2, 1.4, r + 0.4);

    /* 6. Bord plus dense (le vernis s'épaissit sur le pourtour). */
    tracerForme(L, o.forme, r);
    L.save();
    L.clip();
    L.lineWidth = 0.16;
    L.strokeStyle = rgba(mixRgb(teinte, [0, 0, 0], 0.5), 0.2);
    L.stroke();
    L.restore();

    /* 7. Masque aux bords adoucis. */
    M.setTransform(1, 0, 0, 1, 0, 0);
    M.globalCompositeOperation = 'source-over';
    M.clearRect(0, 0, LW, LH);
    M.setTransform(K.kx, 0, 0, K.ky, K.ox - 2000, K.oy);
    tracerForme(M, o.forme, r);
    M.shadowColor = '#000';
    M.shadowBlur = 3.2;
    M.shadowOffsetX = 2000;
    M.shadowOffsetY = 0;
    M.fillStyle = '#000';
    M.fill();
    M.lineWidth = 0.02;
    M.strokeStyle = '#000';
    M.stroke();
    M.shadowColor = 'transparent';
    L.setTransform(1, 0, 0, 1, 0, 0);
    L.globalCompositeOperation = 'destination-in';
    L.globalAlpha = 1;
    L.drawImage(cM, 0, 0);
    L.globalCompositeOperation = 'source-over';

    /* 8. Pose sur l'image, avec une ombre de contact fine. */
    ctx.save();
    ctx.setTransform(nx * W, ny * W, dx * W, dy * W, p.B[0], p.B[1]);
    ctx.globalAlpha = p.vis;
    ctx.shadowColor = 'rgba(0,0,0,0.38)';
    ctx.shadowBlur = Math.max(1.5, W * 0.07);
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = Math.max(0.5, W * 0.025);
    ctx.drawImage(cL, -(0.5 + PAD), -PAD, 1 + 2 * PAD, r + 2 * PAD);
    ctx.restore();
  }

  return { ctx, peindre };
}

/* ---------- Pose des ongles ---------- */
function estimerEchelle(P, V) {
  const rs = [];
  for (const [a, b] of OS_BONES) {
    const l3 = Math.hypot(...sub3(V(a), V(b)));
    const pa = P(a); const pb = P(b);
    const l2 = Math.hypot(pa[0] - pb[0], pa[1] - pb[1]);
    if (l3 > 1e-4) rs.push(l2 / l3);
  }
  rs.sort((x, y) => x - y);
  return rs[Math.floor(rs.length * 0.78)] || 1;
}

function brutMain(lm, wl, hs, cw, ch) {
  const V = (i) => [wl[i].x, wl[i].y, wl[i].z];
  const n0 = norm3(cross3(sub3(V(5), V(0)), sub3(V(17), V(0))));
  let minx = 1e9; let miny = 1e9; let maxx = -1e9; let maxy = -1e9;
  for (const q of lm) { minx = Math.min(minx, q.x); maxx = Math.max(maxx, q.x); miny = Math.min(miny, q.y); maxy = Math.max(maxy, q.y); }
  const cat = hs && hs[0];
  return {
    lm, wl, n0,
    across: norm3(sub3(V(17), V(5))),
    etiquette: cat && cat.categoryName === 'Left' ? 1 : -1,
    score: cat ? cat.score : 0.5,
    poignet: [lm[0].x * cw, lm[0].y * ch],
    bbox: [minx * cw, miny * ch, (maxx - minx) * cw, (maxy - miny) * ch],
  };
}

function filtreSlot(slot, cle, v, ts, type, inst) {
  if (inst) return v;
  let f = slot.f[cle];
  if (!f) { const [mc, b] = PARAM_FILTRE[type]; f = slot.f[cle] = new OneEuro(mc, b); }
  return f.filtre(v, ts);
}

function calculerPose(slot, b, ts, inst, cw, ch, reglages) {
  const { lm, wl } = b;
  const P = (i) => [lm[i].x * cw, lm[i].y * ch];
  const V = (i) => [wl[i].x, wl[i].y, wl[i].z];
  const signe = slot.etiquette >= 0 ? SIGNE.Left : SIGNE.Right;
  const wv = b.n0.map((c) => c * signe);              // normale dorsale (vers l'extérieur du dos de la main)
  const dosBrut = -wv[2];                             // > 0 : le dos regarde la caméra
  slot.dosScore = inst || slot.dosScore === undefined ? dosBrut : lerp(slot.dosScore, dosBrut, 0.35);
  if (slot.dos === undefined) slot.dos = slot.dosScore > 0;
  else if (slot.dosScore > 0.22) slot.dos = true;
  else if (slot.dosScore < -0.22) slot.dos = false;

  const echelle = estimerEchelle(P, V);
  slot.bbox = b.bbox;
  slot.diag = {};
  DOIGTS.forEach((f, k) => {
    const T = P(f.tip); const Q = P(f.prev); const Q2 = P(f.pp);
    let ax = [T[0] - Q[0], T[1] - Q[1]];
    const ls = Math.hypot(ax[0], ax[1]) || 1e-3;
    const ax3 = sub3(V(f.tip), V(f.prev));
    const l3 = Math.hypot(...ax3) || 0.02;
    const attendu = l3 * echelle;
    let d = [ax[0] / ls, ax[1] / ls];
    const wB = clamp(1 - ls / (0.3 * attendu), 0, 0.85);
    if (wB > 0) {
      const a2 = [T[0] - Q2[0], T[1] - Q2[1]]; const l2 = Math.hypot(a2[0], a2[1]) || 1;
      d = [d[0] * (1 - wB) + (a2[0] / l2) * wB, d[1] * (1 - wB) + (a2[1] / l2) * wB];
      const ld = Math.hypot(d[0], d[1]) || 1; d = [d[0] / ld, d[1] / ld];
    }
    /* Normale de l'ongle : normale dorsale ramenée perpendiculaire à l'axe du doigt ; le pouce est vu de côté. */
    let nb = wv;
    if (k === 0) {
      const lat = [-b.across[0], -b.across[1], -b.across[2]];
      nb = norm3([0, 1, 2].map((i) => Math.cos(0.75) * wv[i] + Math.sin(0.75) * lat[i]));
    }
    const a3 = norm3(ax3);
    const pr = dot3(nb, a3);
    const nN = norm3([0, 1, 2].map((i) => nb[i] - a3[i] * pr));
    const facing = -nN[2];
    const acr = cross3(a3, nN);
    const wf = clamp(Math.hypot(acr[0], acr[1]) / (Math.hypot(acr[0], acr[1], acr[2]) || 1), 0.4, 1);
    const angleBrut = Math.atan2(d[1], d[0]);
    const tiltBrut = clamp(nN[0] * 1.5 + ((angleBrut + Math.PI / 2) / 1.2) * 0.8, -1.3, 1.3);
    const lSeg = Math.max(ls, 0.3 * attendu);
    const Bx = T[0] - d[0] * f.b * lSeg;
    const By = T[1] - d[1] * f.b * lSeg;
    /* La longueur 3D est souvent surestimée : la largeur reste liée au segment visible. */
    const Wpx = f.w * clamp(attendu, ls, Math.max(1.2 * ls, 0.45 * attendu)) * wf;
    const Lpx = (f.b - f.e) * lSeg;

    const st = slot.doigts[k] || (slot.doigts[k] = { theta: null });
    let th = angleBrut;
    if (st.theta !== null) th += 2 * Math.PI * Math.round((st.theta - th) / (2 * Math.PI));
    const thF = filtreSlot(slot, k + 'a', th, ts, 'angle', inst);
    st.theta = thF;
    st.x = filtreSlot(slot, k + 'x', Bx, ts, 'pos', inst);
    st.y = filtreSlot(slot, k + 'y', By, ts, 'pos', inst);
    st.W = filtreSlot(slot, k + 'w', Wpx, ts, 'taille', inst);
    st.L = filtreSlot(slot, k + 'l', Lpx, ts, 'taille', inst);
    st.facing = filtreSlot(slot, k + 'f', facing, ts, 'lisse', inst);
    st.tilt = filtreSlot(slot, k + 't', tiltBrut, ts, 'lisse', inst);
    slot.diag[f.id] = { facing: +facing.toFixed(2), W: Math.round(Wpx), L: Math.round(Lpx), wf: +wf.toFixed(2) };
  });
}

/* ---------- Application ---------- */
function init(racine) {
  const reduit = matchMedia('(prefers-reduced-motion: reduce)');
  const tactile = matchMedia('(pointer: coarse)').matches;
  const reglages = { teinte: 'rouge-cerise', finition: 'creme', forme: 'naturelle', longueur: 1.15, largeur: 1 };
  const plafondPx = tactile ? 960 : 1280;

  racine.classList.add('ess');
  racine.innerHTML = `
<div class="ess-vue ess-accueil" data-vue="accueil">
  <p class="ess-accroche">Montrez le dos de votre main à la caméra : le vernis se pose sur vos ongles, en direct.</p>
  <div class="ess-actions">
    <button type="button" class="ess-btn ess-btn-primaire" data-act="camera">Activer la caméra</button>
    <button type="button" class="ess-btn" data-act="photo">Utiliser une photo</button>
  </div>
  <p class="ess-note">L'image reste sur votre appareil : rien n'est envoyé, rien n'est enregistré.</p>
  <p class="ess-message" data-role="message" hidden></p>
</div>
<div class="ess-vue ess-chargement" data-vue="chargement" hidden>
  <p class="ess-chargement-texte" data-role="chg-texte">Préparation du détecteur de mains…</p>
  <progress class="ess-progress" max="100" value="0" aria-label="Chargement du détecteur de mains" data-role="progress"></progress>
  <p class="ess-chargement-pct" data-role="chg-pct">0 %</p>
</div>
<div class="ess-vue ess-atelier" data-vue="atelier" hidden>
  <div class="ess-scene">
    <div class="ess-cadre" data-role="cadre">
      <canvas class="ess-canvas" data-role="canvas" role="img" aria-label="Aperçu de votre main avec le vernis choisi"></canvas>
      <video class="ess-video" data-role="video" muted playsinline aria-hidden="true" tabindex="-1"></video>
      <p class="ess-statut" data-role="statut" hidden></p>
      <button type="button" class="ess-btn ess-btn-primaire ess-reprise" data-act="reprendre" hidden>Reprendre la caméra</button>
    </div>
    <div class="ess-barre" data-role="barre-camera">
      <button type="button" class="ess-btn" data-act="changer-camera" hidden>Changer de caméra</button>
      <button type="button" class="ess-btn" data-act="figer" aria-pressed="false">Figer l'image</button>
      <button type="button" class="ess-btn" data-act="arreter">Arrêter la caméra</button>
    </div>
    <div class="ess-barre" data-role="barre-photo" hidden>
      <button type="button" class="ess-btn ess-btn-primaire" data-act="forcer-dos" hidden>C'est bien le dos de ma main</button>
      <button type="button" class="ess-btn" data-act="photo">Changer de photo</button>
      <button type="button" class="ess-btn" data-act="prise" data-role="btn-prise">Prendre une photo</button>
      <button type="button" class="ess-btn" data-act="camera">Activer la caméra</button>
    </div>
  </div>
  <div class="ess-reglages">
    <fieldset class="ess-groupe">
      <legend>Teinte : <span class="ess-nom" data-role="nom-teinte"></span></legend>
      <div class="ess-teintes" data-role="teintes"></div>
    </fieldset>
    <fieldset class="ess-groupe">
      <legend>Finition</legend>
      <div class="ess-choix" data-role="finitions"></div>
    </fieldset>
    <fieldset class="ess-groupe">
      <legend>Forme</legend>
      <div class="ess-choix" data-role="formes"></div>
    </fieldset>
    <div class="ess-curseurs">
      <label class="ess-curseur" for="ess-longueur"><span>Longueur</span><output data-role="sortie-longueur"></output></label>
      <input type="range" id="ess-longueur" min="0.85" max="1.9" step="0.01" value="1.15">
      <label class="ess-curseur" for="ess-largeur"><span>Largeur</span><output data-role="sortie-largeur"></output></label>
      <input type="range" id="ess-largeur" min="0.85" max="1.2" step="0.01" value="1">
    </div>
    <p class="ess-avis">Ce sont des teintes d'essai : les teintes disponibles au salon sont à demander à Karen.</p>
    <a class="ess-appel" href="${TEL_HREF}">Appeler Karen : ${TEL_TEXTE}</a>
  </div>
</div>
<input type="file" accept="image/*" hidden data-role="fichier">
<input type="file" accept="image/*" capture="environment" hidden data-role="fichier-prise">
<p class="ess-sr" role="status" aria-live="polite" data-role="annonce"></p>`;

  const $ = (r) => racine.querySelector(`[data-role="${r}"]`);
  const vues = { accueil: racine.querySelector('[data-vue="accueil"]'), chargement: racine.querySelector('[data-vue="chargement"]'), atelier: racine.querySelector('[data-vue="atelier"]') };
  const el = {
    message: $('message'), canvas: $('canvas'), video: $('video'), statut: $('statut'), annonce: $('annonce'),
    progress: $('progress'), chgPct: $('chg-pct'), chgTexte: $('chg-texte'),
    barreCamera: $('barre-camera'), barrePhoto: $('barre-photo'), cadre: $('cadre'),
    btnReprise: racine.querySelector('[data-act="reprendre"]'),
    btnChanger: racine.querySelector('[data-act="changer-camera"]'),
    btnFiger: racine.querySelector('[data-act="figer"]'),
    fichier: $('fichier'), fichierPrise: $('fichier-prise'),
    nomTeinte: $('nom-teinte'), sortieLongueur: $('sortie-longueur'), sortieLargeur: $('sortie-largeur'),
    longueur: racine.querySelector('#ess-longueur'), largeur: racine.querySelector('#ess-largeur'),
  };
  /* Identifiants uniques si l'application est présente plus d'une fois : non prévu, on garde des ids simples. */

  /* Boutons radio natifs. */
  const nomsLongueur = (v) => (v < 0.97 ? 'Courte' : v < 1.2 ? 'Naturelle' : v < 1.5 ? 'Mi-longue' : v < 1.75 ? 'Longue' : 'Très longue');
  const nomsLargeur = (v) => (v < 0.93 ? 'Fine' : v < 1.08 ? 'Normale' : 'Large');
  $('teintes').innerHTML = TEINTES.map((t) => `<label class="ess-teinte" title="${t.nom}"><input type="radio" name="ess-teinte" value="${t.id}" style="--c:${t.hex}"${t.id === reglages.teinte ? ' checked' : ''}><span class="ess-sr">${t.nom}</span></label>`).join('');
  const groupeChoix = (nom, liste, courant) => liste.map((x) => `<label class="ess-choix-lib"><input type="radio" name="${nom}" value="${x.id}"${x.id === courant ? ' checked' : ''}><span>${x.nom}</span></label>`).join('');
  $('finitions').innerHTML = groupeChoix('ess-finition', FINITIONS, reglages.finition);
  $('formes').innerHTML = groupeChoix('ess-forme', FORMES, reglages.forme);

  /* État */
  let mode = null;           // 'camera' | 'photo'
  let flux = null;
  let miroir = false;
  let cameras = [];
  let fige = false;
  let enPause = false;
  let raf = 0;
  let occupe = false;
  let dernierTemps = -1;
  let dernierTs = 0;
  let slots = [];
  let rendu = null;
  let photo = null;          // canvas de la photo
  let cw = 0; let ch = 0;
  let statutCourant = null; let statutCandidat = null; let statutDepuis = 0;
  let aDejaVuDos = false;
  let compteImages = 0;
  let minuterieHors = 0;
  let verrou = 0;            // évite les démarrages concurrents
  const petit = creerCanvas(12, 12);
  const pc = petit.getContext('2d', { willReadFrequently: true });
  const hooks = /[?&]essayage-debug/.test(location.search);
  if (hooks) window.__essayage = { slots: () => slots, moteur: () => moteur, reglages, etat: () => ({ mode, statut: statutCourant, cw, ch }) };

  function montrer(nom) {
    for (const [k, v] of Object.entries(vues)) v.hidden = k !== nom;
  }
  function annoncer(txt) { el.annonce.textContent = ''; setTimeout(() => { el.annonce.textContent = txt; }, 30); }
  function afficherMessage(txt) { el.message.textContent = txt; el.message.hidden = !txt; }
  function majStatut(txt) { el.statut.textContent = txt || ''; el.statut.hidden = !txt; }

  function majReglagesUI() {
    const t = TEINTES.find((x) => x.id === reglages.teinte);
    el.nomTeinte.textContent = t.nom;
    el.sortieLongueur.textContent = nomsLongueur(reglages.longueur);
    el.sortieLargeur.textContent = nomsLargeur(reglages.largeur);
    el.longueur.setAttribute('aria-valuetext', nomsLongueur(reglages.longueur));
    el.largeur.setAttribute('aria-valuetext', nomsLargeur(reglages.largeur));
  }
  majReglagesUI();

  racine.addEventListener('change', (e) => {
    const t = e.target;
    if (t.name === 'ess-teinte') reglages.teinte = t.value;
    else if (t.name === 'ess-finition') reglages.finition = t.value;
    else if (t.name === 'ess-forme') reglages.forme = t.value;
    else if (t === el.fichier || t === el.fichierPrise) { const f = t.files && t.files[0]; t.value = ''; if (f) ouvrirPhoto(f); return; }
    else return;
    majReglagesUI();
    demanderRendu();
  });
  racine.addEventListener('input', (e) => {
    if (e.target === el.longueur) reglages.longueur = Number(el.longueur.value);
    else if (e.target === el.largeur) reglages.largeur = Number(el.largeur.value);
    else return;
    majReglagesUI();
    demanderRendu();
  });
  racine.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b || !racine.contains(b)) return;
    switch (b.dataset.act) {
      case 'camera': demarrerCamera(); break;
      case 'photo': el.fichier.click(); break;
      case 'forcer-dos': forcerDos(); break;
      case 'prise': el.fichierPrise.click(); break;
      case 'arreter': arreterCamera(true); break;
      case 'figer': basculerFige(); break;
      case 'changer-camera': changerCamera(); break;
      case 'reprendre': reprendreCamera(); break;
      default: break;
    }
  });

  /* ----- Canvas ----- */
  function ajusterCanvas(w, h) {
    const k = Math.min(1, plafondPx / Math.max(w, h));
    cw = Math.round(w * k); ch = Math.round(h * k);
    if (el.canvas.width !== cw || el.canvas.height !== ch) { el.canvas.width = cw; el.canvas.height = ch; rendu = null; }
    if (!rendu) rendu = creerRendu(el.canvas);
  }
  function appliquerMiroir() { el.canvas.classList.toggle('ess-miroir', miroir && mode === 'camera'); }

  /* ----- Détection → poses ----- */
  function majMains(res, ts, inst) {
    const lms = res.landmarks || [];
    const wls = res.worldLandmarks || [];
    const hs = res.handedness || res.handednesses || [];
    const bruts = lms.map((lm, i) => brutMain(lm, wls[i], hs[i], cw, ch));
    const libres = new Set(slots);
    const seuil = 0.3 * Math.hypot(cw, ch);
    for (const b of bruts) {
      let meilleur = null; let bd = Infinity;
      for (const s of libres) { const dd = Math.hypot(s.poignet[0] - b.poignet[0], s.poignet[1] - b.poignet[1]); if (dd < bd) { bd = dd; meilleur = s; } }
      let slot;
      if (meilleur && bd < seuil) { slot = meilleur; libres.delete(slot); }
      else {
        slot = { f: {}, doigts: [], alpha: inst ? 1 : 0, aDos: 0, etiquette: b.etiquette * b.score, vu: ts, lum: null };
        slots.push(slot);
      }
      slot.etiquette = inst ? b.etiquette : lerp(slot.etiquette, b.etiquette * b.score, 0.25);
      slot.poignet = b.poignet;
      slot.vu = ts;
      calculerPose(slot, b, ts, inst, cw, ch, reglages);
      if (inst) { slot.alpha = 1; slot.aDos = slot.dos ? 1 : 0; }
    }
    if (slots.length > 4) slots = slots.filter((s) => s.alpha > 0.02 || s.vu === ts);
  }

  function avancerFondus(ts) {
    const dt = Math.min(100, ts - dernierTs);
    dernierTs = ts;
    for (const s of slots) {
      const present = fige || ts - s.vu < 140;
      s.alpha = clamp(s.alpha + (present ? dt / 140 : -dt / 200), 0, 1);
      s.aDos = clamp(s.aDos + (s.dos ? dt / 160 : -dt / 160), 0, 1);
    }
    if (!fige) slots = slots.filter((s) => s.alpha > 0 || ts - s.vu < 140);
  }

  function mesurerLum(s) {
    const [x, y, w, h] = s.bbox;
    const x0 = clamp(x, 0, cw - 2); const y0 = clamp(y, 0, ch - 2);
    const w0 = clamp(w, 2, cw - x0); const h0 = clamp(h, 2, ch - y0);
    pc.drawImage(el.canvas, x0, y0, w0, h0, 0, 0, 12, 12);
    const d = pc.getImageData(0, 0, 12, 12).data;
    let t = 0;
    for (let i = 0; i < d.length; i += 4) t += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    const v = t / (144 * 255);
    s.lum = s.lum === null ? v : lerp(s.lum, v, 0.3);
  }

  function dessiner(ts, source) {
    if (!rendu) return;
    const ctx = rendu.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(source, 0, 0, cw, ch);
    compteImages++;
    const teinte = hexRgb(TEINTES.find((t) => t.id === reglages.teinte).hex);
    const o = { teinte, finition: reglages.finition, forme: reglages.forme, temps: reduit.matches ? 0 : ts / 1000 };
    for (const s of slots) {
      const a = s.alpha * s.aDos;
      if (a < 0.01 || !s.bbox) continue;
      if (s.lum === null || compteImages % 8 === 0) mesurerLum(s);
      DOIGTS.forEach((f, k) => {
        const st = s.doigts[k];
        if (!st) return;
        const vis = a * lisse(0.1, 0.36, st.facing);
        if (vis < 0.02 || st.W < 5 || st.L < 4) return;
        const d = [Math.cos(st.theta), Math.sin(st.theta)];
        const m = 1 + (reglages.longueur - 1) * f.ext;
        const W = st.W * reglages.largeur;
        rendu.peindre({ B: [st.x, st.y], d, W, r: Math.max(0.5, st.L * m / W), rNat: Math.max(0.5, st.L / W), vis, tilt: st.tilt + k * 0.12, lum: s.lum }, o);
      });
    }
  }

  /* ----- Statut / annonces ----- */
  function evaluerStatut(ts) {
    if (mode === 'photo') return;
    let cand = 'aucune';
    const vus = slots.filter((s) => s.alpha > 0.5);
    if (vus.some((s) => s.dos)) cand = 'dos';
    else if (vus.length) cand = 'paume';
    if (cand !== statutCandidat) { statutCandidat = cand; statutDepuis = ts; }
    if (cand !== statutCourant && ts - statutDepuis > (statutCourant === null ? 0 : 450)) appliquerStatut(cand);
  }
  function appliquerStatut(s) {
    statutCourant = s;
    if (s === 'dos') { majStatut(''); if (!aDejaVuDos) { annoncer('Main détectée : le vernis est posé.'); aDejaVuDos = true; } else annoncer('Le vernis est de nouveau posé.'); }
    else if (s === 'paume') { majStatut(TXT_PAUME); annoncer(TXT_PAUME); }
    else if (s === 'aucune') { majStatut(TXT_AUCUNE); if (aDejaVuDos) annoncer('Main non détectée.'); }
    else if (s === 'photo-vide') { majStatut(TXT_PHOTO_VIDE); annoncer(TXT_PHOTO_VIDE); }
    else if (s === 'photo-paume') { majStatut(TXT_PAUME); annoncer(TXT_PAUME); }
    else if (s === 'photo-dos') { majStatut(''); annoncer('Main détectée : le vernis est posé.'); }
  }

  /* ----- Boucle caméra ----- */
  async function detecterVideo(ts) {
    occupe = true;
    try {
      let res;
      try { res = moteur.landmarker.detectForVideo(el.video, ts); }
      catch (e) {
        if (moteur.delegue === 'GPU') { await repliCPU(); res = moteur.landmarker.detectForVideo(el.video, ts); } else throw e;
      }
      majMains(res, ts, false);
    } catch (e) {
      console.error(e);
    } finally { occupe = false; }
  }
  function boucle(ts) {
    raf = requestAnimationFrame(boucle);
    if (mode !== 'camera' || enPause || el.video.readyState < 2 || !el.video.videoWidth) return;
    if (!rendu || el.video.videoWidth !== el.canvas.dataset.vw * 1) { ajusterCanvas(el.video.videoWidth, el.video.videoHeight); el.canvas.dataset.vw = el.video.videoWidth; }
    if (!fige && !occupe && el.video.currentTime !== dernierTemps && moteur && moteur.mode === 'VIDEO') {
      dernierTemps = el.video.currentTime;
      detecterVideo(performance.now());
    }
    avancerFondus(ts);
    dessiner(ts, el.video);
    evaluerStatut(ts);
  }

  /* Rendu à la demande (photo, ou image figée sans boucle). */
  let rafUnique = 0;
  function demanderRendu() {
    if (mode === 'camera') return;           // la boucle s'en charge
    if (mode !== 'photo' || !photo || rafUnique) return;
    rafUnique = requestAnimationFrame((ts) => { rafUnique = 0; dessiner(ts, photo); });
  }

  /* ----- Caméra ----- */
  function erreurCamera(e) {
    if (!window.isSecureContext || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return 'securite';
    const n = e && e.name;
    if (n === 'NotAllowedError' || n === 'SecurityError' || n === 'PermissionDeniedError') return 'refuse';
    if (n === 'NotFoundError' || n === 'DevicesNotFoundError' || n === 'OverconstrainedError') return 'absente';
    if (n === 'NotReadableError' || n === 'AbortError' || n === 'TrackStartError') return 'occupee';
    return 'autre';
  }
  function libererFlux() {
    if (flux) { flux.getTracks().forEach((t) => t.stop()); flux = null; }
    el.video.pause();
    el.video.srcObject = null;
  }
  async function ouvrirFlux(deviceId) {
    if (!window.isSecureContext || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { const e = new Error('contexte'); e.name = 'SecurityError'; throw e; }
    const video = { width: { ideal: 1280 }, height: { ideal: 720 } };
    if (deviceId) video.deviceId = { exact: deviceId };
    else video.facingMode = { ideal: tactile ? 'environment' : 'user' };
    const f = await navigator.mediaDevices.getUserMedia({ audio: false, video });
    return f;
  }
  async function appliquerFlux(f) {
    libererFlux();
    flux = f;
    const piste = f.getVideoTracks()[0];
    const st = piste.getSettings ? piste.getSettings() : {};
    const lib = (piste.label || '').toLowerCase();
    miroir = st.facingMode ? st.facingMode === 'user' : !/back|rear|environment|arri|world/.test(lib);
    piste.addEventListener('ended', () => { if (flux === f && !enPause) pauseCamera('La caméra s\'est arrêtée.'); });
    el.video.srcObject = f;
    el.video.muted = true;
    await el.video.play();
    if (!el.video.videoWidth) await new Promise((r) => { el.video.onloadedmetadata = r; setTimeout(r, 2000); });
    try {
      const ds = await navigator.mediaDevices.enumerateDevices();
      cameras = ds.filter((d) => d.kind === 'videoinput');
    } catch (e) { cameras = []; }
    el.btnChanger.hidden = cameras.length < 2;
    ajusterCanvas(el.video.videoWidth, el.video.videoHeight);
    el.canvas.dataset.vw = el.video.videoWidth;
    appliquerMiroir();
  }

  async function demarrerCamera() {
    const mon = ++verrou;
    afficherMessage('');
    arreterBoucle();
    libererFlux();
    enPause = false; fige = false;
    el.btnFiger.setAttribute('aria-pressed', 'false');
    el.btnReprise.hidden = true;
    /* getUserMedia est lancé tout de suite (geste de la visiteuse) ; le moteur se charge en parallèle. */
    const pFlux = ouvrirFlux().then((f) => ({ f }), (e) => ({ e }));
    montrer('chargement');
    el.chgTexte.textContent = 'Autorisation de la caméra, puis chargement du détecteur de mains…';
    el.chgTexte.setAttribute('tabindex', '-1');
    el.chgTexte.focus({ preventScroll: true });
    annoncer('Chargement du détecteur de mains.');
    const pMoteur = chargerMoteur(majProgres).then((m) => ({ m }), (e) => ({ e }));
    const rf = await pFlux;
    if (mon !== verrou) { if (rf.f) rf.f.getTracks().forEach((t) => t.stop()); return; }
    if (rf.e) {
      const code = erreurCamera(rf.e);
      repliPhoto(MESSAGES_CAMERA[code]);
      return;
    }
    const rm = await pMoteur;
    if (mon !== verrou) { rf.f.getTracks().forEach((t) => t.stop()); return; }
    if (rm.e) { rf.f.getTracks().forEach((t) => t.stop()); erreurMoteur(rm.e); return; }
    try {
      await basculerMode('VIDEO');
      mode = 'camera';
      photo = null;
      slots = []; statutCourant = null; statutCandidat = null; aDejaVuDos = false;
      el.barreCamera.hidden = false; el.barrePhoto.hidden = true;
      await appliquerFlux(rf.f);
      if (mon !== verrou) return;
      montrer('atelier');
      majStatut(TXT_AUCUNE);
      annoncer('Caméra active. Montrez le dos de votre main, doigts écartés.');
      el.btnFiger.focus({ preventScroll: true });
      dernierTemps = -1;
      arreterBoucle();
      raf = requestAnimationFrame(boucle);
      surveillerVisibilite(true);
    } catch (e) {
      rf.f.getTracks().forEach((t) => t.stop());
      repliPhoto(MESSAGES_CAMERA[erreurCamera(e)]);
    }
  }
  function majProgres(p) {
    el.progress.value = p;
    el.chgPct.textContent = p + ' %';
    if (p >= 100) el.chgTexte.textContent = 'Presque prêt…';
    else if (p > 0 && el.chgTexte.dataset.etat !== 'charge') { el.chgTexte.textContent = 'Chargement du détecteur de mains…'; el.chgTexte.dataset.etat = 'charge'; }
  }
  function erreurMoteur(e) {
    console.error(e);
    montrer('accueil');
    afficherMessage("Le détecteur de mains n'a pas pu se charger. Vérifiez votre connexion, puis réessayez.");
    annoncer("Le détecteur de mains n'a pas pu se charger.");
    racine.querySelector('[data-act="camera"]').focus();
  }
  function repliPhoto(txt) {
    arreterBoucle();
    libererFlux();
    mode = null;
    montrer('accueil');
    afficherMessage(txt);
    annoncer(txt);
    vues.accueil.querySelector('[data-act="photo"]').focus();
    /* Le moteur continue de se charger : l'essayage sur photo sera prêt plus vite. */
    chargerMoteur(null).catch(() => {});
  }
  function arreterBoucle() { if (raf) { cancelAnimationFrame(raf); raf = 0; } }
  function arreterCamera(manuel) {
    verrou++;
    arreterBoucle();
    libererFlux();
    surveillerVisibilite(false);
    mode = null; enPause = false; fige = false; slots = [];
    montrer('accueil');
    afficherMessage(manuel ? 'Caméra arrêtée.' : '');
    if (manuel) annoncer('Caméra arrêtée.');
    vues.accueil.querySelector('[data-act="camera"]').focus({ preventScroll: true });
  }
  function pauseCamera(raison) {
    if (mode !== 'camera' || enPause) return;
    enPause = true;
    libererFlux();
    el.btnReprise.hidden = false;
    majStatut(raison || 'Caméra coupée.');
    annoncer((raison || 'Caméra coupée.') + ' Utilisez « Reprendre la caméra » pour continuer.');
  }
  async function reprendreCamera() {
    if (mode !== 'camera' || !enPause) return;
    const mon = ++verrou;
    try {
      const f = await ouvrirFlux();
      if (mon !== verrou) { f.getTracks().forEach((t) => t.stop()); return; }
      enPause = false; fige = false;
      el.btnFiger.setAttribute('aria-pressed', 'false');
      el.btnReprise.hidden = true;
      await appliquerFlux(f);
      statutCourant = null; statutCandidat = null; slots = [];
      majStatut(TXT_AUCUNE);
      annoncer('Caméra reprise.');
      el.btnFiger.focus({ preventScroll: true });
    } catch (e) {
      majStatut(MESSAGES_CAMERA[erreurCamera(e)]);
      annoncer(MESSAGES_CAMERA[erreurCamera(e)]);
    }
  }
  async function changerCamera() {
    if (cameras.length < 2 || !flux) return;
    const courant = flux.getVideoTracks()[0].getSettings().deviceId;
    const i = Math.max(0, cameras.findIndex((c) => c.deviceId === courant));
    const suivante = cameras[(i + 1) % cameras.length];
    const mon = ++verrou;
    try {
      libererFlux();
      const f = await ouvrirFlux(suivante.deviceId);
      if (mon !== verrou) { f.getTracks().forEach((t) => t.stop()); return; }
      await appliquerFlux(f);
      slots = [];
      annoncer(miroir ? 'Caméra avant, image en miroir.' : 'Caméra arrière.');
    } catch (e) {
      majStatut(MESSAGES_CAMERA[erreurCamera(e)]);
      try { await appliquerFlux(await ouvrirFlux()); } catch (e2) { pauseCamera(MESSAGES_CAMERA[erreurCamera(e2)]); }
    }
  }
  function basculerFige() {
    if (mode !== 'camera' || enPause) return;
    fige = !fige;
    el.btnFiger.setAttribute('aria-pressed', String(fige));
    if (fige) el.video.pause(); else { el.video.play().catch(() => {}); dernierTemps = -1; }
    annoncer(fige ? 'Image figée. Vous pouvez encore changer le vernis.' : 'Image reprise.');
  }

  /* Coupe la caméra hors de l'écran ou onglet masqué. */
  let observateur = null;
  const surVisibilite = () => { if (document.hidden) pauseCamera('Caméra coupée : l\'onglet est masqué.'); };
  function surveillerVisibilite(actif) {
    clearTimeout(minuterieHors);
    if (observateur) { observateur.disconnect(); observateur = null; }
    document.removeEventListener('visibilitychange', surVisibilite);
    if (!actif) return;
    document.addEventListener('visibilitychange', surVisibilite);
    if ('IntersectionObserver' in window) {
      observateur = new IntersectionObserver((entrees) => {
        clearTimeout(minuterieHors);
        if (!entrees[entrees.length - 1].isIntersecting) minuterieHors = setTimeout(() => pauseCamera('Caméra coupée : la section n\'est plus à l\'écran.'), 6000);
      }, { threshold: 0 });
      observateur.observe(racine);
    }
  }

  /* ----- Photo ----- */
  /* Le détecteur confond parfois dos et paume sur une photo : la visiteuse a le dernier mot. */
  function forcerDos() {
    if (mode !== 'photo' || !photo) return;
    for (const s of slots) {
      s.dos = true; s.aDos = 1;
      for (const d of s.doigts) d.facing = Math.max(0.8, Math.abs(d.facing));
    }
    el.barrePhoto.querySelector('[data-act="forcer-dos"]').hidden = true;
    appliquerStatut('photo-dos');
    dessiner(0, photo);
    el.barrePhoto.querySelector('[data-act="photo"]').focus({ preventScroll: true });
  }

  async function ouvrirPhoto(fichier) {
    const mon = ++verrou;
    afficherMessage('');
    arreterBoucle();
    libererFlux();
    surveillerVisibilite(false);
    enPause = false; fige = false;
    el.btnReprise.hidden = true;
    montrer('chargement');
    el.chgTexte.textContent = 'Chargement de la photo et du détecteur de mains…';
    el.chgTexte.dataset.etat = '';
    el.chgTexte.setAttribute('tabindex', '-1');
    el.chgTexte.focus({ preventScroll: true });
    annoncer('Chargement de la photo.');
    let img;
    let url = null;
    try {
      url = URL.createObjectURL(fichier);
      img = new Image();
      img.src = url;
      await img.decode();                 // orientation EXIF appliquée par le navigateur
    } catch (e) {
      if (url) URL.revokeObjectURL(url);
      montrer('accueil');
      afficherMessage("Cette image n'a pas pu être lue. Essayez une photo au format JPEG ou PNG.");
      annoncer("Cette image n'a pas pu être lue.");
      return;
    }
    try {
      const w = img.naturalWidth; const h = img.naturalHeight;
      const k = Math.min(1, plafondPx / Math.max(w, h));
      photo = creerCanvas(Math.round(w * k), Math.round(h * k));
      photo.getContext('2d').drawImage(img, 0, 0, photo.width, photo.height);
    } finally { URL.revokeObjectURL(url); img.src = ''; }
    let m;
    try { m = await chargerMoteur(majProgres); } catch (e) { if (mon === verrou) erreurMoteur(e); return; }
    if (mon !== verrou) return;
    try {
      await basculerMode('IMAGE');
      let res;
      try { res = moteur.landmarker.detect(photo); }
      catch (e) { if (moteur.delegue === 'GPU') { await repliCPU(); await basculerMode('IMAGE'); res = moteur.landmarker.detect(photo); } else throw e; }
      mode = 'photo';
      slots = [];
      el.barreCamera.hidden = true; el.barrePhoto.hidden = false;
      $('btn-prise').hidden = !tactile;
      ajusterCanvas(photo.width, photo.height);
      appliquerMiroir();
      majMains(res, 0, true);
      for (const s of slots) s.lum = null;
      montrer('atelier');
      const dos = slots.some((s) => s.dos);
      statutCourant = null;
      if (!slots.length) appliquerStatut('photo-vide');
      else if (!dos) appliquerStatut('photo-paume');
      else appliquerStatut('photo-dos');
      el.barrePhoto.querySelector('[data-act="forcer-dos"]').hidden = !slots.length || dos;
      dessiner(0, photo);
      el.barrePhoto.querySelector('[data-act="photo"]').focus({ preventScroll: true });
    } catch (e) {
      console.error(e);
      erreurMoteur(e);
    }
  }

  /* ----- Nettoyage ----- */
  window.addEventListener('pagehide', () => {
    arreterBoucle(); libererFlux();
    if (moteur) { try { moteur.landmarker.close(); } catch (e) { /* rien */ } moteur = null; moteurPromesse = null; }
  });
}

const racine = document.getElementById(RACINE_ID);
if (racine) init(racine);
