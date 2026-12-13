#!/usr/bin/env python3
"""Fabrique molecules.js : les scènes du site (molécules en 3D, vues, rotations), à partir de ce fichier.

Les géométries viennent de RDKit (pip install rdkit) : molécule construite à partir de sa formule (SMILES),
optimisée par champ de force (MMFF), puis orientée comme la figure du poly : la vue « comme le poly »
regarde selon -z, x vers la droite, y vers le haut. Coordonnées en ångströms.

C'est ici qu'on ajoute ou corrige une molécule. Usage : python3 tools/build-molecules.py
"""
import json, math, os
import numpy as np
from rdkit import Chem
from rdkit.Chem import AllChem, rdMolTransforms as T

RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


# ---------- outils ----------
def construire(smiles, graine=7):
    """Molécule 3D avec ses H ; renvoie (mol, conformère, {numéro de la formule: indice})."""
    m = Chem.AddHs(Chem.MolFromSmiles(smiles))
    AllChem.EmbedMolecule(m, randomSeed=graine)
    AllChem.MMFFOptimizeMolecule(m)
    num = {a.GetAtomMapNum(): a.GetIdx() for a in m.GetAtoms() if a.GetAtomMapNum()}
    for a in m.GetAtoms():
        a.SetAtomMapNum(0)
    return m, m.GetConformer(), num


def hydrogenes(m, i):
    return [n.GetIdx() for n in m.GetAtomWithIdx(i).GetNeighbors() if n.GetSymbol() == 'H']


def orienter(X, a, b, c, centre=None):
    """Repère : x de a vers b, c du côté +y dans le plan (a, b, c) ; origine au centre."""
    x = X[b] - X[a]; x /= np.linalg.norm(x)
    y = X[c] - X[a]; y -= x * y.dot(x); y /= np.linalg.norm(y)
    z = np.cross(x, y)
    o = X[centre] if centre is not None else (X[a] + X[b]) / 2
    return (X - o) @ np.array([x, y, z]).T


def molecule(m, X, decalage=(0, 0, 0), **extra):
    at = [[a.GetSymbol()] + [round(float(v), 3) for v in X[a.GetIdx()] + np.array(decalage)] for a in m.GetAtoms()]
    li = [[b.GetBeginAtomIdx(), b.GetEndAtomIdx(), int(round(b.GetBondTypeAsDouble()))] for b in m.GetBonds()]
    d = {'atomes': at, 'liaisons': li}
    d.update(extra)
    return d


def cote_mobile(m, a, b):
    """Atomes du côté de b quand on coupe la liaison a-b (b compris)."""
    vus, pile = {a, b}, [b]
    out = [b]
    while pile:
        i = pile.pop()
        for n in m.GetAtomWithIdx(i).GetNeighbors():
            if n.GetIdx() not in vus:
                vus.add(n.GetIdx()); out.append(n.GetIdx()); pile.append(n.GetIdx())
    return sorted(out)


def tetra(u1, u2):
    """Les deux dernières directions d'un tétraèdre dont deux liaisons u1, u2 sont dans le plan xy (vers +z et -z)."""
    mvec = -(u1 + u2); mvec /= np.linalg.norm(mvec)
    a = math.radians(54.7356)
    return mvec * math.cos(a) + np.array([0, 0, 1]) * math.sin(a), mvec * math.cos(a) - np.array([0, 0, 1]) * math.sin(a)


def manuelle(atomes, liaisons, decalage=(0, 0, 0), **extra):
    at = [[e] + [round(float(v + d), 3) for v, d in zip(p, decalage)] for e, p in atomes]
    d = {'atomes': at, 'liaisons': liaisons}
    d.update(extra)
    return d


def direction(deg):
    r = math.radians(deg)
    return np.array([math.cos(r), math.sin(r), 0.])


SCENES = []

# ---------- Figure 3 : les trois géométries du carbone ----------
CH = 1.09
u1, u2 = np.array([0, 1., 0]), direction(90 + 109.47)          # une liaison vers le haut, une en bas à gauche, dans le plan
avant, arriere = tetra(u1, u2)
methane = manuelle([('C', (0, 0, 0)), ('H', u1 * CH), ('H', u2 * CH), ('H', avant * CH), ('H', arriere * CH)],
                   [[0, 1, 1], [0, 2, 1], [0, 3, 1], [0, 4, 1]], (-4.2, 0, 0), etiquette='(a) tétraédrique')
CC2 = 1.34
ethylene = manuelle([('C', (-CC2 / 2, 0, 0)), ('C', (CC2 / 2, 0, 0)),
                     ('H', (-CC2 / 2, 0, 0) + direction(121.5) * CH), ('H', (-CC2 / 2, 0, 0) + direction(238.5) * CH),
                     ('H', (CC2 / 2, 0, 0) + direction(58.5) * CH), ('H', (CC2 / 2, 0, 0) + direction(-58.5) * CH)],
                    [[0, 1, 2], [0, 2, 1], [0, 3, 1], [1, 4, 1], [1, 5, 1]], (0, 0, 0), etiquette='(b) trigonale plane')
