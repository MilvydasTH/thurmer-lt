import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, TextInput, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AddRecipeSheet, RecipeCard, matchesQuery, totalMinutes } from '@/components/recipe-bits';
import { Btn, Chip, Empty, Header, IconBtn, Screen, Txt } from '@/components/ui';
import { useT, type Key } from '@/i18n';
import { MEAL_TYPES, type MealType, type Recipe } from '@/lib/types';
import { useStore } from '@/store';
import { MAX_WIDTH, radius, space, useColors } from '@/theme';

type Filter = 'all' | 'favorites' | MealType;
type Sort = 'newest' | 'az' | 'quick' | 'rated' | 'stale';
const SORTS: Sort[] = ['newest', 'az', 'quick', 'rated', 'stale'];

const QUICK_ADD: { key: string; mode?: 'link' | 'text' | 'photo'; icon: React.ComponentProps<typeof Ionicons>['name']; label: Key; a11y: Key }[] = [
  { key: 'link', mode: 'link', icon: 'link', label: 'quick_link', a11y: 'add_from_link' },
  { key: 'text', mode: 'text', icon: 'clipboard-outline', label: 'import_tab_text', a11y: 'add_from_text' },
  { key: 'photo', mode: 'photo', icon: 'camera-outline', label: 'import_tab_photo', a11y: 'add_from_photo' },
  { key: 'write', icon: 'create-outline', label: 'quick_write', a11y: 'add_manual' },
];

