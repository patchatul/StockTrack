/**
 * Reads the text lines out of a PDF, entirely in the browser.
 * The file is never uploaded or saved; only the extracted lines are kept in memory.
 */
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

export const MAX_BYTES = 10 * 1024 * 1024
export const MAX_PAGES = 60

export class PdfError extends Error {
  constructor(message: string, public code: 'not-pdf' | 'too-big' | 'password' | 'bad-password' | 'no-text' | 'too-many-pages' | 'unreadable') {
    super(message)
  }
}

/** Checks the file really is a PDF (its first bytes), not just named .pdf. */
export async function readPdfBytes(file: File): Promise<Uint8Array> {
  if (file.size > MAX_BYTES) throw new PdfError('That file is over 10 MB.', 'too-big')
  const bytes = new Uint8Array(await file.arrayBuffer())
  const magic = String.fromCharCode(...bytes.slice(0, 5))
  if (magic !== '%PDF-') throw new PdfError('That file is not a PDF.', 'not-pdf')
  return bytes
}

export async function extractLines(bytes: Uint8Array, password?: string): Promise<string[]> {
  const pdfjs = await import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
  // A copy is passed because pdf.js takes ownership of the buffer.
  const task = pdfjs.getDocument({ data: bytes.slice(), password, enableXfa: false })
  let doc
  try {
    doc = await task.promise
  } catch (e) {
    const err = e as { name?: string; code?: number }
    if (err?.name === 'PasswordException') {
      throw err.code === 2 ? new PdfError('That password is not correct.', 'bad-password') : new PdfError('This PDF is password-protected.', 'password')
    }
    throw new PdfError('This PDF could not be read. It may be damaged.', 'unreadable')
  }
  try {
    if (doc.numPages > MAX_PAGES) throw new PdfError(`This PDF has ${doc.numPages} pages. The limit is ${MAX_PAGES}.`, 'too-many-pages')
    const lines: string[] = []
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n)
      const content = await page.getTextContent()
      const items = content.items
        .filter((i): i is typeof i & { str: string; transform: number[] } => 'str' in i && i.str.trim() !== '')
        .map((i) => ({ s: i.str, x: i.transform[4], y: i.transform[5] }))
        .sort((a, b) => b.y - a.y || a.x - b.x)
      let cur: typeof items = []
      const flush = () => {
        if (cur.length) lines.push(cur.sort((a, b) => a.x - b.x).map((i) => i.s.trim()).join(' ').replace(/\s+/g, ' '))
        cur = []
      }
      for (const it of items) {
        if (cur.length && Math.abs(cur[0].y - it.y) > 2.5) flush()
        cur.push(it)
      }
      flush()
      page.cleanup()
    }
    if (!lines.some((l) => /\d/.test(l))) throw new PdfError('No text was found. Scanned statements need OCR, which comes with the backend.', 'no-text')
    return lines
  } finally {
    await task.destroy()
  }
}
