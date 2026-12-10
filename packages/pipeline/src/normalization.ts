import { createHash } from "node:crypto";
import * as cheerio from "cheerio";

const REMOVED_SELECTOR = "script, style, nav, footer, header, aside, noscript, iframe, svg, input, textarea, button";
const TEXT_BLOCK_SELECTOR = "address, article, blockquote, dd, div, dl, dt, fieldset, figcaption, figure, form, h1, h2, h3, h4, h5, h6, hr, li, main, ol, p, pre, section, table, tr, ul";
const PERSONAL_LABEL = /\b(?:candidate(?:'s)? name|student name|father(?:'s)? name|roll (?:no|number)|cnic)\b\s*[:#-]/i;
const MONEY_CONTEXT = /(?:\b(?:fees?|tuition|charges?|deposit)\b|\bPKR\b|\bRs\.?|\bRupees?\b|₨|\$|£|€)\s*[|:=-]?\s*$/i;

export function redactPii(text: string): string {
  return text
    .split(/\r?\n/)
    .filter(line => !PERSONAL_LABEL.test(line))
    .map(line => line
      .replace(/\b\d{5}-\d{7}-\d\b/g, "[REDACTED_CNIC]")
      .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[REDACTED_EMAIL]")
      .replace(/(?:\+92|0092|0)\s?3\d{2}[\s-]?\d{7}\b/g, "[REDACTED_PHONE]")
      .replace(/\b\d{6,}\b/g, (number: string, offset: number, source: string) => {
        const before = source.slice(Math.max(0, offset - 40), offset);
        const after = source.slice(offset + number.length);
        const currencyAfter = /^\s*(?:PKR\b|Rs\.?|Rupees?\b|₨|\$|£|€)/i.test(after);
        return MONEY_CONTEXT.test(before) || currencyAfter ? number : "[REDACTED_NUMBER]";
      }))
    .join("\n");
}

export function normalizeText(text: string): string {
  return redactPii(text)
    .replace(/\u00a0/g, " ")
    .replace(/[\t ]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function htmlToText(html: string): string {
  const $ = cheerio.load(html);
  $("br").replaceWith("\n");
  $("td, th").each((_index, cell) => $(cell).append(" | "));
  $(TEXT_BLOCK_SELECTOR).each((_index, block) => $(block).append("\n"));
  return normalizeText($.root().text());
}

export function sanitizeHtml(html: string, contentSelector?: string): { html: string; text: string } {
  const $ = cheerio.load(html);
  $(REMOVED_SELECTOR).remove();

  let root = $.root();
  if (contentSelector) {
    for (const selector of contentSelector.split(",").map(part => part.trim()).filter(Boolean)) {
      const matches = $(selector);
      if (matches.length > 0) {
        root = matches.first();
        break;
      }
    }
  }

  const selectedHtml = root.html() ?? "";
  return {
    html: selectedHtml,
    text: htmlToText(selectedHtml),
  };
}

export async function extractPdfText(buffer: Buffer): Promise<string> {
  const pdfModule = await import("pdf-parse");
  const parsePdf = (pdfModule.default ?? pdfModule) as (data: Buffer) => Promise<{ text: string }>;
  const result = await parsePdf(buffer);
  return normalizeText(result.text);
}

export async function extractDocxText(buffer: Buffer): Promise<string> {
  const mammoth = await import("mammoth");
  const result = await mammoth.extractRawText({ buffer });
  return normalizeText(result.value);
}

export async function extractDocText(buffer: Buffer): Promise<string> {
  const WordExtractor = (await import("word-extractor")).default;
  const document = await new WordExtractor().extract(buffer);
  return normalizeText(document.getBody());
}

export async function extractDocumentText(buffer: Buffer, contentType: "pdf" | "docx" | "doc"): Promise<string> {
  if (contentType === "pdf") return extractPdfText(buffer);
  if (contentType === "docx") return extractDocxText(buffer);
  return extractDocText(buffer);
}

export function hashContent(content: string): string {
  return createHash("sha256").update(normalizeText(content), "utf8").digest("hex");
}
