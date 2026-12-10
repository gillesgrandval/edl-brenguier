import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowLeft, BookOpen, Calculator, Check, CheckCheck, ChevronDown, ChevronUp, Download, ExternalLink, FileSpreadsheet, FileText, Loader2, Plus, Receipt, RefreshCw, Share2, ShieldCheck, Trash2, Undo2 } from 'lucide-react'
import { db } from '../db/base'
import { chiffrable, chiffrageDe, dureeOccupation, grilleDe, majChiffrage, regenererProposition } from '../db/chiffrage'
import { fraisFixes, montantsLigne, prixUnitaireDetail, totaux } from '../chiffrage/proposition'
import type { Ouvrage } from '../chiffrage/bibliotheque'
import { noterPrixReel, useBibliotheque } from '../db/bibliotheque'
import type { Chiffrage as TChiffrage, Edl, LigneChiffrage } from '../db/types'
import { formatDate } from '../libelles'
import { Confirmation, Section } from '../components/ui'
import Chargement from '../components/Chargement'
import AjoutReparation from '../components/AjoutReparation'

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
  const [verifierTout, setVerifierTout] = useState(false)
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
        <div className="trois-montants">
          <span>
            <small>Coût brut estimé</small>
            {euros(tot.brutHT)} HT
          </span>
          <span>
            <small>Abattement (vétusté, usure)</small>− {euros(tot.abattementHT)} HT
          </span>
          <span>
            <small>Imputable au locataire</small>
            {euros(tot.ht)} HT
          </span>
          {tot.factures > 0 && (
            <span>
              <small>Facturé ({tot.factures} ligne{tot.factures > 1 ? 's' : ''})</small>
              {euros(tot.factureHT)} HT
            </span>
          )}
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
              <LigneEditable key={l.id} l={l} ouvrage={biblio.ouvrages.find((o) => o.id === l.ouvrageId)} taux={biblio.tauxHoraires} reference={edl.reference} maj={(f) => majLigne(l.id, f)} supprimer={() => maj((x) => void (x.lignes = x.lignes.filter((y) => y.id !== l.id)))} />
            ))}
        </Section>
      ))}

      <div className="actions-rapides" style={{ margin: '12px 0' }}>
        <button className="bouton bouton-discret" onClick={() => setAjout(true)}>
          <Plus size={20} /> Ajouter une réparation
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
                onBlur={(e) => {
                  const v = e.target.value.trim()
                  maj((x) => void (x.montantNegocie = v ? Math.round(lireNombre(v) * 100) / 100 : undefined))
                }}
              />
            </label>
            <label className="champ">
              <span className="champ-label">Motif / accord</span>
              <input className="saisie" defaultValue={c.motifNegociation ?? ''} placeholder="ex. geste commercial, accord du 12/12…" onBlur={(e) => {
                const v = e.target.value.trim()
                maj((x) => void (x.motifNegociation = v || undefined))
              }} />
            </label>
          </div>
          <div className="actions-rapides" style={{ marginTop: 12 }}>
            {c.statut === 'valide' ? (
              <button className="bouton bouton-discret" onClick={() => maj((x) => ((x.statut = 'proposition'), delete x.valideLe))}>
                <Undo2 size={20} /> Repasser en proposition
              </button>
            ) : (
              <>
                {tot.nonVerifiees > 0 && (
                  <button className="bouton bouton-discret" onClick={() => setVerifierTout(true)}>
                    <CheckCheck size={20} /> {tot.nonVerifiees > 1 ? `Marquer les ${tot.nonVerifiees} parts comme vérifiées` : 'Marquer la part restante comme vérifiée'}
                  </button>
                )}
                <button className="bouton bouton-principal" disabled={tot.nonVerifiees > 0} onClick={() => maj((x) => ((x.statut = 'valide'), (x.valideLe = new Date().toISOString())))}>
                  <Check size={20} /> Valider le chiffrage
                </button>
              </>
            )}
          </div>
          {c.statut !== 'valide' && tot.nonVerifiees > 0 && (
            <p className="texte-doux" style={{ marginBottom: 0 }}>
              Le montant imputable reste soumis à votre validation : vérifiez la part du locataire de chaque ligne (case « Part vérifiée ») au regard de l'état d'entrée, de l'usure normale, de la vétusté et des justificatifs. {tot.nonVerifiees} ligne(s) restent à vérifier.
            </p>
          )}
        </div>
      </Section>

      <Section titre="Documents">
        <DocumentChiffrage edl={edl} chiffrage={c} dateEntree={dateEntree} source={source} />
        <RapportRemiseEnEtat edl={edl} chiffrage={c} entree={entree} source={source} />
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
      {ajout && <AjoutReparation edl={edl} onFermer={() => setAjout(false)} />}
      <Confirmation
        ouvert={verifierTout}
        titre="Marquer toutes les parts comme vérifiées ?"
        message={<>Ne le faites qu'après avoir relu chaque ligne : quantité, prix, et part du locataire après vétusté. Toute modification ultérieure d'une ligne demandera une nouvelle vérification.</>}
        libelleOk="Oui, j'ai tout vérifié"
        onAnnuler={() => setVerifierTout(false)}
        onOk={() => {
          maj((x) => x.lignes.forEach((l) => void (l.inclus && (l.partVerifiee = true))))
          setVerifierTout(false)
        }}
      />
    </div>
  )
}

