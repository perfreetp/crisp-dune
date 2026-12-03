<script setup>
// 品控审核对话框：通过 / 退回（退回原因必填，服务端再次校验并记录时间与审核人）
import { ref, watch } from 'vue'
import Modal from './Modal.vue'
import Icon from './Icon.vue'
import { api } from '@/api/http'
import { useAuthStore } from '@/stores/auth'
import { useToastStore } from '@/stores/toast'

const props = defineProps({
  open: Boolean,
  formula: Object, // 配方摘要/详情（至少 id/code/name）
})
const emit = defineEmits(['close', 'done'])

const auth = useAuthStore()
const toast = useToastStore()
const decision = ref('reject')
const reason = ref('')
const submitting = ref(false)
const error = ref('')

const REJECT_PRESETS = [
  '糖酸比/可溶性固形物超出规格，请调整糖与酸度配比后重新提交。',
  '杀菌强度不足，含乳配方微生物风险偏高，请提高温度或延长保持时间。',
  '原料配比之和不等于 100%，请核对原料用量与百分比录入。',
  '稳定性测试出现分层沉淀，请提高胶体用量或增加均质压力。',
  '标签宣称与配料表不一致，存在合规风险，请修订配方或宣称。',
]
const APPROVE_PRESETS = [
  '配方与工艺参数完整，小试/中试感官与稳定性达标，同意通过。',
  '检测报告齐全，理化与微生物指标合格，审核通过并生成交付单。',
]

watch(() => props.open, (v) => {
  if (v) {
    decision.value = props.formula?.status === 'pending_qc' ? 'reject' : 'approve'
    reason.value = ''
    error.value = ''
  }
})

function usePreset(text) { reason.value = text; error.value = '' }

async function submit() {
  error.value = ''
  if (decision.value === 'reject' && reason.value.trim().length < 5) {
    error.value = '退回必须填写审核原因（至少 5 个字），系统将记录原因、时间与审核人'
    return
  }
  submitting.value = true
  try {
    await api.reviewFormula(props.formula.id, {
      decision: decision.value,
      reason: reason.value.trim(),
      reviewerId: auth.userId,
      customerId: auth.customerUsers[0]?.id,
    })
    toast.success(decision.value === 'approve' ? '审核通过，已自动生成交付单' : '已退回研发员，并记录原因与审核信息')
    emit('done', { decision: decision.value })
    emit('close')
  } catch (e) {
    error.value = e.message || '审核提交失败'
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <Modal :open="open" title="品控审核" size="lg" @close="emit('close')">
    <div v-if="formula" class="rv-target">
      <span class="mono rv-code">{{ formula.code }}</span>
      <strong>{{ formula.name }}</strong>
      <span class="muted text-sm">{{ formula.category }} · {{ formula.creator_name }} 提交</span>
    </div>

    <div class="decision-grid">
      <button
        class="decision-card approve" :class="{ active: decision === 'approve' }"
        @click="decision = 'approve'; reason = APPROVE_PRESETS[0]"
      >
        <span class="dc-ico"><Icon name="check" :size="20" /></span>
        <strong>审核通过</strong>
        <small>通过后自动生成交付单并推送客户确认</small>
      </button>
      <button
        class="decision-card reject" :class="{ active: decision === 'reject' }"
        @click="decision = 'reject'; reason = REJECT_PRESETS[0]"
      >
        <span class="dc-ico"><Icon name="reject" :size="20" /></span>
        <strong>退回修改</strong>
        <small>必须填写退回原因，留下时间与审核人</small>
      </button>
    </div>

    <div class="field mt-16">
      <label>
        {{ decision === 'reject' ? '退回原因' : '审核意见' }}
        <span class="req">*</span>
      </label>
      <textarea
        v-model="reason" class="textarea" :class="{ invalid: error }"
        :placeholder="decision === 'reject' ? '请明确指出配比/工艺/合规等问题与修改要求…' : '可填写审核结论（可选）…'"
        rows="4"
      />
      <div class="presets">
        <button
          v-for="p in (decision === 'reject' ? REJECT_PRESETS : APPROVE_PRESETS)"
          :key="p" class="preset-btn" @click="usePreset(p)"
        >{{ p.length > 26 ? p.slice(0, 26) + '…' : p }}</button>
      </div>
      <div v-if="error" class="field-error flex gap-6 mt-8"><Icon name="alert" :size="14" /> {{ error }}</div>
    </div>

    <template #footer>
      <button class="btn" @click="emit('close')" :disabled="submitting">取消</button>
      <button
        class="btn" :class="decision === 'approve' ? 'btn-primary' : 'btn-danger'"
        :disabled="submitting" @click="submit"
      >
        <span v-if="submitting" class="spinner" :class="{ dark: decision === 'approve' }" />
        <Icon v-else :name="decision === 'approve' ? 'check' : 'reject'" :size="16" />
        {{ submitting ? '提交中…' : decision === 'approve' ? '确认通过并生成交付单' : '确认退回' }}
      </button>
    </template>
  </Modal>
</template>

<style scoped>
.rv-target { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; background: var(--surface-2); border: 1px solid var(--line); border-radius: 10px; padding: 12px 14px; }
.rv-code { font-size: 12.5px; font-weight: 800; color: var(--primary-deep); background: var(--primary-soft); padding: 3px 9px; border-radius: 6px; }
.rv-target strong { font-size: 15px; }
.decision-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: 16px; }
@media (max-width: 560px) { .decision-grid { grid-template-columns: 1fr; } }
.decision-card {
  border: 2px solid var(--line); background: var(--surface); border-radius: 14px; padding: 16px;
  cursor: pointer; text-align: left; display: flex; flex-direction: column; gap: 6px; transition: all .15s;
}
.decision-card:hover { border-color: var(--line-strong); }
.decision-card.active.approve { border-color: var(--success); background: var(--success-soft); }
.decision-card.active.reject { border-color: var(--danger); background: var(--danger-soft); }
.dc-ico { width: 38px; height: 38px; border-radius: 11px; display: grid; place-items: center; margin-bottom: 2px; }
.approve .dc-ico { background: var(--success); color: #fff; }
.reject .dc-ico { background: var(--danger); color: #fff; }
.decision-card strong { font-size: 15px; }
.decision-card small { font-size: 12px; color: var(--ink-2); line-height: 1.5; }
.presets { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 8px; }
.preset-btn { border: 1px dashed var(--line-strong); background: var(--surface); border-radius: 999px; padding: 4px 11px; font-size: 11.5px; color: var(--ink-2); cursor: pointer; }
.preset-btn:hover { border-color: var(--primary); color: var(--primary); }
</style>
