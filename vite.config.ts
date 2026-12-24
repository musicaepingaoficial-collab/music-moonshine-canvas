import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import fs from "fs";
import { componentTagger } from "lovable-tagger";
import { VitePWA } from "vite-plugin-pwa";
import { campaignSeo } from "./src/lib/campaignLanding";

function campaignHtmlPlugin(): Plugin {
  const isCampaignPath = /^\/landingpage\/?(?:\?|$)/;
  function withCampaignSeo(html: string) {
    function replaceMeta(match: RegExp, value: string, source: string) {
      return source.replace(match, (_tag, start, original) => `${start}${value}" data-previous="${original}" />`);
    }
    const tags = [
      [/(<meta name="description" content=")([^"]*)"\s*\/>/, campaignSeo.description],
      [/(<meta property="og:title" content=")([^"]*)"\s*\/>/, campaignSeo.title],
      [/(<meta property="og:description" content=")([^"]*)"\s*\/>/, campaignSeo.description],
      [/(<meta property="og:image" content=")([^"]*)"\s*\/>/, campaignSeo.image],
    ] as const;
    const withMeta = tags.reduce((source, [match, value]) => replaceMeta(match, value, source), html);
    return withMeta
      .replace(/<title>([^<]*)<\/title>/, `<title data-previous="$1">${campaignSeo.title}</title>`)
      .replace("</head>", `  <meta property="og:url" content="${campaignSeo.url}" data-campaign-only />\n  </head>`);
  }
  return {
    name: "campaign-html",
    transformIndexHtml(html, context) {
      return context.server && isCampaignPath.test(context.originalUrl ?? context.path) ? withCampaignSeo(html) : html;
    },
    writeBundle(output, bundle) {
      const index = bundle["index.html"];
      if (index?.type === "asset" && output.dir) {
        fs.writeFileSync(path.join(output.dir, "landingpage.html"), withCampaignSeo(String(index.source)));
      }
    },
    configurePreviewServer(server) {
      server.middlewares.use((request, _response, next) => {
        if (request.url && isCampaignPath.test(request.url)) {
          request.url = request.url.replace(/^\/landingpage\/?/, "/landingpage.html");
        }
        next();
      });
    },
  };
}

// Gera public/version.json no build com timestamp para detectar deploy novo em runtime
function versionJsonPlugin(): Plugin {
  return {
    name: "version-json",
    apply: "build",
    closeBundle() {
      const version = String(Date.now());
      const outDir = path.resolve(__dirname, "dist");
      try {
        if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
        fs.writeFileSync(path.join(outDir, "version.json"), JSON.stringify({ version }));
      } catch (err) {
        console.warn("[version-json] falha ao escrever version.json:", err);
      }
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
    hmr: {
      overlay: false,
    },
  },
  plugins: [
    react(),
    mode === "development" && componentTagger(),
    versionJsonPlugin(),
    campaignHtmlPlugin(),
    VitePWA({
      registerType: "autoUpdate",
      strategies: "injectManifest",
      srcDir: "src",
      filename: "sw.ts",
      injectRegister: null,
      devOptions: {
        enabled: false,
      },
      injectManifest: {
        globPatterns: ["**/*.{js,css,html,ico,png,svg,woff2}"],
      },
      includeAssets: ["favicon.ico", "pwa-icon-192.png", "pwa-icon-512.png"],
      manifest: {
        name: "MusicaePinga",
        short_name: "MusicaePinga",
        description: "Plataforma de músicas com streaming, downloads e muito mais.",
        theme_color: "#0f0f0f",
        background_color: "#0f0f0f",
        display: "standalone",
        orientation: "portrait",
        scope: "/",
        start_url: "/",
        icons: [
          {
            src: "/pwa-icon-192.png",
            sizes: "192x192",
            type: "image/png",
          },
          {
            src: "/pwa-icon-512.png",
            sizes: "512x512",
            type: "image/png",
          },
          {
            src: "/pwa-icon-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
      },
    }),
  ].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  build: {
    cssCodeSplit: true,
    rollupOptions: {
      output: {
        manualChunks: {
          "react-vendor": ["react", "react-dom", "react-router-dom"],
          "tanstack": ["@tanstack/react-query"],
          "framer": ["framer-motion"],
          "supabase": ["@supabase/supabase-js"],
        },
      },
    },
  },
}));
