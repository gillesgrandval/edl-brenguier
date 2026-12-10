/* ------------------------------------------------------------------
   Proposition de chiffrage d'une sortie, d'après la comparaison avec
   l'état des lieux d'entrée (ou l'état repris d'un ancien PDF).

   Règles (inspirées des préconisations de retenue Opéra Groupe) :
   - seul ce qui a CHANGÉ depuis l'entrée est chiffré : état dégradé,
     trous de chevilles supplémentaires, élément « à nettoyer » à la sortie,
     clés manquantes ;
   - un élément identique à l'entrée ne coûte rien ;
   - remplacement et remise en peinture : part du locataire après vétusté
     (grille du Groupe) ; nettoyage et petites réparations : 100 % ;
   - surfaces inconnues : surface type de la pièce, signalée « à ajuster » ;
   - les prix viennent de la bibliothèque de l'appareil (prix de référence
     ou prix réel, au choix dans l'écran « Bibliothèque de prix ») ;
   - l'entretien annuel de la climatisation est proposé décoché (à cocher si
     le locataire ne fournit pas l'attestation).
   Tout reste modifiable : quantités, prix, part, lignes ajoutées ou retirées.
   ------------------------------------------------------------------ */

import { comparer, type LigneComparatif } from '../db/sortie'
import type { DetailCout, Edl, Element, Etat, LigneChiffrage } from '../db/types'
import { GRILLE_VETUSTE, type CategorieVetuste, type LigneGrille } from '../modeles/vetuste'
import { BIBLIOTHEQUE, TAUX_HORAIRES_DEFAUT, ouvrage, type Ouvrage } from './bibliotheque'

type Chercher = (id: string) => Ouvrage

const sansAccents = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

const CODE: Record<Etat, string> = { neuf: 'NF', tres_bon: 'TB', bon: 'BE', use: 'EU', mauvais: 'ME', hs: 'HS', absent: 'NV' }
const RANG: Partial<Record<Etat, number>> = { neuf: 0, tres_bon: 1, bon: 2, use: 3, mauvais: 4, hs: 5 }

/**
 * Dégradation à chiffrer : état moins bon qu'à l'entrée ET au moins « état d'usage ».
 * Passer de « neuf » à « bon état » relève de l'usure normale (jamais imputable).
 */
export function aChiffrer(avant: Etat | undefined, apres: Etat | undefined): boolean {
  const a = avant ? RANG[avant] : undefined
  const b = apres ? RANG[apres] : undefined
  return a !== undefined && b !== undefined && b > a && b >= RANG.use!
}

/** Murs et plafonds : marques légères → lessivage ; écaillé, taches, fissures, état mauvais → peinture. */
const ABIME = /ecaill|tache|fissur|degrad|arrach|decoll|griffe|impact|noirci|moisiss|application peinture|cloque|humid/

/** Surfaces types (m²) par pièce, faute de métré : à ajuster sur place. */
const SURFACES: Record<string, { murs: number; plafond: number; sol: number }> = {
  entree: { murs: 15, plafond: 5, sol: 5 },
  sejour: { murs: 30, plafond: 20, sol: 20 },
  piece_vie_cuisine: { murs: 35, plafond: 25, sol: 25 },
  cuisine: { murs: 10, plafond: 6, sol: 6 },
  chambre: { murs: 25, plafond: 10, sol: 10 },
  sdb: { murs: 8, plafond: 4, sol: 4 },
  salle_eau_wc: { murs: 10, plafond: 5, sol: 5 },
  wc: { murs: 6, plafond: 2, sol: 2 },
  degagement: { murs: 15, plafond: 5, sol: 5 },
}
const surface = (modele: string) => SURFACES[modele] ?? { murs: 15, plafond: 8, sol: 8 }

let compteur = 0
const nouvelIdLigne = () => `l${Date.now().toString(36)}${(compteur++).toString(36)}${Math.random().toString(36).slice(2, 6)}`

/** Ligne de chiffrage depuis un ouvrage de la bibliothèque (avec sa décomposition s'il en a une). */
export function ligneDepuisOuvrage(o: Ouvrage, piece: string, quantite: number, partVetuste: number, taux: Record<string, number> = TAUX_HORAIRES_DEFAUT, extra: Partial<LigneChiffrage> = {}): LigneChiffrage {
  const d = o.decomposition
  return {
    id: nouvelIdLigne(),
    piece,
    ouvrageId: o.id,
    designation: o.designation,
    quantite,
    unite: o.unite,
    prixHT: o.prixHT,
    tva: o.tva,
    partLocataire: o.vetuste ? partVetuste : 100,
    inclus: true,
    origine: 'proposition',
    ...(o.prixHT === 0 ? { note: 'Montant à chiffrer (devis)' } : {}),
    ...(d ? { detail: { fournitures: d.fournitures, heures: d.heures, metier: d.metier, tauxHoraire: taux[d.metier] ?? 0 } } : {}),
    ...extra,
  }
}

