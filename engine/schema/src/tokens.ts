import type { DukaTokens, Effect, TypographyToken } from "./schema.js";

export function resolveColorToken(
  value: string,
  tokens: DukaTokens,
  fallback = "#6366F1",
): string {
  if (!value.startsWith("$")) return value;
  const key = value.replace(/^\$colors\./, "").replace(/^\$/, "");
  return tokens.colors[key] ?? fallback;
}

export function resolveRadiusToken(
  value: number | string,
  tokens: DukaTokens,
  fallback = 0,
): number {
  if (typeof value === "number") return Math.max(0, value);
  if (!value.startsWith("$")) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? Math.max(0, parsed) : fallback;
  }
  const key = value.replace(/^\$radii\./, "").replace(/^\$/, "");
  return tokens.radii[key] ?? fallback;
}

export function resolveSpacingToken(
  value: number | string,
  tokens: DukaTokens,
  fallback = 0,
): number {
  if (typeof value === "number") return Math.max(0, value);
  if (!value.startsWith("$")) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? Math.max(0, parsed) : fallback;
  }
  const key = value.replace(/^\$spacing\./, "").replace(/^\$/, "");
  return tokens.spacing[key] ?? fallback;
}

export function resolveTypographyToken(
  tokenRef: string,
  tokens: DukaTokens,
): TypographyToken | null {
  const key = tokenRef.replace(/^\$typography\./, "").replace(/^\$/, "");
  return tokens.typography[key] ?? null;
}

export function resolveShadowToken(
  tokenRef: string,
  tokens: DukaTokens,
): Effect | null {
  const key = tokenRef.replace(/^\$shadows\./, "").replace(/^\$/, "");
  return tokens.shadows[key] ?? null;
}

export interface TokenEntry {
  category: "colors" | "typography" | "radii" | "spacing" | "shadows";
  key: string;
  ref: string;
}

export function listTokenEntries(tokens: DukaTokens): TokenEntry[] {
  const entries: TokenEntry[] = [];
  for (const key of Object.keys(tokens.colors)) {
    entries.push({ category: "colors", key, ref: `$colors.${key}` });
  }
  for (const key of Object.keys(tokens.typography)) {
    entries.push({ category: "typography", key, ref: `$typography.${key}` });
  }
  for (const key of Object.keys(tokens.radii)) {
    entries.push({ category: "radii", key, ref: `$radii.${key}` });
  }
  for (const key of Object.keys(tokens.spacing)) {
    entries.push({ category: "spacing", key, ref: `$spacing.${key}` });
  }
  for (const key of Object.keys(tokens.shadows)) {
    entries.push({ category: "shadows", key, ref: `$shadows.${key}` });
  }
  return entries;
}
