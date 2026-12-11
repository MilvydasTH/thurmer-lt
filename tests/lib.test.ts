import { describe, expect, it } from 'vitest';

import { aisleFor, foodsMentioned, matchFood } from '../src/data/foods';
import { convertQty, convertTemperatures, displayIngredient, formatQty } from '../src/lib/convert';
import { extractJsonLdRecipe, firstUrl, importFromHtml, isoDurationToMinutes, isSocialUrl, unwrapSocialCaption } from '../src/lib/importer';
import { estimateNutrition } from '../src/lib/nutrition';
import { formatPrice, offerQuery, parseOffers, pickOffers, storeCoverage } from '../src/lib/offers';
import { parseRecipeText } from '../src/lib/parseText';
import { instagramShortcode, parseFacebookEmbed, parseInstagramEmbed, parseTikTokOEmbed, parseYouTubeWatch, youtubeId } from '../src/lib/social';
import fixture from './fixtures/tjek-offers.json';
import { cookFrom, fillDinners, libraryFoods, onHandKey, rankByOffers } from '../src/lib/suggest';
import { findTimers, formatClock } from '../src/lib/timers';
import type { Recipe } from '../src/lib/types';
import { translateName } from '../src/lib/translateName';
import { parseIngredient, parseIngredientLines } from '../src/lib/units';

import { dailyKcal, dayNutrition, validProfile } from '../src/lib/goal';

const p = (s: string) => {
  const { qty, qtyMax, unit, name, header } = parseIngredient(s);
  return { qty, qtyMax, unit, name, header };
};

describe('parseIngredient', () => {
  it('parses English lines', () => {
    expect(p('1 1/2 cups all-purpose flour')).toMatchObject({ qty: 1.5, unit: 'cup', name: 'all-purpose flour' });
    expect(p('½ tsp salt')).toMatchObject({ qty: 0.5, unit: 'tsp', name: 'salt' });
    expect(p('2 large eggs')).toMatchObject({ qty: 2, unit: undefined, name: 'large eggs' });
    expect(p('200g butter, softened')).toMatchObject({ qty: 200, unit: 'g', name: 'butter, softened' });
    expect(p('2-3 tbsp olive oil')).toMatchObject({ qty: 2, qtyMax: 3, unit: 'tbsp', name: 'olive oil' });
    expect(p('- 1 cup of milk')).toMatchObject({ qty: 1, unit: 'cup', name: 'milk' });
    expect(p('8 fl oz cream')).toMatchObject({ qty: 8, unit: 'floz', name: 'cream' });
    expect(p('Salt to taste')).toMatchObject({ qty: undefined, name: 'Salt to taste' });
  });
  it('does not mistake words for units', () => {
    expect(p('2 lemons')).toMatchObject({ qty: 2, unit: undefined, name: 'lemons' });
    expect(p('3 garlic cloves')).toMatchObject({ qty: 3, unit: undefined, name: 'garlic cloves' });
    expect(p('1 can chickpeas')).toMatchObject({ qty: 1, unit: 'can', name: 'chickpeas' });
  });
  it('parses Danish lines', () => {
    expect(p('2 spsk smør')).toMatchObject({ qty: 2, unit: 'tbsp', name: 'smør' });
    expect(p('1,5 dl mælk')).toMatchObject({ qty: 1.5, unit: 'dl', name: 'mælk' });
    expect(p('1 tsk. salt')).toMatchObject({ qty: 1, unit: 'tsp', name: 'salt' });
    expect(p('2 fed hvidløg')).toMatchObject({ qty: 2, unit: 'clove', name: 'hvidløg' });
    expect(p('500 g hakket oksekød')).toMatchObject({ qty: 500, unit: 'g', name: 'hakket oksekød' });
  });
  it('parses Lithuanian lines', () => {
    expect(p('200 g miltų')).toMatchObject({ qty: 200, unit: 'g', name: 'miltų' });
    expect(p('2 v. š. cukraus')).toMatchObject({ qty: 2, unit: 'tbsp', name: 'cukraus' });
    expect(p('1 a.š. druskos')).toMatchObject({ qty: 1, unit: 'tsp', name: 'druskos' });
    expect(p('3 vnt. kiaušinių')).toMatchObject({ qty: 3, unit: 'piece', name: 'kiaušinių' });
    expect(p('1 stiklinė pieno')).toMatchObject({ qty: 1, unit: 'cup', name: 'pieno' });
    expect(p('2 skiltelės česnako')).toMatchObject({ qty: 2, unit: 'clove', name: 'česnako' });
  });
  it('detects section headers', () => {
    expect(p('For the sauce:')).toMatchObject({ header: true, name: 'For the sauce' });
  });
  it('keeps the raw line', () => {
    expect(parseIngredientLines(['• 2 cups flour', '', '  1 egg '])).toHaveLength(2);
    expect(parseIngredient('• 2 cups flour').raw).toBe('2 cups flour');
  });
});

