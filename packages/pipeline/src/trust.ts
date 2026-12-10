import type { SourceRegistryEntry, TrustFields } from "@raahnuma/schema";

export function slugify(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

export function stableId(prefix: string, ...parts: string[]): string {
  const normalized = parts.map(part => part.trim().toLowerCase().replace(/\s+/g, " ")).join("|");
  let hash = 2166136261;
  for (let index = 0; index < normalized.length; index += 1) {
    hash ^= normalized.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `${prefix}_${(hash >>> 0).toString(36)}`;
}

export function officialTrust(
  source: SourceRegistryEntry,
  retrievedAt: string,
  contentHash: string,
  notes?: string
): TrustFields {
  return {
    source_url: source.url,
    source_title: source.name,
    last_verified: retrievedAt,
    verified_by: "official-source-pipeline",
    status: "VERIFIED",
    confidence: "high",
    notes,
    retrieved_on: retrievedAt,
    snapshot_ref: contentHash,
  };
}

export function reviewTrust(
  source: SourceRegistryEntry,
  retrievedAt: string,
  contentHash: string,
  notes: string
): TrustFields {
  return {
    source_url: source.url,
    source_title: source.name,
    last_verified: retrievedAt,
    verified_by: null,
    status: "NEEDS_REVIEW",
    confidence: "low",
    notes,
    retrieved_on: retrievedAt,
    snapshot_ref: contentHash,
  };
}
