import { DukaDocumentSchema, type DukaDocument } from "./schema.js";

export function parseDukaDocument(rawJson: string): DukaDocument {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Invalid .duka JSON syntax: ${message}`);
  }

  const result = DukaDocumentSchema.safeParse(parsed);
  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `${issue.path.join(".") || "root"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid .duka document schema: ${issues}`);
  }

  return result.data;
}

export function serializeDukaDocument(doc: DukaDocument): string {
  const validated = DukaDocumentSchema.parse(doc);
  return `${JSON.stringify(validated, null, 2)}\n`;
}
