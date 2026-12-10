/* ------------------------------------------------------------------
   Document « Chiffrage de la remise en état » d'une sortie
   (proposition de retenue sur le dépôt de garantie).
   Ne mentionne que le locataire SORTANT (jamais le nouveau locataire).
   ------------------------------------------------------------------ */

import { jsPDF } from 'jspdf'
import { autoTable } from 'jspdf-autotable'
import type { Chiffrage, Edl } from '../db/types'
import { formatDate } from '../libelles'
import { CHARTE, rvb } from '../theme/charte'
import { montantsLigne, totaux } from './proposition'
import { t } from '../rapport/rapport'
import { dureeOccupation } from '../db/chiffrage'
import logoSignature from '../rapport/ressources/logo-signature-bleu.png?inline'
import nunitoRegular from '../rapport/ressources/Nunito-Regular.ttf?inline'
import nunitoBold from '../rapport/ressources/Nunito-Bold.ttf?inline'
import nunitoItalic from '../rapport/ressources/Nunito-Italic.ttf?inline'

const BLEU = rvb(CHARTE.bleu)
const OR = rvb(CHARTE.or)
const ENCRE: [number, number, number] = [28, 30, 38]
const GRIS: [number, number, number] = [96, 104, 118]
const M = 15
const L = 210
const H = 297

export const euros = (n: number) => n.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })

export function nomFichierChiffrage(edl: Edl): string {
  const adresse = (edl.bien.adresse || 'bien').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40)
  return `${edl.reference}_Chiffrage_${adresse}.pdf`
}

