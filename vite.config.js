import { defineConfig } from 'vite';

// Host 0.0.0.0 so the dev/preview server is reachable from a phone on the
// same Wi-Fi (and from sandboxed previews), not just from this PC.
export default defineConfig({
  // allowedHosts: true so the game opens via LAN IP (phone testing)
  // and via proxied preview hosts, not just localhost.
  server: { host: '0.0.0.0', port: 5173, allowedHosts: true },
  preview: { host: '0.0.0.0', port: 4173, allowedHosts: true },
  build: { target: 'es2020', sourcemap: false },
});
