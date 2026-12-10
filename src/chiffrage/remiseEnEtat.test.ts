import { describe, expect, it } from 'vitest'
import { ligneDepuisOuvrage, montantsLigne, prixUnitaireDetail, totaux } from './proposition'
import { BIBLIOTHEQUE, TAUX_HORAIRES_DEFAUT, prixDecomposition, type Ouvrage } from './bibliotheque'
import { COLONNES_EXCEL, feuillesExcel, lignesRapport, syntheseRapport } from './remiseEnEtat'
import { analyserImport, lignesExport } from './excelBibliotheque'
import { fusionner, nouveauCode, retenue } from '../db/bibliotheque'
import type { Chiffrage, Edl, Element, LigneChiffrage } from '../db/types'

const ligne = (extra: Partial<LigneChiffrage> = {}): LigneChiffrage => ({ id: 'l1', piece: 'Chambre', designation: 'Remplacement de plinthe', quantite: 2, unite: 'ml', prixHT: 20, tva: 10, partLocataire: 60, inclus: true, origine: 'manuel', ...extra })

describe('Trois montants : brut, abattement, imputable', () => {
  it('le coût brut n’est jamais entièrement imputé : abattement = brut − part du locataire', () => {
    expect(montantsLigne(ligne())).toMatchObject({ brut: 40, abattement: 16, ht: 24, ttc: 26.4, brutTTC: 44 })
  })

  it('décomposition : fournitures + heures × coût horaire, frais ajoutés une fois', () => {
    const detail = { fournitures: 8, heures: 0.5, metier: 'Menuisier', tauxHoraire: 50, deplacement: 30, autresFrais: 10 }
    expect(prixUnitaireDetail(detail)).toBe(33)
    const m = montantsLigne(ligne({ prixHT: 33, detail }))
    expect(m.brut).toBe(2 * 33 + 40) // 106
    expect(m.ht).toBe(63.6)
    expect(m.abattement).toBe(42.4)
  })

  it('totaux : lignes non vérifiées, factures à part, sans changer l’imputable', () => {
    const lignes = [
      ligne({ id: 'a', partVerifiee: true, facture: { montantHT: 55, entreprise: 'Menuiserie test', numero: 'F-1' } }),
      ligne({ id: 'b', partLocataire: 100, prixHT: 10, quantite: 1, tva: 20 }),
      ligne({ id: 'c', inclus: false }),
    ]
    const t = totaux(lignes)
    expect(t).toMatchObject({ brutHT: 50, abattementHT: 16, ht: 34, nonVerifiees: 1, factures: 1, factureHT: 55, factureTTC: 60.5, estimeFactureHT: 40 })
  })
})

describe('Bibliothèque : décomposition et coûts horaires', () => {
  const plinthe: Ouvrage = { id: 'perso-plinthe', categorie: 'Menuiseries', designation: 'Remplacement de plinthe', unite: 'ml', prixHT: 0, tva: 10, vetuste: true, source: 'Test', decomposition: { fournitures: 6, heures: 0.4, metier: 'Menuisier' } }

  it('le prix de référence d’un ouvrage décomposé suit le coût horaire du métier', () => {
    expect(prixDecomposition(plinthe.decomposition!, TAUX_HORAIRES_DEFAUT)).toBe(26) // 6 + 0,4 × 50
    const b = fusionner({ prixUtilise: 'reference', ouvrages: [plinthe], tauxHoraires: { Menuisier: 60 } })
    expect(b.tauxHoraires.Menuisier).toBe(60)
    expect(b.tauxHoraires.Peintre).toBe(TAUX_HORAIRES_DEFAUT.Peintre)
    expect(b.ouvrages.find((o) => o.id === 'perso-plinthe')!.prixHT).toBe(30)
  })

  it('prix réel retenu : la décomposition n’est plus appliquée (elle ne correspond plus au prix)', () => {
    const b = fusionner({ prixUtilise: 'reel', ouvrages: [{ ...plinthe, prixReel: 35 }] })
    const o = retenue(b).find((x) => x.id === 'perso-plinthe')!
    expect(o.prixHT).toBe(35)
    expect(o.decomposition).toBeUndefined()
  })

  it('une ligne créée depuis un ouvrage décomposé porte le détail au taux en vigueur', () => {
    const l = ligneDepuisOuvrage({ ...plinthe, prixHT: 26 }, 'Chambre', 3, 70, TAUX_HORAIRES_DEFAUT)
    expect(l.detail).toEqual({ fournitures: 6, heures: 0.4, metier: 'Menuisier', tauxHoraire: 50 })
    expect(l.partLocataire).toBe(70)
    expect(montantsLigne(l).brut).toBe(78)
  })

  it('Excel : la décomposition s’exporte et se réimporte ; un métier inconnu est signalé', () => {
    const actuels = [...BIBLIOTHEQUE, plinthe]
    const rows = lignesExport(actuels).map((r) => r.map((c) => (c ? c.value : null)))
    expect(analyserImport(rows, actuels, nouveauCode, TAUX_HORAIRES_DEFAUT).lignes.filter((l) => l.action !== 'identique')).toEqual([])
    const entetes = rows[0] as string[]
    const i = (lib: string) => entetes.findIndex((e) => e.startsWith(lib))
    const ligneP = rows.find((r) => r[0] === 'perso-plinthe')!
    ligneP[i('Main')] = 0.5
    const autre = rows.find((r) => r[0] === 'peinture-mur')!
    autre[i('Fournitures')] = 3
    autre[i('Main')] = 0.3
    autre[i('Métier')] = 'Vitrier'
    const a = analyserImport(rows, actuels, nouveauCode, TAUX_HORAIRES_DEFAUT)
    const modif = a.lignes.find((l) => l.ouvrage?.id === 'perso-plinthe')!
    expect(modif.action).toBe('modification')
    expect(modif.ouvrage!.decomposition).toEqual({ fournitures: 6, heures: 0.5, metier: 'Menuisier' })
    expect(a.lignes.find((l) => l.ouvrage?.id === 'peinture-mur')!.erreurs[0]).toMatch(/Vitrier/)
  })
})

