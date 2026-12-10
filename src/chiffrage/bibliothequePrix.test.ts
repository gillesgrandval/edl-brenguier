import { describe, expect, it } from 'vitest'
import { BIBLIOTHEQUE, ouvrage, prixRetenu, type Ouvrage } from './bibliotheque'
import { analyserImport, cleDeColonne, COLONNES, lignesExport } from './excelBibliotheque'
import { fusionner, identiques, nouveauCode, prixPratiques } from '../db/bibliotheque'
import { proposerChiffrage } from './proposition'
import type { Chiffrage, Edl, LigneChiffrage } from '../db/types'

const peinture = () => structuredClone(ouvrage('peinture-mur'))

describe('Bibliothèque de l’appareil', () => {
  it('fusionne le défaut, les ouvrages modifiés et les ouvrages ajoutés', () => {
    const perso: Ouvrage = { id: 'perso-x', categorie: 'Divers', designation: 'Débarras de cave', unite: 'f', prixHT: 150, tva: 20, vetuste: false, source: 'Devis' }
    const b = fusionner({ prixUtilise: 'reel', ouvrages: [{ ...peinture(), prixHT: 25 }, perso] })
    expect(b.ouvrages).toHaveLength(BIBLIOTHEQUE.length + 1)
    expect(b.ouvrages.find((o) => o.id === 'peinture-mur')!.prixHT).toBe(25)
    expect(b.ouvrages.find((o) => o.id === 'perso-x')!.perso).toBe(true)
    expect(b.modifies).toEqual(new Set(['peinture-mur']))
    expect(b.prixUtilise).toBe('reel')
    // Le défaut du code n'est jamais modifié.
    expect(ouvrage('peinture-mur').prixHT).toBe(22.55)
  })

  it('sans rien d’enregistré : la bibliothèque par défaut, prix de référence', () => {
    const b = fusionner(undefined)
    expect(b.ouvrages).toEqual(BIBLIOTHEQUE)
    expect(b.prixUtilise).toBe('reference')
  })

  it('prix retenu : le réel seulement s’il est connu et demandé', () => {
    const o = { ...peinture(), prixReel: 28 }
    expect(prixRetenu(o, 'reference')).toBe(22.55)
    expect(prixRetenu(o, 'reel')).toBe(28)
    expect(prixRetenu(peinture(), 'reel')).toBe(22.55)
  })

  it('un ouvrage identique au défaut (actif non renseigné) est reconnu comme tel', () => {
    expect(identiques(peinture(), { ...peinture(), actif: undefined, marche: peinture().marche })).toBe(true)
    expect(identiques(peinture(), { ...peinture(), actif: false })).toBe(false)
  })

  it('code d’un nouvel ouvrage : lisible et unique', () => {
    expect(nouveauCode('Débarras de cave', [])).toBe('perso-debarras-de-cave')
    expect(nouveauCode('Débarras de cave', ['perso-debarras-de-cave'])).toBe('perso-debarras-de-cave-2')
  })

  it('les propositions utilisent la bibliothèque fournie', () => {
    const el = (etat: string) => ({ id: 'm', libelle: 'Murs', categorie: 'revetement', equipement: false, etat, nature: 'Peinture', observations: ['Taches'], photoIds: [] })
    const entree = { id: 'e', typeActe: 'entree', dateVisite: '2025-01-01', pieces: [{ id: 'p', nom: 'Chambre', modele: 'chambre', elements: [el('bon')], photoIds: [] }], cles: [] } as unknown as Edl
    const sortie = { ...structuredClone(entree), id: 's', typeActe: 'sortie', edlEntreeId: 'e', dateVisite: '2026-01-01' } as Edl
    sortie.pieces[0].elements[0].etat = 'use'
    const biblio = BIBLIOTHEQUE.map((o) => (o.id === 'peinture-mur' ? { ...o, prixHT: 30 } : o))
    const l = proposerChiffrage(sortie, entree, undefined, biblio).find((x) => x.ouvrageId === 'peinture-mur')!
    expect(l.prixHT).toBe(30)
  })
})

