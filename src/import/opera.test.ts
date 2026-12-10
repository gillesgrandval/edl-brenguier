/* Lecture d'un état des lieux au format Opéra, sur des pages FICTIVES reproduisant la mise en page. */
import { describe, expect, it } from 'vitest'
import { lignesDePage, lireDocumentOpera, type LignePdf } from './opera'
import { edlDepuisDocument, modeleDePiece, rapprocherBien } from './historique'
import { proposerChiffrage, totaux } from '../chiffrage/proposition'
import type { Bien } from '../db/types'

const V = ''
const P = ''
/** Cases d'état : n cases vides avant la pastille (0 = NV … 5 = HS). */
const etat = (n: number) => [...Array(n)].map(() => V).join(' ') + ` ${P}${V} ${V}`
type M = [number, string]
const ligne = (y: number, morceaux: M[]) => morceaux.map(([x, texte]) => ({ x, y, texte }))

function pageGarde(type: 'entrée' | 'sortie', date: string, locataire: string): LignePdf[] {
  return lignesDePage(1, [
    ...ligne(780, [[40, `Constat d’état des lieux en ${type}`]]),
    ...ligne(770, [[40, `Réalisé le ${date}`]]),
    ...ligne(700, [[40, 'Nom BRENGUIER'], [250, 'Adresse 12 CHEMIN DES ESSAIS -']]),
    ...ligne(686, [[40, 'DEVELOPPEMENT'], [252, 'RESIDENCE TEST']]),
    ...ligne(671, [[40, 'Rdv n° 999001'], [250, 'CP Ville 83400 HYERES']]),
    ...ligne(656, [[40, `Date ${date}`], [250, 'Digicode 1234A']]),
    ...ligne(641, [[40, 'Heure 10h00'], [250, 'Etage 1']]),
    ...ligne(626, [[40, 'Opérateur Mme TEST OPERATRICE'], [250, 'Type 2 Pièce(s) 41 m 2 Non meublé']]),
    ...ligne(611, [[40, 'Propriétaire BRENGUIER DEVELOPPEMENT']]),
    ...ligne(580, [[40, 'En tr an t'], [250, 'Sor t an t']]),
    ...ligne(565, [[40, `Nom ${locataire}`], [250, 'Nom']]),
    ...(type === 'sortie' ? ligne(550, [[40, 'Nouvelle adresse 3 RUE AILLEURS 13001 MARSEILLE']]) : []),
  ])
}

function pagePieces(sortie: boolean): LignePdf[] {
  const entete = (): M[] => [[154, 'Type'], [204, 'Qté Tr'], [233, 'NV NF'], [262, 'BE EU'], [288, 'ME HS'], [377, 'Observations'], [484, 'Nett. Réserve Photo']]
  return lignesDePage(2, [
    ...ligne(740, [[319, 'Séjour']]),
    ...ligne(725, entete()),
    ...ligne(710, [[106, 'Sol'], [146, 'Carrelage'], [238, etat(2)]]),
    // Murs : observations sur 3 lignes, centrées sur la ligne de l'élément ; 2 trous de chevilles à la sortie.
    ...ligne(700, [[319, 'Quelques traces , Trou(s)']]),
    ...ligne(690, [[99, 'Murs'], [148, 'Peinture'], ...(sortie ? ([[222, '2']] as M[]) : []), [238, etat(sortie ? 3 : 2)], [319, 'rebouchés , Trace de']]),
    ...ligne(680, [[319, 'cadre,']]),
    ...ligne(665, [[84, 'Electricité'], [138, 'Prise classique'], [208, '4'], [238, etat(2)], [319, 'Fonctionnement NV,']]),
    ...ligne(650, [[83, 'Chauffage'], [148, 'Climatisation réversible'], [208, '1'], [238, etat(0)]]),
    ...ligne(635, [[97, 'Notes']]),
    ...ligne(600, [[319, 'Cuisine']]),
    ...ligne(585, entete()),
    ...ligne(570, [[93, 'Evier'], [146, 'Inox simple bac'], [238, etat(sortie ? 4 : 2)], [319, sortie ? 'Rayure(s) profondes,' : '']]),
  ])
}

const entreeLue = lireDocumentOpera([pageGarde('entrée', '01-03-2022', 'DUPONT TEST'), pagePieces(false)])
const sortieLue = lireDocumentOpera([pageGarde('sortie', '01-03-2025', 'DUPONT TEST'), pagePieces(true)])

