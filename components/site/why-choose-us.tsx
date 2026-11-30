import { SectionHeading } from "./section-heading";

/**
 * 「为什么选择金游智库」核心壁垒模块（关于我们页下半部分）。
 * 5 步逻辑：有数据 / 够真实 / 靠时间 / 锁场景 / 见效率。
 * 视觉克制：白底细线卡片，数字用品牌色大号呈现，仅强调 312万 / 80% / 3年 / 2周。
 * 文案口径：匹配准确率一律用「保守估计…80%」，不使用任何绝对化准确率表述。
 */
const PILLARS = [
  {
    step: "01",
    figure: "312万",
    unit: "条真实记录",
    title: "有数据",
    desc: "底层 312 万条真实 SKU 记录，覆盖 1000+ 源头供货商，每一条都可回溯到原始来源。",
  },
  {
    step: "02",
    figure: "80%",
    unit: "保守估计",
    title: "够真实",
    desc: "非爬虫拼凑数据，来自一线真实业务。保守估计匹配准确率达到 80%，口径公开可核验。",
  },
  {
    step: "03",
    figure: "3年",
    unit: "垂直沉淀",
    title: "靠时间",
    desc: "三年汽配垂直场景持续沉淀，懂品类，也懂每个阶段的真实问题与坑位。",
  },
  {
    step: "04",
    figure: "闭环",
    unit: "业务锁定",
    title: "锁场景",
    desc: "在真实业务闭环里反复校验与使用，数据与规则彼此咬合，形成难以复制的深度锁定。",
  },
  {
    step: "05",
    figure: "2周",
    unit: "从 3 个月压缩",
    title: "见效率",
    desc: "把原本需要 3 个月的测试验证周期，压缩到 2 周，让决策更快落到可执行的结果上。",
  },
] as const;

export function WhyChooseUs() {
  return (
    <section className="section-pad bg-brand-cream">
      <div className="container-site">
        <SectionHeading
          tag="核心壁垒"
          title="为什么选择金游智库"
          desc="不是更像谁，而是五步都做实了：有数据、够真实、靠时间、锁场景、见效率。"
        />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {PILLARS.map((p) => (
            <article
              key={p.step}
              className="flex h-full flex-col rounded-xl border border-border/70 bg-card p-5 transition-colors hover:border-brand-green/40"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] tracking-widest text-muted-foreground/70">
                  {p.step}
                </span>
                <span className="h-1.5 w-1.5 rounded-full bg-brand-green/70" />
              </div>
              <p className="mt-5 whitespace-nowrap text-[clamp(26px,3vw,36px)] font-bold leading-none tracking-tight text-brand-green">
                {p.figure}
              </p>
              <p className="mt-1.5 text-[11px] text-muted-foreground">{p.unit}</p>
              <h3 className="mt-5 text-sm font-bold">{p.title}</h3>
              <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{p.desc}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
