import React, { useMemo, useState } from "react";

/* =========================================================================
   COMPAGNON D'ATELIER
   Architecture en 3 couches, séparées volontairement :

   1. DONNÉES : la base matières « d'usine ». Deux façons de la changer :
      éditer un objet du tableau ici (dans le code), ou utiliser l'onglet
      « Matériaux » de l'app, qui stocke une copie modifiée dans le
      navigateur (localStorage) sans toucher à ce fichier.
   2. CALCULS : les formules d'usinage en fonctions pures, sans UI.
      Elles sont courtes, vérifiables, réutilisables.
   3. UI      : saisie et affichage. Aucune formule ici, elle appelle la couche 2.

   Intérêt de la séparation : ajouter une matière ne risque pas de casser
   un calcul, et corriger une formule ne touche aucune donnée.

   Avertissement assumé : les valeurs matières sont des ORDRES DE GRANDEUR
   issus des consensus des catalogues d'outilleurs. Le catalogue du
   fabricant de l'outil utilisé prime toujours sur cette app.
   ========================================================================= */

/* =========================================================================
   1. DONNÉES : base matières
   ========================================================================= */

type Plage = [number, number]; // [min, max]

interface Matiere {
  id: string;
  nom: string;
  famille: string;
  // Vitesse de coupe en m/min selon la classe d'outil
  vcHSS: Plage;
  vcCarbure: Plage;
  vcRevetu: Plage;
  // Avance par dent en fraisage (mm), donnée pour une fraise Ø10.
  // L'app l'ajuste selon le diamètre réel (voir couche CALCULS).
  fz: Plage;
  // Avance en tournage (mm/tour)
  fTour: Plage;
  // Perçage : fn = coef x Ø. Le stocker par coefficient est plus juste
  // qu'une valeur fixe, car l'avance de perçage croît avec le diamètre.
  fnCoef: Plage;
  // Pression spécifique de coupe kc (N/mm²) : estimation à ±30 %,
  // utilisée pour la puissance. Dépend de l'épaisseur du copeau en réalité.
  kc: number;
  refroidissement: string;
  notes: string[];
}

const MATIERES: Matiere[] = [
  {
    id: "alu",
    nom: "Aluminium (séries 5000/6000)",
    famille: "Non-ferreux",
    vcHSS: [100, 300],
    vcCarbure: [300, 800],
    vcRevetu: [400, 1000],
    fz: [0.05, 0.3],
    fTour: [0.1, 0.5],
    fnCoef: [0.03, 0.06],
    kc: 700,
    refroidissement: "Arrosage léger ou soufflage : évacuation des copeaux avant tout",
    notes: [
      "Risque principal : le copeau colle au taillant (collage). Géométries à grand angle de coupe, 2 ou 3 dents pour l'évacuation.",
      "Grande vitesse atteignable : le facteur limitant sera souvent le régime broche, pas l'outil.",
    ],
  },
  {
    id: "alu-si",
    nom: "Aluminium-silicium (alliages coulés, Si élevé)",
    famille: "Non-ferreux",
    vcHSS: [50, 150],
    vcCarbure: [150, 400],
    vcRevetu: [200, 500],
    fz: [0.05, 0.2],
    fTour: [0.1, 0.4],
    fnCoef: [0.025, 0.05],
    kc: 900,
    refroidissement: "Arrosage ou brume d'huile",
    notes: [
      "Très abrasif à cause des particules de silicium : le carbure revêtu ou le PCD s'imposent en série.",
    ],
  },
  {
    id: "laiton",
    nom: "Laiton / bronze",
    famille: "Non-ferreux",
    vcHSS: [60, 150],
    vcCarbure: [150, 350],
    vcRevetu: [200, 400],
    fz: [0.05, 0.25],
    fTour: [0.1, 0.4],
    fnCoef: [0.02, 0.05],
    kc: 800,
    refroidissement: "À sec ou brume d'huile",
    notes: [
      "Attention au laiton automatique court : copeau cassant mais risque de pastillage (copeau en petits cubes qui rayer la pièce).",
    ],
  },
  {
    id: "acier-doux",
    nom: "Acier doux (S235, C20, E24, ~120 HB)",
    famille: "Aciers",
    vcHSS: [20, 35],
    vcCarbure: [100, 200],
    vcRevetu: [150, 300],
    fz: [0.06, 0.2],
    fTour: [0.15, 0.5],
    fnCoef: [0.015, 0.03],
    kc: 1900,
    refroidissement: "Arrosage, ou à sec en passe légère",
    notes: [
      "Copeau long : privilégier les géométries brise-copeaux et les avances franches plutôt que trop faibles.",
    ],
  },
  {
    id: "acier-midur",
    nom: "Acier mi-dur (C45, 42CrMo4, ~250-320 HB)",
    famille: "Aciers",
    vcHSS: [12, 25],
    vcCarbure: [90, 180],
    vcRevetu: [120, 250],
    fz: [0.05, 0.18],
    fTour: [0.15, 0.45],
    fnCoef: [0.012, 0.025],
    kc: 2200,
    refroidissement: "Arrosage recommandé",
    notes: [
      "La matière de référence des ateliers : les plages ci-dessus couvrent bien le carbure revêtu standard.",
    ],
  },
  {
    id: "acier-trempe",
    nom: "Acier trempé dur (> 45 HRC)",
    famille: "Aciers",
    vcHSS: [3, 8],
    vcCarbure: [40, 80],
    vcRevetu: [60, 120],
    fz: [0.02, 0.08],
    fTour: [0.05, 0.25],
    fnCoef: [0.005, 0.015],
    kc: 3200,
    refroidissement: "À sec avec soufflage d'air (chaleur dans le copeau)",
    notes: [
      "HSS quasi inutilisable ici. Carbure à grain fin, fraises à bout hémisphérique en contournage, passes légères.",
      "Perçage fortement déconseillé au-delà de quelques mm dans cette dureté.",
    ],
  },
  {
    id: "inox-aust",
    nom: "Inox austénitique (304, 316)",
    famille: "Inox",
    vcHSS: [8, 15],
    vcCarbure: [60, 120],
    vcRevetu: [90, 160],
    fz: [0.04, 0.15],
    fTour: [0.1, 0.35],
    fnCoef: [0.01, 0.02],
    kc: 2400,
    refroidissement: "Lubrification généreuse, haute pression si possible",
    notes: [
      "Matière work-hardenante (s'écrouit) : ne jamais laisser l'outil frotter sans couper, garder une avance franche et constante.",
      "Éviter les reprises trop légères en ébauche : elles écrouissent la surface et tuent l'outil suivant.",
    ],
  },
  {
    id: "inox-duplex",
    nom: "Inox duplex (UR47N, 2205)",
    famille: "Inox",
    vcHSS: [6, 12],
    vcCarbure: [50, 100],
    vcRevetu: [70, 120],
    fz: [0.04, 0.12],
    fTour: [0.1, 0.3],
    fnCoef: [0.008, 0.018],
    kc: 2600,
    refroidissement: "Arrosage abondant",
    notes: [
      "Plus dur et plus work-hardenant que l'austénitique : avances modérées, toolpath continu, rigueur maximale.",
    ],
  },
  {
    id: "fonte-grise",
    nom: "Fonte grise (GG20 à GG25)",
    famille: "Fontes",
    vcHSS: [15, 30],
    vcCarbure: [150, 300],
    vcRevetu: [200, 400],
    fz: [0.06, 0.25],
    fTour: [0.15, 0.5],
    fnCoef: [0.02, 0.04],
    kc: 1300,
    refroidissement: "À sec possible, soufflage pour l'évacuation",
    notes: [
      "Copeau pulvérulent : le principal ennui est la poussière de graphite, pas la chaleur.",
    ],
  },
  {
    id: "fonte-ductile",
    nom: "Fonte ductile / malléable",
    famille: "Fontes",
    vcHSS: [12, 25],
    vcCarbure: [120, 250],
    vcRevetu: [150, 300],
    fz: [0.05, 0.2],
    fTour: [0.15, 0.4],
    fnCoef: [0.018, 0.03],
    kc: 1500,
    refroidissement: "Arrosage ou à sec",
    notes: ["Plus tenace que la fonte grise : se rapproche d'un acier mi-dur."],
  },
  {
    id: "titane",
    nom: "Titane (Ti-6Al-4V)",
    famille: "Difficiles",
    vcHSS: [8, 15],
    vcCarbure: [30, 60],
    vcRevetu: [40, 80],
    fz: [0.03, 0.12],
    fTour: [0.08, 0.3],
    fnCoef: [0.01, 0.02],
    kc: 2100,
    refroidissement: "Arrosage massif, à grande vitesse d'arrivée sur le taillant",
    notes: [
      "Conductivité thermique très faible : la chaleur part dans l'outil, pas dans le copeau. Jamais d'usinage à sec en série.",
      "Copeaux fins de titane = risque d'inflammation : évacuation rigoureuse.",
    ],
  },
  {
    id: "inconel",
    nom: "Superalliage (Inconel 718)",
    famille: "Difficiles",
    vcHSS: [4, 10],
    vcCarbure: [20, 40],
    vcRevetu: [25, 50],
    fz: [0.03, 0.08],
    fTour: [0.08, 0.25],
    fnCoef: [0.008, 0.015],
    kc: 2900,
    refroidissement: "Arrosage sous pression, rigide sur toutes les passes",
    notes: [
      "Work-hardenant + durcissement par coupe : passes constantes, jamais de reprise légère, outil toujours en travail.",
    ],
  },
  {
    id: "plastique",
    nom: "Plastiques / PMMA",
    famille: "Divers",
    vcHSS: [80, 200],
    vcCarbure: [200, 500],
    vcRevetu: [200, 500],
    fz: [0.05, 0.3],
    fTour: [0.1, 0.5],
    fnCoef: [0.03, 0.06],
    kc: 300,
    refroidissement: "À sec, soufflage d'air",
    notes: [
      "Le risque est thermique (ramollissement, collage) : avances franches, arêtes vives, éviter le frottement.",
    ],
  },
];

// Familles dans l'ordre d'affichage (pour grouper le menu déroulant)
const FAMILLES = ["Aciers", "Inox", "Fontes", "Non-ferreux", "Difficiles", "Divers"];

/* =========================================================================
   2. CALCULS : formules d'usinage, fonctions pures
   ========================================================================= */

// Rendement moteur + transmission : la puissance mécanique utile est ~80 %
// de la puissance affichée de la machine. Approximation standard.
const RENDEMENT_MACHINE = 0.8;

// Position dans une plage : t = 0 donne le min, t = 1 le max
const lerp = (r: Plage, t: number): number => r[0] + (r[1] - r[0]) * t;

// n (tr/min) = Vc x 1000 / (pi x D)  |  Vc en m/min, D en mm
const rpmFromVc = (vc: number, d: number): number =>
  d > 0 ? (vc * 1000) / (Math.PI * d) : 0;

// Formule inverse : Vc réellement obtenu à un régime donné
const vcFromRpm = (n: number, d: number): number =>
  (Math.PI * d * n) / 1000;

// Ajustement de l'avance par dent selon le diamètre de fraise :
// les tables fz sont données pour Ø10, et fz croît environ avec
// la racine du diamètre (approximation issue des tables constructeurs)
const fzSelonDiametre = (fzRef: number, d: number): number =>
  fzRef * Math.sqrt(Math.max(d, 1) / 10);

// Puissance de coupe Pc (kW) = Q (cm³/min) x kc (N/mm²) / 60000
// Le facteur 60000 convertit N x mm/min en kW.
const puissanceCoupe = (q: number, kc: number, facteur: number): number =>
  (q * kc * facteur) / 60000;

// Couple de coupe (N·m) = 9550 x Pc (kW) / n (tr/min)
const coupleCoupe = (pc: number, n: number): number =>
  n > 0 ? (9550 * pc) / n : 0;

// Affichage : point décimal français
const fmt = (v: number, dec = 0): string =>
  Number.isFinite(v) ? v.toFixed(dec).replace(".", ",") : "…";

/* =========================================================================
   3. UI
   ========================================================================= */

type Op = "fraisage" | "tournage" | "perçage";
type ClasseOutil = "HSS" | "carbure" | "revetu";

const CLASSES: { id: ClasseOutil; nom: string; desc: string }[] = [
  { id: "HSS", nom: "HSS", desc: "acier rapide, atelier général" },
  { id: "carbure", nom: "Carbure brut", desc: "sans revêtement" },
  { id: "revetu", nom: "Carbure revêtu", desc: "PVD/CVD, le standard CNC" },
];

const PRESETS = [
  { nom: "Ébauche", tVc: 0.35, tAv: 0.8, desc: "Vc prudente, avance franche" },
  { nom: "Polyvalent", tVc: 0.55, tAv: 0.5, desc: "point milieu" },
  { nom: "Finition", tVc: 0.85, tAv: 0.2, desc: "Vc haute, avance douce" },
];

// Petit champ numérique réutilisable
function Champ(props: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  pas?: string;
  min?: number;
  unite?: string;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-slate-400">
        {props.label}
        {props.unite ? <span className="text-slate-500"> ({props.unite})</span> : null}
      </span>
      <input
        type="number"
        value={Number.isFinite(props.value) ? props.value : 0}
        min={props.min}
        step={props.pas}
        onChange={(e) => props.onChange(parseFloat(e.target.value))}
        className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-slate-100 outline-none focus:border-amber-400"
      />
    </label>
  );
}

// Statistique mise en avant dans le panneau résultat
function Stat(props: { label: string; valeur: string; unite: string; grand?: boolean }) {
  return (
    <div className="rounded-xl border border-slate-700/60 bg-slate-800/60 p-3">
      <div className="text-[11px] uppercase tracking-wide text-slate-400">
        {props.label}
      </div>
      <div
        className={
          props.grand
            ? "text-2xl font-bold text-amber-300"
            : "text-lg font-semibold text-slate-100"
        }
      >
        {props.valeur}
        <span className="ml-1 text-xs font-normal text-slate-400">{props.unite}</span>
      </div>
    </div>
  );
}

/* =========================================================================
   AIDE-MÉMOIRE : formules, unités et pièges classiques
   ========================================================================= */

// Carte de section réutilisable
function Carte(props: { titre: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
      <h2 className="mb-3 text-sm font-semibold text-amber-300">{props.titre}</h2>
      {props.children}
    </section>
  );
}

// Boîte formule : l'expression en grand, sa lecture dessous
function Formule(props: { expr: string; lecture?: string }) {
  return (
    <div className="mb-2 rounded-xl border border-slate-700/60 bg-slate-800/60 p-3">
      <div className="font-mono text-sm text-slate-100 sm:text-base">{props.expr}</div>
      {props.lecture ? (
        <div className="mt-1 text-xs text-slate-400">{props.lecture}</div>
      ) : null}
    </div>
  );
}

// Glossaire : symbole, nom, unité
const SYMBOLES: [string, string, string][] = [
  ["Vc", "vitesse de coupe (à la périphérie engagée)", "m/min"],
  ["n", "régime de rotation", "tr/min"],
  ["D", "diamètre (outil en fraisage/perçage, brut en tournage)", "mm"],
  ["z", "nombre de dents ou arêtes", "-"],
  ["fz", "avance par dent (fraisage)", "mm/dent"],
  ["f", "avance par tour (tournage)", "mm/tr"],
  ["fn", "avance par tour (perçage)", "mm/tr"],
  ["Vf", "vitesse d'avance (broche/chariot)", "mm/min"],
  ["ap", "profondeur de passe (axiale en fraisage)", "mm"],
  ["ae", "engagement radial (largeur de passe en fraisage)", "mm"],
  ["Q", "volume de matière enlevé", "cm³/min"],
  ["Pc", "puissance de coupe nécessaire", "kW"],
  ["M", "couple de coupe", "N·m"],
  ["kc", "pression spécifique de coupe", "N/mm²"],
  ["η", "rendement machine (moteur + transmission)", "~0,8"],
];

const PIEGES: { titre: string; texte: string }[] = [
  {
    titre: "Unités : la source d'erreur n°1",
    texte:
      "Tout est en mm et m/min. Le facteur 60000 de la formule de puissance vient de la conversion N x mm/min vers kW. Un diamètre en cm ou une avance en m/min fausse tout le reste.",
  },
  {
    titre: "Chip thinning (amincissement du copeau)",
    texte:
      "Si l'engagement radial ae est inférieur à la moitié du Ø de fraise, l'épaisseur réelle du copeau est inférieure à fz. L'outil travaille moins qu'il n'y paraît : on peut monter l'avance de 10 à 30 % pour compenser.",
  },
  {
    titre: "Vc en tournage : sur le Ø brut",
    texte:
      "La Vc se calcule au diamètre non encore usiné, et elle change si le Ø varie le long du profil. En G96 la CNC ajuste n en permanence pour garder Vc constante ; en G97 le régime est fixe et la Vc dérive avec le Ø.",
  },
  {
    titre: "kc n'est pas une constante",
    texte:
      "La pression spécifique monte quand le copeau devient fin (loi de Kienzle : kc = kc1 x h^-mc). Une passe de finition à faible épaisseur sollicite l'arête plus fort par mm² qu'une ébauche.",
  },
  {
    titre: "Garder de la marge de puissance",
    texte:
      "Viser 80 % de charge maximum : la charge réelle oscille (variations de matière, copeau variable, reprise de passe). Une broche à 100 % en permanence chauffe et perd en précision.",
  },
  {
    titre: "HSS contre carbure",
    texte:
      "Sur acier, une Vc HSS vaut environ 1/5 à 1/10 de la Vc carbure revêtu. Ne jamais reporter un réglage carbure sur un outil HSS, et inversement.",
  },
];

