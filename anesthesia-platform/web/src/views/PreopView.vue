<template>
  <div>
    <h2 class="page-title">术前评估与麻醉单</h2>
    <p class="page-sub">
      麻醉医生录入 ASA 分级、气道评估与过敏史，生成麻醉单后提交上级医生审签
      <span class="tag gray" style="margin-left:8px">字典版本 {{ dict.cacheVersion || '—' }}</span>
      <button class="btn small" style="margin-left:8px" @click="simulateRemoteDictChange">模拟后端字典变更（抬版本）</button>
    </p>

    <div class="preop-layout">
      <!-- 左：评估单列表 -->
      <div class="card list-pane">
        <div class="flex-between" style="margin-bottom:12px">
          <strong>评估单</strong>
          <select v-model="filterStatus" style="width:120px" @change="loadList">
            <option value="">全部状态</option>
            <option v-for="s in STATUS_OPTIONS" :key="s.value" :value="s.value">{{ s.label }}</option>
          </select>
        </div>
        <div v-if="loadingList" class="empty">加载中…</div>
        <div v-else-if="!list.length" class="empty">暂无评估单</div>
        <div
          v-for="item in list"
          :key="item.id"
          class="list-item"
          :class="{ on: selectedId === item.id }"
          @click="selectItem(item.id)"
        >
          <div class="flex-between">
            <strong>#{{ item.id }} {{ item.patient.name }}</strong>
            <span class="tag" :class="statusClass(item.status)">{{ statusLabel(item.status) }}</span>
          </div>
          <div class="muted" style="font-size:12px;margin-top:4px">
            {{ item.patient.ward }} · ASA {{ item.asaGrade || '—' }} · {{ item.createdByName }}
          </div>
        </div>
      </div>

      <!-- 右：详情/新建 -->
      <div class="card detail-pane">
        <div v-if="!selectedId" class="new-assessment">
          <h3>新建术前评估</h3>
          <div class="form-row">
            <label>选择患者</label>
            <select v-model="form.patientId">
              <option :value="0" disabled>请选择患者</option>
              <option v-for="p in patients" :key="p.id" :value="p.id">
                {{ p.name }}（{{ p.mrn }} · {{ p.ward }} · {{ p.surgeryName }}）
              </option>
            </select>
          </div>
          <AssessmentForm :form="form" :readonly="false" />
          <div class="flex">
            <button class="btn primary" :disabled="saving" @click="createAssessment">
              {{ saving ? '保存中…' : '保存为草稿' }}
            </button>
          </div>
          <p v-if="formError" class="error-text">{{ formError }}</p>
        </div>

        <template v-else-if="detail">
          <div class="flex-between">
            <h3 style="margin:0">评估单 #{{ detail.id }} — {{ detail.patient.name }}</h3>
            <span class="tag" :class="statusClass(detail.status)">{{ statusLabel(detail.status) }}</span>
          </div>
          <div class="patient-meta muted">
            {{ detail.patient.gender === 'M' ? '男' : '女' }} · {{ detail.patient.age }} 岁 ·
            病案号 {{ detail.patient.mrn }} · {{ detail.patient.diagnosis }} · 拟行 {{ detail.patient.surgeryName }}
          </div>

          <AssessmentForm :form="detailAsForm" :readonly="true" />

          <div v-if="detail.reviewComment" class="review-box">
            <strong>审签意见：</strong>{{ detail.reviewComment }}
          </div>

          <div class="action-bar">
            <template v-if="['DRAFT', 'REJECTED'].includes(detail.status)">
              <button class="btn primary" @click="submitAssessment">提交上级医生审签</button>
            </template>
            <template v-if="detail.status === 'SUBMITTED'">
              <button class="btn primary" @click="review(true)">审签通过</button>
              <button class="btn danger" @click="review(false)">驳回</button>
              <input v-model="reviewComment" placeholder="审签意见（驳回时必填）" style="max-width:280px" />
            </template>
            <button class="btn" @click="selectedId = 0">＋ 新建评估</button>
          </div>
          <p v-if="formError" class="error-text">{{ formError }}</p>
        </template>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { assessmentApi, patientApi } from '@/api';
import { useDictStore } from '@/stores/dict';
import { ApiError } from '@/api/http';
import AssessmentForm from '@/components/AssessmentForm.vue';
import type { PreopAssessment, AsaGrade } from '@/types/api-types';