describe('food matching', () => {
  it('prefers the most specific food', () => {
    expect(matchFood('extra virgin olive oil')?.id).toBe('oliveoil');
    expect(matchFood('brown sugar')?.id).toBe('brownsugar');
    expect(matchFood('coconut milk')?.id).toBe('coconutmilk');
    expect(matchFood('sweet potatoes')?.id).toBe('sweetpotato');
  });
  it('matches Danish and Lithuanian names', () => {
    expect(matchFood('hvedemel')?.id).toBe('flour');
    expect(matchFood('hakket oksekød')?.id).toBe('mincedbeef');
    expect(matchFood('miltų')?.id).toBe('flour');
    expect(matchFood('kiaušinių')?.id).toBe('egg');
    expect(matchFood('grietinėlės')?.id).toBe('cream');
    expect(matchFood('grietinės')?.id).toBe('sourcream');
    expect(matchFood('alyvuogių aliejaus')?.id).toBe('oliveoil');
    expect(matchFood('burokėlių')?.id).toBe('beetroot');
  });
  it('does not match inside other words', () => {
    expect(matchFood('melon')?.id).toBeUndefined();
    expect(matchFood('watermelon')).toBeUndefined();
  });
  it('assigns aisles', () => {
    expect(aisleFor('2 red onions')).toBe('produce');
    expect(aisleFor('smør')).toBe('dairy');
    expect(aisleFor('druskos')).toBe('spices');
    expect(aisleFor('dishwasher tablets')).toBe('other');
  });
});

describe('conversion', () => {
  const metric = { system: 'metric' as const, useDl: false };
  it('converts US units to metric', () => {
    expect(convertQty(1, 'lb', 'beef', metric)).toEqual({ qty: 455, unit: 'g' });
    expect(convertQty(8, 'oz', 'pasta', metric)).toEqual({ qty: 225, unit: 'g' });
    expect(convertQty(1, 'cup', 'milk', metric)).toEqual({ qty: 240, unit: 'ml' });
    expect(convertQty(1, 'cup', 'milk', { system: 'metric', useDl: true })).toEqual({ qty: 2.5, unit: 'dl' });
  });
  it('converts cups of dry goods to grams', () => {
    expect(convertQty(2, 'cup', 'all-purpose flour', metric)).toEqual({ qty: 250, unit: 'g' });
    expect(convertQty(1, 'cup', 'sugar', metric)).toEqual({ qty: 200, unit: 'g' });
  });
  it('converts metric to US', () => {
    expect(convertQty(240, 'ml', 'milk', { system: 'us', useDl: false })).toEqual({ qty: 1, unit: 'cup' });
    expect(convertQty(454, 'g', 'beef', { system: 'us', useDl: false })).toEqual({ qty: 1, unit: 'lb' });
  });
  it('formats quantities', () => {
    expect(formatQty(1.5, 'cup', 'en')).toBe('1 ½');
    expect(formatQty(0.5, 'tsp', 'en')).toBe('½');
    expect(formatQty(2.5, 'dl', 'da')).toBe('2,5');
    expect(formatQty(4.5, undefined, 'lt')).toBe('4 ½');
    expect(formatQty(3, undefined, 'en')).toBe('3');
  });
  it('leaves the original line alone when nothing changes', () => {
    const ing = parseIngredient('2 spsk smør');
    expect(displayIngredient(ing, { scale: 1, system: 'metric', useDl: true, lang: 'en' })).toBe('2 spsk smør');
  });
  it('scales and converts for display', () => {
    const flour = parseIngredient('1 cup flour');
    expect(displayIngredient(flour, { scale: 2, system: 'metric', useDl: false, lang: 'en' })).toBe('250 g flour');
    const eggs = parseIngredient('3 eggs');
    expect(displayIngredient(eggs, { scale: 1.5, system: 'original', useDl: false, lang: 'en' })).toBe('4 ½ eggs');
    const milk = parseIngredient('2 cups milk');
    expect(displayIngredient(milk, { scale: 1, system: 'metric', useDl: true, lang: 'da' })).toBe('5 dl milk');
    const range = parseIngredient('2-3 tbsp olive oil');
    expect(displayIngredient(range, { scale: 2, system: 'original', useDl: false, lang: 'en' })).toBe('4–6 tbsp olive oil');
  });
  it('converts oven temperatures', () => {
    expect(convertTemperatures('Bake at 350°F for 20 minutes', 'metric')).toBe('Bake at 175 °C for 20 minutes');
    expect(convertTemperatures('Preheat oven to 400 degrees F.', 'metric')).toBe('Preheat oven to 205 °C.');
    expect(convertTemperatures('Bag ved 200 °C', 'us')).toBe('Bag ved 400 °F');
    expect(convertTemperatures('Bake at 350°F', 'original')).toBe('Bake at 350°F');
  });
});

