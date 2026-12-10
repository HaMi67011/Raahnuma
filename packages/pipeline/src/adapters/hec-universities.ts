import * as cheerio from "cheerio";
import type { University } from "@raahnuma/schema";
import type { AdapterContext, AdapterResult } from "../types";
import { emptyAdapterResult } from "../types";
import { officialTrust, slugify } from "../trust";
import { assertOfficialUrl } from "../robots";

const KNOWN_UNIVERSITY_IDS = new Map<string, string>([
  ["national university of sciences and technology", "nust"],
  ["national university of computer and emerging sciences", "fast_nu"],
  ["university of engineering and technology lahore", "uet_lahore"],
]);

function normalizeName(name: string): string {
  return name.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();
}

export function adaptHecUniversities(context: AdapterContext): AdapterResult {
  const result = emptyAdapterResult();
  if (!context.html) {
    result.warnings.push("HEC university extraction requires HTML");
    return result;
  }

  const $ = cheerio.load(context.html);
  const rows = $(context.source.selectors.rows ?? ".university-content-control");
  if (rows.length === 0) {
    result.warnings.push("No HEC university cards matched the configured selectors");
    return result;
  }

  rows.each((_index, element) => {
    const row = $(element);
    const name = (row.attr("data-position") || row.find(context.source.selectors.name ?? ".desc").first().text())
      .replace(/\s+/g, " ")
      .trim();
    const metadata = row.find(context.source.selectors.province ?? ".card-actions li").first();
    const province = (metadata.attr("province") || metadata.text()).replace(/\s+/g, " ").trim();
    const city = (metadata.attr("city") || "").replace(/\s+/g, " ").trim();
    const sectorValue = (metadata.attr("sector") || "").trim().toLowerCase();
    const sector = sectorValue === "public" || sectorValue === "private" || sectorValue === "dai" ? sectorValue : null;

    if (!name || !province || !city || !sector) {
      result.warnings.push(`Skipped an incomplete HEC university row: ${name || "unnamed"}`);
      return;
    }

    const id = KNOWN_UNIVERSITY_IDS.get(normalizeName(name)) ?? `uni_${slugify(name)}`;
    let hecProfileUrl: string | null = null;
    const profileHref = row.find("a.read-more-arrow[href]").first().attr("href");
    if (profileHref) {
      try {
        hecProfileUrl = assertOfficialUrl(new URL(profileHref, context.source.url).toString(), context.source.allowed_hosts).toString();
      } catch {
        result.warnings.push(`Skipped a non-official HEC profile link for ${name}`);
      }
    }
    const university: University = {
      id,
      name,
      name_ur: null,
      province,
      city,
      sector,
      hec_recognized: true,
      recognition_notes: "Listed in the official HEC recognized-universities catalog.",
      validity_date: null,
      website_url: null,
      admissions_url: null,
      hec_profile_url: hecProfileUrl,
      website_source_url: hecProfileUrl,
      logo_url: null,
      trust: officialTrust(context.source, context.retrievedAt, context.contentHash),
    };
    result.universities.push(university);
  });

  return result;
}

export function adaptHecUniversityProfile(context: AdapterContext): { websiteUrl: string | null; recognitionNotes: string | null; warnings: string[] } {
  const warnings: string[] = [];
  if (!context.html) return { websiteUrl: null, recognitionNotes: null, warnings: ["HEC university profile extraction requires HTML"] };
  const $ = cheerio.load(context.html);
  const websiteLink = $('div[data-name="Page Field: University Website"] a[href]').first().attr("href");
  let websiteUrl: string | null = null;
  if (websiteLink && !/^(?:javascript|mailto|tel):/i.test(websiteLink)) {
    try {
      const parsed = new URL(websiteLink, context.source.url);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") websiteUrl = parsed.toString();
    } catch {
      warnings.push("HEC profile contained an invalid university website URL");
    }
  }
  const recognitionText = $('div[data-name*="Recognition"], div[data-name*="Status"]').first().text().replace(/\s+/g, " ").trim();
  const profileText = recognitionText || $("main").first().text().replace(/\s+/g, " ").trim() || $("body").text().replace(/\s+/g, " ").trim();
  const recognitionNotes = /\b(?:recognized|recognition|accredited)\b/i.test(profileText)
    ? profileText.slice(0, 500)
    : null;
  if (!websiteUrl) warnings.push("HEC profile did not state an official university website");
  return { websiteUrl, recognitionNotes, warnings };
}
