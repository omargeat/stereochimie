#!/usr/bin/env python3
"""Fabrique les modèles 3D pour la réalité augmentée du téléphone, à partir des scènes de molecules.js.

  ar/<id>.glb   pour Android (WebXR dans Chrome, lib/ar-android.js)
  ar/<id>.usdz  pour iPhone et iPad (AR Quick Look)

Modèle boules et bâtons, dans l'orientation de la vue « comme le poly » (face au téléphone), conformation de départ.
1 Å = 5 cm ; la plus grande dimension est limitée à TAILLE_MAX. Le modèle repose sur le sol (y = 0).

Usage : python3 tools/build-ar.py ethane [serine ...]    (sans argument : toutes les scènes)
Il faut node (pour lire molecules.js), numpy et usd-core (pip install usd-core).
"""
import json, math, os, struct, subprocess, sys
import numpy as np

ECHELLE = 0.05        # mètres par ångström
TAILLE_MAX = 0.40     # plus grande dimension du modèle, en mètres
ICI = os.path.dirname(os.path.abspath(__file__))
RACINE = os.path.dirname(ICI)
SORTIE = os.path.join(RACINE, 'ar')

# couleurs du thème clair de stereo.css, rayons des boules de stereo.js (Å)
COULEURS = {'C': '#4b5560', 'H': '#e9edf1', 'O': '#d8392b', 'N': '#2f62d6'}
BOULE = {'C': .36, 'H': .24, 'O': .34, 'N': .34}
LIAISON = '#7a8591'


def scenes():
    js = ("const vm=require('vm'),fs=require('fs');const c={window:{}};vm.createContext(c);"
          "vm.runInContext(fs.readFileSync(process.argv[1],'utf8'),c);"
          "console.log(JSON.stringify(c.window.STEREO_SCENES));")
    out = subprocess.run(['node', '-e', js, os.path.join(RACINE, 'molecules.js')], capture_output=True, text=True, check=True)
    return json.loads(out.stdout)


def rgb(hx):
    hx = hx.lstrip('#')
    return [int(hx[i:i + 2], 16) / 255 for i in (0, 2, 4)]


def lineaire(c):  # sRGB -> linéaire, pour les couleurs de matériau glTF
    return [x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c]


# ---------- maillages ----------
def sphere(c, r, n=16):
    V, N, F = [], [], []
    for i in range(n + 1):
        t = math.pi * i / n
        for j in range(2 * n + 1):
            p = 2 * math.pi * j / (2 * n)
            d = [math.sin(t) * math.cos(p), math.cos(t), math.sin(t) * math.sin(p)]
            N.append(d); V.append([c[k] + r * d[k] for k in range(3)])
    w = 2 * n + 1
    for i in range(n):
        for j in range(2 * n):
            a, b = i * w + j, (i + 1) * w + j
            F += [[a, a + 1, b], [a + 1, b + 1, b]]
    return np.array(V), np.array(N), np.array(F)


def cylindre(A, B, r, n=16):
    A, B = np.asarray(A, float), np.asarray(B, float)
    d = B - A; L = np.linalg.norm(d); d /= L
    u = np.cross(d, [0, 1, 0] if abs(d[1]) < .9 else [1, 0, 0]); u /= np.linalg.norm(u); w = np.cross(d, u)
    V, N, F = [], [], []
    for j in range(n + 1):
        p = 2 * math.pi * j / n
        k = u * math.cos(p) + w * math.sin(p)
        V += [A + r * k, B + r * k]; N += [k, k]
    for j in range(n):
        a = 2 * j
        F += [[a, a + 2, a + 1], [a + 1, a + 2, a + 3]]
    return np.array(V), np.array(N), np.array(F)


def fusion(morceaux):
    V, N, F, o = [], [], [], 0
    for v, n, f in morceaux:
        V.append(v); N.append(n); F.append(f + o); o += len(v)
    return np.vstack(V), np.vstack(N), np.vstack(F)


