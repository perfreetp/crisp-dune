<template>
  <div>
    <h2 class="page-title">术中麻醉记录</h2>
    <p class="page-sub">按时间轴记录给药与生命体征；轮询间隔可调，多页签/多请求行为可在右下角请求面板观察</p>

    <div class="card" style="margin-bottom:16px">
      <div class="flex" style="flex-wrap:wrap">
        <label class="muted" style="font-weight:600">选择麻醉记录单</label>
        <select v-model="recordId" style="width:340px" @change="onRecordChange">
          <option :value="0" disabled>请选择</option>
          <option v-for="r in records" :key="r.id" :value="r.id">
            #{{ r.id }} {{ r.patient.name }} · {{ r.anesthesiaType }} · {{ statusText(r.status) }}
          </option>
        </select>

        <label class="muted" style="font-weight:600;margin-left:12px">刷新间隔</label>
        <select v-model.number="intervalSec" style="width:110px">
          <option :value="0">手动</option>
          <option :value="3">3 秒</option>
          <option :value="5">5 秒</option>
          <option :value="10">10 秒</option>
          <option :value="30">30 秒</option>
        </select>
        <button class="btn small" @click="refreshNow">立即刷新</button>
        <span class="muted" style="font-size:12px">
          （相同参数 800ms 内的重复轮询会被合并；下次自动刷新 {{ countdown }}s）
        </span>

        <div style="margin-left:auto" class="flex">
          <button v-if="timeline?.record.status === 'PLANNED'" class="btn primary" @click="changeStatus('START')">开始记录</button>
          <button v-if="timeline?.record.status === 'INTRAOP'" class="btn danger" @click="changeStatus('FINISH')">结束手术</button>
          <span v-if="timeline" class="tag" :class="recordStatusClass(timeline.record.status)">
            {{ statusText(timeline.record.status) }}
          </span>
        </div>
      </div>
    </div>

    <template v-if="timeline">
      <div class="intraop-grid">
        <!-- 录入区 -->
        <div class="card">
          <h3>事件录入</h3>
          <div class="tabs">
            <button class="tab" :class="{ on: tab === 'vitals' }" @click="tab = 'vitals'">生命体征</button>
            <button class="tab" :class="{ on: tab === 'med' }" @click="tab = 'med'">给药</button>
          </div>

          <div v-if="tab === 'vitals'">
            <div class="vitals-grid">
              <div class="form-row" v-for="f in VITAL_FIELDS" :key="f.key">
                <label>{{ f.label }}</label>
                <input v-model.number="vitalsForm[f.key]" type="number" :placeholder="f.unit" />
              </div>
            </div>
            <div class="form-row">
              <label>备注</label>
              <input v-model="vitalsForm.note" placeholder="如：诱导后、气腹建立" />
            </div>
            <button class="btn primary" @click="submitVitals">记录体征</button>
          </div>

          <div v-else>
            <div class="form-row">
              <label>药品（目录走版本化缓存）</label>
              <select v-model="medForm.drugId">
                <option :value="0" disabled>请选择药品</option>
                <optgroup v-for="group in drugGroups" :key="group.category" :label="group.category">
                  <option v-for="d in group.items" :key="d.id" :value="d.id">
                    {{ d.name }}（{{ d.spec }}）
                  </option>
                </optgroup>
              </select>
            </div>
            <div class="vitals-grid">
              <div class="form-row">
                <label>剂量</label>
                <input v-model.number="medForm.dose" type="number" step="0.1" />
              </div>
              <div class="form-row">
                <label>单位</label>
                <input :value="selectedDrug?.unit || ''" readonly />
              </div>
              <div class="form-row">
                <label>给药途径</label>
                <select v-model="medForm.route">
                  <option>IV</option><option>IM</option><option>SC</option><option>INH</option><option>PO</option>
                </select>
              </div>
            </div>
            <div class="form-row">
              <label>备注</label>
              <input v-model="medForm.note" placeholder="如：诱导镇痛" />
            </div>
            <button class="btn primary" @click="submitMed">记录给药</button>
          </div>
          <p v-if="entryError" class="error-text">{{ entryError }}</p>
        </div>

        <!-- 时间轴 -->
        <div class="card">
          <div class="flex-between">
            <h3 style="margin:0">时间轴</h3>
            <span class="muted" style="font-size:12px">服务器时间 {{ timeline.serverTime.slice(11, 19) }}</span>
          </div>
          <div class="timeline">
            <div v-if="!mergedEvents.length" class="empty">暂无事件，录入后将按时间显示</div>
            <div v-for="ev in mergedEvents" :key="ev.key" class="tl-row" :class="ev.kind">
              <div class="tl-time">{{ ev.time.slice(11, 16) }}</div>
              <div class="tl-dot"></div>
              <div class="tl-content">
                <template v-if="ev.kind === 'med'">
                  <strong>💊 {{ ev.drugName }}</strong>
                  <span class="muted">{{ ev.dose }} {{ ev.unit }} · {{ ev.route }} {{ ev.note ? `· ${ev.note}` : '' }}</span>
                </template>
                <template v-else>
                  <strong>🫀 生命体征</strong>
                  <span class="muted">
                    HR {{ fmt(ev.hr) }} | BP {{ fmt(ev.sbp) }}/{{ fmt(ev.dbp) }} |
                    SpO₂ {{ fmt(ev.spo2) }}% | RR {{ fmt(ev.rr) }} | EtCO₂ {{ fmt(ev.etco2) }}
                    {{ ev.note ? `· ${ev.note}` : '' }}
                  </span>
                </template>
              </div>
            </div>
          </div>
        </div>
      </div>
    </template>

    <div v-else class="card empty">请选择一条麻醉记录单开始术中记录</div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { recordApi } from '@/api';