describe('nutrition estimate', () => {
  it('sums known ingredients and reports unknown ones', () => {
    const ings = parseIngredientLines(['200 g flour', '2 eggs', '1 tbsp olive oil', '1 pinch salt', '1 dragon fruit']);
    const n = estimateNutrition(ings, 2);
    // flour 728 + eggs 143 + oil ~119
    expect(n.total.kcal).toBeGreaterThan(950);
    expect(n.total.kcal).toBeLessThan(1030);
    expect(n.perServing.kcal).toBe(Math.round(n.total.kcal / 2));
    expect(n.missing).toEqual(['dragon fruit']);
  });
  it('ignores seasoning without amounts', () => {
    const n = estimateNutrition(parseIngredientLines(['Salt to taste', '100 g rice']), 1);
    expect(n.missing).toEqual([]);
    expect(n.total.kcal).toBe(360);
  });
});

describe('timers', () => {
  it('finds durations in three languages', () => {
    expect(findTimers('Simmer for 10-12 minutes, then rest 1 hour.').map((t) => t.seconds)).toEqual([600, 3600]);
    expect(findTimers('Bag i 25 min. ved 200 grader').map((t) => t.seconds)).toEqual([1500]);
    expect(findTimers('Kepkite 45 minutes, palikite 1 val.').map((t) => t.seconds)).toEqual([2700, 3600]);
    expect(findTimers('Add 2 tsk salt')).toEqual([]);
  });
  it('formats clocks', () => {
    expect(formatClock(75)).toBe('1:15');
    expect(formatClock(3725)).toBe('1:02:05');
  });
});

describe('parseRecipeText', () => {
  it('parses a headed recipe', () => {
    const d = parseRecipeText(`Banana pancakes
Fluffy and quick.
Serves 4

Ingredients:
- 2 bananas
- 2 eggs
- 1 cup flour

Method
1. Mash the bananas and whisk in the eggs.
2. Fold in the flour and fry until golden.

#pancakes #breakfast`);
    expect(d.title).toBe('Banana pancakes');
    expect(d.servings).toBe(4);
    expect(d.ingredients).toEqual(['2 bananas', '2 eggs', '1 cup flour']);
    expect(d.steps).toEqual(['Mash the bananas and whisk in the eggs.', 'Fold in the flour and fry until golden.']);
    expect(d.description).toBe('Fluffy and quick.');
  });
  it('parses Danish and Lithuanian headings', () => {
    const da = parseRecipeText('Frikadeller\nIngredienser\n500 g hakket svinekød\n1 løg\nFremgangsmåde\nRør farsen sammen.\nSteg i smør.');
    expect(da.ingredients).toHaveLength(2);
    expect(da.steps).toHaveLength(2);
    const lt = parseRecipeText('Šaltibarščiai\nIngredientai:\n1 l kefyro\n2 agurkai\nGaminimas:\nViską sumaišykite.');
    expect(lt.title).toBe('Šaltibarščiai');
    expect(lt.ingredients).toEqual(['1 l kefyro', '2 agurkai']);
    expect(lt.steps).toEqual(['Viską sumaišykite.']);
  });
  it('parses a caption without headings', () => {
    const d = parseRecipeText(`Creamy tomato pasta 🍝
200 g pasta
1 can chopped tomatoes
100 ml cream
Boil the pasta until al dente while the sauce simmers.
Stir everything together and serve with basil.`);
    expect(d.title).toBe('Creamy tomato pasta 🍝');
    expect(d.ingredients).toHaveLength(3);
    expect(d.steps).toHaveLength(2);
  });
});

