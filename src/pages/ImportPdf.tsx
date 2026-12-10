import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { AlertTriangle, ArrowLeft, Calculator, Check, ChevronLeft, ChevronRight, CircleX, Eye, FileUp, Loader2, ShieldCheck } from 'lucide-react'
import { db, demanderStockagePersistant } from '../db/base'
import { empreinteFichier, enregistrerImport, entreesDuBien, importExistant } from '../db/importPdf'
import { rapprocherBien } from '../import/historique'
import { lireDocumentOpera, type Champ, type DocumentLu, type StatutChamp } from '../import/opera'
import type { DocumentPdf } from '../import/pdfNavigateur'
import type { Edl } from '../db/types'
import { ETATS, formatDate } from '../libelles'
import { libelleBien } from '../db/patrimoine'
import { Section } from '../components/ui'

type Etape = 'choix' | 'lecture' | 'validation' | 'fini'

const STATUT: Record<StatutChamp, { libelle: string; classe: string }> = {
  identifie: { libelle: 'Identifiée', classe: 'statut-ok' },
  incertain: { libelle: 'Incertaine', classe: 'statut-alerte' },
  manquant: { libelle: 'Manquante', classe: 'statut-manquant' },
  valide: { libelle: 'Validée', classe: 'statut-valide' },
}
const code = (e?: string) => ETATS.find((x) => x.cle === e)?.code ?? '?'

/**
 * Import d'un ancien état des lieux PDF : lecture sur l'appareil (texte, ou
 * reconnaissance de caractères pour un scan), validation champ par champ à côté
 * de la page d'origine, rattachement au bien, enregistrement comme état des
 * lieux historique. Une sortie reliée à son entrée peut ensuite être chiffrée.
 */
