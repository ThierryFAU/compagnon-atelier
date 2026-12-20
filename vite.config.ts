// Configuration Vite : React + Tailwind v4 + PWA (mode hors-ligne).
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  // IMPORTANT : doit correspondre au nom du dépôt GitHub
  // (l'app est servie sous https://ton-pseudo.github.io/compagnon-atelier/).
  base: "/compagnon-atelier/",

  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // autoUpdate : l'app se met à jour d'elle-même quand une nouvelle
      // version est déployée, sans que l'utilisateur ait à vider son cache.
      registerType: "autoUpdate",
      includeAssets: ["icons/favicon-32.png", "icons/apple-touch-icon.png"],
      manifest: {
        name: "Compagnon d'atelier",
        short_name: "Atelier",
        description:
          "Conditions de coupe, filetage, tolérances ISO 286 et base matières éditable",
        lang: "fr",
        display: "standalone",
        start_url: ".",
        background_color: "#020617",
        theme_color: "#020617",
        icons: [
          { src: "icons/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icons/icon-512.png", sizes: "512x512", type: "image/png" },
          {
            src: "icons/icon-maskable-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
      },
      workbox: {
        // Tout le bundle est mis en cache au premier chargement :
        // après, l'app démarre même sans réseau.
        globPatterns: ["**/*.{js,css,html,svg,png,ico,woff2}"],
        navigateFallback: "index.html",
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      },
    }),
  ],
});