CC3, CH3_ = 1.20, 1.06
acetylene = manuelle([('C', (-CC3 / 2, 0, 0)), ('C', (CC3 / 2, 0, 0)), ('H', (-CC3 / 2 - CH3_, 0, 0)), ('H', (CC3 / 2 + CH3_, 0, 0))],
                     [[0, 1, 3], [0, 2, 1], [1, 3, 1]], (4.6, 0, 0), etiquette='(c) linéaire')
SCENES.append({'id': 'carbone', 'nom': 'Géométrie autour du carbone', 'formule': 'CH₄ · C₂H₄ · C₂H₂', 'famille': 'rep',
               'resume': 'Carbone tétraédrique (4 liaisons simples), trigonal plan (une double liaison), linéaire (une triple liaison).',
               'infos': 'Angles : 109,5° (tétraèdre) · 120° (trigonal plan) · 180° (linéaire). En vue « comme le poly », le méthane est dessiné en convention de Cram : deux liaisons dans le plan, une vers l\'avant (triangle plein), une vers l\'arrière (tirets).',
               'molecules': [methane, ethylene, acetylene],
               'vues': {'poly': {'nom': 'Comme le poly'}}})

# ---------- Figures 6, 7, 10 : éthane ----------
CC, ang = 1.535, math.radians(111.2)
# carbone de gauche (C0, devant en Newman) : H à 0° (vers le haut), 120°, 240° autour de l'axe ; carbone de droite : décalé (60°, 180°, 300°)
c0, c1 = -CC / 2, CC / 2
at = [('C', (c0, 0, 0)), ('C', (c1, 0, 0))]
for phi in (0, 120, 240):
    at.append(('H', (c0 + CH * math.cos(ang), CH * math.sin(ang) * math.cos(math.radians(phi)), CH * math.sin(ang) * math.sin(math.radians(phi)))))
for phi in (60, 180, 300):
    at.append(('H', (c1 - CH * math.cos(ang), CH * math.sin(ang) * math.cos(math.radians(phi)), CH * math.sin(ang) * math.sin(math.radians(phi)))))
ethane = manuelle(at, [[0, 1, 1], [0, 2, 1], [0, 3, 1], [0, 4, 1], [1, 5, 1], [1, 6, 1], [1, 7, 1]],
                  marques={'2': 'bleu', '5': 'rouge'})
SCENES.append({'id': 'ethane', 'nom': 'Éthane', 'formule': 'C₂H₆', 'famille': 'conf',
               'resume': 'Libre rotation autour de la liaison C–C : conformations décalées et éclipsées.',
               'infos': 'Barrière de rotation ≈ 12,5 kJ·mol⁻¹, franchie des milliers de fois par seconde à température ambiante. Les conformations décalées (minimums d\'énergie) sont les conformères.',
               'molecules': [ethane],
               'vues': {'poly': {'nom': 'Cram'}, 'newman': {'avant': 0, 'arriere': 1}},
               'torsion': {'mol': 0, 'axe': [0, 1], 'mobile': [1, 5, 6, 7], 'sens': 1, 'energie': 'ethane',
                           'repere': [2, 5], 'nom': 'Rotation du carbone arrière'}})

# ---------- Figures 4, 5, 8, 9 : L-sérine ----------
m, conf, n = construire('[NH2:3][C@@H:2]([CH2:1][OH:4])[C:5](=[O:6])[OH:7]')
assert Chem.FindMolChiralCenters(m)[0][1] == 'S'
Cb, Ca, N, O, Cc, Od, Oh = (n[k] for k in range(1, 8))
T.SetDihedralDeg(conf, O, Cb, Ca, Cc, 0)            # conformation de la figure 4 : HO et CO2H éclipsés, dans le plan
X = orienter(conf.GetPositions(), Cb, Ca, O)
assert X[N][2] > 0, 'NH2 devrait être vers l\'avant (triangle plein)'
serine = molecule(m, X, marques={str(Cb): 'bleu', str(Ca): 'rouge'},
                  groupes=[{'atomes': [O] + hydrogenes(m, O), 'ancre': O, 'g': 'HO', 'd': 'OH'},
                           {'atomes': [N] + hydrogenes(m, N), 'ancre': N, 'g': 'H₂N', 'd': 'NH₂'},
                           {'atomes': [Cc, Od, Oh] + hydrogenes(m, Oh), 'ancre': Cc, 'g': 'HO₂C', 'd': 'CO₂H'}])
SCENES.append({'id': 'serine', 'nom': 'L-sérine', 'formule': 'HOCH₂–CH(NH₂)–CO₂H', 'famille': 'rep',
               'resume': 'Une même molécule en représentation de Cram et en projection de Newman, et la rotation autour de la liaison C–C.',
               'infos': 'Newman : on regarde dans l\'axe de la liaison C–C, l\'œil du côté du carbone rouge (devant, point) ; le carbone bleu (derrière) est le cercle. Les vues de Cram et de Newman diffèrent de 90°.',
               'molecules': [serine],
               'vues': {'poly': {'nom': 'Cram'}, 'newman': {'avant': Ca, 'arriere': Cb}},
               'torsion': {'mol': 0, 'axe': [Ca, Cb], 'mobile': cote_mobile(m, Ca, Cb), 'sens': 1, 'energie': None,
                           'repere': [Cc, O], 'nom': 'Rotation du carbone arrière'}})

