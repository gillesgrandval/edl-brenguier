/* ------------------------------------------------------------------
   Bibliothèque de prix ↔ Excel.
   L'export et l'import ont les mêmes colonnes : on exporte, on corrige
   les prix dans Excel (devis, nouveaux tarifs), on réimporte.
   - la colonne « Code » retrouve l'ouvrage (sinon la désignation) ;
   - une ligne sans code ni désignation connue crée un nouvel ouvrage ;
   - une cellule vide ne change rien à l'ouvrage existant.
   ------------------------------------------------------------------ */

import { CATEGORIES, type Ouvrage, type Unite } from './bibliotheque'

type Cle = 'id' | 'categorie' | 'designation' | 'unite' | 'prixHT' | 'tva' | 'vetuste' | 'source' | 'marche' | 'prixReel' | 'prixReelDate' | 'prixReelSource' | 'fournitures' | 'heures' | 'metier' | 'actif'

export const COLONNES: { cle: Cle; libelle: string; largeur: number }[] = [
  { cle: 'id', libelle: 'Code', largeur: 22 },
  { cle: 'categorie', libelle: 'Catégorie', largeur: 22 },
  { cle: 'designation', libelle: 'Désignation', largeur: 60 },
  { cle: 'unite', libelle: 'Unité', largeur: 8 },
  { cle: 'prixHT', libelle: 'Prix HT de référence (€)', largeur: 14 },
  { cle: 'tva', libelle: 'TVA (%)', largeur: 8 },
  { cle: 'vetuste', libelle: 'Vétusté (oui/non)', largeur: 10 },
  { cle: 'source', libelle: 'Source du prix de référence', largeur: 22 },
  { cle: 'marche', libelle: 'Repère marché', largeur: 34 },
  { cle: 'prixReel', libelle: 'Prix HT réel (€)', largeur: 14 },
  { cle: 'prixReelDate', libelle: 'Date du prix réel', largeur: 14 },
  { cle: 'prixReelSource', libelle: 'Origine du prix réel', largeur: 28 },
  { cle: 'fournitures', libelle: 'Fournitures HT par unité (€)', largeur: 14 },
  { cle: 'heures', libelle: "Main-d'œuvre (heures par unité)", largeur: 14 },
  { cle: 'metier', libelle: 'Métier', largeur: 16 },
  { cle: 'actif', libelle: 'Actif (oui/non)', largeur: 10 },
]

const simple = (v: unknown) =>
  String(v ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9%]+/g, ' ')
    .trim()

/** Reconnaît une colonne d'après son en-tête (tolère les variantes). */
export function cleDeColonne(entete: unknown): Cle | undefined {
  const t = simple(entete)
  if (!t) return undefined
  if (/^code|^identifiant/.test(t)) return 'id'
  if (/^categ|^famille|^lot\b/.test(t)) return 'categorie'
  if (/^design|^libell|^ouvrage/.test(t)) return 'designation'
  if (/^unit/.test(t)) return 'unite'
  if (/^tva|^taux/.test(t)) return 'tva'
  if (/^vetust/.test(t)) return 'vetuste'
  if (/^actif|^visible/.test(t)) return 'actif'
  if (/^date/.test(t)) return 'prixReelDate'
  if (/^fourniture/.test(t)) return 'fournitures'
  if (/^main d|^temps|^heures?\b|^mo\b/.test(t)) return 'heures'
  if (/^metier|^corps d/.test(t)) return 'metier'
  if (/^origine/.test(t)) return 'prixReelSource'
  if (/^repere|^marche/.test(t)) return 'marche'
  if (/^source/.test(t)) return 'source'
  if (/prix/.test(t) && /reel|constat|factur|devis/.test(t)) return 'prixReel'
  if (/prix|^pu\b|tarif/.test(t)) return 'prixHT'
  return undefined
}

const vide = (v: unknown) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '')

export function lireNombre(v: unknown): number | undefined {
  if (vide(v)) return undefined
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined
  const n = Number(String(v).replace(/[€\s ]/g, '').replace(',', '.').replace(/%$/, ''))
  return Number.isFinite(n) ? n : undefined
}

function lireUnite(v: unknown): Unite | undefined {
  const t = simple(v)
  if (/^m2$|^m 2$|^m²$|^metre carre/.test(t) || String(v).trim() === 'm²') return 'm²'
  if (/^ml$|^m$|^metre lineaire/.test(t)) return 'ml'
  if (/^f$|^forfait|^ff$|^ens/.test(t)) return 'f'
  if (/^u$|^unit|^pce|^piece/.test(t)) return 'u'
  if (/^h$|^heure/.test(t)) return 'h'
  return undefined
}

