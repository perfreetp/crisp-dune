/** 侧栏组件：记录列表 + 视图导入 + 测量数据 + 品相注记 */
import { BaseComponent, sharedCss } from './base.ts';
import { store } from '../state/store.ts';
import { detectCoinGeometry } from '../lib/detect.ts';
import { PATINA_GRADES, LEGIBILITY_GRADES, type CoinImage, type Measurements, type ViewKind } from '../types.ts';
import { uid } from '../lib/geometry.ts';

const CSS = `
${sharedCss}
:host { display: block; height: 100%; overflow-y: auto; background: var(--panel); }
.wrap { padding: 14px; display: flex; flex-direction: column; gap: 14px; }
.section { border: 1px solid var(--line); border-radius: 10px; padding: 12px; background: var(--panel); }
.section h3 { font-size: 13px; display: flex; align-items: center; gap: 8px; }
.rec-list { display: flex; flex-direction: column; gap: 6px; }
.rec-item {
  display: flex; align-items: center; gap: 8px; padding: 7px 9px; border: 1px solid var(--line);
  border-radius: 8px; cursor: pointer; background: var(--panel-2);
}
.rec-item.active { border-color: var(--dim); background: #eef3fa; }
.rec-item .name { flex: 1; font-size: 13px; }
.rec-item button { padding: 2px 8px; font-size: 11px; }
.view-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.view-cell {
  border: 1px dashed var(--line); border-radius: 8px; padding: 8px; text-align: center;
  cursor: pointer; position: relative; min-height: 92px; display: flex; flex-direction: column;
  align-items: center; justify-content: center; gap: 4px; background: var(--panel-2);
}
.view-cell.has { border-style: solid; border-color: var(--dim); cursor: default; }
.view-cell img { max-width: 100%; max-height: 56px; border-radius: 4px; }
.view-cell .vname { font-size: 12px; font-weight: 600; }
.view-cell .vmeta { font-size: 10.5px; color: #6b7280; }
.view-cell .detect { font-size: 10px; }
.view-cell .del { position: absolute; top: 3px; right: 5px; border: none; background: none; color: var(--error); padding: 0 4px; }
.view-cell.drop { border-color: var(--dim); background: #eaf1fa; }
.grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.unit { font-size: 11px; color: #8a929c; }
select, input[type=number], input[type=text], textarea { font-size: 12.5px; }
textarea { resize: vertical; min-height: 52px; }
.hint-line { font-size: 11px; color: #8a929c; line-height: 1.5; }
.sidecar { font-size: 11px; color: var(--dim); text-decoration: underline; cursor: pointer; }
`;

const VIEW_LABEL: Record<ViewKind, string> = {
  obverse: '正面', reverse: '背面', side: '侧视', detail: '字口特写',
};
const VIEW_ORDER: ViewKind[] = ['obverse', 'reverse', 'side', 'detail'];

export class SidePanel extends BaseComponent {
  private fileInputs = new Map<ViewKind, HTMLInputElement>();

  connectedCallback(): void {
    this.adoptCss(CSS);
    this.render();
    store.subscribe(() => this.render());
  }

