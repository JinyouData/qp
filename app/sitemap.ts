import fs from "node:fs";
import path from "node:path";
import type { MetadataRoute } from "next";

import { SITE_URL } from "@/lib/seo";
import { getAllInsights } from "@/lib/insights";
import { getAllOeCodes } from "@/lib/oe-catalog";
import { getAllCaseStudies, getAllCaseStudySlugs } from "@/lib/case-studies";
import { FALLBACK_PRODUCTS } from "@/lib/data";

/**
 * 站点地图在构建期静态生成。
 * 路由不是手写清单，而是递归遍历 app/ 下所有 page.tsx 自动推导：
 * 新增页面 / 新增产品 slug / 新增洞察文章，都会自动进入 sitemap。
 */
export const dynamic = "force-static";

const APP_DIR = path.join(process.cwd(), "app");
const PAGE_FILE = /^page\.(tsx?|jsx?|mdx)$/;
const DYNAMIC_SEGMENT = /\[[^\]]+\]/;

/** 动态段 [slug] 的真实值来源；新增动态目录时在此登记即可 */
const DYNAMIC_SOURCES: Record<string, () => string[]> = {
  "/products/[slug]": () => FALLBACK_PRODUCTS.map((p) => p.slug),
  "/insights/[slug]": () => getAllInsights().map((i) => i.slug),
  "/cases/[slug]": () => getAllCaseStudySlugs(),
  // OE 号词条：真实精选 JSON + MDX 人工词条生成独立可索引页面
  "/oe/[oe_code]": () => getAllOeCodes(),
  // 注意：所有 /page/N 分页链接已从 sitemap 剔除（SEO 诊断 P1）。
  // 列表首页 /cases、/insights 本身已收录，分页只是 URL 结构重复、无独立内容价值，
  // 且易造成 lastmod 失真与抓取预算浪费。具体过滤见 allIndexableRoutes。
};

interface DiscoveredRoute {
  route: string;
  noindex: boolean;
}

/**
 * 递归扫描 app/ 目录：
 * - 目录里有 page.tsx 即为一个有效路由
 * - (group) 路由组不产生 URL 片段；_ 开头的私有目录与 api/ 不进 sitemap
 * - 页面自己声明 noindex: true 的跳过，避免 sitemap 与 robots 指令互相矛盾
 */
