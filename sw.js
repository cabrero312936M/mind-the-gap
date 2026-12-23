// Mode hors ligne : ne s'active qu'en HTTPS (GitHub Pages) ou sur localhost.
// Réseau d'abord (mises à jour), cache en secours sans connexion. Changer VERSION à chaque mise en ligne.
const VERSION = "mind-the-gap-v3";
const CARTES = ["rouge", "bleu", "jaune", "vert", "violet", "orange", "noir", "argent", "victoire"].map(c => `img/theme-${c}.jpg`).concat(["img/plateau-fond.jpg"]);
const QUESTIONS = ["voyage", "resto", "maison", "travail", "sante", "loisirs"].flatMap(t => [1, 2, 3].map(n => `questions/${t}-${n}.js`));
const CORE = [...QUESTIONS, "./", "index.html", "style.css", "game.js", "questions.js", "sons.js", "manifest.webmanifest",
  "icones/drapeau-180.png", "icones/drapeau-192.png", "icones/drapeau-512.png", ...CARTES];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(VERSION).then(c => Promise.allSettled(CORE.map(u => c.add(u)))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith("mind-the-gap-") && k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  e.respondWith(
    fetch(e.request)
      .then(res => { if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); } return res; })
      // ignoreSearch : index.html charge les fichiers avec ?t=… (anti-cache)
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
