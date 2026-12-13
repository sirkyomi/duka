import { describe, expect, it } from "vitest";
import {
  DUKA_SCHEMA_VERSION,
  createEmptyDocument,
  createStarterDocument,
  parseDukaDocument,
  serializeDukaDocument,
} from "../index.js";

describe("duka-schema serialization & validation", () => {
  it("creates a valid empty document and roundtrips JSON", () => {
    const doc = createEmptyDocument("Test Canvas");
    expect(doc.schemaVersion).toBe(DUKA_SCHEMA_VERSION);
    expect(doc.meta.name).toBe("Test Canvas");
    expect(doc.pages).toHaveLength(1);

    const json = serializeDukaDocument(doc);
    const parsed = parseDukaDocument(json);
    expect(parsed).toEqual(doc);
  });

  it("creates a valid starter document with auto-layout and text nodes", () => {
    const doc = createStarterDocument();
    const hero = doc.nodes["frame_hero"];
    expect(hero?.type).toBe("frame");
    if (hero?.type === "frame") {
      expect(hero.layout.mode).toBe("vertical");
      expect(hero.children).toEqual([
        "text_headline",
        "text_subline",
        "frame_cta",
      ]);
    }
  });

  it("rejects documents with dangling child references", () => {
    const doc = createEmptyDocument();
    const broken = structuredClone(doc);
    const root = broken.nodes[broken.pages[0].rootId];
    if (root.type === "frame") {
      root.children.push("missing_node_id");
    }

    expect(() => parseDukaDocument(JSON.stringify(broken))).toThrow(
      /missing child/i,
    );
  });

  it("rejects invalid JSON syntax with a clear message", () => {
    expect(() => parseDukaDocument("{not-json")).toThrow(/Invalid \.duka JSON/);
  });
});