function discoverRoutes(dir = APP_DIR, segments: string[] = []): DiscoveredRoute[] {
  if (!fs.existsSync(dir)) return [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const out: DiscoveredRoute[] = [];

  const page = entries.find((e) => e.isFile() && PAGE_FILE.test(e.name));
  if (page) {
    const source = fs.readFileSync(path.join(dir, page.name), "utf8");
    out.push({
      route: `/${segments.join("/")}`,
      noindex: /\bnoindex\s*:\s*true\b/.test(source),
    });
  }

  for (const e of entries) {
    if (!e.isDirectory()) continue;
    if (e.name.startsWith("_") || e.name.startsWith(".") || e.name === "api") continue;
    const isGroup = /^\(.+\)$/.test(e.name);
    out.push(
      ...discoverRoutes(path.join(dir, e.name), isGroup ? segments : [...segments, e.name])
    );
  }

  return out;
}

/** 把 [slug] 展开成真实 URL；未登记来源的动态路由不猜测，避免生成 404 条目 */
function allIndexableRoutes(): string[] {
  const urls = new Set<string>();

  // 已 301 到 /cases 的旧入口不进 sitemap（避免把权重导向跳转页）
  const REDIRECTED_TO_CASES = new Set<string>(["/content", "/insights", "/oe"]);

  // OE 词条超过 5 万条时，改由 sitemap-oe-N.xml 分片承载，主 sitemap 不再展开
  const oeIndexFile = path.join(process.cwd(), "public", "data", "oe-index.json");
  let oeTooMany = false;
  try {
    const parsed = JSON.parse(fs.readFileSync(oeIndexFile, "utf8")) as { oe_count?: number };
    oeTooMany = (parsed.oe_count ?? 0) > 50000;
  } catch {
    oeTooMany = false;
  }

  for (const { route, noindex } of discoverRoutes()) {
    if (noindex || REDIRECTED_TO_CASES.has(route)) continue;
    // P1：无条件剔除任何分页路由（/cases/page/N、/insights/page/N、
    // /cases/oe/page/N），只保留详情页与核心主干页。
    if (route.includes("/page/") || route.endsWith("/page")) continue;
    if (oeTooMany && route === "/oe/[oe_code]") continue;
    if (!DYNAMIC_SEGMENT.test(route)) {
      urls.add(route);
      continue;
    }
    const source = DYNAMIC_SOURCES[route];
    if (!source) continue;
    for (const slug of source()) {
      if (slug) urls.add(route.replace(DYNAMIC_SEGMENT, slug));
    }
  }

  const rank = (p: string) => (p === "/" ? 0 : p.startsWith("/products") ? 1 : 2);
  return Array.from(urls).sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}

/** 首页 1.0；产品中心与全部产品详情页 0.8；其余页面 0.5 */
function priorityOf(route: string): number {
  if (route === "/") return 1.0;
  // 工具库四个 AI 助手是重点落地页，与产品详情页同级权重
  if (route === "/products" || route.startsWith("/products/") || route.startsWith("/tools/")) return 0.8;
  // 案例词条是 SEO 独立收录落地点，优先级高于普通内页
  if (route === "/cases" || route.startsWith("/cases/")) return 0.7;
  // 深度观察分页与文章详情同为 SEO 收录重点
  if (route.startsWith("/insights/")) return 0.7;
  // OE 号词条是长尾精准搜索流量的独立落地点
  if (route.startsWith("/oe/")) return 0.7;
  return 0.5;
}

function changeFrequencyOf(route: string): MetadataRoute.Sitemap[number]["changeFrequency"] {
  if (route === "/" || route === "/cases") return "weekly";
  if (route === "/privacy" || route === "/terms") return "yearly";
  return "monthly";
}

/**
 * lastmod 真实化（SEO 诊断 P1）：不再全站统一用构建时间。
 * - OE 详情页：用 oe-index.json 的 meta.built_at（该批次数据引入时间）
 * - 深度观察 / 案例详情：用 MDX frontmatter 的 date（真实内容更新时间）
 * - 其它主干页：用对应 page.tsx 源文件的最后修改时间
 * 任一来源缺失时回退到源文件 mtime，最差回退到 epoch，绝不伪造「今天」。
 */
function oeBatchDate(): Date | null {
  try {
    const file = path.join(process.cwd(), "public", "data", "oe-index.json");
    const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as { meta?: { built_at?: string } };
    const built = parsed.meta?.built_at;
    if (!built) return null;
    // built_at 形如 "2026-11-24 16:58:14"（本地时间），补时区后解析
    const d = new Date(built.replace(" ", "T") + "+08:00");
    return Number.isNaN(d.getTime()) ? null : d;
  } catch {
    return null;
  }
}

function sourcePageDate(route: string): Date | null {
  // 动态详情页 /insights/[slug] 与 /cases/[slug] 的源文件是各自的 [slug]/page.tsx，
  // 取目录 mtime 无意义；优先用内容层 frontmatter 的 date。
  const slug = route.split("/").filter(Boolean).pop() ?? "";
  if (route.startsWith("/insights/")) {
    const item = getAllInsights().find((i) => i.slug === slug);
    if (item?.date) {
      const d = new Date(item.date);
      if (!Number.isNaN(d.getTime())) return d;
    }
  }
  if (route.startsWith("/cases/") && !route.includes("/oe/")) {
    const item = getAllCaseStudies().find((c) => c.slug === slug);
    if (item?.date) {
      const d = new Date(item.date);
      if (!Number.isNaN(d.getTime())) return d;
    }
  }
  return null;
}

function fileMtime(route: string): Date | null {
  // 把 /products/[slug] 这类展开后的 URL 还原到源文件目录：[slug] 段用通配符匹配。
  const parts = route.split("/").filter(Boolean);
  let dir = APP_DIR;
  for (const part of parts) {
    if (!fs.existsSync(dir)) return null;
    const candidate = path.join(dir, part);
    if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
      dir = candidate;
      continue;
    }
    // 动态段：找唯一一个 [xxx] 目录
    const dynamic = fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isDirectory() && e.name.startsWith("[") && e.name.endsWith("]"));
    if (dynamic.length === 1) {
      dir = path.join(dir, dynamic[0].name);
    } else {
      return null;
    }
  }
  const page = ["page.tsx", "page.ts", "page.jsx", "page.js", "page.mdx"]
    .map((f) => path.join(dir, f))
    .find((f) => fs.existsSync(f));
  if (!page) return null;
  return fs.statSync(page).mtime;
}

export default function sitemap(): MetadataRoute.Sitemap {
  const oeDate = oeBatchDate();

  return allIndexableRoutes().map((route) => {
    let lastModified: Date | null = null;
    if (route.startsWith("/oe/")) {
      lastModified = oeDate;
    } else {
      lastModified = sourcePageDate(route) ?? fileMtime(route);
    }
    return {
      url: `${SITE_URL}${route}`,
      lastModified: lastModified ?? new Date(0),
      changeFrequency: changeFrequencyOf(route),
      priority: priorityOf(route),
    };
  });
}
