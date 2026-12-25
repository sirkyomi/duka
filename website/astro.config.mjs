import { defineConfig } from "astro/config";
import { fileURLToPath } from "node:url";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));

export default defineConfig({
  site: "https://duka.regbr.de",
  base: "/",
  output: "static",
  devToolbar: { enabled: false },
  vite: {
    server: {
      fs: {
        allow: [repoRoot],
      },
    },
  },
});
