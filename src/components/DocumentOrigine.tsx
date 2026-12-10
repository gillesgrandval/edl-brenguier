import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Download, ExternalLink, FileText } from 'lucide-react'
import { db } from '../db/base'
import type { Edl } from '../db/types'
import { formatDate } from '../libelles'

/** État des lieux historique : le PDF d'origine, conservé sur l'appareil. */
export default function DocumentOrigine({ edl }: { edl: Edl }) {
  const d = useLiveQuery(async () => (edl.historique ? ((await db.documents.get(edl.historique.documentId)) ?? null) : null), [edl.historique?.documentId])
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    if (!d) return
    const u = URL.createObjectURL(d.fichier)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [d])
  if (!edl.historique) return null
  return (
    <div className="carte rapport">
      <div className="rapport-entete">
        <FileText size={26} />
        <div>
          <strong>PDF d'origine</strong>
          <span className="texte-doux">
            {edl.historique.fichier} · {edl.historique.source}
            {edl.historique.mission ? ` · mission ${edl.historique.mission}` : ''} · importé le {formatDate(edl.historique.importeLe)}
            {d ? ` · ${(d.taille / 1024 / 1024).toFixed(1).replace('.', ',')} Mo` : ''}
          </span>
        </div>
      </div>
      {d === null && <p className="texte-erreur">Le PDF d'origine n'est plus sur cet appareil.</p>}
      {url && d && (
        <div className="rapport-actions">
          <a className="bouton bouton-accent" href={url} target="_blank" rel="noopener">
            <ExternalLink size={20} /> Ouvrir
          </a>
          <a className="bouton bouton-discret" href={url} download={d.nom}>
            <Download size={20} /> Enregistrer
          </a>
        </div>
      )}
    </div>
  )
}