def scene(S):
    """Liste de (nom, couleur, V, N, F) en mètres, y vers le haut, +z vers l'observateur, posé sur le sol."""
    spheres, cyl = {}, []
    for M in S['molecules']:
        P = [np.array(a[1:4], float) for a in M['atomes']]
        el = [a[0] for a in M['atomes']]
        voisins = {i: [] for i in range(len(P))}
        for i, j, o in M['liaisons']:
            voisins[i].append(j); voisins[j].append(i)
        for i, p in enumerate(P):
            spheres.setdefault(el[i], []).append(sphere(p, BOULE.get(el[i], .34)))
        for i, j, o in M['liaisons']:
            A, B = P[i], P[j]; d = (B - A) / np.linalg.norm(B - A)
            if o == 1:
                off, r = [np.zeros(3)], .1
            else:
                k = [n for n in voisins[i] if n != j]
                ref = (P[k[0]] - A) if (o == 2 and k) else np.array([0, 0, 1.])
                n = np.cross(d, np.cross(ref, d)) if o == 2 and k else np.cross(d, ref)
                n /= np.linalg.norm(n)
                off = [n * .17, -n * .17] if o == 2 else [np.zeros(3), n * .22, -n * .22]; r = .065
            for v in off:
                cyl.append(cylindre(A + v, B + v, r))
    objets = [('atomes_' + e, rgb(COULEURS.get(e, '#888888')), *fusion(m)) for e, m in spheres.items()]
    objets.append(('liaisons', rgb(LIAISON), *fusion(cyl)))
    tout = np.vstack([o[2] for o in objets])
    centre = (tout.max(axis=0) + tout.min(axis=0)) / 2
    k = min(ECHELLE, TAILLE_MAX / (tout.max(axis=0) - tout.min(axis=0)).max())
    bas = (tout[:, 1].min() - centre[1]) * k
    return [(nom, c, (V - centre) * k - [0, bas, 0], N, F) for nom, c, V, N, F in objets]


# ---------- GLB (Android) ----------
def ecrire_glb(objets, chemin, titre):
    bin_, vues, acc, maillages, noeuds, mats = bytearray(), [], [], [], [], []
    def ajout(tab, cible, type_, comp):
        nonlocal bin_
        while len(bin_) % 4: bin_.append(0)
        data = tab.tobytes()
        vues.append({'buffer': 0, 'byteOffset': len(bin_), 'byteLength': len(data), 'target': cible})
        bin_ += data
        a = {'bufferView': len(vues) - 1, 'componentType': comp, 'count': len(tab) if type_ != 'SCALAR' else tab.size, 'type': type_}
        if type_ == 'VEC3' and cible == 34962:
            a['min'] = tab.min(axis=0).tolist(); a['max'] = tab.max(axis=0).tolist()
        acc.append(a); return len(acc) - 1
    for nom, coul, V, N, F in objets:
        p = ajout(V.astype(np.float32), 34962, 'VEC3', 5126)
        n = ajout(N.astype(np.float32), 34962, 'VEC3', 5126)
        i = ajout(F.astype(np.uint32).ravel(), 34963, 'SCALAR', 5125)
        mats.append({'name': nom, 'pbrMetallicRoughness': {'baseColorFactor': lineaire(coul) + [1], 'metallicFactor': 0, 'roughnessFactor': .45}})
        maillages.append({'name': nom, 'primitives': [{'attributes': {'POSITION': p, 'NORMAL': n}, 'indices': i, 'material': len(mats) - 1}]})
        noeuds.append({'name': nom, 'mesh': len(maillages) - 1})
    while len(bin_) % 4: bin_.append(0)
    gltf = {'asset': {'version': '2.0', 'generator': 'Stéréochimie build-ar.py', 'extras': {'title': titre}},
            'scene': 0, 'scenes': [{'nodes': list(range(len(noeuds)))}], 'nodes': noeuds, 'meshes': maillages,
            'materials': mats, 'accessors': acc, 'bufferViews': vues, 'buffers': [{'byteLength': len(bin_)}]}
    js = json.dumps(gltf, separators=(',', ':')).encode()
    js += b' ' * ((4 - len(js) % 4) % 4)
    with open(chemin, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(bin_)))
        f.write(struct.pack('<II', len(js), 0x4E4F534A)); f.write(js)
        f.write(struct.pack('<II', len(bin_), 0x004E4942)); f.write(bin_)


