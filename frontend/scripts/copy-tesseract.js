// Copie les fichiers de Tesseract (lecture photo gratuite) dans public/tesseract,
// pour que l'app les serve elle-même au lieu de les charger depuis un CDN.
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const dest = path.join(root, 'public', 'tesseract');
const files = [
  'node_modules/tesseract.js/dist/worker.min.js',
  // Moteur LSTM seul (OEM 1), avec ou sans SIMD selon le navigateur
  'node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js',
  'node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js',
  'node_modules/tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js',
  'node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz',
];

fs.mkdirSync(dest, { recursive: true });
for (const file of files) {
  const from = path.join(root, file);
  const to = path.join(dest, path.basename(file));
  const a = fs.statSync(from);
  const b = fs.existsSync(to) && fs.statSync(to);
  if (!b || b.size !== a.size) fs.copyFileSync(from, to);
}

// La démo est hébergée là où un .gz n'est pas servi : le fichier de langue y est livré
// en base64 dans un script, puis déposé dans le cache de Tesseract (voir src/ocr/index.js).
const demoData = path.join(dest, 'eng.traineddata.js');
if (process.env.REACT_APP_DEMO === 'true') {
  const gz = fs.readFileSync(path.join(dest, 'eng.traineddata.gz'));
  fs.writeFileSync(demoData, `window.TESSERACT_ENG_DATA = "${gz.toString('base64')}";\n`);
} else if (fs.existsSync(demoData)) {
  fs.unlinkSync(demoData);
}
