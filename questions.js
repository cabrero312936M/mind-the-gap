/* =====================================================================
   MIND THE GAP — LES THÈMES ET LE FORMAT DES QUESTIONS
   =====================================================================
   Les questions sont rangées dans le dossier questions/ : un fichier par
   thème et par niveau (voyage-1.js = Voyage, facile ; voyage-3.js =
   Voyage, difficile…). La liste des fichiers chargés est dans index.html.

   1) LES 6 THÈMES
      L'ordre compte : 1er = grande station du haut du plateau, puis dans le
      sens des aiguilles d'une montre. « nom » et « icone » sont libres ;
      garde les 6 couleurs et ne change pas un « id » utilisé par des questions.

   2) LES QUESTIONS — dans chaque fichier :
        ajoute("voyage", 1, [
          { q: "…", reponse: "…", faux: ["…", "…", "…"], info: "…", dire: "…", phrase: "…" },
        ]);
        q       : la question, en français (obligatoire). « ___ » = un blanc.
        reponse : la bonne réponse (obligatoire)
        faux    : les mauvaises réponses proposées (QCM). Sans « faux »,
                  on retourne la carte et on se juge soi-même.
        info    : l'explication affichée après la réponse (traduction, règle, piège)
        dire    : l'anglais à écouter AVANT de répondre (le mot de la question).
        phrase  : la phrase anglaise complète, montrée et lue APRÈS la réponse.
        Sans « dire » ni « phrase », la réponse est de l'anglais : c'est elle
        qu'on fait écouter après coup.

   Pièges : une virgule entre deux questions ; dans les textes français,
   utiliser « » et ’ plutôt que des guillemets droits ".
   ===================================================================== */

window.CATEGORIES = [
  { id: "voyage",   nom: "Voyage",       couleur: "rouge",  icone: "✈️" },
  { id: "resto",    nom: "Resto & courses", couleur: "bleu", icone: "🍽️" },
  { id: "maison",   nom: "Maison & famille", couleur: "jaune", icone: "🏠" },
  { id: "travail",  nom: "Travail",      couleur: "vert",   icone: "💼" },
  { id: "sante",    nom: "Santé & corps", couleur: "violet", icone: "🩺" },
  { id: "loisirs",  nom: "Loisirs & météo", couleur: "orange", icone: "⛅" },
];

window.QUESTIONS = [];
window.ajoute = function (cat, niv, liste) {
  liste.forEach(q => window.QUESTIONS.push(Object.assign({ cat, niv }, q)));
};
