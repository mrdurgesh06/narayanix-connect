import type { jsPDF } from "jspdf";

import {
  calcDuration, durationAdjective, formatDate, verifyUrl,
  type AdminCertificate, type Branding,
} from "../api/certificates";
import { loadAssetForPdf, loadFallbackLogo, type PdfImage } from "./pdfImages";

/*
 * Certificate PDF: A4 landscape, drawn with vector text and the real images (logo, project logo, watermark, signature,
 * seal, QR code) using the same geometry as the on-screen design in components/CertificateView + certificate.css.
 * All sizes below are millimetres, so the PDF prints at 100% on A4 with no scaling.
 *
 * Fonts: PDFs use the standard Times / Helvetica faces (Georgia / Arial in the CSS), so lines may wrap a little
 * differently from the browser. Names / colleges with characters outside Latin-1 are drawn as images so they stay correct.
 */

const PAGE_W = 297;
const PAGE_H = 210;
const NAVY = "#0b2a5b";
const ACCENT = "#1d4ea3";
const GOLD = "#b8892b";
const INK = "#222222";
const GREY = "#666677";
const SOFT = "#555566";
const PT = 72 / 25.4;

// Line-height "normal" and baseline offsets (em) of the web fonts the CSS asks for.
const SERIF = { asc: 0.917, desc: 0.219 }; // Georgia
const SANS = { asc: 0.905, desc: 0.212, gap: 0.033 }; // Arial
const serifNormal = SERIF.asc + SERIF.desc;
const sansNormal = SANS.asc + SANS.desc + SANS.gap;

type Img = PdfImage | null;
export type CertificateAssetsForPdf = { company: Img; project: Img; signature: Img; seal: Img };

export type PdfOptions = {
  branding: Branding;
  /** Contact e-mail printed in the footer line (the website's contact e-mail). */
  email: string;
};

/** Loads (and caches) every image one certificate needs. Missing images are simply not drawn. */
export async function loadCertificateAssets(cert: AdminCertificate): Promise<CertificateAssetsForPdf> {
  const projectKey = cert.projectLogoUrl && /^project\//.test(cert.projectLogoUrl) ? cert.projectLogoUrl : null;
  const [company, project, signature, seal] = await Promise.all([
    cert.companyLogo ? loadAssetForPdf("company", cert.companyLogo) : Promise.resolve(null),
    projectKey ? loadAssetForPdf("project", projectKey) : Promise.resolve(null),
    cert.signature ? loadAssetForPdf("signature", cert.signature) : Promise.resolve(null),
    cert.companySeal ? loadAssetForPdf("seal", cert.companySeal) : Promise.resolve(null),
  ]);
  return { company: company ?? (await loadFallbackLogo()), project, signature, seal };
}

/* ------------------------------ text helpers ------------------------------ */

// Characters the standard PDF fonts (WinAnsi) can draw.
const NOT_WINANSI = /[^ -~\u00A0-\u00FF‘’“”–—•…€]/;
const stripUnsupported = (t: string) => t.normalize("NFC").replace(new RegExp(NOT_WINANSI.source, "g"), "");

type Font = "times" | "helvetica";
type Style = "normal" | "bold" | "italic";

function setText(doc: jsPDF, font: Font, style: Style, sizeMm: number, color: string) {
  doc.setFont(font, style);
  doc.setFontSize(sizeMm * PT);
  doc.setTextColor(color);
}

/** Width of a text as it is really drawn. jsPDF measures with kerning pairs but writes the text without them, so the sum of single glyphs is the true width. */
function textW(doc: jsPDF, text: string) {
  let w = 0;
  for (const ch of text) w += doc.getTextWidth(ch);
  return w;
}

/** Centred text using the true width (see textW). */
function ctext(doc: jsPDF, text: string, cx: number, y: number) {
  doc.text(text, cx - textW(doc, text) / 2, y);
}

/** CSS letter-spacing: every character is followed by `spacing` (so centred text is shifted by half of it, as in the browser). */
function spacedWidth(doc: jsPDF, text: string, spacing: number) {
  let w = 0;
  for (const ch of text) w += doc.getTextWidth(ch) + spacing;
  return w;
}