describe('importer', () => {
  const html = `<html lang="en"><head><meta property="og:site_name" content="Test Kitchen">
<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"WebSite","name":"x"},
{"@type":["Recipe"],"name":"Lemon &amp; Herb Chicken","description":"<p>Bright and easy.</p>","image":{"url":"/img/chicken.jpg"},
"recipeYield":["4","4 servings"],"prepTime":"PT15M","totalTime":"PT1H","recipeCategory":"Dinner","keywords":"chicken, lemon",
"recipeIngredient":["4 chicken thighs","1 lemon","2 tbsp olive oil"],
"recipeInstructions":[{"@type":"HowToSection","name":"Cook","itemListElement":[{"@type":"HowToStep","text":"Season the chicken."},{"@type":"HowToStep","text":"Roast at 400°F for 45 minutes."}]}],
"nutrition":{"@type":"NutritionInformation","calories":"420 kcal","proteinContent":"32 g"}}]}</script></head><body></body></html>`;
  it('extracts a schema.org recipe', () => {
    const d = extractJsonLdRecipe(html, 'https://example.com/recipes/chicken')!;
    expect(d.title).toBe('Lemon & Herb Chicken');
    expect(d.description).toBe('Bright and easy.');
    expect(d.image).toBe('https://example.com/img/chicken.jpg');
    expect(d.servings).toBe(4);
    expect(d.prepMin).toBe(15);
    expect(d.cookMin).toBe(45);
    expect(d.ingredients).toHaveLength(3);
    expect(d.steps).toEqual(['Season the chicken.', 'Roast at 400°F for 45 minutes.']);
    expect(d.mealTypes).toEqual(['dinner']);
    expect(d.nutrition).toMatchObject({ kcal: 420, protein: 32 });
    expect(d.sourceName).toBe('Test Kitchen');
  });
  it('falls back to a social caption', () => {
    const page = `<html><head><meta property="og:title" content="Cook on Instagram">
<meta property="og:description" content="1,234 likes, 56 comments - cook on May 1, 2026: &quot;Garlic noodles&#10;200 g noodles&#10;4 cloves garlic&#10;2 tbsp soy sauce&#10;Boil the noodles then toss everything in a hot pan.&quot;"></head></html>`;
    const r = importFromHtml(page, 'https://www.instagram.com/reel/abc/');
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.via).toBe('caption');
      expect(r.draft.title).toBe('Garlic noodles');
      expect(r.draft.ingredients).toHaveLength(3);
    }
  });
  it('reports pages without a recipe', () => {
    const r = importFromHtml('<html><head><title>Hello</title></head><body>Nothing here</body></html>', 'https://example.com');
    expect(r.ok).toBe(false);
  });
  it('has small helpers that behave', () => {
    expect(isoDurationToMinutes('PT1H30M')).toBe(90);
    expect(isSocialUrl('https://www.tiktok.com/@a/video/1')).toBe(true);
    expect(isSocialUrl('https://www.valdemarsro.dk/frikadeller/')).toBe(false);
    expect(firstUrl('Look at this https://vm.tiktok.com/abc/ wow')).toBe('https://vm.tiktok.com/abc/');
    expect(unwrapSocialCaption('5 likes - a on May 1: "Hello there"')).toBe('Hello there');
  });
});

describe('scaling polish', () => {
  const o = { system: 'original' as const, useDl: false, lang: 'en' as const };
  it('rolls metric amounts over when scaled', () => {
    expect(displayIngredient(parseIngredient('500 g minced pork'), { ...o, scale: 2 })).toBe('1 kg minced pork');
    expect(displayIngredient(parseIngredient('600 ml stock'), { ...o, scale: 2 })).toBe('1.2 l stock');
  });
  it('keeps English nouns in agreement with the amount', () => {
    expect(displayIngredient(parseIngredient('1 onion'), { ...o, scale: 2 })).toBe('2 onions');
    expect(displayIngredient(parseIngredient('1 large egg, beaten'), { ...o, scale: 3 })).toBe('3 large eggs, beaten');
    expect(displayIngredient(parseIngredient('1 tomato'), { ...o, scale: 2 })).toBe('2 tomatoes');
    expect(displayIngredient(parseIngredient('1 bay leaf'), { ...o, scale: 2 })).toBe('2 bay leaves');
    expect(displayIngredient(parseIngredient('2 eggs'), { ...o, scale: 0.5 })).toBe('1 egg');
    expect(displayIngredient(parseIngredient('4 eggs'), { ...o, scale: 0.5 })).toBe('2 eggs');
  });
  it('leaves other languages exactly as written', () => {
    expect(displayIngredient(parseIngredient('1 løg'), { ...o, lang: 'da', contentLang: 'da', scale: 2 })).toBe('2 løg');
    expect(displayIngredient(parseIngredient('1 svogūnas'), { ...o, lang: 'en', contentLang: 'lt', scale: 2 })).toBe('2 svogūnas');
  });
  it('uses measuring-set fractions for cups', () => {
    expect(formatQty(200 / 240, 'cup', 'en')).toBe('⅞');
  });
});

