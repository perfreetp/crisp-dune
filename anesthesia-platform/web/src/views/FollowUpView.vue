<template>
  <div>
    <h2 class="page-title">术后随访（24h / 48h）</h2>
    <p class="page-sub">复苏随访护士在术后 24 小时、48 小时分别填写镇痛 NRS 评分与恶心呕吐（PONV）情况</p>

    <div class="followup-grid">
      <div class="card">
        <div class="form-row">
          <label>麻醉记录单</label>
          <select v-model="form.recordId" @change="prefill">
            <option :value="0" disabled>请选择</option>
            <option v-for="r in records" :key="r.id" :value="r.id">
              #{{ r.id }} {{ r.patient.name }} · {{ r.patient.ward }} · {{ r.anesthesiaType }}
            </option>
          </select>
        </div>

        <div class="form-row">
          <label>随访时间窗</label>
          <div class="flex">
            <label class="radio-pill">
              <input type="radio" value="H24" v-model="form.window" style="width:auto" @change="prefill" />
              术后 24 小时
            </label>
            <label class="radio-pill">
              <input type="radio" value="H48" v-model="form.window" style="width:auto" @change="prefill" />
              术后 48 小时
            </label>
          </div>
        </div>

        <div class="form-row">
          <label>镇痛评分（NRS 0–10）：<strong class="pain-num">{{ form.painScore }}</strong> 分</label>
          <input v-model.number="form.painScore" type="range" min="0" max="10" step="1" />
          <div class="range-scale">
            <span>0 无痛</span><span>3 轻度</span><span>7 重度</span><span>10 剧痛</span>
          </div>
        </div>

        <div class="form-row">
          <label>恶心呕吐（PONV）</label>
          <div class="checkbox-group">
            <span
              v-for="g in PONU_OPTIONS"
              :key="g.value"
              class="checkbox-pill"
              :class="{ on: form.ponu === g.value, red: form.ponu === 'SEVERE' && g.value === 'SEVERE' }"
              @click="form.ponu = g.value"
            >{{ g.label }}</span>
          </div>
        </div>

        <div class="form-row">
          <label>备注（处置/随访说明）</label>
          <textarea v-model="form.note" placeholder="如：已予昂丹司琼 8mg 静注，症状缓解"></textarea>
        </div>

        <button class="btn primary" :disabled="saving || !form.recordId" @click="submit">
          {{ saving ? '提交中…' : '提交随访' }}
        </button>
        <p v-if="error" class="error-text">{{ error }}</p>
        <p v-if="hint" class="ok-text">{{ hint }}</p>
      </div>

      <div class="card">
        <h3 style="margin-top:0">已完成随访</h3>
        <div class="flex" style="margin-bottom:10px">
          <button class="btn small" :class="{ primary: filter === '' }" @click="setFilter('')">全部</button>
          <button class="btn small" :class="{ primary: filter === 'H24' }" @click="setFilter('H24')">24h</button>
          <button class="btn small" :class="{ primary: filter === 'H48' }" @click="setFilter('H48')">48h</button>
        </div>
        <table>
          <thead><tr><th>患者</th><th>时间窗</th><th>镇痛</th><th>PONV</th><th>护士</th></tr></thead>
          <tbody>
            <tr v-for="f in followUps" :key="f.id">
              <td>{{ f.patient.name }}<div class="muted" style="font-size:11px">#{{ f.recordId }}</div></td>
              <td><span class="tag blue">{{ f.window === 'H24' ? '24h' : '48h' }}</span></td>
              <td><strong :class="painClass(f.painScore)">{{ f.painScore }} 分</strong></td>
              <td><span class="tag" :class="ponuClass(f.ponu)">{{ ponuLabel(f.ponu) }}</span></td>
              <td>{{ f.nurseName }}</td>
            </tr>
            <tr v-if="!followUps.length"><td colspan="5" class="empty">暂无随访记录</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { followUpApi, recordApi } from '@/api';
import { ApiError } from '@/api/http';
import type { AnesthesiaRecord, FollowUp, FollowUpWindow, PainScale, PonuGrade } from '@/types/api-types';

const records = ref<AnesthesiaRecord[]>([]);
const followUps = ref<FollowUp[]>([]);
const filter = ref<'' | FollowUpWindow>('');
const saving = ref(false);
const error = ref('');
const hint = ref('');

const form = reactive({
  recordId: 0,
  window: 'H24' as FollowUpWindow,
  painScore: 2 as PainScale,
  ponu: 'NONE' as PonuGrade,
  note: '',
});

const PONU_OPTIONS: { value: PonuGrade; label: string }[] = [
  { value: 'NONE', label: '无' },
  { value: 'MILD', label: '轻度恶心' },
  { value: 'MODERATE', label: '呕吐（可控）' },
  { value: 'SEVERE', label: '严重/持续呕吐' },
];
function ponuLabel(v: PonuGrade) { return PONU_OPTIONS.find((o) => o.value === v)?.label ?? v; }
function ponuClass(v: PonuGrade) { return { NONE: 'green', MILD: 'blue', MODERATE: 'amber', SEVERE: 'red' }[v]; }
function painClass(score: number) { return score <= 3 ? 'pass-text' : score <= 6 ? 'warn-text' : 'err-text'; }

async function loadRecords() {
  records.value = (await recordApi.list()).filter((r) => r.status !== 'PLANNED');
}
async function loadFollowUps() {
  followUps.value = await followUpApi.list(filter.value || undefined);
}

function setFilter(w: '' | FollowUpWindow) {
  filter.value = w;
  void loadFollowUps();
}

/** 同一记录同一时间窗已有随访时回填，实现"一份随访可修订" */
async function prefill() {
  if (!form.recordId) return;
  const existed = followUps.value.find((f) => f.recordId === form.recordId && f.window === form.window);
  if (existed) {
    form.painScore = existed.painScore;
    form.ponu = existed.ponu;
    form.note = existed.note;
    hint.value = `该患者 ${form.window === 'H24' ? '24h' : '48h'} 随访已存在，提交将更新原记录`;
  } else {
    form.painScore = 2;
    form.ponu = 'NONE';
    form.note = '';
    hint.value = '';
  }
}

async function submit() {
  error.value = '';
  hint.value = '';
  saving.value = true;
  try {
    await followUpApi.create({
      recordId: form.recordId,
      window: form.window,
      painScore: form.painScore,
      ponu: form.ponu,
      note: form.note,
    });
    hint.value = '随访已保存';
    await loadFollowUps();
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : '提交失败';
  } finally {
    saving.value = false;
  }
}

onMounted(async () => {
  await Promise.all([loadRecords(), loadFollowUps()]);
});
</script>

<style scoped>
.followup-grid { display: grid; grid-template-columns: 420px 1fr; gap: 16px; align-items: start; }
.radio-pill { display: flex; align-items: center; gap: 6px; border: 1px solid var(--line); border-radius: 999px; padding: 7px 14px; font-size: 13px; cursor: pointer; }
.radio-pill:has(input:checked) { background: var(--primary-soft); border-color: var(--primary); color: var(--primary); font-weight: 600; }
.pain-num { color: var(--primary); font-size: 18px; }
.range-scale { display: flex; justify-content: space-between; font-size: 11px; color: var(--muted); margin-top: 4px; }
.ok-text { color: var(--green); font-size: 12px; margin-top: 6px; }
.pass-text { color: var(--green); }
.warn-text { color: var(--amber); }
.err-text { color: var(--red); }
.checkbox-pill.red.on { background: var(--red-soft); border-color: var(--red); color: var(--red); }
</style>
