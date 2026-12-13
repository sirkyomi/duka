import { describe, expect, it } from "vitest";
import {
  createStarterDocument,
  listTokenEntries,
  resolveColorToken,
  resolveRadiusToken,
  resolveSpacingToken,
  resolveTypographyToken,
} from "../index.js";

describe("design tokens resolution", () => {
  it("resolves color, radius, spacing, and typography tokens", () => {
    const doc = createStarterDocument();

    expect(resolveColorToken("$colors.primary", doc.tokens)).toBe("#6366F1");
    expect(resolveColorToken("#112233", doc.tokens)).toBe("#112233");
    expect(resolveColorToken("$colors.missing", doc.tokens, "#000000")).toBe(
      "#000000",
    );

    expect(resolveRadiusToken("$radii.md", doc.tokens)).toBe(12);
    expect(resolveSpacingToken("$spacing.lg", doc.tokens)).toBe(24);
    expect(resolveTypographyToken("$typography.heading", doc.tokens)?.fontSize).toBe(
      40,
    );

    const list = listTokenEntries(doc.tokens);
    expect(list.some((e) => e.ref === "$colors.primary")).toBe(true);
    expect(list.some((e) => e.ref === "$radii.md")).toBe(true);
  });
});