export default function ImportPdf() {
  const navigate = useNavigate()
  // Ouvert depuis la fiche d'un bien : ce bien est choisi d'office.
  const bienDeLaFiche = useSearchParams()[0].get('bien') ?? undefined
  const [etape, setEtape] = useState<Etape>('choix')
  const [fichier, setFichier] = useState<File>()
  const [pdf, setPdf] = useState<DocumentPdf>()
  const [doc, setDoc] = useState<DocumentLu>()
  const [progres, setProgres] = useState('')
  const [erreur, setErreur] = useState<string>()
  const [doublon, setDoublon] = useState<Edl>()
  const [page, setPage] = useState(1)
  const [bienChoisi, setBienChoisi] = useState<string | null | undefined>(bienDeLaFiche)
  const [entreeId, setEntreeId] = useState<string>()
  const [resultat, setResultat] = useState<Edl>()
  const entree = useRef<HTMLInputElement>(null)

  async function lire(f: File) {
    setErreur(undefined)
    setEtape('lecture')
    setFichier(f)
    setProgres('Ouverture du PDF…')
    try {
      await demanderStockagePersistant()
      setDoublon(await importExistant(await empreinteFichier(f)))
      const { ouvrirPdf, lirePages } = await import('../import/pdfNavigateur')
      const d = await ouvrirPdf(f)
      setPdf(d)
      const { pages, ocr } = await lirePages(d, (fait, total, o) => setProgres(o ? `Page ${fait + 1} / ${total} : lecture du scan (reconnaissance de caractères)…` : `Lecture de la page ${fait} / ${total}…`))
      const lu = lireDocumentOpera(pages, ocr)
      if (!lu.typeActe.valeur && !lu.pieces.length && !lu.date.valeur) throw new Error("ce document ne semble pas être un état des lieux (ni type, ni date, ni pièces n'ont été trouvés).")
      setDoc(lu)
      setPage(lu.typeActe.page ?? 1)
      setEtape('validation')
    } catch (e) {
      setErreur('Lecture impossible : ' + (e as Error).message)
      setEtape('choix')
    }
  }

  if (etape === 'choix' || etape === 'lecture')
    return (
      <div className="saisie-piece">
        <Entete onRetour={() => navigate('/patrimoine')} />
        <section className="carte rubrique-carte">
          <p style={{ marginTop: 0 }}>
            Choisissez un ancien état des lieux (PDF), d'entrée ou de sortie. Il est lu <strong>sur la tablette</strong> : rien n'est envoyé. Le PDF d'origine est conservé avec l'état des lieux.
          </p>
          <ul className="texte-doux">
            <li>PDF Opéra Groupe : pièces, éléments, états, quantités, trous de chevilles et observations sont repris.</li>
            <li>PDF scanné : lecture par reconnaissance de caractères, moins sûre ; les informations trouvées sont « incertaines ».</li>
            <li>Une sortie reliée à l'entrée du même bien peut ensuite être <strong>chiffrée</strong> (travaux de remise en état).</li>
          </ul>
          <input ref={entree} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => e.target.files?.[0] && lire(e.target.files[0])} />
          <button className="bouton bouton-principal" disabled={etape === 'lecture'} onClick={() => entree.current?.click()}>
            {etape === 'lecture' ? <Loader2 size={20} className="tourne" /> : <FileUp size={20} />} {etape === 'lecture' ? progres : 'Choisir un PDF'}
          </button>
          {erreur && <p className="texte-erreur">{erreur}</p>}
        </section>
      </div>
    )

  if (etape === 'fini' && resultat)
    return (
      <div className="saisie-piece">
        <Entete onRetour={() => navigate('/patrimoine')} />
        <section className="carte rubrique-carte">
          <p style={{ marginTop: 0 }}>
            <ShieldCheck size={18} /> <strong>État des lieux historique enregistré</strong> : {resultat.typeActe === 'sortie' ? 'sortie' : 'entrée'} du {formatDate(resultat.dateVisite)}, {resultat.bien.adresse}. Le PDF d'origine est conservé.
          </p>
          <div className="actions-rapides">
            <button className="bouton bouton-principal" onClick={() => navigate(`/edl/${resultat.id}`)}>
              <Eye size={20} /> Ouvrir
            </button>
            {resultat.typeActe === 'sortie' && resultat.edlEntreeId && (
              <button className="bouton bouton-accent" onClick={() => navigate(`/edl/${resultat.id}/chiffrage`)}>
                <Calculator size={20} /> Chiffrer les travaux
              </button>
            )}
            <button
              className="bouton bouton-discret"
              onClick={() => {
                setEtape('choix')
                setDoc(undefined)
                setResultat(undefined)
                setBienChoisi(bienDeLaFiche)
                setEntreeId(undefined)
              }}
            >
              <FileUp size={20} /> Importer un autre PDF
            </button>
          </div>
        </section>
      </div>
    )

  return (
    <Validation
      fichier={fichier!}
      pdf={pdf!}
      doc={doc!}
      setDoc={setDoc}
      page={page}
      setPage={setPage}
      doublon={doublon}
      bienChoisi={bienChoisi}
      setBienChoisi={setBienChoisi}
      entreeId={entreeId}
      setEntreeId={setEntreeId}
      onRetour={() => setEtape('choix')}
      onEnregistre={async (id) => {
        setResultat(await db.edls.get(id))
        setEtape('fini')
        window.scrollTo({ top: 0 })
      }}
    />
  )
}

