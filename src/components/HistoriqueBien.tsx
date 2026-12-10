import { useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowRightLeft, Calculator, ChevronRight, ClipboardList, FileText, FileUp, History, LogIn, LogOut } from 'lucide-react'
import { db } from '../db/base'
import { entreeEnCours, historiqueDuBien, type Occupation } from '../db/historiqueBien'
import { dureeOccupation } from '../db/chiffrage'
import { creerSortieDepuisEntree } from '../db/sortie'
import { creerVisiteDepuisEntree } from '../db/visite'
import { totaux } from '../chiffrage/proposition'
import type { Bien, Chiffrage, Edl } from '../db/types'
import { formatDate, libelleActe } from '../libelles'
import { Badge } from './ui'

const noms = (e?: Edl) =>
  e?.locataires
    .map((l) => [l.prenom, l.nom].filter(Boolean).join(' ').trim())
    .filter(Boolean)
    .join(', ') || 'Locataire non renseigné'
const euros = (n: number) => n.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })

/**
 * Historique d'un bien : chaque occupation (entrée → sortie), faite dans l'application
 * ou importée d'un ancien PDF, avec son chiffrage ; actions pour la suite.
 */
export default function HistoriqueBien({ bien, date, avantAction }: { bien: Bien; date: string; avantAction: () => Promise<void> }) {
  const navigate = useNavigate()
  const donnees = useLiveQuery(async () => {
    const edls = await db.edls.where('bienId').equals(bien.id).toArray()
    const chiffrages = new Map((await db.chiffrages.bulkGet(edls.map((e) => e.id))).filter((c): c is Chiffrage => !!c).map((c) => [c.edlId, c]))
    return { h: historiqueDuBien(edls), chiffrages }
  }, [bien.id])
  if (!donnees) return null
  const { h, chiffrages } = donnees
  const enCours = entreeEnCours(h)
  const ref = bien.etatReference

  const ouvrir = (e: Edl) => navigate(`/edl/${e.id}`)
  async function preparerSortie(commune: boolean) {
    if (!enCours) return
    await avantAction()
    const id = commune ? await creerVisiteDepuisEntree(enCours, date) : await creerSortieDepuisEntree(enCours, undefined, { preRemplir: true, dateVisite: date })
    navigate(commune ? `/edl/${id}/infos` : `/edl/${id}`)
  }

  return (
    <div className="carte rubrique-carte historique-bien">
      <div className="bloc-titre">
        <History size={16} /> Historique
      </div>
      {ref && (
        <p className="texte-doux" style={{ marginTop: 0 }}>
          État de référence pour la prochaine visite : état des lieux {ref.source} du {formatDate(ref.date)} — {ref.pieces.length} pièce{ref.pieces.length > 1 ? 's' : ''}, {ref.pieces.reduce((n, p) => n + p.elements.length, 0)} éléments.
        </p>
      )}

      {enCours && (
        <div className="historique-actions">
          <button className="carte tuile-ligne" onClick={() => preparerSortie(false)}>
            <span className="tuile-ligne-icone">
              <LogOut size={22} />
            </span>
            <span className="tuile-ligne-texte">
              <strong>Préparer la sortie de {noms(enCours)}</strong>
              <span className="texte-doux">
                Le {formatDate(date)}, d'après l'entrée du {formatDate(enCours.dateVisite)}
                {enCours.historique ? ' (PDF)' : ''} : chaque élément pré-rempli, à confirmer ; comparaison et chiffrage
              </span>
            </span>
            <ChevronRight />
          </button>
          <button className="carte tuile-ligne" onClick={() => preparerSortie(true)}>
            <span className="tuile-ligne-icone">
              <ArrowRightLeft size={22} />
            </span>
            <span className="tuile-ligne-texte">
              <strong>Visite commune : sortie + nouvelle entrée</strong>
              <span className="texte-doux">Le nouveau locataire entre le même jour</span>
            </span>
            <ChevronRight />
          </button>
        </div>
      )}
      <button className="bouton bouton-discret" style={{ margin: '8px 0' }} onClick={() => navigate(`/patrimoine/import-pdf?bien=${bien.id}`)}>
        <FileUp size={18} /> Importer un ancien état des lieux (PDF) pour ce bien
      </button>

      {h.enPreparation.length > 0 && (
        <>
          <div className="bloc-sous-titre">En préparation</div>
          {h.enPreparation.map((e) => (
            <button key={e.id} className="resultat-bien" onClick={() => ouvrir(e)}>
              <span>
                <ClipboardList size={16} /> {e.reference} · {libelleActe(e)} · {formatDate(e.dateVisite)} · {noms(e)}
              </span>
              <ChevronRight size={18} />
            </button>
          ))}
        </>
      )}

      {h.occupations.length === 0 && h.enPreparation.length === 0 && <p className="texte-doux">Aucun état des lieux pour ce bien. Importez les anciens PDF pour reconstituer son historique.</p>}
      {h.occupations.map((o, i) => (
        <CarteOccupation key={i} o={o} chiffrage={o.sortie ? chiffrages.get(o.sortie.id) : undefined} ouvrir={ouvrir} chiffrer={(e) => navigate(`/edl/${e.id}/chiffrage`)} />
      ))}
      {h.autres.map((e) => (
        <button key={e.id} className="resultat-bien" onClick={() => ouvrir(e)}>
          <span>
            {libelleActe(e)} · {formatDate(e.dateVisite)} · {e.reference}
          </span>
          <ChevronRight size={18} />
        </button>
      ))}
    </div>
  )
}

