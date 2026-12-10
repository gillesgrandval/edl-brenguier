/* ------------------------------------------------------------------
   Ancien état des lieux PDF → état des lieux HISTORIQUE de l'application.

   - Rapprochement avec un bien du patrimoine (adresse, étage, surface,
     numéro de compteur).
   - Une SORTIE est reliée à l'entrée du même bien : ses éléments reprennent
     les identifiants de l'entrée, ce qui permet la comparaison et le
     chiffrage des travaux.
   - L'état détaillé le plus récent devient la référence du bien (pré-remplissage
     de la prochaine visite).
   Fonctions pures (aucun accès à la base) : testables.
   ------------------------------------------------------------------ */

import type { Bien, Cle, Edl, Element, EtatReference, Personne, Piece, ReleveCompteur } from '../db/types'
import type { DocumentLu, ElementLu, PieceLue } from './opera'

const sansAccents = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** Modèle de pièce de l'application d'après le nom lu dans le PDF. */
export function modeleDePiece(nom: string, elements: ElementLu[] = []): string {
  const n = sansAccents(nom)
  const a = (re: RegExp) => elements.some((e) => re.test(e.type))
  if (/^entree/.test(n)) return 'entree'
  if (/^(sejour|salon|salle a manger|piece de vie)/.test(n)) return a(/^Evier|^Plan de travail/) ? 'piece_vie_cuisine' : 'sejour'
  if (/^cuisine/.test(n)) return 'cuisine'
  if (/^chambre/.test(n)) return 'chambre'
  if (/^(salle de bain|salle d'eau|sdb|sde)/.test(n)) return a(/^(Cuvette|Abattant|Chasse|Réservoir)/) ? 'salle_eau_wc' : 'sdb'
  if (/^wc/.test(n)) return 'wc'
  if (/^(degagement|couloir|palier|escalier)/.test(n)) return 'degagement'
  if (/^dres/.test(n)) return 'dressing'
  if (/^buanderie/.test(n)) return 'buanderie'
  if (/^cellier/.test(n)) return 'cellier'
  if (/^veranda/.test(n)) return 'veranda'
  if (/^(terrasse|balcon|loggia)/.test(n)) return 'terrasse'
  if (/^cave/.test(n)) return 'cave'
  if (/^(garage|box)/.test(n)) return 'garage'
  if (/^parking|^place/.test(n)) return 'parking'
  if (/^jardin/.test(n)) return 'jardin'
  if (/^additif exterieur|^exterieur/.test(n)) return 'exterieurs'
  return 'libre'
}

/** Un libellé d'élément compté (« Climatisation réversible ») déclencherait une saisie par unités. */
const libelleSimple = (l: string) => (/^(prises?|prises électriques|interrupteurs|points lumineux|climatisation|climatisation réversible|éclairage \/ points lumineux)$/i.test(l.trim()) ? `${l} (relevé)` : l)

function elementDe(e: ElementLu, id: string): Element {
  return {
    id,
    libelle: libelleSimple(e.libelle),
    categorie: e.categorie,
    equipement: e.equipement,
    ...(e.nature ? { nature: e.nature } : {}),
    ...(e.quantite !== undefined ? { quantite: e.quantite } : {}),
    ...(e.trous ? { trousChevilles: e.trous } : {}),
    ...(e.etat ? { etat: e.etat } : {}),
    observations: [],
    ...(e.observations ? { commentaire: e.observations } : {}),
    photoIds: [],
  }
}

/**
 * Pièces de l'état des lieux. Pour une sortie reliée à une entrée, chaque élément
 * reprend l'identifiant de l'élément correspondant de l'entrée (même pièce — par
 * nom, sinon par rang — même libellé, même rang d'apparition).
 */
export function piecesDepuisDocument(pieces: PieceLue[], nouvelId: () => string, entree?: Edl | null): Piece[] {
  return pieces.map((p, i) => {
    const pe = entree ? (entree.pieces.find((x) => sansAccents(x.nom) === sansAccents(p.nom)) ?? entree.pieces[i]) : undefined
    const vus = new Map<string, number>()
    const elements = p.elements.map((e) => {
      const lib = libelleSimple(e.libelle)
      const rang = vus.get(lib) ?? 0
      vus.set(lib, rang + 1)
      const correspondant = pe?.elements.filter((x) => x.libelle === lib)[rang]
      return elementDe(e, correspondant?.id ?? nouvelId())
    })
    return { id: pe?.id ?? nouvelId(), modele: modeleDePiece(p.nom, p.elements), nom: p.nom, elements, photoIds: [], ...(p.notes ? { commentaire: p.notes } : {}) }
  })
}

export interface OptionsHistorique {
  id: string
  documentId: string
  fichier: string
  empreinte: string
  importeLe: string
  nouvelId: () => string
  bien?: Bien
  /** Sortie : entrée du même bien, pour la comparaison et le chiffrage. */
  entree?: Edl | null
}

const ETAGE = (e?: string) => (!e ? undefined : /^(0|RDC|rdc)$/.test(e) ? 'Rez-de-chaussée' : e === '1' ? '1er étage' : /^\d+$/.test(e) ? `${e}e étage` : e)

/** État des lieux historique (verrouillé) construit à partir du document lu et validé. */
export function edlDepuisDocument(doc: DocumentLu, o: OptionsHistorique): Edl {
  const v = <T>(c: { valeur?: T }) => c.valeur
  const date = v(doc.date)!
  const typeActe = v(doc.typeActe) ?? 'entree'
  const locataires: Personne[] = (v(doc.locataires) ?? []).map((nom) => ({ id: o.nouvelId(), nom }))
  const compteurs: ReleveCompteur[] = (v(doc.compteurs) ?? []).map((c) => ({ id: o.nouvelId(), type: c.type, libelle: c.libelle, ...(c.numero ? { numero: c.numero } : {}), ...(c.index ? { index: c.index } : {}), ...(c.emplacement ? { commentaire: c.emplacement } : {}), photoIds: [] }))
  // Mêmes identifiants de clés que l'entrée (comparaison des clés restituées).
  const cles: Cle[] = (v(doc.cles) ?? []).map((c) => ({ id: o.entree?.cles?.find((x) => sansAccents(x.libelle) === sansAccents(c.libelle))?.id ?? o.nouvelId(), libelle: c.libelle, nombre: c.nombre, photoIds: [] }))
  const b = o.bien
  const maison = b ? ['maison', 'villa'].includes(b.categorie) : /^V/.test(v(doc.typologie) ?? '')
  return {
    id: o.id,
    reference: `PDF-${v(doc.mission) ?? date}`,
    typeActe,
    typeBien: maison ? 'maison' : 'appartement',
    meuble: !!v(doc.meuble),
    statut: 'signe',
    dateVisite: date,
    creeLe: o.importeLe,
    modifieLe: o.importeLe,
    ...(b ? { bienId: b.id } : {}),
    bien: {
      adresse: b?.adresse ?? v(doc.adresse) ?? '',
      codePostal: b?.codePostal ?? v(doc.codePostal) ?? '',
      ville: b?.ville ?? v(doc.ville) ?? '',
      ...(b?.lot ? { lot: b.lot } : {}),
      ...(ETAGE(v(doc.etage)) ? { etage: ETAGE(v(doc.etage)) } : {}),
      ...(v(doc.surface) ? { surface: v(doc.surface) } : {}),
      ...(v(doc.typologie) ? { nbPieces: v(doc.typologie) } : {}),
      annexes: b?.annexes ? [...b.annexes] : [],
    },
    bailleur: { raisonSociale: v(doc.bailleur) ?? '', adresse: '' },
    operateur: { nom: v(doc.operateur) ?? '' },
    locataires,
    ...(typeActe === 'sortie' && v(doc.nouvelleAdresse) ? { nouvelleAdresseLocataire: v(doc.nouvelleAdresse) } : {}),
    ...(typeActe === 'sortie' && o.entree ? { edlEntreeId: o.entree.id } : {}),
    chauffage: { mode: /collectif/i.test(v(doc.chauffage) ?? '') ? 'collectif' : 'individuel', ...(v(doc.chauffage) ? { energie: v(doc.chauffage) } : {}) },
    eauChaude: { mode: 'individuel', ...(v(doc.eauChaude) ? { energie: v(doc.eauChaude) } : {}) },
    pieces: piecesDepuisDocument(doc.pieces, o.nouvelId, typeActe === 'sortie' ? o.entree : null),
    compteurs,
    cles,
    detecteur: { photoIds: [] },
    // Signé par les parties sur le document d'origine : l'empreinte est celle du PDF importé.
    cloture: { signeLe: `${date}T12:00:00.000Z`, empreinte: o.empreinte, versionApp: 'Import PDF' },
    historique: { documentId: o.documentId, source: doc.source, fichier: o.fichier, ...(v(doc.mission) ? { mission: v(doc.mission) } : {}), importeLe: o.importeLe },
  }
}

/** État détaillé de référence du bien, d'après un état des lieux (le plus récent connu). */
export function etatReferenceDepuisEdl(edl: Edl): EtatReference {
  return {
    source: edl.historique?.source ?? 'Application',
    date: edl.dateVisite.slice(0, 10),
    ...(edl.historique?.mission ? { mission: edl.historique.mission } : {}),
    pieces: edl.pieces.map((p) => ({
      nom: p.nom,
      modele: p.modele,
      elements: p.elements.map((e) => ({
        libelle: e.libelle.replace(/ \(relevé\)$/, ''),
        ...(e.nature ? { nature: e.nature } : {}),
        categorie: e.categorie,
        equipement: e.equipement,
        ...(e.quantite !== undefined ? { quantite: e.quantite } : {}),
        ...(e.trousChevilles ? { trous: e.trousChevilles } : {}),
        etat: e.etat ?? 'absent',
        ...(e.commentaire ? { observations: e.commentaire } : {}),
      })),
    })),
  }
}

// --- Rapprochement avec le patrimoine ----------------------------------

const numeroVoie = (a: string) => sansAccents(a).match(/^\s*(\d+\s*[a-z]?)\b/)?.[1].replace(/\s+/g, '') ?? ''
const motsVoie = (a: string) => new Set(sansAccents(a).replace(/^\s*\d+\s*[a-z]?\b/, '').split(/[^a-z]+/).filter((m) => m.length > 3 && !['chemin', 'avenue', 'route', 'boulevard', 'residence', 'camping', 'appt'].includes(m)))

export interface Candidat {
  bien: Bien
  score: number
  raisons: string[]
}

/** Biens du patrimoine qui correspondent au document, du plus probable au moins probable. */
export function rapprocherBien(doc: DocumentLu, biens: Bien[]): Candidat[] {
  const adr = doc.adresse.valeur ?? ''
  const cp = doc.codePostal.valeur
  const num = numeroVoie(adr)
  const mots = motsVoie(adr)
  const etage = /^(0|RDC)$/i.test(doc.etage.valeur ?? '') ? '0' : doc.etage.valeur
  const surface = Number((doc.surface.valeur ?? '').replace(',', '.'))
  const numeros = (doc.compteurs.valeur ?? []).map((c) => c.numero).filter((n): n is string => !!n)
  const res: Candidat[] = []
  for (const b of biens) {
    const raisons: string[] = []
    let score = 0
    if (numeros.some((n) => (b.infos ?? '').includes(n))) {
      score += 100
      raisons.push('même numéro de compteur')
    }
    const memeVoie = num && numeroVoie(b.adresse) === num && [...motsVoie(b.adresse)].some((m) => mots.has(m))
    if (memeVoie && (!cp || b.codePostal === cp)) {
      score += 40
      raisons.push('même adresse')
    } else if (!score) continue
    const be = /^rez/i.test(b.etage ?? '') ? '0' : (b.etage ?? '').match(/\d+/)?.[0]
    if (etage && be !== undefined && be === etage) {
      score += 15
      raisons.push('même étage')
    }
    const bs = Number((b.surface ?? '').replace(',', '.'))
    if (surface && bs && Math.abs(bs - surface) <= 3) {
      score += 15
      raisons.push('même surface')
    }
    if (doc.typologie.valeur && b.typologie === doc.typologie.valeur) {
      score += 5
      raisons.push('même typologie')
    }
    res.push({ bien: b, score, raisons })
  }
  return res.sort((a, b) => b.score - a.score)
}