import { useDictStore } from '@/stores/dict';
import { ApiError } from '@/api/http';
import type { AnesthesiaRecord, TimelineBundle } from '@/types/api-types';

const dict = useDictStore();
const records = ref<AnesthesiaRecord[]>([]);
const recordId = ref(0);
const timeline = ref<TimelineBundle | null>(null);
const intervalSec = ref(5);
const countdown = ref(0);
const tab = ref<'vitals' | 'med'>('vitals');
const entryError = ref('');

let timer: ReturnType<typeof setInterval> | null = null;
let ticker: ReturnType<typeof setInterval> | null = null;

const VITAL_FIELDS = [
  { key: 'hr', label: '心率 HR', unit: '次/分' },
  { key: 'sbp', label: '收缩压 SBP', unit: 'mmHg' },
  { key: 'dbp', label: '舒张压 DBP', unit: 'mmHg' },
  { key: 'spo2', label: 'SpO₂', unit: '%' },
  { key: 'rr', label: '呼吸 RR', unit: '次/分' },
  { key: 'etco2', label: 'EtCO₂', unit: 'mmHg' },
] as const;

const vitalsForm = reactive({ hr: null as number | null, sbp: null, dbp: null, spo2: null, rr: null, etco2: null, note: '' });
const medForm = reactive({ drugId: 0, dose: null as number | null, route: 'IV', note: '' });

const selectedDrug = computed(() => dict.drugById(medForm.drugId));
const drugGroups = computed(() => {
  const map = new Map<string, typeof dict.drugs>();
  for (const d of dict.drugs) {
    if (!map.has(d.category)) map.set(d.category, []);
    map.get(d.category)!.push(d);
  }
  return [...map.entries()].map(([category, items]) => ({ category, items }));
});

interface MergedEvent {
  key: string; kind: 'med' | 'vitals'; time: string;
  drugName?: string; dose?: number; unit?: string; route?: string;
  hr?: number | null; sbp?: number | null; dbp?: number | null; spo2?: number | null;
  rr?: number | null; etco2?: number | null; note?: string;
}
const mergedEvents = computed<MergedEvent[]>(() => {
  if (!timeline.value) return [];
  const meds: MergedEvent[] = timeline.value.medications.map((m) => ({
    key: `med-${m.id}`, kind: 'med', time: m.eventTime,
    drugName: m.drugName, dose: m.dose, unit: m.unit, route: m.route, note: m.note,
  }));
  const vitals: MergedEvent[] = timeline.value.vitals.map((v) => ({
    key: `vit-${v.id}`, kind: 'vitals', time: v.eventTime,
    hr: v.hr, sbp: v.sbp, dbp: v.dbp, spo2: v.spo2, rr: v.rr, etco2: v.etco2, note: v.note,
  }));
  return [...meds, ...vitals].sort((a, b) => (a.time < b.time ? 1 : -1));
});

