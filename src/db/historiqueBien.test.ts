import { describe, expect, it } from 'vitest'
import { entreeEnCours, historiqueDuBien } from './historiqueBien'
import { elementPourSortie } from './sortie'
import { elementFait } from '../modeles/comptes'
import type { Edl, Element } from './types'

const edl = (id: string, typeActe: Edl['typeActe'], date: string, nom: string, extra: Partial<Edl> = {}): Edl =>
  ({ id, reference: id, typeActe, statut: 'signe', dateVisite: date, locataires: [{ id: 'l' + id, nom }], pieces: [], ...extra }) as unknown as Edl

describe('Historique d’un bien par occupation', () => {
  const edls = [
    edl('E1', 'entree', '2019-03-01', 'Ancien', { historique: { documentId: 'd', source: 'Opéra Groupe', fichier: 'x.pdf', importeLe: '' } }),
    edl('S1', 'sortie', '2022-08-31', 'Ancien', { historique: { documentId: 'd2', source: 'Opéra Groupe', fichier: 'y.pdf', importeLe: '' } }), // reliée par les noms
    edl('E2', 'entree', '2022-09-15', 'Actuel'),
    edl('S2', 'sortie', '2021-01-01', 'Inconnu'), // sortie sans entrée
    edl('B1', 'sortie', '2026-12-20', 'Actuel', { statut: 'brouillon', edlEntreeId: 'E2' }), // en préparation
    edl('C1', 'entree', '2020-01-01', 'Corbeille', { corbeille: { le: '' } }),
  ]
  const h = historiqueDuBien(edls)

  it('regroupe entrée et sortie d’un même locataire, de la plus récente à la plus ancienne', () => {
    expect(h.occupations.map((o) => [o.entree?.id, o.sortie?.id, o.enCours])).toEqual([
      ['E2', undefined, true],
      [undefined, 'S2', false],
      ['E1', 'S1', false],
    ])
  })
  it('les brouillons sont « en préparation », la corbeille est ignorée', () => {
    expect(h.enPreparation.map((e) => e.id)).toEqual(['B1'])
    expect(JSON.stringify(h)).not.toContain('C1')
  })
  it('l’entrée en cours est celle dont on prépare la sortie', () => {
    expect(entreeEnCours(h)?.id).toBe('E2')
  })
  it('une sortie reliée explicitement à son entrée l’emporte sur les noms', () => {
    const h2 = historiqueDuBien([edl('E', 'entree', '2020-01-01', 'A'), edl('S', 'sortie', '2023-01-01', 'Autre nom', { edlEntreeId: 'E' })])
    expect(h2.occupations).toHaveLength(1)
    expect(h2.occupations[0].sortie?.id).toBe('S')
  })
})

describe('Sortie préparée depuis l’entrée', () => {
  const entree: Element = { id: 'm', libelle: 'Murs — Peinture', categorie: 'revetement', equipement: false, nature: 'Peinture', etat: 'use', trousChevilles: 2, observations: ['Taches'], commentaire: 'Traces légères', photoIds: ['p1'] }
  it('vierge : même identifiant, constat à refaire', () => {
    const v = elementPourSortie(entree)
    expect(v).toMatchObject({ id: 'm', nature: 'Peinture', observations: [], photoIds: [] })
    expect(v.etat).toBeUndefined()
    expect(v.aConfirmer).toBeUndefined()
  })
  it('pré-remplie : état, trous et observations de l’entrée, à confirmer (photos non reprises)', () => {
    const v = elementPourSortie(entree, true)
    expect(v).toMatchObject({ id: 'm', etat: 'use', trousChevilles: 2, observations: ['Taches'], commentaire: 'Traces légères', aConfirmer: true, photoIds: [] })
    expect(elementFait(v)).toBe(false)
  })
})
