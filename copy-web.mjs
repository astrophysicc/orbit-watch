// Copies the web app into www/ for Capacitor to package
import { mkdirSync, copyFileSync, cpSync, rmSync, existsSync } from 'fs';
if (existsSync('www')) rmSync('www', { recursive: true });
mkdirSync('www', { recursive: true });
for (const f of ['index.html', 'styles.css', 'app.js', 'manifest.webmanifest', 'sw.js']) {
  copyFileSync(f, 'www/' + f);
}
cpSync('icons', 'www/icons', { recursive: true });
console.log('Copied web app -> www/');
