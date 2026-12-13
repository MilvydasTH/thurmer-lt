import { expect, it, vi } from 'vitest';
vi.mock('@react-native-async-storage/async-storage', () => ({ default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} } }));
vi.mock('../src/data/foodImages', () => ({ FOOD_IMAGES: {} }));
vi.mock('../src/data/sampleImages', () => ({ imageSource: () => undefined, SAMPLE_IMAGE_KEYS: {} }));
it('keeps the cart private when sharing is off', async () => {
  const { useStore } = await import('../src/store');
  const st = () => useStore.getState();
  st().joinFamily({ code: 'ABCDEFGHJK', name: 'F', members: [] } as never, 'm1', 'Me', false);
  st().updateSettings({ shareCart: false });
  st().addGroceries([{ name: 'milk', aisle: 'dairy' } as never]);
  expect(st().cartDirty).toEqual([]);
  const mine = st().groceries[0].id;
  st().applyFamilySync({ sent: [], sentDeletes: [], sentItems: [], cursor: 1, family: { code: 'ABCDEFGHJK', name: 'F', members: [] } as never,
    changes: [{ id: 'x1', updatedAt: 5, item: { id: 'x1', name: 'beer', aisle: 'drinks', checked: false, createdAt: 5 } } as never] });
  expect(st().groceries.map((g) => g.id)).toEqual([mine]);
  st().removeGroceries([mine]);
  expect(st().cartGone).toEqual([]);
  st().updateSettings({ shareCart: true });
  st().addGroceries([{ name: 'eggs', aisle: 'dairy' } as never]);
  expect(st().cartDirty.length).toBe(1);
});