/** Ouvrages proposés pour un élément dégradé. */
function ouvragesDegradation(O: Chercher, el: Element, t: string, modele: string, grave: boolean): { o: Ouvrage; q: number; estimee?: boolean }[] {
  const s = surface(modele)
  if (/faience|credence/.test(t)) return /sticker|adhesif/.test(t) ? [{ o: O('stickers-credence'), q: 1 }] : [{ o: O('faience-reparation'), q: 1 }]
  const abime = grave || ABIME.test(t)
  if (/^murs?\b|\bmurs?\b/.test(t) && el.categorie === 'revetement')
    return [{ o: O(!abime ? 'lessivage-mur' : grave ? 'peinture-mur-refection' : 'peinture-mur'), q: s.murs, estimee: true }]
  if (/plafond/.test(t) && el.categorie === 'revetement') return [{ o: O(abime ? 'peinture-plafond' : 'lessivage-plafond'), q: s.plafond, estimee: true }]
  if (/plinthe/.test(t)) return [{ o: O('plinthe-remplacement'), q: 1, estimee: true }]
  if (/parquet/.test(t)) return [{ o: O('parquet-reparation'), q: s.sol, estimee: true }]
  if (/^sol\b/.test(t)) return [{ o: O('sol-reparation'), q: 1 }]
  if (/poutre/.test(t)) return [{ o: O('poutre-accroc'), q: 1 }]
  if (/poignee/.test(t)) return [{ o: O(/fenetre|baie/.test(t) ? 'poignee-fenetre' : 'poignee-porte'), q: 1 }]
  if (/placard/.test(t)) return [{ o: O(/rayon|etagere/.test(t) ? 'eclat-placard' : 'porte-placard'), q: 1 }]
  if (/meuble/.test(t)) return [{ o: O('meuble-indemnite'), q: 1 }]
  if (/fenetre|vitrage|baie|volet|velux/.test(t)) return [{ o: O('menuiserie-reparation'), q: 1 }]
  if (/porte|encadrement/.test(t)) return [{ o: O(grave ? 'peinture-porte' : 'eclat-porte'), q: 1 }]
  if (/plafonnier|applique|spot|douille|ampoule|luminaire|reglette|hublot/.test(t)) return [{ o: O('ampoule'), q: 1 }]
  if (/prise/.test(t)) return [{ o: O('enjoliveur-prise'), q: 1 }]
  if (/interrupteur|va-et-vient/.test(t)) return [{ o: O('enjoliveur-interrupteur'), q: 1 }]
  if (/abattant/.test(t)) return [{ o: O('abattant'), q: 1 }]
  if (/cuvette/.test(t)) return [{ o: O('detartrage-cuvette'), q: 1 }]
  if (/mitigeur|robinet|melangeur/.test(t))
    return /fuite/.test(t) || !/tartre/.test(t)
      ? [{ o: O('fuite-mitigeur'), q: 1 }, ...(/tartre/.test(t) ? [{ o: O('detartrage-mitigeur'), q: 1 }] : [])]
      : [{ o: O('detartrage-mitigeur'), q: 1 }]
  if (/evier/.test(t)) return [{ o: O('rayure-evier'), q: 1 }]
  if (/convecteur|radiateur|chauffe|seche|cumulus|clim/.test(t)) return [{ o: O('chauffage-reparation'), q: 1 }]
  return [{ o: O('remise-en-etat'), q: 1 }]
}

/** Ouvrages de nettoyage pour un élément « à nettoyer » à la sortie. */
function ouvragesNettoyage(O: Chercher, el: Element, t: string, modele: string): { o: Ouvrage; q: number; estimee?: boolean }[] {
  const s = surface(modele)
  if (/^sol\b/.test(t)) return [{ o: O('lavage-sol'), q: s.sol, estimee: true }]
  if (/^murs?\b/.test(t) && el.categorie === 'revetement') return [{ o: O('lessivage-mur'), q: s.murs, estimee: true }]
  if (/plafond/.test(t) && el.categorie === 'revetement') return [{ o: O('lessivage-plafond'), q: s.plafond, estimee: true }]
  if (/velux/.test(t)) return [{ o: O('nettoyage-velux'), q: 1 }]
  if (/fenetre|vitrage|baie/.test(t)) return [{ o: O(/adhesif/.test(t) ? 'adhesif-fenetre' : 'nettoyage-fenetre'), q: 1 }]
  if (/cuvette|wc/.test(t)) return [{ o: O('detartrage-cuvette'), q: 1 }]
  if (/mitigeur|robinet/.test(t)) return [{ o: O('detartrage-mitigeur'), q: 1 }]
  if (/encadrement/.test(t)) return [{ o: O('nettoyage-encadrement'), q: 1 }]
  return [{ o: O('nettoyage-ponctuel'), q: 1 }]
}