describe('Prix pratiqués', () => {
  const ligne = (ouvrageId: string, prixHT: number, inclus = true): LigneChiffrage => ({ id: Math.random().toString(), piece: 'Séjour', ouvrageId, designation: '', quantite: 1, unite: 'u', prixHT, tva: 10, partLocataire: 100, inclus, origine: 'proposition' })
  const ch = (statut: Chiffrage['statut'], lignes: LigneChiffrage[], le: string): Chiffrage => ({ edlId: le, creeLe: le, modifieLe: le, valideLe: statut === 'valide' ? le : undefined, statut, lignes })

  it('seulement les chiffrages validés, les lignes comptées et chiffrées', () => {
    const p = prixPratiques([
      ch('valide', [ligne('cle-porte', 20), ligne('cle-porte', 30), ligne('cle-porte', 99, false), ligne('badge', 0)], '2026-03-01'),
      ch('valide', [ligne('cle-porte', 25)], '2026-05-01'),
      ch('proposition', [ligne('cle-porte', 1000)], '2026-06-01'),
    ])
    expect(p.get('cle-porte')).toEqual({ n: 3, moyenne: 25, min: 20, max: 30, dernierLe: '2026-05-01' })
    expect(p.has('badge')).toBe(false)
  })
})

describe('Import Excel de la bibliothèque', () => {
  const actuels = BIBLIOTHEQUE
  const entetes = COLONNES.map((c) => c.libelle)
  const code = (d: string, pris: Set<string>) => nouveauCode(d, pris)

  it('reconnaît les en-têtes exportés et leurs variantes', () => {
    expect(entetes.map(cleDeColonne)).toEqual(COLONNES.map((c) => c.cle))
    expect(cleDeColonne('PU HT')).toBe('prixHT')
    expect(cleDeColonne('Prix facturé')).toBe('prixReel')
    expect(cleDeColonne('Libellé')).toBe('designation')
  })

  it('l’export réimporté tel quel ne change rien', () => {
    const lignes = lignesExport(actuels).map((r) => r.map((c) => (c ? c.value : null)))
    const a = analyserImport(lignes, actuels, code)
    expect(a.erreur).toBeUndefined()
    expect(a.lignes.filter((l) => l.action !== 'identique')).toEqual([])
    expect(a.lignes).toHaveLength(actuels.length)
  })

  it('modifie par code, ajoute une ligne inconnue, signale les erreurs ; cellule vide = inchangé', () => {
    const a = analyserImport(
      [
        ['Liste de prix 2027'],
        ['Code', 'Désignation', 'Prix HT de référence (€)', 'TVA (%)', 'Prix HT réel (€)', 'Date du prix réel', 'Origine du prix réel', 'Unité', 'Colonne perso'],
        ['peinture-mur', '', '24,50 €', '', 27, new Date(2027, 0, 15), 'Devis peintre n° 12', '', 'x'],
        ['', 'Débarras de cave', 150, 0.2, '', '', '', 'forfait', ''],
        ['cle-porte', '', 'abc', 7, '', '', '', '', ''],
        ['', '', '', '', '', '', '', '', ''],
      ],
      actuels,
      code,
    )
    expect(a.ignorees).toEqual(['Colonne perso'])
    const [modif, ajout, erreur] = a.lignes
    expect(a.lignes).toHaveLength(3)
    expect(modif).toMatchObject({ ligne: 3, action: 'modification' })
    expect(modif.ouvrage).toMatchObject({ id: 'peinture-mur', prixHT: 24.5, prixReel: 27, prixReelDate: '2027-01-15', prixReelSource: 'Devis peintre n° 12', designation: ouvrage('peinture-mur').designation, tva: 10 })
    expect(modif.changements).toContain('Prix HT de référence (€) : 22,55 → 24,5')
    expect(ajout).toMatchObject({ action: 'ajout', ouvrage: { id: 'perso-debarras-de-cave', prixHT: 150, tva: 20, unite: 'f', categorie: 'Divers' } })
    expect(erreur.action).toBe('erreur')
    expect(erreur.erreurs).toHaveLength(2)
  })

  it('refuse un fichier sans colonne Désignation', () => {
    expect(analyserImport([['Ville', 'Adresse']], actuels, code).erreur).toMatch(/Désignation/)
  })
})
