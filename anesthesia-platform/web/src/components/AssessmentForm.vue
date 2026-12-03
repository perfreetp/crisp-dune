<template>
  <div class="assessment-form">
    <div class="form-row" v-if="!readonly">
      <label>ASA 分级（来自字典缓存）</label>
      <select v-model="local.asaGrade">
        <option v-for="a in dict.asa" :key="a.grade" :value="a.grade">
          {{ a.label }} — {{ a.description }}
        </option>
      </select>
    </div>
    <div v-else class="readonly-block">
      <span class="muted">ASA 分级：</span>
      <span class="tag blue">{{ asaLabel }}</span>
      <span class="muted" style="margin-left:8px">{{ asaDescription }}</span>
    </div>

    <div class="form-row">
      <label>气道评估（多选，来自字典缓存）</label>
      <div v-if="!readonly" class="checkbox-group">
        <span
          v-for="air in dict.airway"
          :key="air.code"
          class="checkbox-pill"
          :class="{ on: local.airwayCodes.includes(air.code) }"
          @click="toggleAirway(air.code)"
        >
          {{ air.label }}
        </span>
      </div>
      <div v-else class="readonly-block">
        <span v-for="code in local.airwayCodes" :key="code" class="tag purple" style="margin-right:6px">
          {{ dict.airwayByCode(code)?.label || code }}
        </span>
        <span v-if="!local.airwayCodes.length" class="muted">无特殊气道风险</span>
      </div>
    </div>

    <div class="form-row">
      <label>过敏史</label>
      <textarea v-if="!readonly" v-model="local.allergyHistory" placeholder="如：青霉素过敏（皮疹）；否认药物过敏请填“无”"></textarea>
      <div v-else class="readonly-block">{{ local.allergyHistory || '无' }}</div>
    </div>

    <div class="form-row">
      <label>麻醉方案（生成麻醉单）</label>
      <textarea v-if="!readonly" v-model="local.anesthesiaPlan" placeholder="麻醉方式、诱导/维持用药、气道管理要点"></textarea>
      <div v-else class="readonly-block">{{ local.anesthesiaPlan || '—' }}</div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, watch } from 'vue';
import { useDictStore } from '@/stores/dict';
import type { AsaGrade } from '@/types/api-types';

const props = defineProps<{
  form: {
    patientId: number;
    asaGrade: AsaGrade;
    airwayCodes: string[];
    allergyHistory: string;
    anesthesiaPlan: string;
  };
  readonly: boolean;
}>();

const dict = useDictStore();
// 本地副本：编辑模式下直接交互；只读模式仅用于渲染
const local = reactive({ ...props.form });
watch(
  () => props.form,
  (f) => Object.assign(local, f),
  { deep: true },
);
watch(local, (v) => {
  if (!props.readonly) Object.assign(props.form, v);
}, { deep: true });

function toggleAirway(code: string) {
  const idx = local.airwayCodes.indexOf(code);
  if (idx >= 0) local.airwayCodes.splice(idx, 1);
  else local.airwayCodes.push(code);
}

const asaLabel = computed(() => dict.asa.find((a) => a.grade === local.asaGrade)?.label ?? local.asaGrade);
const asaDescription = computed(() => dict.asa.find((a) => a.grade === local.asaGrade)?.description ?? '');
</script>

<style scoped>
.assessment-form { margin: 14px 0; }
.readonly-block {
  background: #f7f9fc; border: 1px solid var(--line); border-radius: 9px;
  padding: 10px 12px; font-size: 13px; line-height: 1.9; min-height: 40px;
}
</style>
