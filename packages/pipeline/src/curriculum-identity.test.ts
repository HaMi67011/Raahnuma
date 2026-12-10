import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { CurriculumDiscipline } from "@raahnuma/schema";
import {
  canonicalizeCurriculumDisciplines,
  loadCurriculumAliases,
  normalizeCurriculumName,
  resolveDisciplineId,
} from "./curriculum-identity";

const config = loadCurriculumAliases(fileURLToPath(new URL("../../../data/curriculum-aliases.json", import.meta.url)));

function discipline(
  name: string,
  overrides: Partial<CurriculumDiscipline> = {}
): CurriculumDiscipline {
  return {
    id: `raw_${name.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`,
    name,
    revision_year: 2024,
    degree_levels: [],
    curriculum_url: `https://www.hec.gov.pk/${encodeURIComponent(name)}.pdf`,
    draft: false,
    trust: {
      source_url: "https://www.hec.gov.pk/english/services/universities/RevisedCurricula/Pages/default.aspx",
      source_title: "HEC Revised Curriculum",
      last_verified: "2026-11-25T12:00:00.000Z",
      retrieved_on: "2026-11-25T12:00:00.000Z",
      verified_by: "official-source-pipeline",
      status: "VERIFIED",
      confidence: "high",
      snapshot_ref: "a".repeat(64),
    },
    ...overrides,
  };
}

describe("canonical curriculum identity", () => {
  it("normalizes wrappers, punctuation, ampersands, and reviewed plural variants", () => {
    expect(normalizeCurriculumName("Curriculum of LLB")).toBe("llb");
    expect(normalizeCurriculumName("International Relations")).toBe("international relation");
    expect(normalizeCurriculumName("Energy System Engineering")).toBe("energy system engineering");
    expect(normalizeCurriculumName("Food Science & Technology")).toBe("food science and technology");
    expect(normalizeCurriculumName("Bio-Medical Engineering")).toBe("bio medical engineering");
  });

  it("consolidates every reviewed alias family into one canonical record", () => {
    const records = config.groups.flatMap(group => group.aliases.map(alias => discipline(alias)));
    const canonical = canonicalizeCurriculumDisciplines(records, config);

    expect(canonical).toHaveLength(config.groups.length);
    expect(new Set(canonical.map(record => record.canonical_key)).size).toBe(config.groups.length);
    for (const group of config.groups) {
      const selected = canonical.find(record => record.canonical_key === group.canonical_key);
      expect(selected?.name).toBe(group.canonical_name);
      expect(selected?.aliases).toEqual(expect.arrayContaining(group.aliases));
      expect(selected?.revision_history).toHaveLength(group.aliases.length);
    }
  });

  it("selects the newest revision without leaking older degree levels or document URLs", () => {
    const older = discipline("International Relation", {
      degree_levels: ["BS", "MS"],
      curriculum_url: "https://www.hec.gov.pk/old.pdf",
      revision_year: 2023,
    });
    const newer = discipline("International Relations", {
      degree_levels: [],
      curriculum_url: "https://www.hec.gov.pk/new-draft.pdf",
      revision_year: 2025,
      draft: true,
    });
    const [canonical] = canonicalizeCurriculumDisciplines([older, newer], config);

    expect(canonical).toMatchObject({
      id: "curr_international_relations",
      name: "International Relations",
      revision_year: 2025,
      degree_levels: [],
      curriculum_url: "https://www.hec.gov.pk/new-draft.pdf",
      draft: true,
    });
    expect(canonical.revision_history).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: "International Relation", revision_year: 2023 }),
      expect.objectContaining({ name: "International Relations", revision_year: 2025, draft: true }),
    ]));
  });

  it("prefers final over draft only for equal revision years, then explicit levels", () => {
    const draft = discipline("Marine Science", { revision_year: 2025, draft: true, degree_levels: ["BS"] });
    const finalWithoutLevels = discipline("Marine Sciences", { revision_year: 2025, draft: false });
    const finalWithLevels = discipline("Marine Sciences", {
      revision_year: 2025,
      draft: false,
      degree_levels: ["BS", "MS"],
      curriculum_url: "https://www.hec.gov.pk/marine-levels.pdf",
    });
    const [canonical] = canonicalizeCurriculumDisciplines([draft, finalWithoutLevels, finalWithLevels], config);

    expect(canonical.draft).toBe(false);
    expect(canonical.degree_levels).toEqual(["BS", "MS"]);
    expect(canonical.curriculum_url).toBe("https://www.hec.gov.pk/marine-levels.pdf");
  });

  it("does not merge merely similar disciplines and remains stable when run again", () => {
    const records = [
      discipline("Computer Science"),
      discipline("Software Engineering"),
      discipline("Library Science", { aliases: ["Previously reviewed alias"], revision_year: 2022 }),
    ];
    const once = canonicalizeCurriculumDisciplines(records, config);
    const twice = canonicalizeCurriculumDisciplines(once, config);

    expect(once).toHaveLength(3);
    expect(twice).toEqual(once);
    expect(resolveDisciplineId("BS Library and Information Science", config, twice)).toBe("curr_library_information_science");
    expect(resolveDisciplineId("Computer Engineering", config, twice)).toBeNull();
  });

  it("rejects ambiguous configured aliases", () => {
    const directory = fileURLToPath(new URL("./__fixtures__/", import.meta.url));
    const path = `${directory}ambiguous-curriculum-aliases.json`;
    expect(() => loadCurriculumAliases(path)).toThrow();
  });
});