function Document({ e, icone, libelle, ouvrir }: { e: Edl; icone: React.ReactNode; libelle: string; ouvrir: (e: Edl) => void }) {
  return (
    <button className="document-occupation" onClick={() => ouvrir(e)}>
      {icone}
      <span>
        <strong>
          {libelle} du {formatDate(e.dateVisite)}
        </strong>
        <span className="texte-doux">
          {e.reference} · {e.historique ? `PDF ${e.historique.source}` : 'application'}
        </span>
      </span>
      {e.historique && <FileText size={16} />}
    </button>
  )
}

function CarteOccupation({ o, chiffrage, ouvrir, chiffrer }: { o: Occupation; chiffrage?: Chiffrage; ouvrir: (e: Edl) => void; chiffrer: (e: Edl) => void }) {
  const qui = o.entree ?? o.sortie
  const duree = o.entree && o.sortie ? dureeOccupation(o.entree.dateVisite, o.sortie.dateVisite) : o.entree ? dureeOccupation(o.entree.dateVisite, new Date().toISOString()) : undefined
  const chiffrable = o.sortie && (o.sortie.edlEntreeId || o.sortie.referenceHistorique)
  return (
    <div className="carte occupation">
      <div className="occupation-entete">
        <strong>{noms(qui)}</strong>
        {o.enCours ? <Badge ton="encre">Occupation en cours</Badge> : <Badge>Terminée</Badge>}
        {duree && <span className="texte-doux">{duree}</span>}
      </div>
      <div className="occupation-documents">
        {o.entree ? <Document e={o.entree} icone={<LogIn size={18} />} libelle="Entrée" ouvrir={ouvrir} /> : <span className="texte-doux document-absent">Entrée non disponible</span>}
        {o.sortie ? <Document e={o.sortie} icone={<LogOut size={18} />} libelle="Sortie" ouvrir={ouvrir} /> : !o.enCours && <span className="texte-doux document-absent">Sortie non disponible</span>}
      </div>
      {o.sortie && (
        <div className="occupation-chiffrage">
          <Calculator size={16} />
          {chiffrage ? (
            <span>
              Chiffrage {chiffrage.statut === 'valide' ? 'validé' : 'proposé'} : <strong>{euros(chiffrage.montantNegocie ?? totaux(chiffrage.lignes).ttc)} TTC</strong>
            </span>
          ) : (
            <span className="texte-doux">{chiffrable ? 'Pas encore chiffré' : "Sortie sans entrée de comparaison : chiffrage impossible (importez l'entrée)"}</span>
          )}
          {chiffrable && (
            <button className="bouton bouton-discret bouton-petit" onClick={() => chiffrer(o.sortie!)}>
              {chiffrage ? 'Voir' : 'Chiffrer les travaux'} <ChevronRight size={16} />
            </button>
          )}
        </div>
      )}
    </div>
  )
}
