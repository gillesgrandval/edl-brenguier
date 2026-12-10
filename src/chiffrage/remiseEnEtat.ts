/* ------------------------------------------------------------------
   Rapport de remise en état (document distinct de l'état des lieux) :
   dégradations constatées, comparaison avec l'état initial, interventions,
   quantités, prix unitaires, fournitures, main-d'œuvre, coût brut,
   abattements, montant potentiellement imputable (après validation),
   et, À PART, les dépenses réellement facturées.
   Ce module prépare les données (PDF et Excel s'en servent).
   ------------------------------------------------------------------ */

import { comparer } from '../db/sortie'
import type { Chiffrage, Edl, Element, Etat, LigneChiffrage } from '../db/types'
import { GRILLE_VETUSTE, type CategorieVetuste, type LigneGrille } from '../modeles/vetuste'
import { ETATS } from '../libelles'
import { fraisFixes, montantsLigne, totaux } from './proposition'

const arrondi = (n: number) => Math.round(n * 100) / 100

export const libelleEtat = (e?: Etat) => (e ? `${ETATS.find((x) => x.cle === e)?.code ?? ''} · ${ETATS.find((x) => x.cle === e)?.libelle ?? e}` : '—')
const constat = (el?: Element) => (el ? [...el.observations, el.commentaire].filter(Boolean).join(', ') : '')

export interface LigneRapport {
  ligne: LigneChiffrage
  piece: string
  /** Libellé de l'élément concerné (si la ligne en a un). */
  element?: string
  etatEntree?: string
  constatEntree?: string
  etatSortie?: string
  constatSortie?: string
  /** Photos : de la sortie (élément) et de l'entrée (même élément), par identifiant. */
  photosSortie: string[]
  photosEntree: string[]
  /** Fournitures et main-d'œuvre de la ligne (HT, quantité comprise) si le prix est décomposé. */
  fournituresHT?: number
  heures?: number
  mainOeuvreHT?: number
  fraisHT: number
  brutHT: number
  abattementHT: number
  imputableHT: number
  imputableTTC: number
}

/** Lignes du rapport : seules les lignes comptées, dans l'ordre des pièces. */
export function lignesRapport(sortie: Edl, c: Chiffrage, entree: Edl | null | undefined, grille: Record<CategorieVetuste, LigneGrille> = GRILLE_VETUSTE): LigneRapport[] {
  const comp = new Map(comparer(sortie, entree, grille).map((l) => [l.element.id, l]))
  const ordre = [...sortie.pieces.map((p) => p.nom), 'Clés', 'Logement']
  const rang = (p: string) => (ordre.indexOf(p) < 0 ? ordre.length : ordre.indexOf(p))
  return c.lignes
    .filter((l) => l.inclus)
    .map((l, i) => ({ l, i }))
    .sort((a, b) => rang(a.l.piece) - rang(b.l.piece) || a.i - b.i)
    .map(({ l }) => {
      const k = l.elementId ? comp.get(l.elementId) : undefined
      const m = montantsLigne(l)
      const d = l.detail
      return {
        ligne: l,
        piece: l.piece,
        element: k?.element.libelle,
        etatEntree: k?.entree ? libelleEtat(k.entree.etat) : undefined,
        constatEntree: constat(k?.entree) || undefined,
        etatSortie: k ? libelleEtat(k.element.etat) : undefined,
        constatSortie: constat(k?.element) || undefined,
        photosSortie: k ? [...k.element.photoIds, ...(k.element.unites ?? []).flatMap((u) => u.photoIds)] : [],
        photosEntree: k?.entree ? [...k.entree.photoIds, ...(k.entree.unites ?? []).flatMap((u) => u.photoIds)] : [],
        ...(d ? { fournituresHT: arrondi(l.quantite * d.fournitures), heures: arrondi(l.quantite * d.heures), mainOeuvreHT: arrondi(l.quantite * d.heures * d.tauxHoraire) } : {}),
        fraisHT: arrondi(fraisFixes(l)),
        brutHT: m.brut,
        abattementHT: m.abattement,
        imputableHT: m.ht,
        imputableTTC: m.ttc,
      }
    })
}

export interface SyntheseRapport {
  brutHT: number
  brutTTC: number
  abattementHT: number
  imputableHT: number
  imputableTTC: number
  /** Montant convenu (négociation), s'il diffère. */
  convenuTTC?: number
  valide: boolean
  nonVerifiees: number
  aChiffrer: number
  factures: number
  factureHT: number
  factureTTC: number
  /** Coût brut estimé des seules lignes facturées (pour comparer estimation et réel). */
  estimeFactureHT: number
}

