/* ------------------------------------------------------------------
   Bibliothèque de prix de l'appareil.

   La bibliothèque par défaut (chiffrage/bibliotheque.ts) n'est jamais
   modifiée : on range seulement, dans « meta », les ouvrages modifiés et
   ceux ajoutés par l'utilisateur. La bibliothèque affichée = défaut +
   modifications. Une nouvelle version de l'application peut donc ajouter
   des ouvrages sans écraser les prix saisis sur la tablette.
   ------------------------------------------------------------------ */

import { useLiveQuery } from 'dexie-react-hooks'
import { db, ecrireMeta, lireMeta } from './base'
import { BIBLIOTHEQUE, TAUX_HORAIRES_DEFAUT, prixDecomposition, prixRetenu, type Ouvrage, type PrixUtilise } from '../chiffrage/bibliotheque'
import type { Chiffrage } from './types'

export const CLE_BIBLIOTHEQUE = 'bibliotheque'

export interface BibliothequeStockee {
  /** Prix utilisé par les propositions de chiffrage. */
  prixUtilise: PrixUtilise
  /** Ouvrages modifiés (même code qu'un ouvrage par défaut) ou ajoutés (perso). */
  ouvrages: Ouvrage[]
  /** Coûts horaires HT par métier (modifiés ou ajoutés). */
  tauxHoraires?: Record<string, number>
  modifieLe?: string
}

export interface Bibliotheque {
  prixUtilise: PrixUtilise
  /** Coûts horaires HT par métier (défaut + modifications). */
  tauxHoraires: Record<string, number>
  /** Tous les ouvrages : défaut, modifiés et ajoutés. */
  ouvrages: Ouvrage[]
  /** Codes des ouvrages par défaut modifiés sur l'appareil. */
  modifies: Set<string>
  modifieLe?: string
}

const VIDE: BibliothequeStockee = { prixUtilise: 'reference', ouvrages: [] }

/** Défaut + modifications de l'appareil. */
export function fusionner(stockee: BibliothequeStockee | undefined, defaut: Ouvrage[] = BIBLIOTHEQUE): Bibliotheque {
  const s = stockee ?? VIDE
  const parCode = new Map(s.ouvrages.map((o) => [o.id, o]))
  const modifies = new Set<string>()
  const ouvrages = defaut.map((o) => {
    const m = parCode.get(o.id)
    if (!m) return o
    modifies.add(o.id)
    return { ...o, ...m, perso: false }
  })
  const codesDefaut = new Set(defaut.map((o) => o.id))
  for (const o of s.ouvrages) if (!codesDefaut.has(o.id)) ouvrages.push({ ...o, perso: true })
  const tauxHoraires = { ...TAUX_HORAIRES_DEFAUT, ...(s.tauxHoraires ?? {}) }
  // Ouvrage décomposé : le prix de référence suit les coûts horaires en vigueur.
  const avecPrix = ouvrages.map((o) => (o.decomposition ? { ...o, prixHT: prixDecomposition(o.decomposition, tauxHoraires) } : o))
  return { prixUtilise: s.prixUtilise ?? 'reference', tauxHoraires, ouvrages: avecPrix, modifies, modifieLe: s.modifieLe }
}

const lireStockee = async () => (await lireMeta<BibliothequeStockee>(CLE_BIBLIOTHEQUE)) ?? VIDE

export async function lireBibliotheque(): Promise<Bibliotheque> {
  return fusionner(await lireStockee())
}

/** Modifie (ou ajoute) le coût horaire d'un métier ; null le retire (métier ajouté) ou rétablit le défaut. */
export async function majTauxHoraire(metier: string, taux: number | null): Promise<void> {
  await modifier((s) => {
    s.tauxHoraires = { ...(s.tauxHoraires ?? {}) }
    if (taux === null) delete s.tauxHoraires[metier]
    else s.tauxHoraires[metier] = Math.round(taux * 100) / 100
  })
}

export function useBibliotheque(): Bibliotheque | undefined {
  return useLiveQuery(async () => fusionner((await db.meta.get(CLE_BIBLIOTHEQUE))?.valeur as BibliothequeStockee | undefined), [])
}

/** Bibliothèque prête pour les propositions : chaque ouvrage porte le prix retenu (référence ou réel). */
export async function bibliothequeRetenue(): Promise<{ ouvrages: Ouvrage[]; tauxHoraires: Record<string, number> }> {
  const b = await lireBibliotheque()
  return { ouvrages: retenue(b), tauxHoraires: b.tauxHoraires }
}

