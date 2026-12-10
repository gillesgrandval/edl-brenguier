import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowLeft, BookOpen, Calculator, Check, Download, ExternalLink, FileText, Loader2, Plus, RefreshCw, Share2, Trash2, Undo2 } from 'lucide-react'
import { db, nouvelId } from '../db/base'
import { chiffrable, chiffrageDe, dureeOccupation, majChiffrage, regenererProposition } from '../db/chiffrage'
import { montantsLigne, totaux } from '../chiffrage/proposition'
import { prixRetenu, type Ouvrage } from '../chiffrage/bibliotheque'
import { noterPrixReel, useBibliotheque } from '../db/bibliotheque'
import type { Chiffrage as TChiffrage, Edl, LigneChiffrage } from '../db/types'
import { formatDate } from '../libelles'
import { Confirmation, Section } from '../components/ui'
import Chargement from '../components/Chargement'

const euros = (n: number) => n.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })
const lireNombre = (v: string) => {
  const n = Number(v.replace(/\s/g, '').replace(',', '.'))
  return Number.isFinite(n) ? n : 0
}

/**
 * Chiffrage de la remise en état d'une sortie : proposition automatique d'après
 * la comparaison avec l'entrée, ajustable (quantités, prix, part, lignes), montant
 * négocié, document PDF. Reste modifiable après la signature de l'état des lieux.
 */