export function syntheseRapport(c: Chiffrage): SyntheseRapport {
  const t = totaux(c.lignes)
  return {
    brutHT: t.brutHT,
    brutTTC: t.brutTTC,
    abattementHT: t.abattementHT,
    imputableHT: t.ht,
    imputableTTC: t.ttc,
    ...(c.montantNegocie !== undefined && Math.abs(c.montantNegocie - t.ttc) >= 0.01 ? { convenuTTC: c.montantNegocie } : {}),
    valide: c.statut === 'valide',
    nonVerifiees: t.nonVerifiees,
    aChiffrer: t.aChiffrer,
    factures: t.factures,
    factureHT: t.factureHT,
    factureTTC: t.factureTTC,
    estimeFactureHT: t.estimeFactureHT,
  }
}

// --- Excel ---------------------------------------------------------------

type Cellule = { value: string | number; fontWeight?: 'bold'; type?: typeof Number } | null
const titre = (v: string): Cellule => ({ value: v, fontWeight: 'bold' })
const cel = (v: unknown): Cellule => (v === undefined || v === null || v === '' ? null : typeof v === 'number' ? { value: v } : { value: String(v) })

export const COLONNES_EXCEL: { libelle: string; largeur: number; valeur: (r: LigneRapport) => unknown }[] = [
  { libelle: 'Pièce', largeur: 18, valeur: (r) => r.piece },
  { libelle: 'Élément', largeur: 22, valeur: (r) => r.element },
  { libelle: 'État à l’entrée', largeur: 18, valeur: (r) => r.etatEntree },
  { libelle: 'Constat à l’entrée', largeur: 26, valeur: (r) => r.constatEntree },
  { libelle: 'État à la sortie', largeur: 18, valeur: (r) => r.etatSortie },
  { libelle: 'Constat à la sortie', largeur: 26, valeur: (r) => r.constatSortie },
  { libelle: 'Dégradation / motif', largeur: 28, valeur: (r) => r.ligne.motif },
  { libelle: 'Intervention', largeur: 44, valeur: (r) => r.ligne.designation },
  { libelle: 'Quantité', largeur: 9, valeur: (r) => r.ligne.quantite },
  { libelle: 'Unité', largeur: 7, valeur: (r) => r.ligne.unite },
  { libelle: 'Prix unitaire HT', largeur: 12, valeur: (r) => r.ligne.prixHT },
  { libelle: 'Fournitures HT', largeur: 12, valeur: (r) => r.fournituresHT },
  { libelle: 'Main-d’œuvre (h)', largeur: 11, valeur: (r) => r.heures },
  { libelle: 'Métier', largeur: 14, valeur: (r) => r.ligne.detail?.metier },
  { libelle: 'Coût horaire HT', largeur: 11, valeur: (r) => r.ligne.detail?.tauxHoraire },
  { libelle: 'Main-d’œuvre HT', largeur: 12, valeur: (r) => r.mainOeuvreHT },
  { libelle: 'Déplacement et frais HT', largeur: 12, valeur: (r) => r.fraisHT || undefined },
  { libelle: 'Coût brut estimé HT', largeur: 13, valeur: (r) => r.brutHT },
  { libelle: 'Part locataire %', largeur: 10, valeur: (r) => r.ligne.partLocataire },
  { libelle: 'Abattement HT', largeur: 12, valeur: (r) => r.abattementHT },
  { libelle: 'Imputable HT', largeur: 12, valeur: (r) => r.imputableHT },
  { libelle: 'TVA %', largeur: 7, valeur: (r) => r.ligne.tva },
  { libelle: 'Imputable TTC', largeur: 12, valeur: (r) => r.imputableTTC },
  { libelle: 'Part vérifiée', largeur: 9, valeur: (r) => (r.ligne.partVerifiee ? 'oui' : 'non') },
  { libelle: 'Nature du montant', largeur: 14, valeur: (r) => (r.ligne.facture ? 'Facturé' : 'Estimation') },
  { libelle: 'Facturé HT', largeur: 12, valeur: (r) => r.ligne.facture?.montantHT },
  { libelle: 'Entreprise', largeur: 20, valeur: (r) => r.ligne.facture?.entreprise },
  { libelle: 'N° de facture', largeur: 14, valeur: (r) => r.ligne.facture?.numero },
  { libelle: 'Date de facture', largeur: 12, valeur: (r) => r.ligne.facture?.date },
  { libelle: 'Photos (sortie)', largeur: 9, valeur: (r) => r.photosSortie.length || undefined },
]

