<template>
  <div class="cell-editor" :class="{ 'is-invalid': error }" @mousedown.stop>
    <!-- 枚举：下拉选择，选中即提交 -->
    <el-select
      v-if="col.editor === 'select'"
      ref="focusRef"
      v-model="draft"
      size="small"
      :filterable="col.key === 'type'"
      :teleported="true"
      placeholder="选择"
      @change="onSelectChange"
      @keydown.esc="cancel"
    >
      <el-option v-for=" opt in col.options" :key="opt" :label="opt" :value="opt">
        <span class="opt-dot" :data-status="col.key === 'status' ? opt : ''"></span>
        <span>{{ opt }}</span>
      </el-option>
    </el-select>

    <!-- 日期：Element 日期选择器 -->
    <el-date-picker
      v-else-if="col.editor === 'date'"
      ref="focusRef"
      v-model="draft"
      type="date"
      size="small"
      value-format="YYYY-MM-DD"
      format="YYYY-MM-DD"
      placeholder="选择日期"
      :teleported="true"
      @change="onDateChange"
      @keydown.esc="cancel"
    />

    <!-- 数字 / 文本 -->
    <el-input
      v-else
      ref="focusRef"
      v-model="draft"
      size="small"
      :type="col.editor === 'number' ? 'text' : 'text'"
      :inputmode="col.editor === 'number' ? 'decimal' : 'text'"
      :placeholder="col.key === 'budget' ? '金额(元)' : '输入'"
      @keyup.enter="tryCommit"
      @keyup.esc="cancel"
      @blur="onBlur"
    >
      <template v-if="col.key === 'budget'" #append>元</template>
    </el-input>

    <div v-if="error" class="cell-editor-err" :title="error">{{ error }}</div>
  </div>
</template>

<script setup>
import { ref, onMounted, nextTick } from 'vue'
import { validateCell } from '../../shared/schema.js'

const props = defineProps({
  col: { type: Object, required: true },
  initial: { type: [String, Number], default: '' },
})
const emit = defineEmits(['commit', 'cancel'])

const draft = ref(String(props.initial ?? ''))
const error = ref('')
const focusRef = ref(null)
let done = false

onMounted(async () => {
  await nextTick()
  const inst = focusRef.value
  // el-input / el-select 暴露 focus；日期选择器同理
  try {
    if (inst && typeof inst.focus === 'function') inst.focus()
    const input = inst?.inputRef || inst?.$el?.querySelector?.('input')
    if (input && typeof input.select === 'function' && props.col.editor !== 'select') input.select()
  } catch {
    /* ignore */
  }
})

function validate() {
  const res = validateCell(props.col.key, draft.value)
  if (!res.ok) {
    error.value = res.reason
    return null
  }
  error.value = ''
  return res.value
}

function tryCommit() {
  if (done) return
  const value = validate()
  if (value === null) return
  done = true
  emit('commit', value)
}

function onBlur() {
  // 失焦时提交；若校验失败则保留编辑器并提示
  if (done) return
  const value = validate()
  if (value === null) {
    // 校验失败：把焦点拉回输入框，便于直接修改
    nextTick(() => {
      const input = focusRef.value?.inputRef || focusRef.value?.$el?.querySelector?.('input')
      input?.focus?.()
    })
    return
  }
  done = true
  emit('commit', value)
}

function onSelectChange(val) {
  if (done) return
  draft.value = val
  const value = validate()
  if (value === null) return
  done = true
  emit('commit', value)
}

function onDateChange(val) {
  if (done || !val) return
  draft.value = val
  const value = validate()
  if (value === null) return
  done = true
  emit('commit', value)
}

function cancel() {
  if (done) return
  done = true
  emit('cancel')
}
</script>

<style scoped>
.cell-editor {
  position: absolute;
  inset: 1px;
  z-index: 25;
  background: var(--el-bg-color, #fff);
  display: flex;
  align-items: center;
}
.cell-editor :deep(.el-select),
.cell-editor :deep(.el-date-editor) {
  width: 100%;
}
.cell-editor :deep(.el-input__wrapper) {
  box-shadow: 0 0 0 2px var(--el-color-primary) inset;
  border-radius: 4px;
}
.cell-editor.is-invalid :deep(.el-input__wrapper) {
  box-shadow: 0 0 0 2px var(--el-color-danger) inset;
}
.cell-editor-err {
  position: absolute;
  top: calc(100% + 2px);
  left: 0;
  z-index: 60;
  max-width: 260px;
  padding: 4px 8px;
  font-size: 12px;
  line-height: 1.4;
  color: #fff;
  background: var(--el-color-danger, #f56c6c);
  border-radius: 4px;
  white-space: normal;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.18);
  pointer-events: none;
}
.opt-dot {
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  margin-right: 8px;
  background: #909399;
}
.opt-dot[data-status='未开工'] { background: #909399; }
.opt-dot[data-status='进行中'] { background: #409eff; }
.opt-dot[data-status='已完工'] { background: #67c23a; }
.opt-dot[data-status='待验收'] { background: #e6a23c; }
</style>