const texteElement = (el: Element) => sansAccents(`${el.libelle} ${el.nature ?? ''} ${el.commentaire ?? ''} ${el.observations.join(' ')}`)

function motif(l: LigneComparatif, extra?: string): string {
  const avant = l.entree?.etat ? CODE[l.entree.etat] : '—'
  const apres = l.element.etat ? CODE[l.element.etat] : '—'
  const obs = [...l.element.observations, l.element.commentaire].filter(Boolean).join(', ')
  return [`${avant} → ${apres}`, extra, obs].filter(Boolean).join(' · ')
}

/**
 * Propose les lignes de chiffrage d'une sortie.
 * `entree` : état des lieux d'entrée de l'application (null si la comparaison se fait avec un ancien PDF).
 */
export function proposerChiffrage(
  sortie: Edl,
  entree: Edl | null | undefined,
  grille: Record<CategorieVetuste, LigneGrille> = GRILLE_VETUSTE,
  /** Bibliothèque de prix (celle de l'appareil, prix retenus) ; par défaut, celle du code. */
  biblio: Ouvrage[] = BIBLIOTHEQUE,
  /** Coûts horaires par métier, pour décomposer les ouvrages qui le sont. */
  taux: Record<string, number> = TAUX_HORAIRES_DEFAUT,
): LigneChiffrage[] {
  const O: Chercher = (id) => ouvrage(id, biblio)
  const ligne = (o: Ouvrage, piece: string, quantite: number, partVetuste: number, extra: Partial<LigneChiffrage> = {}) => ligneDepuisOuvrage(o, piece, quantite, partVetuste, taux, extra)
  const modeleDe = new Map(sortie.pieces.flatMap((p) => p.elements.map((e) => [e.id, p.modele] as const)))
  const lignes: LigneChiffrage[] = []
  let clim = false

  for (const l of comparer(sortie, entree, grille)) {
    const el = l.element
    const t = texteElement(el)
    const modele = modeleDe.get(el.id) ?? 'autre'
    const part = Math.max(0, Math.min(100, 100 - l.vetuste))
    const base = { piece: l.piece, elementId: el.id }
    if (/climati/.test(t) && (el.quantite ?? 1) > 0) clim = true
    if (!l.entree) continue // élément ajouté depuis l'entrée : rien à comparer

    // 1. Trous de chevilles supplémentaires.
    const trous = (el.trousChevilles ?? 0) - (l.entree.trousChevilles ?? 0)
    if (trous > 0) {
      const lieu = /encadrement/.test(t) ? ' sur encadrement de porte' : /placard/.test(t) ? " à l'intérieur du placard" : /plafond/.test(t) ? ' en plafond' : /^murs?\b/.test(t) ? ' sur mur peint ou tapissé' : ''
      const o = O('rebouchage-cheville')
      lignes.push(ligne(o, l.piece, trous, part, { ...base, designation: o.designation + lieu, motif: `${trous} trou(s) de cheville de plus qu'à l'entrée` }))
    }

    // 2. État dégradé depuis l'entrée.
    if (aChiffrer(l.entree.etat, el.etat)) {
      const grave = el.etat === 'mauvais' || el.etat === 'hs'
      for (const { o, q, estimee } of ouvragesDegradation(O, el, t, modele, grave))
        lignes.push(ligne(o, l.piece, q, part, { ...base, motif: motif(l), ...(estimee ? { quantiteEstimee: true, note: 'Surface estimée : à ajuster' } : {}) }))
    }

    // 3. Nettoyage demandé à la sortie (non déjà relevé à l'entrée).
    if (el.aNettoyer && !l.entree.aNettoyer)
      for (const { o, q, estimee } of ouvragesNettoyage(O, el, t, modele)) lignes.push(ligne(o, l.piece, q, part, { ...base, motif: 'À nettoyer à la sortie', ...(estimee ? { quantiteEstimee: true, note: 'Surface estimée : à ajuster' } : {}) }))
  }

  // 4. Clés manquantes (par rapport à l'entrée de l'application).
  for (const c of sortie.cles ?? []) {
    const remis = entree?.cles?.find((x) => x.id === c.id)?.nombre
    if (remis === undefined || c.nombre >= remis) continue
    const manque = remis - c.nombre
    const t = sansAccents(c.libelle)
    const o = O(/bo[iî]te|bal\b/.test(t) ? 'cle-bal' : /badge|bip|emetteur|telecommande/.test(t) ? 'badge' : 'cle-porte')
    lignes.push(ligne(o, 'Clés', manque, 100, { designation: `${o.designation} (${c.libelle})`, motif: `${remis} remise(s) à l'entrée, ${c.nombre} restituée(s)` }))
  }

  // 5. Climatisation : entretien annuel à la charge du locataire, proposé décoché.
  if (clim)
    lignes.push(
      ligne(O('entretien-clim'), 'Logement', 1, 100, {
        inclus: false,
        motif: 'Équipement présent',
        note: "À cocher si le locataire ne fournit pas l'attestation d'entretien annuel",
      }),
    )
  return lignes
}