function drawSpaced(doc: jsPDF, text: string, cx: number, baseline: number, spacing: number) {
  let x = cx - spacedWidth(doc, text, spacing) / 2;
  for (const ch of text) {
    doc.text(ch, x, baseline);
    x += doc.getTextWidth(ch) + spacing;
  }
}

type Seg = { t: string; bold?: boolean };
type Word = { t: string; bold: boolean; w: number; space: boolean };

/** Greedy word wrap of text that mixes normal and bold runs (the certificate body paragraphs). */
function wrapRich(doc: jsPDF, segs: Seg[], maxW: number, sizeMm: number): { words: Word[]; w: number }[] {
  const tokens: Word[] = [];
  for (const seg of segs) {
    setText(doc, "times", seg.bold ? "bold" : "normal", sizeMm, INK);
    for (const part of stripUnsupported(seg.t).split(/(\s+)/)) {
      if (!part) continue;
      const space = /^\s+$/.test(part);
      tokens.push({ t: space ? " " : part, bold: Boolean(seg.bold), space, w: textW(doc, space ? " " : part) });
    }
  }
  const lines: { words: Word[]; w: number }[] = [];
  let cur: Word[] = [];
  let w = 0;
  const flush = () => {
    while (cur.length && cur[cur.length - 1].space) w -= cur.pop()!.w;
    while (cur.length && cur[0].space) w -= cur.shift()!.w;
    if (cur.length) lines.push({ words: cur, w });
    cur = [];
    w = 0;
  };
  for (const tk of tokens) {
    if (!tk.space && w + tk.w > maxW && cur.length) flush();
    if (tk.space && cur.length === 0) continue;
    cur.push(tk);
    w += tk.w;
  }
  flush();
  return lines;
}

/** Draws a text as a picture (names with characters the PDF fonts cannot show). Returns the width in mm. */
function rasterText(text: string, sizeMm: number, weight: "bold" | "600", color: string, family: string) {
  const px = 11.8; // ~300 dpi
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;
  const font = `${weight} ${sizeMm * px}px ${family}`;
  ctx.font = font;
  const wMm = ctx.measureText(text).width / px;
  canvas.width = Math.max(1, Math.ceil(wMm * px) + 4);
  canvas.height = Math.ceil(sizeMm * 1.4 * px);
  const c2 = canvas.getContext("2d")!;
  c2.font = font;
  c2.fillStyle = color;
  c2.textBaseline = "alphabetic";
  c2.fillText(text, 2, sizeMm * 1.05 * px);
  return { data: canvas.toDataURL("image/png"), wMm, hMm: canvas.height / px, ascentMm: sizeMm * 1.05 };
}

/* ------------------------------ images ------------------------------ */

function drawContained(doc: jsPDF, img: PdfImage, x: number, y: number, boxW: number, boxH: number, opts: { alignBottom?: boolean } = {}) {
  const s = Math.min(boxW / img.width, boxH / img.height);
  const w = img.width * s;
  const h = img.height * s;
  const px = x + (boxW - w) / 2;
  const py = opts.alignBottom ? y + boxH - h : y + (boxH - h) / 2;
  doc.addImage(img.data, img.format, px, py, w, h, undefined, "FAST");
}

type GStateDoc = jsPDF & { GState: new (o: { opacity: number }) => unknown; setGState: (s: unknown) => void };

function withOpacity(doc: jsPDF, opacity: number, draw: () => void) {
  const d = doc as GStateDoc;
  doc.saveGraphicsState();
  d.setGState(new d.GState({ opacity, "stroke-opacity": opacity } as never));
  draw();
  doc.restoreGraphicsState();
}

/* ------------------------------ the certificate ------------------------------ */

