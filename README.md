# Stéréochimie 3D

Visionneuse 3D des molécules d'un chapitre de stéréochimie organique (L1) : représentation de Cram, projection de Newman,
conformations, configuration des doubles liaisons. Elle fonctionne dans le navigateur d'un téléphone, d'une tablette
ou d'un ordinateur, sans installation. Même principe que [Poly3D Cristallochimie](https://github.com/omargeat/poly3d-cristallochimie).

Site : https://omargeat.github.io/stereochimie/

**Version de démonstration**, construite sur un poly d'exemple (pages de figures publiques d'un cours de BCPST) pour montrer
l'outil aux collègues. Elle sera refaite sur leur propre poly.

## Organisation

- `tools/build-molecules.py` : les scènes (molécules, vues, rotations). Les géométries sont calculées par RDKit (champ de force MMFF)
  puis orientées comme la figure du poly. C'est le fichier à modifier ; il produit `molecules.js` (`pip install rdkit`, puis `python3 tools/build-molecules.py`).
- `stereo.js` : le moteur commun (dessin, vues, rotation autour d'une liaison, courbe d'énergie, gestes). Aucune bibliothèque externe.
- `stereo.css` : la mise en page commune.
- `index.html` : la page d'accueil ; `<id>.html` : une page par scène, qui ne contient que le nom de la scène.

## Ce que fait chaque page

- **Vues** : « 3D » (libre), « Cram » ou « Comme le poly » (la molécule placée comme sur la figure), « Newman » (dans l'axe de la liaison C–C).
- **Modèles** : boules et bâtons, compact (rayons de van der Waals), et **dessin** : la représentation de Cram est tracée à partir de la 3D
  (triangle plein vers l'avant, tirets vers l'arrière), pour n'importe quelle orientation ; en vue Newman, c'est la projection de Newman
  (point pour le carbone de devant, cercle pour celui de derrière).
- **Rotation** autour d'une liaison simple (éthane, sérine), avec la courbe d'énergie pour l'éthane.
  Autour de la double liaison du but-2-ène, la molécule revient à sa place quand on lâche le curseur : la barrière n'est jamais franchie.

## Scanner une figure du poly

- `scanner.html`, `scanner.js`, `reco.js` : repris de Poly3D. Une figure encadrée « 3D » visée par la caméra ouvre la page de la molécule.
- `reco-data.js` : points de repère du poly, produits par `tools/build-reco.js` à partir du PDF avec ses cadres :
  chaque page entière (téléphone tenu loin) et chaque figure encadrée avec son voisinage (téléphone tenu près).
  `pdftoppm -r 72 -gray -png poly.pdf p72/p`, `pdftoppm -r 200 -gray -png poly.pdf p200/p`, puis `node tools/build-reco.js p72 p200 tools/zones-demo.json`.
- Différences avec Poly3D : les figures de chimie sont des dessins au trait qui répètent les mêmes lettres (H, C…) ; une figure seule
  est donc cherchée au centre de l'image (le rectangle du viseur), avec un appariement plus lâche et un seuil plus haut.
- `tools/zones-demo.json` : la position de chaque cadre sur chaque page (points, origine en haut à gauche) et la page qu'il ouvre.

## Réalité augmentée du téléphone

Même fonctionnement que Poly3D : AR Quick Look sur iPhone et iPad (`ar/<id>.usdz`), WebXR dans Chrome sur Android (`ar/<id>.glb`,
`lib/ar-android.js`, three.js). Fichiers produits par `tools/build-ar.py` (`pip install usd-core numpy`) ; augmenter ensuite `AR_VERSION` dans `stereo.js`.

## Numéro de version des fichiers

Les pages appellent leurs fichiers avec un numéro (`stereo.js?v=1`) : l'augmenter partout à chaque modification.

## Licences

- **Code** (fichiers `.js`, `.html`, `.css`, `.py`) : licence MIT, voir `LICENSE`.
- **Contenu pédagogique** (scènes et textes de `tools/build-molecules.py` et `molecules.js`, modèles du dossier `ar/`) : CC BY 4.0, voir `LICENSE-CONTENU.md`.
- `lib/three-ar.min.js` : bibliothèque three.js, licence MIT de ses auteurs (`lib/LICENSE-three`).
