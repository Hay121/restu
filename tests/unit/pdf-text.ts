import { decodePDFRawStream, PDFArray, PDFDocument, PDFRawStream, StandardFonts } from "pdf-lib";

// Semua teks yang tertulis di sebuah PDF beserta letaknya, supaya isinya bisa diperiksa tanpa membuka gambarnya.
export async function readPdf(content: Uint8Array) {
  const doc = await PDFDocument.load(content);
  const [page] = doc.getPages();
  const contents = page?.node.Contents();
  if (!page || !contents) throw new Error("PDF-nya kosong.");
  const streams = contents instanceof PDFArray ? contents.asArray().map((ref) => doc.context.lookup(ref)) : [contents];
  const drawing = streams.map((stream) => (stream instanceof PDFRawStream ? Buffer.from(decodePDFRawStream(stream).decode()).toString("latin1") : "")).join("\n");

  const fonts = { regular: await doc.embedFont(StandardFonts.Helvetica), bold: await doc.embedFont(StandardFonts.HelveticaBold) };
  const decoder = new TextDecoder("windows-1252");
  const [, moveX = 0, moveY = 0] = (drawing.match(/1 0 0 1 (\S+) (\S+) cm/) ?? []).map(Number); // Seluruh isinya digeser sekaligus.
  const texts = [...drawing.matchAll(/\/Helvetica(-Bold)?-\d+ (\S+) Tf[^<]*? (\S+) (\S+) Tm\s+<([0-9A-F]*)> Tj/g)].map(([, bold, size, x, y, hex = ""]) => {
    const text = decoder.decode(Buffer.from(hex, "hex"));
    const start = Number(x) + moveX;
    return { text, x: start, y: Number(y) + moveY, end: start + fonts[bold ? "bold" : "regular"].widthOfTextAtSize(text, Number(size)) };
  });
  return { texts, lines: texts.map(({ text }) => text), pages: doc.getPageCount(), size: page.getSize(), title: doc.getTitle() };
}
