/* ------------------------------------------------------------------
   Chiffrage d'une sortie : enregistrement, proposition automatique,
   ajustements (négociation). Rangé à part de l'état des lieux, il reste
   modifiable après la signature.
   ------------------------------------------------------------------ */

import { db } from './base'
import { lireParametres } from './parametres'
import { proposerChiffrage } from '../chiffrage/proposition'
import { bibliothequeRetenue } from './bibliotheque'
import type { Chiffrage, Edl, LigneChiffrage } from './types'
import { comparer } from './sortie'

/** Une sortie se chiffre dès qu'elle a un point de comparaison (entrée de l'application ou ancien état des lieux). */
export const chiffrable = (edl: Pick<Edl, 'typeActe' | 'edlEntreeId' | 'referenceHistorique' | 'commune'>) =>
  edl.typeActe === 'sortie' && !edl.commune && (!!edl.edlEntreeId || !!edl.referenceHistorique)

/** Grille de vétusté applicable (figée à la signature, sinon celle des Paramètres). */
export async function grilleDe(edl: Edl) {
  const p = await lireParametres()
  return (edl.grilleVetuste?.grille as typeof p.grille | undefined) ?? p.grille
}

/** Part du locataire après vétusté pour un élément (selon son âge et la grille), ou undefined. */
export async function partVetusteElement(edl: Edl, elementId?: string): Promise<number | undefined> {
  if (!elementId) return undefined
  const entree = edl.edlEntreeId ? ((await db.edls.get(edl.edlEntreeId)) ?? null) : null
  const l = comparer(edl, entree, await grilleDe(edl)).find((x) => x.element.id === elementId)
  return l ? Math.max(0, Math.min(100, 100 - l.vetuste)) : undefined
}

/** Ajoute une réparation au chiffrage de la sortie (créé au besoin) ; un chiffrage validé repasse en proposition. */
export async function ajouterReparation(edl: Edl, ligne: LigneChiffrage): Promise<void> {
  await chiffrageDe(edl)
  await majChiffrage(edl.id, (c) => {
    c.lignes.push(ligne)
    if (c.statut === 'valide') {
      c.statut = 'proposition'
      delete c.valideLe
    }
  })
}

/** Lignes proposées pour cette sortie (grille figée à la signature, sinon celle des Paramètres ; prix de la bibliothèque de l'appareil). */
export async function lignesProposees(edl: Edl) {
  const entree = edl.edlEntreeId ? ((await db.edls.get(edl.edlEntreeId)) ?? null) : null
  const p = await lireParametres()
  const grille = (edl.grilleVetuste?.grille as typeof p.grille | undefined) ?? p.grille
  const b = await bibliothequeRetenue()
  return proposerChiffrage(edl, entree, grille, b.ouvrages, b.tauxHoraires)
}

/** Chiffrage de la sortie : créé avec la proposition automatique s'il n'existe pas encore. */
export async function chiffrageDe(edl: Edl): Promise<Chiffrage> {
  const existant = await db.chiffrages.get(edl.id)
  if (existant) return existant
  const maintenant = new Date().toISOString()
  const c: Chiffrage = { edlId: edl.id, creeLe: maintenant, modifieLe: maintenant, lignes: await lignesProposees(edl), statut: 'proposition' }
  await db.chiffrages.put(c)
  return c
}

export async function enregistrerChiffrage(c: Chiffrage): Promise<void> {
  await db.chiffrages.put({ ...c, modifieLe: new Date().toISOString() })
}

/** Refait la proposition d'après l'état des lieux actuel ; les lignes ajoutées à la main sont conservées. */
export async function regenererProposition(edl: Edl): Promise<void> {
  const c = await chiffrageDe(edl)
  const manuelles = c.lignes.filter((l) => l.origine === 'manuel')
  await enregistrerChiffrage({ ...c, lignes: [...(await lignesProposees(edl)), ...manuelles], statut: 'proposition', valideLe: undefined })
}

/** Durée d'occupation lisible, ex. « 1 an et 2 mois ». */
export function dureeOccupation(debut: string | undefined, fin: string): string | undefined {
  if (!debut) return undefined
  const a = new Date(debut.slice(0, 10)), b = new Date(fin.slice(0, 10))
  let mois = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth())
  if (b.getDate() < a.getDate()) mois--
  if (mois < 0) return undefined
  const ans = Math.floor(mois / 12), m = mois % 12
  return [ans ? `${ans} an${ans > 1 ? 's' : ''}` : '', m ? `${m} mois` : ''].filter(Boolean).join(' et ') || "moins d'un mois"
}

/** Modifie le chiffrage enregistré (toujours sur sa dernière version : deux saisies rapprochées ne s'écrasent pas). */
export async function majChiffrage(edlId: string, recette: (c: Chiffrage) => void): Promise<void> {
  await db.transaction('rw', db.chiffrages, async () => {
    const c = await db.chiffrages.get(edlId)
    if (!c) return
    recette(c)
    c.modifieLe = new Date().toISOString()
    await db.chiffrages.put(c)
  })
}
