import { describe, expect, it } from "vitest";
import { extractExamPattern } from "./academic-pattern";

describe("official exam-pattern extraction", () => {
  it("extracts explicitly stated systems and assessment components", () => {
    const result = extractExamPattern([
      "The university follows a semester-based system.",
      "Assessment includes mid-term examination, assignments, quizzes, and attendance.",
      "Final examination carries 50 percent of the total marks.",
    ].join("\n"));

    expect(result.academic_system).toBe("semester");
    expect(result.exam_components).toHaveLength(2);
    expect(result.exam_components.join(" ")).toContain("mid-term examination");
    expect(result.exam_components.join(" ")).toContain("Final examination");
  });

  it("recognizes annual and trimester systems without inventing components", () => {
    expect(extractExamPattern("Annual examination system")).toEqual({
      academic_system: "annual",
      exam_components: [],
    });
    expect(extractExamPattern("Trimester pattern")).toEqual({
      academic_system: "trimester",
      exam_components: [],
    });
  });

  it("ignores component words outside examination or assessment context", () => {
    const result = extractExamPattern("Students may choose projects and presentations for their portfolios.");

    expect(result).toEqual({ academic_system: "unknown", exam_components: [] });
  });
});
