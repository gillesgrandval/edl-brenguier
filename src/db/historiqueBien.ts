/* ------------------------------------------------------------------
   Historique d'un bien : ses états des lieux regroupés par OCCUPATION
   (entrée d'un locataire → sa sortie), qu'ils aient été faits dans
   l'application ou importés d'un ancien PDF. Fonction pure, testable.
   ------------------------------------------------------------------ */

import type { Edl } from './types'

export interface Occupation {
  entree?: Edl
  sortie?: Edl
  /** Date de début (entrée) ou, à défaut, de la sortie. */
  depuis: string
  /** En cours : entrée signée sans sortie. */
  enCours: boolean
}

export interface Historique {
  occupations: Occupation[]
  /** Visites et états des lieux non signés (en préparation). */
  enPreparation: Edl[]
  /** Pré-états des lieux et autres documents signés hors occupation. */
  autres: Edl[]
}

const noms = (e: Edl) =>
  e.locataires
    .map((l) => [l.prenom, l.nom].filter(Boolean).join(' ').trim().toLowerCase())
    .filter(Boolean)
    .sort()
    .join('|')

/** Regroupe les états des lieux d'un bien (hors corbeille) par occupation, de la plus récente à la plus ancienne. */
export function historiqueDuBien(edls: Edl[]): Historique {
  const actifs = edls.filter((e) => !e.corbeille)
  const enPreparation = actifs.filter((e) => e.statut !== 'signe').sort((a, b) => b.dateVisite.localeCompare(a.dateVisite))
  const signes = actifs.filter((e) => e.statut === 'signe')
  const entrees = signes.filter((e) => e.typeActe === 'entree').sort((a, b) => a.dateVisite.localeCompare(b.dateVisite))
  const sorties = signes.filter((e) => e.typeActe === 'sortie').sort((a, b) => a.dateVisite.localeCompare(b.dateVisite))
  const occupations: Occupation[] = entrees.map((e) => ({ entree: e, depuis: e.dateVisite, enCours: true }))
  for (const s of sorties) {
    // 1. Sortie reliée explicitement à son entrée ; 2. sinon, dernière entrée antérieure, libre, des mêmes locataires ; 3. sinon, seule.
    let o = s.edlEntreeId ? occupations.find((x) => x.entree?.id === s.edlEntreeId && !x.sortie) : undefined
    o ??= [...occupations].reverse().find((x) => x.entree && !x.sortie && x.entree.dateVisite <= s.dateVisite && noms(x.entree) && noms(x.entree) === noms(s))
    if (o) {
      o.sortie = s
      o.enCours = false
    } else occupations.push({ sortie: s, depuis: s.dateVisite, enCours: false })
  }
  return {
    occupations: occupations.sort((a, b) => b.depuis.localeCompare(a.depuis)),
    enPreparation,
    autres: signes.filter((e) => e.typeActe !== 'entree' && e.typeActe !== 'sortie').sort((a, b) => b.dateVisite.localeCompare(a.dateVisite)),
  }
}

/** Entrée signée la plus récente encore sans sortie : celle dont on prépare la sortie. */
export function entreeEnCours(h: Historique): Edl | undefined {
  return h.occupations.find((o) => o.enCours && o.entree)?.entree
}
