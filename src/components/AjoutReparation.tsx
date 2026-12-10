import { useMemo, useRef, useState } from 'react'
import { Check, Plus, Wrench } from 'lucide-react'
import { nouvelId } from '../db/base'
import { ajouterReparation, partVetusteElement } from '../db/chiffrage'
import { retenue, useBibliotheque } from '../db/bibliotheque'
import { ligneDepuisOuvrage } from '../chiffrage/proposition'
import type { Ouvrage } from '../chiffrage/bibliotheque'
import type { Edl } from '../db/types'

const euros = (n: number) => n.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })
const simple = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const lireNombre = (v: string) => {
  const n = Number(v.replace(/\s/g, '').replace(',', '.'))
  return Number.isFinite(n) ? n : 0
}

/**
 * « Ajouter une réparation » : élément concerné, nature de la dégradation,
 * intervention choisie dans la bibliothèque de prix et quantité.
 * Le coût est calculé (prix retenu, décomposition éventuelle) ; la part du
 * locataire tient compte de la vétusté de l'élément, à vérifier ensuite.
 * `piece` : pièce imposée (depuis l'écran d'une pièce) ; sinon, au choix.
 */
export default function AjoutReparation({ edl, piece, elementId: elementInitial, onFermer }: { edl: Edl; piece?: string; elementId?: string; onFermer: () => void }) {
  const biblio = useBibliotheque()
  const pieces = useMemo(() => [...edl.pieces.map((p) => p.nom), 'Clés', 'Logement'], [edl.pieces])
  const [nomPiece, setNomPiece] = useState(piece ?? pieces[0])
  const elements = edl.pieces.find((p) => p.nom === nomPiece)?.elements ?? []
  const [elementId, setElementId] = useState(elementInitial ?? '')
  const [nature, setNature] = useState('')
  const [recherche, setRecherche] = useState('')
  const [choisi, setChoisi] = useState<Ouvrage | null>(null)
  const [quantite, setQuantite] = useState('1')
  const [enCours, setEnCours] = useState(false)
  const ref = useRef<HTMLDialogElement>(null)
  const ouvrir = (d: HTMLDialogElement | null) => {
    ref.current = d
    if (d && !d.open) d.showModal()
  }

  const ouvrages = useMemo(() => (biblio ? retenue(biblio).filter((o) => o.actif !== false) : []), [biblio])
  const liste = useMemo(() => {
    const q = simple(recherche.trim())
    return ouvrages.filter((o) => !q || simple(`${o.designation} ${o.categorie}`).includes(q))
  }, [recherche, ouvrages])

  async function ajouter(o: Ouvrage | null) {
    if (!biblio) return
    setEnCours(true)
    try {
      const el = elementId || undefined
      const q = o ? Math.max(0, lireNombre(quantite)) : 1
      const part = o?.vetuste ? await partVetusteElement(edl, el) : undefined
      const extra = {
        id: nouvelId(),
        origine: 'manuel' as const,
        ...(el ? { elementId: el } : {}),
        ...(nature.trim() ? { motif: nature.trim() } : {}),
      }
      const ligne = o
        ? ligneDepuisOuvrage(o, nomPiece, q, part ?? 100, biblio.tauxHoraires, {
            ...extra,
            ...(o.vetuste && part === undefined ? { note: 'Vétusté à apprécier (élément non précisé)' } : o.prixHT === 0 ? { note: 'Montant à chiffrer (devis)' } : {}),
          })
        : { ...extra, piece: nomPiece, designation: nature.trim() || 'Réparation', quantite: 1, unite: 'f', prixHT: 0, tva: 10, partLocataire: 100, inclus: true, note: 'Montant à chiffrer (devis)' }
      await ajouterReparation(edl, ligne)
      onFermer()
    } finally {
      setEnCours(false)
    }
  }

  return (
    <dialog ref={ouvrir} className="dialogue dialogue-large" onCancel={onFermer}>
      <h2>
        <Wrench size={22} /> Ajouter une réparation
      </h2>
      <div className="grille">
        {!piece && (
          <label className="champ">
            <span className="champ-label">Pièce</span>
            <select
              className="saisie"
              value={nomPiece}
              onChange={(e) => {
                setNomPiece(e.target.value)
                setElementId('')
              }}
            >
              {pieces.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </label>
        )}
        <label className="champ">
          <span className="champ-label">Élément concerné</span>
          <select className="saisie" value={elementId} onChange={(e) => setElementId(e.target.value)}>
            <option value="">— Aucun en particulier —</option>
            {elements.map((el) => (
              <option key={el.id} value={el.id}>
                {el.libelle}
              </option>
            ))}
          </select>
        </label>
        <label className="champ" style={{ gridColumn: '1 / -1' }}>
          <span className="champ-label">Nature de la dégradation</span>
          <input className="saisie" value={nature} onChange={(e) => setNature(e.target.value)} placeholder="ex. plinthe cassée sur 2 m, trou dans la porte…" />
        </label>
      </div>
      <p className="texte-doux" style={{ margin: '8px 0 0' }}>
        La photo se prend sur l'élément, dans la pièce : elle figure ensuite dans le rapport de remise en état.
      </p>

      {!choisi ? (
        <>
          <label className="champ" style={{ marginTop: 12 }}>
            <span className="champ-label">Intervention (bibliothèque de prix)</span>
            <input className="saisie" value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="plinthe, peinture, robinet, nettoyage…" />
          </label>
          <div className="liste-ouvrages">
            {liste.map((o) => (
              <button
                key={o.id}
                className="resultat-bien"
                onClick={() => {
                  setChoisi(o)
                  setQuantite('1')
                }}
              >
                <span>
                  {o.designation} · <strong>{o.prixHT ? `${euros(o.prixHT)} HT/${o.unite}` : 'sur devis'}</strong>
                </span>
                <Plus size={18} />
              </button>
            ))}
            {!liste.length && <p className="texte-doux">Aucun ouvrage ne correspond : ajoutez une ligne libre, à chiffrer sur devis.</p>}
          </div>
        </>
      ) : (
        <div className="carte rubrique-carte" style={{ marginTop: 12 }}>
          <strong>{choisi.designation}</strong>
          <div className="texte-doux">
            {choisi.prixHT ? `${euros(choisi.prixHT)} HT/${choisi.unite}` : 'Sur devis'}
            {choisi.decomposition ? ` (fournitures ${euros(choisi.decomposition.fournitures)} + ${String(choisi.decomposition.heures).replace('.', ',')} h de ${choisi.decomposition.metier.toLowerCase()})` : ''}
            {choisi.vetuste ? ' · vétusté appliquée' : ' · sans vétusté (100 % locataire)'}
          </div>
          <div className="grille" style={{ marginTop: 8 }}>
            <label className="champ">
              <span className="champ-label">Quantité ({choisi.unite})</span>
              <input className="saisie" inputMode="decimal" value={quantite} onChange={(e) => setQuantite(e.target.value)} autoFocus />
            </label>
            <div className="champ">
              <span className="champ-label">Coût brut estimé HT</span>
              <strong style={{ fontSize: 20, paddingTop: 8 }}>{choisi.prixHT ? euros(Math.round(lireNombre(quantite) * choisi.prixHT * 100) / 100) : 'sur devis'}</strong>
            </div>
          </div>
          <button className="lien-prix" onClick={() => setChoisi(null)}>
            Choisir une autre intervention
          </button>
        </div>
      )}

      <div className="dialogue-actions">
        <button className="bouton bouton-discret" onClick={onFermer}>
          Annuler
        </button>
        {!choisi && (
          <button className="bouton bouton-discret" onClick={() => ajouter(null)} disabled={enCours}>
            <Plus size={20} /> Ligne libre (sur devis)
          </button>
        )}
        {choisi && (
          <button className="bouton bouton-principal" onClick={() => ajouter(choisi)} disabled={enCours || !(lireNombre(quantite) > 0)}>
            <Check size={20} /> Ajouter au chiffrage
          </button>
        )}
      </div>
    </dialog>
  )
}
