/**
 * opentype.js 字体服务：
 * - 加载本地打包的 Noto Serif SC TTF（出版级中文字形）
 * - 统一文本测量（版式避让使用同一度量）
 * - 导出时把文字转成 SVG path（出版方不依赖字体环境）
 */
import opentype from 'opentype.js';
import regularUrl from '@expo-google-fonts/noto-serif-sc/400Regular/NotoSerifSC_400Regular.ttf?url';
import boldUrl from '@expo-google-fonts/noto-serif-sc/600SemiBold/NotoSerifSC_600SemiBold.ttf?url';
import type { Font } from 'opentype.js';

export interface LoadedFont {
  font: Font;
  /** 与 Paper 点坐标一致的字号基准 */
  size: number;
}

class FontService {
  private regular: Font | null = null;
  private bold: Font | null = null;
  private loading: Promise<void> | null = null;
  private fallbackCtx: CanvasRenderingContext2D | null = null;

  async load(): Promise<void> {
    if (this.regular && this.bold) return;
    if (this.loading) return this.loading;
    this.loading = (async () => {
      const [regBuf, boldBuf] = await Promise.all([fetch(regularUrl).then(r => r.arrayBuffer()), fetch(boldUrl).then(r => r.arrayBuffer())]);
      this.regular = opentype.parse(regBuf);
      this.bold = opentype.parse(boldBuf);
      // 同时确保 CSS 字体族可用，Paper PointText 才能命中字形
      if (document.fonts) await document.fonts.ready;
    })();
    return this.loading;
  }

  get ready(): boolean { return this.regular !== null && this.bold !== null; }

  private pick(bold: boolean): Font | null {
    return bold ? this.bold : this.regular;
  }

  /** opentype 未就绪时的 canvas 降级度量（同 pt 单位） */
  private fallbackMeasure(text: string, size: number, bold: boolean): number {
    if (typeof document === 'undefined') return [...text].length * size;
    if (!this.fallbackCtx) {
      this.fallbackCtx = document.createElement('canvas').getContext('2d');
    }
    const ctx = this.fallbackCtx;
    if (!ctx) return [...text].length * size;
    ctx.font = `${bold ? 600 : 400} ${size}px 'Noto Serif SC', serif`;
    return ctx.measureText(text).width;
  }

  /** 文本宽度，单位 pt；字体未就绪时走 canvas 降级 */
  measure(text: string, size: number, bold = false): number {
    const f = this.pick(bold);
    if (!f) return this.fallbackMeasure(text, size, bold);
    return f.getPath(text, 0, 0, size).getBoundingBox().x2;
  }

  /** 行高（按字体 units 估算，近似 1.32em） */
  lineHeight(size: number): number {
    return size * 1.32;
  }

  /**
   * 生成 opentype Path（基线坐标 x, y）。
   * 调用方可 path.toDOMElement() 或 path.toPathData()。
   */
  toPath(text: string, x: number, y: number, size: number, bold = false): opentype.Path {
    const f = this.pick(bold);
    if (!f) throw new Error('导出转曲前字体尚未加载，请 await fontService.load()');
    return f.getPath(text, x, y, size);
  }

  /** 转 SVG path d 字符串，供自绘 SVG 导出 */
  toPathData(text: string, x: number, y: number, size: number, bold = false): string {
    return this.toPath(text, x, y, size, bold).toPathData(4);
  }
}

export const fontService = new FontService();