describe('store offers', () => {
  const now = Date.parse('2026-11-11T12:00:00Z');
  it('searches under the Danish name of an ingredient', () => {
    expect(offerQuery('minced beef')).toBe('hakket oksekød');
    expect(offerQuery('500 g pieno'.replace('500 g ', ''))).toBe('mælk');
    expect(offerQuery('hakket oksekød')).toBe('hakket oksekød');
    expect(offerQuery('piskefløde')).toBe('piskefløde');
    expect(offerQuery('dishwasher tablets')).toBe('dishwasher tablets');
  });
  it('reads real API offers, with a per-kilo price', () => {
    const offers = parseOffers(fixture);
    expect(offers.length).toBe(12);
    const first = offers[0];
    expect(first.store).toBe('Lidl');
    expect(first.price).toBe(29.95);
    expect(first.unitPrice).toEqual({ value: 74.88, unit: 'kg' });
  });
  it('keeps one relevant, current offer per store, cheapest per kilo first', () => {
    const picked = pickOffers(parseOffers(fixture), 'minced beef', 'hakket oksekød', now);
    expect(picked.length).toBeGreaterThan(2);
    expect(new Set(picked.map((o) => o.store)).size).toBe(picked.length);
    const prices = picked.map((o) => o.unitPrice?.value ?? Infinity);
    expect([...prices].sort((a, b) => a - b)).toEqual(prices);
  });
  it('drops expired offers and near-misses', () => {
    const offers = parseOffers([
      { id: 'a', heading: 'Løgismose økologisk kefir', pricing: { price: 18, currency: 'DKK' }, branding: { name: 'Netto' }, run_till: '2026-12-01T00:00:00+0000' },
      { id: 'b', heading: 'Arla letmælk', pricing: { price: 9, currency: 'DKK' }, branding: { name: 'Netto' }, run_till: '2026-11-01T00:00:00+0000' },
      { id: 'c', heading: 'Arla sødmælk', pricing: { price: 11, pre_price: 14, currency: 'DKK' }, branding: { name: 'føtex' }, run_till: '2026-12-01T00:00:00+0000' },
    ]);
    const picked = pickOffers(offers, 'milk', 'mælk', now);
    expect(picked.map((o) => o.id)).toEqual(['c']);
    expect(picked[0].prePrice).toBe(14);
  });
  it('ranks stores by how much of the list they cover', () => {
    const o = (store: string) => ({ id: store, heading: 'x', price: 1, currency: 'DKK', store });
    expect(storeCoverage({ a: [o('Netto'), o('Lidl')], b: [o('Netto')], c: [] })[0]).toEqual({ store: 'Netto', items: 2 });
    expect(formatPrice(39, 'DKK')).toBe('39 kr.');
    expect(formatPrice(29.95, 'DKK')).toBe('29,95 kr.');
  });
});

describe('foods named in a step', () => {
  it('lists them in order and keeps only the most specific name', () => {
    expect(foodsMentioned('Boil the potatoes, then slice the cucumber and add olive oil.')).toEqual(['potato', 'cucumber', 'oliveoil']);
    expect(foodsMentioned('Kog kartoflerne i saltet vand, og skær agurkerne i tern.')).toEqual(['potato', 'water', 'cucumber']);
    expect(foodsMentioned('Bulves virkite pasūdytame vandenyje.')).toEqual(['potato', 'water']);
    expect(foodsMentioned('Stir well and serve.')).toEqual([]);
  });
});

describe('social posts', () => {
  it('reads the whole Instagram caption from the embed page', () => {
    const html = `<div class="EmbeddedMedia"><img class="EmbeddedMediaImage" alt="x" src="https://cdn.example/p.jpg?a=1&amp;b=2"/></div>
<div class="Caption"><a class="CaptionUsername" href="https://www.instagram.com/cook/" target="_blank">cook</a><br /><br />Garlic noodles<br />200 g noodles<br />4 cloves garlic<br />2 tbsp soy sauce<br /><br />Boil the noodles, then toss with <a href="/x/">&#064;someone</a>&#39;s sauce.<div class="CaptionComments"><a class="CaptionCommentsExpand">View all 29 comments</a></div></div>`;
    const post = parseInstagramEmbed(html)!;
    expect(post.author).toBe('cook');
    expect(post.image).toBe('https://cdn.example/p.jpg?a=1&b=2');
    expect(post.text.split('\n')).toEqual(['Garlic noodles', '200 g noodles', '4 cloves garlic', '2 tbsp soy sauce', "Boil the noodles, then toss with @someone's sauce."]);
    expect(parseRecipeText(post.text).ingredients).toHaveLength(3);
  });
  it('reads the full YouTube description', () => {
    const html = `<meta property="og:title" content="Best pancakes"><script>var x = {"shortDescription":"Ingredients:\\n2 eggs\\n1 cup flour\\n\\nMethod:\\nMix \\"gently\\" and fry.","ownerChannelName":"Home Cook"};</script>`;
    const post = parseYouTubeWatch(html)!;
    expect(post.title).toBe('Best pancakes');
    expect(post.author).toBe('Home Cook');
    expect(post.text).toContain('Mix "gently" and fry.');
    expect(parseRecipeText(post.text).ingredients).toEqual(['2 eggs', '1 cup flour']);
  });
  it('reads a TikTok caption and recognises post links', () => {
    expect(parseTikTokOEmbed({ title: 'Quick ramen #food', author_name: 'chef' })).toMatchObject({ text: 'Quick ramen #food', author: 'chef' });
    expect(parseTikTokOEmbed({ html: '<iframe>' })).toBeUndefined();
    expect(instagramShortcode('https://www.instagram.com/reel/CUbHfhpswxt/?igsh=abc')).toBe('CUbHfhpswxt');
    expect(instagramShortcode('https://www.instagram.com/someone/p/CUbHfhpswxt/')).toBe('CUbHfhpswxt');
    expect(youtubeId('https://youtu.be/dQw4w9WgXcQ?si=x')).toBe('dQw4w9WgXcQ');
    expect(youtubeId('https://www.youtube.com/shorts/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(youtubeId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3')).toBe('dQw4w9WgXcQ');
  });
});

