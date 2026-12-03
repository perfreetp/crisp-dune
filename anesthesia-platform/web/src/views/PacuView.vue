<template>
  <div>
    <h2 class="page-title">PACU 复苏评估与出室结论</h2>
    <p class="page-sub">复苏随访护士按 Aldrete 评分（5 项 × 0–2 分）评估，≥9 分方可开具出室结论</p>

    <div class="pacu-grid">
      <div class="card">
        <div class="form-row">
          <label>选择麻醉记录单</label>
          <select v-model="recordId" @change="onRecordChange">
            <option :value="0" disabled>请选择</option>
            <option v-for="r in records" :key="r.id" :value="r.id">
              #{{ r.id }} {{ r.patient.name }} · {{ r.anesthesiaType }} · {{ statusText(r.status) }}
            </option>
          </select>
        </div>

        <div v-if="existing" class="existing-box">
          <div class="flex-between">
            <strong>当前复苏单 #{{ existing.id }}</strong>
            <span class="tag" :class="existing.dischargedAt ? 'green' : 'amber'">
              {{ existing.dischargedAt ? '已出室' : '复苏观察中' }}
            </span>
          </div>
          <p class="muted" style="margin:8px 0 0;font-size:12.5px">{{ existing.conclusion }}</p>
          <p class="muted" style="margin:6px 0 0;font-size:12px">护士：{{ existing.nurseName }} · 更新于 {{ existing.updatedAt }}</p>
        </div>

        <h3 style="margin-top:18px">Aldrete 评分</h3>
        <table>
          <thead>
            <tr><th>评估项</th><th style="width:170px">选择（0 / 1 / 2 分）</th><th style="width:60px">得分</th></tr>
          </thead>
          <tbody>
            <tr v-for="dim in DIMENSIONS" :key="dim.key">
              <td>
                <strong>{{ dim.label }}</strong>
                <div class="muted" style="font-size:12px">{{ dim.desc }}</div>
              </td>
              <td>
                <div class="score-pills">
                  <span
                    v-for="opt in dim.options"
                    :key="opt.score"
                    class="checkbox-pill"
                    :class="{ on: form[dim.key] === opt.score }"
                    @click="form[dim.key] = opt.score"
                  >{{ opt.score }} · {{ opt.text }}</span>
                </div>
              </td>
              <td><strong class="score-num">{{ form[dim.key] }}</strong></td>
            </tr>
          </tbody>
        </table>

        <div class="total-bar">
          <span>总分</span>
          <span class="total-score" :class="totalScore >= 9 ? 'pass' : 'wait'">{{ totalScore }} / 10</span>
          <span class="tag" :class="totalScore >= 9 ? 'green' : 'amber'">
            {{ totalScore >= 9 ? '符合出室标准' : '需继续复苏观察' }}
          </span>
        </div>

        <div class="form-row mt16">
          <label>出室结论（护士补充意见，系统会附加自动判定）</label>
          <textarea v-model="form.conclusion" placeholder="如：生命体征平稳，清醒拔管，无明显疼痛及恶心呕吐"></textarea>
        </div>
        <label class="flex" style="gap:8px;margin-bottom:14px">
          <input type="checkbox" v-model="form.discharge" :disabled="totalScore < 9" style="width:auto" />
          <span>同时办理出室（仅 ≥9 分可用）</span>
        </label>
        <button class="btn primary" :disabled="saving || !recordId" @click="submit">
          {{ saving ? '提交中…' : '提交 Aldrete 评估' }}
        </button>
        <p v-if="error" class="error-text">{{ error }}</p>
      </div>

      <div class="card">
        <h3 style="margin-top:0">复苏记录列表</h3>
        <table>
          <thead><tr><th>患者</th><th>评分</th><th>状态</th><th>护士</th></tr></thead>
          <tbody>
            <tr v-for="p in pacuList" :key="p.id">
              <td>{{ p.patient.name }}<div class="muted" style="font-size:11px">#{{ p.recordId }}</div></td>
              <td><strong :class="p.totalScore >= 9 ? 'pass-text' : 'wait-text'">{{ p.totalScore }}</strong></td>
              <td><span class="tag" :class="p.dischargedAt ? 'green' : 'amber'">{{ p.dischargedAt ? '已出室' : '观察中' }}</span></td>
              <td>{{ p.nurseName }}</td>
            </tr>
            <tr v-if="!pacuList.length"><td colspan="4" class="empty">暂无复苏记录</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { pacuApi, recordApi } from '@/api';