describe('Lecture d’un PDF Opéra', () => {
  it('informations générales, avec leur statut et leur page', () => {
    expect(entreeLue.typeActe).toEqual({ valeur: 'entree', statut: 'identifie', page: 1 })
    expect(entreeLue.date.valeur).toBe('2022-03-01')
    expect(entreeLue.adresse.valeur).toBe('12 CHEMIN DES ESSAIS - RESIDENCE TEST')
    expect(entreeLue.codePostal.valeur).toBe('83400')
    expect(entreeLue.etage.valeur).toBe('1')
    expect(entreeLue.typologie.valeur).toBe('T2')
    expect(entreeLue.surface.valeur).toBe('41')
    expect(entreeLue.digicode.valeur).toBe('1234A')
    expect(entreeLue.meuble.valeur).toBe(false)
    expect(entreeLue.mission.valeur).toBe('999001')
    expect(entreeLue.locataires).toMatchObject({ valeur: ['DUPONT TEST'], statut: 'incertain' }) // noms : toujours à vérifier
    expect(sortieLue.typeActe.valeur).toBe('sortie')
    expect(sortieLue.nouvelleAdresse.valeur).toBe('3 RUE AILLEURS 13001 MARSEILLE')
    expect(entreeLue.compteurs.statut).toBe('manquant')
  })
  it('pièces et éléments : état (colonne cochée), quantité, trous, observations', () => {
    expect(entreeLue.pieces.map((p) => `${p.nom}:${p.elements.length}`)).toEqual(['Séjour:4', 'Cuisine:1'])
    const [sol, murs, prise, clim] = sortieLue.pieces[0].elements
    expect(sol).toMatchObject({ libelle: 'Sol — Carrelage', etat: 'bon', categorie: 'revetement' })
    expect(murs).toMatchObject({ etat: 'use', trous: 2, observations: 'Quelques traces, Trou(s) rebouchés, Trace de cadre' })
    expect(prise).toMatchObject({ libelle: 'Prise classique', quantite: 4, etat: 'bon', equipement: true })
    expect(clim.etat).toBe('absent') // NV
    expect(sortieLue.pieces[1].elements[0]).toMatchObject({ libelle: 'Evier — Inox simple bac', etat: 'mauvais' })
  })
  it('modèle de pièce de l’application', () => {
    expect(modeleDePiece('Séjour')).toBe('sejour')
    expect(modeleDePiece('Salle de bain 1', [{ type: 'Cuvette' } as never])).toBe('salle_eau_wc')
    expect(modeleDePiece('Cave 1 au -1')).toBe('cave')
  })
})

describe('Sortie importée reliée à son entrée : chiffrage des travaux', () => {
  let n = 0
  const id = () => `id${n++}`
  const entree = edlDepuisDocument(entreeLue, { id: 'E', documentId: 'd1', fichier: 'entree.pdf', empreinte: 'a', importeLe: '2026-12-10', nouvelId: id })
  const sortie = edlDepuisDocument(sortieLue, { id: 'S', documentId: 'd2', fichier: 'sortie.pdf', empreinte: 'b', importeLe: '2026-12-10', nouvelId: id, entree })

  it('état des lieux historique verrouillé, PDF d’origine référencé', () => {
    expect(sortie).toMatchObject({ statut: 'signe', typeActe: 'sortie', edlEntreeId: 'E', dateVisite: '2025-03-01', historique: { documentId: 'd2', source: 'Opéra Groupe' } })
    expect(sortie.cloture?.versionApp).toBe('Import PDF')
    // Un libellé d'élément compté garde une forme simple (pas de saisie par unités).
    expect(sortie.pieces[0].elements[3].libelle).toBe('Climatisation réversible (relevé)')
  })
  it('les éléments de la sortie reprennent les identifiants de l’entrée', () => {
    expect(sortie.pieces.flatMap((p) => p.elements.map((e) => e.id))).toEqual(entree.pieces.flatMap((p) => p.elements.map((e) => e.id)))
  })
  it('proposition : murs (EU + 2 trous) et évier (ME) chiffrés, le reste non', () => {
    const lignes = proposerChiffrage(sortie, entree).filter((l) => l.inclus)
    expect(lignes.map((l) => l.ouvrageId).sort()).toEqual(['lessivage-mur', 'rebouchage-cheville', 'rayure-evier'].sort())
    expect(totaux(lignes).ttc).toBeGreaterThan(0)
  })
})

describe('Rapprochement avec le patrimoine', () => {
  const bien = (id: string, adresse: string, etage: string, surface: string, infos = ''): Bien =>
    ({ id, adresse, codePostal: '83400', ville: 'Hyères', etage, surface, categorie: 'appartement', annexes: [], equipements: [], pieces: [], compteurs: [], infos, creeLe: '', modifieLe: '' }) as Bien
  it('même adresse, même étage, même surface : en tête', () => {
    const c = rapprocherBien(entreeLue, [bien('a', '12 Chemin des Essais', 'Rez-de-chaussée', '60'), bien('b', '12 Chemin des Essais', '1er étage', '41'), bien('c', '5 Rue Autre', '1er étage', '41')])
    expect(c.map((x) => x.bien.id)).toEqual(['b', 'a'])
    expect(c[0].raisons).toEqual(['même adresse', 'même étage', 'même surface'])
  })
})