function AideFormules() {
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Carte titre="Symboles et unités">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-slate-700 text-left text-slate-400">
              <th className="py-1.5 pr-2 font-medium">Symbole</th>
              <th className="py-1.5 pr-2 font-medium">Nom</th>
              <th className="py-1.5 font-medium">Unité</th>
            </tr>
          </thead>
          <tbody>
            {SYMBOLES.map(([s, nom, u]) => (
              <tr key={s} className="border-b border-slate-800">
                <td className="py-1.5 pr-2 font-mono text-amber-300">{s}</td>
                <td className="py-1.5 pr-2 text-slate-300">{nom}</td>
                <td className="py-1.5 text-slate-400">{u}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Carte>

      <Carte titre="Les deux formules clés (toutes opérations)">
        <Formule
          expr="n = Vc x 1000 / (π x D)"
          lecture="Quel régime donner la broche pour atteindre Vc au diamètre D."
        />
        <Formule
          expr="Raccourci mental : n ≈ 318 x Vc / D"
          lecture="Car 1000 / π ≈ 318,3. Exemple : Vc 200, D 50 → n ≈ 318 x 200 / 50 ≈ 1270 tr/min."
        />
        <Formule
          expr="Vc = π x D x n / 1000"
          lecture="Formule inverse : vérifier la Vc réelle d'un programme existant."
        />
      </Carte>

      <Carte titre="Fraisage">
        <Formule expr="Vf = n x z x fz" lecture="Vitesse d'avance : régime x dents x avance par dent." />
        <Formule
          expr="fz = Vf / (n x z)"
          lecture="Inverse : déchiffrer l'avance par dent d'un programme ou d'une fiche."
        />
        <Formule
          expr="Q = ap x ae x Vf / 1000"
          lecture="Volume enlevé en cm³/min (dimensions en mm, Vf en mm/min)."
        />
        <Formule expr="t = L / Vf" lecture="Temps de passe en minutes pour une longueur L en mm." />
      </Carte>

      <Carte titre="Tournage">
        <Formule expr="Vf = f x n" lecture="Vitesse d'avance du chariot." />
        <Formule
          expr="ap = (D brut - D fini) / 2"
          lecture="Profondeur d'un chariotage : la passe enlève du rayon, pas du diamètre."
        />
        <Formule expr="Q = ap x f x Vc" lecture="Volume enlevé en cm³/min." />
      </Carte>

      <Carte titre="Perçage">
        <Formule expr="Vf = fn x n" lecture="Avance en mm/min depuis l'avance par tour." />
        <Formule
          expr="fn ≈ 0,02 x Ø (acier)"
          lecture="Ordre de grandeur HSS : 0,03 à 0,06 x Ø en aluminium. Un foret carbure tolère 1,5 à 2 fois plus."
        />
        <Formule
          expr="Q = (π x D² / 4) x Vf / 1000"
          lecture="Volume foré, basé sur la section du trou."
        />
      </Carte>

      <Carte titre="Puissance et couple">
        <Formule
          expr="Pc = Q x kc / 60000"
          lecture="Puissance de coupe en kW. Le 60000 convertit N x mm/min en kW."
        />
        <Formule
          expr="P machine = Pc / η  (η ≈ 0,8)"
          lecture="Puissance à prélever sur la broche, rendement déduit."
        />
        <Formule
          expr="M = 9550 x Pc / n"
          lecture="Couple de coupe en N·m au régime n."
        />
        <div className="mt-3 rounded-xl border border-slate-700/60 bg-slate-800/60 p-3 text-xs text-slate-400">
          <b className="text-slate-300">kc, ordres de grandeur (N/mm²) :</b>{" "}
          aluminium ~700, fonte ~1300 à 1500, acier ~1900 à 2200, inox ~2400 à
          2600, titane ~2100, superalliages ~2900.
        </div>
      </Carte>

      <Carte titre="Pièges classiques">
        <div className="space-y-2">
          {PIEGES.map((p) => (
            <div key={p.titre} className="rounded-xl border border-slate-700/60 bg-slate-800/60 p-3">
              <div className="text-xs font-semibold text-slate-200">{p.titre}</div>
              <div className="mt-1 text-xs leading-relaxed text-slate-400">{p.texte}</div>
            </div>
          ))}
        </div>
      </Carte>

      <Carte titre="Conversions utiles">
        <div className="grid gap-2 text-xs text-slate-300 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-700/60 bg-slate-800/60 p-3">
            1 kW = 1,36 ch &nbsp;/&nbsp; 1 ch = 0,736 kW
          </div>
          <div className="rounded-xl border border-slate-700/60 bg-slate-800/60 p-3">
            Vc : 1 m/min = 3,28 ft/min (catalogues américains)
          </div>
          <div className="rounded-xl border border-slate-700/60 bg-slate-800/60 p-3">
            1 pouce = 25,4 mm
          </div>
          <div className="rounded-xl border border-slate-700/60 bg-slate-800/60 p-3">
            Catalogue en unités US : n = Vc(ft/min) x 12 / (π x D(pouces))
          </div>
        </div>
      </Carte>

      <Carte titre="Exemple complet (fraisage)">
        <div className="space-y-2 text-xs leading-relaxed text-slate-300">
          <p>
            Fraise carbure revêtu Ø10, 4 dents, acier doux. Vc visée 230 m/min,
            fz 0,13 mm/dent, ap 2 mm, ae 5 mm.
          </p>
          <div className="font-mono text-slate-100">
            n = 230 x 1000 / (π x 10) ≈ 7320 tr/min
          </div>
          <div className="font-mono text-slate-100">Vf = 7320 x 4 x 0,13 ≈ 3800 mm/min</div>
          <div className="font-mono text-slate-100">Q = 2 x 5 x 3800 / 1000 = 38 cm³/min</div>
          <div className="font-mono text-slate-100">Pc = 38 x 1900 / 60000 ≈ 1,2 kW</div>
          <div className="font-mono text-slate-100">P machine = 1,2 / 0,8 ≈ 1,5 kW</div>
          <div className="font-mono text-slate-100">M = 9550 x 1,2 / 7320 ≈ 1,6 N·m</div>
        </div>
      </Carte>
    </div>
  );
}

/* =========================================================================
   FILETS ISO : avant-trous et conditions de taraudage
   ========================================================================= */

// Un filet : [désignation, pas (mm), foret (mm), Ø nominal (mm)]
// Le foret donné est celui du taraudage par COUPE, en mm.
type Filet = [string, number, number, number];

// Familles de filets : la clé sert d'identifiant au menu déroulant.
// formable : le taraudage par déformation (roulage) est-il pertinent ?
const FAMILLES_FILETS: Record<
  string,
  { nom: string; formable: boolean; note: string; liste: Filet[] }
> = {
  "iso-std": {
    nom: "ISO métrique - pas standard",
    formable: true,
    note: "Le filetage courant en atelier (M...). Profil 60°, pas gros. Règle de perçage : foret = D - pas, arrondie aux forets du commerce.",
    liste: [
      ["M1.6", 0.35, 1.25, 1.6],
      ["M2", 0.4, 1.6, 2],
      ["M2.5", 0.45, 2.05, 2.5],
      ["M3", 0.5, 2.5, 3],
      ["M4", 0.7, 3.3, 4],
      ["M5", 0.8, 4.2, 5],
      ["M6", 1.0, 5.0, 6],
      ["M8", 1.25, 6.8, 8],
      ["M10", 1.5, 8.5, 10],
      ["M12", 1.75, 10.2, 12],
      ["M14", 2.0, 12.0, 14],
      ["M16", 2.0, 14.0, 16],
      ["M18", 2.5, 15.5, 18],
      ["M20", 2.5, 17.5, 20],
      ["M22", 2.5, 19.5, 22],
      ["M24", 3.0, 21.0, 24],
      ["M27", 3.0, 24.0, 27],
      ["M30", 3.5, 26.5, 30],
      ["M33", 3.5, 29.5, 33],
      ["M36", 4.0, 32.0, 36],
      ["M39", 4.0, 35.0, 39],
      ["M42", 4.5, 37.5, 42],
      ["M48", 5.0, 43.0, 48],
    ],
  },
  "iso-fin": {
    nom: "ISO métrique - pas fin",
    formable: true,
    note: "Mêmes diamètres que le pas standard, mais pas plus fin : meilleur en résistance à l'arrachement et anti-dévissage. Repère MF (ex : M12 x 1,5).",
    liste: [
      ["M6 x 0,75", 0.75, 5.2, 6],
      ["M8 x 1", 1.0, 7.0, 8],
      ["M10 x 1,25", 1.25, 8.8, 10],
      ["M10 x 1", 1.0, 9.0, 10],
      ["M12 x 1,5", 1.5, 10.5, 12],
      ["M12 x 1,25", 1.25, 10.8, 12],
      ["M12 x 1", 1.0, 11.0, 12],
      ["M14 x 1,5", 1.5, 12.5, 14],
      ["M16 x 1,5", 1.5, 14.5, 16],
      ["M16 x 1", 1.0, 15.0, 16],
      ["M20 x 1,5", 1.5, 18.5, 20],
      ["M20 x 1", 1.0, 19.0, 20],
      ["M24 x 2", 2.0, 22.0, 24],
      ["M24 x 1,5", 1.5, 22.5, 24],
      ["M30 x 2", 2.0, 28.0, 30],
      ["M30 x 1,5", 1.5, 28.5, 30],
      ["M36 x 2", 2.0, 34.0, 36],
      ["M36 x 1,5", 1.5, 34.5, 36],
    ],
  },
  unc: {
    nom: "UNC (pouces, pas gros)",
    formable: true,
    note: "Filets américains à profil 60°. Désignation : Ø en pouces (ou n°) - nombre de filets par pouce (ex : 1/4-20 = Ø 6,35 mm, 20 tpi). Perçages donnés en forets métriques, arrondis au standard : les petites tailles ont un engagement légèrement plus faible.",
    liste: [
      ["#4-40", 0.64, 2.3, 2.84],
      ["#6-32", 0.79, 2.8, 3.51],
      ["#8-32", 0.79, 3.5, 4.17],
      ["#10-24", 1.06, 3.8, 4.83],
      ["1/4-20", 1.27, 5.1, 6.35],
      ["5/16-18", 1.41, 6.5, 7.94],
      ["3/8-16", 1.59, 8.0, 9.53],
      ["7/16-14", 1.81, 9.3, 11.11],
      ["1/2-13", 1.95, 10.8, 12.7],
      ["5/8-11", 2.31, 13.5, 15.88],
      ["3/4-10", 2.54, 16.5, 19.05],
      ["7/8-9", 2.82, 19.5, 22.23],
      ["1-8", 3.18, 22.2, 25.4],
    ],
  },
  unf: {
    nom: "UNF (pouces, pas fin)",
    formable: true,
    note: "Version pas fin de l'UNC, même profil 60°. À privilégier quand l'auto-dévissage est un risque (vibrations). Ex : 1/4-28.",
    liste: [
      ["#4-48", 0.53, 2.35, 2.84],
      ["#6-40", 0.64, 2.9, 3.51],
      ["#8-36", 0.71, 3.5, 4.17],
      ["#10-32", 0.79, 4.05, 4.83],
      ["1/4-28", 0.91, 5.5, 6.35],
      ["5/16-24", 1.06, 6.9, 7.94],
      ["3/8-24", 1.06, 8.5, 9.53],
      ["7/16-20", 1.27, 9.9, 11.11],
      ["1/2-20", 1.27, 11.5, 12.7],
      ["5/8-18", 1.41, 14.5, 15.88],
      ["3/4-16", 1.59, 17.5, 19.05],
      ["7/8-14", 1.81, 20.5, 22.23],
      ["1-12", 2.12, 23.3, 25.4],
    ],
  },
  gaz: {
    nom: "G / BSP (gaz cylindrique)",
    formable: false,
    note: "Profil Whitworth 55°, cylindrique, dénomination en pouces du tuyau. L'étanchéité se fait par joint de face ou torique, jamais sur les filets. Taraudage par coupe uniquement : percer au diamètre affiché ci-dessous.",
    liste: [
      ["G1/16", 0.91, 6.9, 7.72],
      ["G1/8", 0.91, 8.8, 9.73],
      ["G1/4", 1.34, 11.8, 13.16],
      ["G3/8", 1.34, 15.25, 16.66],
      ["G1/2", 1.81, 19.0, 20.96],
      ["G5/8", 1.81, 21.0, 22.91],
      ["G3/4", 1.81, 24.5, 26.44],
      ["G1", 2.31, 30.5, 33.25],
    ],
  },
  npt: {
    nom: "NPT (gaz conique US)",
    formable: false,
    note: "Profil 60° conique (pente 1:16), standard américain ANSI B1.20.1. L'étanchéité se fait sur le cône lui-même : chanfrein propre, serrage maîtrisé, souvent avec scellant. Taraud conique obligatoire, jamais un taraud droit.",
    liste: [
      ["NPT 1/8", 0.94, 8.8, 10.3],
      ["NPT 1/4", 1.41, 11.5, 13.7],
      ["NPT 3/8", 1.41, 15.0, 17.1],
      ["NPT 1/2", 1.81, 18.9, 21.3],
      ["NPT 3/4", 1.81, 24.3, 26.7],
      ["NPT 1", 2.21, 30.5, 33.4],
    ],
  },
};

// Vc de taraudage (tarauds HSS, à la machine) : bien plus basses que le perçage,
// car le taraud coupe ET frotte sur ses filets de guidage
const VC_TARAUD: Record<string, { nom: string; plage: Plage }> = {
  acier: { nom: "Acier doux / mi-dur", plage: [5, 12] },
  inox: { nom: "Inox", plage: [3, 6] },
  fonte: { nom: "Fonte", plage: [6, 12] },
  alu: { nom: "Aluminium", plage: [10, 20] },
};

function FiletsISO() {
  // Sélection par menus déroulants : d'abord le type de filet, puis la taille
  const [typeF, setTypeF] = useState("iso-std");
  const [idx, setIdx] = useState(7); // M8 dans la famille ISO standard
  const [mat, setMat] = useState("acier");

  const fam = FAMILLES_FILETS[typeF];
  const sel = fam.liste[Math.min(idx, fam.liste.length - 1)];
  const [nom, pas, foret, D] = sel;

  // Affichage arrondi propre (2 décimales max, virgule française)
  const aff = (v: number) => String(Math.round(v * 100) / 100).replace(".", ",");

  // Taraudage par déformation (roulage) : avant-trou plus gros, règle D - pas/2
  const foretDeform = Math.round((D - pas / 2) * 20) / 20;

  const vc = VC_TARAUD[mat];
  const nMin = rpmFromVc(vc.plage[0], D);
  const nMax = rpmFromVc(vc.plage[1], D);
  const vfMin = nMin * pas; // taraudage rigide : Vf = n x pas
  const vfMax = nMax * pas;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      {/* Sélection : type de filet puis taille */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
        <h2 className="mb-3 text-sm font-semibold text-slate-300">
          Sélection du filetage
        </h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-400">
              Type de filet
            </span>
            <select
              value={typeF}
              onChange={(e) => {
                setTypeF(e.target.value);
                setIdx(0);
              }}
              className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-slate-100 outline-none focus:border-amber-400"
            >
              {Object.entries(FAMILLES_FILETS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.nom}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-400">
              Taille
            </span>
            <select
              value={String(Math.min(idx, fam.liste.length - 1))}
              onChange={(e) => setIdx(parseInt(e.target.value))}
              className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-slate-100 outline-none focus:border-amber-400"
            >
              {fam.liste.map((f, i) => (
                <option key={f[0]} value={String(i)}>
                  {f[0]} - pas {fmt(f[1], 2)} mm
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="mt-3 rounded-xl border border-slate-700/60 bg-slate-800/40 p-3 text-xs leading-relaxed text-slate-400">
          {fam.note}
        </div>
      </section>

      {/* Résultats pour le filetage sélectionné */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
        <h2 className="mb-3 text-sm font-semibold text-slate-300">
          Filetage sélectionné : {nom}
        </h2>
        <div className="grid grid-cols-2 gap-2">
          <Stat
            label="Ø avant-trou (coupe)"
            valeur={aff(foret)}
            unite="mm"
            grand
          />
          {fam.formable ? (
            <Stat
              label="Ø avant-trou (déformation)"
              valeur={aff(foretDeform)}
              unite="mm"
              grand
            />
          ) : (
            <div className="rounded-xl border border-slate-700/60 bg-slate-800/60 p-3">
              <div className="text-[11px] uppercase tracking-wide text-slate-400">
                Ø avant-trou (déformation)
              </div>
              <div className="text-lg font-semibold text-slate-500">
                non applicable
              </div>
            </div>
          )}
          <Stat label="Pas" valeur={fmt(pas, 2)} unite="mm" />
          <Stat label="Ø nominal" valeur={aff(D)} unite="mm" />
        </div>

        <label className="mt-4 block">
          <span className="mb-1 block text-xs font-medium text-slate-400">
            Matière taraudée (taraud HSS)
          </span>
          <select
            value={mat}
            onChange={(e) => setMat(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-slate-100 outline-none focus:border-amber-400"
          >
            {Object.entries(VC_TARAUD).map(([k, v]) => (
              <option key={k} value={k}>
                {v.nom}
              </option>
            ))}
          </select>
        </label>

        <div className="mt-3 rounded-xl border border-slate-700/60 bg-slate-800/60 p-3 text-xs leading-relaxed text-slate-300">
          Vc de taraudage : <b>{vc.plage[0]} à {vc.plage[1]} m/min</b>, soit
          n ≈ <b>{fmt(nMin)} à {fmt(nMax)} tr/min</b>, soit
          Vf = n × pas ≈ <b>{fmt(vfMin)} à {fmt(vfMax)} mm/min</b> en
          taraudage rigide.
        </div>

        {fam.formable && (
          <div className="mt-3 rounded-xl border border-slate-700/60 bg-slate-800/60 p-3 text-xs leading-relaxed text-slate-300">
            <div className="font-medium text-slate-200">
              Filetage utile conseillé (au-delà, pas de gain de résistance et
              risque de casse du taraud) :
            </div>
            <div className="mt-1 text-slate-400">
              Acier : 1 à 1,5 × D soit {aff(D)} à {aff(1.5 * D)} mm
            </div>
            <div className="text-slate-400">
              Fonte : 1,5 × D soit {aff(1.5 * D)} mm
            </div>
            <div className="text-slate-400">
              Alu : 2 à 2,5 × D soit {aff(2 * D)} à {aff(2.5 * D)} mm
            </div>
            <div className="mt-2 text-slate-400">
              Trou borgne : percer {aff(5 * pas)} mm de plus que le filetage
              utile (5 pas : dégagement copeaux + entrée du taraud).
            </div>
          </div>
        )}
      </section>

      {/* Règles et pièges */}
      <Carte titre="Règles et pièges du taraudage">
        <Formule
          expr="Ø avant-trou (coupe) = D - pas"
          lecture="Ex : M10 x 1,5 -> foret 8,5. Donne ~75 à 80 % d'engagement du filet : c'est voulu. Un engagement à 100 % multiplie le couple sans gain de résistance, et casse le taraud."
        />
        <Formule
          expr="Ø avant-trou (déformation) = D - pas / 2"
          lecture="Le taraud forme le métal au lieu de le couper : avant-trou plus gros. Uniquement matières ductiles (alu, acier doux) : jamais en inox durcissant ni en fonte fragile."
        />
        <div className="space-y-2">
          <div className="rounded-xl border border-slate-700/60 bg-slate-800/60 p-3 text-xs text-slate-400">
            <b className="text-slate-200">Matière tenace ou écrouissante :</b>{" "}
            ajouter 0,05 à 0,1 mm sur l'avant-trou pour réduire le couple. En
            inox, percer plus grand plutôt que de tenter le foret théorique au
            nominal.
          </div>
          <div className="rounded-xl border border-slate-700/60 bg-slate-800/60 p-3 text-xs text-slate-400">
            <b className="text-slate-200">Taraudage machine (G84) :</b>{" "}
            la broche et l'avance sont synchronisées, Vf = n × pas
            exactement. Sans fonction de taraudage rigide, utiliser un mandrin
            à friction ou compensé, sinon le taraud casse.
          </div>
          <div className="rounded-xl border border-slate-700/60 bg-slate-800/60 p-3 text-xs text-slate-400">
            <b className="text-slate-200">Taraudage manuel :</b>{" "}
            un demi-tour en arrière tous les deux tours pour couper le copeau,
            jamais forcer : un taraud qui force est un taraud qui casse. Entrée
            chanfreinée, lubrification généreuse (l'inox exige
            particulièrement une huile adhérente).
          </div>
        </div>
      </Carte>
    </div>
  );
}

/* =========================================================================
   TOLÉRANCES ISO 286 : décodage d'un ajustement + schéma des zones
   Architecture en 3 couches, comme le reste de l'application :
   1. DONNÉES : tranches de cotes, largeurs IT, écarts fondamentaux
      (arbres a..u, alésages A..U), en micromètres, de 0 à 500 mm.
      Valeurs ISO 286-1:2010 recoupées entre trois sources indépendantes
      (tables RoyMech, chart baouch.fr, table IT refmanual.com).
      Choix assumé : les lettres j et J (zones à cheval sur le zéro,
      rares en atelier) ne sont pas couvertes. L'app le dit au lieu
      d'inventer des valeurs.
   2. CALCULS : fonctions pures — tranche d'une cote, écarts d'une
      classe, cotes limites, jeu mini/maxi, nature de l'ajustement.
   3. UI      : le composant Tolerances, en fin de bloc.
   ========================================================================= */

/* ----- 1. DONNÉES -------------------------------------------------------- */

// Tranches fines de la norme (mm, borne haute incluse : Ø30 appartient à
// la tranche 18-30, pas à 30-50. Piège classique de lecture de table).
const TOL_TRANCHES: [number, number][] = [
  [0, 3], [3, 6], [6, 10], [10, 14], [14, 18], [18, 24], [24, 30],
  [30, 40], [40, 50], [50, 65], [65, 80], [80, 100], [100, 120],
  [120, 140], [140, 160], [160, 180], [180, 200], [200, 225], [225, 250],
  [250, 280], [280, 315], [315, 355], [355, 400], [400, 450], [450, 500],
];

// Bornes hautes des 13 tranches ISO larges : la largeur IT n'en dépend que d'elles.
const TOL_IT_BORNES = [3, 6, 10, 18, 30, 50, 80, 120, 180, 250, 315, 400, 500];
const TOL_IT_LABELS = [
  "0-3", "3-6", "6-10", "10-18", "18-30", "30-50", "50-80",
  "80-120", "120-180", "180-250", "250-315", "315-400", "400-500",
];

// Largeur IT en µm, par tranche large. Colonnes = qualités IT4 à IT13.
// (IT01 à IT3 existent aussi, réservées à la métrologie : hors périmètre.)
const TOL_IT: number[][] = [
  [3, 4, 6, 10, 14, 25, 40, 60, 100, 140], // 0-3
  [4, 5, 8, 12, 18, 30, 48, 75, 120, 180], // 3-6
  [4, 6, 9, 15, 22, 36, 58, 90, 150, 220], // 6-10
  [5, 8, 11, 18, 27, 43, 70, 110, 180, 270], // 10-18
  [6, 9, 13, 21, 33, 52, 84, 130, 210, 330], // 18-30
  [7, 11, 16, 25, 39, 62, 100, 160, 250, 390], // 30-50
  [8, 13, 19, 30, 46, 74, 120, 190, 300, 460], // 50-80
  [10, 15, 22, 35, 54, 87, 140, 220, 350, 540], // 80-120
  [12, 18, 25, 40, 63, 100, 160, 250, 400, 630], // 120-180
  [14, 20, 29, 46, 72, 115, 185, 290, 460, 720], // 180-250
  [16, 23, 32, 52, 81, 130, 210, 320, 520, 810], // 250-315
  [18, 25, 36, 57, 89, 140, 230, 360, 570, 890], // 315-400
  [20, 27, 40, 63, 97, 155, 250, 400, 630, 970], // 400-500
];

// Écart supérieur es des arbres (µm), lettres a..h : zone sous le zéro,
// l'écart le plus proche du nominal (es) est l'écart fondamental.
const ARBRE_ES: Record<string, number[]> = {
  a: [-270, -270, -280, -290, -290, -300, -300, -310, -320, -340, -360, -380, -410,
      -460, -520, -580, -660, -740, -820, -920, -1050, -1200, -1350, -1500, -1650],
  b: [-140, -140, -150, -150, -150, -160, -160, -170, -180, -190, -200, -220, -240,
      -260, -280, -310, -340, -380, -420, -480, -540, -600, -680, -760, -840],
  c: [-60, -70, -80, -95, -95, -110, -110, -120, -130, -140, -150, -170, -180,
      -200, -210, -230, -240, -260, -280, -300, -330, -360, -400, -440, -480],
  d: [-20, -30, -40, -50, -50, -65, -65, -80, -80, -100, -100, -120, -120,
      -145, -145, -145, -170, -170, -170, -190, -190, -210, -210, -230, -230],
  e: [-14, -20, -25, -32, -32, -40, -40, -50, -50, -60, -60, -72, -72,
      -85, -85, -85, -100, -100, -100, -110, -110, -125, -125, -135, -135],
  f: [-6, -10, -13, -16, -16, -20, -20, -25, -25, -30, -30, -36, -36,
      -43, -43, -43, -50, -50, -50, -56, -56, -62, -62, -68, -68],
  g: [-2, -4, -5, -6, -6, -7, -7, -9, -9, -10, -10, -12, -12,
      -14, -14, -14, -15, -15, -15, -17, -17, -18, -18, -20, -20],
  h: new Array(25).fill(0),
};

// Écart inférieur ei des arbres (µm), lettres k..u : zone sur ou au-dessus
// du zéro, ei est l'écart fondamental. null = lettre non définie dans la
// tranche (ex. t n'existe qu'au-dessus de 24 mm).
const ARBRE_EI: Record<string, (number | null)[]> = {
  // k est spécial : valeurs propres aux qualités 4 à 7, nul sinon
  k47: [0, 1, 1, 1, 1, 2, 2, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 4, 4, 4, 4, 5, 5],
  kAutre: new Array(25).fill(0),
  m: [2, 4, 6, 7, 7, 8, 8, 9, 9, 11, 11, 13, 13, 15, 15, 17, 17, 17, 17, 20, 20, 21, 21, 23, 23],
  n: [4, 8, 10, 12, 12, 15, 15, 17, 17, 20, 20, 23, 23, 27, 27, 31, 31, 31, 31, 34, 34, 37, 37, 40, 40],
  p: [6, 12, 15, 18, 18, 22, 22, 26, 26, 32, 32, 37, 37, 43, 43, 50, 50, 50, 50, 56, 56, 62, 62, 68, 68],
  r: [10, 15, 19, 23, 23, 28, 28, 34, 34, 41, 43, 51, 54, 63, 65, 68, 77, 80, 84, 94, 98, 110, 114, 126, 132],
  s: [14, 19, 23, 28, 28, 35, 35, 43, 43, 53, 59, 71, 79, 92, 100, 108, 122, 130, 140, 158, 170, 190, 208, 232, 252],
  t: [null, null, null, null, null, null, 41, 48, 54, 66, 75, 91, 104, 122, 134, 146,
      166, 180, 196, 218, 240, 268, 294, 330, 360],
  u: [18, 23, 28, 33, 33, 41, 48, 60, 70, 87, 102, 124, 144, 170, 190, 210,
      236, 258, 284, 315, 350, 390, 435, 490, 540],
};

// Écart inférieur EI des alésages (µm), lettres A..H : miroir des arbres,
// zone au-dessus du zéro, EI (le plus proche du nominal) est fondamental.
const ALESO_EI: Record<string, number[]> = {
  A: [270, 270, 280, 290, 290, 300, 300, 310, 320, 340, 360, 380, 410,
      460, 520, 580, 660, 740, 820, 920, 1050, 1200, 1350, 1500, 1650],
  B: [140, 140, 150, 150, 150, 160, 160, 170, 180, 190, 200, 220, 240,
      260, 280, 310, 340, 380, 420, 480, 540, 600, 680, 760, 840],
  C: [60, 70, 80, 95, 95, 110, 110, 120, 130, 140, 150, 170, 180,
      200, 210, 230, 240, 260, 280, 300, 330, 360, 400, 440, 480],
  D: [20, 30, 40, 50, 50, 65, 65, 80, 80, 100, 100, 120, 120,
      145, 145, 145, 170, 170, 170, 190, 190, 210, 210, 230, 230],
  E: [14, 20, 25, 32, 32, 40, 40, 50, 50, 60, 60, 72, 72,
      85, 85, 85, 100, 100, 100, 110, 110, 125, 125, 135, 135],
  F: [6, 10, 13, 16, 16, 20, 20, 25, 25, 30, 30, 36, 36,
      43, 43, 43, 50, 50, 50, 56, 56, 62, 62, 68, 68],
  G: [2, 4, 5, 6, 6, 7, 7, 9, 9, 10, 10, 12, 12,
      14, 14, 14, 15, 15, 15, 17, 17, 18, 18, 20, 20],
  H: new Array(25).fill(0),
};

// Écarts supérieurs ES des alésages K..U (µm) : contrairement aux autres
// lettres, ils dépendent de la qualité. Clés : qualité exacte ("7"), ou
// regroupement "8+" (qualités 8 et plus) / "9+" (qualités 9 et plus).
// Les M7/M8 des tranches 400-500 sont dérivés de la règle Δ (ES = -ei de
// l'arbre m + (ITn - ITn-1)) : les deux cellules de la source recoupée
// y étaient manifestement corrompues ; règle vérifiée sur toutes les
// autres tranches avant usage.
const ALESO_ES: Record<string, Record<string, (number | null)[]>> = {
  K: {
    "7": [0, 3, 5, 6, 6, 6, 6, 7, 7, 9, 9, 10, 10, 12, 12, 13, 13, 13, 13, 16, 16, 17, 17, 18, 18],
    "8": [0, 5, 6, 8, 8, 10, 10, 12, 12, 14, 14, 16, 16, 20, 20, 22, 22, 22, 22, 25, 25, 28, 28, 29, 29],
    "9+": new Array(25).fill(0),
  },
  M: {
    "7": [-2, 0, 0, 0, 1, 0, 1, 0, 2, 0, 2, 0, 2, 0, 0, 2, 0, 0, 3, 0, 1, 0, 2, 0, 0],
    "8": [-2, 2, 1, 2, 5, 4, 6, 5, 7, 5, 8, 6, 10, 8, 8, 11, 9, 9, 12, 9, 12, 11, 13, 11, 11],
    "9+": [-2, -4, -6, -7, -7, -8, -8, -9, -9, -11, -11, -13, -13, -15, -15, -15, -17, -17, -17, -20, -20, -21, -21, -23, -23],
  },
  N: {
    "7": [-5, -4, -4, -5, -5, -7, -7, -8, -8, -9, -9, -10, -10, -12, -12, -12, -14, -14, -14, -14, -14, -16, -16, -17, -17],
    "8": [-4, -2, -3, -3, -3, -3, -3, -3, -3, -4, -4, -4, -4, -4, -4, -4, -5, -5, -5, -5, -5, -5, -5, -6, -6],
    // particularité ISO : au-dessus de IT8, la zone N touche le zéro
    "9+": [-4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  },
  P: {
    "6": [-6, -9, -12, -15, -15, -18, -18, -21, -21, -26, -26, -30, -30, -36, -36, -36, -41, -41, -41, -47, -47, -51, -51, -55, -55],
    "7": [-6, -8, -9, -11, -11, -14, -14, -17, -17, -21, -21, -24, -24, -28, -28, -28, -33, -33, -33, -36, -36, -41, -41, -45, -45],
    "8+": [-6, -12, -15, -18, -18, -22, -22, -26, -26, -32, -32, -37, -37, -43, -43, -43, -50, -50, -50, -56, -56, -62, -62, -68, -68],
  },
  R: {
    "6": [-10, -12, -16, -20, -20, -24, -24, -29, -29, -35, -37, -44, -47, -56, -58, -61, -68, -71, -75, -85, -89, -97, -103, -113, -119],
    "7": [-10, -11, -13, -16, -16, -20, -20, -25, -25, -30, -32, -38, -41, -48, -50, -53, -60, -63, -67, -74, -78, -87, -93, -103, -109],
    "8+": [-10, -15, -19, -23, -23, -28, -28, -34, -34, -41, -43, -51, -54, -63, -65, -68, -77, -80, -84, -94, -98, -110, -114, -126, -132],
  },
  S: {
    "6": [-14, -16, -20, -25, -25, -31, -31, -38, -38, -47, -53, -64, -72, -85, -93, -101, -113, -121, -131, -149, -161, -179, -197, -219, -239],
    "7": [-14, -15, -17, -21, -21, -27, -27, -34, -34, -42, -48, -58, -66, -77, -85, -93, -105, -113, -123, -138, -150, -169, -187, -209, -229],
    "8+": [-14, -19, -23, -28, -28, -35, -35, -43, -43, -53, -59, -71, -79, -92, -100, -108, -122, -130, -140, -158, -170, -190, -208, -232, -252],
  },
  T: {
    "6": [null, null, null, null, null, null, -37, -43, -49, -60, -69, -84, -97, -115, -127, -139, -157, -171, -187, -209, -231, -257, -273, -317, -347],
    "7": [null, null, null, null, null, null, -33, -39, -45, -55, -64, -78, -91, -107, -119, -131, -149, -163, -179, -198, -220, -247, -269, -307, -337],
    "8+": [null, null, null, null, null, null, -41, -48, -54, -66, -75, -91, -104, -122, -134, -146, -166, -180, -196, -218, -240, -268, -294, -330, -360],
  },
  U: {
    "6": [-18, -20, -25, -30, -30, -37, -44, -55, -65, -81, -96, -117, -137, -163, -183, -203, -227, -249, -275, -306, -341, -379, -424, -477, -527],
    "7": [-18, -19, -22, -26, -26, -33, -40, -51, -61, -76, -91, -111, -131, -155, -175, -195, -219, -241, -267, -295, -330, -369, -414, -467, -517],
    "8+": [-18, -23, -28, -33, -33, -41, -48, -60, -70, -87, -102, -124, -144, -170, -190, -210, -236, -258, -284, -315, -350, -390, -435, -490, -540],
  },
};

/* ----- 2. CALCULS -------------------------------------------------------- */

// Indice de la tranche fine contenant la cote (borne haute incluse).
// -1 si hors du domaine 0-500 mm.
function tolTrancheIdx(cote: number): number {
  for (let i = 0; i < TOL_TRANCHES.length; i++) {
    if (cote <= TOL_TRANCHES[i][1]) return i;
  }
  return -1;
}

// Largeur IT (µm) pour une qualité IT4..IT13, null si hors domaine.
function tolIt(idx: number, qualite: number): number | null {
  if (idx < 0 || qualite < 4 || qualite > 13) return null;
  const i = TOL_IT_BORNES.findIndex((b) => TOL_TRANCHES[idx][1] <= b);
  return TOL_IT[i][qualite - 4];
}

// Écarts d'un arbre : {sup, inf} en µm, ou null si la classe n'existe
// pas (lettre non couverte, hors domaine, ou lettre absente de la tranche).
function ecartsArbre(
  cote: number,
  lettre: string,
  qualite: number
): { sup: number; inf: number } | null {
  const idx = tolTrancheIdx(cote);
  const it = tolIt(idx, qualite);
  if (idx < 0 || it === null) return null;
  if (lettre === "js") return { sup: it / 2, inf: -it / 2 };
  if (ARBRE_ES[lettre]) {
    const es = ARBRE_ES[lettre][idx];
    return { sup: es, inf: es - it };
  }
  let ei: number | null;
  if (lettre === "k") {
    ei = (qualite >= 4 && qualite <= 7 ? ARBRE_EI.k47 : ARBRE_EI.kAutre)[idx];
  } else {
    const t = ARBRE_EI[lettre];
    if (!t) return null; // lettre non couverte (ex. j)
    ei = t[idx];
  }
  if (ei === null || ei === undefined) return null;
  return { sup: ei + it, inf: ei };
}

// Écarts d'un alésage : {sup, inf} en µm (sup = ES, inf = EI), ou null.
function ecartsAlesage(
  cote: number,
  lettre: string,
  qualite: number
): { sup: number; inf: number } | null {
  const idx = tolTrancheIdx(cote);
  const it = tolIt(idx, qualite);
  if (idx < 0 || it === null) return null;
  if (lettre === "JS") return { sup: it / 2, inf: -it / 2 };
  if (ALESO_EI[lettre]) {
    const ei = ALESO_EI[lettre][idx];
    return { sup: ei + it, inf: ei };
  }
  const fam = ALESO_ES[lettre];
  if (!fam) return null; // lettre non couverte (ex. J)
  // Qualité exacte si tabulée, sinon regroupement "8+"/"9+"
  const cle =
    String(qualite) in fam
      ? String(qualite)
      : qualite >= 9 && "9+" in fam
      ? "9+"
      : qualite >= 8 && "8+" in fam
      ? "8+"
      : null;
  if (!cle) return null;
  const es = fam[cle][idx];
  if (es === null || es === undefined) return null;
  return { sup: es, inf: es - it };
}

/* ----- 3. UI ------------------------------------------------------------- */

// Classes proposées : le contenu réel de l'ISO, pas plus.
const LETTRES_ALESO = ["A", "B", "C", "D", "E", "F", "G", "H", "JS", "K", "M", "N", "P", "R", "S", "T", "U"];
const LETTRES_ARBRE = ["a", "b", "c", "d", "e", "f", "g", "h", "js", "k", "m", "n", "p", "r", "s", "t", "u"];

// Qualités définies pour chaque lettre d'alésage. K, M, N : 7 et plus.
// P à U : 6 et plus. Cascade : la lettre choisie filtre la qualité.
function qualitesAlesage(l: string): number[] {
  if (l === "K" || l === "M" || l === "N") return [7, 8, 9, 10, 11, 12, 13];
  if (["P", "R", "S", "T", "U"].includes(l)) return [6, 7, 8, 9, 10, 11, 12, 13];
  return [4, 5, 6, 7, 8, 9, 10, 11, 12, 13];
}
function qualitesArbre(): number[] {
  return [4, 5, 6, 7, 8, 9, 10, 11, 12, 13];
}

// Sélecteur déroulant réutilisable (même style que l'onglet Filetage)
function SelecteurTol(props: {
  label: string;
  valeur: string;
  options: string[];
  onChange: (v: string) => void;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-slate-400">
        {props.label}
      </span>
      <select
        value={props.valeur}
        onChange={(e) => props.onChange(e.target.value)}
        className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-slate-100 outline-none focus:border-amber-400"
      >
        {props.options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    </label>
  );
}

// Schéma des zones de tolérance : deux barres autour de la ligne zéro.
// C'est ce dessin qui fait comprendre visuellement jeu / incertain / serré.
function ZonesTol(props: {
  trou: { sup: number; inf: number };
  arb: { sup: number; inf: number };
  lA: string;
  qA: number;
  lR: string;
  qR: number;
}) {
  const vals = [props.trou.inf, props.trou.sup, props.arb.inf, props.arb.sup, 0];
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const span = hi - lo || 1;
  const x = (v: number) => 95 + ((v - lo) / span) * (620 - 95);
  const yT = 34; // barre alésage
  const yR = 100; // barre arbre
  const larg = (a: number, b: number) => Math.max(2, x(b) - x(a));
  const sgn = (v: number) => (v > 0 ? "+" + v : String(v)).replace(".", ",");
  return (
    <svg viewBox="0 0 660 170" className="w-full">
      {/* ligne du nominal (zéro) */}
      <line x1={x(0)} y1={20} x2={x(0)} y2={150} className="stroke-slate-400" strokeDasharray="5 5" strokeWidth={1} />
      <text x={x(0)} y={15} fontSize={10} className="fill-slate-400" textAnchor="middle">
        nominal (0)
      </text>
      {/* zone alésage */}
      <rect x={x(props.trou.inf)} y={yT} width={larg(props.trou.inf, props.trou.sup)} height={26} rx={3} className="fill-sky-400" />
      <text x={10} y={yT + 17} fontSize={11} className="fill-sky-300">
        Alésage {props.lA}{props.qA}
      </text>
      <text x={x(props.trou.inf)} y={yT + 42} fontSize={10} className="fill-slate-200" textAnchor="middle">
        {sgn(props.trou.inf)}
      </text>
      <text x={x(props.trou.sup)} y={yT + 42} fontSize={10} className="fill-slate-200" textAnchor="middle">
        {sgn(props.trou.sup)}
      </text>
      {/* zone arbre */}
      <rect x={x(props.arb.inf)} y={yR} width={larg(props.arb.inf, props.arb.sup)} height={26} rx={3} className="fill-amber-400" />
      <text x={10} y={yR + 17} fontSize={11} className="fill-amber-300">
        Arbre {props.lR}{props.qR}
      </text>
      <text x={x(props.arb.inf)} y={yR - 6} fontSize={10} className="fill-slate-200" textAnchor="middle">
        {sgn(props.arb.inf)}
      </text>
      <text x={x(props.arb.sup)} y={yR - 6} fontSize={10} className="fill-slate-200" textAnchor="middle">
        {sgn(props.arb.sup)}
      </text>
      {/* échelle */}
      <text x={650} y={166} fontSize={9} className="fill-slate-500" textAnchor="end">
        écarts en µm
      </text>
    </svg>
  );
}

// Ajustements usuels : le code, sa nature, son usage d'atelier.
const AJUSTEMENTS_USUELS: [string, string, string][] = [
  ["H7/f7", "jeu", "tournage avec graissage assuré"],
  ["H7/g6", "jeu", "glissement précis, sans jeu perceptible"],
  ["H7/h6", "jeu", "centrage précis, démontage à la main"],
  ["H7/k6", "incertain", "centrage rigide, démontage au maillet"],
  ["H7/n6", "incertain", "immobilisation, démontage à la presse"],
  ["H7/p6", "serré", "immobilisation, assemblage à la presse"],
  ["H7/r6", "serré", "immobilisation durable"],
  ["H7/s6", "serré", "immobilisation durable, chassage"],
  ["H7/u6", "serré", "assemblage quasi permanent (chauffage)"],
];

// Tolérances générales ISO 2768 : cotes non cotées sur le plan.
const ISO2768_ENTETES = ["0,5-3", "3-6", "6-30", "30-120", "120-400", "400-1000", "1000-2000", "2000-4000"];
const ISO2768: [string, string[]][] = [
  ["f (fin)", ["±0,05", "±0,05", "±0,1", "±0,15", "±0,2", "±0,3", "±0,5", "-"]],
  ["m (moyen)", ["±0,1", "±0,1", "±0,2", "±0,3", "±0,5", "±0,8", "±1,2", "±2"]],
  ["c (grossier)", ["±0,2", "±0,3", "±0,5", "±0,8", "±1,2", "±2", "±3", "±4"]],
  ["v (très grossier)", ["-", "±0,5", "±1", "±1,5", "±2,5", "±4", "±6", "±8"]],
];

const PIEGES_TOL: { titre: string; texte: string }[] = [
  {
    titre: "La borne haute des tranches est incluse",
    texte: "Ø30 se lit dans la tranche 18-30, pas 30-50. Se tromper d'une tranche fausse tout.",
  },
  {
    titre: "H7 n'est pas symétrique",
    texte: "H7 = 0/+IT : toute la zone d'un côté du nominal. Jamais ±IT/2.",
  },
  {
    titre: "Le jeu calculé est diamétral",
    texte: "Un jeu de 20 µm entre arbre et alésage donne 10 µm d'espace radial dans le modèle concentrique.",
  },
  {
    titre: "Majuscule ou minuscule, ça change tout",
    texte: "H = alésage (pièce contenante), h = arbre (contenu). Inverser les deux inverse l'ajustement.",
  },
  {
    titre: "Incertain n'est pas un défaut",
    texte: "Un ajustement incertain (ex. H7/k6) est volontaire : les cotes réalisées décident, la fonction de centrage reste assurée.",
  },
  {
    titre: "j et J manquent ici",
    texte: "Lettres à cheval sur le zéro, très rares en atelier : non couvertes volontairement plutôt qu'approximées.",
  },
];

function Tolerances() {
  const [cote, setCote] = useState(25);
  const [lA, setLA] = useState("H"); // lettre alésage
  const [qA, setQA] = useState("7"); // qualité alésage
  const [lR, setLR] = useState("g"); // lettre arbre
  const [qR, setQR] = useState("6"); // qualité arbre

  // Cascade : les qualités proposées suivent la lettre choisie,
  // car l'ISO ne définit pas toutes les combinaisons.
  const qualsA = qualitesAlesage(lA);
  const qualsR = qualitesArbre();
  const qAEff = qualsA.includes(parseInt(qA)) ? parseInt(qA) : qualsA[0];
  const qREff = qualsR.includes(parseInt(qR)) ? parseInt(qR) : qualsR[0];

  const coteOk = Number.isFinite(cote) && cote > 0 && cote <= 500;
  const trou = coteOk ? ecartsAlesage(cote, lA, qAEff) : null;
  const arb = coteOk ? ecartsArbre(cote, lR, qREff) : null;

  const idx = coteOk ? tolTrancheIdx(cote) : -1;
  const [tmin, tmax] = idx >= 0 ? TOL_TRANCHES[idx] : [0, 0];

  // Formats : mm à 3 décimales, virgule française
  const mm = (um: number) => (cote + um / 1000).toFixed(3).replace(".", ",");
  const mmJeu = (um: number) => (um / 1000).toFixed(3).replace(".", ",");
  /* Cote moyenne = milieu de la zone de tolérance, la cote à viser en
     pratique. Particularité : la moyenne d'une zone impaire (ex. IT7 = 21 µm)
     tombe sur un demi-µm, d'où 4 décimales dans ce cas, 3 sinon. */
  const mmMoy = (um: number) => {
    const v = cote + um / 1000;
    return v.toFixed(Math.round(v * 1000) === v * 1000 ? 3 : 4).replace(".", ",");
  };

  const jeuMin = trou && arb ? trou.inf - arb.sup : null;
  const jeuMax = trou && arb ? trou.sup - arb.inf : null;
  const nature =
    jeuMin !== null && jeuMax !== null
      ? jeuMin >= 0
        ? {
            nom: "avec jeu",
            couleur: "bg-emerald-500/10 text-emerald-300 border-emerald-500/40",
            desc: "Il y a toujours du jeu, quelles que soient les cotes réalisées.",
          }
        : jeuMax <= 0
        ? {
            nom: "avec serrage",
            couleur: "bg-rose-500/10 text-rose-300 border-rose-500/40",
            desc: "Serrage garanti dans toutes les combinaisons de cotes.",
          }
        : {
            nom: "incertain",
            couleur: "bg-amber-500/10 text-amber-300 border-amber-500/40",
            desc: "Jeu ou serrage selon les cotes réalisées : le montage réel décide.",
          }
      : null;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      {/* Avertissement honnête sur le périmètre */}
      <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
        <b>ISO 286-1:2010, cotes de 0 à 500 mm.</b> Les classes que la norme ne
        définit pas (ex. t sous 24 mm) sont signalées, jamais extrapolées.
        Ces valeurs servent au décodage : le contrôle reste le juge final.
      </div>

      {/* Saisie : cote + classes, en cascade */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
        <h2 className="mb-3 text-sm font-semibold text-slate-300">
          Décodage d'un ajustement
        </h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <Champ
            label="Cote nominale"
            unite="mm"
            value={cote}
            min={0.1}
            pas="0.5"
            onChange={setCote}
          />
          <div className="grid grid-cols-2 gap-3">
            <SelecteurTol
              label="Alésage : lettre"
              valeur={lA}
              options={LETTRES_ALESO}
              onChange={setLA}
            />
            <SelecteurTol
              label="Qualité"
              valeur={String(qAEff)}
              options={qualsA.map(String)}
              onChange={setQA}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <SelecteurTol
              label="Arbre : lettre"
              valeur={lR}
              options={LETTRES_ARBRE}
              onChange={setLR}
            />
            <SelecteurTol
              label="Qualité"
              valeur={String(qREff)}
              options={qualsR.map(String)}
              onChange={setQR}
            />
          </div>
        </div>
        {idx >= 0 && (
          <p className="mt-3 text-xs text-slate-400">
            Tranche ISO utilisée : {tmin} à {tmax} mm (borne haute incluse).
            Majuscule = alésage, minuscule = arbre.
          </p>
        )}
      </section>

      {/* Résultats, ou signalement honnête si non défini */}
      {trou && arb ? (
        <section className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold text-slate-100">
              Ø{String(cote).replace(".", ",")} {lA}
              {qAEff}/{lR}
              {qREff}
            </h2>
            {nature && (
              <span
                className={
                  "rounded-full border px-2.5 py-0.5 text-xs font-medium " +
                  nature.couleur
                }
              >
                Ajustement {nature.nom}
              </span>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Stat label="Alésage : mini" valeur={mm(trou.inf)} unite="mm" />
            <Stat label="Alésage : maxi" valeur={mm(trou.sup)} unite="mm" />
            <Stat
              label="Alésage : moyenne"
              valeur={mmMoy((trou.inf + trou.sup) / 2)}
              unite="mm"
            />
            <Stat label="Arbre : mini" valeur={mm(arb.inf)} unite="mm" />
            <Stat label="Arbre : maxi" valeur={mm(arb.sup)} unite="mm" />
            <Stat
              label="Arbre : moyenne"
              valeur={mmMoy((arb.inf + arb.sup) / 2)}
              unite="mm"
            />
            {jeuMin !== null && jeuMax !== null ? (
              <>
                <Stat
                  label={jeuMax <= 0 ? "Serrage mini" : "Jeu mini"}
                  valeur={jeuMax <= 0 ? mmJeu(-jeuMax) : mmJeu(jeuMin)}
                  unite="mm"
                />
                <Stat
                  label={jeuMax <= 0 ? "Serrage maxi" : "Jeu maxi"}
                  valeur={jeuMax <= 0 ? mmJeu(-jeuMin) : mmJeu(jeuMax)}
                  unite="mm"
                  grand
                />
              </>
            ) : null}
          </div>
          {nature && (
            <p className="mt-3 text-xs text-slate-400">
              {nature.desc}
              {jeuMin !== null && jeuMin < 0 && jeuMax !== null && jeuMax > 0
                ? " Valeur négative = serrage, positive = jeu."
                : ""}
            </p>
          )}
          <div className="mt-4">
            <ZonesTol trou={trou} arb={arb} lA={lA} qA={qAEff} lR={lR} qR={qREff} />
            <p className="mt-1 text-center text-[11px] text-slate-500">
              Zones autour du nominal : alésage en haut, arbre en bas.
            </p>
          </div>
        </section>
      ) : (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
          <b>Classe non disponible pour cette cote.</b>{" "}
          {coteOk
            ? lA + qAEff + " ou " + lR + qREff + " n'est pas défini dans la tranche " + tmin + " à " + tmax + " mm (lettre absente de la norme dans cette tranche)."
            : "Saisis une cote entre 0 et 500 mm."}
        </div>
      )}

      {/* Aide-mémoire : lire un code */}
      <Carte titre="Lire un code ISO 286">
        <Formule
          expr="Ø25 H7/g6  =  Ø25 [H7 alésage] / [g6 arbre]"
          lecture="La cote nominale, puis la classe de l'alésage (majuscule) et celle de l'arbre (minuscule). La LETTRE positionne la zone par rapport au nominal, le CHIFFRE (qualité IT) en donne la largeur."
        />
        <div className="rounded-xl border border-slate-700/60 bg-slate-800/60 p-3 text-xs leading-relaxed text-slate-300">
          Exemple complet sur Ø25 (tranche 18-30, IT7 = 21 µm, IT6 = 13 µm) :
          <br />
          <span className="text-slate-400">
            - H7 : zone de l'alésage de 0 à +21 µm, soit 25,000 à 25,021 mm.
          </span>
          <br />
          <span className="text-slate-400">
            - g6 : zone de l'arbre de -7 à -20 µm, soit 24,980 à 24,993 mm.
          </span>
          <br />
          <span className="text-slate-400">
            - Jeu : mini 7 µm, maxi 41 µm : ajustement avec jeu, guidage précis.
          </span>
        </div>
      </Carte>

      {/* Ajustements usuels */}
      <Carte titre="Ajustements usuels et leurs usages">
        <ul className="space-y-1.5">
          {AJUSTEMENTS_USUELS.map(([code, nat, usage]) => (
            <li key={code} className="flex items-baseline gap-2 text-xs text-slate-300">
              <span
                className={
                  "mt-1 h-2 w-2 shrink-0 rounded-full " +
                  (nat === "jeu"
                    ? "bg-emerald-400"
                    : nat === "serré"
                    ? "bg-rose-400"
                    : "bg-amber-400")
                }
              />
              <span>
                <span className="font-mono font-semibold text-slate-100">
                  {code}
                </span>{" "}
                <span className="text-slate-500">({nat})</span> : {usage}
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-[11px] text-slate-500">
          Système à alésage de référence (H) : l'alésage, plus difficile à faire
          précisément, reste standard, l'arbre porte la fonction.
        </p>
      </Carte>

      {/* Table IT */}
      <Carte titre="Largeurs IT (µm) : le chiffre du code">
        <div className="overflow-x-auto">
          <table className="w-full text-[10px] text-slate-300">
            <thead>
              <tr className="text-slate-400">
                <th className="p-1 text-left font-medium">Cote (mm)</th>
                {TOL_IT[0].slice(1).map((_, j) => (
                  <th key={j} className="p-1 text-right font-medium">
                    IT{j + 5}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {TOL_IT.map((row, i) => (
                <tr key={i} className="border-t border-slate-800">
                  <td className="p-1 text-slate-400">{TOL_IT_LABELS[i]}</td>
                  {row.slice(1).map((v, j) => (
                    <td key={j} className="p-1 text-right">
                      {v}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-[11px] text-slate-500">
          La tolérance double environ toutes les deux qualités : passer de IT7 à
          IT9 plus que double l'admissible, donc divise le coût. IT5-IT6 :
          rectification. IT7-IT8 : usinage courant. IT9-IT11 : travail
          commercial. IT01 à IT4 : métrologie.
        </p>
      </Carte>

      {/* ISO 2768 */}
      <Carte titre="Tolérances générales ISO 2768 (cotes non cotées)">
        <div className="overflow-x-auto">
          <table className="w-full text-[10px] text-slate-300">
            <thead>
              <tr className="text-slate-400">
                <th className="p-1 text-left font-medium">Classe</th>
                {ISO2768_ENTETES.map((h) => (
                  <th key={h} className="p-1 text-right font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ISO2768.map(([classe, vals]) => (
                <tr key={classe} className="border-t border-slate-800">
                  <td className="p-1 text-slate-400">{classe}</td>
                  {vals.map((v, j) => (
                    <td key={j} className="p-1 text-right">
                      {v}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
          Plages en mm, écarts admis ± (le tiret = non défini). Sous 0,5 mm la
          norme ne s'applique pas : la cote doit porter sa propre tolérance.
          Sur un plan, la mention complète est du type ISO 2768-mK : m pour les
          linéaires, K pour la géométrie.
        </p>
      </Carte>

      {/* Pièges de lecture */}
      <Carte titre="Pièges de lecture">
        <ul className="space-y-2">
          {PIEGES_TOL.map((p) => (
            <li key={p.titre}>
              <b className="text-xs text-slate-100">{p.titre}</b>
              <p className="text-xs leading-relaxed text-slate-400">{p.texte}</p>
            </li>
          ))}
        </ul>
      </Carte>
    </div>
  );
}

/* =========================================================================
   AIDE-MÉMOIRE : G-code et M-code
   Descriptions du dialecte ISO / Fanuc, le plus répandu (compatible Haas,
   Mazatrol ISO, etc.). Siemens, Heidenhain ou NUM diffèrent : le manuel de
   LA machine prime toujours.
   ========================================================================= */

interface CodeDoc {
  code: string;
  nom: string;
  famille: string;
  modal?: string; // modal / non modal
  texte: string; // explication exhaustive
  syntaxe?: string; // exemple de programmation
  pieges?: string[]; // points de vigilance
}

const GCODES: CodeDoc[] = [
  /* ---------------- Mouvement ---------------- */
  {
    code: "G00",
    nom: "Positionnement rapide",
    famille: "Mouvement",
    modal: "modal",
    texte:
      "Déplace les axes à la vitesse maximum de la machine (valeur constructeur, non programmable) : c'est un déplacement de positionnement, jamais de coupe. Sur les commandes récentes les axes sont interpolés ensemble et la trajectoire est une ligne droite ; sur certaines anciennes, chaque axe va à sa propre vitesse et la trajectoire forme un L. Le G00 reste actif tant qu'un autre code du même groupe (G01, G02, G03) n'est pas appelé : un bloc de coordonnées seul continue donc en rapide.",
    syntaxe: "G00 X100. Y50.\nG00 Z25.  (le Z reste en rapide)",
    pieges: [
      "Ne jamais terminer une approche en G00 près de la pièce : approcher en G00 jusqu'à 5 à 10 mm, puis passer en G01.",
      "La trajectoire exacte (ligne droite ou en L) varie selon la commande : ne pas frôler la matière ou les brides en diagonale.",
    ],
  },
  {
    code: "G01",
    nom: "Interpolation linéaire",
    famille: "Mouvement",
    modal: "modal",
    texte:
      "Déplacement en ligne droite, tous les axes interpolés ensemble, à la vitesse programmée par F. Cette vitesse est la vitesse réelle le long de la trajectoire, pas par axe : en diagonale, chaque axe reçoit la composante qui conserve la vitesse F. C'est le mode de travail de toutes les passes de coupe : contournage, surfaçage, approches près de la matière. F s'interprète selon le mode d'avance actif : G94 en mm/min, G95 en mm/tr.",
    syntaxe: "G01 X50. Y30. F1200.",
  },
  {
    code: "G02",
    nom: "Interpolation circulaire, sens horaire",
    famille: "Mouvement",
    modal: "modal",
    texte:
      "Décrit un arc dans le plan actif (G17 = XY par défaut en fraisage), dans le sens horaire vu depuis l'axe positif perpendiculaire au plan (en G17 : vu de dessus). Deux façons de programmer le centre : I J (vecteur signé du point de départ vers le centre ; K pour les autres plans) ou R (rayon). Avec R : un rayon positif donne l'arc inférieur ou égal à 180 degrés, un rayon négatif l'arc supérieur à 180 degrés. Ajouter un axe linéaire à un bloc d'arc (Z avec X Y en G17) donne une hélice : c'est la base des entrées en rampe et du filetage par fraise (thread milling).",
    syntaxe:
      "G02 X0 Y40 R40       (arc de 90 degrés)\nG02 X0 Y40 I0 J40    (même arc, programmé au centre)",
    pieges: [
      "Si départ, arrivée et rayon sont incohérents, la commande alarme (arc impossible) : vérifier les trois valeurs.",
      "Un cercle complet se programme en I/J avec départ égal à l'arrivée ; R est impossible dans ce cas.",
    ],
  },
  {
    code: "G03",
    nom: "Interpolation circulaire, sens anti-horaire",
    famille: "Mouvement",
    modal: "modal",
    texte:
      "Identique à G02 mais dans le sens anti-horaire. Le sens se juge toujours depuis l'axe positif perpendiculaire au plan actif : changer de plan (G17 vers G18 ou G19) change le sens apparent d'un même couple de points. En cas de doute sur un arc, le vérifier mentalement dans le plan concerné depuis l'axe positif : c'est la seule convention fiable. Même programmation du centre par I/J/K ou R, mêmes règles pour les hélices.",
  },
  /* ---------------- Repères et coordonnées ---------------- */
  {
    code: "G53",
    nom: "Déplacement en coordonnées machine",
    famille: "Repères et coordonnées",
    modal: "non modal",
    texte:
      "Sur le bloc concerné, la commande se repère dans le repère machine (celui du constructeur), en ignorant le décalage d'origine actif et les compensations. Usage principal : ranger les axes à des positions sûres reproductibles, indépendantes de l'origine pièce. Le classique G00 G53 Z0 remonte l'axe Z au sommet de sa course avant un changement d'outil ou en fin de programme. Non modal : le décalage pièce (G54...) reprend au bloc suivant.",
    syntaxe: "G00 G53 Z0  (rangement Z au point haut machine)",
    pieges: [
      "Vérifier la trajectoire vers la position machine : selon la position de départ, le déplacement peut passer au-dessus de la pièce ou des brides.",
    ],
  },
  {
    code: "G54 à G59",
    nom: "Décalages d'origines pièce",
    famille: "Repères et coordonnées",
    modal: "modal",
    texte:
      "Chaque code mémorise une origine pièce différente dans le repère machine : la table se remplit au preneur de cote, à la sonde ou à l'afficheur. Le programme travaille ensuite en coordonnées pièce. Passer de G54 à G55 décale instantanément toutes les coordonnées absolues : c'est la méthode standard pour usiner plusieurs pièces ou montages dans le même programme (un décalage par pièce). G52 ajoute un décalage local temporaire à l'intérieur d'une origine, pratique pour répéter un motif.",
    syntaxe:
      "G00 G54 X0 Y0   (pièce 1)\n... usinage ...\nG00 G55 X0 Y0   (pièce 2)",
    pieges: [
      "Toujours vérifier le décalage actif à l'écran avant de lancer : une origine erronée est la première cause de collision.",
    ],
  },
  {
    code: "G90 / G91",
    nom: "Programmation absolue / incrémentale",
    famille: "Repères et coordonnées",
    modal: "modal",
    texte:
      "G90 : toutes les coordonnées sont référencées à l'origine pièce du décalage actif. G91 : chaque coordonnée est un déplacement mesuré depuis la position courante à la lecture du bloc. En tournage, les adresses U et W restent incrémentales quelle que soit la modalité : X et Z en absolu, U et W en relatif. On peut basculer en cours de programme, mais par lisibilité on choisit généralement un mode et on s'y tient.",
    syntaxe:
      "G90 X50.    (va au point X50 absolu)\nG91 X10.    (avance de 10 mm depuis la position)",
  },
  /* ---------------- Compensations ---------------- */
  {
    code: "G40 / G41 / G42",
    nom: "Compensation du rayon d'outil (annule / gauche / droite)",
    famille: "Compensations",
    modal: "modal",
    texte:
      "La compensation de rayon décale automatiquement la trajectoire du rayon programmé dans la table (adresse D) : on programme le contour final de la pièce, et on change de fraise (usée, réaffûtée, autre diamètre) en ne touchant qu'au correcteur. G41 décale l'outil à gauche du trajet programmé, G42 à droite, G40 annule. Règle d'usage courante : sur un contour extérieur parcouru dans le sens horaire, G41 correspond au fraisage en avalant. L'activation se fait obligatoirement sur un déplacement linéaire d'approche (G00 ou G01, jamais un arc), avec le D de l'outil ; la désactivation aussi, sur un mouvement de sortie en ligne droite.",
    syntaxe:
      "G41 D01\nG01 X... Y... F...   (approche linéaire)\n... contour ...\nG40\nG01 X...            (sortie linéaire)",
    pieges: [
      "La course d'approche doit être au moins égale au rayon : une activation trop courte raye la pièce (gouge) ou déclenche une alarme.",
      "Ne jamais passer directement de G41 à G42 : repasser par G40 sur un mouvement de sortie.",
      "Confondre G41 et G42 décale la fraise de l'autre côté du contour et la fait plonger dans la pièce.",
    ],
  },
  {
    code: "G43 / G49",
    nom: "Compensation de longueur d'outil / annulation",
    famille: "Compensations",
    modal: "modal",
    texte:
      "G43 Hxx applique la longueur de l'outil numéro H (table d'offsets) : le programme pilote le bout de l'outil, la commande décale l'axe de la différence mesurée entre le nez de broche et la pointe de l'outil. Chaque outil a son H, pris en compte à son appel. G49 annule (ou H00). Sur les tours, l'équivalent est le correcteur de longueur et de rayon intégré à l'appel d'outil (T0101 : outil 1, correcteur 01).",
    syntaxe: "G43 H03 Z50.  (outil 3, appelé avec M06 T03)",
  },
  /* ---------------- Plans et unités ---------------- */
  {
    code: "G17 / G18 / G19",
    nom: "Sélection du plan de travail",
    famille: "Plans et unités",
    modal: "modal",
    texte:
      "G17 = plan XY (standard du fraisage), G18 = plan ZX (standard du tournage), G19 = plan YZ. Le plan actif détermine la direction des arcs G02/G03, l'interprétation de I/J/K et, sur certaines commandes, le plan des cycles figés. Un arc G02 est horaire vu depuis l'axe positif perpendiculaire au plan : changer de plan change le sens apparent du même couple de points.",
    syntaxe: "G17  (fraisage)   /   G18  (tournage)",
  },
  {
    code: "G20 / G21",
    nom: "Unités : pouces / millimètres",
    famille: "Plans et unités",
    modal: "modal",
    texte:
      "G21 met le programme en millimètres, G20 en pouces. L'unité s'applique aux coordonnées, aux avances et aux offsets. Se place en tête de programme, avant tout déplacement, et ne se change pas en cours d'usinage. Vérifier l'unité active à l'écran avant de lancer un programme venu d'ailleurs : un programme en pouces lu en millimètres (ou l'inverse) introduit un facteur 25,4 dans toutes les trajectoires.",
    syntaxe: "G21  (tout le programme en mm)",
  },
  /* ---------------- Avance et broche ---------------- */
  {
    code: "G94 / G95",
    nom: "Mode d'avance : mm/min / mm par tour",
    famille: "Avance et broche",
    modal: "modal",
    texte:
      "G94 : l'avance F est en millimètres par minute (vitesse de déplacement des axes, mode standard du fraisage). G95 : l'avance F est en millimètres par tour, liée à la rotation de la broche (nécessite un codeur broche) : c'est le mode naturel du tournage, où l'on raisonne en mm/tr. Le Calculateur de cette app sort Vf en mm/min : c'est le F à programmer en G94. Exemple typique de G95 en fraisage : le taraudage au mandrin à friction, avec F égal au pas, l'avance suivant le régime de la broche.",
    syntaxe: "G94 F1200.   /   G95 F0.25  (mm/tr)",
  },
  {
    code: "G96 / G97",
    nom: "Mode broche : Vc constante / régime constant",
    famille: "Avance et broche",
    modal: "modal",
    texte:
      "G97 S1200 : la broche tourne à 1200 tr/min constants, quelle que soit la position de l'outil. G96 S200 : la commande maintient 200 m/min de vitesse de coupe constante : elle recalcule le régime en permanence pendant que le diamètre usiné change (chariotage, dressage, profil). C'est exactement la Vc des onglets de cette app, maintenue automatiquement par la commande. En G96, un plafond de régime est indispensable (G50 Sxxxx ou paramètre) : quand l'outil s'approche de l'axe, le diamètre tend vers zéro et le régime tend vers l'infini. Le filetage et le taraudage exigent G97 : la synchronisation demande un régime constant.",
    syntaxe:
      "G96 S200 (Vc 200 m/min)  G50 S2500 (plafond)\nG97 S800 (retour au régime constant)",
    pieges: [
      "En G96 sans plafond, le régime s'emballe à l'approche de l'axe : toujours un G50 ou un paramètre de limitation.",
    ],
  },
  {
    code: "G04",
    nom: "Temporisation (pause sur place)",
    famille: "Avance et broche",
    modal: "non modal",
    texte:
      "Interrompt le déplacement pendant une durée, sans mouvement : P en millisecondes (Fanuc) ou X en secondes. Usages : temporisation au fond d'un trou pour un fond propre (cycle G82), attente de l'arrêt réel de la broche après M05, stabilisation de l'arrosage avant une passe critique. Agit sur le bloc où elle est programmée et n'affecte pas les suivants.",
    syntaxe: "G04 P500   (pause de 0,5 s)\nG04 X0.5    (équivalent en secondes)",
  },
  /* ---------------- Cycles de perçage et taraudage ---------------- */
  {
    code: "G80",
    nom: "Annulation des cycles figés",
    famille: "Cycles de perçage et taraudage",
    modal: "modal",
    texte:
      "Met fin à tout cycle figé actif (G81 à G89) et rend le contrôle des déplacements au mode normal. Indispensable après une série de perçages : sans G80, tout bloc suivant comportant un X/Y et un Z relancerait le cycle sur le nouveau point. Bon réflexe : le G80 se programme dès que la série de trous est terminée, avant tout autre mouvement.",
    syntaxe: "G80",
  },
  {
    code: "G81",
    nom: "Cycle de perçage simple",
    famille: "Cycles de perçage et taraudage",
    modal: "modal",
    texte:
      "Enchaîne automatiquement : avance rapide au plan R, perçage à l'avance F jusqu'à la profondeur Z, remontée rapide au plan R (G99) ou au plan de départ (G98). Ensuite, chaque bloc ne comportant qu'un X/Y provoque le même cycle au nouveau point : une rangée de trous se programme en une simple liste de coordonnées. Convient aux trous traversants peu profonds et aux trous de fixation sans exigence de fond.",
    syntaxe:
      "G98 G81 Z-25. R2. F300.\nX20. Y0\nX40. Y0\nG80",
    pieges: [
      "Sans G80 après la série, le cycle se redéclenche sur les mouvements suivants.",
    ],
  },
  {
    code: "G82",
    nom: "Perçage avec temporisation au fond",
    famille: "Cycles de perçage et taraudage",
    modal: "modal",
    texte:
      "Comme G81 avec une pause P (millisecondes) au fond du trou : la coupe s'arrête nette et le fond est propre. C'est le cycle des lamages, sièges de vis et galezages courts : la temporisation évite la marque de retrait et améliore l'état du fond. Même fonctionnement répétitif par X/Y et même nécessité du G80.",
    syntaxe: "G99 G82 Z-10. R2. P200 F150",
  },
  {
    code: "G83",
    nom: "Perçage avec débourrage complet",
    famille: "Cycles de perçage et taraudage",
    modal: "modal",
    texte:
      "Perçage profond avec évacuation complète des copeaux : l'outil perce par passes Q, remonte entièrement au plan R entre chaque passe (les copeaux sortent, le lubrifiant ravitaille), redescend en rapide jusqu'à un petit rappel au-dessus de la dernière profondeur, puis reprend la coupe. Indispensable au-delà d'environ 3 fois le diamètre (voir l'onglet Filetage) et dans les matières qui bouchonnent : inox, alu, aciers doux à copeaux longs. Cycle plus lent que G73 mais fiable en trou profond.",
    syntaxe: "G99 G83 Z-60. R2. Q5. F250",
  },
  {
    code: "G73",
    nom: "Perçage à éclatement de copeaux",
    famille: "Cycles de perçage et taraudage",
    modal: "modal",
    texte:
      "Variante rapide du débourrage : entre les passes Q, l'outil ne recule que d'un petit retrait (paramètre de la commande, typiquement 0,5 à 1 mm) : le copeau se casse mais reste dans le trou. Beaucoup plus rapide que G83, à réserver aux profondeurs modérées et aux matières à copeaux cassants (fonte). Attention au dialecte : en tournage Fanuc, G73 désigne un cycle d'ébauche de forme, un tout autre sens.",
    syntaxe: "G99 G73 Z-40. R2. Q4. F250",
  },
  {
    code: "G84",
    nom: "Cycle de taraudage rigide",
    famille: "Cycles de perçage et taraudage",
    modal: "modal",
    texte:
      "Taraudage synchronisé : la broche et l'axe Z sont pilotés ensemble, l'avance vaut exactement le pas multiplié par le régime (Vf = n x pas, voir l'onglet Filetage). Au fond, la broche s'inverse (M04) et remonte en gardant le filet en place. Le potentiomètre d'avance est neutralisé ou plafonné. Prérequis : la fonction taraudage rigide activée sur la machine ; sinon, utiliser un mandrin à friction avec G95 et F égal au pas. La vitesse de taraudage suit la Vc des tarauds HSS (5 à 20 m/min selon la matière), donc des régimes bas.",
    syntaxe: "G98 G84 Z-15. R5. F280 S560   (pas 0,5 : 560 x 0,5 = 280)",
    pieges: [
      "Vérifier F = pas x n exactement : toute désynchronisation casse le taraud.",
      "Programmer en G97 (tr/min constants) : un G96 ferait varier le régime pendant le filet.",
      "Après G84, le G80 est indispensable pour libérer le mode synchro avant d'autres mouvements Z.",
    ],
  },
  {
    code: "G85 / G86",
    nom: "Cycles d'alésage (sortie en avance / arrêt broche au fond)",
    famille: "Cycles de perçage et taraudage",
    modal: "modal",
    texte:
      "G85 : descente à l'avance F jusqu'à Z, remontée à l'avance F sans arrêt de broche : pas de marque de retrait, paroi et fond propres. C'est le cycle de finition des alésages de précision. G86 : arrêt de la broche au fond, puis remontée en rapide : plus rapide, mais l'outil stoppé laisse une légère marque de retrait, à réserver aux alésages moins exigeants ou à l'ébauche. G80 pour sortir du cycle dans les deux cas.",
    syntaxe: "G99 G85 Z-30. R2. F120",
  },
  {
    code: "G98 / G99",
    nom: "Plan de retour des cycles figés",
    famille: "Cycles de perçage et taraudage",
    modal: "modal",
    texte:
      "Ne s'appliquent qu'aux cycles figés. G99 : après chaque perçage, l'outil remonte seulement au plan R : plus rapide, idéal pour enchaîner les trous sur une surface libre. G98 : l'outil remonte au plan de départ du cycle : indispensable quand des obstacles (brides, nervures, parois) dépassent entre les trous. G99 est le défaut sur la plupart des commandes : penser à le changer en G98 en présence d'obstacles.",
    syntaxe: "G99 ...  (retour au plan R)   /   G98 ...  (retour au plan initial)",
  },
  /* ---------------- Tournage ---------------- */
  {
    code: "G71 / G70",
    nom: "Cycles d'ébauche et de finition (tournage)",
    famille: "Tournage",
    modal: "modal",
    texte:
      "G71 ébauche le profil en passes parallèles à l'axe : le contour final est programmé une seule fois entre les blocs numérotés P et Q, la commande enlève la matière par passes (profondeur U, retrait R) en laissant une surépaisseur pour la finition (U/W). G70 reprend ensuite le même contour P-Q en passes de finition. Le contour n'étant programmé qu'une fois, le gain de saisie et de fiabilité est important. Sur Siemens, l'équivalent est CYCLE95 : numéros et syntaxe différents.",
    syntaxe:
      "G71 U2. R0.5\nG71 P10 Q20 U0.5 W0.2 F0.25\n(N10 ... N20 : le contour)\nG70 P10 Q20",
    pieges: [
      "Le contour P-Q doit être monotone en Z pour un G71 classique ; sinon utiliser G72 (passes parallèles à X).",
    ],
  },
  {
    code: "G76",
    nom: "Cycle de filetage en passes multiples (tournage)",
    famille: "Tournage",
    modal: "modal",
    texte:
      "Filetage automatique : la commande répartit le filet sur plusieurs passes en profondeur décroissante (première passe D, réduite ensuite) et décale le point d'entrée selon l'angle de flanc A (60 pour l'ISO), ce qui répartit l'effort sur les arêtes. K est la hauteur de filet en radial, F le pas exact du filet (valeur à prendre dans l'onglet Filetage), I la conicité pour les filets coniques. Toujours fileter en G97 à régime constant et modéré (30 à 60 % du régime de coupe courant). Les commandes Fanuc récentes utilisent une forme en deux blocs avec un paramètre P (passes de finition, chanfrein de sortie, angle).",
    syntaxe: "G76 X30. Z-35. K0.97 D0.45 A60 F1.5   (M12 x 1,5, forme simplifiée)",
    pieges: [
      "Le pas F doit être exact : une valeur arrondie détruit le filet.",
      "Régime constant (G97) obligatoire : la synchronisation broche-avance l'exige.",
    ],
  },
  {
    code: "G32",
    nom: "Filetage coupe par coupe (tournage)",
    famille: "Tournage",
    modal: "modal",
    texte:
      "Le filetage élémentaire : un bloc égale une passe, la commande synchronise l'avance sur la broche pendant le bloc. Chaque passe se programme à la main : retour au point de départ, incrément de profondeur, nouvelle passe. C'est la méthode des commandes anciennes, encore utile pour des filets spéciaux non couverts par le G76. Mêmes exigences : G97, régime constant et modéré, pas exact.",
    syntaxe: "G32 Z-40. F1.5   (une passe, puis retrait, X décrémenté, etc.)",
  },
];

const MCODES: CodeDoc[] = [
  {
    code: "M00",
    nom: "Arrêt programmé",
    famille: "Exécution du programme",
    texte:
      "Arrête l'exécution à la fin du bloc : l'opérateur doit relancer par Cycle Start. Sert aux contrôles en cours de pièce (prise de cote, nettoyage, rebridage) : contrairement au maintien d'avance (feed hold), le redémarrage n'a lieu qu'à l'endroit programmé. Selon les machines, la broche et l'arrosage s'arrêtent ou continuent pendant le M00 : à vérifier sur la sienne.",
  },
  {
    code: "M01",
    nom: "Arrêt optionnel",
    famille: "Exécution du programme",
    texte:
      "Comme M00, mais le programme ne s'arrête que si la touche Arrêt optionnel est active sur la commande. Pratique pour insérer des points de contrôle activables à la demande, sans modifier le programme : contrôle qualité sur une pièce sur dix, nettoyage de copeaux sur une matière collante. Désactivé, le M01 est simplement ignoré.",
  },
  {
    code: "M02",
    nom: "Fin de programme (sans remise en tête)",
    famille: "Exécution du programme",
    texte:
      "Termine le programme : arrêt des axes, de la broche, de l'arrosage. À la différence de M30, M02 ne remet pas le curseur au début du programme : au relancement, la reprise dépend du comportement de la commande. Aujourd'hui on réserve M02 à des cas particuliers et on utilise M30 comme fin standard.",
  },
  {
    code: "M30",
    nom: "Fin de programme avec remise en tête",
    famille: "Exécution du programme",
    texte:
      "Le code de fin standard : arrêt de la broche et de l'arrosage, retour du curseur au début du programme et réinitialisation des modes. Toute fabrication en série se termine par M30, ce qui permet de relancer proprement la pièce suivante sans manipulation.",
  },
  {
    code: "M03",
    nom: "Broche en sens horaire",
    famille: "Broche",
    texte:
      "Lance la broche dans le sens horaire (vue opérateur standard, depuis l'arrière de la broche), à la vitesse S active : S en tr/min si G97, en m/min si G96 (tournage). C'est le sens normal de coupe pour un outil à droite. Si aucun S n'est actif, la broche démarre à son dernier régime connu ou refuse de partir : programmer S systématiquement dans le programme ou vérifier sa valeur en mémoire avant lancement.",
    syntaxe: "M03 S1200",
  },
  {
    code: "M04",
    nom: "Broche en sens anti-horaire",
    famille: "Broche",
    texte:
      "Rotation en sens inverse : outils à gauche, et surtout le retour du taraudage rigide (le cycle G84 enchaîne M04 au fond du trou tout seul). Même adresse S. Attention aux outils à arêtes orientées : un M04 sur un outil prévu pour M03 coupe sur l'arête de dépouille et s'use immédiatement.",
    syntaxe: "M04 S800",
  },
  {
    code: "M05",
    nom: "Arrêt de broche",
    famille: "Broche",
    texte:
      "Arrête la broche en décélération. Point important : le M05 ne fait qu'ordonner l'arrêt, la broche met un temps réel à s'arrêter. Avant un changement d'outil ou un mouvement critique, insérer une temporisation après le M05 (G04 P500 à P1000) : le programme ne respecte pas la décélération tout seul.",
    syntaxe: "M05\nG04 P800   (attendre l'arrêt réel de la broche)",
    pieges: [
      "M05 suivi immédiatement de M06 : selon la machine, le changement peut partir broche tournante.",
    ],
  },
  {
    code: "M19",
    nom: "Orientation de broche",
    famille: "Broche",
    texte:
      "Arrête la broche sur une position angulaire précise (l'ergot d'entraînement toujours au même endroit). Sert avant le taraudage rigide sur certaines commandes, pour les têtes d'alésage à orientation, et pour le changement d'outil sur les broches à entraînement à ergot. Code fortement dépendant du constructeur : vérifier dans le manuel de la machine.",
  },
  {
    code: "M41 / M42",
    nom: "Gamme de broche (lente / rapide)",
    famille: "Broche",
    texte:
      "Sélectionne la gamme mécanique de la broche quand la machine en possède plusieurs : petit pignon grand couple (M41) ou grand pignon grande vitesse (M42). La gamme découle de la Vc visée et du régime calculé dans l'onglet Calculateur : petit pignon pour les gros diamètres et fortes passes, grand pignon pour les petits outils à haut régime. Le changement de gamme s'accompagne souvent d'un arrêt de broche automatique. Numérotation variable selon les constructeurs (M40 à M44 parfois).",
    syntaxe: "M41   (gamme couple)   /   M42   (gamme vitesse)",
  },
  {
    code: "M06",
    nom: "Changement d'outil",
    famille: "Outils et accessoires",
    texte:
      "Exécute le changement vers l'outil T programmé. Selon la machine : le T peut être présélectionné en avance (préparation du prochain outil pendant l'usinage), le changeur exécute des mouvements de dégagement automatiques, la broche et l'arrosage s'arrêtent automatiquement ou non. Réflexes : position sûre avant le changement (souvent G00 G53 Z0), cohérence entre le T appelé et les correcteurs H et D qui suivront.",
    syntaxe: "T07 M06   (appel et changement de l'outil 7)",
  },
  {
    code: "M07 / M08",
    nom: "Arrosage : second circuit / arrosage normal",
    famille: "Outils et accessoires",
    texte:
      "M08 lance l'arrosage normal (jet sous la table, flood). M07 lance le second circuit disponible selon la machine : brume d'huile, gicleurs orientés, arrosage haute pression. Le choix dépend de l'opération et de la matière : la brume convient bien à l'aluminium et aux vitesses élevées, l'arrosage généreux s'impose sur l'inox et le titane (voir les conseils matière de l'onglet Calculateur).",
  },
  {
    code: "M09",
    nom: "Arrêt de l'arrosage",
    famille: "Outils et accessoires",
    texte:
      "Coupe l'arrosage. Souvent appelé automatiquement par M00, M02 et M30 selon le paramétrage de la machine : le vérifier si l'arrosage doit continuer pendant un arrêt programmé (par exemple pour ne pas perdre la pression en haute pression).",
  },
  {
    code: "M10 / M11",
    nom: "Bridage / débridage d'accessoire",
    famille: "Outils et accessoires",
    texte:
      "Codes constructeur pour brider (M10) ou débrider (M11) un accessoire : axe 4, plateau à brides hydrauliques, porte-pièce. Leur action exacte dépend entièrement de la machine : ces codes sont à vérifier dans le manuel constructeur avant toute utilisation.",
  },
  {
    code: "M98 / M99",
    nom: "Appel et retour de sous-programme",
    famille: "Outils et accessoires",
    texte:
      "M98 Pxxxx appelle le sous-programme Oxxxx : le motif y est programmé une fois (rangée de trous, contour répété, famille de pièces) et M99 termine le sous-programme en rendant la main au programme appelant, à la suite du bloc d'appel. Selon les commandes, P code aussi le nombre de répétitions (par exemple P51007 = 5 fois le programme O1007) ou un second mot donne les répétitions. Imbrication limitée (typiquement 4 niveaux). Attention : un M99 dans le programme principal fait boucler le programme, comportement parfois voulu en production.",
    syntaxe: "M98 P1007\n(dans O1007 : le motif, terminé par M99)",
  },
];

// Carte d'un code : en-tête toujours visible, contenu repliable (accordéon).
// Chaque carte gère son propre état d'ouverture, indépendamment des autres.
function CarteCode(props: { c: CodeDoc }) {
  const c = props.c;
  const [ouvert, setOuvert] = useState(false);
  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
      <button
        onClick={() => setOuvert(!ouvert)}
        aria-expanded={ouvert}
        className="flex w-full flex-wrap items-baseline gap-2 text-left"
      >
        <span className="font-mono text-lg font-bold text-amber-300">
          {ouvert ? "▾" : "▸"} {c.code}
        </span>
        <span className="text-sm font-medium text-slate-200">{c.nom}</span>
        {c.modal ? (
          <span className="rounded-full border border-slate-600 px-2 py-0.5 text-[10px] text-slate-400">
            {c.modal}
          </span>
        ) : null}
        <span className="ml-auto text-[11px] text-slate-500">
          {ouvert ? "replier" : "déplier"}
        </span>
      </button>
      {ouvert ? (
        <div>
          <p className="mt-2 text-xs leading-relaxed text-slate-300">{c.texte}</p>
          {c.syntaxe ? (
            <div className="mt-2 whitespace-pre-line rounded-xl border border-slate-700/60 bg-slate-800/60 p-2.5 font-mono text-[11px] text-slate-100">
              {c.syntaxe}
            </div>
          ) : null}
          {c.pieges && c.pieges.length > 0 ? (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-[11px] leading-relaxed text-amber-200/80">
              {c.pieges.map((p, i) => (
                <li key={i}>{p}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

// Liste filtrable, groupée par famille en conservant l'ordre
function ListeCodes(props: { codes: CodeDoc[] }) {
  const [q, setQ] = useState("");
  const f = q.trim().toLowerCase();
  const liste = props.codes.filter(
    (c) => !f || c.code.toLowerCase().includes(f) || c.nom.toLowerCase().includes(f)
  );
  const familles: string[] = [];
  for (const c of liste) {
    if (!familles.includes(c.famille)) familles.push(c.famille);
  }
  return (
    <div>
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Filtrer (ex : G84, taraudage, broche...)"
        className="mb-4 w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-slate-100 outline-none focus:border-amber-400"
      />
      {familles.map((fam) => (
        <div key={fam} className="mb-2">
          <div className="mb-2 mt-3 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            {fam}
          </div>
          <div className="space-y-3">
            {liste
              .filter((c) => c.famille === fam)
              .map((c) => (
                <CarteCode key={c.code} c={c} />
              ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function AideGCode() {
  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-200">
        <b>Dialecte ISO / Fanuc.</b> Les descriptions suivent le dialecte ISO le
        plus répandu (Fanuc, compatible Haas, Mazatrol ISO...). Siemens
        (Sinumerik), Heidenhain ou NUM utilisent des syntaxes différentes,
        surtout pour les cycles (G71, G76...). Le manuel de votre machine prime
        toujours sur cet aide-mémoire.
      </div>
      <ListeCodes codes={GCODES} />
    </div>
  );
}

function AideMCode() {
  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-200">
        <b>Codes machine.</b> Les M-codes sont plus spécifiques au constructeur
        que les G-codes : M10/M11, M19 ou les gammes de broche varient
        fortement d'une machine à l'autre. Les descriptions ci-dessous donnent
        le sens général, à confirmer dans le manuel de votre machine.
      </div>
      <ListeCodes codes={MCODES} />
    </div>
  );
}

// Coquille de l'onglet Aide-mémoire : sous-onglets internes
function AideMemoire() {
  const [sousOnglet, setSousOnglet] = useState<"formules" | "gcode" | "mcode">(
    "formules"
  );
  return (
    <div>
      <div className="mb-4 flex flex-wrap gap-2">
        <button
          onClick={() => setSousOnglet("formules")}
          className={
            "rounded-lg border px-4 py-1.5 text-sm font-medium transition " +
            (sousOnglet === "formules"
              ? "border-amber-400 bg-amber-400/10 text-amber-300"
              : "border-slate-700 bg-slate-800/50 text-slate-300 hover:border-slate-500")
          }
        >
          Formules
        </button>
        <button
          onClick={() => setSousOnglet("gcode")}
          className={
            "rounded-lg border px-4 py-1.5 text-sm font-medium transition " +
            (sousOnglet === "gcode"
              ? "border-amber-400 bg-amber-400/10 text-amber-300"
              : "border-slate-700 bg-slate-800/50 text-slate-300 hover:border-slate-500")
          }
        >
          G-code
        </button>
        <button
          onClick={() => setSousOnglet("mcode")}
          className={
            "rounded-lg border px-4 py-1.5 text-sm font-medium transition " +
            (sousOnglet === "mcode"
              ? "border-amber-400 bg-amber-400/10 text-amber-300"
              : "border-slate-700 bg-slate-800/50 text-slate-300 hover:border-slate-500")
          }
        >
          M-code
        </button>
      </div>
      {sousOnglet === "formules" && <AideFormules />}
      {sousOnglet === "gcode" && <AideGCode />}
      {sousOnglet === "mcode" && <AideMCode />}
    </div>
  );
}

/* =========================================================================
   BASE MATIÈRES ÉDITABLE (persistance dans le navigateur)

   Principe : MATIERES (couche 1) reste la base « d'usine », jamais modifiée
   à l'exécution. L'édition travaille sur une copie tenue dans un état React
   et enregistrée dans localStorage. Au chargement : copie sauvegardée si
   elle existe et si elle est valide, sinon base d'usine.

   Même logique de séparation que le reste de l'app :
   - persistance : lire/écrire localStorage, toujours gardé par try/catch car
     l'environnement d'exécution (iframe) peut l'interdire. Aucune UI ici.
   - hook         : détient l'état ; toute modification passe par une action
     unique qui change l'état ET tente la sauvegarde au même endroit.
   - éditeur (UI) : ne touche jamais au stockage, il appelle le hook.
   ========================================================================= */

const CLE_STOCKAGE = "assistant-coupe-matieres-v1";

/* Contrôle défensif d'une liste lue du stockage : localStorage peut contenir
   n'importe quoi (ancienne version, données corrompues). Si un seul champ
   manque ou n'est pas du bon type, on ignore la sauvegarde et on retombe
   sur la base d'usine plutôt que de planter le calculateur. */
function estMatiereValide(x: unknown): x is Matiere {
  const m = x as Partial<Matiere>;
  const plageOk = (p: unknown) =>
    Array.isArray(p) &&
    p.length === 2 &&
    p.every((v) => typeof v === "number" && Number.isFinite(v));
  return (
    typeof x === "object" &&
    x !== null &&
    typeof m.id === "string" &&
    m.id !== "" &&
    typeof m.nom === "string" &&
    m.nom !== "" &&
    typeof m.famille === "string" &&
    m.famille !== "" &&
    plageOk(m.vcHSS) &&
    plageOk(m.vcCarbure) &&
    plageOk(m.vcRevetu) &&
    plageOk(m.fz) &&
    plageOk(m.fTour) &&
    plageOk(m.fnCoef) &&
    typeof m.kc === "number" &&
    Number.isFinite(m.kc) &&
    m.kc > 0 &&
    typeof m.refroidissement === "string" &&
    Array.isArray(m.notes) &&
    m.notes.every((n) => typeof n === "string")
  );
}

/* Lecture : null si rien de sauvegardé, stockage indisponible ou données
   invalides. null = utiliser la base d'usine MATIERES. */
function lireMatieresSauvees(): Matiere[] | null {
  try {
    const brut = window.localStorage.getItem(CLE_STOCKAGE);
    if (!brut) return null;
    const liste: unknown = JSON.parse(brut);
    if (Array.isArray(liste) && liste.length > 0 && liste.every(estMatiereValide)) {
      return liste as Matiere[];
    }
    return null;
  } catch {
    return null;
  }
}

/* Écriture : false si le stockage a refusé (navigation privée, iframe
   restreinte, quota dépassé). L'app affiche alors un avertissement. */
function ecrireMatieresSauvees(liste: Matiere[]): boolean {
  try {
    window.localStorage.setItem(CLE_STOCKAGE, JSON.stringify(liste));
    return true;
  } catch {
    return false;
  }
}

/* Hook : source de vérité de la base matières pour toute l'app. */
function useMatieres() {
  // Initialisation paresseuse : lue UNE fois, au premier rendu.
  // MATIERES n'est JAMAIS modifiée : chaque édition crée de nouveaux objets,
  // pour que « restaurer » redonne toujours la base d'usine intacte.
  const [matieres, setMatieres] = useState<Matiere[]>(() =>
    lireMatieresSauvees() ?? MATIERES
  );
  // null = pas encore testé ; false = stockage refusé (à signaler à l'UI).
  const [stockageOk, setStockageOk] = useState<boolean | null>(() => {
    try {
      window.localStorage.getItem(CLE_STOCKAGE);
      return true;
    } catch {
      return false;
    }
  });

  /* Point de passage unique de toute modification : nouvel état + essai de
     sauvegarde. Impossible d'oublier l'un des deux. */
  const modifierListe = (nouvelle: Matiere[]) => {
    setMatieres(nouvelle);
    setStockageOk(ecrireMatieresSauvees(nouvelle));
  };

  const restaurer = () => {
    setMatieres(MATIERES);
    setStockageOk(ecrireMatieresSauvees(MATIERES));
  };

  return { matieres, modifierListe, restaurer, stockageOk };
}

/* ----- Éditeur : brouillon de saisie ----- */

/* Les champs numériques sont tenus en chaînes de caractères : l'utilisateur
   peut taper « 0,05 » avec une virgule, ou vider un champ en cours de
   frappe. La conversion et la validation n'ont lieu qu'à l'enregistrement,
   ce qui évite de corrompre le calculateur avec une saisie à moitié faite. */
interface Brouillon {
  nom: string;
  famille: string; // valeur du select ; "__nouvelle__" = saisie libre
  nouvelleFamille: string;
  vcHSS: [string, string];
  vcCarbure: [string, string];
  vcRevetu: [string, string];
  fz: [string, string];
  fTour: [string, string];
  fnCoef: [string, string];
  kc: string;
  refroidissement: string;
  notes: string; // une note par ligne
}

/* Conversion chaîne -> nombre ; accepte la virgule décimale française. */
function numFr(s: string): number | null {
  const t = s.trim().replace(",", ".");
  if (t === "") return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

const familleFinale = (b: Brouillon): string =>
  b.famille === "__nouvelle__" ? b.nouvelleFamille.trim() : b.famille;

function validerBrouillon(b: Brouillon): string[] {
  const err: string[] = [];
  if (!b.nom.trim()) err.push("Le nom est obligatoire.");
  if (!familleFinale(b)) err.push("La famille est obligatoire.");
  const plages: [string, [string, string]][] = [
    ["Vc HSS", b.vcHSS],
    ["Vc carbure", b.vcCarbure],
    ["Vc carbure revêtu", b.vcRevetu],
    ["Avance fz (fraisage)", b.fz],
    ["Avance f (tournage)", b.fTour],
    ["Coefficient fn (perçage)", b.fnCoef],
  ];
  for (const [nom, p] of plages) {
    const lo = numFr(p[0]);
    const hi = numFr(p[1]);
    if (lo === null || hi === null) {
      err.push(nom + " : deux valeurs numériques requises.");
    } else if (lo < 0 || hi <= 0) {
      err.push(nom + " : les valeurs doivent être positives.");
    } else if (lo > hi) {
      err.push(nom + " : le minimum dépasse le maximum.");
    }
  }
  const kc = numFr(b.kc);
  if (kc === null || kc <= 0) err.push("kc (N/mm²) : valeur positive requise.");
  return err;
}

function brouillonDepuis(m: Matiere): Brouillon {
  const s = (p: Plage) => [String(p[0]), String(p[1])] as [string, string];
  return {
    nom: m.nom,
    famille: m.famille,
    nouvelleFamille: "",
    vcHSS: s(m.vcHSS),
    vcCarbure: s(m.vcCarbure),
    vcRevetu: s(m.vcRevetu),
    fz: s(m.fz),
    fTour: s(m.fTour),
    fnCoef: s(m.fnCoef),
    kc: String(m.kc),
    refroidissement: m.refroidissement,
    notes: m.notes.join("\n"),
  };
}

function brouillonVersMatiere(b: Brouillon, id: string): Matiere {
  const p = (v: [string, string]): Plage => [numFr(v[0]) ?? 0, numFr(v[1]) ?? 0];
  return {
    id,
    nom: b.nom.trim(),
    famille: familleFinale(b),
    vcHSS: p(b.vcHSS),
    vcCarbure: p(b.vcCarbure),
    vcRevetu: p(b.vcRevetu),
    fz: p(b.fz),
    fTour: p(b.fTour),
    fnCoef: p(b.fnCoef),
    kc: numFr(b.kc) ?? 0,
    refroidissement: b.refroidissement.trim(),
    notes: b.notes.split("\n").map((n) => n.trim()).filter((n) => n !== ""),
  };
}

/* Identifiant unique dérivé du nom : « Acier spécial » -> acier-special,
   puis acier-special-2 si déjà pris. Lisible et stable, donc partageable
   entre sessions. */
function idUnique(liste: Matiere[], nom: string): string {
  const base =
    nom
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "matiere";
  let id = base;
  let i = 2;
  while (liste.some((m) => m.id === id)) id = base + "-" + i++;
  return id;
}

/* Champ texte de l'éditeur (la valeur reste une chaîne tant que le
   brouillon n'est pas enregistré). */
function SaisieTexte(props: {
  label: string;
  valeur: string;
  onChange: (v: string) => void;
  indice?: string;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-[11px] font-medium text-slate-400">
        {props.label}
      </span>
      <input
        type="text"
        inputMode={props.indice ? "decimal" : "text"}
        value={props.valeur}
        onChange={(e) => props.onChange(e.target.value)}
        placeholder={props.indice}
        className="w-full rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-sm text-slate-100 outline-none focus:border-amber-400"
      />
    </label>
  );
}

/* Une ligne « plage » : deux champs min / max côte à côte. */
function SaisiePlage(props: {
  label: string;
  unite: string;
  valeur: [string, string];
  onChange: (v: [string, string]) => void;
}) {
  return (
    <div>
      <span className="mb-1 block text-[11px] font-medium text-slate-400">
        {props.label} <span className="text-slate-500">({props.unite})</span>
      </span>
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-1.5">
        <input
          type="text"
          inputMode="decimal"
          value={props.valeur[0]}
          onChange={(e) => props.onChange([e.target.value, props.valeur[1]])}
          className="w-full rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-sm text-slate-100 outline-none focus:border-amber-400"
        />
        <span className="text-xs text-slate-500">à</span>
        <input
          type="text"
          inputMode="decimal"
          value={props.valeur[1]}
          onChange={(e) => props.onChange([props.valeur[0], e.target.value])}
          className="w-full rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-sm text-slate-100 outline-none focus:border-amber-400"
        />
      </div>
    </div>
  );
}

/* Onglet « Matériaux » : liste groupée par famille + éditeur complet. */
function GestionMatieres(props: {
  matieres: Matiere[];
  modifierListe: (l: Matiere[]) => void;
  restaurer: () => void;
  stockageOk: boolean | null;
}) {
  const { matieres, modifierListe, restaurer, stockageOk } = props;

  /* Edition en cours : id de la matière remplacée, ou null pour une
     création, ou undefined quand on affiche la liste. */
  const [idEnCours, setIdEnCours] = useState<string | null | undefined>(
    undefined
  );
  const [brouillon, setBrouillon] = useState<Brouillon | null>(null);
  const [erreurs, setErreurs] = useState<string[]>([]);
  const [aSupprimer, setASupprimer] = useState<string | null>(null);
  const [confirmerReset, setConfirmerReset] = useState(false);

  const familles = Array.from(new Set(matieres.map((m) => m.famille)));
  // Le select de famille propose les 6 familles d'usine + celles créées.
  const famillesSelect = Array.from(new Set([...FAMILLES, ...familles]));

  const debuterCreation = () => {
    setIdEnCours(null);
    setErreurs([]);
    setBrouillon({
      nom: "",
      famille: famillesSelect[0],
      nouvelleFamille: "",
      vcHSS: ["", ""],
      vcCarbure: ["", ""],
      vcRevetu: ["", ""],
      fz: ["", ""],
      fTour: ["", ""],
      fnCoef: ["", ""],
      kc: "",
      refroidissement: "",
      notes: "",
    });
  };

  const debuterModification = (m: Matiere) => {
    setIdEnCours(m.id);
    setErreurs([]);
    setBrouillon(brouillonDepuis(m));
  };

  const dupliquer = (m: Matiere) => {
    const b = brouillonDepuis(m);
    b.nom = m.nom + " (copie)";
    setIdEnCours(null); // la copie sera une création, pas un remplacement
    setErreurs([]);
    setBrouillon(b);
  };

  const enregistrer = () => {
    if (!brouillon) return;
    const e = validerBrouillon(brouillon);
    setErreurs(e);
    if (e.length > 0) return;
    const finale = brouillonVersMatiere(
      brouillon,
      idEnCours ?? idUnique(matieres, brouillon.nom)
    );
    modifierListe(
      idEnCours === null
        ? [...matieres, finale]
        : matieres.map((m) => (m.id === idEnCours ? finale : m))
    );
    setBrouillon(null);
    setIdEnCours(undefined);
  };

  const supprimer = (id: string) => {
    // Refuser de vider la base : le calculateur doit toujours avoir une matière.
    if (matieres.length <= 1) return;
    modifierListe(matieres.filter((m) => m.id !== id));
    setASupprimer(null);
  };

  const maj = (patch: Partial<Brouillon>) => {
    if (brouillon) setBrouillon({ ...brouillon, ...patch });
  };

  /* ----- Vue édition : le formulaire remplace la liste ----- */
  if (brouillon) {
    return (
      <section className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-300">
            {idEnCours === null
              ? "Nouvelle matière"
              : "Modifier : " + brouillon.nom}
          </h2>
          <button
            onClick={() => setBrouillon(null)}
            className="rounded-lg border border-slate-700 bg-slate-800/50 px-3 py-1 text-xs text-slate-300 hover:border-slate-500"
          >
            Retour à la liste
          </button>
        </div>

        <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
          <div className="space-y-3">
            <SaisieTexte
              label="Nom"
              valeur={brouillon.nom}
              onChange={(v) => maj({ nom: v })}
              indice="ex. Acier C45 traité"
            />

            {/* Famille : select, avec option de création libre */}
            <div>
              <span className="mb-1 block text-[11px] font-medium text-slate-400">
                Famille
              </span>
              <select
                value={brouillon.famille}
                onChange={(e) => maj({ famille: e.target.value })}
                className="w-full rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-sm text-slate-100 outline-none focus:border-amber-400"
              >
                {famillesSelect.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
                <option value="__nouvelle__">+ Nouvelle famille...</option>
              </select>
              {brouillon.famille === "__nouvelle__" && (
                <div className="mt-2">
                  <SaisieTexte
                    label="Nom de la nouvelle famille"
                    valeur={brouillon.nouvelleFamille}
                    onChange={(v) => maj({ nouvelleFamille: v })}
                  />
                </div>
              )}
            </div>

            <SaisiePlage
              label="Vc acier rapide (HSS)"
              unite="m/min"
              valeur={brouillon.vcHSS}
              onChange={(v) => maj({ vcHSS: v })}
            />
            <SaisiePlage
              label="Vc carbure nu"
              unite="m/min"
              valeur={brouillon.vcCarbure}
              onChange={(v) => maj({ vcCarbure: v })}
            />
            <SaisiePlage
              label="Vc carbure revêtu"
              unite="m/min"
              valeur={brouillon.vcRevetu}
              onChange={(v) => maj({ vcRevetu: v })}
            />
            <SaisiePlage
              label="Avance fz fraisage (donnée fraise Ø10)"
              unite="mm/dent"
              valeur={brouillon.fz}
              onChange={(v) => maj({ fz: v })}
            />
            <SaisiePlage
              label="Avance f tournage"
              unite="mm/tr"
              valeur={brouillon.fTour}
              onChange={(v) => maj({ fTour: v })}
            />
            <SaisiePlage
              label="Coefficient fn perçage (fn = coef × Ø)"
              unite="mm/tr par mm de Ø"
              valeur={brouillon.fnCoef}
              onChange={(v) => maj({ fnCoef: v })}
            />
            <div className="grid grid-cols-2 gap-3">
              <SaisieTexte
                label="Pression spécifique kc"
                indice="N/mm²"
                valeur={brouillon.kc}
                onChange={(v) => maj({ kc: v })}
              />
              <SaisieTexte
                label="Refroidissement"
                valeur={brouillon.refroidissement}
                onChange={(v) => maj({ refroidissement: v })}
              />
            </div>
            <div>
              <span className="mb-1 block text-[11px] font-medium text-slate-400">
                Notes atelier (une note par ligne)
              </span>
              <textarea
                value={brouillon.notes}
                onChange={(e) => maj({ notes: e.target.value })}
                rows={4}
                className="w-full rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-sm text-slate-100 outline-none focus:border-amber-400"
              />
            </div>
          </div>

          {/* Aide en ligne : la signification de chaque champ */}
          <div className="space-y-2.5 rounded-xl border border-slate-700/60 bg-slate-800/40 p-3 text-[11px] leading-relaxed text-slate-400">
            <div>
              <b className="text-slate-300">Vc</b> : plage de vitesse de coupe
              selon la classe d'outil. Le curseur du calculateur se déplace
              dans cette plage.
            </div>
            <div>
              <b className="text-slate-300">fz</b> : avance par dent donnée pour
              une fraise Ø10. Le calculateur l'ajuste selon le diamètre réel.
            </div>
            <div>
              <b className="text-slate-300">fn</b> : l'avance de perçage croît
              avec le diamètre, c'est pourquoi on stocke un coefficient et pas
              une valeur fixe.
            </div>
            <div>
              <b className="text-slate-300">kc</b> : pression spécifique de
              coupe, estimation à ±30 %, utilisée pour la puissance machine.
            </div>
            <div>
              La virgule décimale française est acceptée : « 0,05 » = 0.05.
            </div>
          </div>
        </div>

        {erreurs.length > 0 && (
          <div className="mt-4 rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-200">
            <div className="mb-1 font-semibold">Enregistrement impossible :</div>
            <ul className="list-disc space-y-0.5 pl-4">
              {erreurs.map((e, i) => (
                <li key={i}>{e}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-4 flex gap-2">
          <button
            onClick={enregistrer}
            className="rounded-lg border border-amber-400 bg-amber-400/10 px-4 py-1.5 text-sm font-medium text-amber-300 transition hover:bg-amber-400/20"
          >
            Enregistrer
          </button>
          <button
            onClick={() => setBrouillon(null)}
            className="rounded-lg border border-slate-700 bg-slate-800/50 px-4 py-1.5 text-sm text-slate-300 transition hover:border-slate-500"
          >
            Annuler
          </button>
        </div>
      </section>
    );
  }

  /* ----- Vue liste ----- */
  return (
    <section className="space-y-4">
      <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-300">
              Base matières ({matieres.length} matière
              {matieres.length > 1 ? "s" : ""})
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Ajoutez vos nuances atelier, dupliquez une matière proche et
              ajustez ses plages. Les changements s'appliquent immédiatement
              au calculateur.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              onClick={debuterCreation}
              className="rounded-lg border border-amber-400 bg-amber-400/10 px-3 py-1.5 text-xs font-medium text-amber-300 transition hover:bg-amber-400/20"
            >
              + Ajouter une matière
            </button>
            {confirmerReset ? (
              <button
                onClick={() => {
                  restaurer();
                  setConfirmerReset(false);
                  setASupprimer(null);
                }}
                className="rounded-lg border border-red-500 bg-red-500/10 px-3 py-1.5 text-xs font-medium text-red-300"
                title="Efface les personnalisations et rétablit les matières d'origine"
              >
                Confirmer la restauration ?
              </button>
            ) : (
              <button
                onClick={() => setConfirmerReset(true)}
                className="rounded-lg border border-slate-700 bg-slate-800/50 px-3 py-1.5 text-xs text-slate-300 transition hover:border-slate-500"
              >
                Restaurer la base d'origine
              </button>
            )}
          </div>
        </div>

        {/* Persistance : avertir franchement si le navigateur refuse */}
        {stockageOk === false ? (
          <div className="mt-3 rounded-xl border border-red-500/40 bg-red-500/10 p-2.5 text-xs text-red-200">
            Stockage indisponible dans cet environnement : vos modifications
            restent actives pendant la session mais seront perdues à la
            fermeture. (Navigation privée ou restriction du navigateur.)
          </div>
        ) : (
          <p className="mt-2 text-[11px] text-slate-500">
            Les modifications sont enregistrées dans ce navigateur
            (localStorage). « Restaurer la base d'origine » rétablit les
            matières d'usine.
          </p>
        )}
      </div>

      {/* Liste groupée par famille */}
      <div className="space-y-4">
        {familles.map((fam) => (
          <div
            key={fam}
            className="rounded-2xl border border-slate-800 bg-slate-900 p-4"
          >
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
              {fam}
            </h3>
            <div className="space-y-2">
              {matieres
                .filter((m) => m.famille === fam)
                .map((m) => (
                  <div
                    key={m.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-700/60 bg-slate-800/40 p-2.5"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium text-slate-200">
                        {m.nom}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Vc carbure : {m.vcCarbure[0]} à {m.vcCarbure[1]} m/min ;
                        kc {m.kc} N/mm²
                      </div>
                    </div>
                    <div className="flex shrink-0 gap-1.5">
                      <button
                        onClick={() => debuterModification(m)}
                        className="rounded-lg border border-slate-600 px-2.5 py-1 text-[11px] font-medium text-slate-200 transition hover:border-amber-400 hover:text-amber-300"
                      >
                        Modifier
                      </button>
                      <button
                        onClick={() => dupliquer(m)}
                        className="rounded-lg border border-slate-600 px-2.5 py-1 text-[11px] font-medium text-slate-200 transition hover:border-amber-400 hover:text-amber-300"
                      >
                        Dupliquer
                      </button>
                      {aSupprimer === m.id ? (
                        <button
                          onClick={() => supprimer(m.id)}
                          className="rounded-lg border border-red-500 bg-red-500/10 px-2.5 py-1 text-[11px] font-medium text-red-300"
                        >
                          Confirmer ?
                        </button>
                      ) : (
                        <button
                          onClick={() => setASupprimer(m.id)}
                          disabled={matieres.length <= 1}
                          className="rounded-lg border border-slate-600 px-2.5 py-1 text-[11px] font-medium text-slate-400 transition hover:border-red-400 hover:text-red-300 disabled:opacity-40"
                        >
                          Supprimer
                        </button>
                      )}
                    </div>
                  </div>
                ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

/* =========================================================================
   QUIZ D'ATELIER
   Questions à choix pour ancrer les notions de l'app. Règle de cohérence :
   chaque réponse s'appuie sur les données de l'app elle-même (tables IT,
   tableau de filetage, aide-mémoire G/M-code). Une question du quiz qui
   contredirait une fiche de l'app serait un bug, pas une nuance.
   ========================================================================= */

type DomaineQuiz = "Coupe" | "Programmation" | "Tolérances" | "Filetage";

interface QuestionQuiz {
  domaine: DomaineQuiz;
  q: string;
  choix: string[];
  bonne: number; // index de la bonne réponse dans choix (0 à 3)
  expl: string;
}

const DOMAINES_QUIZ: DomaineQuiz[] = [
  "Coupe",
  "Programmation",
  "Tolérances",
  "Filetage",
];

const QUIZ: QuestionQuiz[] = [
  /* ----- Coupe ----- */
  {
    domaine: "Coupe",
    q: "Quelle formule donne le régime broche n (tr/min) ?",
    choix: [
      "n = Vc × π × D / 1000",
      "n = Vc × 1000 / (π × D)",
      "n = π × D / (Vc × 1000)",
      "n = Vc × D / 1000",
    ],
    bonne: 1,
    expl:
      "Vc est en m/min, D en mm : le ×1000 convertit les mètres en millimètres pour que la formule soit homogène. Voir l'aide-mémoire, onglet Formules.",
  },
  {
    domaine: "Coupe",
    q: "En fraisage, la vitesse d'avance table Vf vaut :",
    choix: [
      "Vf = n × fz",
      "Vf = n × z × fz",
      "Vf = fz × z",
      "Vf = n / (z × fz)",
    ],
    bonne: 1,
    expl:
      "n tours/min × z dents par tour × fz mm/dent = mm/min. Oublier le nombre de dents est l'erreur classique du débutant.",
  },
  {
    domaine: "Coupe",
    q: "Une avance par dent fz inférieure à 0,03 mm provoque plutôt :",
    choix: [
      "un copeau trop épais qui casse l'outil",
      "un frottement au lieu d'une coupe : usure abrasive rapide",
      "un meilleur état de surface",
      "une charge broche excessive",
    ],
    bonne: 1,
    expl:
      "Sous une certaine épaisseur, le tranchant ne coupe plus, il frotte et s'use. Le calculateur de l'app affiche cet avertissement.",
  },
  {
    domaine: "Coupe",
    q: "En perçage, l'avance fn est :",
    choix: [
      "fixe, indépendante du foret",
      "proportionnelle au Ø du foret (fn = coef × Ø)",
      "proportionnelle à la profondeur",
      "proportionnelle à la Vc",
    ],
    bonne: 1,
    expl:
      "Un gros foret a plus de matière au taillant et supporte plus d'avance : c'est pour ça que la base stocke un coefficient, pas une valeur figée.",
  },
  {
    domaine: "Coupe",
    q: "Vous doublez la profondeur de passe ap (Vc et avances inchangées). La puissance de coupe Pc :",
    choix: [
      "double",
      "est divisée par deux",
      "ne change pas",
      "quadruple",
    ],
    bonne: 0,
    expl:
      "Q = ap × ae × Vf : le volume enlevé double, et Pc = Q × kc / 60000 le double avec lui. C'est le sens de la jauge de charge du calculateur.",
  },
  {
    domaine: "Coupe",
    q: "La charge machine au-delà de 80 % de la puissance broche est déconseillée parce que :",
    choix: [
      "la broche s'arrête net à 81 %",
      "il n'y a plus de réserve pour les variations de matière et de copeau",
      "le variateur chauffe le liquide de coupe",
      "c'est une norme ISO imposée",
    ],
    bonne: 1,
    expl:
      "La charge réelle oscille en permanence : sans réserve, chaque dureté locale fait caler ou souffrir la broche. L'app l'explique sous sa jauge.",
  },
  /* ----- Programmation ----- */
  {
    domaine: "Programmation",
    q: "Le G00 correspond à :",
    choix: [
      "une interpolation linéaire en coupe",
      "un positionnement rapide, jamais en coupe",
      "un cycle de perçage",
      "un retour au point d'origine machine",
    ],
    bonne: 1,
    expl:
      "G00 déplace les axes à la vitesse maximale de la machine : positionnement uniquement, la coupe se fait en G01/G02/G03.",
  },
  {
    domaine: "Programmation",
    q: "G01 est actif. Le bloc suivant ne contient que des coordonnées X, Y, Z. Que fait la machine ?",
    choix: [
      "elle accélère en rapide vers ces points",
      "elle avance en travail (vitesse F) vers ces points",
      "elle ignore le bloc : G01 n'est pas répété",
      "elle exécute un cycle de perçage",
    ],
    bonne: 1,
    expl:
      "G01 est modal : il reste actif tant qu'un code du même groupe (G00, G02, G03...) n'est pas appelé. Un bloc de coordonnées seul continue en travail.",
  },
  {
    domaine: "Programmation",
    q: "Quel cycle faut-il pour un perçage profond avec évacuation des copeaux par paliers ?",
    choix: ["G81", "G83", "G54", "M08"],
    bonne: 1,
    expl:
      "G83 remonte le foret hors du trou à chaque palier pour évacuer les copeaux (débourrage). G81 est le cycle simple, sans retrait intermédiaire.",
  },
  {
    domaine: "Programmation",
    q: "M03 signifie :",
    choix: [
      "broche en sens horaire",
      "broche en sens anti-horaire",
      "arrêt de broche",
      "changement d'outil",
    ],
    bonne: 0,
    expl:
      "M03 lance la broche en sens horaire, sens normal de coupe pour un outil à droite. M04 est l'inverse, M05 l'arrêt.",
  },
  {
    domaine: "Programmation",
    q: "M08 commande :",
    choix: [
      "l'arrêt de l'arrosage",
      "l'arrosage normal",
      "l'ouverture de la porte",
      "la fin de programme",
    ],
    bonne: 1,
    expl:
      "M08 lance l'arrosage normal (flood). M09 l'arrête. M07 active le second circuit selon la machine (brume, gicleurs).",
  },
  {
    domaine: "Programmation",
    q: "Le G54 sert à :",
    choix: [
      "déclarer la vitesse de broche",
      "appeler le décalage d'origine pièce n°1",
      "activer la compensation d'outil",
      "programmer une temporisation",
    ],
    bonne: 1,
    expl:
      "G54 appelle le jeu de décalages mémorisé qui relie le zéro programme au zéro machine. G55, G56... appellent les suivants.",
  },
  /* ----- Tolérances ----- */
  {
    domaine: "Tolérances",
    q: "Dans Ø25 H7/g6, le H majuscule désigne :",
    choix: [
      "l'arbre",
      "l'alésage (le trou)",
      "la qualité de fabrication",
      "le jeu minimal",
    ],
    bonne: 1,
    expl:
      "Majuscule = alésage, minuscule = arbre. C'est la première règle de lecture de l'onglet Tolérances.",
  },
  {
    domaine: "Tolérances",
    q: "La position H pour un alésage signifie :",
    choix: [
      "écart supérieur nul (ES = 0)",
      "écart inférieur nul (EI = 0)",
      "zone centrée sur le nominal",
      "zone entièrement sous le nominal",
    ],
    bonne: 1,
    expl:
      "H : tout l'intervalle est au-dessus du nominal, de 0 à +IT. Symétriquement, h pour un arbre va de 0 à -IT.",
  },
  {
    domaine: "Tolérances",
    q: "Pour un Ø nominal de 25 mm (tranche 18-30), l'IT7 vaut :",
    choix: ["9 µm", "13 µm", "21 µm", "33 µm"],
    bonne: 2,
    expl:
      "La tranche 18-30 en IT7 donne 21 µm : H7 sur Ø25 va donc de 25,000 à 25,021 mm. Vérifiable dans le décodeur de l'onglet Tolérances.",
  },
  {
    domaine: "Tolérances",
    q: "Le jeu d'un ajustement se calcule :",
    choix: [
      "arbre − alésage",
      "alésage − arbre",
      "nominal − alésage",
      "moyenne des deux",
    ],
    bonne: 1,
    expl:
      "Jeu = alésage − arbre. Négatif, le même calcul mesure un serrage : c'est ce que fait le décodeur de l'app.",
  },
  {
    domaine: "Tolérances",
    q: "L'ajustement Ø25 H7/g6 est :",
    choix: [
      "serré (serrage garanti)",
      "avec jeu, guidage précis",
      "incertain : jeu ou serrage selon les pièces",
      "indémontable",
    ],
    bonne: 1,
    expl:
      "H7/g6 : jeu mini 7 µm, jeu maxi 41 µm sur Ø25. Toujours du jeu, mais peu : le classique du guidage précis.",
  },
  {
    domaine: "Tolérances",
    q: "La norme ISO 2768 (tolérances générales) s'applique :",
    choix: [
      "aux cotes du plan qui ne portent aucune tolérance indiquée",
      "à tous les ajustements H7",
      "aux filets uniquement",
      "aux cotes angulaires uniquement",
    ],
    bonne: 0,
    expl:
      "Sans tolérance sur le plan, la classe ISO 2768 (ex. m) fixe les limites par défaut selon la dimension. Une tolérance explicite prime toujours.",
  },
  /* ----- Filetage ----- */
  {
    domaine: "Filetage",
    q: "Avant-trou de taraudage pour un filetage ISO M8 (taraudage par coupe) :",
    choix: ["6,8 mm", "7,4 mm", "7,0 mm", "8,0 mm"],
    bonne: 0,
    expl:
      "Règle approchée : Ø nominal − pas, soit 8 − 1,25. Le tableau de l'onglet Filetage donne 6,8 mm.",
  },
  {
    domaine: "Filetage",
    q: "Le pas d'un filetage ISO M10 standard est :",
    choix: ["1,0 mm", "1,25 mm", "1,5 mm", "2,0 mm"],
    bonne: 2,
    expl:
      "M10 standard : pas 1,5 mm (le pas fin M10f a 1,25 mm). Les pas sont listés dans l'onglet Filetage.",
  },
  {
    domaine: "Filetage",
    q: "Un filet UNF par rapport à un UNC de même diamètre :",
    choix: [
      "a un pas plus fin",
      "a un pas plus gros",
      "est conique",
      "est métrique converti",
    ],
    bonne: 0,
    expl:
      "UNC = pas gros (Unified Coarse), UNF = pas fin (Unified Fine), mêmes Ø en pouces. Les deux familles sont dans l'onglet Filetage.",
  },
  {
    domaine: "Filetage",
    q: "Le filetage G (BSP) est :",
    choix: [
      "cylindrique, l'étanchéité vient d'un joint",
      "conique, l'étanchéité vient des filets",
      "un filet trapézoïdal",
      "réservé aux raccords hydrauliques haute pression",
    ],
    bonne: 0,
    expl:
      "G est le filet gaz cylindrique (parallèle) : l'étanchéité se fait sur portée/joint, pas sur le filet. Le Rp conique existe pour l'étanchéité sur filet.",
  },
  {
    domaine: "Filetage",
    q: "Le filetage NPT assure son étanchéité :",
    choix: [
      "sur la portée conique des flancs de filet",
      "par un joint plat au fond du trou",
      "par le fond de perçage",
      "il n'est jamais étanche seul",
    ],
    bonne: 0,
    expl:
      "NPT (américain) est conique : le serrage des flancs sur la portée conique fait l'étanchéité, souvent aidée par ruban ou pâte.",
  },
  {
    domaine: "Filetage",
    q: "Pour un filetage M8 formé par déformation (pas par coupe), l'avant-trou est d'environ :",
    choix: ["6,8 mm", "7,4 mm", "8,0 mm", "5,0 mm"],
    bonne: 1,
    expl:
      "Le roulage déplace la matière au lieu de l'enlever : l'avant-trou est plus proche du nominal. L'onglet Filetage affiche les deux valeurs côte à côte (coupe / déformation).",
  },
];

function Quiz() {
  const [domaine, setDomaine] = useState<DomaineQuiz | "Tous">("Tous");
  const [enCours, setEnCours] = useState(false);
  const [fini, setFini] = useState(false);
  const [idx, setIdx] = useState(0);
  const [score, setScore] = useState(0);
  const [repondu, setRepondu] = useState<number | null>(null);

  // Les questions sont lues dans l'ordre du tableau : pas de hasard,
  // pour que réviser soit reprendre les mêmes bases dans le même ordre.
  const questions =
    domaine === "Tous" ? QUIZ : QUIZ.filter((q) => q.domaine === domaine);
  const q = questions[Math.min(idx, questions.length - 1)];

  const lancer = () => {
    setEnCours(true);
    setFini(false);
    setIdx(0);
    setScore(0);
    setRepondu(null);
  };

  const choisir = (i: number) => {
    if (repondu !== null) return; // une seule réponse par question
    setRepondu(i);
    if (i === q.bonne) setScore((s) => s + 1);
  };

  const suivante = () => {
    if (idx + 1 >= questions.length) {
      setEnCours(false);
      setFini(true);
      setRepondu(null);
    } else {
      setIdx((i) => i + 1);
      setRepondu(null);
    }
  };

  const changerDomaine = (d: DomaineQuiz | "Tous") => {
    setDomaine(d);
    setEnCours(false);
    setFini(false);
    setRepondu(null);
  };

  /* Choix du domaine */
  if (!enCours && !fini) {
    return (
      <section className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
        <h2 className="text-sm font-semibold text-slate-100">
          Quiz d'atelier
        </h2>
        <p className="mt-1 text-xs text-slate-400">
          Les questions reprennent les données de l'app : formules, G/M-code,
          tolérances ISO 286 et filetage. Chaque réponse est expliquée, et
          renvoie à l'onglet concerné quand tu veux creuser.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {(["Tous", ...DOMAINES_QUIZ] as (DomaineQuiz | "Tous")[]).map((d) => (
            <button
              key={d}
              onClick={() => changerDomaine(d)}
              className={
                "rounded-lg border px-3 py-1.5 text-xs font-medium transition " +
                (domaine === d
                  ? "border-amber-400 bg-amber-400/10 text-amber-300"
                  : "border-slate-700 bg-slate-800/50 text-slate-300 hover:border-slate-500")
              }
            >
              {d === "Tous" ? "Tous domaines" : d}
            </button>
          ))}
        </div>
        <button
          onClick={lancer}
          className="mt-4 rounded-lg border border-amber-400 bg-amber-400/10 px-4 py-1.5 text-sm font-medium text-amber-300 transition hover:bg-amber-400/20"
        >
          Commencer ({questions.length} questions)
        </button>
      </section>
    );
  }

  /* Résultat */
  if (fini) {
    const pct = (score / questions.length) * 100;
    const verdict =
      pct >= 80
        ? "Solide. Tu maîtrises les bases de l'app."
        : pct >= 50
          ? "Correct, mais quelques révisions valent le coup."
          : "À revoir : reprends les onglets concernés, puis retente.";
    return (
      <section className="rounded-2xl border border-slate-800 bg-slate-900 p-4 text-center">
        <h2 className="text-sm font-semibold text-slate-100">Résultat</h2>
        <div className="mt-3 text-4xl font-bold text-amber-300">
          {score} / {questions.length}
        </div>
        <p className="mt-2 text-sm text-slate-300">{verdict}</p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <button
            onClick={lancer}
            className="rounded-lg border border-amber-400 bg-amber-400/10 px-4 py-1.5 text-sm font-medium text-amber-300 transition hover:bg-amber-400/20"
          >
            Recommencer
          </button>
          <button
            onClick={() => changerDomaine(domaine)}
            className="rounded-lg border border-slate-700 bg-slate-800/50 px-4 py-1.5 text-sm text-slate-300 transition hover:border-slate-500"
          >
            Changer de domaine
          </button>
        </div>
      </section>
    );
  }

  /* Question en cours */
  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
      <div className="mb-3 flex items-center justify-between text-xs">
        <span className="font-medium text-slate-400">
          Question {idx + 1} / {questions.length}
          <span className="ml-2 rounded-full border border-slate-700 px-2 py-0.5 text-[10px] text-slate-300">
            {q.domaine}
          </span>
        </span>
        <span className="text-slate-400">Score : {score}</span>
      </div>
      <p className="text-sm font-medium text-slate-100">{q.q}</p>
      <div className="mt-3 space-y-2">
        {q.choix.map((c, i) => {
          // Après réponse : la bonne en vert, la mauvaise choisie en rouge.
          const etat =
            repondu === null
              ? "inactif"
              : i === q.bonne
                ? "bonne"
                : i === repondu
                  ? "mauvaise"
                  : "neutre";
          const style =
            etat === "bonne"
              ? "border-emerald-400 bg-emerald-500/10 text-emerald-300"
              : etat === "mauvaise"
                ? "border-red-500 bg-red-500/10 text-red-200"
                : etat === "neutre"
                  ? "border-slate-700 bg-slate-800/40 text-slate-400"
                  : "border-slate-700 bg-slate-800/50 text-slate-200 hover:border-amber-400 hover:text-amber-300";
          return (
            <button
              key={i}
              onClick={() => choisir(i)}
              disabled={repondu !== null && etat === "neutre"}
              className={
                "w-full rounded-xl border p-2.5 text-left text-sm transition " +
                style
              }
            >
              {c}
            </button>
          );
        })}
      </div>
      {repondu !== null && (
        <div className="mt-3 rounded-xl border border-slate-700/60 bg-slate-800/40 p-3 text-xs leading-relaxed text-slate-300">
          <span
            className={
              "font-semibold " +
              (repondu === q.bonne ? "text-emerald-300" : "text-red-200")
            }
          >
            {repondu === q.bonne ? "Exact. " : "Non. "}
          </span>
          {q.expl}
        </div>
      )}
      {repondu !== null && (
        <button
          onClick={suivante}
          className="mt-3 rounded-lg border border-amber-400 bg-amber-400/10 px-4 py-1.5 text-sm font-medium text-amber-300 transition hover:bg-amber-400/20"
        >
          {idx + 1 >= questions.length ? "Voir le résultat" : "Question suivante"}
        </button>
      )}
    </section>
  );
}

/* =========================================================================
   THÈME CLAIR
   Stratégie : le code des composants n'est pas touché. Une classe
   « theme-clair » posée sur la racine sert de sélecteur d'ancrage, et
   cette feuille redéfinit les couleurs des classes Tailwind utilisées
   par l'app (inventaire exhaustif vérifié). En CSS, un sélecteur double
   (.theme-clair .bg-slate-900) est plus spécifique que la classe seule,
   donc il gagne sans conflit ; en thème sombre, aucune règle ne s'applique.
   Les classes à opacité (bg-slate-800/50) exigent un antislash devant le
   / dans le sélecteur. Le SVG suit le thème grâce à ses classes
   fill-quelque-chose et stroke-quelque-chose (jamais de séquence étoile
   barre oblique dans un commentaire : elle le ferme, même en plein milieu
   d'une phrase ; c'est exactement le bug qui vient de se produire).
   ========================================================================= */

function StylesThemeClair() {
  return (
    <style>{`
.theme-clair.bg-slate-950, .theme-clair .bg-slate-950 { background-color: #f1f5f9; }
.theme-clair .bg-slate-900 { background-color: #ffffff; }
.theme-clair .bg-slate-800 { background-color: #e2e8f0; }
.theme-clair .bg-slate-800\\/50 { background-color: rgb(226 232 240 / 0.6); }
.theme-clair .bg-slate-800\\/40 { background-color: rgb(241 245 249 / 0.85); }
.theme-clair .bg-slate-800\\/60 { background-color: rgb(255 255 255 / 0.9); }
.theme-clair .bg-amber-400\\/10 { background-color: rgb(217 119 6 / 0.12); }
.theme-clair .bg-amber-400\\/20 { background-color: rgb(217 119 6 / 0.18); }
.theme-clair .bg-amber-500\\/10 { background-color: rgb(217 119 6 / 0.10); }
.theme-clair .bg-red-500\\/10 { background-color: rgb(185 28 28 / 0.08); }
.theme-clair .bg-emerald-500\\/10 { background-color: rgb(4 120 87 / 0.10); }
.theme-clair .border-slate-800 { border-color: #cbd5e1; }
.theme-clair .border-slate-700 { border-color: #94a3b8; }
.theme-clair .border-slate-700\\/60 { border-color: rgb(148 163 184 / 0.5); }
.theme-clair .border-slate-600 { border-color: #94a3b8; }
.theme-clair .border-slate-500 { border-color: #94a3b8; }
.theme-clair .border-red-500\\/40 { border-color: rgb(185 28 28 / 0.45); }
.theme-clair .border-emerald-400 { border-color: #059669; }
.theme-clair.text-slate-100, .theme-clair .text-slate-100 { color: #0f172a; }
.theme-clair .text-slate-50 { color: #0f172a; }
.theme-clair .text-slate-200 { color: #1e293b; }
.theme-clair .text-slate-300 { color: #334155; }
.theme-clair .text-slate-400 { color: #475569; }
.theme-clair .text-slate-500 { color: #64748b; }
.theme-clair .text-amber-300 { color: #b45309; }
.theme-clair .text-amber-200 { color: #92400e; }
.theme-clair .text-red-200 { color: #b91c1c; }
.theme-clair .text-red-300 { color: #b91c1c; }
.theme-clair .text-emerald-300 { color: #047857; }
.theme-clair .fill-slate-200 { fill: #334155; }
.theme-clair .fill-slate-400 { fill: #64748b; }
.theme-clair .fill-slate-500 { fill: #475569; }
.theme-clair .fill-sky-300 { fill: #0369a1; }
.theme-clair .fill-amber-300 { fill: #92400e; }
.theme-clair .stroke-slate-400 { stroke: #94a3b8; }
`}</style>
  );
}

export default function App() {
  /* ----- Vue active : calculateur / aide-mémoire / filets ISO ----- */
  const [vue, setVue] = useState<"calcul" | "aide" | "filets" | "tolerances" | "matieres" | "quiz">("calcul");

  /* ----- Saisie : paramètres de coupe ----- */
  const [op, setOp] = useState<Op>("fraisage");
  const [matiereId, setMatiereId] = useState("acier-doux");
  const [outil, setOutil] = useState<ClasseOutil>("revetu");
  const [tVc, setTVc] = useState(0.55); // position dans la plage Vc (0 à 1)
  const [tAv, setTAv] = useState(0.5); // position dans la plage d'avance

  /* ----- Saisie : paramètres d'opération ----- */
  const [dFra, setDFra] = useState(10); // fraisage : Ø fraise
  const [z, setZ] = useState(4); // nombre de dents
  const [apFra, setApFra] = useState(2); // profondeur axiale
  const [aePct, setAePct] = useState(50); // engagement radial en % du Ø

  const [dTour, setDTour] = useState(50); // tournage : Ø pièce
  const [apTour, setApTour] = useState(2);

  const [dPerc, setDPerc] = useState(8); // perçage : Ø foret
  const [profPerc, setProfPerc] = useState(2.5); // profondeur en multiples du Ø

  /* ----- Saisie : limites machine ----- */
  const [nmax, setNmax] = useState(6000);
  const [pmax, setPmax] = useState(5);

  /* ----- Base matières : copie éditable (onglet Matériaux) ----- */
  const { matieres, modifierListe, restaurer, stockageOk } = useMatieres();
  // Si la matière sélectionnée a été supprimée dans l'éditeur, on retombe
  // sur la première au lieu d'afficher un select vide.
  const matiereIdEff = matieres.some((m) => m.id === matiereId)
    ? matiereId
    : matieres[0].id;
  // Familles dérivées de la base éditable : une famille créée par
  // l'utilisateur doit apparaître dans le select du calculateur.
  const famillesAffichees = Array.from(new Set(matieres.map((m) => m.famille)));

  /* ----- Thème clair/sombre : préférence mémorisée par navigateur ----- */
  const [themeClair, setThemeClair] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem("assistant-coupe-theme") === "clair";
    } catch {
      return false;
    }
  });
  const basculerTheme = () => {
    setThemeClair((t) => {
      const nouveau = !t;
      try {
        window.localStorage.setItem(
          "assistant-coupe-theme",
          nouveau ? "clair" : "sombre"
        );
      } catch {
        /* stockage indisponible : le choix restera celui de la session */
      }
      return nouveau;
    });
  };

  /* ----- Calcul : tout est dérivé, recalculé à chaque frappe ----- */
  const calc = useMemo(() => {
    const m = matieres.find((x) => x.id === matiereIdEff) ?? matieres[0];
    const vcRange: Plage =
      outil === "HSS" ? m.vcHSS : outil === "carbure" ? m.vcCarbure : m.vcRevetu;

    const vcCiblee = lerp(vcRange, tVc);
    const d = op === "fraisage" ? dFra : op === "tournage" ? dTour : dPerc;

    const nTheo = rpmFromVc(vcCiblee, d);
    const n = Math.min(nTheo, nmax); // plafond broche
    const vcEff = vcFromRpm(n, d);

    let avance = 0; // mm/dent ou mm/tour selon l'opération
    let vf = 0; // vitesse d'avance table (mm/min)
    let q = 0; // volume enlevé (cm³/min)
    let kcFacteur = 1; // perçage : copeaux fins, kc majoré
    let couple = 0;
    const avertissements: { texte: string; gravite: "rouge" | "orange" }[] = [];

    if (op === "fraisage") {
      const fz = fzSelonDiametre(lerp(m.fz, tAv), d);
      avance = fz;
      vf = n * Math.max(z, 1) * fz;
      const ae = (aePct / 100) * d;
      q = (Math.max(apFra, 0) * ae * vf) / 1000;
      if (apFra > d) {
        avertissements.push({
          texte: "Profondeur ap supérieure au Ø fraise : inhabituel, vérifier la rigidité de l'ensemble.",
          gravite: "orange",
        });
      }
      if (fz > 0 && fz < 0.03) {
        avertissements.push({
          texte: "Épaisseur de copeau très faible (< 0,03 mm/dent) : risque de frottement plutôt que de coupe, usure rapide par abrasion. Augmenter l'avance ou réduire le nombre de dents.",
          gravite: "orange",
        });
      }
    } else if (op === "tournage") {
      const f = lerp(m.fTour, tAv);
      avance = f;
      vf = f * n;
      q = Math.max(apTour, 0) * f * vcEff;
    } else {
      const fn = lerp(m.fnCoef, tAv) * d;
      avance = fn;
      vf = fn * n;
      kcFacteur = 1.3; // perçage : copeau fin + frottement des goujures
      q = ((Math.PI * d * d) / 4) * (vf / 1000);
      if (profPerc > 3) {
        avertissements.push({
          texte: "Perçage profond (> 3 x Ø) : prévoir un cycle de débourrage (peck, type G73/G83) et réduire l'avance.",
          gravite: "orange",
        });
      }
    }

    const pc = puissanceCoupe(q, m.kc, kcFacteur); // puissance de coupe
    const pMachine = pc / RENDEMENT_MACHINE; // à prélever sur la broche
    if (op === "perçage" || op === "tournage") couple = coupleCoupe(pc, n);

    if (nTheo > nmax) {
      avertissements.push({
        texte:
          "Broche plafonnée à " +
          fmt(nmax) +
          " tr/min : la Vc visée de " +
          fmt(vcCiblee) +
          " m/min n'est pas atteinte (" +
          fmt(vcEff) +
          " m/min effectifs).",
        gravite: "orange",
      });
    }
    if (pMachine > pmax) {
      avertissements.push({
        texte:
          "Puissance machine insuffisante : il faudrait " +
          fmt(pMachine, 1) +
          " kW, disponible " +
          fmt(pmax, 1) +
          " kW. Réduire ap, l'engagement radial ou l'avance.",
        gravite: "rouge",
      });
    }
    if (outil === "HSS" && matiereId === "acier-trempe") {
      avertissements.push({
        texte: "HSS quasi inutilisable sur acier trempé : passer au carbure revêtu.",
        gravite: "rouge",
      });
    }

    return {
      m, vcRange, vcCiblee, d, nTheo, n, vcEff,
      avance, vf, q, pc, pMachine, couple, avertissements,
    };
  }, [
    op, matiereIdEff, outil, tVc, tAv, matieres,
    dFra, z, apFra, aePct, dTour, apTour, dPerc, profPerc, nmax, pmax,
  ]);

  const uniteAvance =
    op === "fraisage" ? "mm/dent" : op === "tournage" ? "mm/tr" : "mm/tr";
  const nomAvance =
    op === "fraisage" ? "fz" : op === "tournage" ? "f" : "fn";
  const puPct = Math.min(100, (calc.pMachine / Math.max(pmax, 0.1)) * 100);

  return (
    <div
      className={
        "min-h-screen bg-slate-950 p-4 text-slate-100 sm:p-6" +
        (themeClair ? " theme-clair" : "")
      }
    >
      <StylesThemeClair />
      <div className="mx-auto max-w-6xl">
        {/* En-tête, avec la bascule de thème à droite */}
        <header className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-50 sm:text-2xl">
              Compagnon d'atelier
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Vitesse de rotation, avance et puissance estimées à partir de la matière,
              de l'opération et de l'outil. Les plages sont des points de départ : le
              catalogue du fabricant de l'outil reste la référence.
            </p>
          </div>
          <button
            onClick={basculerTheme}
            title={
              themeClair
                ? "Repasser en thème sombre"
                : "Passer en thème clair (préférence mémorisée)"
            }
            className="shrink-0 rounded-lg border border-slate-700 bg-slate-800/50 px-3 py-1.5 text-sm transition hover:border-amber-400"
          >
            {themeClair ? "🌙" : "☀️"}
          </button>
        </header>

        {/* Onglets : calculateur / aide-mémoire */}
        {/* Onglets : flex-wrap pour que les 5 boutons passent sur 2 lignes
            sur un écran de téléphone au lieu de déborder. */}
        <div className="mb-4 flex flex-wrap gap-2">
          <button
            onClick={() => setVue("calcul")}
            className={
              "rounded-lg border px-4 py-1.5 text-sm font-medium transition " +
              (vue === "calcul"
                ? "border-amber-400 bg-amber-400/10 text-amber-300"
                : "border-slate-700 bg-slate-800/50 text-slate-300 hover:border-slate-500")
            }
          >
            Calculateur
          </button>
          <button
            onClick={() => setVue("aide")}
            className={
              "rounded-lg border px-4 py-1.5 text-sm font-medium transition " +
              (vue === "aide"
                ? "border-amber-400 bg-amber-400/10 text-amber-300"
                : "border-slate-700 bg-slate-800/50 text-slate-300 hover:border-slate-500")
            }
          >
            Aide-mémoire
          </button>
          <button
            onClick={() => setVue("filets")}
            className={
              "rounded-lg border px-4 py-1.5 text-sm font-medium transition " +
              (vue === "filets"
                ? "border-amber-400 bg-amber-400/10 text-amber-300"
                : "border-slate-700 bg-slate-800/50 text-slate-300 hover:border-slate-500")
            }
          >
            Filetage
          </button>
          <button
            onClick={() => setVue("tolerances")}
            className={
              "rounded-lg border px-4 py-1.5 text-sm font-medium transition " +
              (vue === "tolerances"
                ? "border-amber-400 bg-amber-400/10 text-amber-300"
                : "border-slate-700 bg-slate-800/50 text-slate-300 hover:border-slate-500")
            }
          >
            Tolérances
          </button>
          <button
            onClick={() => setVue("matieres")}
            className={
              "rounded-lg border px-4 py-1.5 text-sm font-medium transition " +
              (vue === "matieres"
                ? "border-amber-400 bg-amber-400/10 text-amber-300"
                : "border-slate-700 bg-slate-800/50 text-slate-300 hover:border-slate-500")
            }
          >
            Matériaux
          </button>
          <button
            onClick={() => setVue("quiz")}
            className={
              "rounded-lg border px-4 py-1.5 text-sm font-medium transition " +
              (vue === "quiz"
                ? "border-amber-400 bg-amber-400/10 text-amber-300"
                : "border-slate-700 bg-slate-800/50 text-slate-300 hover:border-slate-500")
            }
          >
            Quiz
          </button>
        </div>

        {/* Avertissement honnête sur les données */}
        {vue === "calcul" && (
        <React.Fragment>
        <div className="mb-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
          <b>Ordres de grandeur, pas des valeurs certifiées.</b> Les plages par matière
          proviennent des consensus des catalogues outilleurs et varient selon la
          géométrie d'outil, la machine et le bridage. La puissance est estimée à
          ±30 %. Toujours démarrer prudemment, puis monter.
        </div>

        <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
          {/* ================= Colonne saisie ================= */}
          <div className="space-y-4">
            {/* Étape 1 : opération */}
            <section className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
              <h2 className="mb-3 text-sm font-semibold text-slate-300">
                1. Opération
              </h2>
              <div className="grid grid-cols-3 gap-2">
                {([
                  ["fraisage", "Fraisage"],
                  ["tournage", "Tournage"],
                  ["perçage", "Perçage"],
                ] as [Op, string][]).map(([id, nom]) => (
                  <button
                    key={id}
                    onClick={() => setOp(id)}
                    className={
                      "rounded-xl border px-3 py-3 text-sm font-medium transition " +
                      (op === id
                        ? "border-amber-400 bg-amber-400/10 text-amber-300"
                        : "border-slate-700 bg-slate-800/50 text-slate-300 hover:border-slate-500")
                    }
                  >
                    {nom}
                  </button>
                ))}
              </div>
            </section>

            {/* Étape 2 : matière + outil */}
            <section className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
              <h2 className="mb-3 text-sm font-semibold text-slate-300">
                2. Matière et outil
              </h2>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-slate-400">
                    Matière usinée
                  </span>
                  <select
                    value={matiereIdEff}
                    onChange={(e) => setMatiereId(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-slate-100 outline-none focus:border-amber-400"
                  >
                    {famillesAffichees.map((fam) => (
                      <optgroup key={fam} label={fam}>
                        {matieres.filter((m) => m.famille === fam).map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.nom}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </label>

                <div>
                  <span className="mb-1 block text-xs font-medium text-slate-400">
                    Classe d'outil
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {CLASSES.map((c) => (
                      <button
                        key={c.id}
                        onClick={() => setOutil(c.id)}
                        title={c.desc}
                        className={
                          "rounded-lg border px-1 py-2 text-[11px] font-medium transition " +
                          (outil === c.id
                            ? "border-amber-400 bg-amber-400/10 text-amber-300"
                            : "border-slate-700 bg-slate-800/50 text-slate-300 hover:border-slate-500")
                        }
                      >
                        {c.nom}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Info matière sélectionnée */}
              <div className="mt-3 rounded-xl border border-slate-700/60 bg-slate-800/40 p-3 text-xs text-slate-300">
                <div className="font-medium text-slate-200">{calc.m.nom}</div>
                <div className="mt-1">
                  Vc conseillée : <b className="text-amber-300">
                    {calc.vcRange[0]} à {calc.vcRange[1]} m/min
                  </b>{" "}
                  en {CLASSES.find((c) => c.id === outil)?.nom.toLowerCase()}
                </div>
                <div className="mt-1 text-slate-400">
                  Refroidissement : {calc.m.refroidissement}
                </div>
                <ul className="mt-2 list-disc space-y-1 pl-4 text-slate-400">
                  {calc.m.notes.map((note, i) => (
                    <li key={i}>{note}</li>
                  ))}
                </ul>
              </div>
            </section>

            {/* Étape 3 : paramètres */}
            <section className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
              <h2 className="mb-3 text-sm font-semibold text-slate-300">
                3. Paramètres de coupe
              </h2>

              {/* Préréglages ébauche / polyvalent / finition */}
              <div className="mb-4 grid grid-cols-3 gap-2">
                {PRESETS.map((p) => (
                  <button
                    key={p.nom}
                    title={p.desc}
                    onClick={() => {
                      setTVc(p.tVc);
                      setTAv(p.tAv);
                    }}
                    className="rounded-lg border border-slate-700 bg-slate-800/50 px-2 py-1.5 text-xs font-medium text-slate-300 transition hover:border-amber-400 hover:text-amber-300"
                  >
                    {p.nom}
                  </button>
                ))}
              </div>

              {/* Vc : position dans la plage, pas une valeur absolue :
                  c'est le curseur qui rend le réglage pédagogique */}
              <div className="mb-4">
                <div className="mb-1 flex items-baseline justify-between">
                  <span className="text-xs font-medium text-slate-400">
                    Vitesse de coupe Vc visée
                  </span>
                  <span className="text-sm font-bold text-amber-300">
                    {fmt(calc.vcCiblee)} m/min
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(tVc * 100)}
                  onChange={(e) => setTVc(parseInt(e.target.value) / 100)}
                  className="w-full accent-amber-400"
                />
                <div className="flex justify-between text-[10px] text-slate-500">
                  <span>prudent ({calc.vcRange[0]})</span>
                  <span>agressif ({calc.vcRange[1]})</span>
                </div>
              </div>

              <div className="mb-4">
                <div className="mb-1 flex items-baseline justify-between">
                  <span className="text-xs font-medium text-slate-400">
                    Avis d'avance ({nomAvance}) dans sa plage
                  </span>
                  <span className="text-sm font-bold text-amber-300">
                    {fmt(calc.avance, 3)} {uniteAvance}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(tAv * 100)}
                  onChange={(e) => setTAv(parseInt(e.target.value) / 100)}
                  className="w-full accent-amber-400"
                />
                <div className="flex justify-between text-[10px] text-slate-500">
                  <span>doux</span>
                  <span>franc</span>
                </div>
              </div>

              {/* Champs propres à chaque opération */}
              {op === "fraisage" && (
                <div className="grid grid-cols-2 gap-3">
                  <Champ label="Ø fraise" unite="mm" pas="0.5" min={1} value={dFra} onChange={setDFra} />
                  <Champ label="Nombre de dents (z)" pas="1" min={1} value={z} onChange={(v) => setZ(Math.max(1, Math.round(v || 1)))} />
                  <Champ label="Profondeur axiale ap" unite="mm" pas="0.5" min={0} value={apFra} onChange={setApFra} />
                  <Champ label="Engagement radial ae" unite="% du Ø" pas="5" min={0} value={aePct} onChange={setAePct} />
                </div>
              )}
              {op === "tournage" && (
                <div className="grid grid-cols-2 gap-3">
                  <Champ label="Ø pièce" unite="mm" pas="1" min={1} value={dTour} onChange={setDTour} />
                  <Champ label="Profondeur de passe ap" unite="mm" pas="0.5" min={0} value={apTour} onChange={setApTour} />
                </div>
              )}
              {op === "perçage" && (
                <div className="grid grid-cols-2 gap-3">
                  <Champ label="Ø foret" unite="mm" pas="0.5" min={1} value={dPerc} onChange={setDPerc} />
                  <Champ label="Profondeur" unite="x Ø" pas="0.5" min={0.1} value={profPerc} onChange={setProfPerc} />
                </div>
              )}

              {op === "fraisage" && aePct < 50 && (
                <p className="mt-3 rounded-lg border border-slate-700/60 bg-slate-800/40 p-2 text-[11px] text-slate-400">
                  Engagement radial inférieur à la moitié du Ø : l'épaisseur moyenne
                  réelle du copeau est inférieure à fz (effet de "chip thinning").
                  Vous pouvez donc monter l'avance de 10 à 30 % sans surcharger
                  l'outil, ou garder cette marge de sécurité.
                </p>
              )}
            </section>

            {/* Étape 4 : machine */}
            <section className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
              <h2 className="mb-3 text-sm font-semibold text-slate-300">
                4. Limites de la machine
              </h2>
              <div className="grid grid-cols-2 gap-3">
                <Champ label="Régime max broche" unite="tr/min" pas="500" min={100} value={nmax} onChange={setNmax} />
                <Champ label="Puissance broche" unite="kW" pas="0.5" min={0.1} value={pmax} onChange={setPmax} />
              </div>
            </section>
          </div>

          {/* ================= Colonne résultats ================= */}
          <div>
            <div className="space-y-4 lg:sticky lg:top-6">
              <section className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
                <h2 className="mb-3 text-sm font-semibold text-slate-300">
                  Conditions calculées
                </h2>

                <div className="grid grid-cols-2 gap-2">
                  <Stat label="Régime broche n" valeur={fmt(calc.n)} unite="tr/min" grand />
                  <Stat label="Avance Vf" valeur={fmt(calc.vf)} unite="mm/min" grand />
                  <Stat
                    label={"Avance " + nomAvance}
                    valeur={fmt(calc.avance, 3)}
                    unite={uniteAvance}
                  />
                  <Stat label="Vc effective" valeur={fmt(calc.vcEff)} unite="m/min" />
                </div>

                <div className="mt-2 grid grid-cols-2 gap-2">
                  <Stat
                    label="Volume retiré Q"
                    valeur={fmt(calc.q, 1)}
                    unite="cm³/min"
                  />
                  <Stat
                    label="Puissance de coupe Pc"
                    valeur={fmt(calc.pc, 2)}
                    unite="kW"
                  />
                  {(op === "perçage" || op === "tournage") && (
                    <Stat
                      label="Couple de coupe"
                      valeur={fmt(calc.couple, 1)}
                      unite="N·m"
                    />
                  )}
                  <Stat
                    label="Vc visée / plage"
                    valeur={fmt(calc.vcCiblee) + " / " + calc.vcRange[0] + "-" + calc.vcRange[1]}
                    unite="m/min"
                  />
                </div>

                {/* Jauge de charge machine */}
                <div className="mt-4">
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="text-slate-400">Charge machine estimée</span>
                    <span className="text-slate-300">
                      {fmt(calc.pMachine, 1)} / {fmt(pmax, 1)} kW
                    </span>
                  </div>
                  <div className="h-3 overflow-hidden rounded-full bg-slate-800">
                    <div
                      className={
                        "h-full rounded-full transition-all " +
                        (puPct >= 100
                          ? "bg-red-500"
                          : puPct > 80
                            ? "bg-amber-400"
                            : "bg-emerald-500")
                      }
                      style={{ width: Math.max(puPct, 2) + "%" }}
                    />
                  </div>
                  <div className="mt-1 text-[10px] text-slate-500">
                    Au-delà de 80 % de charge, la broche souffre et le processus
                    n'a plus de réserve pour les variations de matière.
                  </div>
                </div>

                {/* Avertissements */}
                {calc.avertissements.length > 0 && (
                  <div className="mt-4 space-y-2">
                    {calc.avertissements.map((a, i) => (
                      <div
                        key={i}
                        className={
                          "rounded-xl border p-2.5 text-xs leading-relaxed " +
                          (a.gravite === "rouge"
                            ? "border-red-500/40 bg-red-500/10 text-red-200"
                            : "border-amber-500/40 bg-amber-500/10 text-amber-200")
                        }
                      >
                        {a.texte}
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Rappel des formules, pour ne pas dépendre de l'app les yeux fermés */}
              <section className="rounded-2xl border border-slate-800 bg-slate-900 p-4 text-[11px] leading-relaxed text-slate-400">
                <h3 className="mb-2 text-sm font-semibold text-slate-300">
                  Formules utilisées
                </h3>
                <div>n = Vc × 1000 / (π × D)</div>
                <div>Fraisage : Vf = n × z × fz, puis Q = ap × ae × Vf</div>
                <div>Tournage : Vf = f × n, puis Q = ap × f × Vc</div>
                <div>Perçage : Vf = fn × n, puis Q = (π × D² / 4) × Vf</div>
                <div>Pc = Q × kc / 60000, et couple = 9550 × Pc / n</div>
                <div className="mt-2 text-slate-500">
                  Puissance machine = Pc / rendement (0,8 ici). Les unités sont
                  métriques : Vc en m/min, dimensions en mm.
                </div>
              </section>
            </div>
          </div>
        </div>
        </React.Fragment>
        )}
        {vue === "aide" && <AideMemoire />}
        {vue === "filets" && <FiletsISO />}
        {vue === "tolerances" && <Tolerances />}
        {vue === "matieres" && (
          <GestionMatieres
            matieres={matieres}
            modifierListe={modifierListe}
            restaurer={restaurer}
            stockageOk={stockageOk}
          />
        )}
        {vue === "quiz" && <Quiz />}
      </div>
    </div>
  );
}
