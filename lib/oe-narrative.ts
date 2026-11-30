/* ============================================================
   OE 号自动文案 · 价格跨度与样本量判定（纯函数，Edge / Node 通用）

   SEO 质量红线（外部诊断 P0，2026-11-30）：
   1. 跨度为 0 / 只有一个参考价 —— 禁止声称「存在价差空间」，
      改为「当前仅有单一参考价，暂无法判断价差空间」。
   2. 样本量 < 3 —— 不输出绝对性利润结论，提示「样本较少，仅供参考」。
   3. 只有跨度 > 0 时，才输出「存在价差空间」。

   本文件不含 node:fs / node:path，可被 Edge Runtime 直接打包；
   lib/oe-catalog-edge.ts 与 lib/oe-catalog.ts 共用同一套判定，避免口径漂移。
   ============================================================ */

export interface OePriceRange {
  min?: number;
  max?: number;
  avg?: number;
  currency?: string;
  /** 可选价格样本点字段：当前 oe-index / oe_entries 尚未落库此字段，
      中控台后续批次若带上则参与样本量判定，不带时不臆测。 */
  sample_count?: number;
  samples?: number;
  sampleSize?: number;
}

function toNumber(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

export interface OeSummaryInput {
  oeCode: string;
  partName: string;
  margin: string;
  /** 数据来源口径：底层库 / 中控台批次 */
  source: string;
  price: OePriceRange;
  /** 顶层样本量字段（部分批次可能放在条目顶层而非 price_range 内） */
  sampleCount?: number | null;
}

/** 生成 aiSummary 第一条（毛利带 + 价格区间 / 价差结论） */
export function buildOeSummary(input: OeSummaryInput): string {
  const { oeCode, partName, margin, source, price } = input;
  const min = toNumber(price.min) ?? 0;
  const max = toNumber(price.max) ?? 0;
  const avg = toNumber(price.avg) ?? 0;
  const span = Math.round((max - min) * 100) / 100;

  // 跨度为 0、只有一个参考价，或后端未给出有效价格 —— 一律按单一参考价处理
  const single = !(max > min);

  // 样本量：优先显式字段；当前数据无此字段时不臆测样本不足，避免误伤合法页面
  const rawSample =
    toNumber(input.sampleCount) ??
    toNumber(price.sample_count) ??
    toNumber(price.samples) ??
    toNumber(price.sampleSize);
  const tooFew = !single && rawSample !== null && rawSample < 3;

  // 样本不可靠时不给绝对性利润结论
  const marginPhrase =
    single || tooFew
      ? `${source}记录的毛利参考带为 ${margin}（样本有限，仅供参考）`
      : `${source}观测到的黄金毛利带为 ${margin}`;

  let pricePhrase: string;
  if (single) {
    pricePhrase = `价格参考 ¥${min}（单一报价），当前仅有单一参考价，暂无法判断价差空间`;
  } else if (tooFew) {
    pricePhrase =
      `价格区间 ¥${min}–¥${max}（均价 ¥${avg}，跨度 ¥${span}），` +
      `样本较少，仅供参考，暂不足以判断稳定的价差空间`;
  } else {
    pricePhrase =
      `价格区间 ¥${min}–¥${max}（均价 ¥${avg}，跨度 ¥${span}），` +
      `说明该 OE 号在不同渠道间存在价差空间`;
  }

  return `${oeCode} 归属「${partName}」品类，${marginPhrase}；${pricePhrase}。`;
}
