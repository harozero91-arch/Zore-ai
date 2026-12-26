import { defineConfig } from "vite";

export default defineConfig({
  build: {
    target: "es2020",
    cssCodeSplit: true,
    sourcemap: false,
    rollupOptions: {
      input: {
        main: "index.html",
        virtualOffice: "virtual-office.html",
        babylonPreview: "babylon-preview.html",
        playcanvasPreview: "playcanvas-preview.html",
        sideviewOffice: "sideview-office.html"
      },
      output: {
        manualChunks(id) {
          if (id.includes("/node_modules/playcanvas/")) {
            return "playcanvas-vendor";
          }

          // Let Rollup preserve Babylon's internal module graph. Forcing Core and
          // GLTF Loader into one manual chunk can create a TDZ at startup on mobile.
          if (id.includes("/node_modules/three/")) {
            return "three-vendor";
          }

          if (id.includes("/node_modules/@supabase/")) {
            return "supabase-vendor";
          }

          if (id.includes("/node_modules/mp4-muxer/")) {
            return "video-vendor";
          }
        }
      }
    }
  }
});