describe('facebook posts', () => {
  it('reads the whole post, including the part behind "See more"', () => {
    const html = `<div class="_1"><div data-testid="post_message" class="_5pbx userContent _3576" data-ft="x"><p>Creamy chicken</p><p>500 g chicken<br /> 2 dl cream<span class="text_exposed_hide">...</span><span class="text_exposed_show"><br /> 1 onion</span></p><div class="text_exposed_show"><p>Fry the chicken, add the cream and simmer for 10 minutes.</p></div><span class="text_exposed_link"><a class="see_more_link" href="#">See more</a></span></div></div><div class="_2162">1.3K</div>`;
    const post = parseFacebookEmbed(html)!;
    expect(post.text).not.toContain('See more');
    expect(post.text).not.toContain('...');
    expect(post.text).not.toContain('1.3K');
    const draft = parseRecipeText(post.text);
    expect(draft.title).toBe('Creamy chicken');
    expect(draft.ingredients).toEqual(['500 g chicken', '2 dl cream', '1 onion']);
    expect(draft.steps).toEqual(['Fry the chicken, add the cream and simmer for 10 minutes.']);
  });
  it('returns nothing for an unavailable post', () => {
    expect(parseFacebookEmbed('<div>This Facebook post is no longer available.</div>')).toBeUndefined();
  });
});

describe('ingredient names in the app language', () => {
  const m = { measured: true };
  it('translates known foods with the right word form', () => {
    expect(translateName('minced pork', 'da', m)).toBe('hakket svinekød');
    expect(translateName('minced pork', 'lt', m)).toBe('maltos kiaulienos');
    expect(translateName('flour', 'lt', m)).toBe('miltų');
    expect(translateName('eggs', 'da', { measured: false, qty: 2 })).toBe('æg');
    expect(translateName('onion', 'da', { measured: false, qty: 3 })).toBe('løg');
    expect(translateName('carrot', 'da', { measured: false, qty: 3 })).toBe('gulerødder');
    expect(translateName('kiaušiniai', 'en', { measured: false, qty: 4 })).toBe('eggs');
    expect(translateName('hvedemel', 'en', m)).toBe('flour');
  });
  it('inflects Lithuanian counts', () => {
    const egg = (qty: number) => translateName('egg', 'lt', { measured: false, qty });
    expect([egg(1), egg(2), egg(9), egg(10), egg(12), egg(21), egg(1.5)]).toEqual([
      'kiaušinis', 'kiaušiniai', 'kiaušiniai', 'kiaušinių', 'kiaušinių', 'kiaušinis', 'kiaušinio',
    ]);
  });
  it('keeps words it cannot translate, in brackets', () => {
    expect(translateName('fresh eggs', 'da', { measured: false, qty: 2 })).toBe('æg (fresh)');
    expect(translateName('butter, softened', 'da', m)).toBe('smør (softened)');
    expect(translateName('Fresh basil', 'lt', { measured: false })).toBe('Bazilikas');
  });
  it('leaves names alone when already in the language, unknown, or a different product', () => {
    expect(translateName('smør', 'da', m)).toBeUndefined();
    expect(translateName('dragon fruit', 'da', m)).toBeUndefined();
    expect(translateName('thyme', 'da', m)).toBeUndefined();
    expect(translateName('shallots', 'lt', m)).toBeUndefined();
    expect(translateName('is', 'en', m, 'en')).toBeUndefined();
  });
  it('shows whole ingredient lines translated', () => {
    const o = { scale: 1, system: 'original' as const, useDl: false };
    expect(displayIngredient(parseIngredient('500 g minced pork'), { ...o, lang: 'da', nameLang: 'da', contentLang: 'en' })).toBe('500 g hakket svinekød');
    expect(displayIngredient(parseIngredient('3 tbsp flour'), { ...o, lang: 'lt', nameLang: 'lt', contentLang: 'en' })).toBe('3 v. š. miltų');
    expect(displayIngredient(parseIngredient('2 eggs'), { ...o, lang: 'lt', nameLang: 'lt', contentLang: 'en' })).toBe('2 kiaušiniai');
    expect(displayIngredient(parseIngredient('1 løg'), { ...o, lang: 'en', nameLang: 'en', contentLang: 'da', scale: 2 })).toBe('2 onions');
    expect(displayIngredient(parseIngredient('2 spsk smør'), { ...o, lang: 'da', nameLang: 'da', contentLang: 'da' })).toBe('2 spsk smør');
    expect(displayIngredient(parseIngredient('1 tsp thyme'), { ...o, lang: 'da', nameLang: 'da', contentLang: 'en' })).toBe('1 tsk thyme');
    expect(displayIngredient(parseIngredient('1 tsp thyme'), { ...o, lang: 'da', contentLang: 'en' })).toBe('1 tsp thyme');
  });
});

