const fs = require('node:fs');
const assets = [
  'index.html', 'platform.js', 'platform.css', 'fridge.js', 'fridge.css',
  'tasks.js', 'tasks.css', 'recipes.js', 'recipes.css', 'recipe-collection.js',
  'app-icon.svg', 'app-icon-192.png', 'app-icon-512.png', 'apple-touch-icon.png',
  'favicon-32.png', 'manifest.webmanifest'
];
fs.mkdirSync('www', { recursive: true });
for (const name of fs.readdirSync('www')) {
  if (!assets.includes(name)) throw Error('Unexpected file in www: ' + name);
}
for (const name of assets) fs.copyFileSync(name, 'www/' + name);
