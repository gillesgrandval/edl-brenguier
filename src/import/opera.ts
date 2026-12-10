/* ------------------------------------------------------------------
   Lecture d'un ancien état des lieux PDF (format Opéra Groupe).

   Entrée : les lignes de chaque page (textes et positions, lus par pdf.js).
   Sortie : les informations du document, CHACUNE avec un statut :
     identifie (lu avec certitude) · incertain (à vérifier) · manquant.
   Aucune donnée n'est envoyée : tout se passe sur l'appareil.

   État de chaque élément : sur la ligne de l'élément, une pastille (U+F06C)
   suit des cases vides (U+F020) ; leur nombre donne la colonne cochée :
   0 = NV, 1 = NF, 2 = BE, 3 = EU, 4 = ME, 5 = HS (vérifié sur les PDF).
   ------------------------------------------------------------------ */

import type { Categorie, Etat, TypeCompteur } from '../db/types'

export interface Morceau {
  x: number
  texte: string
}
export interface LignePdf {
  page: number
  y: number
  morceaux: Morceau[]
  texte: string
}

export type StatutChamp = 'identifie' | 'incertain' | 'manquant' | 'valide'
export interface Champ<T> {
  valeur?: T
  statut: StatutChamp
  /** Page du PDF où l'information a été lue. */
  page?: number
}

export interface ElementLu {
  libelle: string
  type: string
  nature?: string
  categorie: Categorie
  equipement: boolean
  quantite?: number
  trous?: number
  etat?: Etat
  observations?: string
  /** L'état n'a pas pu être lu avec certitude. */
  incertain?: boolean
}
export interface PieceLue {
  nom: string
  page: number
  elements: ElementLu[]
  notes?: string
}
export interface DocumentLu {
  source: 'Opéra Groupe' | 'Autre'
  typeActe: Champ<'entree' | 'sortie'>
  date: Champ<string>
  mission: Champ<string>
  adresse: Champ<string>
  codePostal: Champ<string>
  ville: Champ<string>
  etage: Champ<string>
  typologie: Champ<string>
  surface: Champ<string>
  meuble: Champ<boolean>
  digicode: Champ<string>
  bailleur: Champ<string>
  operateur: Champ<string>
  locataires: Champ<string[]>
  nouvelleAdresse: Champ<string>
  compteurs: Champ<{ type: TypeCompteur; libelle: string; numero?: string; index?: string; emplacement?: string }[]>
  cles: Champ<{ libelle: string; nombre: number }[]>
  chauffage: Champ<string>
  eauChaude: Champ<string>
  pieces: PieceLue[]
  /** Le texte venait de la reconnaissance de caractères (PDF scanné). */
  ocr?: boolean
}

const PUA = /[-]/g
const VIDE = ''
const PASTILLE = ''
const ETAT_COLONNE: Etat[] = ['absent', 'neuf', 'bon', 'use', 'mauvais', 'hs']

const TYPES = ['Meuble(s) haut', 'Meuble(s) bas', 'Meuble sous évier', 'Meuble sous lavabo', 'Meuble sous vasque', 'Meuble(s)', 'Balcon/Terrasse', 'Boite aux lettres', 'Plan de travail', 'Porte fenêtre', 'Porte Garage', 'Baie vitrée', 'Paroi / Cabine', "Chasse d'eau", 'Joint de faïence', 'Lave mains', 'Douille + Ampoule', 'Placard(s)', 'Accessoire(s)', 'Equipement(s)', 'Arbre(s)', 'Haie(s)', 'Massif(s)', 'Allée(s)', 'Electricité', 'Chauffage', 'Climatiseur', 'Ventilation', 'Fenêtre', 'Vitrage', 'Volet', 'Porte', 'Poignée', 'Condamnation', 'Fermeture', 'Serrure', 'Sonnette', 'Judas', 'Interphone', 'Sol', 'Plinthe', 'Murs', 'Plafond', 'Crédence', 'Joint', 'Evier', 'Lavabo', 'Douche', 'Baignoire', 'Cuvette', 'Abattant', 'Réservoir', 'Robinetterie', 'Robinet', 'Hotte', 'Façade', 'Toit', 'Cheneaux', 'Clôture', 'Portillon', 'Portail', 'Escalier', 'Place', 'Intérieur', 'Antenne', 'Mobilier', 'Box', 'Dépendance', 'Piscine', 'Cuisine', 'Electroménager']