// --- Totaux -----------------------------------------------------------

const arrondi = (n: number) => Math.round(n * 100) / 100

/** Prix unitaire HT d'après la décomposition (fournitures + main-d'œuvre). */
export const prixUnitaireDetail = (d: Pick<DetailCout, 'fournitures' | 'heures' | 'tauxHoraire'>) => arrondi(d.fournitures + d.heures * d.tauxHoraire)

/** Frais fixes de la ligne (déplacement, autres frais). */
export const fraisFixes = (l: Pick<LigneChiffrage, 'detail'>) => (l.detail?.deplacement ?? 0) + (l.detail?.autresFrais ?? 0)

/**
 * Les trois montants d'une ligne (HT) :
 * coût brut estimé → abattement (vétusté, usure normale) → part imputable au locataire.
 */
export function montantsLigne(l: Pick<LigneChiffrage, 'quantite' | 'prixHT' | 'partLocataire' | 'tva'> & Partial<Pick<LigneChiffrage, 'detail'>>) {
  const brutExact = l.quantite * l.prixHT + fraisFixes(l)
  const brut = arrondi(brutExact)
  const ht = arrondi(brutExact * (l.partLocataire / 100))
  return { brut, abattement: arrondi(brut - ht), ht, tva: arrondi((ht * l.tva) / 100), ttc: arrondi(ht * (1 + l.tva / 100)), brutTTC: arrondi(brut * (1 + l.tva / 100)) }
}

export function totaux(lignes: LigneChiffrage[]) {
  const comptees = lignes.filter((l) => l.inclus)
  const parTva = new Map<number, { base: number; tva: number }>()
  let ht = 0
  for (const l of comptees) {
    const m = montantsLigne(l)
    ht += m.ht
    const t = parTva.get(l.tva) ?? { base: 0, tva: 0 }
    t.base += m.ht
    t.tva += m.tva
    parTva.set(l.tva, t)
  }
  const tvas = [...parTva].sort((a, b) => a[0] - b[0]).map(([taux, v]) => ({ taux, base: arrondi(v.base), tva: arrondi(v.tva) }))
  const ttc = arrondi(ht + tvas.reduce((s, v) => s + v.tva, 0))
  const somme = (f: (l: LigneChiffrage) => number, liste = comptees) => arrondi(liste.reduce((s, l) => s + f(l), 0))
  const facturees = comptees.filter((l) => l.facture)
  return {
    ht: arrondi(ht),
    tvas,
    ttc,
    aChiffrer: comptees.filter((l) => l.prixHT === 0 && !fraisFixes(l)).length,
    /** Coût brut estimé (avant abattement), HT et TTC. */
    brutHT: somme((l) => montantsLigne(l).brut),
    brutTTC: somme((l) => montantsLigne(l).brutTTC),
    /** Abattement (vétusté, usure normale), HT. */
    abattementHT: somme((l) => montantsLigne(l).abattement),
    /** Lignes comptées dont la part du locataire n'a pas encore été vérifiée. */
    nonVerifiees: comptees.filter((l) => !l.partVerifiee).length,
    /** Dépenses réellement facturées (HT, TTC) et estimation correspondante. */
    factures: facturees.length,
    factureHT: somme((l) => l.facture!.montantHT, facturees),
    factureTTC: somme((l) => l.facture!.montantHT * (1 + (l.facture!.tva ?? l.tva) / 100), facturees),
    estimeFactureHT: somme((l) => montantsLigne(l).brut, facturees),
  }
}