describe('amount written after the name', () => {
  it('reads the amount wherever the line puts it', () => {
    expect(p('Turmeric – 100 g')).toMatchObject({ qty: 100, unit: 'g', name: 'Turmeric' });
    expect(p('Ciberžolė: 2 vnt.')).toMatchObject({ qty: 2, unit: 'piece', name: 'Ciberžolė' });
    expect(p('Lemons (3)')).toMatchObject({ qty: 3, unit: undefined, name: 'Lemons' });
    expect(p('Ginger 50 g')).toMatchObject({ qty: 50, unit: 'g', name: 'Ginger' });
    expect(p('Juodieji pipirai - 1 a. š.')).toMatchObject({ qty: 1, unit: 'tsp', name: 'Juodieji pipirai' });
    expect(p('Apelsinai – 2-3 vnt')).toMatchObject({ qty: 2, qtyMax: 3, unit: 'piece', name: 'Apelsinai' });
    expect(p('Vand 1,5 l')).toMatchObject({ qty: 1.5, unit: 'l', name: 'Vand' });
  });
  it('does not invent an amount', () => {
    expect(p('Vitamin B 12').qty).toBeUndefined();
    expect(p('Salt to taste').qty).toBeUndefined();
    expect(p('Olive oil for frying').qty).toBeUndefined();
  });
  it('scales such lines', () => {
    const o = { scale: 2, system: 'original' as const, useDl: false, lang: 'en' as const };
    expect(displayIngredient(parseIngredient('Turmeric – 100 g'), o)).toBe('200 g Turmeric');
    expect(displayIngredient(parseIngredient('Lemons (3)'), o)).toBe('6 Lemons');
    expect(displayIngredient(parseIngredient('Turmeric – 100 g'), { ...o, scale: 1 })).toBe('Turmeric – 100 g');
  });
});