# ---------- USDZ (iPhone, iPad) ----------
def ecrire_usdz(objets, chemin):
    from pxr import Usd, UsdGeom, UsdShade, Sdf, Gf, Vt, UsdUtils
    tmp = chemin[:-5] + '.usdc'
    st = Usd.Stage.CreateNew(tmp)
    UsdGeom.SetStageUpAxis(st, UsdGeom.Tokens.y); UsdGeom.SetStageMetersPerUnit(st, 1)
    racine = UsdGeom.Xform.Define(st, '/Molecule'); st.SetDefaultPrim(racine.GetPrim())
    for nom, coul, V, N, F in objets:
        mat = UsdShade.Material.Define(st, '/Molecule/Materiaux/' + nom)
        sh = UsdShade.Shader.Define(st, '/Molecule/Materiaux/' + nom + '/Surface')
        sh.CreateIdAttr('UsdPreviewSurface')
        sh.CreateInput('diffuseColor', Sdf.ValueTypeNames.Color3f).Set(Gf.Vec3f(*coul))
        sh.CreateInput('roughness', Sdf.ValueTypeNames.Float).Set(.45)
        sh.CreateInput('metallic', Sdf.ValueTypeNames.Float).Set(0.)
        mat.CreateSurfaceOutput().ConnectToSource(sh.ConnectableAPI(), 'surface')
        m = UsdGeom.Mesh.Define(st, '/Molecule/' + nom)
        m.CreatePointsAttr(Vt.Vec3fArray.FromNumpy(V.astype(np.float32)))
        m.CreateNormalsAttr(Vt.Vec3fArray.FromNumpy(N.astype(np.float32))); m.SetNormalsInterpolation(UsdGeom.Tokens.vertex)
        m.CreateFaceVertexCountsAttr(Vt.IntArray([3] * len(F)))
        m.CreateFaceVertexIndicesAttr(Vt.IntArray(F.astype(np.int32).ravel().tolist()))
        m.CreateSubdivisionSchemeAttr(UsdGeom.Tokens.none)
        m.CreateExtentAttr([Gf.Vec3f(*V.min(axis=0).tolist()), Gf.Vec3f(*V.max(axis=0).tolist())])
        UsdShade.MaterialBindingAPI.Apply(m.GetPrim()).Bind(mat)
    st.GetRootLayer().Save()
    if os.path.exists(chemin): os.remove(chemin)
    ok = UsdUtils.CreateNewARKitUsdzPackage(Sdf.AssetPath(tmp), chemin)
    os.remove(tmp)
    if not ok: raise RuntimeError('échec de la création de ' + chemin)


def main():
    tout = scenes()
    ids = sys.argv[1:] or [s['id'] for s in tout]
    os.makedirs(SORTIE, exist_ok=True)
    for id_ in ids:
        S = next((s for s in tout if s['id'] == id_), None)
        if not S: sys.exit('Scène inconnue : ' + id_)
        objets = scene(S)
        ecrire_glb(objets, os.path.join(SORTIE, id_ + '.glb'), S['nom'])
        ecrire_usdz(objets, os.path.join(SORTIE, id_ + '.usdz'))
        taille = sum(os.path.getsize(os.path.join(SORTIE, id_ + x)) for x in ('.glb', '.usdz'))
        print(f"{id_} : {sum(len(o[4]) for o in objets)} triangles, {taille // 1024} ko au total")


if __name__ == '__main__':
    main()