describe('Rapport de remise en état', () => {
  const el = (etat: Element['etat'], obs: string[] = [], photos: string[] = []): Element => ({ id: 'plinthe', libelle: 'Plinthes', categorie: 'menuiserie', equipement: false, etat, observations: obs, photoIds: photos })
  const entree = { id: 'e', typeActe: 'entree', dateVisite: '2023-01-01', pieces: [{ id: 'p', nom: 'Chambre', modele: 'chambre', elements: [el('bon', [], ['ph-e'])], photoIds: [] }] } as unknown as Edl
  const sortie = { ...structuredClone(entree), id: 's', typeActe: 'sortie', edlEntreeId: 'e', dateVisite: '2026-01-01', reference: 'EDL-TEST', bien: { adresse: '1 rue Fictive', codePostal: '00000', ville: 'Ville' } } as unknown as Edl
  sortie.pieces[0].elements[0] = el('hs', ['Cassée sur 2 m'], ['ph-s1', 'ph-s2'])
  const c: Chiffrage = {
    edlId: 's',
    creeLe: '2026-01-01',
    modifieLe: '2026-01-01',
    statut: 'proposition',
    lignes: [
      ligne({ id: 'x', piece: 'Logement', designation: 'Nettoyage', quantite: 1, prixHT: 50, partLocataire: 100 }),
      ligne({ id: 'y', elementId: 'plinthe', motif: 'Plinthe cassée', detail: { fournitures: 6, heures: 0.4, metier: 'Menuisier', tauxHoraire: 50, deplacement: 20 }, prixHT: 26, partVerifiee: true, facture: { montantHT: 80, date: '2026-02-01' } }),
      ligne({ id: 'z', inclus: false }),
    ],
  }

  it('compare avec l’état initial, ordonne par pièce, détaille fournitures et main-d’œuvre', () => {
    const r = lignesRapport(sortie, c, entree)
    expect(r.map((x) => x.ligne.id)).toEqual(['y', 'x'])
    expect(r[0]).toMatchObject({
      element: 'Plinthes',
      etatEntree: 'BE · Bon / usage normal',
      etatSortie: 'HS · Hors service',
      constatSortie: 'Cassée sur 2 m',
      photosSortie: ['ph-s1', 'ph-s2'],
      photosEntree: ['ph-e'],
      fournituresHT: 12,
      heures: 0.8,
      mainOeuvreHT: 40,
      fraisHT: 20,
      brutHT: 72,
      imputableHT: 43.2,
    })
  })

  it('synthèse : estimation et dépenses facturées distinctes ; Excel en deux feuilles', () => {
    const s = syntheseRapport(c)
    expect(s).toMatchObject({ brutHT: 122, abattementHT: 28.8, imputableHT: 93.2, valide: false, nonVerifiees: 1, factures: 1, factureHT: 80, estimeFactureHT: 72 })
    const { detail, synthese } = feuillesExcel(sortie, lignesRapport(sortie, c, entree), s, 'entrée de test')
    expect(detail[0].map((x) => x?.value)).toEqual(COLONNES_EXCEL.map((x) => x.libelle))
    const nature = COLONNES_EXCEL.findIndex((x) => x.libelle === 'Nature du montant')
    expect(detail.slice(1, 3).map((r) => r[nature]?.value)).toEqual(['Facturé', 'Estimation'])
    expect(detail[3][0]?.value).toBe('TOTAL')
    expect(synthese.some((r) => r[0]?.value === 'DÉPENSES RÉELLEMENT FACTURÉES')).toBe(true)
  })
})