describe('suggestions', () => {
  const mk = (id: string, title: string, lines: string[], extra: Partial<Recipe> = {}): Recipe => ({
    id, title, servings: 2, ingredients: parseIngredientLines(lines), steps: ['Cook.'], tags: [], mealTypes: ['dinner'],
    favorite: false, cookbookIds: [], createdAt: 1, updatedAt: 1, ...extra,
  });
  const soup = mk('soup', 'Potato soup', ['500 g potatoes', '1 onion', '2 dl cream', '1 tsp salt']);
  const omelette = mk('om', 'Omelette', ['3 eggs', '1 onion', '20 g butter', '1 pinch salt']);
  const kage = mk('kage', 'Æblekage', ['4 æbler', '200 g hvedemel', '100 g smør', '2 æg']);
  const all = [soup, omelette, kage];

  it('ranks recipes by what is missing, across languages', () => {
    const have = ['eggs', 'butter', 'onion'].map((x) => onHandKey(x)!);
    const res = cookFrom(all, have, ['salt']);
    expect(res.map((m) => m.recipe.id)).toEqual(['om', 'kage', 'soup']);
    expect(res[0]).toMatchObject({ have: 4, total: 4, uses: 3 });
    expect(res[0].missing).toEqual([]);
    expect(res[1].missing.map((i) => i.name)).toEqual(['æbler', 'hvedemel']);
    expect(cookFrom(all, [], ['salt'])).toEqual([]);
    expect(cookFrom(all, [onHandKey('dragon fruit')!], [])).toEqual([]);
  });
  it('fills only empty dinners and prefers recipes that share fresh ingredients', () => {
    const dates = ['2026-11-16', '2026-11-17', '2026-11-18'];
    const plan = [{ id: 'p', date: '2026-11-16', slot: 'dinner' as const, recipeId: 'soup' }];
    const picks = fillDinners(all, dates, plan, () => 0);
    expect(picks.map((p) => p.date)).toEqual(['2026-11-17', '2026-11-18']);
    // The omelette shares the onion with Monday's soup, so it comes first.
    expect(picks.map((p) => p.recipeId)).toEqual(['om', 'kage']);
    expect(fillDinners(all, ['2026-11-16'], plan)).toEqual([]);
    expect(fillDinners([], dates, [])).toEqual([]);
  });
  it('holds back a recipe cooked recently or rated low when suggesting dinners', () => {
    const now = Date.parse('2026-11-16');
    const two = all.filter((r) => r.id === 'om' || r.id === 'kage');
    const recent = two.map((r) => (r.id === 'om' ? { ...r, lastCookedAt: now - 3 * 86_400_000 } : r));
    expect(fillDinners(recent, ['2026-11-17'], [], () => 0, now)[0].recipeId).toBe('kage');
    const disliked = two.map((r) => (r.id === 'om' ? { ...r, rating: 1 } : r));
    expect(fillDinners(disliked, ['2026-11-17'], [], () => 0, now)[0].recipeId).toBe('kage');
    const loved = two.map((r) => (r.id === 'kage' ? { ...r, rating: 5 } : r));
    expect(fillDinners(loved, ['2026-11-17'], [], () => 0, now)[0].recipeId).toBe('kage');
  });
  it('finds the foods to check for offers and ranks recipes by them', () => {
    const foods = libraryFoods(all, ['salt']);
    expect(foods.filter((f) => f.count === 2).map((f) => f.id)).toEqual(['butter', 'egg', 'onion']);
    expect(foods.find((f) => f.id === 'salt')).toBeUndefined();
    const ranked = rankByOffers(all, new Set(['butter', 'egg', 'potato']));
    expect(ranked.map((r) => [r.recipe.id, r.foods.length])).toEqual([['kage', 2], ['om', 2], ['soup', 1]]);
  });
});

describe('calorie target', () => {
  const base = { sex: 'm' as const, age: 35, heightCm: 180, weightKg: 80, activity: 'light' as const, aim: 'keep' as const };
  it('follows the Mifflin-St Jeor equation, rounded to 50', () => {
    // 800 + 1125 - 175 + 5 = 1755 resting; x 1.375 = 2413
    expect(dailyKcal(base)).toBe(2400);
    expect(dailyKcal({ ...base, aim: 'lose' })).toBe(1900);
    expect(dailyKcal({ ...base, aim: 'gain' })).toBe(2700);
    // 600 + 1031.25 - 200 - 161 = 1270.25; x 1.2 = 1524
    expect(dailyKcal({ sex: 'f', age: 40, heightCm: 165, weightKg: 60, activity: 'low', aim: 'keep' })).toBe(1500);
  });
  it('never goes below the floor, and rejects implausible input', () => {
    expect(dailyKcal({ sex: 'f', age: 70, heightCm: 150, weightKg: 45, activity: 'low', aim: 'lose' })).toBe(1200);
    expect(validProfile(base)).toBe(true);
    expect(validProfile({ ...base, age: 9 })).toBe(false);
    expect(validProfile({ ...base, weightKg: undefined })).toBe(false);
  });
  it('adds up one serving of each planned recipe and says what it left out', () => {
    const r = (id: string, extra: object) => ({ id, title: id, servings: 2, ingredients: [], steps: [], tags: [], mealTypes: [], favorite: false, cookbookIds: [], createdAt: 0, updatedAt: 0, ...extra });
    const byId = new Map([
      ['a', r('a', { nutrition: { kcal: 500, protein: 30, carbs: 40, fat: 20 } })],
      ['b', r('b', { nutrition: { kcal: 300, protein: 10, carbs: 30, fat: 12 } })],
      ['c', r('c', {})],
    ]);
    const e = (recipeId?: string) => ({ id: String(recipeId), date: '2026-12-11', slot: 'dinner' as const, recipeId });
    const day = dayNutrition([e('a'), e('b'), e('c'), e(undefined)], byId as never);
    expect(day).toMatchObject({ kcal: 800, protein: 40, uncounted: 2, partial: false });
  });
});