export default function Chiffrage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const edl = useLiveQuery(async () => (id ? ((await db.edls.get(id)) ?? null) : null), [id])
  const chiffrage = useLiveQuery(async () => (id ? ((await db.chiffrages.get(id)) ?? null) : null), [id])
  const entree = useLiveQuery(async () => (edl?.edlEntreeId ? ((await db.edls.get(edl.edlEntreeId)) ?? null) : null), [edl?.edlEntreeId])
  const [regenerer, setRegenerer] = useState(false)
  const [ajout, setAjout] = useState(false)
  const biblio = useBibliotheque()

  // Première ouverture : la proposition est calculée et enregistrée.
  useEffect(() => {
    if (edl && chiffrage === null && chiffrable(edl)) void chiffrageDe(edl)
  }, [edl, chiffrage])

  if (edl === undefined || chiffrage === undefined || entree === undefined || !biblio) return <Chargement />
  if (!edl) return <Chargement introuvable />
  if (!chiffrable(edl))
    return (
      <div className="saisie-piece">
        <p>Le chiffrage s'applique aux états des lieux de sortie comparés à une entrée (ou à un précédent état des lieux).</p>
      </div>
    )
  if (!chiffrage) return <Chargement />

  const c = chiffrage
  const maj = (f: (c: TChiffrage) => void) => void majChiffrage(c.edlId, f)
  const majLigne = (lid: string, f: (l: LigneChiffrage) => void) =>
    maj((x) => {
      const l = x.lignes.find((y) => y.id === lid)
      if (l) f(l)
      if (x.statut === 'valide') x.statut = 'proposition'
    })
  const tot = totaux(c.lignes)
  const dateEntree = entree?.dateVisite ?? edl.referenceHistorique?.date
  const source = entree ? `état des lieux d'entrée ${entree.reference} du ${formatDate(entree.dateVisite)}` : edl.referenceHistorique ? `état des lieux ${edl.referenceHistorique.source} du ${formatDate(edl.referenceHistorique.date)}` : '—'
  const pieces = [...new Set(c.lignes.map((l) => l.piece))]
  const negocie = c.montantNegocie !== undefined && Math.abs(c.montantNegocie - tot.ttc) >= 0.01

  return (
    <div className="saisie-piece chiffrage">
      <div className="tdb-entete">
        <button className="bouton-icone" onClick={() => navigate(`/edl/${edl.id}`)} aria-label="Retour">
          <ArrowLeft />
        </button>
        <div className="tdb-titre">
          <span className="reference">{edl.reference}</span>
          <h1>
            <Calculator size={24} style={{ verticalAlign: '-3px' }} /> Chiffrage de la remise en état
          </h1>
          <p className="texte-doux">
            Comparaison avec l'{source} · sortie du {formatDate(edl.dateVisite)}
            {dureeOccupation(dateEntree, edl.dateVisite) ? ` · occupation ${dureeOccupation(dateEntree, edl.dateVisite)}` : ''}
          </p>
        </div>
      </div>

      <div className="carte chiffrage-total">
        <div>
          <span className="texte-doux">{negocie ? 'Montant convenu' : 'Montant imputable au locataire'}</span>
          <strong>{euros(negocie ? c.montantNegocie! : tot.ttc)} TTC</strong>
          <span className="texte-doux">
            {negocie ? `Calculé : ${euros(tot.ttc)} TTC · ` : ''}
            {euros(tot.ht)} HT{tot.tvas.map((v) => ` · TVA ${v.taux} % : ${euros(v.tva)}`).join('')}
          </span>
        </div>
        <span className={`statut-rubrique ${c.statut === 'valide' ? 'statut-ok' : 'statut-alerte'}`}>
          {c.statut === 'valide' ? <Check size={15} /> : null} {c.statut === 'valide' ? `Validé le ${formatDate(c.valideLe!)}` : 'Proposition'}
        </span>
      </div>
      {tot.aChiffrer > 0 && <p className="attention">{tot.aChiffrer} ouvrage(s) à chiffrer sur devis (prix à 0 €) : saisissez le montant quand vous l'avez.</p>}
      {c.lignes.length === 0 && (
        <p className="recap-complet">Aucune dégradation imputable : l'état à la sortie correspond à celui de l'entrée (à l'usure normale près). Montant : 0 €.</p>
      )}

      {pieces.map((p) => (
        <Section key={p} titre={p}>
          {c.lignes
            .filter((l) => l.piece === p)
            .map((l) => (
              <LigneEditable key={l.id} l={l} ouvrage={biblio.ouvrages.find((o) => o.id === l.ouvrageId)} reference={edl.reference} maj={(f) => majLigne(l.id, f)} supprimer={() => maj((x) => void (x.lignes = x.lignes.filter((y) => y.id !== l.id)))} />
            ))}
        </Section>
      ))}

      <div className="actions-rapides" style={{ margin: '12px 0' }}>
        <button className="bouton bouton-discret" onClick={() => setAjout(true)}>
          <Plus size={20} /> Ajouter un ouvrage
        </button>
        <button className="bouton bouton-discret" onClick={() => setRegenerer(true)}>
          <RefreshCw size={20} /> Refaire la proposition
        </button>
        <button className="bouton bouton-discret" onClick={() => navigate('/bibliotheque')}>
          <BookOpen size={20} /> Bibliothèque de prix
        </button>
      </div>

      <Section titre="Négociation et validation">
        <div className="carte rubrique-carte">
          <div className="grille">
            <label className="champ">
              <span className="champ-label">Montant convenu TTC (laisser vide = montant calculé)</span>
              <input
                className="saisie"
                inputMode="decimal"
                defaultValue={c.montantNegocie !== undefined ? String(c.montantNegocie).replace('.', ',') : ''}
                placeholder={tot.ttc.toLocaleString('fr-FR')}
                onBlur={(e) => maj((x) => void (x.montantNegocie = e.target.value.trim() ? Math.round(lireNombre(e.target.value) * 100) / 100 : undefined))}
              />
            </label>
            <label className="champ">
              <span className="champ-label">Motif / accord</span>
              <input className="saisie" defaultValue={c.motifNegociation ?? ''} placeholder="ex. geste commercial, accord du 12/12…" onBlur={(e) => maj((x) => void (x.motifNegociation = e.target.value.trim() || undefined))} />
            </label>
          </div>
          <div className="actions-rapides" style={{ marginTop: 12 }}>
            {c.statut === 'valide' ? (
              <button className="bouton bouton-discret" onClick={() => maj((x) => ((x.statut = 'proposition'), delete x.valideLe))}>
                <Undo2 size={20} /> Repasser en proposition
              </button>
            ) : (
              <button className="bouton bouton-principal" onClick={() => maj((x) => ((x.statut = 'valide'), (x.valideLe = new Date().toISOString())))}>
                <Check size={20} /> Valider le chiffrage
              </button>
            )}
          </div>
        </div>
      </Section>

      <Section titre="Document">
        <DocumentChiffrage edl={edl} chiffrage={c} dateEntree={dateEntree} source={source} />
      </Section>

      <Confirmation
        ouvert={regenerer}
        titre="Refaire la proposition ?"
        message={<>Les lignes proposées sont recalculées d'après l'état des lieux actuel ; vos ajustements sur ces lignes sont perdus. Les lignes ajoutées à la main sont conservées.</>}
        libelleOk="Refaire la proposition"
        onAnnuler={() => setRegenerer(false)}
        onOk={async () => {
          setRegenerer(false)
          await regenererProposition(edl)
        }}
      />
      {ajout && (
        <AjoutOuvrage
          ouvrages={biblio.ouvrages.filter((o) => o.actif !== false).map((o) => ({ ...o, prixHT: prixRetenu(o, biblio.prixUtilise) }))}
          pieces={[...new Set([...edl.pieces.map((p) => p.nom), 'Clés', 'Logement'])]}
          onFermer={() => setAjout(false)}
          onAjouter={(l) => {
            maj((x) => void x.lignes.push(l))
            setAjout(false)
          }}
        />
      )}
    </div>
  )
}

function LigneEditable({ l, ouvrage, reference, maj, supprimer }: { l: LigneChiffrage; ouvrage?: Ouvrage; reference: string; maj: (f: (l: LigneChiffrage) => void) => void; supprimer: () => void }) {
  const m = montantsLigne(l)
  // Prix saisi différent de la bibliothèque : on propose de le retenir comme prix réel.
  const prixNouveau = !!ouvrage && l.prixHT > 0 && Math.abs(l.prixHT - ouvrage.prixHT) >= 0.01 && Math.abs(l.prixHT - (ouvrage.prixReel ?? -1)) >= 0.01
  return (
    <div className={`carte ligne-chiffrage ${l.inclus ? '' : 'ligne-chiffrage-exclue'}`}>
      <div className="ligne-chiffrage-haut">
        <input type="checkbox" checked={l.inclus} onChange={(e) => maj((x) => void (x.inclus = e.target.checked))} aria-label="Compter cette ligne" />
        <div style={{ flex: 1, minWidth: 0 }}>
          <input className="saisie saisie-designation" value={l.designation} onChange={(e) => maj((x) => void (x.designation = e.target.value))} aria-label="Désignation" />
          {l.motif && <div className="texte-doux ligne-chiffrage-motif">{l.motif}</div>}
          {prixNouveau && (
            <button className="lien-prix" onClick={() => void noterPrixReel(ouvrage!.id, l.prixHT, `Chiffrage ${reference}`)}>
              Retenir {euros(l.prixHT)} HT comme prix réel dans la bibliothèque
            </button>
          )}
          {(l.note || ouvrage?.marche) && (
            <div className="texte-doux ligne-chiffrage-motif">
              {l.note}
              {l.note && ouvrage?.marche ? ' · ' : ''}
              {ouvrage?.marche ? `Repère marché : ${ouvrage.marche}` : ''}
            </div>
          )}
        </div>
        <strong className="ligne-chiffrage-montant">{euros(m.ttc)}</strong>
        <button className="bouton-icone" aria-label="Retirer la ligne" onClick={supprimer}>
          <Trash2 size={18} />
        </button>
      </div>
      <div className="ligne-chiffrage-champs">
        <Nombre libelle={`Quantité (${l.unite})`} valeur={l.quantite} alerte={l.quantiteEstimee} onChange={(v) => maj((x) => ((x.quantite = v), delete x.quantiteEstimee))} />
        <Nombre libelle="Prix unitaire HT €" valeur={l.prixHT} alerte={l.prixHT === 0} onChange={(v) => maj((x) => void (x.prixHT = v))} />
        <Nombre libelle="Part locataire %" valeur={l.partLocataire} onChange={(v) => maj((x) => void (x.partLocataire = Math.max(0, Math.min(100, v))))} />
        <label className="champ">
          <span className="champ-label">TVA</span>
          <select className="saisie" value={l.tva} onChange={(e) => maj((x) => void (x.tva = Number(e.target.value)))}>
            <option value={10}>10 %</option>
            <option value={20}>20 %</option>
            <option value={0}>0 %</option>
          </select>
        </label>
      </div>
    </div>
  )
}

function Nombre(props: { libelle: string; valeur: number; alerte?: boolean; onChange: (v: number) => void }) {
  const [texte, setTexte] = useState(String(props.valeur).replace('.', ','))
  useEffect(() => setTexte(String(props.valeur).replace('.', ',')), [props.valeur])
  return (
    <label className="champ">
      <span className="champ-label">{props.libelle}</span>
      <input className={`saisie ${props.alerte ? 'saisie-alerte' : ''}`} inputMode="decimal" value={texte} onChange={(e) => setTexte(e.target.value)} onBlur={() => props.onChange(lireNombre(texte))} />
    </label>
  )
}

function AjoutOuvrage({ ouvrages, pieces, onFermer, onAjouter }: { ouvrages: Ouvrage[]; pieces: string[]; onFermer: () => void; onAjouter: (l: LigneChiffrage) => void }) {
  const [piece, setPiece] = useState(pieces[0])
  const [recherche, setRecherche] = useState('')
  const liste = useMemo(() => {
    const q = recherche.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    return ouvrages.filter((o) => o.designation.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().includes(q))
  }, [recherche, ouvrages])
  const ajouter = (o?: Ouvrage) =>
    onAjouter({
      id: nouvelId(),
      piece,
      ...(o ? { ouvrageId: o.id } : {}),
      designation: o?.designation ?? 'Ouvrage libre',
      quantite: 1,
      unite: o?.unite ?? 'u',
      prixHT: o?.prixHT ?? 0,
      tva: o?.tva ?? 10,
      partLocataire: 100,
      inclus: true,
      origine: 'manuel',
    })
  return (
    <dialog open className="dialogue" style={{ maxWidth: 640 }}>
      <h2>Ajouter un ouvrage</h2>
      <div className="grille">
        <label className="champ">
          <span className="champ-label">Pièce</span>
          <select className="saisie" value={piece} onChange={(e) => setPiece(e.target.value)}>
            {pieces.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </label>
        <label className="champ">
          <span className="champ-label">Rechercher dans la bibliothèque</span>
          <input className="saisie" value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="peinture, clé, nettoyage…" autoFocus />
        </label>
      </div>
      <div className="liste-ouvrages">
        {liste.map((o) => (
          <button key={o.id} className="resultat-bien" onClick={() => ajouter(o)}>
            <span>
              {o.designation} · <strong>{o.prixHT ? `${o.prixHT.toLocaleString('fr-FR', { minimumFractionDigits: 2 })} € HT/${o.unite}` : 'sur devis'}</strong>
            </span>
            <Plus size={18} />
          </button>
        ))}
      </div>
      <div className="dialogue-actions">
        <button className="bouton bouton-discret" onClick={onFermer}>
          Annuler
        </button>
        <button className="bouton bouton-principal" onClick={() => ajouter()}>
          <Plus size={20} /> Ligne libre
        </button>
      </div>
    </dialog>
  )
}

function DocumentChiffrage({ edl, chiffrage, dateEntree, source }: { edl: Edl; chiffrage: TChiffrage; dateEntree?: string; source: string }) {
  const [pdf, setPdf] = useState<{ blob: Blob; url: string; nom: string } | null>(null)
  const [enCours, setEnCours] = useState(false)
  const [erreur, setErreur] = useState<string>()
  useEffect(() => {
    setPdf((p) => {
      if (p) URL.revokeObjectURL(p.url)
      return null
    })
  }, [chiffrage.modifieLe])
  async function generer() {
    setEnCours(true)
    setErreur(undefined)
    try {
      const { genererDocumentChiffrage, nomFichierChiffrage } = await import('../chiffrage/document')
      const blob = await genererDocumentChiffrage(edl, chiffrage, dateEntree, source)
      setPdf({ blob, url: URL.createObjectURL(blob), nom: nomFichierChiffrage(edl) })
    } catch (e) {
      setErreur('Le document n’a pas pu être fabriqué : ' + (e as Error).message)
    } finally {
      setEnCours(false)
    }
  }
  const fichier = pdf ? new File([pdf.blob], pdf.nom, { type: 'application/pdf' }) : null
  return (
    <div className="carte rapport">
      <div className="rapport-entete">
        <FileText size={26} />
        <div>
          <strong>Document de chiffrage (PDF)</strong>
          <span className="texte-doux">Synthèse par pièce, totaux HT / TVA / TTC, montant convenu. Seul le locataire sortant y figure.</span>
        </div>
      </div>
      {!pdf && (
        <button className="bouton bouton-accent" onClick={generer} disabled={enCours}>
          {enCours ? <Loader2 size={20} className="tourne" /> : <FileText size={20} />} Fabriquer le document
        </button>
      )}
      {pdf && (
        <div className="rapport-actions">
          <a className="bouton bouton-accent" href={pdf.url} target="_blank" rel="noopener">
            <ExternalLink size={20} /> Ouvrir
          </a>
          {fichier && navigator.canShare?.({ files: [fichier] }) && (
            <button className="bouton bouton-principal" onClick={() => navigator.share({ files: [fichier], title: pdf.nom }).catch(() => undefined)}>
              <Share2 size={20} /> Partager
            </button>
          )}
          <a className="bouton bouton-discret" href={pdf.url} download={pdf.nom}>
            <Download size={20} /> Enregistrer
          </a>
        </div>
      )}
      {erreur && <p className="dictee-erreur">{erreur}</p>}
    </div>
  )
}