/** Ouvrages avec le prix retenu ; la décomposition n'est gardée que si elle correspond à ce prix. */
export function retenue(b: Bibliotheque): Ouvrage[] {
  return b.ouvrages.map((o) => {
    const prixHT = prixRetenu(o, b.prixUtilise)
    return { ...o, prixHT, decomposition: o.decomposition && prixHT === o.prixHT ? o.decomposition : undefined }
  })
}

async function modifier(f: (s: BibliothequeStockee) => void): Promise<void> {
  await db.transaction('rw', db.meta, async () => {
    const s = structuredClone(await lireStockee())
    f(s)
    s.modifieLe = new Date().toISOString()
    await ecrireMeta(CLE_BIBLIOTHEQUE, s)
  })
}

/** Enregistre des ouvrages (modifiés ou nouveaux). Un ouvrage identique au défaut n'est pas conservé. */
export async function enregistrerOuvrages(liste: Ouvrage[]): Promise<void> {
  const defaut = new Map(BIBLIOTHEQUE.map((o) => [o.id, o]))
  const maintenant = new Date().toISOString()
  await modifier((s) => {
    for (const o of liste) {
      const propre: Ouvrage = { ...o, modifieLe: maintenant }
      delete propre.perso
      s.ouvrages = s.ouvrages.filter((x) => x.id !== o.id)
      const d = defaut.get(o.id)
      if (d && identiques(d, propre)) continue
      s.ouvrages.push(propre)
    }
  })
}

const CHAMPS_COMPARES: (keyof Ouvrage)[] = ['categorie', 'designation', 'unite', 'prixHT', 'tva', 'vetuste', 'source', 'marche', 'prixReel', 'prixReelDate', 'prixReelSource', 'actif', 'decomposition']
const norm = (v: unknown) => (v === undefined || v === null || v === '' ? undefined : v)
export function identiques(a: Ouvrage, b: Ouvrage): boolean {
  return CHAMPS_COMPARES.every((k) => {
    const x = k === 'actif' ? a[k] !== false : k === 'decomposition' ? JSON.stringify(a[k] ?? null) : norm(a[k])
    const y = k === 'actif' ? b[k] !== false : k === 'decomposition' ? JSON.stringify(b[k] ?? null) : norm(b[k])
    return x === y
  })
}

/** Rétablit un ouvrage par défaut (annule les modifications) ou supprime un ouvrage ajouté. */
export async function retablirOuSupprimer(id: string): Promise<void> {
  await modifier((s) => void (s.ouvrages = s.ouvrages.filter((o) => o.id !== id)))
}

export async function changerPrixUtilise(mode: PrixUtilise): Promise<void> {
  await modifier((s) => void (s.prixUtilise = mode))
}

/** Note un prix réel (constaté dans un chiffrage, un devis…) sur un ouvrage. */
export async function noterPrixReel(id: string, prix: number, origine: string): Promise<void> {
  const o = (await lireBibliotheque()).ouvrages.find((x) => x.id === id)
  if (!o) return
  await enregistrerOuvrages([{ ...o, prixReel: prix, prixReelDate: new Date().toISOString().slice(0, 10), prixReelSource: origine }])
}

/** Code libre pour un nouvel ouvrage, d'après sa désignation. */
export function nouveauCode(designation: string, existants: Iterable<string>): string {
  const pris = new Set(existants)
  const base =
    'perso-' +
    (designation
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40) || 'ouvrage')
  let code = base
  for (let i = 2; pris.has(code); i++) code = `${base}-${i}`
  return code
}

export interface PrixPratique {
  n: number
  moyenne: number
  min: number
  max: number
  dernierLe: string
}

/** Prix pratiqués dans les chiffrages VALIDÉS (lignes comptées, prix connu), par ouvrage. */
export function prixPratiques(chiffrages: Chiffrage[]): Map<string, PrixPratique> {
  const acc = new Map<string, { prix: number[]; le: string }>()
  for (const c of chiffrages) {
    if (c.statut !== 'valide') continue
    for (const l of c.lignes) {
      if (!l.ouvrageId || !l.inclus || !(l.prixHT > 0)) continue
      const a = acc.get(l.ouvrageId) ?? { prix: [], le: '' }
      a.prix.push(l.prixHT)
      const le = c.valideLe ?? c.modifieLe
      if (le > a.le) a.le = le
      acc.set(l.ouvrageId, a)
    }
  }
  const res = new Map<string, PrixPratique>()
  for (const [id, a] of acc) {
    const moyenne = Math.round((a.prix.reduce((s, p) => s + p, 0) / a.prix.length) * 100) / 100
    res.set(id, { n: a.prix.length, moyenne, min: Math.min(...a.prix), max: Math.max(...a.prix), dernierLe: a.le })
  }
  return res
}
