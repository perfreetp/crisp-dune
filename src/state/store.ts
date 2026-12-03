/** 集中式状态存储：订阅模式 + localStorage 持久化 + 项目导入导出 */
import type { CoinImage, CoinRecord, ProjectDoc, ViewKind, Measurements, Annotation } from '../types.ts';
import { uid } from '../lib/geometry.ts';

const STORAGE_KEY = 'coin-catalog-plate:v1';

type Listener = (doc: ProjectDoc) => void;

function emptyMeasurements(): Measurements {
  return { diameter: null, hole: null, thickness: null, weight: null };
}

function emptyAnnotation(): Annotation {
  return { patinaGrade: '', legibility: '', note: '' };
}

export function createRecord(partial?: Partial<CoinRecord>): CoinRecord {
  return {
    id: uid('coin'),
    catalogNo: '',
    provenance: '',
    measurements: emptyMeasurements(),
    images: [],
    annotation: emptyAnnotation(),
    slotOffset: {
      obverse: { x: 0, y: 0 },
      reverse: { x: 0, y: 0 },
      side: { x: 0, y: 0 },
      detail: { x: 0, y: 0 },
    },
    overlays: {},
    detailZoom: { scale: 2, cx: 0, cy: 0 },
    createdAt: Date.now(),
    ...partial,
  };
}

export function createDoc(): ProjectDoc {
  return { version: 1, header: { catalogNo: '', provenance: '' }, records: [], activeRecordId: null };
}

class Store {
  private doc: ProjectDoc = createDoc();
  private listeners = new Set<Listener>();

  constructor() {
    this.doc = this.load() ?? createDoc();
  }

  get state(): ProjectDoc {
    return this.doc;
  }

  get active(): CoinRecord | null {
    return this.doc.records.find(r => r.id === this.doc.activeRecordId) ?? this.doc.records[0] ?? null;
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(persist = true): void {
    for (const fn of this.listeners) fn(this.doc);
    if (persist) this.save();
  }

  private save(): void {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.doc));
    } catch { /* 容量超限等情况静默，导出 JSON 仍是可靠出口 */ }
  }

  private load(): ProjectDoc | null {
    if (typeof localStorage === 'undefined') return null;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as ProjectDoc;
      if (parsed.version !== 1 || !Array.isArray(parsed.records)) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  update(mutator: (draft: ProjectDoc) => void, persist = true): void {
    mutator(this.doc);
    this.emit(persist);
  }

  updateRecord(id: string, mutator: (draft: CoinRecord) => void): void {
    this.update(doc => {
      const rec = doc.records.find(r => r.id === id);
      if (rec) mutator(rec);
    });
  }

  addRecord(): CoinRecord {
    const rec = createRecord();
    this.update(doc => {
      doc.records.push(rec);
      doc.activeRecordId = rec.id;
    });
    return rec;
  }

  removeRecord(id: string): void {
    this.update(doc => {
      doc.records = doc.records.filter(r => r.id !== id);
      if (doc.activeRecordId === id) {
        doc.activeRecordId = doc.records[0]?.id ?? null;
      }
    });
  }

  selectRecord(id: string): void {
    this.update(doc => { doc.activeRecordId = id; });
  }

  addImage(recordId: string, img: CoinImage): void {
    this.updateRecord(recordId, rec => {
      // 同 kind 替换（正/背/侧/特写各一）
      rec.images = rec.images.filter(i => i.kind !== img.kind);
      rec.images.push(img);
      if (img.kind === 'detail' && (rec.detailZoom.cx === 0 && rec.detailZoom.cy === 0)) {
        rec.detailZoom = { scale: 2, cx: img.w / 2, cy: img.h / 2 };
      }
    });
  }

  removeImage(recordId: string, imageId: string): void {
    this.updateRecord(recordId, rec => {
      rec.images = rec.images.filter(i => i.id !== imageId);
    });
  }

  setSlotOffset(recordId: string, kind: ViewKind, x: number, y: number): void {
    this.updateRecord(recordId, rec => {
      rec.slotOffset[kind] = { x, y };
    });
  }

  exportJSON(): string {
    return JSON.stringify(this.doc, null, 2);
  }

  importJSON(text: string): void {
    const parsed = JSON.parse(text) as ProjectDoc;
    if (parsed.version !== 1 || !Array.isArray(parsed.records)) {
      throw new Error('项目文件版本不兼容');
    }
    this.doc = parsed;
    this.emit();
  }

  resetAll(): void {
    this.doc = createDoc();
    this.emit();
    if (typeof localStorage !== 'undefined') localStorage.removeItem(STORAGE_KEY);
  }
}

export const store = new Store();