function lireOuiNon(v: unknown): boolean | undefined {
  if (typeof v === 'boolean') return v
  const t = simple(v)
  if (/^(oui|o|vrai|true|1|x)$/.test(t)) return true
  if (/^(non|n|faux|false|0)$/.test(t)) return false
  return undefined
}

function lireDate(v: unknown): string | undefined {
  if (v instanceof Date && !isNaN(v.getTime())) return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}`
  const t = String(v ?? '').trim()
  let m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(t)
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
  m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t)
  if (m) return `${m[1]}-${m[2]}-${m[3]}`
  return undefined
}

export type ActionImport = 'ajout' | 'modification' | 'identique' | 'erreur'

export interface LigneImport {
  /** Numéro de ligne dans Excel (1 = en-têtes). */
  ligne: number
  action: ActionImport
  ouvrage?: Ouvrage
  avant?: Ouvrage
  /** Ex. « Prix HT de référence : 22,55 → 24,00 ». */
  changements: string[]
  erreurs: string[]
}

export interface AnalyseImport {
  lignes: LigneImport[]
  /** En-têtes non reconnus (ignorés). */
  ignorees: string[]
  erreur?: string
}

/** Valeur d'un ouvrage pour une colonne (la décomposition est à plat dans Excel). */
function valeur(o: Ouvrage, cle: Cle): unknown {
  if (cle === 'fournitures' || cle === 'heures' || cle === 'metier') return o.decomposition?.[cle]
  if (cle === 'actif') return o.actif !== false
  return o[cle]
}

const affiche = (v: unknown) => (v === undefined || v === '' ? '—' : typeof v === 'number' ? v.toLocaleString('fr-FR') : typeof v === 'boolean' ? (v ? 'oui' : 'non') : String(v))

/**
 * Analyse les lignes d'une feuille Excel par rapport à la bibliothèque actuelle.
 * `nouveauCode` fabrique le code d'un nouvel ouvrage.
 */
export function analyserImport(
  feuille: unknown[][],
  actuels: Ouvrage[],
  nouveauCode: (designation: string, pris: Set<string>) => string,
  /** Coûts horaires connus (pour vérifier les métiers). */
  taux?: Record<string, number>,
): AnalyseImport {
  const iEntetes = feuille.findIndex((r) => r.some((c) => cleDeColonne(c) === 'designation'))
  if (iEntetes < 0) return { lignes: [], ignorees: [], erreur: 'Colonne « Désignation » introuvable : utilisez le fichier exporté depuis l’application comme modèle.' }
  const entetes = feuille[iEntetes]
  const colonnes = new Map<Cle, number>()
  const ignorees: string[] = []
  entetes.forEach((e, i) => {
    const cle = cleDeColonne(e)
    if (cle && !colonnes.has(cle)) colonnes.set(cle, i)
    else if (!vide(e)) ignorees.push(String(e))
  })

  const parCode = new Map(actuels.map((o) => [o.id, o]))
  const parDesignation = new Map(actuels.map((o) => [simple(o.designation), o]))
  const pris = new Set(actuels.map((o) => o.id))
  const vus = new Set<string>()
  const lignes: LigneImport[] = []

  feuille.slice(iEntetes + 1).forEach((r, k) => {
    const ligne = iEntetes + k + 2
    const cel = (cle: Cle) => (colonnes.has(cle) ? r[colonnes.get(cle)!] : undefined)
    if (r.every(vide)) return
    const erreurs: string[] = []
    const code = vide(cel('id')) ? undefined : String(cel('id')).trim()
    const designation = vide(cel('designation')) ? undefined : String(cel('designation')).trim().replace(/\s+/g, ' ')
    const avant = (code && parCode.get(code)) || (designation ? parDesignation.get(simple(designation)) : undefined)

    if (!avant && !designation) {
      lignes.push({ ligne, action: 'erreur', changements: [], erreurs: [code ? `Code « ${code} » inconnu et désignation vide` : 'Désignation vide'] })
      return
    }

    const o: Ouvrage = avant
      ? { ...avant }
      : { id: code && !pris.has(code) ? code : nouveauCode(designation!, pris), categorie: 'Divers', designation: designation!, unite: 'u', prixHT: 0, tva: 10, vetuste: false, source: 'Import Excel' }
    if (designation) o.designation = designation

    if (!vide(cel('categorie'))) {
      const t = String(cel('categorie')).trim()
      o.categorie = CATEGORIES.find((c) => simple(c) === simple(t)) ?? t
    }
    if (!vide(cel('unite'))) {
      const u = lireUnite(cel('unite'))
      if (u) o.unite = u
      else erreurs.push(`Unité « ${cel('unite')} » inconnue (u, m², ml, h ou f)`)
    }
    for (const [cle, libelle] of [['prixHT', 'Prix de référence'], ['prixReel', 'Prix réel']] as const) {
      if (vide(cel(cle))) continue
      const n = lireNombre(cel(cle))
      if (n === undefined || n < 0) erreurs.push(`${libelle} « ${cel(cle)} » illisible`)
      else o[cle] = Math.round(n * 100) / 100
    }
    if (!vide(cel('tva'))) {
      let n = lireNombre(cel('tva'))
      if (n !== undefined && n > 0 && n < 1) n = Math.round(n * 1000) / 10 // 0,1 → 10 %
      if (n === undefined || ![0, 5.5, 10, 20].includes(n)) erreurs.push(`TVA « ${cel('tva')} » : 0, 5,5, 10 ou 20 attendu`)
      else o.tva = n
    }
    for (const cle of ['vetuste', 'actif'] as const) {
      if (vide(cel(cle))) continue
      const b = lireOuiNon(cel(cle))
      if (b === undefined) erreurs.push(`« ${cel(cle)} » : oui ou non attendu`)
      else if (cle === 'actif') o.actif = b ? undefined : false
      else o.vetuste = b
    }
    if (!vide(cel('prixReelDate'))) {
      const d = lireDate(cel('prixReelDate'))
      if (d) o.prixReelDate = d
      else erreurs.push(`Date « ${cel('prixReelDate')} » illisible (JJ/MM/AAAA)`)
    }
    for (const cle of ['source', 'marche', 'prixReelSource'] as const) if (!vide(cel(cle))) o[cle] = String(cel(cle)).trim()

    // Décomposition : fournitures + heures × taux du métier (les trois, ou rien).
    if (!vide(cel('fournitures')) || !vide(cel('heures')) || !vide(cel('metier'))) {
      const f = vide(cel('fournitures')) ? (o.decomposition?.fournitures ?? 0) : lireNombre(cel('fournitures'))
      const h = vide(cel('heures')) ? (o.decomposition?.heures ?? 0) : lireNombre(cel('heures'))
      const m = vide(cel('metier')) ? o.decomposition?.metier : String(cel('metier')).trim()
      if (f === undefined || f < 0) erreurs.push(`Fournitures « ${cel('fournitures')} » illisibles`)
      else if (h === undefined || h < 0) erreurs.push(`Main-d'œuvre « ${cel('heures')} » illisible (heures)`)
      else if (!m) erreurs.push('Métier manquant pour la décomposition')
      else if (h > 0 && taux && taux[m] === undefined) erreurs.push(`Métier « ${m} » inconnu : ajoutez son coût horaire dans la bibliothèque`)
      else o.decomposition = { fournitures: Math.round(f * 100) / 100, heures: Math.round(h * 100) / 100, metier: m }
    }

    if (vus.has(o.id)) erreurs.push('Ouvrage déjà présent plus haut dans le fichier')
    if (erreurs.length) {
      lignes.push({ ligne, action: 'erreur', ouvrage: o, avant, changements: [], erreurs })
      return
    }
    vus.add(o.id)
    pris.add(o.id)
    const changements = avant
      ? COLONNES.filter((c) => c.cle !== 'id' && affiche(valeur(avant, c.cle)) !== affiche(valeur(o, c.cle))).map((c) => `${c.libelle} : ${affiche(valeur(avant, c.cle))} → ${affiche(valeur(o, c.cle))}`)
      : []
    lignes.push({ ligne, action: !avant ? 'ajout' : changements.length ? 'modification' : 'identique', ouvrage: o, avant, changements, erreurs: [] })
  })
  return { lignes, ignorees }
}

/** Lignes d'export (en-têtes + un ouvrage par ligne), pour write-excel-file. */
export function lignesExport(ouvrages: Ouvrage[]) {
  const cel = (v: unknown) => (v === undefined || v === null || v === '' ? null : typeof v === 'number' ? { value: v } : typeof v === 'boolean' ? { value: v ? 'oui' : 'non' } : { value: String(v) })
  return [
    COLONNES.map((c) => ({ value: c.libelle, fontWeight: 'bold' as const })),
    ...ouvrages.map((o) => COLONNES.map((c) => cel(valeur(o, c.cle)))),
  ]
}

export async function exporterBibliotheque(ouvrages: Ouvrage[]): Promise<Blob> {
  const { default: writeXlsxFile } = await import('write-excel-file/browser')
  return writeXlsxFile(lignesExport(ouvrages) as never, { columns: COLONNES.map((c) => ({ width: c.largeur })), stickyRowsCount: 1 } as never).toBlob()
}