import { ApiError } from '@/api/http';
import type { AldreteLevel, AnesthesiaRecord, PacuRecord } from '@/types/api-types';

const records = ref<AnesthesiaRecord[]>([]);
const pacuList = ref<PacuRecord[]>([]);
const existing = ref<PacuRecord | null>(null);
const recordId = ref(0);
const saving = ref(false);
const error = ref('');

const DIMENSIONS: { key: 'activity' | 'respiration' | 'circulation' | 'consciousness' | 'spo2Score'; label: string; desc: string; options: { score: AldreteLevel; text: string }[] }[] = [
  { key: 'activity', label: '活动力', desc: '四肢活动能力', options: [{ score: 2, text: '四肢自主活动' }, { score: 1, text: '两肢活动' }, { score: 0, text: '不能活动' }] },
  { key: 'respiration', label: '呼吸', desc: '深呼吸与咳嗽能力', options: [{ score: 2, text: '能深呼吸咳嗽' }, { score: 1, text: '呼吸浅受限' }, { score: 0, text: '窒息/需辅助' }] },
  { key: 'circulation', label: '循环', desc: '血压与麻醉前基线偏差', options: [{ score: 2, text: '波动 ±20% 内' }, { score: 1, text: '波动 ±20–50%' }, { score: 0, text: '波动 >±50%' }] },
  { key: 'consciousness', label: '意识', desc: '清醒程度', options: [{ score: 2, text: '完全清醒' }, { score: 1, text: '呼之能应' }, { score: 0, text: '无反应' }] },
  { key: 'spo2Score', label: 'SpO₂', desc: '氧合维持情况', options: [{ score: 2, text: '吸空气 >92%' }, { score: 1, text: '需吸氧维持' }, { score: 0, text: '吸氧仍 <90%' }] },
];

const form = reactive({
  activity: 2 as AldreteLevel, respiration: 1 as AldreteLevel, circulation: 2 as AldreteLevel,
  consciousness: 1 as AldreteLevel, spo2Score: 2 as AldreteLevel,
  conclusion: '', discharge: false,
});

const totalScore = computed(() =>
  DIMENSIONS.reduce((sum, d) => sum + (form[d.key] as number), 0),
);

function statusText(s: string) { return { PLANNED: '待开始', INTRAOP: '术中', COMPLETED: '已结束' }[s] || s; }

async function loadRecords() {
  records.value = (await recordApi.list()).filter((r) => r.status !== 'PLANNED');
  pacuList.value = await pacuApi.list();
  if (records.value.length && !recordId.value) {
    recordId.value = records.value[0].id;
    await onRecordChange();
  }
}

async function onRecordChange() {
  existing.value = await pacuApi.byRecord(recordId.value);
  if (existing.value) {
    form.activity = existing.value.activity;
    form.respiration = existing.value.respiration;
    form.circulation = existing.value.circulation;
    form.consciousness = existing.value.consciousness;
    form.spo2Score = existing.value.spo2Score;
    form.conclusion = existing.value.conclusion.replace(/（系统判定：.*?）$/, '');
    form.discharge = !!existing.value.dischargedAt;
  }
}

async function submit() {
  error.value = '';
  saving.value = true;
  try {
    existing.value = await pacuApi.score({
      recordId: recordId.value,
      activity: form.activity, respiration: form.respiration, circulation: form.circulation,
      consciousness: form.consciousness, spo2Score: form.spo2Score,
      conclusion: form.conclusion, discharge: form.discharge,
    });
    pacuList.value = await pacuApi.list();
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : '提交失败';
  } finally {
    saving.value = false;
  }
}

onMounted(loadRecords);
</script>

<style scoped>
.pacu-grid { display: grid; grid-template-columns: 1fr 420px; gap: 16px; align-items: start; }
.score-pills { display: flex; flex-direction: column; gap: 5px; }
.score-num { font-size: 18px; color: var(--primary); }
.total-bar { display: flex; align-items: center; gap: 14px; background: #f7f9fc; border-radius: 10px; padding: 14px 16px; margin-top: 14px; }
.total-score { font-size: 26px; font-weight: 800; }
.total-score.pass { color: var(--green); }
.total-score.wait { color: var(--amber); }
.pass-text { color: var(--green); }
.wait-text { color: var(--amber); }
.existing-box { background: var(--primary-soft); border-radius: 10px; padding: 12px 14px; }
</style>
