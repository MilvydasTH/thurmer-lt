import React, { useState } from 'react';
import { View } from 'react-native';

import { Btn, Field, Segmented, Sheet, Txt } from '@/components/ui';
import { useT, type Key } from '@/i18n';
import { dailyKcal, validProfile } from '@/lib/goal';
import type { CalorieProfile } from '@/lib/types';
import { useStore } from '@/store';
import { space, useColors } from '@/theme';

const num = (s: string) => {
  const n = Number(s.replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : undefined;
};

/** The daily calorie target: shows it, and opens a calculator or takes a number typed in directly. */
export function CalorieGoal() {
  const t = useT();
  const c = useColors();
  const goal = useStore((s) => s.settings.kcalGoal);
  const saved = useStore((s) => s.settings.calorieProfile);
  const update = useStore((s) => s.updateSettings);
  const [open, setOpen] = useState(false);
  const [p, setP] = useState<Partial<CalorieProfile>>(saved ?? { sex: 'f', activity: 'light', aim: 'keep' });
  const [age, setAge] = useState(saved ? String(saved.age) : '');
  const [height, setHeight] = useState(saved ? String(saved.heightCm) : '');
  const [weight, setWeight] = useState(saved ? String(saved.weightKg) : '');
  const [manual, setManual] = useState('');

  const profile = { ...p, age: num(age), heightCm: num(height), weightKg: num(weight) };
  const result = validProfile(profile) ? dailyKcal(profile) : undefined;
  const typed = num(manual);
  const typedOk = typed !== undefined && typed >= 800 && typed <= 6000;

  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <View style={{ flex: 1 }}>
          <Txt v="h3" testID="kcal-goal">
            {goal ? t('goal_value', { n: goal }) : t('goal_none')}
          </Txt>
          <Txt v="small">{t('goal_help')}</Txt>
        </View>
        <Btn variant="secondary" title={t(goal ? 'goal_change' : 'goal_set')} testID="goal-open" onPress={() => setOpen(true)} />
      </View>

      <Sheet visible={open} onClose={() => setOpen(false)} title={t('goal_title')}>
        <View style={{ gap: space.md }}>
          <Segmented value={p.sex ?? 'f'} onChange={(sex) => setP({ ...p, sex })} options={[{ value: 'f', label: t('goal_female') }, { value: 'm', label: t('goal_male') }]} />
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <View style={{ flex: 1 }}>
              <Field label={t('goal_age')} value={age} onChangeText={setAge} keyboardType="number-pad" testID="goal-age" />
            </View>
            <View style={{ flex: 1 }}>
              <Field label={t('goal_height')} value={height} onChangeText={setHeight} keyboardType="number-pad" testID="goal-height" />
            </View>
            <View style={{ flex: 1 }}>
              <Field label={t('goal_weight')} value={weight} onChangeText={setWeight} keyboardType="decimal-pad" testID="goal-weight" />
            </View>
          </View>
          <Txt v="label">{t('goal_activity')}</Txt>
          <Segmented
            value={p.activity ?? 'light'}
            onChange={(activity) => setP({ ...p, activity })}
            options={(['low', 'light', 'medium', 'high'] as const).map((a) => ({ value: a, label: t(`goal_act_${a}` as Key) }))}
          />
          <Txt v="small">{t(`goal_act_${p.activity ?? 'light'}_help` as Key)}</Txt>
          <Txt v="label">{t('goal_aim')}</Txt>
          <Segmented
            value={p.aim ?? 'keep'}
            onChange={(aim) => setP({ ...p, aim })}
            options={(['lose', 'keep', 'gain'] as const).map((a) => ({ value: a, label: t(`goal_aim_${a}` as Key) }))}
          />
          <View style={{ padding: space.md, borderRadius: 12, backgroundColor: c.primarySoft, gap: 4 }}>
            <Txt v="title" testID="goal-result">
              {result ? t('goal_value', { n: result }) : '—'}
            </Txt>
            <Txt v="small">{t('goal_disclaimer')}</Txt>
          </View>
          <Btn
            title={t('goal_use')}
            disabled={!result}
            testID="goal-save"
            onPress={() => {
              if (!result || !validProfile(profile)) return;
              update({ kcalGoal: result, calorieProfile: profile });
              setOpen(false);
            }}
          />
          <Txt v="label">{t('goal_manual')}</Txt>
          <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' }}>
            <View style={{ flex: 1 }}>
              <Field value={manual} onChangeText={setManual} keyboardType="number-pad" placeholder="2000" />
            </View>
            <Btn
              variant="secondary"
              title={t('save')}
              disabled={!typedOk}
              onPress={() => {
                update({ kcalGoal: Math.round(typed!) });
                setManual('');
                setOpen(false);
              }}
            />
          </View>
          {goal ? (
            <Btn
              variant="ghost"
              title={t('goal_remove')}
              onPress={() => {
                update({ kcalGoal: undefined });
                setOpen(false);
              }}
            />
          ) : null}
        </View>
      </Sheet>
    </>
  );
}