export const categorieType = (t: string): Categorie =>
  /^(Sol|Plinthe|Murs|Plafond|Crédence|Joint)/.test(t) ? 'revetement'
  : /^(Porte|Fenêtre|Vitrage|Volet|Baie|Poignée|Condamnation|Fermeture|Serrure|Placard|Judas)/.test(t) ? 'menuiserie'
  : /^(Electricité|Douille|Interphone|Sonnette|Antenne)/.test(t) ? 'electricite'
  : /^(Chauffage|Climatiseur)/.test(t) ? 'chauffage'
  : /^(Evier|Lavabo|Douche|Baignoire|Cuvette|Abattant|Réservoir|Robinet|Chasse|Lave mains|Paroi)/.test(t) ? 'plomberie'
  : /^(Balcon|Façade|Toit|Cheneaux|Clôture|Portillon|Portail|Arbre|Haie|Massif|Allée|Piscine|Dépendance)/.test(t) ? 'exterieur'
  : 'equipement'
const EQUIPEMENT = /^(Electricité|Chauffage|Climatiseur|Ventilation|Hotte|Interphone|Sonnette|Volet|Robinet|Chasse|Equipement|Electroménager)/

/** Regroupe les morceaux de texte d'une page en lignes (même hauteur, à 2,5 points près), de haut en bas. */
export function lignesDePage(page: number, morceaux: { x: number; y: number; texte: string }[]): LignePdf[] {
  const tries = morceaux.filter((m) => m.texte !== '').sort((a, b) => b.y - a.y || a.x - b.x)
  const lignes: LignePdf[] = []
  for (const m of tries) {
    const l = lignes.find((x) => Math.abs(x.y - m.y) <= 2.5)
    if (l) l.morceaux.push({ x: m.x, texte: m.texte })
    else lignes.push({ page, y: m.y, morceaux: [{ x: m.x, texte: m.texte }], texte: '' })
  }
  for (const l of lignes) {
    l.morceaux.sort((a, b) => a.x - b.x)
    l.texte = l.morceaux.map((m) => m.texte).join(' ').replace(/\s+/g, ' ').trim()
  }
  return lignes.sort((a, b) => b.y - a.y)
}

const propre = (s: string) => s.replace(PUA, ' ').replace(/\s+/g, ' ').trim()
const champ = <T>(valeur: T | undefined, page?: number, sur = true): Champ<T> =>
  valeur === undefined || valeur === '' || (Array.isArray(valeur) && !valeur.length) ? { statut: 'manquant' } : { valeur, statut: sur ? 'identifie' : 'incertain', page }