# ---------- Figure 11 : but-2-ène ----------
m, conf, n = construire('[CH3:1]/[CH:2]=[CH:3]/[CH3:4]')
C1, C2, C3, C4 = n[1], n[2], n[3], n[4]
X = orienter(conf.GetPositions(), C2, C3, C1)                  # (E) : H3C en haut à gauche, CH3 en bas à droite
butene = molecule(m, X, groupes=[{'atomes': [C1] + hydrogenes(m, C1), 'ancre': C1, 'g': 'H₃C', 'd': 'CH₃'},
                                 {'atomes': [C4] + hydrogenes(m, C4), 'ancre': C4, 'g': 'H₃C', 'd': 'CH₃'}])
SCENES.append({'id': 'butene', 'nom': 'But-2-ène', 'formule': 'CH₃–CH=CH–CH₃', 'famille': 'dbl',
               'resume': 'Pas de rotation autour d\'une double liaison : (E) et (Z) sont deux molécules différentes.',
               'infos': 'Tourner autour de C=C demanderait de rompre la liaison π : ≈ 250 kJ·mol⁻¹, énergie non disponible à température ambiante. Lâchez le curseur : la molécule revient.',
               'molecules': [butene],
               'vues': {'poly': {'nom': 'Comme le poly'}, 'newman': {'avant': C3, 'arriere': C2}},
               'torsion': {'mol': 0, 'axe': [C2, C3], 'mobile': cote_mobile(m, C2, C3), 'sens': 1, 'energie': 'butene',
                           'repere': [C1, C4], 'nom': 'Rotation autour de C=C', 'bloquee': True}})

# ---------- Figure 12 : acides fumarique (E) et maléique (Z) ----------
def acide(smiles, decalage, etiq):
    m, conf, n = construire(smiles)
    Ca1, C2, C3, Ca4 = n[1], n[2], n[3], n[4]
    for c, voisin in ((Ca1, C2), (Ca4, C3)):                    # groupes CO2H dans le plan de la double liaison
        o = [a.GetIdx() for a in m.GetAtomWithIdx(c).GetNeighbors() if a.GetSymbol() == 'O']
        dbl = [i for i in o if m.GetBondBetweenAtoms(c, i).GetBondTypeAsDouble() == 2][0]
        T.SetDihedralDeg(conf, C3 if voisin == C2 else C2, voisin, c, dbl, 0)
    X = orienter(conf.GetPositions(), C2, C3, Ca1)
    gr = []
    for c in (Ca1, Ca4):
        oh = [a.GetIdx() for a in m.GetAtomWithIdx(c).GetNeighbors() if a.GetSymbol() == 'O']
        gr.append({'atomes': [c] + oh + sum((hydrogenes(m, i) for i in oh), []), 'ancre': c, 'g': 'HO₂C', 'd': 'CO₂H'})
    return molecule(m, X, decalage, groupes=gr, etiquette=etiq, prioritaires=[Ca1, Ca4])
fum = acide('O[C:1](=O)/[CH:2]=[CH:3]/[C:4](=O)O', (-3.4, 0, 0), '(E) acide fumarique')
mal = acide('O[C:1](=O)/[CH:2]=[CH:3]\\[C:4](=O)O', (3.4, 0, 0), '(Z) acide maléique')
SCENES.append({'id': 'acides', 'nom': 'Acides fumarique et maléique', 'formule': 'HO₂C–CH=CH–CO₂H', 'famille': 'dbl',
               'resume': 'Descripteurs Z et E : les groupes prioritaires (CO₂H, devant H) du même côté (Z) ou de part et d\'autre (E) de la double liaison.',
               'infos': 'Même formule plane, même nom (acide but-2-ènedioïque) : ce sont deux stéréoisomères de configuration, qu\'on ne peut pas transformer l\'un en l\'autre par rotation.',
               'molecules': [fum, mal],
               'vues': {'poly': {'nom': 'Comme le poly'}},
               'prioritaires': True})

FAMILLES = [{'id': 'rep', 'nom': 'Représentations spatiales'},
            {'id': 'conf', 'nom': 'Conformations'},
            {'id': 'dbl', 'nom': 'Configuration des doubles liaisons'}]
AR = [s['id'] for s in SCENES]

with open(os.path.join(RACINE, 'molecules.js'), 'w') as f:
    f.write('/* Fichier produit par tools/build-molecules.py : ne pas modifier à la main.\n'
            '   Coordonnées en ångströms ; vue « comme le poly » selon -z, x vers la droite, y vers le haut. */\n')
    f.write('window.STEREO_FAMILLES=' + json.dumps(FAMILLES, ensure_ascii=False) + ';\n')
    f.write('window.STEREO_AR=' + json.dumps(AR) + ';\n')
    f.write('window.STEREO_SCENES=' + json.dumps(SCENES, ensure_ascii=False, separators=(',', ':')) + ';\n')
print('molecules.js :', ', '.join(s['id'] for s in SCENES))
