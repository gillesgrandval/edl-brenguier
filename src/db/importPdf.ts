/* ------------------------------------------------------------------
   Enregistrement d'un ancien état des lieux PDF importé :
   - le PDF d'origine est conservé (table « documents ») ;
   - un état des lieux HISTORIQUE (verrouillé) est créé ;
   - il est rattaché à un bien (existant, ou fiche créée) ;
   - une sortie est reliée à l'entrée du bien (comparaison, chiffrage) ;
   - l'état détaillé le plus récent devient la référence du bien.
   ------------------------------------------------------------------ */

import { db, nouvelId } from './base'
import { sha256 } from './cloture'
import { bienVide, enregistrerBien } from './patrimoine'
import { edlDepuisDocument, etatReferenceDepuisEdl, modeleDePiece } from '../import/historique'
import type { DocumentLu } from '../import/opera'
import type { Bien, CategorieBien, Edl } from './types'

const casse = (s: string) => s.toLowerCase().replace(/(^|[\s'’(-])(\p{L})/gu, (_m, a: string, b: string) => a + b.toUpperCase()).replace(/\b(De|Des|Du|La|Le|Les|Et|Au|Aux)\b/g, (m) => m.toLowerCase())

export async function empreinteFichier(f: Blob): Promise<string> {
  return sha256(await f.arrayBuffer())
}

/** Import déjà fait de ce même fichier (même empreinte). */
export async function importExistant(empreinte: string): Promise<Edl | undefined> {
  const d = await db.documents.where('empreinte').equals(empreinte).first()
  if (!d) return undefined
  return (await db.edls.toArray()).find((e) => e.historique?.documentId === d.id)
}

/** Entrées (signées, y compris historiques) d'un bien, antérieures à une date : candidates pour relier une sortie. */
export async function entreesDuBien(bienId: string, avant: string): Promise<Edl[]> {
  return (await db.edls.where('bienId').equals(bienId).toArray())
    .filter((e) => e.typeActe === 'entree' && e.statut === 'signe' && !e.corbeille && e.dateVisite.slice(0, 10) <= avant.slice(0, 10))
    .sort((a, b) => b.dateVisite.localeCompare(a.dateVisite))
}

/** Fiche de bien créée à partir du document (adresse, étage, surface, pièces, compteurs). */
function bienDepuisDocument(doc: DocumentLu): Bien {
  const b = bienVide()
  const v = <T>(c: { valeur?: T }) => c.valeur
  const typologie = v(doc.typologie)
  const categorie: CategorieBien = /^V/.test(typologie ?? '') ? 'villa' : 'appartement'
  const etage = v(doc.etage)
  const libelleEtage = etage ? (/^(0|RDC)$/i.test(etage) ? 'Rez-de-chaussée' : etage === '1' ? '1er étage' : `${etage}e étage`) : undefined
  return {
    ...b,
    // Référence lisible, comme les fiches du patrimoine du groupe : « 1er étage · T2 · 35 m² ».
    reference: [categorie === 'villa' ? 'Villa' : libelleEtage, typologie, v(doc.surface) ? `${v(doc.surface)} m²` : undefined].filter(Boolean).join(' · ') || undefined,
    categorie,
    ...(typologie ? { typologie, nbPieces: typologie.replace(/^\D+/, '') } : {}),
    adresse: casse(v(doc.adresse) ?? ''),
    codePostal: v(doc.codePostal) ?? '',
    ville: casse(v(doc.ville) ?? ''),
    residence: casse(v(doc.adresse) ?? ''),
    ...(libelleEtage ? { etage: libelleEtage } : {}),
    ...(v(doc.surface) ? { surface: v(doc.surface) } : {}),
    ...(v(doc.bailleur) ? { societe: casse(v(doc.bailleur)!) } : {}),
    pieces: doc.pieces.map((p) => ({ modele: modeleDePiece(p.nom, p.elements), nom: p.nom })),
    compteurs: [...new Set((v(doc.compteurs) ?? []).map((c) => c.type))],
    infos: [
      `Fiche créée à l'import de l'état des lieux ${doc.source} du ${v(doc.date)?.split('-').reverse().join('/')}${v(doc.mission) ? ` (mission ${v(doc.mission)})` : ''}.`,
      v(doc.digicode) ? `Digicode : ${v(doc.digicode)}` : '',
      ...(v(doc.compteurs) ?? []).filter((c) => c.numero).map((c) => `Compteur ${c.libelle.toLowerCase()} n° ${c.numero}${c.emplacement ? ` — ${c.emplacement}` : ''}`),
    ]
      .filter(Boolean)
      .join('\n'),
  }
}

export interface ChoixImport {
  /** Bien existant, « nouveau » (fiche créée) ou rien. */
  bien: string | 'nouveau' | null
  /** Sortie : entrée à laquelle la relier (comparaison et chiffrage). */
  entreeId?: string
}

export async function enregistrerImport(fichier: File, doc: DocumentLu, choix: ChoixImport): Promise<string> {
  const empreinte = await empreinteFichier(fichier)
  const maintenant = new Date().toISOString()
  const documentId = nouvelId()
  let bien: Bien | undefined
  if (choix.bien === 'nouveau') {
    bien = bienDepuisDocument(doc)
    await enregistrerBien(bien)
  } else if (choix.bien) bien = await db.biens.get(choix.bien)
  const entree = choix.entreeId ? ((await db.edls.get(choix.entreeId)) ?? null) : null
  const edl = edlDepuisDocument(doc, { id: nouvelId(), documentId, fichier: fichier.name, empreinte, importeLe: maintenant, nouvelId, bien, entree })

  await db.transaction('rw', [db.documents, db.edls, db.biens], async () => {
    await db.documents.add({ id: documentId, nom: fichier.name, type: fichier.type || 'application/pdf', taille: fichier.size, empreinte, importeLe: maintenant, fichier })
    await db.edls.add(edl)
    // L'état détaillé le plus récent devient la référence du bien (pré-remplissage de la prochaine visite).
    if (bien && edl.pieces.length) {
      const b = await db.biens.get(bien.id)
      if (b && (!b.etatReference || b.etatReference.date <= edl.dateVisite.slice(0, 10))) await db.biens.put({ ...b, etatReference: etatReferenceDepuisEdl(edl) })
    }
  })
  return edl.id
}