function LigneEditable({
  l,
  ouvrage,
  taux,
  reference,
  maj,
  supprimer,
}: {
  l: LigneChiffrage
  ouvrage?: Ouvrage
  taux: Record<string, number>
  reference: string
  maj: (f: (l: LigneChiffrage) => void) => void
  supprimer: () => void
}) {
  const m = montantsLigne(l)
  const [detail, setDetail] = useState(false)
  const [facture, setFacture] = useState(false)
  // Toute modification du montant demande une nouvelle vérification de la part du locataire.
  const modifier = (f: (x: LigneChiffrage) => void) =>
    maj((x) => {
      f(x)
      delete x.partVerifiee
    })
  const majDetail = (f: (d: NonNullable<LigneChiffrage['detail']>) => void) =>
    modifier((x) => {
      if (!x.detail) return
      f(x.detail)
      x.prixHT = prixUnitaireDetail(x.detail)
    })
  // Prix saisi différent de la bibliothèque : on propose de le retenir comme prix réel.
  const prixNouveau = !!ouvrage && l.prixHT > 0 && Math.abs(l.prixHT - ouvrage.prixHT) >= 0.01 && Math.abs(l.prixHT - (ouvrage.prixReel ?? -1)) >= 0.01
  return (
    <div className={`carte ligne-chiffrage ${l.inclus ? '' : 'ligne-chiffrage-exclue'}`}>
      <div className="ligne-chiffrage-haut">
        <input type="checkbox" checked={l.inclus} onChange={(e) => {
            const v = e.target.checked
            maj((x) => void (x.inclus = v))
          }} aria-label="Compter cette ligne" />
        <div style={{ flex: 1, minWidth: 0 }}>
          <input className="saisie saisie-designation" value={l.designation} onChange={(e) => {
              const v = e.target.value
              maj((x) => void (x.designation = v))
            }} aria-label="Désignation" />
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
        <Nombre libelle={`Quantité (${l.unite})`} valeur={l.quantite} alerte={l.quantiteEstimee} onChange={(v) => modifier((x) => ((x.quantite = v), delete x.quantiteEstimee))} />
        <Nombre libelle={l.detail ? 'Prix unitaire HT € (calculé)' : 'Prix unitaire HT €'} valeur={l.prixHT} alerte={l.prixHT === 0 && !fraisFixes(l)} desactive={!!l.detail} onChange={(v) => modifier((x) => void (x.prixHT = v))} />
        <Nombre libelle="Part locataire %" valeur={l.partLocataire} onChange={(v) => modifier((x) => void (x.partLocataire = Math.max(0, Math.min(100, v))))} />
        <label className="champ">
          <span className="champ-label">TVA</span>
          <select className="saisie" value={l.tva} onChange={(e) => {
              const v = Number(e.target.value)
              modifier((x) => void (x.tva = v))
            }}>
            <option value={10}>10 %</option>
            <option value={20}>20 %</option>
            <option value={5.5}>5,5 %</option>
            <option value={0}>0 %</option>
          </select>
        </label>
      </div>
      <div className="ligne-trois-montants texte-doux">
        <span>
          Brut <strong>{euros(m.brut)}</strong>
        </span>
        <span>
          Abattement <strong>− {euros(m.abattement)}</strong>
        </span>
        <span>
          Imputable <strong>{euros(m.ht)} HT</strong>
        </span>
        {l.facture && (
          <span className="facture-badge">
            <Receipt size={14} /> Facturé {euros(l.facture.montantHT)} HT
          </span>
        )}
      </div>
      <div className="ligne-chiffrage-outils">
        <label className={`part-verifiee ${l.partVerifiee ? 'part-verifiee-ok' : ''}`}>
          <input type="checkbox" checked={!!l.partVerifiee} onChange={(e) => {
              const v = e.target.checked
              maj((x) => void (v ? (x.partVerifiee = true) : delete x.partVerifiee))
            }} />
          <ShieldCheck size={16} /> Part vérifiée
        </label>
        <button className="lien-prix" onClick={() => setDetail(!detail)}>
          {detail ? <ChevronUp size={14} /> : <ChevronDown size={14} />} Fournitures et main-d'œuvre
        </button>
        <button className="lien-prix" onClick={() => setFacture(!facture)}>
          <Receipt size={14} /> {l.facture ? 'Facture' : 'Saisir la facture'}
        </button>
      </div>

      {detail && (
        <div className="ligne-detail">
          {!l.detail ? (
            <button
              className="bouton bouton-discret bouton-petit"
              onClick={() =>
                modifier((x) => {
                  const metier = Object.keys(taux)[0]
                  // Point de départ : tout le prix actuel en fournitures, à répartir.
                  x.detail = { fournitures: x.prixHT, heures: 0, metier, tauxHoraire: taux[metier] ?? 0 }
                })
              }
            >
              Décomposer ce prix
            </button>
          ) : (
            <>
              <div className="ligne-chiffrage-champs">
                <Nombre libelle={`Fournitures HT / ${l.unite}`} valeur={l.detail.fournitures} onChange={(v) => majDetail((d) => void (d.fournitures = Math.max(0, v)))} />
                <Nombre libelle={`Heures / ${l.unite}`} valeur={l.detail.heures} onChange={(v) => majDetail((d) => void (d.heures = Math.max(0, v)))} />
                <label className="champ">
                  <span className="champ-label">Métier</span>
                  <select
                    className="saisie"
                    value={l.detail.metier ?? ''}
                    onChange={(e) => {
                      const v = e.target.value
                      majDetail((d) => {
                        d.metier = v
                        d.tauxHoraire = taux[v] ?? d.tauxHoraire
                      })
                    }}
                  >
                    {[...new Set([...Object.keys(taux), ...(l.detail.metier ? [l.detail.metier] : [])])].map((mt) => (
                      <option key={mt}>{mt}</option>
                    ))}
                  </select>
                </label>
                <Nombre libelle="Coût horaire HT €" valeur={l.detail.tauxHoraire} onChange={(v) => majDetail((d) => void (d.tauxHoraire = Math.max(0, v)))} />
                <Nombre libelle="Déplacement HT €" valeur={l.detail.deplacement ?? 0} onChange={(v) => majDetail((d) => void (d.deplacement = Math.max(0, v) || undefined))} />
                <Nombre libelle="Autres frais HT €" valeur={l.detail.autresFrais ?? 0} onChange={(v) => majDetail((d) => void (d.autresFrais = Math.max(0, v) || undefined))} />
                <label className="champ" style={{ gridColumn: 'span 2' }}>
                  <span className="champ-label">Justification des autres frais</span>
                  <input className="saisie" defaultValue={l.detail.autresFraisMotif ?? ''} onBlur={(e) => {
                    const v = e.target.value.trim()
                    maj((x) => void (x.detail && (x.detail.autresFraisMotif = v || undefined)))
                  }} placeholder="ex. évacuation en déchetterie" />
                </label>
              </div>
              <p className="texte-doux" style={{ margin: '6px 0 0', fontSize: 13 }}>
                {l.quantite.toLocaleString('fr-FR')} {l.unite} × ({euros(l.detail.fournitures)} + {l.detail.heures.toLocaleString('fr-FR')} h × {euros(l.detail.tauxHoraire)})
                {fraisFixes(l) ? ` + ${euros(fraisFixes(l))} de frais` : ''} = <strong>{euros(m.brut)} HT</strong> brut.{' '}
                <button className="lien-prix" onClick={() => modifier((x) => void delete x.detail)}>
                  Revenir à un prix unitaire simple
                </button>
              </p>
            </>
          )}
        </div>
      )}

      {facture && (
        <div className="ligne-detail">
          <div className="ligne-chiffrage-champs">
            <Nombre
              libelle="Montant facturé HT €"
              valeur={l.facture?.montantHT ?? 0}
              onChange={(v) => maj((x) => void (v > 0 ? (x.facture = { ...(x.facture ?? {}), montantHT: v }) : delete x.facture))}
            />
            <label className="champ">
              <span className="champ-label">Date</span>
              <input className="saisie" type="date" value={l.facture?.date ?? ''} disabled={!l.facture} onChange={(e) => {
                const v = e.target.value
                maj((x) => void (x.facture && (x.facture.date = v || undefined)))
              }} />
            </label>
            <label className="champ">
              <span className="champ-label">Entreprise</span>
              <input className="saisie" defaultValue={l.facture?.entreprise ?? ''} disabled={!l.facture} onBlur={(e) => {
                const v = e.target.value.trim()
                maj((x) => void (x.facture && (x.facture.entreprise = v || undefined)))
              }} />
            </label>
            <label className="champ">
              <span className="champ-label">N° de facture</span>
              <input className="saisie" defaultValue={l.facture?.numero ?? ''} disabled={!l.facture} onBlur={(e) => {
                const v = e.target.value.trim()
                maj((x) => void (x.facture && (x.facture.numero = v || undefined)))
              }} />
            </label>
          </div>
          <p className="texte-doux" style={{ margin: '6px 0 0', fontSize: 13 }}>
            Dépense réellement facturée, distincte de l'estimation : elle figure à part dans le rapport de remise en état et ne modifie pas le montant imputable.
            {l.facture && ouvrage && l.quantite > 0 && (
              <>
                {' '}
                <button className="lien-prix" onClick={() => void noterPrixReel(ouvrage.id, Math.round(((l.facture!.montantHT - fraisFixes(l)) / l.quantite) * 100) / 100, [l.facture!.entreprise, l.facture!.numero ? `facture ${l.facture!.numero}` : ''].filter(Boolean).join(', ') || `Facture, chiffrage ${reference}`)}>
                  Retenir {euros(Math.round(((l.facture.montantHT - fraisFixes(l)) / l.quantite) * 100) / 100)} HT/{l.unite} comme prix réel
                </button>
              </>
            )}
          </p>
        </div>
      )}
    </div>
  )
}

