/* Mind the Gap — moteur du jeu (1 à 6 joueurs), variante de Netflix Quiz pour apprendre l'anglais.
   Plateau = plan de métro : ligne circulaire de 42 stations, 6 lignes vers le centre, horloge centrale.
   Chaque joueur a son niveau (facile, moyen, difficile).
   Les questions viennent de questions.js (window.CATEGORIES / window.QUESTIONS). */
(() => {
"use strict";

const CATS = (window.CATEGORIES || []).slice(0, 6);
const QUESTIONS = window.QUESTIONS || [];
const Sons = window.Sons || new Proxy({}, { get: () => () => false });  // sons.js absent : silence
const TEINTES = {
  rouge: "#d62f2f", bleu: "#1f4fa8", jaune: "#f2c200",
  vert: "#00873e", violet: "#8a3f9a", orange: "#ee7c0e",
  noir: "#1d2b4f", argent: "#7a8796", victoire: "#e0a800",
};
const ACCENTS = { // couleur lisible sur le crème de la carte
  rouge: "#b3242a", bleu: "#1f4fa8", jaune: "#8a6a00",
  vert: "#00733a", violet: "#7a3489", orange: "#b85a00",
  noir: "#1d2b4f", argent: "#4f5b69", victoire: "#8a6a00",
};
const NAVY = "#1d2b4f";
const NIVEAUX = [
  { n: 1, nom: "Facile", court: "F" },
  { n: 2, nom: "Moyen", court: "M" },
  { n: 3, nom: "Difficile", court: "D" },
];
const nomNiveau = (n) => (NIVEAUX[n - 1] || NIVEAUX[0]).nom;
const CLE = "mindthegap.v1";
const CLE_RECORD = "mindthegap.record";
const CLE_NOMS = "mindthegap.joueurs";
const MAX_JOUEURS = 6;
// couleurs des pions, choisies pour ne pas se confondre avec les 6 thèmes
const COULEURS_J = ["#ffffff", "#2b2b2b", "#ff7eb6", "#3fd0e0", "#b8f03a", "#a0785a"];

/* ===================== géométrie du plateau ===================== */
const C = 500, N = 42;
const R_ANN_IN = 372, R_ANN_OUT = 468;      // voie de la ligne circulaire
const R_CASE_IN = 389, R_CASE_OUT = 451;    // partie colorée
const R_ANN = (R_CASE_IN + R_CASE_OUT) / 2;
const R_MED = 54;                            // grandes stations (correspondances)
const R_HUB = 96;
const RAYON_R = [308, 261, 214, 167, 120];   // centres des 5 cases de rayon
const deg = (a) => a * Math.PI / 180;
const pol = (r, a) => [C + r * Math.cos(deg(a)), C + r * Math.sin(deg(a))];
const angleAnneau = (i) => -90 + i * 360 / N;
const angleRayon = (k) => -90 + k * 60;

// nœuds : r0..r41 (anneau), s{k}_{j} (rayon k, j=1 près de la grande station … 5 près du centre), c
const NOEUDS = {};
function ajoute(id, x, y, type, cat) { NOEUDS[id] = { id, x, y, type, cat, voisins: [] }; }
function lie(a, b) { NOEUDS[a].voisins.push(b); NOEUDS[b].voisins.push(a); }

for (let i = 0; i < N; i++) {
  const [x, y] = pol(R_ANN, angleAnneau(i));
  const o = i % 7, k = Math.floor(i / 7);
  if (o === 0) ajoute("r" + i, x, y, "medaillon", k);
  else if (o === 3) ajoute("r" + i, x, y, "relance", null);
  else ajoute("r" + i, x, y, "normale", (k + o) % 6);
}
for (let i = 0; i < N; i++) lie("r" + i, "r" + ((i + 1) % N));
ajoute("c", C, C, "centre", null);
for (let k = 0; k < 6; k++) {
  for (let j = 1; j <= 5; j++) {
    const [x, y] = pol(RAYON_R[j - 1], angleRayon(k));
    ajoute(`s${k}_${j}`, x, y, "normale", (k + j) % 6);
  }
  lie("r" + 7 * k, `s${k}_1`);
  for (let j = 1; j < 5; j++) lie(`s${k}_${j}`, `s${k}_${j + 1}`);
  lie(`s${k}_5`, "c");
}

/* ===================== état ===================== */
let etat;
function nouveauJoueur(p, i) {
  return { nom: p.nom, niv: p.niv || 1, couleur: COULEURS_J[i], pos: "c", segs: [false, false, false, false, false, false],
           tours: 1, bonnes: 0, ratees: 0, vues: 0, revoir: [], manques: [] };
}
function nouvelEtat(joueurs) {
  joueurs = joueurs && joueurs.length ? joueurs : [{ nom: "Joueur 1", niv: 1 }];
  return {
    joueurs: joueurs.map(nouveauJoueur), courant: 0,
    phase: "lancer", de: null,
    paquets: {}, signature: signatureQuestions(), fini: false, gagnant: null,
  };
}
const J = () => etat.joueurs[etat.courant];          // joueur dont c'est le tour
const solo = () => etat.joueurs.length === 1;
function signatureQuestions() { return QUESTIONS.length + ":" + QUESTIONS.map(q => (q.q || "").length).join(","); }
function sauve() { try { localStorage.setItem(CLE, JSON.stringify(etat)); } catch (e) {} }
function charge() {
  try {
    const e = JSON.parse(localStorage.getItem(CLE));
    if (e && Array.isArray(e.joueurs) && e.joueurs.length && e.joueurs.every(j => NOEUDS[j.pos] && Array.isArray(j.segs))) {
      if (e.signature !== signatureQuestions()) {   // questions modifiées : les numéros ont pu bouger
        e.paquets = {}; e.signature = signatureQuestions();
        e.joueurs.forEach(j => { j.revoir = []; j.manques = []; });
      }
      e.joueurs.forEach(j => { j.niv = j.niv || 1; j.vues = j.vues || 0; j.revoir = j.revoir || []; j.manques = j.manques || []; });
      if (!(e.courant >= 0 && e.courant < e.joueurs.length)) e.courant = 0;
      if (e.phase !== "fin") e.phase = "lancer";  // on reprend toujours au lancer
      return e;
    }
  } catch (e) {}
  return null;
}

/* ===================== vérification des questions ===================== */
const choixDe = (q) => Array.isArray(q.choix) ? q.choix.map(String)
  : Array.isArray(q.faux) ? [String(q.reponse), ...q.faux.map(String)] : null;

function verifieQuestions() {
  const pbs = [];
  if (CATS.length !== 6) pbs.push(`Il faut exactement 6 thèmes dans questions.js (trouvé ${CATS.length}).`);
  const ids = new Set(CATS.map(c => c.id));
  CATS.forEach(c => { if (!TEINTES[c.couleur]) pbs.push(`Thème « ${c.nom} » : couleur « ${c.couleur} » inconnue (rouge, bleu, jaune, vert, violet, orange).`); });
  QUESTIONS.forEach((q, i) => {
    const ou = `Question n° ${i + 1}${q && q.q ? " (« " + String(q.q).slice(0, 40) + "… »)" : ""}`;
    if (!q || typeof q !== "object") { pbs.push(`${ou} : pas un objet { … }.`); return; }
    if (!ids.has(q.cat)) pbs.push(`${ou} : thème « ${q.cat} » inconnu.`);
    if (![1, 2, 3].includes(q.niv)) pbs.push(`${ou} : « niv » doit valoir 1, 2 ou 3.`);
    if (!q.q) pbs.push(`${ou} : texte « q » manquant.`);
    if (q.reponse === undefined || q.reponse === "") pbs.push(`${ou} : « reponse » manquante.`);
    const ch = choixDe(q);
    if (ch) {
      if (ch.length < 2) pbs.push(`${ou} : il faut au moins une mauvaise réponse dans « faux ».`);
      else if (!ch.includes(String(q.reponse))) pbs.push(`${ou} : la réponse « ${q.reponse} » n'est pas écrite à l'identique dans « choix ».`);
      else if (new Set(ch).size !== ch.length) pbs.push(`${ou} : deux réponses proposées sont identiques.`);
    }
  });
  CATS.forEach(c => NIVEAUX.forEach(nv => {
    if (!QUESTIONS.some(q => q && q.cat === c.id && q.niv === nv.n)) pbs.push(`Aucune question « ${nv.nom} » pour ${c.nom} (on prendra un autre niveau).`);
  }));
  if (pbs.length) {
    const el = document.getElementById("alerte");
    el.innerHTML = `<b>questions.js — à corriger :</b><ul>${pbs.slice(0, 12).map(p => `<li>${esc(p)}</li>`).join("")}</ul>${pbs.length > 12 ? `… et ${pbs.length - 12} autres.` : ""}<button aria-label="Fermer">×</button>`;
    el.hidden = false;
    el.querySelector("button").onclick = () => { el.hidden = true; };
  }
}

/* ===================== dessin du plateau (plan de métro) ===================== */
const svg = document.getElementById("plateau");

function secteur(r1, r2, a1, a2) {
  const [x1, y1] = pol(r2, a1), [x2, y2] = pol(r2, a2), [x3, y3] = pol(r1, a2), [x4, y4] = pol(r1, a1);
  return `M${x1},${y1} A${r2},${r2} 0 0 1 ${x2},${y2} L${x3},${y3} A${r1},${r1} 0 0 0 ${x4},${y4} Z`;
}
function teinte(cat) { return TEINTES[CATS[cat] && CATS[cat].couleur] || "#777"; }

function dessinePlateau() {
  let h = `<defs>
    <clipPath id="clip-disque"><circle cx="${C}" cy="${C}" r="489"/></clipPath>
    <radialGradient id="g-papier" cx="50%" cy="45%" r="60%">
      <stop offset="0" stop-color="#fbf8ef"/><stop offset="1" stop-color="#ece5d2"/>
    </radialGradient>
    <linearGradient id="g-brille" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fff" stop-opacity=".28"/><stop offset="1" stop-color="#000" stop-opacity=".08"/>
    </linearGradient>
  </defs>`;
  // fond : papier de plan (ou décor img/plateau-fond.jpg s'il existe), quadrillage léger, la Tamise
  h += `<circle cx="${C}" cy="${C}" r="492" fill="url(#g-papier)" stroke="${NAVY}" stroke-width="7"/>`;
  let grille = "";
  for (let v = 60; v < 1000; v += 60) grille += `M${v},0V1000M0,${v}H1000`;
  const tamise = "M-20,640 C120,600 180,700 300,690 S470,560 560,600 S720,720 820,650 S960,560 1020,600";
  h += `<g clip-path="url(#clip-disque)">
    <path d="${grille}" stroke="#b9b09a" stroke-width="1" opacity=".35"/>
    <path d="${tamise}" fill="none" stroke="#a9cbe3" stroke-width="46" stroke-linecap="round" opacity=".75"/>
    <path d="${tamise}" fill="none" stroke="#c7def0" stroke-width="30" stroke-linecap="round" opacity=".8"/>
    <image id="decor" href="img/plateau-fond.jpg" x="8" y="8" width="984" height="984" preserveAspectRatio="xMidYMid slice" opacity=".55"/>
  </g>`;

  // voie de la ligne circulaire + traverses
  h += `<path d="${secteur(R_ANN_IN, R_ANN_OUT, 0, 359.999)}" fill="${NAVY}"/>`;
  let trav = "";
  const nTrav = N * 3;
  for (let p = 0; p < nTrav; p++) {
    const a = -90 + (p + .5) * 360 / nTrav;
    [[R_ANN_IN + 3, R_ANN_IN + 13], [R_ANN_OUT - 13, R_ANN_OUT - 3]].forEach(([r1, r2]) => {
      const [x1, y1] = pol(r1, a), [x2, y2] = pol(r2, a);
      trav += `M${x1},${y1}L${x2},${y2}`;
    });
  }
  h += `<path d="${trav}" stroke="#fff" stroke-width="2.5" opacity=".55"/>`;

  // stations de la ligne circulaire
  const pas = 360 / N;
  for (let i = 0; i < N; i++) {
    const n = NOEUDS["r" + i];
    if (n.type === "medaillon") continue;
    const a = angleAnneau(i);
    const d = secteur(R_CASE_IN, R_CASE_OUT, a - pas / 2 + .7, a + pas / 2 - .7);
    if (n.type === "relance") {
      h += `<g class="case" data-n="${n.id}"><path class="forme" d="${d}" fill="#fff" stroke="#fff" stroke-width="3"/>
        <text x="${n.x}" y="${n.y}" font-size="25" text-anchor="middle" dominant-baseline="central" transform="rotate(${a + 90} ${n.x} ${n.y})">🎲</text></g>`;
    } else {
      h += `<g class="case" data-n="${n.id}"><path class="forme" d="${d}" fill="${teinte(n.cat)}" stroke="#fff" stroke-width="3"/>
        <path d="${d}" fill="url(#g-brille)" pointer-events="none"/></g>`;
    }
  }

  // les 6 lignes vers le centre
  for (let k = 0; k < 6; k++) {
    const a = angleRayon(k);
    const [x1, y1] = pol(R_ANN_IN - 2, a), [x2, y2] = pol(R_HUB - 4, a);
    h += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#fff" stroke-width="72"/>`;
    h += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${NAVY}" stroke-width="62"/>`;
    for (let j = 1; j <= 5; j++) {
      const n = NOEUDS[`s${k}_${j}`];
      h += `<g class="case" data-n="${n.id}" transform="rotate(${a + 90} ${n.x} ${n.y})">
        <rect class="forme" x="${n.x - 25}" y="${n.y - 20}" width="50" height="40" rx="7" fill="${teinte(n.cat)}" stroke="#fff" stroke-width="3"/>
        <rect x="${n.x - 25}" y="${n.y - 20}" width="50" height="40" rx="7" fill="url(#g-brille)" pointer-events="none"/></g>`;
    }
  }

  // grandes stations de correspondance (les 6 tickets)
  for (let k = 0; k < 6; k++) {
    const n = NOEUDS["r" + 7 * k];
    const cat = CATS[k] || {};
    h += `<g class="case medaillon" data-n="${n.id}">
      <circle cx="${n.x}" cy="${n.y}" r="${R_MED + 10}" fill="#fff" stroke="${NAVY}" stroke-width="9"/>
      <circle class="forme" cx="${n.x}" cy="${n.y}" r="${R_MED - 2}" fill="${teinte(k)}" stroke="#fff" stroke-width="2"/>
      <circle cx="${n.x}" cy="${n.y}" r="${R_MED - 2}" fill="url(#g-brille)" pointer-events="none"/>
      <text x="${n.x}" y="${n.y + 2}" font-size="40" text-anchor="middle" dominant-baseline="central">${esc(cat.icone || "★")}</text>
      <g id="m-ok-${k}" opacity="0"><circle cx="${n.x + 40}" cy="${n.y - 40}" r="17" fill="#fff" stroke="${NAVY}" stroke-width="3"/>
        <path d="M${n.x + 32},${n.y - 40} l6,6 l11,-12" fill="none" stroke="#00873e" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></g>
    </g>`;
  }

  // centre = horloge + mini-jauge des tickets
  h += `<g class="case" data-n="c">
    <circle class="forme" cx="${C}" cy="${C}" r="${R_HUB}" fill="#fff" stroke="${NAVY}" stroke-width="7"/>`;
  for (let k = 0; k < 6; k++) {
    const a = angleRayon(k);
    h += `<path id="hub-${k}" d="${secteur(46, 86, a - 30 + 2, a + 30 - 2)}" fill="${teinte(k)}" stroke="#fff" stroke-width="2" opacity=".2"/>`;
  }
  let graduations = "";
  for (let t = 0; t < 12; t++) {
    const [x1, y1] = pol(t % 3 ? 33 : 30, t * 30), [x2, y2] = pol(38, t * 30);
    graduations += `M${x1},${y1}L${x2},${y2}`;
  }
  const [hx, hy] = pol(20, -90 - 60), [mx, my] = pol(30, -90 + 60);  // 10 h 10
  h += `<circle cx="${C}" cy="${C}" r="42" fill="#fbf8ef" stroke="${NAVY}" stroke-width="4"/>
    <path d="${graduations}" stroke="${NAVY}" stroke-width="2.5"/>
    <path d="M${C},${C}L${hx},${hy}M${C},${C}L${mx},${my}" stroke="${NAVY}" stroke-width="4" stroke-linecap="round"/>
    <circle cx="${C}" cy="${C}" r="4" fill="#d62f2f"/></g>`;

  h += `<g id="halos"></g>`;
  h += `<g id="pions"></g>`;
  svg.innerHTML = h;
  // pas de décor Gemini : on retire l'image pour garder le papier et la Tamise
  const decor = svg.querySelector("#decor");
  const test = new Image();
  test.onerror = () => decor.remove();
  test.src = "img/plateau-fond.jpg";

  svg.addEventListener("click", (ev) => {
    const g = ev.target.closest(".case");
    if (g && g.classList.contains("cible")) choisitDestination(g.dataset.n);
  });
}

/* ===================== jauge (les 6 tickets) ===================== */
function dessineJauge() {
  const j = document.getElementById("jauge-svg");
  const cx = 256, cy = 256;
  const p = (r, a) => [cx + r * Math.cos(deg(a)), cy + r * Math.sin(deg(a))];
  let h = `<defs><radialGradient id="j-brille" cx="50%" cy="20%" r="90%"><stop offset="0" stop-color="#fff" stop-opacity=".3"/><stop offset="1" stop-color="#000" stop-opacity=".12"/></radialGradient></defs>
    <circle cx="${cx}" cy="${cy}" r="226" fill="#fbf8ef" stroke="#fff" stroke-width="14"/>
    <circle cx="${cx}" cy="${cy}" r="226" fill="none" stroke="${NAVY}" stroke-width="5" opacity=".5"/>`;
  for (let k = 0; k < 6; k++) {
    const a1 = -90 + 60 * k + 1.5, a2 = -30 + 60 * k - 1.5, r1 = 56, r2 = 200;
    const [x1, y1] = p(r2, a1), [x2, y2] = p(r2, a2), [x3, y3] = p(r1, a2), [x4, y4] = p(r1, a1);
    const d = `M${x1},${y1} A${r2},${r2} 0 0 1 ${x2},${y2} L${x3},${y3} A${r1},${r1} 0 0 0 ${x4},${y4} Z`;
    h += `<path d="${d}" fill="${teinte(k)}" opacity=".13"/>`;
    h += `<path id="j-${k}" class="vide" d="${d}" fill="${teinte(k)}" stroke="#fff" stroke-width="5"/>`;
    h += `<path id="jb-${k}" class="vide" d="${d}" fill="url(#j-brille)" pointer-events="none"/>`;
  }
  h += `<circle cx="${cx}" cy="${cy}" r="48" fill="${NAVY}"/><text x="${cx}" y="${cy + 3}" font-size="46" text-anchor="middle" dominant-baseline="central">🎫</text>`;
  j.innerHTML = h;

  document.getElementById("legende").innerHTML = CATS.map((c, k) =>
    `<li id="leg-${k}"><i style="background:${teinte(k)}"></i>${esc(c.icone || "")} ${esc(c.nom)}</li>`).join("");
}

function majAffichage(nouveauSeg) {
  const j = J();
  j.segs.forEach((ok, k) => {
    ["j-", "jb-"].forEach(p => {
      const el = document.getElementById(p + k);
      el.classList.toggle("vide", !ok);
      if (k === nouveauSeg) { el.classList.remove("gagne"); void el.getBBox(); el.classList.add("gagne"); }
    });
    document.getElementById("hub-" + k).setAttribute("opacity", ok ? "1" : ".2");
    document.getElementById("m-ok-" + k).setAttribute("opacity", ok ? "1" : "0");
    document.getElementById("leg-" + k).classList.toggle("ok", ok);
  });
  document.body.classList.toggle("multi", !solo());
  document.getElementById("c-tours").textContent = j.tours;
  document.getElementById("c-bonnes").textContent = j.bonnes;
  document.getElementById("c-ratees").textContent = j.ratees;
  document.querySelector("#c-tours + span").textContent = j.tours > 1 ? "tours" : "tour";
  document.getElementById("niveau-solo").textContent = solo() ? "Niveau " + nomNiveau(j.niv).toLowerCase() : "";
  document.getElementById("joueurs").innerHTML = solo() ? "" : etat.joueurs.map((x, i) =>
    `<li class="${i === etat.courant && etat.phase !== "fin" ? "actif" : ""}${etat.gagnant === i ? " gagnant" : ""}">
      <i class="pastille" style="background:${x.couleur}"></i><span class="nom">${esc(x.nom)}</span>
      <span class="niv niv-${x.niv}" title="${nomNiveau(x.niv)}">${NIVEAUX[x.niv - 1].court}</span>
      <span class="mini">${x.segs.map((ok, k) => `<b style="${ok ? `background:${teinte(k)}` : ""}"></b>`).join("")}</span></li>`).join("");
  document.getElementById("jauge").title = `Tickets de ${j.nom}`;
  const rec = Number(localStorage.getItem(CLE_RECORD));
  document.getElementById("record").textContent = solo() && rec ? `Record en solo : partie gagnée en ${rec} tour${rec > 1 ? "s" : ""}` : "";
  const btn = document.getElementById("btn-de");
  btn.disabled = etat.phase !== "lancer";
  btn.classList.toggle("pret", etat.phase === "lancer");
}

// crée les pions (un par joueur)
function creePions() {
  document.getElementById("pions").innerHTML = etat.joueurs.map((x, i) =>
    `<g class="pion" id="pion-${i}"><g class="corps">
      <ellipse cx="3" cy="8" rx="40" ry="40" fill="#000" opacity=".25"/>
      <circle r="40" fill="${x.couleur}" stroke="${NAVY}" stroke-width="7"/>
      <circle r="27" fill="none" stroke="${NAVY}" stroke-width="2" opacity=".35"/>
      <text y="2" font-size="${solo() ? 34 : 32}" font-weight="700" fill="${x.couleur === "#2b2b2b" ? "#fff" : NAVY}"
        text-anchor="middle" dominant-baseline="central" font-family="system-ui, sans-serif">${solo() ? "★" : i + 1}</text>
    </g></g>`).join("");
}

// place tous les pions ; plusieurs pions sur une même case s'écartent en cercle
function placePions() {
  const parCase = {};
  etat.joueurs.forEach((x, i) => (parCase[x.pos] = parCase[x.pos] || []).push(i));
  const calque = document.getElementById("pions");
  Object.entries(parCase).forEach(([id, liste]) => {
    const n = NOEUDS[id];
    liste.forEach((i, r) => {
      const ecart = liste.length > 1 ? (id === "c" ? 40 : 30) : 0;
      // écart perpendiculaire au rayon : côte à côte sur la case plutôt que sur les cases voisines
      const base = id === "c" ? -Math.PI / 2 : Math.atan2(n.y - C, n.x - C) + Math.PI / 2;
      const a = base + (2 * Math.PI * r) / liste.length;
      deplacePion(i, n.x + ecart * Math.cos(a), n.y + ecart * Math.sin(a));
    });
  });
  // le joueur courant passe au-dessus des autres
  const g = document.getElementById("pion-" + etat.courant);
  if (g) calque.appendChild(g);
}
function deplacePion(i, x, y) {
  const g = document.getElementById("pion-" + i);
  const actif = i === etat.courant;
  const s = solo() ? 0.9 : actif ? 0.78 : 0.6;
  g.style.transform = `translate(${x}px, ${y}px) scale(${s})`;
  g.classList.toggle("actif", actif && !solo());
}

function message(html) { document.getElementById("message").innerHTML = html; }

/* ===================== dé ===================== */
const POINTS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
function afficheDe(v) {
  const f = document.querySelector("#btn-de .faces");
  if (!f.children.length) f.innerHTML = "<i></i>".repeat(9);
  f.classList.toggle("vide", !v);
  [...f.children].forEach((el, i) => el.classList.toggle("on", !!v && POINTS[v].includes(i)));
}

function lance() {
  if (etat.phase !== "lancer") return;
  etat.phase = "roule";
  majAffichage();
  const btn = document.getElementById("btn-de");
  btn.classList.remove("roule"); void btn.offsetWidth; btn.classList.add("roule");
  Sons.de();
  let n = 0;
  const t = setInterval(() => {
    afficheDe(1 + Math.floor(Math.random() * 6));
    if (++n >= 8) {
      clearInterval(t);
      const v = 1 + Math.floor(Math.random() * 6);
      etat.de = v;
      afficheDe(v);
      proposeDestinations(v);
    }
  }, 65);
}

/* ===================== déplacements ===================== */
let chemins = {};
function destinations(depart, d) {
  const res = {};
  const marche = (id, chemin) => {
    if (chemin.length - 1 === d) { if (!res[id]) res[id] = chemin.slice(); return; }
    for (const v of NOEUDS[id].voisins) {
      if (chemin.includes(v)) continue;
      chemin.push(v); marche(v, chemin); chemin.pop();
    }
  };
  marche(depart, [depart]);
  // avec les 6 tickets, on peut s'arrêter au centre même si le dé dépasse
  if (J().segs.every(Boolean) && depart !== "c" && !res.c) {
    const prec = { [depart]: null }, file = [depart];
    while (file.length) {
      const u = file.shift();
      if (u === "c") break;
      for (const v of NOEUDS[u].voisins) if (!(v in prec)) { prec[v] = u; file.push(v); }
    }
    const ch = []; for (let u = "c"; u !== null; u = prec[u]) ch.unshift(u);
    if (ch.length - 1 <= d) res.c = ch;
  }
  return res;
}

function proposeDestinations(v) {
  chemins = destinations(J().pos, v);
  etat.phase = "choisir";
  majAffichage();
  const ids = Object.keys(chemins);
  // un voile assombrit le plateau ; une copie agrandie de chaque case jouable bat par-dessus le plateau
  const calque = document.getElementById("halos");
  calque.innerHTML = `<circle class="voile" cx="${C}" cy="${C}" r="495"/>`;
  ids.forEach(id => {
    const g = svg.querySelector(`.case[data-n="${id}"]`), n = NOEUDS[id];
    g.classList.add("cible");
    const copie = g.cloneNode(true);
    copie.querySelectorAll("[id]").forEach(e => e.removeAttribute("id"));
    // contour qui suit la forme : sombre dehors, blanc dedans
    const forme = copie.querySelector("circle, .forme");
    ["contour-sombre", "contour-clair"].forEach(c => {
      const o = forme.cloneNode(); o.setAttribute("class", c); o.removeAttribute("stroke"); o.removeAttribute("stroke-width");
      copie.insertBefore(o, forme);
    });
    const place = (x, y) => { const e = document.createElementNS("http://www.w3.org/2000/svg", "g"); e.setAttribute("transform", `translate(${x} ${y})`); return e; };
    const dehors = place(n.x, n.y), bat = place(0, 0), dedans = place(-n.x, -n.y);
    bat.setAttribute("class", "bat" + (n.type === "medaillon" || n.type === "centre" ? " grand" : ""));
    dedans.append(copie); bat.append(dedans); dehors.append(bat); calque.append(dehors);
  });
  Sons.cible();
  message(solo() ? `Vous avez fait <b>${v}</b>. Touchez une case éclairée.` : `${qui()}<b>${v}</b> ! Touche une case éclairée.`);
}

function effaceCibles() {
  document.getElementById("halos").innerHTML = "";
  svg.querySelectorAll(".case.cible").forEach(g => g.classList.remove("cible"));
}

function choisitDestination(id) {
  if (etat.phase !== "choisir" || !chemins[id]) return;
  const chemin = chemins[id];
  effaceCibles();
  etat.phase = "marche";
  message("…");
  const i0 = etat.courant;
  const g = document.getElementById("pion-" + i0);
  let i = 1;
  const pas = () => {
    if (i >= chemin.length) { J().pos = id; sauve(); placePions(); setTimeout(() => arrive(id), 250); return; }
    const n = NOEUDS[chemin[i]];
    deplacePion(i0, n.x, n.y);
    g.classList.remove("saute"); void g.getBBox(); g.classList.add("saute");
    Sons.pas();
    i++;
    setTimeout(pas, 210);
  };
  pas();
}

/* ===================== voix anglaise (synthèse vocale de l'appareil) ===================== */
const Voix = (() => {
  const ss = window.speechSynthesis;
  let voix = null;
  const choisit = () => {
    if (!ss) return;
    const v = ss.getVoices().filter(x => /^en[-_]/i.test(x.lang));
    voix = v.find(x => /en[-_]GB/i.test(x.lang) && /Daniel|Kate|Serena|Arthur|Martha|Google UK/i.test(x.name))
        || v.find(x => /en[-_]GB/i.test(x.lang)) || v.find(x => /en[-_]US/i.test(x.lang)) || v[0] || null;
  };
  if (ss) { choisit(); ss.onvoiceschanged = choisit; }
  return {
    ok: !!ss,
    dit(texte, lent) {
      if (!ss || !texte) return;
      ss.cancel();
      const u = new SpeechSynthesisUtterance(String(texte).replace(/_{2,}/g, "blank"));
      u.lang = voix ? voix.lang : "en-GB";
      if (voix) u.voice = voix;
      u.rate = lent ? 0.6 : 0.85;
      ss.speak(u);
    },
    stop() { if (ss) ss.cancel(); },
  };
})();
// bouton haut-parleur : un toucher = vitesse normale, le toucher suivant sur le même = lentement
let dernierDit = { t: "", quand: 0 };
function boutonVoix(texte, cls = "") {
  if (!Voix.ok || !texte) return "";
  return `<button class="parle ${cls}" data-dire="${esc(texte)}" aria-label="Écouter en anglais" title="Écouter (2e toucher : lentement)">🔊</button>`;
}
document.addEventListener("click", (ev) => {
  const b = ev.target.closest(".parle");
  if (!b) return;
  ev.stopPropagation();
  const t = b.dataset.dire;
  const lent = dernierDit.t === t && Date.now() - dernierDit.quand < 6000;
  dernierDit = { t: lent ? "" : t, quand: Date.now() };
  Voix.dit(t, lent);
});

/* ===================== questions ===================== */
function melange(t) { for (let i = t.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [t[i], t[j]] = [t[j], t[i]]; } return t; }

function tireQuestion(k) {
  const id = CATS[k].id;
  const j = J();
  // révision : une question ratée revient, au moins 3 questions plus tard
  const r = j.revoir.findIndex(x => QUESTIONS[x.i] && QUESTIONS[x.i].cat === id && j.vues - x.vue >= 3);
  if (r >= 0 && Math.random() < 0.6) {
    const idx = j.revoir.splice(r, 1)[0].i;
    sauve();
    return { q: QUESTIONS[idx], idx, revision: true };
  }
  const cle = id + ":" + j.niv;
  let p = etat.paquets[cle];
  let remelange = false;
  if (!p || !p.length) {
    let tous = QUESTIONS.map((q, i) => (q && q.cat === id && q.niv === j.niv ? i : -1)).filter(i => i >= 0);
    if (!tous.length) tous = QUESTIONS.map((q, i) => (q && q.cat === id ? i : -1)).filter(i => i >= 0);
    if (!tous.length) return { q: null };
    remelange = !!p;   // le paquet existait et a été épuisé
    p = etat.paquets[cle] = melange(tous);
  }
  const idx = p.pop();
  sauve();
  return { q: QUESTIONS[idx], idx, remelange };
}

function arrive(id) {
  const n = NOEUDS[id];
  if (n.type === "relance") {
    etat.phase = "lancer"; sauve(); majAffichage();
    Sons.relance();
    message(`Case <b>🎲 Relance</b> : ${solo() ? "rejouez" : nomJ() + " rejoue"} !`);
    return;
  }
  if (n.type === "centre") {
    if (J().segs.every(Boolean)) {
      const k = Math.floor(Math.random() * 6);
      poseQuestion(k, { finale: true });
    } else {
      choixCategorie();
    }
    return;
  }
  poseQuestion(n.cat, { medaillon: n.type === "medaillon" });
}

const voile = document.getElementById("voile");
const carte = document.getElementById("carte");
const contenu = document.getElementById("carte-contenu");
const bandeau = document.getElementById("carte-bandeau");

// couleur : rouge…orange (thèmes), noir (réglages, centre), argent (règles), victoire
// L'illustration img/theme-<couleur>.jpg s'affiche dans le bandeau si elle existe.
function ouvreCarte(couleur, titre, html) {
  carte.style.setProperty("--accent", ACCENTS[couleur] || NAVY);
  carte.style.setProperty("--teinte", TEINTES[couleur] || NAVY);
  bandeau.style.backgroundImage = `url("img/theme-${couleur}.jpg")`;
  bandeau.innerHTML = titre;
  contenu.classList.remove("repondu");
  contenu.innerHTML = html;
  contenu.scrollTop = 0;
  voile.hidden = false;
  carte.style.animation = "none"; void carte.offsetWidth; carte.style.animation = "";
  Sons.carte();
}
function fermeCarte() { voile.hidden = true; Voix.stop(); }
const titreBandeau = (icone, texte, sous) =>
  `<span class="b-icone">${esc(icone)}</span><span class="b-texte">${esc(texte)}</span>${sous ? `<span class="b-sous">${sous}</span>` : ""}`;

function choixCategorie() {
  etat.phase = "question"; majAffichage();
  ouvreCarte("noir", titreBandeau("🕰️", "Le centre"), `<div class="carte-texte">
    <p style="text-align:center">${solo() ? "Il vous manque" : esc(J().nom) + ", il te manque"} encore des tickets.<br>Choisissez le thème de la question :</p></div>
    <div class="choix">${CATS.map((c, k) => `<button data-k="${k}" style="border-left:2.4cqw solid ${teinte(k)}">${esc(c.icone)} ${esc(c.nom)}</button>`).join("")}</div>`);
  contenu.querySelectorAll(".choix button").forEach(b => b.onclick = () => poseQuestion(+b.dataset.k, {}));
}

function poseQuestion(k, opts) {
  etat.phase = "question"; majAffichage();
  const cat = CATS[k];
  const j = J();
  const { q, idx, remelange, revision } = tireQuestion(k);
  const etiquettes = [nomNiveau(q && q.niv ? q.niv : j.niv)];
  if (opts.medaillon && !j.segs[k]) etiquettes.push("🎫 ticket");
  if (opts.finale) etiquettes.push("finale");
  if (revision) etiquettes.push("🔁 révision");
  if (!solo()) etiquettes.push(esc(j.nom));
  const titre = titreBandeau(cat.icone, cat.nom, etiquettes.join(" · "));

  if (!q) {
    ouvreCarte(cat.couleur, titre, `<p class="carte-q">Pas encore de question dans ce thème.</p>
      <p class="carte-info">Ajoutez-en dans questions.js. En attendant, la case est offerte.</p>
      <div class="boutons"><button class="btn-carte">Continuer</button></div>`);
    contenu.querySelector(".btn-carte").onclick = () => resultat(true, k, opts, null);
    return;
  }

  const img = q.image ? `<img class="carte-img" src="${esc(q.image)}" alt="">` : "";
  const note = remelange ? `<p class="carte-info">Toutes les questions de ce thème et de ce niveau sont passées : on remélange le paquet.</p>` : "";
  const enonce = `<p class="carte-q">${typo(q.q)}${q.dire ? " " + boutonVoix(q.dire) : ""}</p>`;
  // après la réponse : la phrase complète en anglais (ou le mot) à écouter, puis l'explication.
  // Sans « dire » ni « phrase », la réponse elle-même est de l'anglais : on la fait écouter.
  const apres = (bon) => `${q.phrase ? `<p class="carte-phrase">${esc(q.phrase)} ${boutonVoix(q.phrase)}</p>`
      : !q.dire ? `<p class="carte-phrase">${esc(q.reponse)} ${boutonVoix(q.reponse)}</p>` : ""}
    ${q.info ? `<p class="carte-info">💡 ${typo(q.info)}</p>` : ""}
    ${bon === null ? "" : `<div class="boutons"><span class="carte-verdict ${bon ? "ok" : "ko"}">${bon ? "Right!" : "Oops…"}</span><button class="btn-carte">Continuer</button></div>`}`;

  const choix0 = choixDe(q);
  if (choix0) {
    const choix = melange(choix0.slice());
    ouvreCarte(cat.couleur, titre, `${note}${img}${enonce}
      <div class="choix${choix.every(c => c.length <= 22) ? " court" : ""}">${choix.map((c, i) => `<button data-i="${i}">${typo(c)}</button>`).join("")}</div>
      <div id="apres"></div>`);
    const boutons = [...contenu.querySelectorAll(".choix button")];
    boutons.forEach(b => b.onclick = () => {
      const bon = choix[+b.dataset.i] === String(q.reponse);
      boutons.forEach(x => {
        x.disabled = true;
        if (choix[+x.dataset.i] === String(q.reponse)) x.classList.add("juste");
      });
      if (!bon) b.classList.add("faux");
      bon ? Sons.bon() : Sons.faux();
      boutons.forEach(x => { if (!x.classList.contains("juste") && !x.classList.contains("faux")) x.hidden = true; });
      contenu.classList.add("repondu");
      const ap = document.getElementById("apres");
      ap.innerHTML = apres(bon);
      ap.querySelector(".btn-carte").onclick = () => resultat(bon, k, opts, idx);
      ap.scrollIntoView({ behavior: "smooth", block: "end" });
    });
  } else {
    ouvreCarte(cat.couleur, titre, `${note}${img}${enonce}
      <div id="apres" class="boutons"><button class="btn-carte">Voir la réponse</button></div>`);
    contenu.querySelector("#apres .btn-carte").onclick = () => {
      contenu.classList.add("repondu");
      const ap = document.getElementById("apres");
      ap.className = "";
      ap.innerHTML = `<p class="carte-rep">${typo(q.reponse)}</p>${apres(null)}
        <div class="boutons"><button class="btn-carte ok">J'avais bon</button><button class="btn-carte ko">Raté</button></div>`;
      ap.querySelector(".ok").onclick = () => { Sons.bon(); resultat(true, k, opts, idx); };
      ap.querySelector(".ko").onclick = () => { Sons.faux(); resultat(false, k, opts, idx); };
      ap.scrollIntoView({ behavior: "smooth", block: "end" });
    };
  }
}

function resultat(bon, k, opts, idx) {
  fermeCarte();
  const j = J();
  let nouveau = null;
  if (idx !== null && idx !== undefined) {
    j.vues++;
    if (!bon) {
      if (!j.revoir.some(x => x.i === idx)) j.revoir.push({ i: idx, vue: j.vues });
      if (!j.manques.includes(idx)) j.manques.push(idx);
    }
  }
  if (bon) {
    j.bonnes++;
    if (opts.finale) { return victoire(); }
    if (opts.medaillon && !j.segs[k]) { j.segs[k] = true; nouveau = k; setTimeout(Sons.bobine, 350); }
    const reste = j.segs.filter(s => !s).length;
    const rejoue = solo() ? "Rejouez." : `${nomJ()} rejoue.`;
    if (nouveau !== null) {
      message(reste ? `Ticket <b>${esc(CATS[k].nom)}</b> gagné ! Encore ${reste}. ${rejoue}`
                    : `Les 6 tickets ! ${solo() ? "Rejoignez" : nomJ() + " doit rejoindre"} l'<b>horloge centrale</b> pour la question finale.`);
    } else {
      message(j.segs.every(Boolean) ? `Bonne réponse ! Cap sur l'<b>horloge centrale</b>. ${rejoue}` : `Bonne réponse : ${solo() ? "rejouez." : nomJ() + " rejoue."}`);
    }
  } else {
    j.ratees++;
    j.tours++;
    if (solo()) {
      message(opts.finale ? "Raté ! Ressortez et revenez au centre pour une autre question finale." : `Raté. Tour n° ${j.tours} : lancez le dé.`);
    } else {
      etat.courant = (etat.courant + 1) % etat.joueurs.length;
      setTimeout(Sons.tour, 900);
      message(`Raté${opts.finale ? " (question finale)" : ""}. ${qui()}à toi de jouer !`);
      placePions();
    }
  }
  etat.phase = "lancer";
  sauve();
  majAffichage(nouveau);
}

// la liste des questions ratées d'un joueur, pour réviser après la partie
function listeARevoir(x) {
  const l = (x.manques || []).map(i => QUESTIONS[i]).filter(Boolean).slice(-10);
  if (!l.length) return "";
  return `<p class="reg-titre">À revoir${solo() ? "" : " — " + esc(x.nom)}</p><ul class="a-revoir">${l.map(q => {
    const en = q.phrase || q.dire || q.reponse;
    return `<li>${boutonVoix(en, "petit")}<span>${esc(q.phrase || (q.dire ? q.dire + " = " + q.reponse : q.reponse))}</span></li>`;
  }).join("")}</ul>`;
}

function victoire() {
  const j = J();
  etat.phase = "fin"; etat.fini = true; etat.gagnant = etat.courant; sauve();
  setTimeout(Sons.victoire, 300);
  let corps;
  if (solo()) {
    const rec = Number(localStorage.getItem(CLE_RECORD));
    const record = !rec || j.tours < rec;
    if (record) localStorage.setItem(CLE_RECORD, j.tours);
    corps = `<p style="text-align:center">Les six tickets et la question finale : <i>well done!</i></p>
      <p style="text-align:center"><b>${j.tours}</b> tour${j.tours > 1 ? "s" : ""} · ${j.bonnes} bonnes réponses · ${j.ratees} ratées</p>
      ${record ? `<p class="carte-verdict ok">Nouveau record !</p>` : `<p class="carte-info">Record : ${rec} tours</p>`}`;
  } else {
    const classement = etat.joueurs.map((x, i) => ({ ...x, i }))
      .sort((a, b) => (b.i === etat.gagnant) - (a.i === etat.gagnant) || b.segs.filter(Boolean).length - a.segs.filter(Boolean).length || b.bonnes - a.bonnes);
    corps = `<p style="text-align:center">Six tickets et la question finale : <i>well done!</i></p>
      <ol class="classement">${classement.map(x => `<li><i class="pastille" style="background:${x.couleur}"></i>${esc(x.nom)}
        <span>${x.segs.filter(Boolean).length} 🎫 · ${x.bonnes} ✓</span></li>`).join("")}</ol>`;
  }
  corps += etat.joueurs.map(listeARevoir).join("");
  majAffichage();
  message(solo() ? "Partie gagnée !" : `${qui()}a gagné la partie !`);
  ouvreCarte("victoire", titreBandeau("🏆", solo() ? "The end!" : "Victoire " + (/^[aeiouyhàâéèêëîïôöûü]/i.test(j.nom) ? "d’" : "de ") + j.nom + " !"),
    `<div class="carte-texte">${corps}</div>
    <div class="boutons"><button class="btn-carte">Nouvelle partie</button></div>`);
  contenu.querySelector(".boutons .btn-carte").onclick = () => { fermeCarte(); reglages(false); };
}

/* ===================== règles, nouvelle partie ===================== */
function regles() {
  const avant = etat.phase;
  ouvreCarte("argent", titreBandeau("📖", "Règles"), `<div class="carte-texte">
    <p>Tout le monde part de l'<b>horloge</b>, au centre. Lancez le dé, puis touchez une case éclairée : on avance exactement du nombre indiqué, sans revenir en arrière.</p>
    <p>Chaque couleur est un thème. Bonne réponse : on rejoue. Mauvaise réponse : ${solo() ? "un tour de plus au compteur" : "la main passe au joueur suivant"}.</p>
    <p>Sur une grande <b>station</b>, une bonne réponse donne le <b>ticket</b> de sa couleur. Les cases 🎲 font rejouer.</p>
    <p>Avec les 6 tickets, revenez au centre (pas besoin du compte exact) pour une question finale : ${solo() ? "c'est gagné" : "le premier qui y répond juste gagne"}.</p>
    <p>Chaque joueur a <b>son niveau</b> (facile, moyen, difficile), choisi au début de la partie. Les questions ratées <b>reviennent</b> un peu plus tard : c'est fait exprès !</p>
    <p>🔊 fait entendre l'anglais ; touchez-le une 2<sup>e</sup> fois pour l'entendre lentement.</p></div>
    <div class="boutons"><button class="btn-carte">Compris</button></div>`);
  contenu.querySelector(".boutons .btn-carte").onclick = () => { fermeCarte(); etat.phase = avant; majAffichage(); };
}

// écran de début : nombre de joueurs, prénoms et niveaux
function reglages(annulable) {
  let liste;
  try { liste = JSON.parse(localStorage.getItem(CLE_NOMS)); } catch (e) {}
  if (!Array.isArray(liste) || !liste.length) liste = [{ nom: "Joueur 1", niv: 1 }];
  liste = liste.map((p, i) => ({ nom: p.nom || "Joueur " + (i + 1), niv: [1, 2, 3].includes(p.niv) ? p.niv : 1 }));
  let n = liste.length;
  const avant = etat && etat.phase;
  if (etat) { etat.phase = "reglages"; majAffichage(); }
  const ligne = (i) => {
    const p = liste[i] || { nom: "Joueur " + (i + 1), niv: liste[0] ? liste[0].niv : 1 };
    liste[i] = p;
    return `<div class="ligne-joueur"><i class="pastille" style="background:${COULEURS_J[i]}"></i>
      <input type="text" maxlength="14" value="${esc(p.nom)}" data-i="${i}" autocomplete="off" aria-label="Prénom du joueur ${i + 1}">
      <span class="niveaux">${NIVEAUX.map(nv => `<button data-i="${i}" data-niv="${nv.n}" class="niv-${nv.n}${p.niv === nv.n ? " choisi" : ""}">${nv.nom}</button>`).join("")}</span></div>`;
  };
  ouvreCarte("noir", titreBandeau("🚇", "Nouvelle partie"), `
    <p class="reg-titre">Combien de joueurs ?</p>
    <div class="nb-joueurs">${Array.from({ length: MAX_JOUEURS }, (_, i) => `<button data-n="${i + 1}">${i + 1}</button>`).join("")}</div>
    <p class="reg-titre">Prénoms et niveaux</p>
    <div class="noms"></div>
    <div class="boutons">${annulable ? `<button class="btn-carte discret" id="reg-annule">Annuler</button>` : ""}<button class="btn-carte" id="reg-ok">Jouer</button></div>`);
  const zone = contenu.querySelector(".noms");
  const lit = () => zone.querySelectorAll("input").forEach(x => { liste[+x.dataset.i].nom = x.value.trim() || "Joueur " + (+x.dataset.i + 1); });
  const affiche = () => {
    lit();
    zone.innerHTML = Array.from({ length: n }, (_, i) => ligne(i)).join("");
    contenu.querySelectorAll(".nb-joueurs button").forEach(b => b.classList.toggle("choisi", +b.dataset.n === n));
    zone.querySelectorAll(".niveaux button").forEach(b => b.onclick = () => {
      liste[+b.dataset.i].niv = +b.dataset.niv;
      b.parentNode.querySelectorAll("button").forEach(x => x.classList.toggle("choisi", x === b));
    });
  };
  contenu.querySelectorAll(".nb-joueurs button").forEach(b => b.onclick = () => { n = +b.dataset.n; affiche(); });
  affiche();
  contenu.querySelector("#reg-ok").onclick = () => {
    lit();
    const choisis = liste.slice(0, n);
    try { localStorage.setItem(CLE_NOMS, JSON.stringify(choisis)); } catch (e) {}
    demarre(nouvelEtat(choisis));
    message(solo() ? "Nouvelle partie. Lancez le dé !" : `Nouvelle partie à ${n}. ${qui()}à toi de commencer !`);
  };
  if (annulable) contenu.querySelector("#reg-annule").onclick = () => { fermeCarte(); etat.phase = avant === "reglages" ? "lancer" : avant; majAffichage(); };
}

function nouvellePartie() {
  const enCours = etat && !etat.fini && etat.joueurs.some(x => x.bonnes || x.ratees);
  if (enCours && !confirm("Abandonner la partie en cours et en commencer une nouvelle ?")) return;
  reglages(true);
}

function demarre(e) {
  etat = e;
  chemins = {}; effaceCibles(); fermeCarte();
  creePions(); placePions(); afficheDe(etat.de); sauve(); majAffichage();
}

// « Prénom : » coloré, ou rien en solo
function nomJ() { return `<b class="nom-j" style="--c:${J().couleur}">${esc(J().nom)}</b>`; }
function qui() { return solo() ? "" : nomJ() + ", "; }

// texte affiché sur les cartes : échappé + espaces insécables de la typographie française + blancs « ___ »
function typo(s) {
  return esc(s).replace(/« /g, "«&nbsp;").replace(/ ([»?!:;])/g, "&nbsp;$1")
    .replace(/_{2,}/g, '<span class="trou"></span>');
}
function esc(s) { return String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }

/* ===================== démarrage ===================== */
dessinePlateau();
dessineJauge();
verifieQuestions();
const sauvee = charge();
if (sauvee) {
  demarre(sauvee);
  if (etat.phase === "fin") message("Partie terminée. Touchez « Nouvelle partie » pour rejouer.");
  else if (etat.joueurs.some(x => x.bonnes || x.ratees)) message(`Partie reprise. ${qui()}${solo() ? "Lancez" : "lance"} le dé.`);
} else {
  demarre(nouvelEtat());
  reglages(false);
}

document.getElementById("btn-de").onclick = lance;
document.getElementById("btn-regles").onclick = regles;
const btnSon = document.getElementById("btn-son");
const majSon = () => { const on = !window.Sons || Sons.actif(); btnSon.textContent = on ? "🔔" : "🔕"; btnSon.title = on ? "Couper les bruitages" : "Remettre les bruitages"; btnSon.setAttribute("aria-label", btnSon.title); };
btnSon.onclick = () => { if (window.Sons) Sons.bascule(); majSon(); };
majSon();
document.getElementById("btn-nouvelle").onclick = nouvellePartie;
document.addEventListener("keydown", (e) => {
  if ((e.key === " " || e.key === "Enter") && etat.phase === "lancer" && voile.hidden) { e.preventDefault(); lance(); }
});
})();
