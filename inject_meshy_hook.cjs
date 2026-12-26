// Injects the meshy2glb hook into the Meshy tab main world.
// Reads the hook source from file, wraps it as a page expression,
// and triggers a page reload so the decrypt worker re-runs and we
// capture the decrypted GLB. Exposes window.__meshyGLBs.

const fs = require('node:fs');

const hookSrc = fs.readFileSync(
  'C:/Users/RFDEVV/Documents/Default Project/meshy2glb_hook.js',
  'utf8'
);

// The hook is an IIFE that attaches to window. In the main world we can
// eval it directly via the browser extension's runtime.
const tab = 1597334400;

async function main() {
  // The hook must be injected at page load to catch the decrypt worker.
  // We inject now, then reload the tab so the next model load is captured.
  console.log('hook source length:', hookSrc.length);
  console.log('tab:', tab);
  console.log('---HOOK SOURCE---');
  console.log(hookSrc);
  console.log('---END---');
}

main();
