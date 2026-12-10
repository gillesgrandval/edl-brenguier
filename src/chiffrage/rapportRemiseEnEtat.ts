/* ------------------------------------------------------------------
   Rapport de remise en état (PDF), distinct de l'état des lieux.
   Pour chaque intervention : comparaison entrée / sortie, photos,
   quantités, prix unitaire, fournitures, main-d'œuvre, frais, coût brut,
   abattement, part imputable (vérifiée ou non), et la facture réelle
   quand il y en a une — toujours présentée à part de l'estimation.
   ------------------------------------------------------------------ */

import { jsPDF } from 'jspdf'
import { autoTable } from 'jspdf-autotable'
import { db } from '../db/base'
import type { Chiffrage, Edl, Photo } from '../db/types'
import { formatDate } from '../libelles'
import { CHARTE, rvb } from '../theme/charte'
import { t, versJpeg } from '../rapport/rapport'
import { dureeOccupation } from '../db/chiffrage'
import type { LigneRapport, SyntheseRapport } from './remiseEnEtat'
import logoSignature from '../rapport/ressources/logo-signature-bleu.png?inline'
import nunitoRegular from '../rapport/ressources/Nunito-Regular.ttf?inline'
import nunitoBold from '../rapport/ressources/Nunito-Bold.ttf?inline'
import nunitoItalic from '../rapport/ressources/Nunito-Italic.ttf?inline'

const BLEU = rvb(CHARTE.bleu)
const OR = rvb(CHARTE.or)
const ENCRE: [number, number, number] = [28, 30, 38]
const GRIS: [number, number, number] = [96, 104, 118]
const VERT: [number, number, number] = [46, 125, 80]
const ORANGE: [number, number, number] = [176, 96, 20]
const M = 15
const L = 210
const H = 297
const BAS = 18

