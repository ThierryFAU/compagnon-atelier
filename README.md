# Compagnon d'atelier

Application web d'atelier : conditions de coupe (fraisage, tournage, perçage),
aide-mémoire G-code/M-code, filetage ISO/UNC/UNF/BSP/NPT, tolérances ISO 286
et base matières éditable (sauvegardée dans le navigateur).

Construite avec Vite + React + TypeScript + Tailwind v4, installable sur
téléphone (PWA) et **fonctionnant hors-ligne** après la première visite.

## Mise en ligne sans rien installer (tout dans le navigateur)

1. Crée un dépôt sur github.com nommé exactement **compagnon-atelier**
   (Public). Le nom compte : il détermine l'URL.
2. Sur la page du dépôt : **Add file → Upload files**, et dépose le CONTENU
   de ce dossier (glisse directement les dossiers `public` et `src`, ainsi
   que tous les fichiers). Commit.
   - Piège connu : l'upload web ignore les dossiers cachés. Pour
     `.github/workflows/deploy.yml` : **Add file → Create new file**, tape
     le nom complet `.github/workflows/deploy.yml`, colle le contenu du
     fichier du même nom fourni ici, commit.
3. **Settings → Pages** → Source : **GitHub Actions** (pas "Deploy from a
   branch" cette fois). Sauvegarde.
4. Onglet **Actions** du dépôt : le premier workflow tourne tout seul
   (~2 min). Une fois le voyant vert, l'app est en ligne :
   `https://ton-pseudo.github.io/compagnon-atelier/`
5. Sur le téléphone : ouvre l'URL, menu du navigateur → **Ajouter à
   l'écran d'accueil**. L'app s'installe avec son icône, démarre en plein
   écran, et fonctionne ensuite **sans réseau**.

## Mise à jour (la partie qui vous intéresse)

- **Modifier le code depuis github.com** : ouvre le fichier (par exemple
  `src/App.tsx`), crayon, modification, Commit. Le workflow reconstruit et
  republie automatiquement : l'app se met à jour sur le téléphone au
  chargement suivant.
- **Historique et retour arrière** : chaque commit est une version. En cas
  de regression, ouvre le fichier concerné → History → rétablis une
  version antérieure.

## Travailler en local (optionnel, pour aller plus loin)

Prérequis : Node.js 20+ (nodejs.org, installation classique).

```bash
npm install       # installe les dépendances
npm run dev       # serveur de développement avec rechargement à chaud
npm run build     # construit l'app dans dist/
npm run preview   # teste le build localement
npm run check     # vérification des types TypeScript
```

## Détails techniques

- `src/App.tsx` est **généré depuis le canvas Vibe** (source de vérité du
  projet). Après une évolution du canvas, le fichier se régénère et se
  repropage ici.
- `vite.config.ts` : `base` doit rester égal au nom du dépôt.
- PWA : `vite-plugin-pwa` (Workbox) met en cache tout le bundle au premier
  chargement, puis l'app démarre hors-ligne et se met à jour seule.
- La base matières modifiée est stockée dans le `localStorage` du navigateur
  (clé `assistant-coupe-matieres-v1`), indépendamment pour chaque appareil.
