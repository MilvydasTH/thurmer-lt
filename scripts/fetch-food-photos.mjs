/**
 * Downloads one photo per ingredient from Pixabay into assets/foods, then rebuilds the photo list.
 * Run on your own computer:  PIXABAY_API_KEY=... npm run fetch-food-photos
 * (or put PIXABAY_API_KEY in .env). Foods that already have a photo are skipped.
 * `-- --redo=almonds,bacon` replaces the photos of those foods; `-- --next` takes the second-best
 * match instead of the best. A photo is only accepted when Pixabay's own tags name the food, so a
 * food can end up without a photo rather than with a wrong one.
 * Pixabay's licence allows commercial use without attribution; sources are still noted in
 * assets/foods/CREDITS.md.
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const env = existsSync('.env') ? readFileSync('.env', 'utf8') : '';
const key = process.env.PIXABAY_API_KEY || env.match(/^PIXABAY_API_KEY=(.+)$/m)?.[1]?.trim();
if (!key) {
  console.error('Set PIXABAY_API_KEY (shown on pixabay.com/api/docs when you are logged in).');
  process.exit(1);
}

// id and first English name of every row in the food table.
const foods = [...readFileSync('src/data/foods.ts', 'utf8').matchAll(/^  \['([a-z]+)', '[a-z]+', (?:[\d.]+, ){6}'([^'|]+)/gm)].map((m) => ({ id: m[1], name: m[2] }));
// Better search words where the plain name finds dishes instead of the ingredient.
const QUERY = {
  beans: 'kidney beans', pepper: 'peppercorns', oil: 'sunflower oil', stock: 'broth', cream: 'whipped cream',
  sugar: 'sugar cubes', rice: 'rice grains', oats: 'oatmeal flakes', cocoa: 'cocoa powder', vanilla: 'vanilla pods',
  mincedpork: 'minced meat', pork: 'pork meat raw', chicken: 'chicken meat raw', bacon: 'bacon strips', ham: 'ham slices',
  tuna: 'tuna steak', whitefish: 'cod fish fillet', herring: 'herring fish', shrimp: 'shrimp prawns', leek: 'leek vegetable',
  lime: 'lime fruit', lemonjuice: 'lemon juice squeezed', celery: 'celery stalks', coriander: 'coriander leaves',
  spinach: 'spinach leaves', bellpepper: 'bell pepper', avocado: 'avocado halved', almonds: 'almonds nuts',
  walnuts: 'walnuts nuts', sesame: 'sesame seeds', raisins: 'raisins dried', yeast: 'yeast dough', starch: 'corn starch',
  mayo: 'mayonnaise', mustard: 'mustard sauce', curd: 'cottage cheese', kefir: 'kefir', sourcream: 'sour cream',
  buckwheat: 'buckwheat groats', brownsugar: 'brown sugar', powderedsugar: 'icing sugar', breadcrumbs: 'bread crumbs',
  blueberry: 'blueberries', parmesan: 'parmesan cheese', springonion: 'spring onions', cauliflower: 'cauliflower',
  ketchup: 'ketchup sauce', juice: 'orange juice glass', dill: 'dill herb',
};
// The word Pixabay's tags must contain for a photo to count as showing the food.
const stem = (q) => q.split(' ')[q.startsWith('pork') || q.startsWith('chicken') ? 0 : q.split(' ').length > 2 ? 0 : q.split(' ').length - 1].replace(/(es|s)$/, '');
const MUST = { blueberry: 'blueberr', buckwheat: 'buckwheat', curd: 'cottage', parmesan: 'parmesan', soysauce: 'soy', kefir: 'kefir', almonds: 'almond', walnuts: 'walnut', raisins: 'raisin', lime: 'lime', celery: 'celery', coriander: 'coriander', spinach: 'spinach', avocado: 'avocado', leek: 'leek', herring: 'herring', shrimp: 'shrimp', bacon: 'bacon', ham: 'ham', tuna: 'tuna', whitefish: 'cod', dill: 'dill', mustard: 'mustard', ketchup: 'ketchup', sesame: 'sesame', yeast: 'yeast', starch: 'starch', oats: 'oat', rice: 'rice', cocoa: 'cocoa', vanilla: 'vanilla', sugar: 'sugar', cream: 'cream', oil: 'oil', beans: 'bean', pepper: 'pepper', mincedpork: 'meat', juice: 'juice', lemonjuice: 'lemon' };

const redo = new Set((process.argv.find((a) => a.startsWith('--redo='))?.slice(7) ?? '').split(',').filter(Boolean));
const have = new Set(readdirSync('assets/foods').map((f) => f.replace(/\.[^.]+$/, '')).filter((id) => !redo.has(id)));
const creditsPath = 'assets/foods/CREDITS.md';
let credits = existsSync(creditsPath) ? readFileSync(creditsPath, 'utf8').split('\n').filter(Boolean) : [];
const skip = process.argv.includes('--next') ? 1 : 0;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

let got = 0;
const missed = [];
for (const { id, name } of foods) {
  if (have.has(id)) continue;
  const query = QUERY[id] ?? name;
  const must = MUST[id] ?? stem(query);
  const url = `https://pixabay.com/api/?key=${key}&q=${encodeURIComponent(query)}&image_type=photo&orientation=horizontal&safesearch=true&per_page=40`;
  const res = await fetch(url);
  if (res.status === 429) {
    console.error('Pixabay says slow down. Run the command again in a minute; it continues where it stopped.');
    break;
  }
  if (!res.ok) {
    console.error(`Pixabay answered ${res.status}. Check the key.`);
    break;
  }
  const tagged = ((await res.json()).hits ?? []).filter((h) => String(h.tags).toLowerCase().includes(must));
  // Photos whose first tag is the food itself are the ones that show it on its own.
  const lead = tagged.filter((h) => String(h.tags).toLowerCase().split(',')[0].includes(must));
  const hit = [...lead, ...tagged.filter((h) => !lead.includes(h))][skip];
  if (!hit) {
    missed.push(id);
    continue;
  }
  const img = await fetch(hit.webformatURL);
  if (!img.ok) {
    missed.push(id);
    continue;
  }
  writeFileSync(`assets/foods/${id}.jpg`, new Uint8Array(await img.arrayBuffer()));
  credits = [...credits.filter((l) => !l.startsWith(`- ${id}.jpg:`)), `- ${id}.jpg: ${hit.user} on Pixabay, ${hit.pageURL}`];
  writeFileSync(creditsPath, credits.join('\n') + '\n');
  got++;
  console.log(`${id}  <-  "${query}"  (${hit.tags})`);
  await wait(700);
}

console.log(`\nDownloaded ${got}.${missed.length ? ` Nothing found for: ${missed.join(', ')}.` : ''}`);
execFileSync('node', ['scripts/food-images.mjs'], { stdio: 'inherit' });
console.log('Now open assets/foods and delete any photo that is wrong or ugly, then run: npm run food-images');