/** Lit un état des lieux Opéra Groupe à partir des lignes de ses pages. */
export function lireDocumentOpera(pages: LignePdf[][], ocr = false): DocumentLu {
  const toutes = pages.flat()
  const textes = toutes.map((l) => ({ page: l.page, t: propre(l.texte) }))
  const chercher = (re: RegExp): { v?: string; page?: number } => {
    for (const l of textes) {
      const m = l.t.match(re)
      if (m) return { v: m[1]?.trim(), page: l.page }
    }
    return {}
  }
  const sur = !ocr
  const opera = textes.some((l) => /OPERA GROUPE|opera-groupe|Nett\. Réserve Photo/i.test(l.t))

  const typeTexte = chercher(/(?:Constat d.état des lieux en|Etat des lieux en|état des lieux d[e']?\s*)\s*(entrée|sortie)/i)
  const typeActe: Champ<'entree' | 'sortie'> = typeTexte.v ? { valeur: /sortie/i.test(typeTexte.v) ? 'sortie' : 'entree', statut: sur ? 'identifie' : 'incertain', page: typeTexte.page } : { statut: 'manquant' }
  const d = chercher(/Réalisé le (\d{2}[-/]\d{2}[-/]\d{4})/i).v ? chercher(/Réalisé le (\d{2}[-/]\d{2}[-/]\d{4})/i) : chercher(/\bDate (\d{2}[-/]\d{2}[-/]\d{4})/)
  const date = d.v ? champ(d.v.replace(/(\d{2})[-/](\d{2})[-/](\d{4})/, '$3-$2-$1'), d.page, sur) : champ<string>(undefined)
  const mission = chercher(/(?:Rdv n°|Mission n°)\s*(\d{5,})/)
  // Adresse : colonne « Lieu », parfois sur plusieurs lignes (à droite de « Adresse »).
  const adr: { v?: string; page?: number } = {}
  {
    const i = toutes.findIndex((l) => l.morceaux.some((m) => /^\s*Adresse\b/.test(m.texte)))
    if (i >= 0) {
      const l = toutes[i]
      const k = l.morceaux.findIndex((m) => /^\s*Adresse\b/.test(m.texte))
      const x = l.morceaux[k].x
      const morceaux = [l.morceaux[k].texte.replace(/^\s*Adresse\s*/, ''), ...l.morceaux.slice(k + 1).map((m) => m.texte)]
      for (let j = i + 1; j < toutes.length && j < i + 4; j++) {
        const suite = toutes[j]
        if (/Rdv n°|CP Ville/.test(suite.texte)) break
        morceaux.push(...suite.morceaux.filter((m) => m.x >= x - 2).map((m) => m.texte))
      }
      adr.v = propre(morceaux.join(' ')).replace(/\s*-\s*$/, '') || undefined
      adr.page = l.page
    }
  }
  const cp = chercher(/CP Ville (\d{5}) /)
  const ville = chercher(/CP Ville \d{5} (.+)$/)
  const etage = chercher(/\bEtage (\S+)/)
  const typ = textes.map((l) => ({ page: l.page, m: l.t.match(/Type\s+(?:(\d+)\s+Pièce\(s\)|([TV])\s?(\d))\s+([\d,]+)\s*m\s*2?\s*(Non meublé|Meublé|Vide)?/) })).find((x) => x.m)
  const digicode = chercher(/Digicode ([0-9A-Z#*]{3,})/)
  const proprietaire = chercher(/^Propriétaire (.+)$/)
  const operateur = chercher(/^(?:Opérateur|Expert) (.+?) Type\b/)
  const nouvelle = chercher(/^Nouvelle adresse (.+)$/)

  // Locataires : ligne « Nom … Nom … » sous « Entrant Sortant ».
  const locataires: string[] = []
  let pageLoc: number | undefined
  const iEnt = toutes.findIndex((l) => propre(l.texte).replace(/\s/g, '').includes('EntrantSortant'))
  if (iEnt >= 0) {
    const l = toutes[iEnt + 1]
    if (l && /^Nom\b/.test(propre(l.texte))) {
      // Colonne de gauche = entrant, de droite = sortant (selon le type d'acte, une seule est remplie).
      const noms = propre(l.texte).split(/\bNom\b/).map((x) => x.trim()).filter(Boolean)
      for (const n of noms) for (const p of n.split(/\s+(?:ET|et|&)\s+|\s*,\s*/)) if (p.trim() && p.trim() !== '-') locataires.push(p.trim().replace(/\s*-\s*$/, ''))
      pageLoc = l.page
    }
  }
  if (!locataires.length) {
    const l = chercher(/^Locataire\(s\)\s*:\s*(.+)$/)
    if (l.v) for (const p of l.v.split(/\s+(?:ET|et|&)\s+|\s*,\s*/)) if (p.replace(/-/g, '').trim()) locataires.push(p.replace(/\s*-\s*$/, '').trim())
    pageLoc = l.page
  }

  // Compteurs
  const compteurs: NonNullable<DocumentLu['compteurs']['valeur']> = []
  let pageCpt: number | undefined
  const iC = toutes.findIndex((l) => /^Compteurs Relevé/.test(propre(l.texte)))
  if (iC >= 0)
    for (let i = iC + 1; i < toutes.length && i < iC + 12; i++) {
      const t = propre(toutes[i].texte)
      if (/^Informations Chauffage|^Photos/.test(t)) break
      const m = t.match(/^(EAU CHAUDE|EAU\d?|Eau chaude|Eau froide|Electricité|GAZ|Gaz)[^)]*\)?\s*(.*)$/i)
      if (!m || /^Non\b/.test(m[2])) continue
      const type: TypeCompteur = /chaude/i.test(m[1]) ? 'eau_chaude' : /^eau/i.test(m[1]) ? 'eau_froide' : /^gaz/i.test(m[1]) ? 'gaz' : 'electricite'
      const jetons = m[2].split(/\s+/)
      const k = jetons.findIndex((j) => /^(?=.*\d)[0-9A-Z]{8,}$/.test(j))
      const index = jetons.slice(0, k >= 0 ? k : jetons.length).filter((j) => /^\d+([.,]\d+)?$/.test(j)).join(' / ')
      compteurs.push({ type, libelle: { eau_froide: 'Eau', eau_chaude: 'Eau chaude', electricite: 'Électricité', gaz: 'Gaz', autre: 'Compteur' }[type], numero: k >= 0 ? jetons[k] : undefined, index: index || undefined, emplacement: k >= 0 ? jetons.slice(k + 1).join(' ') || undefined : undefined })
      pageCpt ??= toutes[i].page
    }

  // Clés
  const cles: { libelle: string; nombre: number }[] = []
  let pageCles: number | undefined
  const iK = toutes.findIndex((l) => /^Clés Vérifiées/.test(propre(l.texte)))
  if (iK >= 0)
    for (let i = iK + 1; i < toutes.length && i < iK + 20; i++) {
      const t = propre(toutes[i].texte)
      if (/^Total clés|^NB/.test(t)) break
      const m = t.match(/^(.+?)\s+(\d+)\s+(\d+)(?:\s+(\d+))?\s+(\d+)\b/)
      if (m && !/^Non identifi/.test(m[1])) {
        cles.push({ libelle: m[1].trim(), nombre: Number(m[5]) })
        pageCles ??= toutes[i].page
      }
    }

  const chauffage = chercher(/^Mode de chauffage (.+)$/)
  const eauChaude = chercher(/^Eau chaude sanitaire (.+)$/)

  return {
    source: opera ? 'Opéra Groupe' : 'Autre',
    typeActe,
    date,
    mission: champ(mission.v, mission.page, sur),
    adresse: champ(adr.v, adr.page, sur),
    codePostal: champ(cp.v, cp.page, sur),
    ville: champ(ville.v, ville.page, sur),
    etage: champ(etage.v, etage.page, sur),
    typologie: typ?.m ? champ(`${typ.m[2] === 'V' ? 'V' : 'T'}${typ.m[1] ?? typ.m[3]}`, typ.page, sur) : champ<string>(undefined),
    surface: typ?.m ? champ(typ.m[4].replace('.', ','), typ.page, sur) : champ<string>(undefined),
    meuble: typ?.m?.[5] ? champ(typ.m[5] === 'Meublé', typ.page, sur) : champ<boolean>(undefined),
    digicode: champ(digicode.v, digicode.page, sur),
    bailleur: champ(proprietaire.v, proprietaire.page, sur),
    operateur: champ(operateur.v, operateur.page, sur),
    // Les noms sont toujours à vérifier : leur découpage (plusieurs locataires) peut être imparfait.
    locataires: locataires.length ? { valeur: locataires, statut: 'incertain', page: pageLoc } : { statut: 'manquant' },
    nouvelleAdresse: champ(nouvelle.v?.replace(/^-\s*$/, '') || undefined, nouvelle.page, sur),
    compteurs: compteurs.length ? { valeur: compteurs, statut: sur ? 'identifie' : 'incertain', page: pageCpt } : { statut: 'manquant' },
    cles: cles.length ? { valeur: cles, statut: sur ? 'identifie' : 'incertain', page: pageCles } : { statut: 'manquant' },
    chauffage: champ(chauffage.v, chauffage.page, sur),
    eauChaude: champ(eauChaude.v, eauChaude.page, sur),
    pieces: ocr ? [] : lirePieces(toutes),
    ...(ocr ? { ocr: true } : {}),
  }
}

const libelleDe = (type: string, nature?: string) => (/^(Electricité|Chauffage|Climatiseur|Equipement\(s\)|Accessoire\(s\))$/.test(type) && nature ? nature : nature ? `${type} — ${nature}` : type)
const gaucheDe = (l: LignePdf, de: number, a: number) =>
  l.morceaux
    .filter((m) => m.x >= de && m.x < a)
    .map((m) => propre(m.texte))
    .filter(Boolean)
    .join(' ')
    .trim()

/** Pièces et éléments : tableaux « Type Qté Tr NV NF BE EU ME HS Observations Nett. Réserve Photo ». */
export function lirePieces(toutes: LignePdf[]): PieceLue[] {
  const pieces: PieceLue[] = []
  let courante: PieceLue | null = null
  let colonnes: { qte: number; tr: number; obs: number; fin: number; nature: number } | null = null
  // Positions des éléments et des lignes d'observations, pour les rapprocher ensuite.
  const reperes: { el: ElementLu; page: number; y: number; piece: PieceLue }[] = []
  const orphelines: { texte: string; page: number; y: number; piece: PieceLue }[] = []
  // Libellés trop longs, renvoyés à la ligne au-dessus / au-dessous de l'élément (ex. « Climatisation / réversible »).
  const fragments: { type: string; nature: string; page: number; y: number; piece: PieceLue }[] = []
  const libelles = new Map<ElementLu, { type: string; nature: string; y: number }>()
  const obsPropres = new Map<ElementLu, { y: number; texte: string }[]>()
  for (let i = 0; i < toutes.length; i++) {
    const l = toutes[i]
    const t = propre(l.texte)
    if (/^Type\b.*\bQt[ée](?=\s|$)/.test(t)) {
      // En-tête de tableau : la ligne au-dessus porte le nom de la pièce.
      const nom = propre(toutes[i - 1]?.texte ?? '')
      const qte = l.morceaux.find((m) => /Qt/.test(m.texte))?.x ?? 204
      const me = l.morceaux.find((m) => /ME|HS/.test(m.texte))?.x ?? 288
      const nett = l.morceaux.find((m) => /Nett/.test(m.texte))?.x ?? 484
      const type = l.morceaux.find((m) => /^\s*Type\b/.test(m.texte))?.x ?? 154
      colonnes = { qte: qte - 2, tr: qte + 14, obs: me + 20, fin: nett - 4, nature: type - 25 }
      const valide = nom && !/^(Légende|NV |Etats des lieux|Notes)/.test(nom) && nom.length < 80
      if (valide && (!courante || courante.nom !== nom)) {
        courante = pieces.find((p) => p.nom === nom) ?? { nom, page: l.page, elements: [] }
        if (!pieces.includes(courante)) pieces.push(courante)
      }
      continue
    }
    if (!courante || !colonnes) continue
    if (/^Notes\b/.test(t)) {
      const n = t.replace(/^Notes\s*/, '').trim()
      if (n) courante.notes = [courante.notes, n].filter(Boolean).join(' ; ')
      continue
    }
    if (/^Etats des lieux OPERA|^Relevé des compteurs|^Inventaire des clés/.test(t)) continue
    const brut = l.morceaux.map((m) => m.texte).join(' ')
    const gauche = l.morceaux.filter((m) => m.x < colonnes!.qte).map((m) => propre(m.texte)).filter(Boolean).join(' ').trim()
    const obs = l.morceaux.filter((m) => m.x >= colonnes!.obs && m.x < colonnes!.fin).map((m) => propre(m.texte)).filter(Boolean).join(' ')
    if (gauche && brut.includes(PASTILLE) && /^[A-ZÉ]/.test(gauche)) {
      const type = TYPES.find((x) => gauche === x || gauche.startsWith(x + ' ')) ?? gauche.split(' ')[0]
      const nature = gauche.slice(type.length).trim() || undefined
      const nombre = (a: number, b: number) => {
        const m = l.morceaux.find((x) => x.x >= a && x.x < b && /^\s*\d{1,3}\s*$/.test(propre(x.texte)))
        return m ? Number(propre(m.texte)) : undefined
      }
      const quantite = nombre(colonnes.qte, colonnes.tr)
      const trous = nombre(colonnes.tr, colonnes.tr + 14)
      // Cases vides avant la pastille, dans la zone des colonnes d'état.
      const zone = l.morceaux.filter((m) => m.x >= colonnes!.tr && m.x < colonnes!.obs).map((m) => m.texte).join('')
      const n = (zone.slice(0, zone.indexOf(PASTILLE)).match(new RegExp(VIDE, 'g')) ?? []).length
      const etat = ETAT_COLONNE[n]
      const el: ElementLu = {
        libelle: libelleDe(type, nature),
        type,
        ...(nature ? { nature } : {}),
        categorie: categorieType(type),
        equipement: EQUIPEMENT.test(type),
        ...(quantite !== undefined ? { quantite } : {}),
        ...(trous ? { trous } : {}),
        etat: etat ?? 'absent',
        ...(etat ? {} : { incertain: true }),
      }
      courante.elements.push(el)
      reperes.push({ el, page: l.page, y: l.y, piece: courante })
      libelles.set(el, { type: gaucheDe(l, 0, colonnes.nature), nature: gaucheDe(l, colonnes.nature, colonnes.qte), y: l.y })
      obsPropres.set(el, obs ? [{ y: l.y, texte: obs }] : [])
      continue
    }
    // Ligne sans pastille : suite d'observations et/ou de libellé, rattachée plus tard à l'élément le plus proche
    // (les textes longs sont centrés verticalement sur la ligne de l'élément).
    if (obs) orphelines.push({ texte: obs, page: l.page, y: l.y, piece: courante })
    if (gauche) fragments.push({ type: gaucheDe(l, 0, colonnes.nature), nature: gaucheDe(l, colonnes.nature, colonnes.qte), page: l.page, y: l.y, piece: courante })
  }
  const plusProche = (o: { page: number; y: number; piece: PieceLue }) => {
    let m: (typeof reperes)[number] | undefined
    for (const r of reperes) if (r.piece === o.piece && r.page === o.page && Math.abs(r.y - o.y) < 9 && (!m || Math.abs(r.y - o.y) < Math.abs(m.y - o.y))) m = r
    return m
  }
  const ajouts = new Map<ElementLu, typeof fragments>()
  for (const f of fragments) {
    const r = plusProche(f)
    if (r) ajouts.set(r.el, [...(ajouts.get(r.el) ?? []), f])
  }
  for (const [el, fs] of ajouts) {
    const propre = libelles.get(el)!
    const lignes = [...fs, { ...propre, page: 0, piece: null as unknown as PieceLue }].sort((a, b) => b.y - a.y)
    const type = lignes.map((x) => x.type).filter(Boolean).join(' ').trim()
    const nature = lignes.map((x) => x.nature).filter(Boolean).join(' ').trim()
    const t = TYPES.find((x) => type === x || type.startsWith(x + ' ')) ?? (type.split(' ')[0] || el.type)
    el.type = t
    el.nature = [type.slice(t.length).trim(), nature].filter(Boolean).join(' ') || undefined
    if (!el.nature) delete el.nature
    el.libelle = libelleDe(t, el.nature)
    el.categorie = categorieType(t)
    el.equipement = EQUIPEMENT.test(t)
  }
  for (const o of orphelines) {
    let meilleur: (typeof reperes)[number] | undefined
    for (const r of reperes) {
      if (r.piece !== o.piece || r.page !== o.page) continue
      const d = Math.abs(r.y - o.y)
      const dm = meilleur ? Math.abs(meilleur.y - o.y) : Infinity
      // À égale distance : l'élément dont la propre ligne porte la suite du texte (bloc centré sur sa ligne).
      if (d < dm - 1.5 || (Math.abs(d - dm) <= 1.5 && obsPropres.get(r.el)!.length > 0 && obsPropres.get(meilleur!.el)!.length === 0)) meilleur = r
    }
    if (meilleur) obsPropres.get(meilleur.el)!.push({ y: o.y, texte: o.texte })
  }
  for (const [el, lignes] of obsPropres) {
    const texte = lignes
      .sort((a, b) => b.y - a.y)
      .map((x) => x.texte)
      .join(' ')
      .replace(/\s*,\s*/g, ', ')
      .replace(/[,\s]+$/, '')
      .trim()
    if (texte) el.observations = texte
  }
  return pieces.filter((p) => p.elements.length)
}
