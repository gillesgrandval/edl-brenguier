import { useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowLeft, BookOpen, Check, Download, FileSpreadsheet, Loader2, Plus, RotateCcw, Search, Share2, Trash2 } from 'lucide-react'
import { db } from '../db/base'
import { changerPrixUtilise, enregistrerOuvrages, majTauxHoraire, nouveauCode, prixPratiques, retablirOuSupprimer, useBibliotheque, type PrixPratique } from '../db/bibliotheque'
import { BIBLIOTHEQUE, CATEGORIES, LIBELLE_UNITE, TAUX_HORAIRES_DEFAUT, UNITES, prixDecomposition, prixRetenu, type Ouvrage, type PrixUtilise } from '../chiffrage/bibliotheque'
import { analyserImport, exporterBibliotheque, lireNombre, type AnalyseImport } from '../chiffrage/excelBibliotheque'
import { formatDate } from '../libelles'
import { Badge, Confirmation, Section } from '../components/ui'
import Chargement from '../components/Chargement'

const euros = (n: number) => n.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })
const sansAccents = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/**
 * Bibliothèque de prix : prix de référence (Opéra, marché), prix réels constatés
 * (devis, factures), prix pratiqués dans les chiffrages validés. Modifiable,
 * exportable et importable en Excel. Les propositions de chiffrage s'en servent.
 */
export default function BibliothequePrix() {
  const navigate = useNavigate()
  const biblio = useBibliotheque()
  const chiffrages = useLiveQuery(() => db.chiffrages.toArray(), [])
  const pratiques = useMemo(() => prixPratiques(chiffrages ?? []), [chiffrages])
  const [recherche, setRecherche] = useState('')
  const [edition, setEdition] = useState<{ o: Ouvrage; nouveau: boolean } | null>(null)
  const [voirMasques, setVoirMasques] = useState(false)

  if (!biblio || !chiffrages) return <Chargement />

  const q = sansAccents(recherche.trim())
  const visibles = biblio.ouvrages.filter((o) => (voirMasques || o.actif !== false) && (!q || sansAccents(`${o.designation} ${o.categorie} ${o.id}`).includes(q)))
  const categories = [...new Set([...CATEGORIES, ...biblio.ouvrages.map((o) => o.categorie)])].filter((c) => visibles.some((o) => o.categorie === c))
  const nbReels = biblio.ouvrages.filter((o) => o.prixReel).length
  const nbMasques = biblio.ouvrages.filter((o) => o.actif === false).length

  return (
    <div className="saisie-piece bibliotheque">
      <div className="tdb-entete">
        <button className="bouton-icone" onClick={() => navigate('/parametres')} aria-label="Retour aux paramètres">
          <ArrowLeft />
        </button>
        <div className="tdb-titre">
          <h1>
            <BookOpen size={24} style={{ verticalAlign: '-3px' }} /> Bibliothèque de prix
          </h1>
          <p className="texte-doux">
            {biblio.ouvrages.length} ouvrages · {biblio.modifies.size} modifié(s) · {biblio.ouvrages.filter((o) => o.perso).length} ajouté(s) · {nbReels} prix réel(s)
            {biblio.modifieLe ? ` · mise à jour le ${formatDate(biblio.modifieLe, true)}` : ''}
          </p>
        </div>
      </div>

      <Section titre="Prix utilisé par les propositions de chiffrage">
        <div className="carte rubrique-carte">
          <ChoixPrix valeur={biblio.prixUtilise} onChange={(m) => void changerPrixUtilise(m)} />
          <p className="texte-doux" style={{ marginBottom: 0 }}>
            S'applique aux nouvelles propositions (ou « Refaire la proposition »). Les chiffrages déjà faits ne changent pas ; chaque ligne reste modifiable.
          </p>
        </div>
      </Section>

      <Section titre="Coûts horaires de main-d'œuvre (HT)">
        <TauxHoraires taux={biblio.tauxHoraires} />
      </Section>

      <Section titre="Excel">
        <ExcelBibliotheque ouvrages={biblio.ouvrages} taux={biblio.tauxHoraires} />
      </Section>

      <Section
        titre="Ouvrages"
        action={
          <button
            className="bouton bouton-discret"
            onClick={() =>
              setEdition({
                nouveau: true,
                o: { id: '', categorie: 'Divers', designation: '', unite: 'u', prixHT: 0, tva: 10, vetuste: false, source: 'Saisie manuelle' },
              })
            }
          >
            <Plus size={20} /> Ajouter un ouvrage
          </button>
        }
      >
        <div className="barre-recherche-biblio">
          <label className="champ" style={{ flex: 1 }}>
            <span className="champ-label">
              <Search size={14} /> Rechercher
            </span>
            <input className="saisie" value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="peinture, clé, nettoyage…" />
          </label>
          {nbMasques > 0 && (
            <label className="choix-radio" style={{ alignSelf: 'flex-end' }}>
              <input type="checkbox" checked={voirMasques} onChange={(e) => setVoirMasques(e.target.checked)} />
              <span>Voir les {nbMasques} ouvrage(s) masqué(s)</span>
            </label>
          )}
        </div>
        {visibles.length === 0 && <p className="texte-doux">Aucun ouvrage ne correspond.</p>}
        {categories.map((c) => (
          <div key={c} className="categorie-biblio">
            <h3>{c}</h3>
            {visibles
              .filter((o) => o.categorie === c)
              .map((o) => (
                <LigneOuvrage key={o.id} o={o} modifie={biblio.modifies.has(o.id)} pratique={pratiques.get(o.id)} mode={biblio.prixUtilise} onOuvrir={() => setEdition({ o, nouveau: false })} />
              ))}
          </div>
        ))}
      </Section>

      {edition && (
        <EditionOuvrage
          key={edition.o.id || 'nouveau'}
          initial={edition.o}
          nouveau={edition.nouveau}
          modifie={biblio.modifies.has(edition.o.id)}
          pratique={pratiques.get(edition.o.id)}
          codes={biblio.ouvrages.map((o) => o.id)}
          taux={biblio.tauxHoraires}
          onFermer={() => setEdition(null)}
        />
      )}
    </div>
  )
}