function Entete({ onRetour }: { onRetour: () => void }) {
  return (
    <div className="tdb-entete">
      <button className="bouton-icone" onClick={onRetour} aria-label="Retour">
        <ArrowLeft />
      </button>
      <div className="tdb-titre">
        <h1>
          <FileUp size={24} style={{ verticalAlign: '-3px' }} /> Importer un ancien état des lieux
        </h1>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------

function Validation(props: {
  fichier: File
  pdf: DocumentPdf
  doc: DocumentLu
  setDoc: (d: DocumentLu) => void
  page: number
  setPage: (n: number) => void
  doublon?: Edl
  bienChoisi?: string | null
  setBienChoisi: (b: string | null) => void
  entreeId?: string
  setEntreeId: (id?: string) => void
  onRetour: () => void
  onEnregistre: (id: string) => void
}) {
  const { doc, setDoc, pdf } = props
  const biens = useLiveQuery(() => db.biens.toArray(), [])
  const candidats = useMemo(() => {
    if (!biens) return []
    const c = rapprocherBien(doc, biens).slice(0, 5)
    // Bien choisi depuis sa fiche : toujours proposé, même si l'adresse du PDF diffère.
    const force = props.bienChoisi && props.bienChoisi !== 'nouveau' ? biens.find((b) => b.id === props.bienChoisi) : undefined
    return force && !c.some((x) => x.bien.id === force.id) ? [{ bien: force, score: 0, raisons: ['bien choisi depuis sa fiche'] }, ...c] : c
  }, [biens, doc, props.bienChoisi])
  const [enCours, setEnCours] = useState(false)
  const [erreur, setErreur] = useState<string>()
  const [piecesOuvertes, setPiecesOuvertes] = useState<string | null>(null)
  const [piecesValidees, setPiecesValidees] = useState(false)

  // Bien proposé d'office : le meilleur candidat, s'il est sûr.
  const bienParDefaut = candidats[0] && candidats[0].score >= 55 ? candidats[0].bien.id : undefined
  const bien = props.bienChoisi === undefined ? bienParDefaut : props.bienChoisi
  const entrees = useLiveQuery(async () => (bien && bien !== 'nouveau' && doc.date.valeur ? entreesDuBien(bien, doc.date.valeur) : []), [bien, doc.date.valeur])
  const entreeChoisie = props.entreeId ?? entrees?.[0]?.id

  const maj = <K extends keyof DocumentLu>(cle: K, valeur: DocumentLu[K]) => setDoc({ ...doc, [cle]: valeur })
  const valider = (cle: keyof DocumentLu) => {
    const c = doc[cle] as Champ<unknown>
    maj(cle, { ...c, statut: 'valide' } as never)
  }
  const texte = (cle: keyof DocumentLu, libelle: string, type: 'texte' | 'date' = 'texte') => {
    const c = doc[cle] as Champ<string>
    return (
      <LigneChamp key={cle} libelle={libelle} champ={c} onVoir={() => c.page && props.setPage(c.page)} onValider={() => valider(cle)}>
        <input className="saisie" type={type === 'date' ? 'date' : 'text'} value={c.valeur ?? ''} onChange={(e) => maj(cle, { ...c, valeur: e.target.value || undefined, statut: e.target.value ? 'valide' : 'manquant' } as never)} />
      </LigneChamp>
    )
  }

  const elementsIncertains = doc.pieces.reduce((n, p) => n + p.elements.filter((e) => e.incertain).length, 0)
  const restants = [
    ...(['typeActe', 'date'] as const).filter((k) => doc[k].statut === 'manquant').map((k) => (k === 'typeActe' ? 'type (entrée / sortie)' : 'date')),
    ...(!bien && doc.adresse.statut === 'manquant' ? ['adresse ou bien du patrimoine'] : []),
    ...(Object.entries(doc) as [string, unknown][]).filter(([, c]) => (c as Champ<unknown>)?.statut === 'incertain').map(([k]) => NOMS[k] ?? k),
    ...(elementsIncertains && !piecesValidees ? [`${elementsIncertains} élément(s) à l'état incertain`] : []),
  ]

  async function enregistrer() {
    setEnCours(true)
    setErreur(undefined)
    try {
      const id = await enregistrerImport(props.fichier, doc, { bien: bien ?? null, ...(doc.typeActe.valeur === 'sortie' && entreeChoisie ? { entreeId: entreeChoisie } : {}) })
      props.onEnregistre(id)
    } catch (e) {
      setErreur("L'enregistrement a échoué : " + (e as Error).message)
      setEnCours(false)
    }
  }

  return (
    <div className="import-pdf">
      <div className="tdb-entete">
        <button className="bouton-icone" onClick={props.onRetour} aria-label="Retour">
          <ArrowLeft />
        </button>
        <div className="tdb-titre">
          <h1>Vérifier l'import</h1>
          <p className="texte-doux">
            {props.fichier.name} · {pdf.numPages} page{pdf.numPages > 1 ? 's' : ''} · {doc.source}
            {doc.ocr ? ' · lu par reconnaissance de caractères' : ''}
          </p>
        </div>
      </div>
      {props.doublon && (
        <p className="attention">
          <AlertTriangle size={16} /> Ce fichier a déjà été importé ({props.doublon.reference}, {formatDate(props.doublon.dateVisite)}).
        </p>
      )}

      <div className="import-colonnes">
        <ApercuPage pdf={pdf} page={props.page} setPage={props.setPage} />

        <div>
          <Section titre="Le document">
            <LigneChamp libelle="Type" champ={doc.typeActe} onVoir={() => doc.typeActe.page && props.setPage(doc.typeActe.page)} onValider={() => valider('typeActe')}>
              <select className="saisie" value={doc.typeActe.valeur ?? ''} onChange={(e) => maj('typeActe', { ...doc.typeActe, valeur: (e.target.value || undefined) as 'entree' | 'sortie' | undefined, statut: e.target.value ? 'valide' : 'manquant' })}>
                <option value="">—</option>
                <option value="entree">Entrée</option>
                <option value="sortie">Sortie</option>
              </select>
            </LigneChamp>
            {texte('date', 'Date', 'date')}
            {texte('mission', 'N° de mission')}
          </Section>

          <Section titre="Le bien">
            {texte('adresse', 'Adresse')}
            {texte('codePostal', 'Code postal')}
            {texte('ville', 'Ville')}
            {texte('etage', 'Étage')}
            {texte('typologie', 'Typologie')}
            {texte('surface', 'Surface (m²)')}
            {texte('digicode', 'Digicode')}
          </Section>

          <Section titre="Les parties">
            {texte('bailleur', 'Bailleur')}
            {texte('operateur', 'Opérateur')}
            <LigneChamp libelle={doc.typeActe.valeur === 'sortie' ? 'Locataire(s) sortant(s)' : 'Locataire(s)'} champ={doc.locataires} onVoir={() => doc.locataires.page && props.setPage(doc.locataires.page)} onValider={() => valider('locataires')}>
              <textarea
                className="saisie"
                rows={2}
                value={(doc.locataires.valeur ?? []).join('\n')}
                onChange={(e) => {
                  const l = e.target.value.split('\n').map((x) => x.trim()).filter(Boolean)
                  maj('locataires', { ...doc.locataires, valeur: l.length ? l : undefined, statut: l.length ? 'valide' : 'manquant' })
                }}
              />
            </LigneChamp>
            {doc.typeActe.valeur === 'sortie' && texte('nouvelleAdresse', 'Nouvelle adresse')}
          </Section>

          <Section titre="Compteurs, clés, énergies">
            <LigneChamp libelle="Compteurs" champ={doc.compteurs} onVoir={() => doc.compteurs.page && props.setPage(doc.compteurs.page)} onValider={() => valider('compteurs')}>
              <div className="texte-doux">{(doc.compteurs.valeur ?? []).map((c) => `${c.libelle}${c.index ? ` : ${c.index}` : ''}${c.numero ? ` (n° ${c.numero})` : ''}`).join(' · ') || '—'}</div>
            </LigneChamp>
            <LigneChamp libelle="Clés" champ={doc.cles} onVoir={() => doc.cles.page && props.setPage(doc.cles.page)} onValider={() => valider('cles')}>
              <div className="texte-doux">{(doc.cles.valeur ?? []).map((c) => `${c.libelle} : ${c.nombre}`).join(' · ') || '—'}</div>
            </LigneChamp>
            {texte('chauffage', 'Chauffage')}
            {texte('eauChaude', 'Eau chaude')}
          </Section>

          <Section titre={`Pièces (${doc.pieces.length}) — ${doc.pieces.reduce((n, p) => n + p.elements.length, 0)} éléments`}>
            {doc.pieces.length === 0 && <p className="texte-doux">Aucune pièce lue : l'état des lieux sera enregistré sans le détail des éléments.</p>}
            {doc.pieces.map((p) => {
              const ouvert = piecesOuvertes === p.nom
              const parEtat = new Map<string, number>()
              for (const e of p.elements) parEtat.set(code(e.etat), (parEtat.get(code(e.etat)) ?? 0) + 1)
              const incertains = p.elements.filter((e) => e.incertain).length
              return (
                <div key={p.nom} className="carte piece-import">
                  <button className="piece-import-titre" onClick={() => (setPiecesOuvertes(ouvert ? null : p.nom), props.setPage(p.page))}>
                    <strong>{p.nom}</strong>
                    <span className="texte-doux">
                      {p.elements.length} éléments · {[...parEtat].map(([c, n]) => `${n} ${c}`).join(', ')} · p. {p.page}
                    </span>
                    <span className={`statut-rubrique ${incertains && !piecesValidees ? 'statut-alerte' : piecesValidees ? 'statut-valide' : 'statut-ok'}`}>{incertains && !piecesValidees ? `${incertains} incertain(s)` : piecesValidees ? 'Validée' : 'Identifiée'}</span>
                  </button>
                  {ouvert && (
                    <table className="table-import">
                      <tbody>
                        {p.elements.map((e, i) => (
                          <tr key={i}>
                            <td>{e.libelle}</td>
                            <td>{e.quantite ?? ''}</td>
                            <td>{e.trous ? `${e.trous} tr.` : ''}</td>
                            <td>
                              <strong>{e.incertain ? '?' : code(e.etat)}</strong>
                            </td>
                            <td className="texte-doux">{e.observations}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              )
            })}
            {doc.pieces.length > 0 && (
              <label className="certification">
                <input type="checkbox" checked={piecesValidees} onChange={(e) => setPiecesValidees(e.target.checked)} />
                <span>J'ai comparé les pièces et les états avec le PDF d'origine.</span>
              </label>
            )}
          </Section>

          <Section titre="Rattachement">
            <div className="carte rubrique-carte">
              <div className="bloc-titre">Bien du patrimoine</div>
              {candidats.map((c) => (
                <label key={c.bien.id} className="choix-radio">
                  <input type="radio" checked={bien === c.bien.id} onChange={() => (props.setBienChoisi(c.bien.id), props.setEntreeId(undefined))} />
                  <span>
                    <strong>{libelleBien(c.bien)}</strong> {c.bien.etage ? `· ${c.bien.etage}` : ''}
                    <br />
                    <span className="texte-doux">{c.raisons.join(', ')}</span>
                  </span>
                </label>
              ))}
              <label className="choix-radio">
                <input type="radio" checked={bien === 'nouveau'} onChange={() => props.setBienChoisi('nouveau')} />
                <span>Créer une fiche de bien avec les informations du document</span>
              </label>
              <label className="choix-radio">
                <input type="radio" checked={bien === null || (bien === undefined && !bienParDefaut)} onChange={() => props.setBienChoisi(null)} />
                <span>Ne pas rattacher à un bien</span>
              </label>
              {doc.typeActe.valeur === 'sortie' && bien && bien !== 'nouveau' && (
                <>
                  <div className="bloc-titre" style={{ marginTop: 12 }}>
                    <Calculator size={16} /> Entrée à comparer (chiffrage des travaux)
                  </div>
                  {entrees?.length ? (
                    <select className="saisie" value={entreeChoisie ?? ''} onChange={(e) => props.setEntreeId(e.target.value || undefined)}>
                      {entrees.map((e) => (
                        <option key={e.id} value={e.id}>
                          {e.historique ? 'PDF' : 'Application'} · entrée du {formatDate(e.dateVisite)} · {e.locataires.map((l) => [l.prenom, l.nom].filter(Boolean).join(' ')).join(', ')}
                        </option>
                      ))}
                      <option value="">Ne pas relier (pas de chiffrage)</option>
                    </select>
                  ) : (
                    <p className="texte-doux">Aucune entrée de ce bien n'est sur l'appareil : importez d'abord l'état des lieux d'entrée pour pouvoir chiffrer les travaux.</p>
                  )}
                </>
              )}
            </div>
          </Section>

          {restants.length > 0 && (
            <p className="attention">
              <AlertTriangle size={16} /> À vérifier avant d'enregistrer : {restants.join(', ')}.
            </p>
          )}
          {erreur && <p className="texte-erreur">{erreur}</p>}
          <button className="bouton bouton-accent bouton-signer" disabled={restants.length > 0 || enCours} onClick={enregistrer}>
            {enCours ? <Loader2 size={22} className="tourne" /> : <Check size={22} />} Enregistrer l'état des lieux historique
          </button>
        </div>
      </div>
    </div>
  )
}

const NOMS: Record<string, string> = { typeActe: 'type', date: 'date', mission: 'mission', adresse: 'adresse', codePostal: 'code postal', ville: 'ville', etage: 'étage', typologie: 'typologie', surface: 'surface', meuble: 'meublé', digicode: 'digicode', bailleur: 'bailleur', operateur: 'opérateur', locataires: 'locataires', nouvelleAdresse: 'nouvelle adresse', compteurs: 'compteurs', cles: 'clés', chauffage: 'chauffage', eauChaude: 'eau chaude' }

function LigneChamp(props: { libelle: string; champ: Champ<unknown>; onVoir: () => void; onValider: () => void; children: React.ReactNode }) {
  const s = STATUT[props.champ.statut]
  return (
    <div className="ligne-champ-import">
      <div className="ligne-champ-import-haut">
        <span className="champ-label">{props.libelle}</span>
        <span className={`statut-rubrique ${s.classe}`}>
          {props.champ.statut === 'manquant' ? <CircleX size={14} /> : props.champ.statut === 'incertain' ? <AlertTriangle size={14} /> : <Check size={14} />} {s.libelle}
        </span>
        {props.champ.page && (
          <button className="bouton bouton-discret bouton-petit" onClick={props.onVoir}>
            p. {props.champ.page}
          </button>
        )}
        {props.champ.statut === 'incertain' && (
          <button className="bouton bouton-principal bouton-petit" onClick={props.onValider}>
            <Check size={16} /> Valider
          </button>
        )}
      </div>
      {props.children}
    </div>
  )
}

function ApercuPage({ pdf, page, setPage }: { pdf: DocumentPdf; page: number; setPage: (n: number) => void }) {
  const canevas = useRef<HTMLCanvasElement>(null)
  const boite = useRef<HTMLDivElement>(null)
  const [enCours, setEnCours] = useState(false)
  useEffect(() => {
    let actif = true
    setEnCours(true)
    import('../import/pdfNavigateur').then(({ rendrePage }) => {
      if (!actif || !canevas.current || !boite.current) return
      rendrePage(pdf, page, canevas.current, Math.min(boite.current.clientWidth - 2, 900)).finally(() => actif && setEnCours(false))
    })
    return () => {
      actif = false
    }
  }, [pdf, page])
  return (
    <div className="apercu-pdf" ref={boite}>
      <div className="apercu-pdf-barre">
        <button className="bouton-icone" disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label="Page précédente">
          <ChevronLeft />
        </button>
        <span>
          Page {page} / {pdf.numPages} {enCours && <Loader2 size={14} className="tourne" />}
        </span>
        <button className="bouton-icone" disabled={page >= pdf.numPages} onClick={() => setPage(page + 1)} aria-label="Page suivante">
          <ChevronRight />
        </button>
      </div>
      <canvas ref={canevas} className="apercu-pdf-page" />
    </div>
  )
}
