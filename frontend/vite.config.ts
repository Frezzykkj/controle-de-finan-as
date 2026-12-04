import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

import packageJson from "./package.json";

const { version } = packageJson;

export default defineConfig({
  plugins: [react()],
  define: {
    __APP_VERSION__: JSON.stringify(version),
  },
  build: {
    rollupOptions: {
      output: {
        // Libraries change less often than app code, so they stay cached between releases.
        manualChunks: {
          react: ["react", "react-dom", "react-router-dom"],
          icons: ["lucide-react"],
        },
      },
    },
  },
  server: {
    port: 5173,
  },
});