const dict = useDictStore();
const list = ref<PreopAssessment[]>([]);
const patients = ref<{ id: number; name: string; mrn: string; ward: string; surgeryName: string }[]>([]);
const selectedId = ref(0);
const detail = ref<PreopAssessment | null>(null);
const filterStatus = ref('');
const loadingList = ref(false);
const saving = ref(false);
const formError = ref('');
const reviewComment = ref('');

const form = reactive({
  patientId: 0,
  asaGrade: 'II' as AsaGrade,
  airwayCodes: [] as string[],
  allergyHistory: '',
  anesthesiaPlan: '',
});

const detailAsForm = computed(() => ({
  patientId: detail.value?.patientId ?? 0,
  asaGrade: (detail.value?.asaGrade ?? 'II') as AsaGrade,
  airwayCodes: detail.value?.airwayCodes ?? [],
  allergyHistory: detail.value?.allergyHistory ?? '',
  anesthesiaPlan: detail.value?.anesthesiaPlan ?? '',
}));

const STATUS_OPTIONS = [
  { value: 'DRAFT', label: '草稿' },
  { value: 'SUBMITTED', label: '待审签' },
  { value: 'APPROVED', label: '已通过' },
  { value: 'REJECTED', label: '已驳回' },
];
function statusLabel(s: string) { return STATUS_OPTIONS.find((x) => x.value === s)?.label ?? s; }
function statusClass(s: string) {
  return { DRAFT: 'gray', SUBMITTED: 'amber', APPROVED: 'green', REJECTED: 'red' }[s] || 'gray';
}

async function loadList() {
  loadingList.value = true;
  try {
    list.value = await assessmentApi.list(filterStatus.value || undefined);
  } catch (e) {
    formError.value = errMsg(e);
  } finally {
    loadingList.value = false;
  }
}

async function loadPatients() {
  patients.value = await patientApi.list();
}

async function selectItem(id: number) {
  selectedId.value = id;
  detail.value = await assessmentApi.detail(id);
  reviewComment.value = '';
}

async function createAssessment() {
  formError.value = '';
  if (!form.patientId) { formError.value = '请选择患者'; return; }
  saving.value = true;
  try {
    const created = await assessmentApi.create({
      patientId: form.patientId,
      asaGrade: form.asaGrade,
      airwayCodes: form.airwayCodes,
      allergyHistory: form.allergyHistory,
      anesthesiaPlan: form.anesthesiaPlan,
    });
    await loadList();
    await selectItem(created.id);
  } catch (e) {
    formError.value = errMsg(e);
  } finally {
    saving.value = false;
  }
}

async function submitAssessment() {
  if (!detail.value) return;
  try {
    detail.value = await assessmentApi.submit(detail.value.id);
    await loadList();
  } catch (e) { formError.value = errMsg(e); }
}

async function review(approved: boolean) {
  if (!detail.value) return;
  if (!approved && !reviewComment.value.trim()) { formError.value = '驳回必须填写审签意见'; return; }
  try {
    detail.value = await assessmentApi.review(detail.value.id, { approved, comment: reviewComment.value });
    await loadList();
  } catch (e) { formError.value = errMsg(e); }
}

async function simulateRemoteDictChange() {
  await dict.bumpRemoteVersion();
  await dict.ensure(true); // 版本抬升 -> 缓存 key 失效 -> 穿透重新拉取
}

function errMsg(e: unknown) { return e instanceof ApiError ? e.message : '操作失败'; }

onMounted(async () => {
  await dict.ensure();
  await Promise.all([loadList(), loadPatients()]);
});
</script>

<style scoped>
.preop-layout { display: grid; grid-template-columns: 340px 1fr; gap: 16px; align-items: start; }
.list-pane { max-height: 72vh; overflow-y: auto; padding: 14px; }
.list-item { border: 1px solid var(--line); border-radius: 10px; padding: 12px; margin-bottom: 8px; cursor: pointer; }
.list-item:hover { border-color: var(--primary); }
.list-item.on { border-color: var(--primary); background: var(--primary-soft); }
.patient-meta { font-size: 12.5px; margin: 10px 0 16px; }
.review-box { background: var(--amber-soft); border-radius: 9px; padding: 12px; font-size: 13px; margin-bottom: 14px; }
.action-bar { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; }
.new-assessment h3, .detail-pane h3 { margin-top: 0; }
</style>