function ChoixPrix({ valeur, onChange }: { valeur: PrixUtilise; onChange: (m: PrixUtilise) => void }) {
  return (
    <>
      <label className="choix-radio">
        <input type="radio" name="prix-utilise" checked={valeur === 'reference'} onChange={() => onChange('reference')} />
        <span>
          <strong>Prix de référence</strong>
          <br />
          <span className="texte-doux">Barème du Groupe (préconisations Opéra 2025, ou vos corrections).</span>
        </span>
      </label>
      <label className="choix-radio">
        <input type="radio" name="prix-utilise" checked={valeur === 'reel'} onChange={() => onChange('reel')} />
        <span>
          <strong>Prix réel quand il est connu</strong>
          <br />
          <span className="texte-doux">Prix constaté sur vos devis et factures ; à défaut, le prix de référence.</span>
        </span>
      </label>
    </>
  )
}

const prixTexte = (o: Pick<Ouvrage, 'prixHT' | 'unite'>) => (o.prixHT ? `${euros(o.prixHT)} HT/${o.unite}` : 'sur devis')

function LigneOuvrage({ o, modifie, pratique, mode, onOuvrir }: { o: Ouvrage; modifie: boolean; pratique?: PrixPratique; mode: PrixUtilise; onOuvrir: () => void }) {
  const retenu = prixRetenu(o, mode)
  return (
    <button className={`carte ligne-ouvrage ${o.actif === false ? 'ligne-chiffrage-exclue' : ''}`} onClick={onOuvrir}>
      <span className="ligne-ouvrage-texte">
        <span>{o.designation}</span>
        <span className="ligne-ouvrage-badges">
          {o.perso && <Badge ton="bronze">Ajouté</Badge>}
          {modifie && <Badge ton="encre">Modifié</Badge>}
          {o.actif === false && <Badge>Masqué</Badge>}
          {!o.vetuste ? null : <Badge>Vétusté</Badge>}
          <span className="texte-doux">TVA {String(o.tva).replace('.', ',')} % · {o.source}</span>
        </span>
      </span>
      <span className="ligne-ouvrage-prix">
        <span className={retenu === o.prixHT && (mode === 'reference' || !o.prixReel) ? 'prix-retenu' : ''}>
          <small>Référence</small>
          {prixTexte(o)}
        </span>
        <span className={mode === 'reel' && o.prixReel ? 'prix-retenu' : ''}>
          <small>Réel{o.prixReelDate ? ` (${formatDate(o.prixReelDate)})` : ''}</small>
          {o.prixReel ? euros(o.prixReel) : '—'}
        </span>
        <span>
          <small>Pratiqué{pratique ? ` (${pratique.n})` : ''}</small>
          {pratique ? euros(pratique.moyenne) : '—'}
        </span>
      </span>
    </button>
  )
}