function fmt(v: number | null | undefined) { return v ?? '—'; }
function statusText(s: string) { return { PLANNED: '待开始', INTRAOP: '术中', COMPLETED: '已结束' }[s] || s; }
function recordStatusClass(s: string) { return { PLANNED: 'gray', INTRAOP: 'green', COMPLETED: 'blue' }[s] || 'gray'; }

async function loadRecords() {
  records.value = await recordApi.list();
  if (!recordId.value && records.value.length) {
    const intra = records.value.find((r) => r.status === 'INTRAOP');
    recordId.value = (intra || records.value[0]).id;
    await refreshNow();
  }
}

async function onRecordChange() {
  await refreshNow();
}

async function refreshNow() {
  if (!recordId.value) return;
  try {
    timeline.value = await recordApi.timeline(recordId.value);
    countdown.value = intervalSec.value;
  } catch (e) {
    entryError.value = e instanceof ApiError ? e.message : '刷新失败';
  }
}

function setupTimer() {
  if (timer) clearInterval(timer);
  if (ticker) clearInterval(ticker);
  countdown.value = intervalSec.value;
  if (intervalSec.value > 0) {
    // 轮询请求本身也经过统一请求层：同参数 800ms 内重复触发会被合并
    timer = setInterval(refreshNow, intervalSec.value * 1000);
    ticker = setInterval(() => { countdown.value = Math.max(0, countdown.value - 1); }, 1000);
  }
}
watch(intervalSec, setupTimer);

async function submitVitals() {
  entryError.value = '';
  try {
    await recordApi.addVitals(recordId.value, {
      eventTime: new Date().toISOString(),
      hr: vitalsForm.hr, sbp: vitalsForm.sbp, dbp: vitalsForm.dbp,
      spo2: vitalsForm.spo2, rr: vitalsForm.rr, etco2: vitalsForm.etco2,
      note: vitalsForm.note,
    });
    vitalsForm.note = '';
    await refreshNow();
  } catch (e) { entryError.value = e instanceof ApiError ? e.message : '录入失败'; }
}

async function submitMed() {
  entryError.value = '';
  if (!medForm.drugId || medForm.dose == null) { entryError.value = '请选择药品并填写剂量'; return; }
  try {
    await recordApi.addMedication(recordId.value, {
      eventTime: new Date().toISOString(),
      drugId: medForm.drugId, dose: medForm.dose, route: medForm.route, note: medForm.note,
    });
    medForm.dose = null; medForm.note = '';
    await refreshNow();
  } catch (e) { entryError.value = e instanceof ApiError ? e.message : '录入失败'; }
}

async function changeStatus(action: 'START' | 'FINISH') {
  await recordApi.changeStatus(recordId.value, action);
  await loadRecords();
  await refreshNow();
}

onMounted(async () => {
  await dict.ensure();
  await loadRecords();
  setupTimer();
});
onBeforeUnmount(() => {
  if (timer) clearInterval(timer);
  if (ticker) clearInterval(ticker);
});
</script>

<style scoped>
.intraop-grid { display: grid; grid-template-columns: 380px 1fr; gap: 16px; align-items: start; }
.tabs { display: flex; gap: 6px; margin-bottom: 16px; }
.tab { border: 1px solid var(--line); background: #fff; padding: 7px 16px; border-radius: 8px; cursor: pointer; font-size: 13px; }
.tab.on { background: var(--primary); color: #fff; border-color: var(--primary); font-weight: 600; }
.vitals-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
.vitals-grid .form-row { margin-bottom: 10px; }
.timeline { margin-top: 14px; max-height: 62vh; overflow-y: auto; }
.tl-row { display: grid; grid-template-columns: 56px 18px 1fr; gap: 6px; padding: 8px 0; position: relative; }
.tl-time { font-variant-numeric: tabular-nums; color: var(--muted); font-size: 12px; padding-top: 2px; }
.tl-dot { width: 10px; height: 10px; border-radius: 50%; margin-top: 5px; justify-self: center; }
.tl-row.med .tl-dot { background: var(--purple); }
.tl-row.vitals .tl-dot { background: var(--primary); }
.tl-row::before { content: ''; position: absolute; left: 64px; top: 18px; bottom: -8px; width: 2px; background: var(--line); }
.tl-row:last-child::before { display: none; }
.tl-content { display: flex; flex-direction: column; gap: 2px; font-size: 13px; }
</style>
