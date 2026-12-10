/**
 * Downloads one photo per ingredient from Pixabay into assets/foods, then rebuilds the photo list.
 * Run on your own computer:  PIXABAY_API_KEY=... npm run fetch-food-photos
 * (or put PIXABAY_API_KEY in .env). Foods that already have a photo are skipped, so deleting a
 * bad photo and running again with `-- --next` fetches the next-best match for it.
 * Pixabay's licence allows commercial use without attribution; sources are still noted in
 * assets/foods/CREDITS.md.
 */
import { appendFileSync, existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const env = existsSync('.env') ? readFileSync('.env', 'utf8') : '';
const key = process.env.PIXABAY_API_KEY || env.match(/^PIXABAY_API_KEY=(.+)$/m)?.[1]?.trim();
if (!key) {
  console.error('Set PIXABAY_API_KEY (shown on pixabay.com/api/docs when you are logged in).');
  process.exit(1);
}

// id and first English name of every row in the food table.
const foods = [...readFileSync('src/data/foods.ts', 'utf8').matchAll(/^  \['([a-z]+)', '[a-z]+', (?:[\d.]+, ){6}'([^'|]+)/gm)].map((m) => ({ id: m[1], name: m[2] }));
const have = new Set(readdirSync('assets/foods').map((f) => f.replace(/\.[^.]+$/, '')));
const skip = process.argv.includes('--next') ? 1 : 0;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

let got = 0;
const missed = [];
for (const { id, name } of foods) {
  if (have.has(id)) continue;
  const url = `https://pixabay.com/api/?key=${key}&q=${encodeURIComponent(name)}&image_type=photo&orientation=horizontal&category=food&safesearch=true&per_page=5`;
  const res = await fetch(url);
  if (res.status === 429) {
    console.error('Pixabay says slow down. Run the command again in a minute; it continues where it stopped.');
    break;
  }
  if (!res.ok) {
    console.error(`Pixabay answered ${res.status}. Check the key.`);
    break;
  }
  const hit = (await res.json()).hits?.[skip];
  if (!hit) {
    missed.push(name);
    continue;
  }
  const img = await fetch(hit.webformatURL);
  if (!img.ok) {
    missed.push(name);
    continue;
  }
  writeFileSync(`assets/foods/${id}.jpg`, new Uint8Array(await img.arrayBuffer()));
  appendFileSync('assets/foods/CREDITS.md', `- ${id}.jpg: ${hit.user} on Pixabay, ${hit.pageURL}\n`);
  got++;
  console.log(`${id}  <-  "${name}"`);
  await wait(700);
}

console.log(`\nDownloaded ${got}.${missed.length ? ` Nothing found for: ${missed.join(', ')}.` : ''}`);
execFileSync('node', ['scripts/food-images.mjs'], { stdio: 'inherit' });
console.log('Now open assets/foods and delete any photo that is wrong or ugly, then run: npm run food-images');
