<script setup>
// 配方单新建 / 编辑：原料配比（合计 100% 校验 + 一键归一）与工艺参数动态行
import { reactive, ref, computed, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { api } from '@/api/http'
import { useToastStore } from '@/stores/toast'
import Icon from '@/components/Icon.vue'

const route = useRoute()
const router = useRouter()
const toast = useToastStore()

const editId = computed(() => (route.name === 'formula-edit' ? route.params.id : null))
const isEdit = computed(() => !!editId.value)

const CATEGORIES = ['新式茶饮', '乳饮甜品', '烘焙面点', '功能饮品']

// 工艺模板（与服务端种子模板一致，便于一键填充）
const STEP_TEMPLATES = {
  新式茶饮: [
    { name: '茶汤萃取', temperature: '92℃', duration: '8 min', speed: '120 rpm', pressure: '—', method: '茶水比 1:30，三段式注水，萃取后 60 秒内急速冷却至 25℃' },
    { name: '配料混合', temperature: '25℃', duration: '6 min', speed: '300 rpm', pressure: '—', method: '按顺序加入糖、乳基与茶汤，边加边搅拌避免结团' },
    { name: '均质乳化', temperature: '65℃', duration: '4 min', speed: '600 rpm', pressure: '18 MPa', method: '高压均质两道，确保乳蛋白与茶多酚稳定' },
    { name: '杀菌', temperature: '85℃', duration: '15 s', speed: '—', pressure: '—', method: '巴氏杀菌，出口温度 ≤ 25℃ 冷链暂存' },
    { name: '灌装封口', temperature: '20℃', duration: '', speed: '—', pressure: '充氮 0.12 MPa', method: '无菌冷灌，顶空充氮降低氧化' },
  ],
  乳饮甜品: [
    { name: '原料预处理', temperature: '—', duration: '10 min', speed: '200 rpm', pressure: '—', method: '乳基预热至 40℃，干粉类过 80 目筛后加入' },
    { name: '熬煮糊化', temperature: '88℃', duration: '12 min', speed: '250 rpm', pressure: '—', method: '胶体提前与糖干混，升温至 88℃ 保持至完全糊化' },
    { name: '均质', temperature: '70℃', duration: '3 min', speed: '500 rpm', pressure: '20 MPa', method: '均质后冷却至 30℃ 以下' },
    { name: '注模/灌装', temperature: '25℃', duration: '', speed: '—', pressure: '—', method: '果料定量投放后灌注，避免气泡' },
    { name: '冷藏定型', temperature: '4℃', duration: '4 h', speed: '—', pressure: '—', method: '0–4℃ 冷藏至凝胶完全定型' },
  ],
  烘焙面点: [
    { name: '和面', temperature: '26℃', duration: '18 min', speed: '低速 3 min / 高速 15 min', pressure: '—', method: '面团中心温度控制在 24–26℃，面筋扩展至完全阶段' },
    { name: '基础发酵', temperature: '28℃ / RH75%', duration: '60 min', speed: '—', pressure: '—', method: '发酵至体积 2.5 倍，手指戳洞缓慢回弹' },
    { name: '分割整形', temperature: '25℃', duration: '', speed: '—', pressure: '—', method: '按 80 g/个分割，松弛 12 min 后整形' },
    { name: '最后发酵', temperature: '35℃ / RH85%', duration: '50 min', speed: '—', pressure: '—', method: '发至 1.5 倍大，表面刷蛋液' },
    { name: '烘烤', temperature: '上火 190℃ / 下火 170℃', duration: '16 min', speed: '—', pressure: '—', method: '烤至中心温度 ≥ 92℃，出炉冷却 40 min' },
  ],
  功能饮品: [
    { name: '用水处理', temperature: '—', duration: '', speed: '—', pressure: '电导率 ≤ 5 μS/cm', method: 'RO 二级反渗透，紫外线杀菌' },
    { name: '配料溶解', temperature: '55℃', duration: '12 min', speed: '400 rpm', pressure: '—', method: '功能原料与甜味剂干混后缓慢撒入，避免结块' },
    { name: '调酸调香', temperature: '25℃', duration: '5 min', speed: '200 rpm', pressure: '—', method: '柠檬酸溶液最后加入，pH 控制 3.4–3.8' },
    { name: '均质', temperature: '60℃', duration: '3 min', speed: '—', pressure: '15 MPa', method: '保障胶体与功能成分均匀分散' },
    { name: 'UHT 杀菌', temperature: '121℃', duration: '5 s', speed: '—', pressure: '—', method: '超高温瞬时杀菌后无菌灌装' },
  ],
}

const form = reactive({
  name: '', category: '新式茶饮', productType: '饮料', spec: '500 mL/瓶',
  batchSizeKg: 20, summary: '',
  ingredients: [
    { name: '', ingredientId: '', ratio: null, note: '' },
    { name: '', ingredientId: '', ratio: null, note: '' },
    { name: '', ingredientId: '', ratio: null, note: '' },
    { name: '', ingredientId: '', ratio: null, note: '' },
  ],
  steps: [
    { name: '', temperature: '', duration: '', speed: '', pressure: '', method: '' },
    { name: '', temperature: '', duration: '', speed: '', pressure: '', method: '' },
    { name: '', temperature: '', duration: '', speed: '', pressure: '', method: '' },
  ],
})

const ingredientLib = ref([])
const loadingDetail = ref(isEdit.value)
const saving = ref(false)
const errors = reactive({})

onMounted(async () => {
  try {
    const res = await api.ingredients({ pageSize: 100 })
    ingredientLib.value = res.items
  } catch { /* 原料联想失败不阻塞 */ }
  if (isEdit.value) {
    try {
      const f = await api.formula(editId.value)
      form.name = f.name
      form.category = f.category
      form.productType = f.product_type || '饮料'
      form.spec = f.spec || ''
      form.batchSizeKg = f.batch_size_kg || 20
      form.summary = f.summary || ''
      form.ingredients = f.ingredients.map((i) => ({
        name: i.name, ingredientId: i.ingredient_id || '', ratio: i.ratio, note: i.note || '',
      }))
      form.steps = f.steps.map((s) => ({
        name: s.name, temperature: s.temperature, duration: s.duration, speed: s.speed,
        pressure: s.pressure, method: s.method,
      }))
    } catch (e) {
      toast.error(e.message || '配方加载失败')
      router.push('/formulas')
    } finally {
      loadingDetail.value = false
    }
  }
})

const ratioSum = computed(() => form.ingredients.reduce((s, i) => s + (Number(i.ratio) || 0), 0))
const ratioOk = computed(() => Math.abs(ratioSum.value - 100) <= 0.5)
const ratioTone = computed(() => (ratioOk.value ? 'ok' : ratioSum.value > 100 ? 'over' : 'under'))

function amountOf(ing) {
  const r = Number(ing.ratio) || 0
  return Math.round((r / 100) * Number(form.batchSizeKg || 0) * 1000).toLocaleString()
}

function matchIngredient(ing) {
  const hit = ingredientLib.value.find((x) => x.name === ing.name.trim())
  if (hit) { ing.ingredientId = hit.id }
}

function addIngredient() { form.ingredients.push({ name: '', ingredientId: '', ratio: null, note: '' }) }
function removeIngredient(i) {
  if (form.ingredients.length <= 2) { toast.error('至少保留 2 种原料'); return }
  form.ingredients.splice(i, 1)
}
function normalizeRatios() {
  const vals = form.ingredients.map((i) => Number(i.ratio) || 0)
  const sum = vals.reduce((a, b) => a + b, 0)
  if (sum <= 0) { toast.error('请先填写各原料配比'); return }
  let out = vals.map((v) => Math.round((v / sum) * 1000) / 10)
  const diff = Math.round((100 - out.reduce((a, b) => a + b, 0)) * 10) / 10
  out[out.length - 1] = Math.round((out[out.length - 1] + diff) * 10) / 10
  form.ingredients.forEach((ing, i) => { ing.ratio = out[i] })
  toast.success('已按现有比例归一化为 100%')
}

function addStep() { form.steps.push({ name: '', temperature: '', duration: '', speed: '', pressure: '', method: '' }) }
function removeStep(i) {
  if (form.steps.length <= 1) { toast.error('至少保留 1 道工序'); return }
  form.steps.splice(i, 1)
}
function fillTemplate() {
  const tpl = STEP_TEMPLATES[form.category]
  if (!tpl) return
  form.steps = tpl.map((s) => ({ ...s }))
  toast.success(`已填充「${form.category}」标准工艺模板，可在此基础上修改`)
}

function validate() {
  Object.keys(errors).forEach((k) => delete errors[k])
  if (!form.name.trim()) errors.name = '请填写配方名称'
  if (form.ingredients.length < 2) errors.ingredients = '至少需要 2 种原料'
  if (form.ingredients.some((i) => !i.name.trim())) errors.ingredients = '存在未填写名称的原料行'
  if (form.ingredients.some((i) => !(Number(i.ratio) > 0))) errors.ingredients = '每种原料配比需大于 0'
  if (!ratioOk.value) errors.ratio = `配比之和为 ${ratioSum.value.toFixed(1)}%，必须等于 100%（可点击“一键归一”）`
  if (!form.steps.some((s) => s.name.trim())) errors.steps = '至少需要 1 道已命名的工艺工序'
  return Object.keys(errors).length === 0
}

function buildPayload() {
  return {
    name: form.name.trim(),
    category: form.category,
    productType: form.productType,
    spec: form.spec,
    batchSizeKg: Number(form.batchSizeKg) || 20,
    summary: form.summary.trim(),
    ingredients: form.ingredients.map((i) => ({
      name: i.name.trim(), ingredientId: i.ingredientId || null,
      ratio: Number(i.ratio), note: i.note || '',
    })),
    steps: form.steps.filter((s) => s.name.trim()).map((s) => ({
      name: s.name.trim(), temperature: s.temperature, duration: s.duration,
      speed: s.speed, pressure: s.pressure, method: s.method,
    })),
  }
}

async function save(submitAfter) {
  if (!validate()) { toast.error('请检查表单中标红的项'); return }
  saving.value = true
  try {
    const payload = buildPayload()
    let id = editId.value
    if (isEdit.value) {
      await api.updateFormula(id, payload)
      toast.success('配方已保存（版本 +1）')
    } else {
      const created = await api.createFormula(payload)
      id = created.id
      toast.success('配方单已创建为草稿')
    }
    if (submitAfter) {
      await api.submitFormula(id)
      toast.success('已提交品控审核')
    }
    router.push(`/formulas/${id}`)
  } catch (e) {
    toast.error(e.message || '保存失败')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="page editor-page">
    <div class="page-head">
      <div>
        <h2 class="page-title">
          <Icon name="edit" :size="22" />
          {{ isEdit ? `编辑配方单 · ${editId}` : '新建配方单' }}
        </h2>
        <p class="page-sub">填写原料配比（合计 100%）与工艺参数；保存为草稿，或直接提交品控审核</p>
      </div>
      <div class="page-actions">
        <button class="btn" @click="router.back()"><Icon name="arrowLeft" :size="15" /> 取消</button>
      </div>
    </div>

    <div v-if="loadingDetail" class="card card-pad"><div class="skeleton skeleton-line" style="height:20px;width:40%;margin-bottom:16px" />
      <div class="skeleton skeleton-line mb-12" style="height:14px;width:90%" /><div class="skeleton skeleton-line" style="height:14px;width:70%" />
    </div>

    <template v-else>
      <!-- 基本信息 -->
      <section class="card card-pad">
        <div class="card-title"><span class="bar" /><Icon name="doc" :size="16" /> 基本信息</div>
        <div class="form-grid">
          <div class="field" style="grid-column: span 2">
            <label>配方名称<span class="req">*</span></label>
            <input v-model="form.name" class="input" :class="{ invalid: errors.name }" placeholder="例如：白桃乌龙鲜奶茶" maxlength="60" />
            <div v-if="errors.name" class="field-error">{{ errors.name }}</div>
          </div>
          <div class="field">
            <label>产品品类<span class="req">*</span></label>
            <select v-model="form.category" class="select">
              <option v-for="c in CATEGORIES" :key="c" :value="c">{{ c }}</option>
            </select>
          </div>
          <div class="field">
            <label>产品类型</label>
            <input v-model="form.productType" class="input" placeholder="饮料 / 焙烤食品 / …" />
          </div>
          <div class="field">
            <label>规格</label>
            <input v-model="form.spec" class="input" placeholder="500 mL/瓶 或 80 g/个" />
          </div>
          <div class="field">
            <label>试制批量（kg）</label>
            <input v-model.number="form.batchSizeKg" type="number" min="1" max="5000" class="input" />
          </div>
          <div class="field" style="grid-column: 1 / -1">
            <label>配方摘要</label>
            <textarea v-model="form.summary" class="textarea" rows="2" placeholder="产品定位、风味目标、面向渠道等…"></textarea>
          </div>
        </div>
      </section>

      <!-- 原料配比 -->
      <section class="card card-pad mt-16">
        <div class="card-title">
          <span class="bar" style="background:var(--primary)" /><Icon name="leaf" :size="16" /> 原料配比
          <span class="hint">配比百分比之和须为 100%</span>
          <button class="btn btn-xs" style="margin-left:auto" @click="normalizeRatios"><Icon name="scale" :size="13" /> 一键归一</button>
        </div>

        <datalist id="ingredient-lib">
          <option v-for="i in ingredientLib" :key="i.id" :value="i.name">{{ i.category }} · {{ i.supplier }}</option>
        </datalist>

        <div class="ing-head-row ing-row">
          <span style="flex: 2.2">原料名称</span>
          <span style="flex: 1">配比 (%)</span>
          <span style="flex: 1">用量（按批量）</span>
          <span style="flex: 1.4">备注</span>
          <span style="width: 40px" />
        </div>
        <div v-for="(ing, i) in form.ingredients" :key="i" class="ing-row">
          <div style="flex: 2.2; min-width: 0">
            <input v-model="ing.name" list="ingredient-lib" class="input" placeholder="选择或输入原料" @change="matchIngredient(ing)" />
          </div>
          <div style="flex: 1">
            <div class="input-suffix">
              <input v-model.number="ing.ratio" type="number" min="0" max="100" step="0.1" class="input" :class="{ invalid: errors.ingredients }" placeholder="0" />
              <span class="suffix">%</span>
            </div>
          </div>
          <div style="flex: 1" class="amount-cell mono">{{ amountOf(ing) }} g</div>
          <div style="flex: 1.4; min-width: 0">
            <input v-model="ing.note" class="input" placeholder="主原料 / 辅料 / 工艺说明" />
          </div>
          <button class="row-del" title="删除该行" @click="removeIngredient(i)"><Icon name="close" :size="15" /></button>
        </div>

        <button class="btn btn-sm mt-12" @click="addIngredient"><Icon name="plus" :size="15" /> 添加原料</button>

        <div class="ratio-meter" :class="ratioTone">
          <div class="ratio-meter-track">
            <i :style="{ width: Math.min(100, ratioSum) + '%' }" />
          </div>
          <span class="ratio-sum mono">{{ ratioSum.toFixed(1) }}%</span>
          <span class="ratio-msg">
            <template v-if="ratioOk"><Icon name="check" :size="14" /> 配比合计正确</template>
            <template v-else-if="ratioTone === 'over'"><Icon name="alert" :size="14" /> 超出 {{ (ratioSum - 100).toFixed(1) }}%，请核减</template>
            <template v-else><Icon name="alert" :size="14" /> 还差 {{ (100 - ratioSum).toFixed(1) }}%，请补全</template>
          </span>
          <div v-if="errors.ratio || errors.ingredients" class="field-error" style="width:100%">{{ errors.ratio || errors.ingredients }}</div>
        </div>
      </section>

      <!-- 工艺参数 -->
      <section class="card card-pad mt-16">
        <div class="card-title">
          <span class="bar" style="background:var(--info)" /><Icon name="gauge" :size="16" /> 工艺参数
          <button class="btn btn-xs" style="margin-left:auto" @click="fillTemplate"><Icon name="layers" :size="13" /> 填充「{{ form.category }}」模板</button>
        </div>

        <div class="step-head-row step-row">
          <span style="width:44px">#</span>
          <span style="flex: 1.3">工序名称</span>
          <span style="flex: 1">温度</span>
          <span style="flex: 0.9">时长</span>
          <span style="flex: 1">转速</span>
          <span style="flex: 1">压力/参数</span>
          <span style="flex: 1.8">工艺要点</span>
          <span style="width:40px" />
        </div>
        <div v-for="(s, i) in form.steps" :key="i" class="step-row">
          <span class="step-index">{{ String(i + 1).padStart(2, '0') }}</span>
          <input v-model="s.name" class="input" placeholder="如：均质乳化" />
          <input v-model="s.temperature" class="input" placeholder="85℃" />
          <input v-model="s.duration" class="input" placeholder="15 min" />
          <input v-model="s.speed" class="input" placeholder="300 rpm" />
          <input v-model="s.pressure" class="input" placeholder="18 MPa" />
          <input v-model="s.method" class="input" placeholder="操作要点 / 控制要求" />
          <button class="row-del" title="删除工序" @click="removeStep(i)"><Icon name="close" :size="15" /></button>
        </div>
        <button class="btn btn-sm mt-12" @click="addStep"><Icon name="plus" :size="15" /> 添加工序</button>
        <div v-if="errors.steps" class="field-error mt-8"><Icon name="alert" :size="14" /> {{ errors.steps }}</div>
      </section>

      <!-- 操作栏 -->
      <div class="editor-actions card">
        <button class="btn" @click="router.back()">取消</button>
        <div style="flex:1" />
        <button class="btn" :disabled="saving" @click="save(false)">
          <Icon name="doc" :size="16" /> 保存草稿
        </button>
        <button class="btn btn-primary" :disabled="saving" @click="save(true)">
          <span v-if="saving" class="spinner" />
          <Icon v-else name="send" :size="16" /> 保存并提交品控
        </button>
      </div>
    </template>
  </div>
</template>

<style scoped>
.editor-page { display: flex; flex-direction: column; gap: 0; padding-bottom: 90px; }
.form-grid { display: grid; grid-template-columns: repeat(4, minmax(0,1fr)); gap: 14px; }
@media (max-width: 900px) { .form-grid { grid-template-columns: repeat(2, minmax(0,1fr)); } }
@media (max-width: 560px) { .form-grid { grid-template-columns: 1fr; } .form-grid .field[style*="span 2"] { grid-column: auto !important; } }

.ing-head-row, .ing-row { display: flex; align-items: center; gap: 10px; }
.ing-head-row { font-size: 11.5px; font-weight: 700; color: var(--ink-3); padding: 0 2px 8px; border-bottom: 1px solid var(--line); margin-bottom: 10px; }
.ing-row { margin-bottom: 10px; }
.amount-cell { font-size: 12.5px; color: var(--ink-2); font-weight: 700; padding: 0 4px; white-space: nowrap; }
.row-del {
  width: 32px; height: 32px; border-radius: 8px; border: 1px solid var(--line); background: var(--surface);
  color: var(--ink-3); cursor: pointer; display: grid; place-items: center; flex: none; transition: all .15s;
}
.row-del:hover { color: var(--danger); border-color: var(--danger); background: var(--danger-soft); }

.ratio-meter { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; margin-top: 14px; padding: 12px 14px; border-radius: 10px; background: var(--surface-2); border: 1px solid var(--line); }
.ratio-meter.ok { border-color: #bfe3cb; background: var(--success-soft); }
.ratio-meter.over, .ratio-meter.under { border-color: #f0d9b5; background: var(--warn-soft); }
.ratio-meter-track { flex: 1; min-width: 160px; height: 10px; border-radius: 99px; background: var(--bg-soft); overflow: hidden; }
.ratio-meter-track i { display: block; height: 100%; border-radius: 99px; background: linear-gradient(90deg, #0e7a5f, #34d399); transition: width .3s; }
.ratio-meter.over .ratio-meter-track i { background: linear-gradient(90deg, #be123c, #fb7185); }
.ratio-meter.under .ratio-meter-track i { background: linear-gradient(90deg, #b45309, #fbbf24); }
.ratio-sum { font-size: 17px; font-weight: 800; min-width: 64px; text-align: right; }
.ratio-msg { display: inline-flex; align-items: center; gap: 5px; font-size: 12.5px; font-weight: 700; }
.ratio-meter.ok .ratio-msg { color: var(--success); }
.ratio-meter.over .ratio-msg, .ratio-meter.under .ratio-msg { color: var(--warn); }

.step-head-row, .step-row { display: flex; align-items: center; gap: 8px; }
.step-head-row { font-size: 11.5px; font-weight: 700; color: var(--ink-3); padding: 0 2px 8px; border-bottom: 1px solid var(--line); margin-bottom: 10px; }
.step-row { margin-bottom: 10px; }
.step-index { width: 44px; text-align: center; font-family: var(--mono); font-weight: 800; font-size: 13px; color: var(--primary-deep); background: var(--primary-soft); height: 38px; border-radius: 9px; display: grid; place-items: center; flex: none; }
.step-row .input { padding: 7px 10px; font-size: 13px; }
@media (max-width: 1100px) {
  .step-head-row { display: none; }
  .step-row { flex-wrap: wrap; }
  .step-row .step-index { width: 100%; justify-content: flex-start; background: transparent; height: auto; }
  .step-row .input { flex: 1 1 30%; min-width: 130px; }
  .ing-head-row { display: none; }
  .ing-row { flex-wrap: wrap; }
  .ing-row > div { flex: 1 1 40% !important; }
}

.editor-actions {
  position: sticky; bottom: 14px; margin-top: 16px; padding: 12px 16px; display: flex; gap: 10px;
  box-shadow: var(--shadow-l); z-index: 20;
}
.btn-lg { height: 42px; }
</style>
