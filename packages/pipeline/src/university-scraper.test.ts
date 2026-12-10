import { describe, expect, it } from "vitest";
import type { UniversityWebsiteRecord } from "@raahnuma/schema";
import {
  discoverLinksFromHtml,
  extractRegistrableHost,
  isUniversityRecordDue,
} from "./university-scraper";

const NOW = new Date("2026-12-02T12:00:00.000Z");

function makeRecord(overrides: Partial<UniversityWebsiteRecord> = {}): UniversityWebsiteRecord {
  return {
    university_id: "test_uni",
    university_name: "Test University",
    city: "Islamabad",
    province: "Islamabad",
    sector: "public",
    hec_profile_url: "https://www.hec.gov.pk/english/universities/Pages/test.aspx",
    hec_website_url: "https://www.test.edu.pk/",
    resolved_website_url: "https://www.test.edu.pk/",
    allowed_hosts: ["test.edu.pk", "www.test.edu.pk"],
    discovered_urls: {
      admissions: [],
      programs: [],
      fees: [],
      courses: [],
      academics: [],
    },
    scrape_schedule: "yearly",
    last_scraped_at: null,
    next_refresh_at: null,
    scrape_status: "pending",
    http_status: null,
    error: null,
    extracted_summary: {
      programs_count: 0,
      offerings_with_courses: 0,
      offerings_with_fees: 0,
      total_courses: 0,
      total_fees: 0,
      deadlines_count: 0,
    },
    ...overrides,
  };
}

describe("university website registry and annual cadence", () => {
  it("enforces once-a-year (365-day) refresh schedule unless forced", () => {
    expect(isUniversityRecordDue(makeRecord({ last_scraped_at: null }), NOW)).toBe(true);

    const sixMonthsAgo = makeRecord({
      last_scraped_at: "2026-06-02T12:00:00.000Z",
      scrape_status: "scraped",
    });
    expect(isUniversityRecordDue(sixMonthsAgo, NOW)).toBe(false);
    expect(isUniversityRecordDue(sixMonthsAgo, NOW, { force: true })).toBe(true);

    const overOneYearAgo = makeRecord({
      last_scraped_at: "2025-12-01T12:00:00.000Z",
      scrape_status: "scraped",
    });
    expect(isUniversityRecordDue(overOneYearAgo, NOW)).toBe(true);
  });

  it("extracts registrable root host safely for multi-part Pakistani TLDs", () => {
    expect(extractRegistrableHost("www.nu.edu.pk")).toBe("nu.edu.pk");
    expect(extractRegistrableHost("admissions.nust.edu.pk")).toBe("nust.edu.pk");
    expect(extractRegistrableHost("seecs.nust.edu.pk")).toBe("nust.edu.pk");
    expect(extractRegistrableHost("www.lums.edu.pk")).toBe("lums.edu.pk");
    expect(extractRegistrableHost("www.aku.edu")).toBe("aku.edu");
  });

  it("discovers official admissions, programs, fees, courses, and academic links while rejecting external hosts", () => {
    const html = `
      <nav>
        <a href="/admissions/schedule">Admission Schedule</a>
        <a href="/academics/undergraduate-programs">Undergraduate Programs</a>
        <a href="/admissions/fee-structure">Fee Structure</a>
        <a href="/program/bs-cs-curriculum">BS CS Study Plan</a>
        <a href="/rules/examination-policy">Examination Policy</a>
        <a href="https://evil.example.com/fee-structure">Fake Fees</a>
        <a href="/assets/banner.jpg">Banner</a>
        <a href="mailto:admissions@test.edu.pk">Email</a>
      </nav>
    `;
    const found = discoverLinksFromHtml(html, "https://www.test.edu.pk/", ["test.edu.pk", "www.test.edu.pk"]);

    expect(found.admissions).toContain("https://www.test.edu.pk/admissions/schedule");
    expect(found.programs).toContain("https://www.test.edu.pk/academics/undergraduate-programs");
    expect(found.fees).toContain("https://www.test.edu.pk/admissions/fee-structure");
    expect(found.courses).toContain("https://www.test.edu.pk/program/bs-cs-curriculum");
    expect(found.academics).toContain("https://www.test.edu.pk/rules/examination-policy");

    const allDiscovered = [
      ...found.admissions,
      ...found.programs,
      ...found.fees,
      ...found.courses,
      ...found.academics,
    ];
    expect(allDiscovered.some(u => u.includes("evil.example.com"))).toBe(false);
    expect(allDiscovered.some(u => u.includes("banner.jpg"))).toBe(false);
  });
});