function Nombre(props: { libelle: string; valeur: number; alerte?: boolean; desactive?: boolean; onChange: (v: number) => void }) {
  const [texte, setTexte] = useState(String(props.valeur).replace('.', ','))
  useEffect(() => setTexte(String(props.valeur).replace('.', ',')), [props.valeur])
  return (
    <label className="champ">
      <span className="champ-label">{props.libelle}</span>
      <input
        className={`saisie ${props.alerte ? 'saisie-alerte' : ''}`}
        inputMode="decimal"
        value={texte}
        disabled={props.desactive}
        onChange={(e) => setTexte(e.target.value)}
        onBlur={() => lireNombre(texte) !== props.valeur && props.onChange(lireNombre(texte))}
      />
    </label>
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

type Fichier = { blob: Blob; url: string; nom: string }

/** Rapport de remise en état : PDF (avec photos) et Excel, distincts de l'état des lieux. */
function RapportRemiseEnEtat({ edl, chiffrage, entree, source }: { edl: Edl; chiffrage: TChiffrage; entree: Edl | null; source: string }) {
  const [fichiers, setFichiers] = useState<{ pdf?: Fichier; xlsx?: Fichier }>({})
  const [enCours, setEnCours] = useState<'pdf' | 'xlsx' | null>(null)
  const [avance, setAvance] = useState('')
  const [erreur, setErreur] = useState<string>()
  useEffect(() => {
    setFichiers((f) => {
      for (const x of Object.values(f)) if (x) URL.revokeObjectURL(x.url)
      return {}
    })
  }, [chiffrage.modifieLe])

  async function fabriquer(type: 'pdf' | 'xlsx') {
    setEnCours(type)
    setErreur(undefined)
    try {
      const R = await import('../chiffrage/remiseEnEtat')
      const lignes = R.lignesRapport(edl, chiffrage, entree, await grilleDe(edl))
      const s = R.syntheseRapport(chiffrage)
      const dateEntree = entree?.dateVisite ?? edl.referenceHistorique?.date
      const blob =
        type === 'pdf'
          ? await (await import('../chiffrage/rapportRemiseEnEtat')).genererRapportRemiseEnEtat(edl, chiffrage, lignes, s, dateEntree, source, (a, b) => setAvance(`${a}/${b}`))
          : await R.exporterRapportExcel(edl, lignes, s, source)
      setFichiers((f) => ({ ...f, [type]: { blob, url: URL.createObjectURL(blob), nom: R.nomFichierRapport(edl, type) } }))
    } catch (e) {
      setErreur('Le rapport n’a pas pu être fabriqué : ' + (e as Error).message)
    } finally {
      setEnCours(null)
      setAvance('')
    }
  }

  const tot = totaux(chiffrage.lignes)
  return (
    <div className="carte rapport" style={{ marginTop: 12 }}>
      <div className="rapport-entete">
        <Calculator size={26} />
        <div>
          <strong>Rapport de remise en état (PDF et Excel)</strong>
          <span className="texte-doux">
            Document interne, distinct de l'état des lieux : comparaison avec l'état initial, photos, fournitures et main-d'œuvre, coût brut, abattements, montant imputable, et à part les dépenses facturées.
            {tot.nonVerifiees > 0 ? ` ${tot.nonVerifiees} part(s) restent à vérifier : le rapport l'indiquera.` : ''}
          </span>
        </div>
      </div>
      <div className="rapport-actions">
        <button className="bouton bouton-accent" onClick={() => fabriquer('pdf')} disabled={!!enCours}>
          {enCours === 'pdf' ? <Loader2 size={20} className="tourne" /> : <FileText size={20} />} Rapport PDF{enCours === 'pdf' && avance ? ` (${avance})` : ''}
        </button>
        <button className="bouton bouton-discret" onClick={() => fabriquer('xlsx')} disabled={!!enCours}>
          {enCours === 'xlsx' ? <Loader2 size={20} className="tourne" /> : <FileSpreadsheet size={20} />} Rapport Excel
        </button>
      </div>
      {[fichiers.pdf, fichiers.xlsx].filter(Boolean).map((f) => {
        const fichier = new File([f!.blob], f!.nom, { type: f!.blob.type })
        return (
          <div key={f!.nom} className="rapport-actions" style={{ marginTop: 8 }}>
            {f!.nom.endsWith('.pdf') && (
              <a className="bouton bouton-accent" href={f!.url} target="_blank" rel="noopener">
                <ExternalLink size={20} /> Ouvrir
              </a>
            )}
            {navigator.canShare?.({ files: [fichier] }) && (
              <button className="bouton bouton-principal" onClick={() => navigator.share({ files: [fichier], title: f!.nom }).catch(() => undefined)}>
                <Share2 size={20} /> Partager
              </button>
            )}
            <a className="bouton bouton-discret" href={f!.url} download={f!.nom}>
              <Download size={20} /> Enregistrer {f!.nom.endsWith('.pdf') ? 'le PDF' : "l'Excel"}
            </a>
          </div>
        )
      })}
      {erreur && <p className="dictee-erreur">{erreur}</p>}
    </div>
  )
}