const euros = (n: number) => n.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })
const nb = (n: number) => n.toLocaleString('fr-FR', { maximumFractionDigits: 2 })
const finY = (doc: jsPDF) => (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY

export async function genererRapportRemiseEnEtat(
  edl: Edl,
  c: Chiffrage,
  lignes: LigneRapport[],
  s: SyntheseRapport,
  dateEntree: string | undefined,
  sourceEntree: string,
  avancement: (fait: number, total: number) => void = () => {},
): Promise<Blob> {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true })
  const brut = (d: string) => d.slice(d.indexOf(',') + 1)
  for (const [f, d, style] of [
    ['Nunito-Regular.ttf', nunitoRegular, 'normal'],
    ['Nunito-Bold.ttf', nunitoBold, 'bold'],
    ['Nunito-Italic.ttf', nunitoItalic, 'italic'],
  ] as const) {
    doc.addFileToVFS(f, brut(d))
    doc.addFont(f, 'Nunito', style)
  }
  doc.setProperties({ title: t(`${edl.reference} - Rapport de remise en etat`), author: 'Groupe Brenguier', creator: `EDL Brenguier ${__APP_VERSION__}` })
  const police = (taille: number, style: 'normal' | 'bold' | 'italic' = 'normal', couleur = ENCRE, famille: 'Nunito' | 'times' = 'Nunito') => {
    doc.setFont(famille, style)
    doc.setFontSize(taille)
    doc.setTextColor(...couleur)
  }
  const place = (y: number, besoin: number) => {
    if (y + besoin <= H - BAS) return y
    doc.addPage()
    return 18
  }
  let y = 16

  // --- En-tête ---
  doc.addImage(logoSignature, 'PNG', M, y - 6, 50, 19.6)
  police(9, 'normal', GRIS)
  doc.text(t(`Réf. ${edl.reference} · Sortie du ${formatDate(edl.dateVisite)}`), L - M, y, { align: 'right' })
  doc.text(t(`Établi le ${formatDate(new Date().toISOString())}`), L - M, y + 5, { align: 'right' })
  y += 24
  police(19, 'bold', BLEU, 'times')
  doc.text(t('Rapport de remise en état'), M, y)
  y += 6
  police(10.5, 'normal', GRIS)
  doc.text(t("Estimation des réparations après l'état des lieux de sortie — document distinct de l'état des lieux"), M, y)
  y += 3
  doc.setDrawColor(...OR)
  doc.setLineWidth(0.8)
  doc.line(M, y, M + 30, y)
  y += 6

  const b = edl.bien
  autoTable(doc, {
    startY: y,
    theme: 'plain',
    margin: { left: M, right: M },
    styles: { font: 'Nunito', fontSize: 9.5, cellPadding: { top: 1, bottom: 1, left: 0, right: 2 }, textColor: ENCRE },
    columnStyles: { 0: { cellWidth: 44, textColor: GRIS }, 1: { fontStyle: 'bold' } },
    body: [
      ['Bien', [b.adresse, b.complement, `${b.codePostal} ${b.ville}`, b.lot ? `lot ${b.lot}` : ''].filter(Boolean).join(', ')],
      ['Bailleur', [edl.bailleur.raisonSociale, edl.operateur.nom ? `représenté par ${edl.operateur.nom}` : ''].filter(Boolean).join(', ')],
      ['Locataire sortant', edl.locataires.map((l) => [l.civilite, l.prenom, l.nom].filter(Boolean).join(' ')).filter(Boolean).join(', ')],
      ['Entrée / sortie', `${dateEntree ? formatDate(dateEntree) : '—'} au ${formatDate(edl.dateVisite)}${dureeOccupation(dateEntree, edl.dateVisite) ? ` (${dureeOccupation(dateEntree, edl.dateVisite)})` : ''}`],
      ['État initial', sourceEntree],
    ]
      .filter(([, v]) => v)
      .map(([k, v]) => [t(k), t(v)]),
  })
  y = finY(doc) + 5

  // --- Synthèse : estimation, puis dépenses facturées (séparées) ---
  const statut = s.valide ? `Validé${c.valideLe ? ` le ${formatDate(c.valideLe)}` : ''}` : `À valider — ${s.nonVerifiees} part(s) du locataire non encore vérifiée(s)`
  autoTable(doc, {
    startY: y,
    margin: { left: M, right: M },
    theme: 'grid',
    styles: { font: 'Nunito', fontSize: 9.5, cellPadding: 1.8, textColor: ENCRE, lineColor: [226, 225, 222], lineWidth: 0.2 },
    headStyles: { fillColor: BLEU, textColor: [255, 255, 255], fontStyle: 'bold' },
    columnStyles: { 1: { halign: 'right', cellWidth: 34 }, 2: { halign: 'right', cellWidth: 34 } },
    head: [[t('Estimation des réparations'), 'HT', 'TTC']],
    body: [
      [t('1. Coût brut estimé des réparations'), t(euros(s.brutHT)), t(euros(s.brutTTC))],
      [t('2. Abattement (vétusté, usure normale)'), t(`− ${euros(s.abattementHT)}`), t(`− ${euros(Math.round((s.brutTTC - s.imputableTTC) * 100) / 100)}`)],
      [
        { content: t('3. Montant potentiellement imputable au locataire'), styles: { fontStyle: 'bold' } },
        { content: t(euros(s.imputableHT)), styles: { fontStyle: 'bold' } },
        { content: t(euros(s.imputableTTC)), styles: { fontStyle: 'bold' } },
      ],
      ...(s.convenuTTC !== undefined ? [[t(`Montant convenu${c.motifNegociation ? ` (${c.motifNegociation})` : ''}`), '', t(euros(s.convenuTTC))]] : []),
      [{ content: t(statut), colSpan: 3, styles: { fontStyle: 'italic', textColor: s.valide ? VERT : ORANGE } }],
    ],
  })
  y = finY(doc) + 3
  autoTable(doc, {
    startY: y,
    margin: { left: M, right: M },
    theme: 'grid',
    styles: { font: 'Nunito', fontSize: 9.5, cellPadding: 1.8, textColor: ENCRE, lineColor: [226, 225, 222], lineWidth: 0.2 },
    headStyles: { fillColor: [238, 241, 248], textColor: BLEU, fontStyle: 'bold' },
    columnStyles: { 1: { halign: 'right', cellWidth: 34 }, 2: { halign: 'right', cellWidth: 34 } },
    head: [[t('Dépenses réellement facturées'), 'HT', 'TTC']],
    body: s.factures
      ? [
          [t(`${s.factures} intervention(s) facturée(s)`), t(euros(s.factureHT)), t(euros(s.factureTTC))],
          [t('Pour comparaison : coût brut estimé de ces mêmes interventions'), t(euros(s.estimeFactureHT)), ''],
        ]
      : [[{ content: t('Aucune facture saisie à ce jour : tous les montants de ce rapport sont des estimations.'), colSpan: 3, styles: { fontStyle: 'italic', textColor: GRIS } }]],
  })
  y = finY(doc) + 7

  // --- Détail par pièce ---
  const photos = new Map<string, Photo>()
  const ids = [...new Set(lignes.flatMap((r) => [...r.photosSortie.slice(0, 3), ...r.photosEntree.slice(0, 1)]))]
  for (const p of await db.photos.bulkGet(ids)) if (p) photos.set(p.id, p)

  let piece = ''
  let fait = 0
  for (const r of lignes) {
    avancement(++fait, lignes.length)
    if (r.piece !== piece) {
      piece = r.piece
      y = place(y, 30)
      police(12.5, 'bold', BLEU, 'times')
      doc.text(t(piece), M, y)
      doc.setDrawColor(...OR)
      doc.setLineWidth(0.5)
      doc.line(M, y + 1.5, M + 18, y + 1.5)
      y += 6
    }
    y = place(y, 34)
    const l = r.ligne
    const comparaison = r.element
      ? `${r.element} — entrée : ${r.etatEntree ?? 'non renseigné'}${r.constatEntree ? ` (${r.constatEntree})` : ''} ; sortie : ${r.etatSortie ?? '—'}${r.constatSortie ? ` (${r.constatSortie})` : ''}`
      : ''
    const verifie = l.partVerifiee ? 'Part vérifiée' : 'Part à vérifier'
    autoTable(doc, {
      startY: y,
      margin: { left: M, right: M, bottom: BAS },
      theme: 'grid',
      styles: { font: 'Nunito', fontSize: 8.3, cellPadding: 1.4, textColor: ENCRE, lineColor: [226, 225, 222], lineWidth: 0.2, halign: 'right' },
      headStyles: { fillColor: [244, 243, 242], textColor: GRIS, fontStyle: 'bold', fontSize: 7.5 },
      head: [
        [
          {
            content: t(l.designation),
            colSpan: 8,
            styles: { halign: 'left', fontSize: 9.3, textColor: ENCRE, fillColor: [238, 241, 248] },
          },
        ],
        ...(comparaison || l.motif
          ? [
              [
                {
                  content: t([comparaison, l.motif && (!comparaison || l.origine === 'manuel') ? `Constat : ${l.motif.replace(/→/g, '>')}` : ''].filter(Boolean).join('\n')),
                  colSpan: 8,
                  styles: { halign: 'left' as const, fontStyle: 'normal' as const, textColor: GRIS, fillColor: [255, 255, 255] as [number, number, number] },
                },
              ],
            ]
          : []),
        ['Quantité', 'Prix unit. HT', 'Fournitures', "Main-d'œuvre", 'Frais', 'Coût brut HT', 'Abattement', 'Imputable HT'].map((x) => t(x)),
      ],
      body: [
        [
          t(`${nb(l.quantite)} ${l.unite}`),
          t(l.prixHT ? euros(l.prixHT) : 'sur devis'),
          t(r.fournituresHT !== undefined ? euros(r.fournituresHT) : '—'),
          t(r.mainOeuvreHT !== undefined ? `${euros(r.mainOeuvreHT)}\n${nb(r.heures!)} h × ${euros(l.detail!.tauxHoraire)}` : '—'),
          t(r.fraisHT ? euros(r.fraisHT) : '—'),
          t(euros(r.brutHT)),
          t(`${100 - l.partLocataire} % : − ${euros(r.abattementHT)}`),
          { content: t(euros(r.imputableHT)), styles: { fontStyle: 'bold' } },
        ],
        [
          {
            content: t(
              [
                l.facture
                  ? `FACTURÉ : ${euros(l.facture.montantHT)} HT${l.facture.entreprise ? ` — ${l.facture.entreprise}` : ''}${l.facture.numero ? `, facture n° ${l.facture.numero}` : ''}${l.facture.date ? ` du ${formatDate(l.facture.date)}` : ''}`
                  : 'Estimation (non facturée)',
                l.detail?.autresFraisMotif ? `Frais : ${l.detail.autresFraisMotif}` : '',
                l.quantiteEstimee ? 'Quantité estimée' : '',
              ]
                .filter(Boolean)
                .join(' · '),
            ),
            colSpan: 6,
            styles: { halign: 'left', fontStyle: l.facture ? 'bold' : 'italic', textColor: l.facture ? VERT : GRIS },
          },
          {
            content: t(`${verifie} · TVA ${String(l.tva).replace('.', ',')} %`),
            colSpan: 2,
            styles: { halign: 'right', textColor: l.partVerifiee ? VERT : ORANGE, fontStyle: 'bold' },
          },
        ],
      ],
      columnStyles: { 0: { cellWidth: 18 }, 1: { cellWidth: 20 }, 2: { cellWidth: 20 }, 3: { cellWidth: 30 }, 4: { cellWidth: 16 }, 5: { cellWidth: 22 }, 6: { cellWidth: 29 } },
    })
    y = finY(doc) + 2

    // Photos : sortie (jusqu'à 3), entrée (1) pour comparaison.
    const vignettes = [...r.photosSortie.slice(0, 3).map((id) => ({ id, quand: 'Sortie' })), ...r.photosEntree.slice(0, 1).map((id) => ({ id, quand: 'Entrée' }))].filter((v) => photos.has(v.id))
    if (vignettes.length) {
      const hv = 34
      y = place(y, hv + 6)
      const lv = (L - 2 * M - 3 * 4) / 4
      for (const [i, v] of vignettes.entries()) {
        const x = M + i * (lv + 4)
        doc.setFillColor(244, 243, 242)
        doc.rect(x, y, lv, hv, 'F')
        try {
          const img = await versJpeg(photos.get(v.id)!.image, 700)
          const k = Math.min(lv / img.l, hv / img.h)
          doc.addImage(img.data, 'JPEG', x + (lv - img.l * k) / 2, y + (hv - img.h * k) / 2, img.l * k, img.h * k)
        } catch {
          police(7.5, 'normal', GRIS)
          doc.text('Image illisible', x + lv / 2, y + hv / 2, { align: 'center' })
        }
        police(7.5, 'bold', v.quand === 'Sortie' ? BLEU : GRIS)
        doc.text(t(`${v.quand} · photo ${photos.get(v.id)!.numero}`), x, y + hv + 3.5)
      }
      y += hv + 7
    } else y += 3
  }
  if (!lignes.length) {
    police(10, 'italic', GRIS)
    doc.text(t("Aucune réparation retenue : l'état du logement à la sortie correspond à celui de l'entrée, à l'usure normale près."), M, y, { maxWidth: L - 2 * M })
    y += 10
  }

  // --- Mentions ---
  y = place(y, 40)
  police(8.5, 'normal', GRIS)
  const mentions = [
    "Ce rapport est distinct de l'état des lieux. Les montants « estimés » sont calculés d'après la bibliothèque de prix du Groupe Brenguier (prix de référence ou prix réels constatés) ; les montants « facturés » proviennent des factures des entreprises et sont présentés à part.",
    "Le coût brut n'est jamais réputé entièrement récupérable : l'abattement tient compte de l'état à l'entrée, de l'usure normale et de la vétusté (grille du Groupe Brenguier). Réparations locatives : décret n° 87-712 du 26 août 1987.",
    s.valide ? '' : 'Le montant imputable reste soumis à la validation du gestionnaire : il ne constitue pas une retenue définitive.',
    s.aChiffrer ? `${s.aChiffrer} intervention(s) restent à chiffrer sur devis.` : '',
  ].filter(Boolean)
  for (const m of mentions) {
    const l = doc.splitTextToSize(t(m), L - 2 * M) as string[]
    y = place(y, l.length * 3.8 + 2)
    doc.text(l, M, y)
    y += l.length * 3.8 + 1.5
  }

  const n = doc.getNumberOfPages()
  for (let i = 1; i <= n; i++) {
    doc.setPage(i)
    police(7.5, 'normal', GRIS)
    doc.text(t(`Groupe Brenguier · Rapport de remise en état ${edl.reference}`), M, H - 8)
    doc.text(`${i} / ${n}`, L - M, H - 8, { align: 'right' })
  }
  return doc.output('blob')
}