export async function drawCertificate(
  doc: jsPDF, cert: AdminCertificate, images: CertificateAssetsForPdf, opts: PdfOptions
) {
  const { branding } = opts;
  const org = branding.organizationName;
  const isTraining = cert.programType === "Training";
  const programWord = isTraining ? "Training" : "Internship";
  const duration = (cert.duration && cert.duration.trim()) || calcDuration(cert.startDate, cert.endDate);
  const durationAdj = duration ? durationAdjective(duration) : "";
  const CX = PAGE_W / 2;

  // Borders (CSS borders are drawn inside their box).
  doc.setDrawColor(NAVY);
  doc.setLineWidth(1.4);
  doc.rect(6 + 0.7, 6 + 0.7, PAGE_W - 12 - 1.4, PAGE_H - 12 - 1.4, "S");
  doc.setDrawColor(GOLD);
  doc.setLineWidth(0.35);
  doc.rect(9.2 + 0.175, 9.2 + 0.175, PAGE_W - 18.4 - 0.35, PAGE_H - 18.4 - 0.35, "S");

  // Dotted background + two faint lines.
  withOpacity(doc, 0.13, () => {
    doc.setFillColor(NAVY);
    for (let y = 1; y < PAGE_H; y += 12) for (let x = 1; x < PAGE_W; x += 12) doc.circle(x, y, 0.45, "F");
  });
  withOpacity(doc, 0.12, () => {
    doc.setDrawColor(NAVY);
    doc.setLineWidth(0.3);
    doc.lines([[70, -40], [50, 20], [70, -50], [107, 40]], 0, 170, [1, 1], "S", false);
    doc.lines([[-57, 30], [-40, -20], [-50, 30]], 297, 20, [1, 1], "S", false);
  });

  // Watermark.
  const wmImage = branding.watermarkMode === "none" ? null : branding.watermarkMode === "company" ? images.company : images.project ?? images.company;
  if (wmImage) {
    const w = 150;
    const h = (w * wmImage.height) / wmImage.width;
    withOpacity(doc, 0.07, () => doc.addImage(wmImage.data, wmImage.format, CX - w / 2, 0.56 * PAGE_H - h / 2, w, h, undefined, "FAST"));
  }

  /* ---- header (content box x 20..277, y 17..51) ---- */
  const contentL = 20;
  const contentR = 277;
  const headerMid = 17 + 34 / 2;

  let logoBoxW = 0;
  if (images.company) {
    const aspect = images.company.width / images.company.height;
    logoBoxW = Math.min(33 * aspect, 52);
    drawContained(doc, images.company, contentL, headerMid - 33 / 2, logoBoxW, 33);
  }

  const projX = contentR - 52;
  if (images.project) {
    const aspect = images.project.width / images.project.height;
    const boxH = Math.min(46 / aspect, 26);
    const labelH = 2.4 * sansNormal;
    const blockH = labelH + 1 + boxH;
    const top = headerMid - blockH / 2;
    setText(doc, "helvetica", "normal", 2.4, GREY);
    drawSpaced(doc, "PROJECT", projX + 26, top + 2.4 * (SANS.gap / 2 + SANS.asc), 0.8);
    drawContained(doc, images.project, projX + 3, top + labelH + 1, 46, boxH);
  }

  const hcL = contentL + logoBoxW;
  const hcR = projX;
  const hcW = hcR - hcL;
  const hcX = (hcL + hcR) / 2;

  const title = `CERTIFICATE OF ${programWord.toUpperCase()} COMPLETION`;
  setText(doc, "times", "bold", 8.2, NAVY);
  const titleLines: string[] = [];
  {
    let line = "";
    for (const word of title.split(" ")) {
      const test = line ? `${line} ${word}` : word;
      if (line && spacedWidth(doc, test, 0.5) > hcW) {
        titleLines.push(line);
        line = word;
      } else line = test;
    }
    if (line) titleLines.push(line);
  }
  const coH = 3.4 * sansNormal;
  const h1LineH = 8.2 * serifNormal;
  const subH = 3.2 * sansNormal;
  const hcH = coH + 2 + titleLines.length * h1LineH + 1.2 + subH;
  let ty = headerMid - hcH / 2;

  setText(doc, "helvetica", "bold", 3.4, NAVY);
  drawSpaced(doc, stripUnsupported(org.toUpperCase()), hcX, ty + 3.4 * (SANS.gap / 2 + SANS.asc), 0.9);
  ty += coH + 2;
  setText(doc, "times", "bold", 8.2, NAVY);
  for (const line of titleLines) {
    drawSpaced(doc, line, hcX, ty + 8.2 * SERIF.asc, 0.5);
    ty += h1LineH;
  }
  ty += 1.2;
  const sub = `${durationAdj ? `${durationAdj.replace(/^./, (c) => c.toUpperCase())} ` : ""}${isTraining ? "Training Program" : "Technical Internship"}`.toUpperCase();
  setText(doc, "helvetica", "normal", 3.2, GOLD);
  drawSpaced(doc, sub, hcX, ty + 3.2 * (SANS.gap / 2 + SANS.asc), 0.8);

  /* ---- main text ---- */
  let y = 17 + 34 + 2;

  setText(doc, "times", "italic", 4.2, SOFT);
  ctext(doc, "This is to certify that", CX, y + 4.2 * SERIF.asc);
  y += 4.2 * serifNormal;

  const nameSize = cert.studentName.length > 38 ? 8.5 : cert.studentName.length > 26 ? 11 : 14;
  const nameTop = y + 1.5;
  const nameBaseline = nameTop + ((1.2 - serifNormal) / 2) * nameSize + SERIF.asc * nameSize;
  let nameW: number;
  if (NOT_WINANSI.test(cert.studentName)) {
    const r = rasterText(cert.studentName, nameSize, "bold", NAVY, 'Georgia, "Times New Roman", "Noto Sans", "Noto Sans Devanagari", sans-serif');
    nameW = r.wMm;
    doc.addImage(r.data, "PNG", CX - r.wMm / 2 - 2 / 11.8, nameBaseline - r.ascentMm, r.wMm + 4 / 11.8, r.hMm, undefined, "FAST");
  } else {
    setText(doc, "times", "bold", nameSize, NAVY);
    nameW = textW(doc, cert.studentName);
    ctext(doc, cert.studentName, CX, nameBaseline);
  }
  const underW = Math.min(nameW + 24, 235);
  doc.setDrawColor(GOLD);
  doc.setLineWidth(0.35);
  const underY = nameTop + nameSize * 1.2 + 1 + 0.175;
  doc.line(CX - underW / 2, underY, CX + underW / 2, underY);
  y = nameTop + nameSize * 1.2 + 1 + 0.35 + 1.5;

  if (NOT_WINANSI.test(cert.college)) {
    const r = rasterText(cert.college, 4.6, "600", ACCENT, "Arial, Helvetica, 'Noto Sans', sans-serif");
    doc.addImage(r.data, "PNG", CX - r.wMm / 2 - 2 / 11.8, y + 0.921 * 4.6 - r.ascentMm, r.wMm + 4 / 11.8, r.hMm, undefined, "FAST");
  } else {
    setText(doc, "helvetica", "bold", 4.6, ACCENT);
    ctext(doc, cert.college, CX, y + 4.6 * (SANS.gap / 2 + SANS.asc));
  }
  y += 4.6 * sansNormal + 3;

  const project: Seg[] = [{ t: cert.projectName, bold: true }];
  if (cert.projectDescription) project.push({ t: `, ${cert.projectDescription},` });

  const paragraphs: Seg[][] = [
    isTraining
      ? [
          { t: `has successfully completed a ${durationAdj ? `${durationAdj} ` : ""}training program in ` },
          { t: cert.domain, bold: true },
          { t: " with " }, { t: org, bold: true }, { t: " from " }, { t: formatDate(cert.startDate), bold: true },
          { t: " to " }, { t: formatDate(cert.endDate), bold: true }, { t: "." },
        ]
      : [
          { t: `has successfully completed a ${durationAdj ? `${durationAdj} ` : ""}technical internship with ` },
          { t: org, bold: true }, { t: " from " }, { t: formatDate(cert.startDate), bold: true },
          { t: " to " }, { t: formatDate(cert.endDate), bold: true }, { t: "." },
        ],
    isTraining
      ? [
          { t: "During the training, the student worked on " }, ...project,
          { t: " and gained practical knowledge of " }, { t: cert.techStack, bold: true },
          { t: ", including hands-on exercises, project workflows, and assigned technical tasks. The student demonstrated dedication, willingness to learn, and professional conduct throughout the training program." },
        ]
      : [
          { t: "During the internship, the student worked on " }, ...project,
          { t: " and gained practical exposure to " }, { t: `${cert.domain} (${cert.techStack})`, bold: true },
          { t: ", including relevant software development practices, project workflows, and assigned technical responsibilities. The student demonstrated dedication, willingness to learn, and professional conduct while completing the assigned internship activities." },
        ],
    [{ t: "We appreciate the student’s contribution and wish them continued success in their professional journey." }],
  ];

  const bodyLH = 3.7 * 1.55;
  const bodyOffset = ((1.55 - serifNormal) / 2) * 3.7 + SERIF.asc * 3.7;
  paragraphs.forEach((segs, i) => {
    for (const line of wrapRich(doc, segs, 215, 3.7)) {
      let x = CX - line.w / 2;
      for (const word of line.words) {
        setText(doc, "times", word.bold ? "bold" : "normal", 3.7, word.bold ? NAVY : INK);
        if (!word.space) doc.text(word.t, x, y + bodyOffset);
        x += word.w;
      }
      y += bodyLH;
    }
    if (i < paragraphs.length - 1) y += 1.8;
  });

  /* ---- facts row ---- */
  const fieldsTop = y + 3;
  const fieldsL = 28;
  const fieldsW = 241;
  const colW = fieldsW / 5;
  const cells: [string, string][] = [
    [`${programWord} ${isTraining ? "Course" : "Domain"}`, cert.domain],
    ["Duration", duration || "—"],
    ["Project", cert.projectName],
    ["Certificate ID", cert.certificateId],
    ["Issue Date", formatDate(cert.issueDate)],
  ];
  doc.setDrawColor(GOLD);
  doc.setLineWidth(0.3);
  doc.line(fieldsL, fieldsTop + 0.15, fieldsL + fieldsW, fieldsTop + 0.15);
  const labelH = 2.1 * sansNormal;
  const valueLineH = 4.233 * sansNormal; // the strut of the surrounding 16px text
  const fieldsH = 0.3 + 2.4 + labelH + valueLineH + 2.4 + 0.3;
  doc.line(fieldsL, fieldsTop + fieldsH - 0.15, fieldsL + fieldsW, fieldsTop + fieldsH - 0.15);
  cells.forEach(([label, value], i) => {
    const cx = fieldsL + colW * i + colW / 2;
    setText(doc, "helvetica", "normal", 2.1, GREY);
    drawSpaced(doc, stripUnsupported(label.toUpperCase()), cx, fieldsTop + 0.3 + 2.4 + 2.1 * (SANS.gap / 2 + SANS.asc), 0.5);
    let size = 3.5;
    const text = stripUnsupported(value);
    setText(doc, "helvetica", "bold", size, NAVY);
    while (textW(doc, text) > colW - 3 && size > 2.5) {
      size -= 0.1;
      doc.setFontSize(size * PT);
    }
    let shown = text;
    while (textW(doc, shown) > colW - 3 && shown.length > 4) shown = shown.slice(0, -2);
    if (shown !== text) shown = `${shown.trimEnd()}…`;
    const lineTop = fieldsTop + 0.3 + 2.4 + labelH;
    ctext(doc, shown, cx, lineTop + (valueLineH - sansNormal * size) / 2 + size * (SANS.gap / 2 + SANS.asc));
  });

  /* ---- footer (pinned to the bottom of the content box, y = 196) ---- */
  const footTextH = 2.4 * sansNormal;
  const footTop = 196 - footTextH;
  setText(doc, "helvetica", "normal", 2.4, GREY);
  const footLine = stripUnsupported(`${branding.websiteText}  |  ${opts.email}`);
  drawSpaced(doc, footLine, CX, footTop + 2.4 * (SANS.gap / 2 + SANS.asc), 0.3);
  const footerBottom = footTop - 2.5;

  // QR (left)
  const qrX = 24;
  const qrCaptionH = 2.4 * sansNormal;
  const qrTop = footerBottom - (23 + 1 + qrCaptionH);
  doc.setDrawColor(NAVY);
  doc.setLineWidth(0.3);
  doc.setFillColor("#ffffff");
  doc.rect(qrX + 0.15, qrTop + 0.15, 23 - 0.3, 23 - 0.3, "FD");
  const QRCode = (await import("qrcode")).default;
  const qr = QRCode.create(verifyUrl(cert.certificateId, branding), { errorCorrectionLevel: "M" });
  const n = qr.modules.size;
  const inner = 23 - 0.6 - 2;
  const cell = inner / n;
  doc.setFillColor("#000000");
  for (let r = 0; r < n; r++)
    for (let c = 0; c < n; c++)
      if (qr.modules.get(r, c)) doc.rect(qrX + 1.3 + c * cell, qrTop + 1.3 + r * cell, cell + 0.02, cell + 0.02, "F");
  setText(doc, "helvetica", "normal", 2.4, NAVY);
  drawSpaced(doc, "Scan to verify", qrX + 11.5, qrTop + 24 + 2.4 * (SANS.gap / 2 + SANS.asc), 0.4);

  // Seal (between)
  if (images.seal) drawContained(doc, images.seal, 24 + 23 + (249 - 23 - 28 - 68) / 2, footerBottom - 28, 28, 28);

  // Signature block (right)
  const sigL = 273 - 68;
  const sigCX = sigL + 34;
  const emTop = footerBottom - 2.8 * sansNormal;
  const iTop = emTop - 3.2 * serifNormal;
  const bTop = iTop - 3.6 * sansNormal;
  const slBottom = bTop - 1.2;
  const slTop = slBottom - 12;
  doc.setDrawColor(NAVY);
  doc.setLineWidth(0.35);
  doc.line(sigL, slBottom - 0.175, sigL + 68, slBottom - 0.175);
  if (images.signature) drawContained(doc, images.signature, sigL, slTop, 68, 11, { alignBottom: false });
  const signer = stripUnsupported(cert.signerName);
  setText(doc, "helvetica", "bold", 3.6, NAVY);
  ctext(doc, signer, sigCX, bTop + 3.6 * (SANS.gap / 2 + SANS.asc));
  setText(doc, "times", "italic", 3.2, INK);
  ctext(doc, stripUnsupported(cert.signerDesignation), sigCX, iTop + 3.2 * SERIF.asc);
  setText(doc, "helvetica", "normal", 2.8, GREY);
  ctext(doc, stripUnsupported(org), sigCX, emTop + 2.8 * (SANS.gap / 2 + SANS.asc));

  if (cert.status === "Revoked") {
    withOpacity(doc, 0.22, () => {
      setText(doc, "helvetica", "bold", 34, "#be1414");
      doc.text("REVOKED", CX, PAGE_H / 2 + 8, { align: "center", angle: 18 });
    });
  }
}

