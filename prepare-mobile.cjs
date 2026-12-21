const fs = require('node:fs');
const assets = [
  'index.html', 'platform.js', 'platform.css', 'shared-data.js',
  'drive.js','recovery.js','holidays.js','shopping.js','shopping.css','tasks.js', 'tasks.css', 'recipes.js', 'recipes.css', 'recipe-collection.js',
  'app-icon.svg', 'app-icon-192.png', 'app-icon-512.png', 'apple-touch-icon.png',
  'favicon-32.png', 'manifest.webmanifest'
];
fs.mkdirSync('www', { recursive: true });
for (const name of fs.readdirSync('www')) {
  if (!assets.includes(name)) throw Error('Unexpected file in www: ' + name);
}
for (const name of assets) fs.copyFileSync(name, 'www/' + name);

// Let Capacitor reserve the system bars and display cutout around the entire
// WebView. The browser version keeps its edge-to-edge viewport.
const page = fs.readFileSync('www/index.html', 'utf8');
const mobilePage = page.replace(',viewport-fit=cover', '').replace('drive.js?v=15web','drive.js');
if (mobilePage.includes('viewport-fit=cover')) throw Error('Check Android viewport');
fs.writeFileSync('www/index.html', mobilePage);
