import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { Calculator, Plus, ShieldCheck, Wrench } from 'lucide-react'
import { db } from '../db/base'
import { chiffrable } from '../db/chiffrage'
import { montantsLigne } from '../chiffrage/proposition'
import type { Edl, Piece } from '../db/types'
import AjoutReparation from './AjoutReparation'

const euros = (n: number) => n.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })

/**
 * Réparations d'une pièce (sortie) : celles du chiffrage pour cette pièce,
 * et « Ajouter une réparation » pendant la visite. Reste disponible après la
 * signature : le chiffrage est distinct de l'état des lieux.
 */
export default function ReparationsPiece({ edl, piece }: { edl: Edl; piece: Piece }) {
  const navigate = useNavigate()
  const chiffrage = useLiveQuery(async () => (await db.chiffrages.get(edl.id)) ?? null, [edl.id])
  const [ajout, setAjout] = useState(false)
  if (!chiffrable(edl) || chiffrage === undefined) return null
  const lignes = (chiffrage?.lignes ?? []).filter((l) => l.piece === piece.nom && l.inclus)
  const brut = lignes.reduce((s, l) => s + montantsLigne(l).brut, 0)
  const imputable = lignes.reduce((s, l) => s + montantsLigne(l).ht, 0)
  return (
    <section className="carte piece-ensemble">
      <h2>
        <Wrench size={20} /> Réparations de la pièce
      </h2>
      {lignes.length === 0 ? (
        <p className="texte-doux">
          {chiffrage ? 'Aucune réparation retenue dans cette pièce.' : 'Le chiffrage sera proposé d’après la comparaison avec l’entrée ; vous pouvez déjà ajouter une réparation constatée.'}
        </p>
      ) : (
        <ul className="liste-reparations">
          {lignes.map((l) => (
            <li key={l.id}>
              <span>
                {l.designation}
                {l.motif ? <span className="texte-doux"> · {l.motif}</span> : null}
              </span>
              <span className="texte-doux">
                {l.partVerifiee && <ShieldCheck size={14} style={{ verticalAlign: '-2px', color: 'var(--etat-neuf)' }} />} brut {euros(montantsLigne(l).brut)} · imputable <strong>{euros(montantsLigne(l).ht)}</strong> HT
              </span>
            </li>
          ))}
          <li className="texte-doux">
            <span>Total de la pièce</span>
            <span>
              brut {euros(brut)} · imputable <strong>{euros(imputable)}</strong> HT
            </span>
          </li>
        </ul>
      )}
      <div className="rapport-actions">
        <button className="bouton bouton-discret" onClick={() => setAjout(true)}>
          <Plus size={20} /> Ajouter une réparation
        </button>
        <button className="bouton bouton-discret" onClick={() => navigate(`/edl/${edl.id}/chiffrage`)}>
          <Calculator size={20} /> Chiffrage complet
        </button>
      </div>
      {ajout && <AjoutReparation edl={edl} piece={piece.nom} onFermer={() => setAjout(false)} />}
    </section>
  )
}
