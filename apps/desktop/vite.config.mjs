import { fileURLToPath } from "node:url";

const repoRoot = fileURLToPath(new URL("../..", import.meta.url));
const schemaEntry = fileURLToPath(
  new URL("../../engine/schema/src/index.ts", import.meta.url),
);

export default {
  resolve: {
    alias: {
      "@duka/schema": schemaEntry,
    },
  },
  server: {
    fs: {
      allow: [repoRoot],
    },
  },
};
