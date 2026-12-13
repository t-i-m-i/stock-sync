import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The browser talks only to the Vite dev server; Vite forwards /api/* to this app's backend.
// That avoids CORS configuration entirely.
export default defineConfig({
  plugins: [react()],
  server: { port: 5173, proxy: { "/api": "http://localhost:3001" } },
});