export async function genererDocumentChiffrage(edl: Edl, c: Chiffrage, dateEntree: string | undefined, sourceEntree: string): Promise<Blob> {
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
  doc.setProperties({ title: t(`${edl.reference} - Chiffrage de la remise en etat`), author: 'Groupe Brenguier', creator: `EDL Brenguier ${__APP_VERSION__}` })
  const police = (taille: number, style: 'normal' | 'bold' | 'italic' = 'normal', couleur = ENCRE, famille: 'Nunito' | 'times' = 'Nunito') => {
    doc.setFont(famille, style)
    doc.setFontSize(taille)
    doc.setTextColor(...couleur)
  }
  const tot = totaux(c.lignes)
  const retenu = c.montantNegocie ?? tot.ttc
  let y = 16

  doc.addImage(logoSignature, 'PNG', M, y - 6, 50, 19.6)
  police(9, 'normal', GRIS)
  doc.text(t(`Réf. ${edl.reference} · Sortie du ${formatDate(edl.dateVisite)}`), L - M, y, { align: 'right' })
  doc.text(t(c.statut === 'valide' && c.valideLe ? `Chiffrage validé le ${formatDate(c.valideLe)}` : 'Proposition de chiffrage'), L - M, y + 5, { align: 'right' })
  y += 24
  police(19, 'bold', BLEU, 'times')
  doc.text(t('Chiffrage de la remise en état'), M, y)
  y += 6
  police(10.5, 'normal', GRIS)
  doc.text(t('Proposition de retenue sur le dépôt de garantie'), M, y)
  y += 3
  doc.setDrawColor(...OR)
  doc.setLineWidth(0.8)
  doc.line(M, y, M + 30, y)
  y += 6

  // Parties et bien
  const b = edl.bien
  const locataires = edl.locataires.map((l) => [l.civilite, l.prenom, l.nom].filter(Boolean).join(' ')).filter(Boolean).join(', ')
  autoTable(doc, {
    startY: y,
    theme: 'plain',
    margin: { left: M, right: M },
    styles: { font: 'Nunito', fontSize: 9.5, cellPadding: { top: 1, bottom: 1, left: 0, right: 2 }, textColor: ENCRE },
    columnStyles: { 0: { cellWidth: 44, textColor: GRIS }, 1: { fontStyle: 'bold' } },
    body: [
      ['Bien', [b.adresse, b.complement, `${b.codePostal} ${b.ville}`, b.lot ? `lot ${b.lot}` : ''].filter(Boolean).join(', ')],
      ['Bailleur', [edl.bailleur.raisonSociale, edl.operateur.nom ? `représenté par ${edl.operateur.nom}` : ''].filter(Boolean).join(', ')],
      ['Locataire sortant', locataires],
      ['Nouvelle adresse', edl.nouvelleAdresseLocataire ?? ''],
      ['Entrée / sortie', `${dateEntree ? formatDate(dateEntree) : '—'} au ${formatDate(edl.dateVisite)}${dureeOccupation(dateEntree, edl.dateVisite) ? ` (${dureeOccupation(dateEntree, edl.dateVisite)})` : ''}`],
      ['Comparaison avec', sourceEntree],
    ]
      .filter(([, v]) => v)
      .map(([k, v]) => [t(k), t(v)]),
  })
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 5

  // Montant
  doc.setFillColor(...rvb(CHARTE.blancCasse))
  doc.setDrawColor(...BLEU)
  doc.setLineWidth(0.4)
  doc.roundedRect(M, y, L - 2 * M, 24, 2, 2, 'FD')
  police(9.5, 'normal', GRIS)
  doc.text(t("Après comparaison entre l'état des lieux d'entrée et de sortie et abattement pour vétusté, montant imputable au locataire :"), M + 4, y + 7, { maxWidth: L - 2 * M - 8 })
  police(17, 'bold', BLEU)
  doc.text(t(`${euros(retenu)} TTC`), M + 4, y + 19)
  if (c.montantNegocie !== undefined && Math.abs(c.montantNegocie - tot.ttc) >= 0.01) {
    police(9, 'italic', GRIS)
    doc.text(t(`Montant convenu (calculé : ${euros(tot.ttc)})${c.motifNegociation ? ` : ${c.motifNegociation}` : ''}`), L - M - 4, y + 19, { align: 'right', maxWidth: 100 })
  }
  y += 30

  // Détail
  const comptees = c.lignes.filter((l) => l.inclus)
  const pieces = [...new Set(comptees.map((l) => l.piece))]
  const corps: (string | { content: string; colSpan?: number; styles?: object })[][] = []
  for (const p of pieces) {
    corps.push([{ content: t(p.toUpperCase()), colSpan: 7, styles: { fontStyle: 'bold', textColor: BLEU, fillColor: [238, 241, 248] } }])
    for (const l of comptees.filter((x) => x.piece === p)) {
      const m = montantsLigne(l)
      corps.push([
        t(l.designation + (l.motif ? `\n${l.motif.replace(/→/g, '>')}` : '') + (l.prixHT === 0 ? '\nMontant à chiffrer sur devis' : '')),
        t(l.quantite.toLocaleString('fr-FR')),
        t(l.unite),
        t(l.prixHT.toLocaleString('fr-FR', { minimumFractionDigits: 2 })),
        `${l.partLocataire} %`,
        t(m.ht.toLocaleString('fr-FR', { minimumFractionDigits: 2 })),
        `${l.tva} %`,
      ])
    }
  }
  if (!comptees.length) corps.push([{ content: t("Aucune dégradation imputable au locataire : l'état du logement à la sortie correspond à celui de l'entrée, à l'usure normale près."), colSpan: 7, styles: { fontStyle: 'italic' } }])
  autoTable(doc, {
    startY: y,
    margin: { left: M, right: M, bottom: 18 },
    head: [['Désignation', 'Qté', 'Unité', 'Prix HT €', 'Part loc.', 'Montant HT €', 'TVA']].map((r) => r.map(t)),
    body: corps,
    styles: { font: 'Nunito', fontSize: 8.5, cellPadding: 1.6, textColor: ENCRE, lineColor: [226, 225, 222], lineWidth: 0.2 },
    headStyles: { fillColor: BLEU, textColor: [255, 255, 255], fontStyle: 'bold' },
    columnStyles: { 1: { halign: 'right', cellWidth: 12 }, 2: { cellWidth: 12 }, 3: { halign: 'right', cellWidth: 18 }, 4: { halign: 'right', cellWidth: 15 }, 5: { halign: 'right', cellWidth: 22 }, 6: { halign: 'right', cellWidth: 12 } },
  })
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 4

  // Totaux
  const lignesTotaux: [string, string][] = [['Total HT', euros(tot.ht)], ...tot.tvas.map((v): [string, string] => [`TVA ${v.taux} % (sur ${euros(v.base)})`, euros(v.tva)]), ['Total TTC', euros(tot.ttc)]]
  if (c.montantNegocie !== undefined && Math.abs(c.montantNegocie - tot.ttc) >= 0.01) lignesTotaux.push(['Montant convenu TTC', euros(c.montantNegocie)])
  autoTable(doc, {
    startY: y,
    margin: { left: L - M - 85, right: M },
    theme: 'plain',
    styles: { font: 'Nunito', fontSize: 9.5, cellPadding: 1.2, textColor: ENCRE },
    columnStyles: { 1: { halign: 'right', fontStyle: 'bold' } },
    body: lignesTotaux.map(([a, v]) => [t(a), t(v)]),
  })
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6
  if (y > H - 40) {
    doc.addPage()
    y = 20
  }
  police(8.5, 'normal', GRIS)
  const mentions = [
    'Imputation selon le décret n° 87-712 du 26 août 1987 (réparations locatives). La vétusté (usure normale) reste à la charge du bailleur : elle est déduite selon la grille du Groupe Brenguier.',
    tot.aChiffrer ? `${tot.aChiffrer} ouvrage(s) restent à chiffrer sur devis : le montant sera complété à réception.` : '',
    c.statut === 'valide' ? '' : 'Proposition établie après l’état des lieux de sortie, sous réserve de validation par le gestionnaire.',
  ].filter(Boolean)
  for (const m of mentions) {
    const l = doc.splitTextToSize(t(m), L - 2 * M) as string[]
    doc.text(l, M, y)
    y += l.length * 3.8 + 1.5
  }

  const n = doc.getNumberOfPages()
  for (let i = 1; i <= n; i++) {
    doc.setPage(i)
    police(7.5, 'normal', GRIS)
    doc.text(t(`Groupe Brenguier · Chiffrage ${edl.reference}`), M, H - 8)
    doc.text(`${i} / ${n}`, L - M, H - 8, { align: 'right' })
  }
  return doc.output('blob')
}