/* ------------------------------ public helpers ------------------------------ */

export async function certificatePdf(cert: AdminCertificate, opts: PdfOptions, preloaded?: CertificateAssetsForPdf): Promise<jsPDF> {
  const { jsPDF } = await import("jspdf");
  const images = preloaded ?? (await loadCertificateAssets(cert));
  // Fonts are built in; wait for the document's fonts anyway so the raster fallback (non-Latin names) uses the real ones.
  if (document.fonts?.ready) await document.fonts.ready;
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4", compress: true });
  doc.setProperties({
    title: `Certificate ${cert.certificateId}`,
    subject: `${cert.programType} certificate for ${cert.studentName}`,
    author: opts.branding.organizationName,
    creator: opts.branding.organizationName,
  });
  await drawCertificate(doc, cert, images, opts);
  return doc;
}

export async function certificatePdfBytes(cert: AdminCertificate, opts: PdfOptions, preloaded?: CertificateAssetsForPdf): Promise<Uint8Array> {
  const doc = await certificatePdf(cert, opts, preloaded);
  return new Uint8Array(doc.output("arraybuffer"));
}

/** Safe file name: letters, digits, dot, dash and underscore only. */
export function pdfFileName(cert: Pick<AdminCertificate, "certificateId" | "studentName">): string {
  const who = cert.studentName.normalize("NFKD").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  return `${cert.certificateId}${who ? `-${who}` : ""}.pdf`;
}

export function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export async function downloadCertificatePdf(cert: AdminCertificate, opts: PdfOptions) {
  const bytes = await certificatePdfBytes(cert, opts);
  saveBlob(new Blob([bytes as BlobPart], { type: "application/pdf" }), pdfFileName(cert));
}