  render(): void {
    const doc = store.state;
    const rec = store.active;
    this.shadow.innerHTML = `
      <div class="wrap">
        <section class="section">
          <h3>藏品记录 <span class="tag">${doc.records.length} 枚</span></h3>
          <div class="rec-list">
            ${doc.records.map(r => `
              <div class="rec-item ${r.id === rec?.id ? 'active' : ''}" data-rec="${r.id}">
                <span class="name">${r.catalogNo || '未编号'} <small class="unit">${r.provenance || ''}</small></span>
                <button data-del="${r.id}" class="danger" title="删除">删</button>
              </div>`).join('') || '<div class="hint-line">尚无记录，点击下方按钮新建。</div>'}
          </div>
          <div class="row" style="margin-top:8px">
            <button class="primary" data-act="add-rec">＋ 新建一枚钱</button>
          </div>
        </section>

        ${rec ? `
        <section class="section">
          <h3>页眉信息</h3>
          <div class="field"><label>藏品编号</label><input type="text" data-f="catalogNo" value="${attr(rec.catalogNo)}" placeholder="如 藏·2026·0017"></div>
          <div class="field"><label>坑口</label><input type="text" data-f="provenance" value="${attr(rec.provenance)}" placeholder="如 陕西西安坑"></div>
        </section>

        <section class="section">
          <h3>渲染图导入 <span class="hint-line">（点击或拖入；正/背面自动识别外圆与方孔）</span></h3>
          <div class="view-grid">
            ${VIEW_ORDER.map(kind => this.viewCell(kind, rec.images.find(i => i.kind === kind))).join('')}
          </div>
          <div class="field" style="margin-top:8px">
            <label>侧车测量数据 sidecar.json（可选，随图导入卡尺/秤读数）</label>
            <input type="file" data-sidecar accept="application/json,.json">
          </div>
          <p class="hint-line">sidecar 字段：diameter / hole / thickness(mm, 一位小数)，weight(g, 两位)</p>
        </section>

        <section class="section">
          <h3>卡尺与电子秤读数</h3>
          <div class="grid2">
            ${measField('diameter', '直径', 'mm', rec.measurements.diameter)}
            ${measField('hole', '穿径', 'mm', rec.measurements.hole)}
            ${measField('thickness', '厚薄', 'mm', rec.measurements.thickness)}
            ${measField('weight', '重量', 'g', rec.measurements.weight, 2)}
          </div>
          <p class="hint-line">毫米按游标卡尺保留一位小数；重量保留两位。</p>
        </section>

        <section class="section">
          <h3>品相注记</h3>
          <div class="field">
            <label>锈色分级</label>
            <select data-f="patinaGrade">
              ${PATINA_GRADES.map(g => `<option value="${g}" ${rec.annotation.patinaGrade === g ? 'selected' : ''}>${g || '— 请选择 —'}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label>字口完整度</label>
            <select data-f="legibility">
              ${LEGIBILITY_GRADES.map(g => `<option value="${g}" ${rec.annotation.legibility === g ? 'selected' : ''}>${g || '— 请选择 —'}</option>`).join('')}
            </select>
          </div>
          <div class="field"><label>备注（自动避让尺寸线，靠边换行）</label>
            <textarea data-f="note">${attr(rec.annotation.note)}</textarea>
          </div>
        </section>
        ` : ''}
      </div>
    `;
    this.bind(rec?.id ?? null);
  }

  private viewCell(kind: ViewKind, img?: CoinImage): string {
    return `
      <div class="view-cell ${img ? 'has' : ''}" data-view="${kind}" tabindex="0">
        ${img ? `<button class="del" data-delimg="${img.id}" title="移除">×</button>
          <img src="${img.src}" alt="${VIEW_LABEL[kind]}">
          <span class="vname">${VIEW_LABEL[kind]}</span>
          <span class="vmeta">${img.w}×${img.h}px</span>
          <span class="detect tag ${img.geom ? 'ok' : 'warn'}">${img.geom ? `外圆 R=${img.geom.r.toFixed(0)}px${img.geom.hole ? ' · 方孔✓' : ''}` : '未识别'}</span>
        ` : `
          <span class="vname">${VIEW_LABEL[kind]}</span>
          <span class="vmeta">点击/拖入图片</span>
        `}
        <input type="file" hidden accept="image/*" data-file="${kind}">
      </div>`;
  }

  private bind(recId: string | null): void {
    this.shadow.querySelectorAll<HTMLElement>('[data-rec]').forEach(el =>
      el.addEventListener('click', e => {
        if ((e.target as HTMLElement).dataset.del) return;
        store.selectRecord(el.dataset.rec!);
      }));
    this.shadow.querySelectorAll<HTMLButtonElement>('[data-del]').forEach(b =>
      b.addEventListener('click', e => {
        e.stopPropagation();
        if (confirm('删除这枚钱的全部记录？')) store.removeRecord(b.dataset.del!);
      }));
    this.shadow.querySelector('[data-act="add-rec"]')?.addEventListener('click', () => store.addRecord());

    if (!recId) return;

    this.shadow.querySelectorAll<HTMLElement>('[data-view]').forEach(cell => {
      const kind = cell.dataset.view as ViewKind;
      const input = cell.querySelector<HTMLInputElement>('input[type=file]')!;
      this.fileInputs.set(kind, input);
      cell.addEventListener('click', e => {
        if ((e.target as HTMLElement).dataset.delimg) return;
        input.click();
      });
      input.addEventListener('change', () => this.ingest(recId, kind, input.files));
      cell.addEventListener('dragover', e => { e.preventDefault(); cell.classList.add('drop'); });
      cell.addEventListener('dragleave', () => cell.classList.remove('drop'));
      cell.addEventListener('drop', e => {
        e.preventDefault(); cell.classList.remove('drop');
        this.ingest(recId, kind, e.dataTransfer?.files ?? null);
      });
    });
    this.shadow.querySelectorAll<HTMLButtonElement>('[data-delimg]').forEach(b =>
      b.addEventListener('click', e => {
        e.stopPropagation();
        store.removeImage(recId, b.dataset.delimg!);
      }));

    this.shadow.querySelectorAll<HTMLInputElement>('[data-sidecar]').forEach(el =>
      el.addEventListener('change', () => this.ingestSidecar(recId, el.files?.[0])));

    this.shadow.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('[data-f]').forEach(el => {
      const key = el.dataset.f!;
      el.addEventListener('change', () => {
        const val = el.value;
        if (key in { diameter: 1, hole: 1, thickness: 1, weight: 1 }) {
          const digits = key === 'weight' ? 2 : 1;
          const num = val === '' ? null : Number(Number(val).toFixed(digits));
          store.updateRecord(recId, r => { (r.measurements as Measurements)[key as keyof Measurements] = num; });
        } else if (key === 'patinaGrade' || key === 'legibility' || key === 'note') {
          store.updateRecord(recId, r => {
            if (key === 'patinaGrade') r.annotation.patinaGrade = val as typeof r.annotation.patinaGrade;
            else if (key === 'legibility') r.annotation.legibility = val as typeof r.annotation.legibility;
            else r.annotation.note = val;
          });
        } else {
          store.updateRecord(recId, r => { (r as unknown as Record<string, string>)[key] = val; });
        }
      });
    });
  }

  private async ingest(recId: string, kind: ViewKind, files: FileList | null): Promise<void> {
    const file = files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) { alert('请选择图像文件'); return; }
    const src = await readFileAsDataURL(file);
    const dims = await imageSize(src);
    const img: CoinImage = { id: uid('img'), kind, src, name: file.name, w: dims.w, h: dims.h, geom: null };
    if (kind === 'obverse' || kind === 'reverse') {
      try {
        const detected = await detectCoinGeometry(src);
        if (detected) img.geom = detected.geom;
      } catch (err) {
        console.warn('外圆识别失败', err);
      }
    }
    store.addImage(recId, img);
  }

  private async ingestSidecar(recId: string, file: File | undefined): Promise<void> {
    if (!file) return;
    try {
      const data = JSON.parse(await file.text()) as Partial<Measurements>;
      const round = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Number(v.toFixed(d)) : null);
      store.updateRecord(recId, r => {
        r.measurements = {
          diameter: round(data.diameter, 1),
          hole: round(data.hole, 1),
          thickness: round(data.thickness, 1),
          weight: round(data.weight, 2),
        };
      });
    } catch {
      alert('sidecar JSON 解析失败');
    }
  }
}

function measField(key: string, label: string, unit: string, value: number | null, digits = 1): string {
  const step = digits === 2 ? '0.01' : '0.1';
  return `
    <div class="field">
      <label>${label} <span class="unit">(${unit})</span></label>
      <input type="number" step="${step}" data-f="${key}" value="${value ?? ''}" placeholder="—">
    </div>`;
}

function attr(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

function readFileAsDataURL(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(fr.result as string);
    fr.onerror = reject;
    fr.readAsDataURL(file);
  });
}

function imageSize(src: string): Promise<{ w: number; h: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
    img.onerror = reject;
    img.src = src;
  });
}

declare global {
  interface HTMLElementTagNameMap { 'side-panel': SidePanel }
}