export default function RecipesScreen() {
  const t = useT();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const recipes = useStore((s) => s.recipes);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [adding, setAdding] = useState(false);
  const [quick, setQuick] = useState(false);
  const [sort, setSort] = useState<Sort>('newest');

  const usedMeals = useMemo(() => MEAL_TYPES.filter((m) => recipes.some((r) => r.mealTypes.includes(m))), [recipes]);
  const list = useMemo(() => {
    const kept = recipes.filter((r) => {
      if (filter === 'favorites' && !r.favorite) return false;
      if (filter !== 'all' && filter !== 'favorites' && !r.mealTypes.includes(filter)) return false;
      // "Quick" needs a known time; a recipe with none is not claimed to be fast.
      if (quick && !(totalMinutes(r) > 0 && totalMinutes(r) <= 30)) return false;
      return matchesQuery(r, q);
    });
    const time = (r: Recipe) => totalMinutes(r) || Infinity;
    const by: Record<Sort, (a: Recipe, b: Recipe) => number> = {
      newest: (a, b) => b.createdAt - a.createdAt,
      az: (a, b) => a.title.localeCompare(b.title),
      quick: (a, b) => time(a) - time(b),
      rated: (a, b) => (b.rating ?? 0) - (a.rating ?? 0),
      // Never cooked first, then the ones cooked longest ago.
      stale: (a, b) => (a.lastCookedAt ?? 0) - (b.lastCookedAt ?? 0),
    };
    return [...kept].sort(by[sort]);
  }, [recipes, q, filter, quick, sort]);

  const columns = Math.min(width, MAX_WIDTH) >= 620 ? 3 : 2;
  // Pad the last row so cards keep their column width.
  const rows = useMemo(() => {
    const out: (Recipe | null)[] = [...list];
    while (out.length % columns !== 0) out.push(null);
    return out;
  }, [list, columns]);

  return (
    <Screen>
      <Header large title={t('recipes_title')} right={
          <>
            <IconBtn name="basket-outline" onPress={() => router.push('/cook-from')} label={t('cookfrom_title')} />
            <IconBtn name="add-circle" size={30} color={c.primary} onPress={() => setAdding(true)} label={t('add_recipe')} />
          </>
        } />
      {recipes.length > 0 ? (
        <View style={{ paddingHorizontal: space.lg, gap: space.sm, paddingBottom: space.sm }}>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: space.sm,
              backgroundColor: c.card,
              borderRadius: radius.md,
              borderWidth: 1,
              borderColor: c.border,
              paddingHorizontal: space.md,
            }}>
            <Ionicons name="search" size={18} color={c.sub} />
            <TextInput
              value={q}
              onChangeText={setQ}
              placeholder={t('recipes_search')}
              placeholderTextColor={c.sub}
              accessibilityLabel={t('recipes_search')}
              autoCorrect={false}
              style={{ flex: 1, minHeight: 44, fontSize: 16, color: c.text }}
            />
            {q ? (
              <Pressable onPress={() => setQ('')} accessibilityRole="button" accessibilityLabel={t('clear')} hitSlop={8}>
                <Ionicons name="close-circle" size={18} color={c.sub} />
              </Pressable>
            ) : null}
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
            <Chip label={t('filter_all')} selected={filter === 'all'} onPress={() => setFilter('all')} />
            <Chip label={t(`sort_${sort}` as Key)} icon="swap-vertical" onPress={() => setSort(SORTS[(SORTS.indexOf(sort) + 1) % SORTS.length])} />
            <Chip label={t('filter_quick')} icon="time-outline" selected={quick} onPress={() => setQuick(!quick)} />
            <Chip label={t('favorites')} icon="heart" selected={filter === 'favorites'} onPress={() => setFilter('favorites')} />
            {usedMeals.map((m) => (
              <Chip key={m} label={t(`meal_${m}` as Key)} selected={filter === m} onPress={() => setFilter(filter === m ? 'all' : m)} />
            ))}
          </ScrollView>
        </View>
      ) : null}

      <FlatList
        key={columns}
        data={rows}
        numColumns={columns}
        keyExtractor={(r, i) => r?.id ?? `pad-${i}`}
        columnWrapperStyle={{ gap: space.md }}
        contentContainerStyle={{ padding: space.lg, paddingTop: space.sm, gap: space.md, paddingBottom: insets.bottom + 96 }}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item }) => (item ? <RecipeCard recipe={item} /> : <View style={{ flex: 1 }} />)}
        ListHeaderComponent={
          // The ways to add a recipe, always in view at the top of the list rather than behind the + button.
          <View style={{ gap: space.sm }}>
            <Pressable
              onPress={() => router.push('/cook-from')}
              accessibilityRole="button"
              testID="open-cook-from"
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: space.md,
                padding: space.md,
                borderRadius: radius.lg,
                backgroundColor: c.accentSoft,
                opacity: pressed ? 0.7 : 1,
                marginBottom: space.sm,
              })}>
              <Ionicons name="basket-outline" size={24} color={c.accent} />
              <View style={{ flex: 1 }}>
                <Txt v="h3">{t('cookfrom_title')}</Txt>
                <Txt v="small">{t('cookfrom_teaser')}</Txt>
              </View>
              <Ionicons name="chevron-forward" size={18} color={c.sub} />
            </Pressable>
            <Txt v="label">{t('add_recipe')}</Txt>
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              {QUICK_ADD.map((q) => (
                <Pressable
                  key={q.key}
                  onPress={() => {
                    if (q.mode) return router.push({ pathname: '/import', params: { mode: q.mode } });
                    useStore.getState().setDraft(null);
                    router.push('/recipe/edit');
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={t(q.a11y)}
                  testID={`quick-${q.key}`}
                  style={({ pressed }) => ({
                    flex: 1,
                    alignItems: 'center',
                    gap: 6,
                    paddingVertical: space.md,
                    borderRadius: radius.lg,
                    backgroundColor: c.primarySoft,
                    opacity: pressed ? 0.7 : 1,
                  })}>
                  <Ionicons name={q.icon} size={24} color={c.primary} />
                  <Txt v="small" color={c.text} numberOfLines={1} style={{ fontWeight: '700' }}>
                    {t(q.label)}
                  </Txt>
                </Pressable>
              ))}
            </View>
          </View>
        }
        ListEmptyComponent={
          recipes.length === 0 ? (
            <Empty icon="restaurant-outline" title={t('recipes_empty_title')} body={t('recipes_empty_body')}>
              <Btn title={t('add_recipe')} icon="add" onPress={() => setAdding(true)} />
            </Empty>
          ) : (
            <Empty icon="search-outline" title={t('recipes_none_found')} />
          )
        }
      />
      <AddRecipeSheet visible={adding} onClose={() => setAdding(false)} />
    </Screen>
  );
}