/** Feuilles Excel : « Détail » (une ligne par intervention) et « Synthèse ». */
export function feuillesExcel(sortie: Edl, lignes: LigneRapport[], s: SyntheseRapport, source: string): { detail: Cellule[][]; synthese: Cellule[][] } {
  const somme = (f: (r: LigneRapport) => number | undefined) => arrondi(lignes.reduce((t, r) => t + (f(r) ?? 0), 0))
  const total: Cellule[] = COLONNES_EXCEL.map((c, i) => {
    if (i === 0) return titre('TOTAL')
    const sommes: Record<string, number> = {
      'Fournitures HT': somme((r) => r.fournituresHT),
      'Main-d’œuvre HT': somme((r) => r.mainOeuvreHT),
      'Déplacement et frais HT': somme((r) => r.fraisHT),
      'Coût brut estimé HT': s.brutHT,
      'Abattement HT': s.abattementHT,
      'Imputable HT': s.imputableHT,
      'Imputable TTC': s.imputableTTC,
      'Facturé HT': s.factureHT,
    }
    return c.libelle in sommes ? { value: sommes[c.libelle], fontWeight: 'bold' } : null
  })
  const b = sortie.bien
  const synthese: Cellule[][] = [
    [titre('Rapport de remise en état'), cel(sortie.reference)],
    [cel('Bien'), cel([b.adresse, b.complement, `${b.codePostal} ${b.ville}`, b.lot ? `lot ${b.lot}` : ''].filter(Boolean).join(', '))],
    [cel('Sortie du'), cel(sortie.dateVisite.slice(0, 10))],
    [cel('Comparaison avec'), cel(source)],
    [null, null],
    [titre('ESTIMATION'), titre('Montant')],
    [cel('Coût brut estimé des réparations HT'), cel(s.brutHT)],
    [cel('Coût brut estimé TTC'), cel(s.brutTTC)],
    [cel('Abattement (vétusté, usure normale) HT'), cel(s.abattementHT)],
    [cel('Montant potentiellement imputable au locataire HT'), cel(s.imputableHT)],
    [cel('Montant potentiellement imputable au locataire TTC'), cel(s.imputableTTC)],
    ...(s.convenuTTC !== undefined ? [[cel('Montant convenu TTC'), cel(s.convenuTTC)]] : []),
    [cel('Validation'), cel(s.valide ? 'Validé' : `À valider (${s.nonVerifiees} part(s) non vérifiée(s))`)],
    [null, null],
    [titre('DÉPENSES RÉELLEMENT FACTURÉES'), titre('Montant')],
    [cel('Lignes facturées'), cel(s.factures)],
    [cel('Facturé HT'), cel(s.factureHT)],
    [cel('Facturé TTC'), cel(s.factureTTC)],
    [cel('Estimation brute HT des mêmes lignes'), cel(s.estimeFactureHT)],
  ]
  return { detail: [COLONNES_EXCEL.map((c) => titre(c.libelle)), ...lignes.map((r) => COLONNES_EXCEL.map((c) => cel(c.valeur(r)))), total], synthese }
}

export async function exporterRapportExcel(sortie: Edl, lignes: LigneRapport[], s: SyntheseRapport, source: string): Promise<Blob> {
  const { default: writeXlsxFile } = await import('write-excel-file/browser')
  const { detail, synthese } = feuillesExcel(sortie, lignes, s, source)
  // Plusieurs feuilles : un tableau d'objets « feuille » (write-excel-file 4).
  return writeXlsxFile([
    { sheet: 'Détail', data: detail, columns: COLONNES_EXCEL.map((c) => ({ width: c.largeur })), stickyRowsCount: 1 },
    { sheet: 'Synthèse', data: synthese, columns: [{ width: 48 }, { width: 40 }] },
  ] as never).toBlob()
}

export function nomFichierRapport(edl: Edl, extension: 'pdf' | 'xlsx'): string {
  const adresse = (edl.bien.adresse || 'bien').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40)
  return `${edl.reference}_Remise-en-etat_${adresse}.${extension}`
}
