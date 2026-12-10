/* ------------------------------------------------------------------
   Lecture d'un PDF sur la tablette (pdf.js, hors ligne).
   - texte de chaque page avec sa position ;
   - affichage d'une page (écran de validation) ;
   - page sans texte (PDF scanné) : reconnaissance de caractères.
   ------------------------------------------------------------------ */

import * as pdfjs from 'pdfjs-dist'
import urlTravailleur from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { lignesDePage, type LignePdf } from './opera'

pdfjs.GlobalWorkerOptions.workerSrc = urlTravailleur

export type DocumentPdf = PDFDocumentProxy

export async function ouvrirPdf(fichier: Blob): Promise<DocumentPdf> {
  return pdfjs.getDocument({ data: new Uint8Array(await fichier.arrayBuffer()), verbosity: 0 }).promise
}

/** Lignes de texte de chaque page ; les pages sans texte (scannées) sont lues par reconnaissance de caractères. */
export async function lirePages(doc: DocumentPdf, avancement: (fait: number, total: number, ocr: boolean) => void = () => {}): Promise<{ pages: LignePdf[][]; ocr: boolean }> {
  const pages: LignePdf[][] = []
  let ocr = false
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n)
    const tc = await page.getTextContent()
    const morceaux = tc.items.filter((i) => 'str' in i).map((i) => {
      const it = i as { str: string; transform: number[] }
      return { x: it.transform[4], y: it.transform[5], texte: it.str }
    })
    const lettres = morceaux.reduce((s, m) => s + (m.texte.match(/\p{L}/gu)?.length ?? 0), 0)
    if (lettres < 30) {
      ocr = true
      avancement(n - 1, doc.numPages, true)
      pages.push(await lireParOcr(doc, n))
    } else pages.push(lignesDePage(n, morceaux))
    avancement(n, doc.numPages, ocr)
  }
  return { pages, ocr }
}

/** Dessine une page dans un canevas, à la largeur voulue. */
export async function rendrePage(doc: DocumentPdf, n: number, canevas: HTMLCanvasElement, largeur: number): Promise<void> {
  const page = await doc.getPage(n)
  const base = page.getViewport({ scale: 1 })
  const dpr = window.devicePixelRatio || 1
  const vue = page.getViewport({ scale: (largeur / base.width) * dpr })
  canevas.width = vue.width
  canevas.height = vue.height
  canevas.style.width = `${largeur}px`
  canevas.style.height = `${vue.height / dpr}px`
  await page.render({ canvas: canevas, canvasContext: canevas.getContext('2d')!, viewport: vue }).promise
}

/** Reconnaissance de caractères d'une page scannée (moteur déjà présent dans l'application). */
async function lireParOcr(doc: DocumentPdf, n: number): Promise<LignePdf[]> {
  const page = await doc.getPage(n)
  const vue = page.getViewport({ scale: 2.2 })
  const c = document.createElement('canvas')
  c.width = vue.width
  c.height = vue.height
  await page.render({ canvas: c, canvasContext: c.getContext('2d')!, viewport: vue }).promise
  const { createWorker } = await import('tesseract.js')
  const base = `${import.meta.env.BASE_URL}ocr`
  const w = await createWorker('eng', 1, { workerPath: `${base}/worker.min.js`, corePath: base, langPath: `${base}/lang` })
  try {
    const r = await w.recognize(c, {}, { blocks: true })
    const morceaux: { x: number; y: number; texte: string }[] = []
    for (const b of r.data.blocks ?? [])
      for (const p of b.paragraphs)
        for (const l of p.lines) for (const m of l.words) morceaux.push({ x: m.bbox.x0 / 2.2, y: (vue.height - m.bbox.y1) / 2.2, texte: m.text })
    return lignesDePage(n, morceaux)
  } finally {
    await w.terminate()
    c.width = c.height = 0
  }
}