function EditionOuvrage(props: { initial: Ouvrage; nouveau: boolean; modifie: boolean; pratique?: PrixPratique; codes: string[]; taux: Record<string, number>; onFermer: () => void }) {
  const [o, setO] = useState<Ouvrage>(props.initial)
  const [prix, setPrix] = useState(props.initial.prixHT ? String(props.initial.prixHT).replace('.', ',') : '')
  const [reel, setReel] = useState(props.initial.prixReel ? String(props.initial.prixReel).replace('.', ',') : '')
  const [confirmer, setConfirmer] = useState(false)
  const [decomposer, setDecomposer] = useState(!!props.initial.decomposition)
  const [fournitures, setFournitures] = useState(props.initial.decomposition ? String(props.initial.decomposition.fournitures).replace('.', ',') : '')
  const [heures, setHeures] = useState(props.initial.decomposition ? String(props.initial.decomposition.heures).replace('.', ',') : '')
  const [metier, setMetier] = useState(props.initial.decomposition?.metier ?? Object.keys(props.taux)[0])
  const decomposition = decomposer ? { fournitures: Math.max(0, lireNombre(fournitures) ?? 0), heures: Math.max(0, lireNombre(heures) ?? 0), metier } : undefined
  const prixCalcule = decomposition ? prixDecomposition(decomposition, props.taux) : undefined
  const defaut = BIBLIOTHEQUE.find((d) => d.id === o.id)
  const ref = useRef<HTMLDialogElement>(null)
  const ouvrir = (d: HTMLDialogElement | null) => {
    ref.current = d
    if (d && !d.open) d.showModal()
  }
  const champ = <K extends keyof Ouvrage>(k: K, v: Ouvrage[K]) => setO((x) => ({ ...x, [k]: v }))
  const valide = o.designation.trim().length > 2

  async function enregistrer() {
    const p = prixCalcule ?? lireNombre(prix) ?? 0
    const r = lireNombre(reel)
    const final: Ouvrage = {
      ...o,
      designation: o.designation.trim(),
      categorie: o.categorie.trim() || 'Divers',
      id: o.id || nouveauCode(o.designation, props.codes),
      prixHT: Math.max(0, Math.round(p * 100) / 100),
      prixReel: r && r > 0 ? Math.round(r * 100) / 100 : undefined,
      prixReelDate: r && r > 0 ? o.prixReelDate || new Date().toISOString().slice(0, 10) : undefined,
      prixReelSource: r && r > 0 ? o.prixReelSource?.trim() || undefined : undefined,
      marche: o.marche?.trim() || undefined,
      source: o.source.trim() || 'Saisie manuelle',
      decomposition,
    }
    await enregistrerOuvrages([final])
    props.onFermer()
  }

  return (
    <dialog ref={ouvrir} className="dialogue dialogue-large" onCancel={props.onFermer}>
      <h2>{props.nouveau ? 'Nouvel ouvrage' : 'Modifier l’ouvrage'}</h2>
      <div className="grille">
        <label className="champ" style={{ gridColumn: '1 / -1' }}>
          <span className="champ-label">Désignation</span>
          <input className="saisie" value={o.designation} onChange={(e) => champ('designation', e.target.value)} autoFocus={props.nouveau} />
        </label>
        <label className="champ">
          <span className="champ-label">Catégorie</span>
          <input className="saisie" list="categories-biblio" value={o.categorie} onChange={(e) => champ('categorie', e.target.value)} />
          <datalist id="categories-biblio">
            {CATEGORIES.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </label>
        <label className="champ">
          <span className="champ-label">Unité</span>
          <select className="saisie" value={o.unite} onChange={(e) => champ('unite', e.target.value as Ouvrage['unite'])}>
            {UNITES.map((u) => (
              <option key={u} value={u}>
                {u} — {LIBELLE_UNITE[u]}
              </option>
            ))}
          </select>
        </label>
        <label className="champ">
          <span className="champ-label">{prixCalcule !== undefined ? 'Prix HT de référence (€) — calculé' : 'Prix HT de référence (€) — vide = sur devis'}</span>
          <input
            className="saisie"
            inputMode="decimal"
            value={prixCalcule !== undefined ? String(prixCalcule).replace('.', ',') : prix}
            disabled={prixCalcule !== undefined}
            onChange={(e) => setPrix(e.target.value)}
          />
        </label>
        <label className="champ">
          <span className="champ-label">Source du prix de référence</span>
          <input className="saisie" value={o.source} onChange={(e) => champ('source', e.target.value)} />
        </label>
        <label className="champ">
          <span className="champ-label">TVA</span>
          <select className="saisie" value={o.tva} onChange={(e) => champ('tva', Number(e.target.value))}>
            {[10, 20, 5.5, 0].map((t) => (
              <option key={t} value={t}>
                {String(t).replace('.', ',')} %
              </option>
            ))}
          </select>
        </label>
        <label className="champ">
          <span className="champ-label">Repère marché (comparaison)</span>
          <input className="saisie" value={o.marche ?? ''} onChange={(e) => champ('marche', e.target.value)} placeholder="ex. 20 à 35 € TTC/m²" />
        </label>
      </div>
      <label className="choix-radio">
        <input type="checkbox" checked={o.vetuste} onChange={(e) => champ('vetuste', e.target.checked)} />
        <span>Appliquer la vétusté (remplacement, remise en peinture) — sinon le locataire paie 100 % (nettoyage, petite réparation)</span>
      </label>

      <label className="choix-radio">
        <input type="checkbox" checked={decomposer} onChange={(e) => setDecomposer(e.target.checked)} />
        <span>Décomposer le prix : fournitures + temps de main-d'œuvre × coût horaire du métier</span>
      </label>
      {decomposer && (
        <div className="grille">
          <label className="champ">
            <span className="champ-label">Fournitures HT par {o.unite} (€)</span>
            <input className="saisie" inputMode="decimal" value={fournitures} onChange={(e) => setFournitures(e.target.value)} />
          </label>
          <label className="champ">
            <span className="champ-label">Main-d'œuvre par {o.unite} (heures)</span>
            <input className="saisie" inputMode="decimal" value={heures} onChange={(e) => setHeures(e.target.value)} placeholder="ex. 0,25" />
          </label>
          <label className="champ">
            <span className="champ-label">Métier</span>
            <select className="saisie" value={metier} onChange={(e) => setMetier(e.target.value)}>
              {Object.entries(props.taux).map(([m, t]) => (
                <option key={m} value={m}>
                  {m} — {euros(t)}/h
                </option>
              ))}
            </select>
          </label>
          <p className="texte-doux" style={{ gridColumn: '1 / -1', margin: 0 }}>
            Prix unitaire : {euros(decomposition!.fournitures)} + {String(decomposition!.heures).replace('.', ',')} h × {euros(props.taux[metier] ?? 0)} = <strong>{euros(prixCalcule!)} HT</strong>. Il suit le coût horaire du métier.
          </p>
        </div>
      )}

      <h3 className="sous-titre-biblio">Prix réel constaté</h3>
      <div className="grille">
        <label className="champ">
          <span className="champ-label">Prix HT réel (€)</span>
          <input className="saisie" inputMode="decimal" value={reel} onChange={(e) => setReel(e.target.value)} placeholder="devis, facture…" />
        </label>
        <label className="champ">
          <span className="champ-label">Date</span>
          <input className="saisie" type="date" value={o.prixReelDate ?? ''} onChange={(e) => champ('prixReelDate', e.target.value || undefined)} />
        </label>
        <label className="champ" style={{ gridColumn: '1 / -1' }}>
          <span className="champ-label">Origine (entreprise, n° de devis ou de facture)</span>
          <input className="saisie" value={o.prixReelSource ?? ''} onChange={(e) => champ('prixReelSource', e.target.value)} />
        </label>
      </div>
      {props.pratique && (
        <p className="texte-doux">
          Pratiqué dans {props.pratique.n} ligne(s) de chiffrages validés : moyenne {euros(props.pratique.moyenne)}
          {props.pratique.min !== props.pratique.max ? ` (de ${euros(props.pratique.min)} à ${euros(props.pratique.max)})` : ''}.{' '}
          <button className="lien-prix" onClick={() => ((setReel(String(props.pratique!.moyenne).replace('.', ','))), champ('prixReelSource', `Moyenne de ${props.pratique!.n} chiffrage(s) validé(s)`), champ('prixReelDate', new Date().toISOString().slice(0, 10)))}>
            Prendre comme prix réel
          </button>
        </p>
      )}
      {defaut && props.modifie && (
        <p className="texte-doux">
          Valeur d'origine : {prixTexte(defaut)} ({defaut.source}).
        </p>
      )}

      <label className="choix-radio">
        <input type="checkbox" checked={o.actif === false} onChange={(e) => champ('actif', e.target.checked ? false : undefined)} />
        <span>Masquer cet ouvrage de la liste « Ajouter un ouvrage » des chiffrages</span>
      </label>

      <div className="dialogue-actions">
        {!props.nouveau && (o.perso || props.modifie) && (
          <button className="bouton bouton-discret" onClick={() => setConfirmer(true)}>
            {o.perso ? <Trash2 size={20} /> : <RotateCcw size={20} />} {o.perso ? 'Supprimer' : 'Rétablir l’original'}
          </button>
        )}
        <button className="bouton bouton-discret" onClick={props.onFermer}>
          Annuler
        </button>
        <button className="bouton bouton-principal" onClick={enregistrer} disabled={!valide}>
          <Check size={20} /> Enregistrer
        </button>
      </div>
      <Confirmation
        ouvert={confirmer}
        titre={o.perso ? 'Supprimer cet ouvrage ?' : 'Rétablir l’ouvrage d’origine ?'}
        message={
          o.perso
            ? 'Il disparaît de la bibliothèque. Les chiffrages qui l’utilisent déjà ne changent pas.'
            : 'Vos modifications (prix, prix réel, désignation…) sont effacées ; l’ouvrage reprend ses valeurs par défaut. Les chiffrages déjà faits ne changent pas.'
        }
        libelleOk={o.perso ? 'Supprimer' : 'Rétablir'}
        danger={o.perso}
        onAnnuler={() => setConfirmer(false)}
        onOk={async () => {
          await retablirOuSupprimer(o.id)
          props.onFermer()
        }}
      />
    </dialog>
  )
}

function ExcelBibliotheque({ ouvrages, taux }: { ouvrages: Ouvrage[]; taux: Record<string, number> }) {
  const entree = useRef<HTMLInputElement>(null)
  const [enCours, setEnCours] = useState<'export' | 'import' | null>(null)
  const [fichier, setFichier] = useState<{ blob: Blob; url: string; nom: string } | null>(null)
  const [analyse, setAnalyse] = useState<(AnalyseImport & { nom: string }) | null>(null)
  const [bilan, setBilan] = useState<string>()
  const [erreur, setErreur] = useState<string>()

  async function exporter() {
    setEnCours('export')
    setErreur(undefined)
    try {
      const blob = await exporterBibliotheque(ouvrages)
      const d = new Date().toISOString().slice(0, 10)
      if (fichier) URL.revokeObjectURL(fichier.url)
      setFichier({ blob, url: URL.createObjectURL(blob), nom: `Bibliotheque-prix-Brenguier-${d}.xlsx` })
    } catch (e) {
      setErreur('Export impossible : ' + (e as Error).message)
    } finally {
      setEnCours(null)
    }
  }

  async function lire(f: File) {
    setEnCours('import')
    setErreur(undefined)
    setBilan(undefined)
    try {
      const { default: readXlsxFile } = await import('read-excel-file/browser')
      const feuilles = await readXlsxFile(f)
      const feuille = feuilles.find((s) => analyserImport(s.data as unknown[][], ouvrages, nouveauCode, taux).erreur === undefined) ?? feuilles[0]
      const a = analyserImport((feuille?.data ?? []) as unknown[][], ouvrages, nouveauCode, taux)
      if (a.erreur) throw new Error(a.erreur)
      setAnalyse({ ...a, nom: f.name })
    } catch (e) {
      setErreur('Lecture impossible : ' + (e as Error).message)
    } finally {
      setEnCours(null)
      if (entree.current) entree.current.value = ''
    }
  }

  async function appliquer() {
    if (!analyse) return
    const utiles = analyse.lignes.filter((l) => l.action === 'ajout' || l.action === 'modification')
    await enregistrerOuvrages(utiles.map((l) => l.ouvrage!))
    setBilan(`${utiles.filter((l) => l.action === 'ajout').length} ouvrage(s) ajouté(s), ${utiles.filter((l) => l.action === 'modification').length} modifié(s).`)
    setAnalyse(null)
  }

  const partageable = fichier && navigator.canShare?.({ files: [new File([fichier.blob], fichier.nom, { type: fichier.blob.type })] })
  const compte = (a: string) => analyse?.lignes.filter((l) => l.action === a).length ?? 0

  return (
    <div className="carte rubrique-carte">
      <p style={{ marginTop: 0 }}>
        Exportez la bibliothèque, corrigez les prix dans Excel (nouveau barème, devis reçus), puis réimportez le fichier : les ouvrages sont retrouvés par leur code, une cellule vide ne change rien.
      </p>
      <input ref={entree} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden onChange={(e) => e.target.files?.[0] && lire(e.target.files[0])} />
      <div className="rapport-actions">
        <button className="bouton bouton-discret" onClick={exporter} disabled={!!enCours}>
          {enCours === 'export' ? <Loader2 size={20} className="tourne" /> : <FileSpreadsheet size={20} />} Exporter en Excel
        </button>
        <button className="bouton bouton-discret" onClick={() => entree.current?.click()} disabled={!!enCours}>
          {enCours === 'import' ? <Loader2 size={20} className="tourne" /> : <FileSpreadsheet size={20} />} Importer un fichier Excel
        </button>
      </div>
      {fichier && (
        <div className="rapport-actions" style={{ marginTop: 8 }}>
          <a className="bouton bouton-accent" href={fichier.url} download={fichier.nom}>
            <Download size={20} /> Enregistrer {fichier.nom}
          </a>
          {partageable && (
            <button className="bouton bouton-principal" onClick={() => navigator.share({ files: [new File([fichier.blob], fichier.nom, { type: fichier.blob.type })], title: fichier.nom }).catch(() => undefined)}>
              <Share2 size={20} /> Partager
            </button>
          )}
        </div>
      )}
      {bilan && <p className="recap-complet">{bilan}</p>}
      {erreur && <p className="dictee-erreur">{erreur}</p>}

      {analyse && (
        <dialog open className="dialogue dialogue-large">
          <h2>Import de {analyse.nom}</h2>
          <p className="texte-doux">
            {compte('ajout')} nouveau(x) · {compte('modification')} modifié(s) · {compte('identique')} sans changement · {compte('erreur')} en erreur (ignoré(s))
            {analyse.ignorees.length ? ` · colonnes ignorées : ${analyse.ignorees.join(', ')}` : ''}
          </p>
          <div className="liste-ouvrages">
            {analyse.lignes
              .filter((l) => l.action !== 'identique')
              .map((l) => (
                <div key={l.ligne} className="ligne-import-biblio">
                  <div>
                    <Badge ton={l.action === 'ajout' ? 'bronze' : l.action === 'modification' ? 'encre' : 'orange'}>
                      {l.action === 'ajout' ? 'Nouveau' : l.action === 'modification' ? 'Modifié' : 'Erreur'}
                    </Badge>{' '}
                    <span className="texte-doux">ligne {l.ligne}</span> · {l.ouvrage?.designation ?? '—'}
                  </div>
                  {[...l.changements, ...l.erreurs].map((t) => (
                    <div key={t} className={`texte-doux ${l.erreurs.includes(t) ? 'dictee-erreur' : ''}`} style={{ fontSize: 13 }}>
                      {t}
                    </div>
                  ))}
                  {l.action === 'ajout' && (
                    <div className="texte-doux" style={{ fontSize: 13 }}>
                      {l.ouvrage!.categorie} · {prixTexte(l.ouvrage!)}
                      {l.ouvrage!.prixReel ? ` · réel ${euros(l.ouvrage!.prixReel)}` : ''}
                    </div>
                  )}
                </div>
              ))}
            {compte('ajout') + compte('modification') + compte('erreur') === 0 && <p>Le fichier est identique à la bibliothèque : rien à importer.</p>}
          </div>
          <div className="dialogue-actions">
            <button className="bouton bouton-discret" onClick={() => setAnalyse(null)}>
              Annuler
            </button>
            <button className="bouton bouton-principal" onClick={appliquer} disabled={compte('ajout') + compte('modification') === 0}>
              <Check size={20} /> Importer {compte('ajout') + compte('modification')} ouvrage(s)
            </button>
          </div>
        </dialog>
      )}
    </div>
  )
}

/** Coûts horaires HT par métier : servent aux ouvrages décomposés et au détail des lignes de chiffrage. */
function TauxHoraires({ taux }: { taux: Record<string, number> }) {
  const [nouveau, setNouveau] = useState('')
  return (
    <div className="carte rubrique-carte">
      <div className="grille-taux">
        {Object.entries(taux).map(([m, t]) => (
          <label key={m} className="champ">
            <span className="champ-label">
              {m}
              {!(m in TAUX_HORAIRES_DEFAUT) && (
                <button className="lien-prix" style={{ marginLeft: 8 }} onClick={(e) => (e.preventDefault(), void majTauxHoraire(m, null))}>
                  retirer
                </button>
              )}
            </span>
            <input
              key={t}
              className="saisie"
              inputMode="decimal"
              defaultValue={String(t).replace('.', ',')}
              onBlur={(e) => {
                const n = lireNombre(e.target.value)
                if (n !== undefined && n >= 0 && n !== t) void majTauxHoraire(m, n)
              }}
            />
          </label>
        ))}
      </div>
      <div className="rapport-actions" style={{ marginTop: 8 }}>
        <input className="saisie" style={{ flex: 1 }} value={nouveau} onChange={(e) => setNouveau(e.target.value)} placeholder="Autre métier (ex. Vitrier)" />
        <button
          className="bouton bouton-discret"
          disabled={!nouveau.trim() || nouveau.trim() in taux}
          onClick={() => {
            void majTauxHoraire(nouveau.trim(), 45)
            setNouveau('')
          }}
        >
          <Plus size={20} /> Ajouter
        </button>
      </div>
      <p className="texte-doux" style={{ marginBottom: 0 }}>
        € HT de l'heure. Les valeurs de départ sont des repères : remplacez-les par les taux de vos entreprises. Elles servent aux ouvrages décomposés et au détail des lignes de chiffrage.
      </p>
    </div>
  )
}
