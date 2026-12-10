import { describe, expect, it } from 'vitest'
import { aChiffrer, proposerChiffrage, totaux, montantsLigne } from './proposition'
import type { Edl, Element, Piece } from '../db/types'

const el = (id: string, libelle: string, categorie: Element['categorie'], etat: Element['etat'], extra: Partial<Element> = {}): Element => ({ id, libelle, categorie, equipement: false, etat, observations: [], photoIds: [], ...extra })
const piece = (id: string, nom: string, modele: string, elements: Element[]): Piece => ({ id, nom, modele, elements, photoIds: [] })

/** Entrée de référence (application). */
const entree = (): Edl =>
  ({
    id: 'e', typeActe: 'entree', dateVisite: '2023-01-01', statut: 'signe',
    pieces: [
      piece('p1', 'Séjour', 'sejour', [
        el('murs', 'Murs', 'revetement', 'bon', { nature: 'Peinture', trousChevilles: 1 }),
        el('plafond', 'Plafond', 'revetement', 'bon', { nature: 'Peinture' }),
        el('sol', 'Sol', 'revetement', 'neuf', { nature: 'Carrelage' }),
        el('porte', 'Porte', 'menuiserie', 'bon', { nature: 'Bois' }),
        el('clim', 'Climatisation réversible (relevé)', 'chauffage', 'bon', { equipement: true, quantite: 1 }),
        el('fen', 'Fenêtre(s)', 'menuiserie', 'bon'),
      ]),
      piece('p2', 'WC', 'wc', [el('cuv', 'Cuvette', 'plomberie', 'bon'), el('ab', 'Abattant', 'plomberie', 'bon')]),
    ],
    cles: [
      { id: 'k1', libelle: "Porte d'entrée", nombre: 3, photoIds: [] },
      { id: 'k2', libelle: 'Boîte aux lettres', nombre: 2, photoIds: [] },
    ],
  }) as unknown as Edl

/** Sortie identique à l'entrée (rien à retenir). */
const sortieIdentique = (): Edl => ({ ...structuredClone(entree()), id: 's', typeActe: 'sortie', edlEntreeId: 'e', dateVisite: '2026-01-01' }) as Edl

describe('Proposition de chiffrage', () => {
  it('sortie identique à l’entrée : aucune retenue (0 €), seul l’entretien de clim est suggéré, décoché', () => {
    const lignes = proposerChiffrage(sortieIdentique(), entree())
    expect(lignes.filter((l) => l.inclus)).toEqual([])
    expect(lignes.map((l) => l.ouvrageId)).toEqual(['entretien-clim'])
    expect(totaux(lignes).ttc).toBe(0)
  })

  it('l’usure normale n’est pas chiffrée (neuf → bon état)', () => {
    const s = sortieIdentique()
    s.pieces[0].elements[2].etat = 'bon' // sol neuf → bon
    expect(proposerChiffrage(s, entree()).filter((l) => l.inclus)).toEqual([])
    expect(aChiffrer('neuf', 'bon')).toBe(false)
    expect(aChiffrer('bon', 'use')).toBe(true)
    expect(aChiffrer('use', 'use')).toBe(false)
  })

  it('chiffre ce qui a changé : trous en plus, murs abîmés, abattant, cuvette à nettoyer, clés manquantes', () => {
    const s = sortieIdentique()
    const [murs, , , porte] = s.pieces[0].elements
    murs.trousChevilles = 4 // 3 trous de plus
    murs.etat = 'use'
    murs.observations = ['Taches']
    porte.etat = 'mauvais'
    s.pieces[1].elements[0].aNettoyer = true
    s.pieces[1].elements[1].etat = 'hs'
    s.cles![0].nombre = 2 // 1 clé de porte manquante
    s.cles![1].nombre = 2
    const lignes = proposerChiffrage(s, entree()).filter((l) => l.inclus)
    const par = (id: string) => lignes.find((l) => l.ouvrageId === id)!
    expect(par('rebouchage-cheville').quantite).toBe(3)
    expect(par('rebouchage-cheville').designation).toContain('sur mur')
    expect(par('peinture-mur')).toMatchObject({ quantite: 30, unite: 'm²', quantiteEstimee: true })
    expect(par('peinture-porte').piece).toBe('Séjour')
    expect(par('detartrage-cuvette').motif).toBe('À nettoyer à la sortie')
    expect(par('abattant')).toBeDefined()
    expect(par('cle-porte')).toMatchObject({ quantite: 1, piece: 'Clés' })
    expect(lignes.some((l) => l.ouvrageId === 'cle-bal')).toBe(false)
  })

  it('vétusté : la remise en peinture tient compte de l’âge (3 ans), le rebouchage reste à 100 %', () => {
    const s = sortieIdentique()
    s.pieces[0].elements[0].etat = 'mauvais'
    s.pieces[0].elements[0].trousChevilles = 2
    const lignes = proposerChiffrage(s, entree())
    expect(lignes.find((l) => l.ouvrageId === 'peinture-mur-refection')!.partLocataire).toBe(88) // grille indicative : 2 ans de franchise, 12 %/an
    expect(lignes.find((l) => l.ouvrageId === 'rebouchage-cheville')!.partLocataire).toBe(100)
  })

  it('totaux : HT, TVA à 10 % et 20 %, TTC', () => {
    const l = (prixHT: number, tva: number, part = 100) => ({ id: String(prixHT), piece: 'x', designation: 'x', quantite: 2, unite: 'u', prixHT, tva, partLocataire: part, inclus: true, origine: 'manuel' as const })
    expect(montantsLigne(l(6.47, 10))).toMatchObject({ ht: 12.94, tva: 1.29, ttc: 14.23 })
    const t = totaux([l(6.47, 10), l(16.25, 20), { ...l(100, 10), inclus: false }])
    expect(t).toMatchObject({ ht: 45.44, ttc: 53.23 })
    expect(t.tvas).toEqual([{ taux: 10, base: 12.94, tva: 1.29 }, { taux: 20, base: 32.5, tva: 6.5 }])
  })
})
