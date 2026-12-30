"use client";

/* eslint-disable @next/next/no-img-element */

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, Loader2, LockKeyhole, Search, ShieldCheck } from "lucide-react";

import { Button } from "@/components/ui/button";
import { WecomResultCard } from "@/components/site/wecom-result-card";

/* ============================================================
   首屏「OE 号免费试查」极简组件

   展示口径（残缺但有用）：
   - 建议售价 / 预估毛利 / 适配车型「共 N 款」
   - 车型清单：马赛克遮挡，明示「完整适配明细仅 999 元/年数据智库年卡提供」
   - 绝不渲染供应商 / 来源价字段（接口本身也不返回）
   转化收口：结果下方「前往金游智库解锁完整查询权限」→ 企微名片

   Turnstile 状态机（2026-12-21 重构，修复手机端反复转圈）：
   - 脚本尽早预加载且幂等，加载失败允许真正重试
   - 点一次查询＝一次 challenge + 自动衔接查询，token 一次性不复用
   - 每一次 challenge 都单独挂 15 秒超时兜底，绝不无限转
   - 验证完成 / 查询结束后 remove 挂件，不再有 hidden 容器里 reset 的坑
   ============================================================ */

interface LookupData {
  oeCode: string;
  partName: string;
  price: number;
  margin: string;
  fitmentCount: number;
  remaining: number;
}

const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "";
const TURNSTILE_SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
const CAPTCHA_TIMEOUT_MS = 15000;

declare global {
  interface Window {
    turnstile?: {
      render: (
        el: HTMLElement,
        opts: {
          sitekey: string;
          callback: (token: string) => void;
          "error-callback"?: () => void;
          "expired-callback"?: () => void;
          theme?: "light" | "dark";
          size?: "normal" | "compact" | "flexible";
          appearance?: "always" | "execute" | "interaction-only";
          execution?: "render" | "execute";
        }
      ) => string;
      reset: (widgetId?: string) => void;
      remove: (widgetId?: string) => void;
    };
  }
}

type Phase = "idle" | "verifying" | "querying" | "done" | "error";

export function OeLookup() {
  const [code, setCode] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [message, setMessage] = useState("");
  const [data, setData] = useState<LookupData | null>(null);

  /** 点查询时锁定的 OE 号：challenge 回调后用它发起查询，避免用户中途改输入串号 */
  const pendingCode = useRef("");
  const widgetHost = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | undefined>(undefined);
  /** 脚本加载的幂等 Promise；失败时置空以允许重试 */
  const scriptPromise = useRef<Promise<void> | null>(null);
  /** 当前 challenge 的超时兜底 timer，每次挑战都重新挂 */
  const guardTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const captchaReady = Boolean(SITE_KEY);

  /** 幂等加载 Turnstile 脚本；失败清空 Promise，重试时能真正重新加载 */
  const loadScript = useCallback((): Promise<void> => {
    if (typeof window === "undefined") return Promise.reject(new Error("no window"));
    if (window.turnstile) return Promise.resolve();
    if (scriptPromise.current) return scriptPromise.current;
    scriptPromise.current = new Promise<void>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = TURNSTILE_SCRIPT;
      script.async = true;
      script.defer = true;
      script.onload = () => resolve();
      script.onerror = () => {
        scriptPromise.current = null;
        reject(new Error("turnstile script load failed"));
      };
      document.head.appendChild(script);
    });
    return scriptPromise.current;
  }, []);

  const clearGuard = useCallback(() => {
    if (guardTimer.current) {
      clearTimeout(guardTimer.current);
      guardTimer.current = undefined;
    }
  }, []);

  /** 每次 challenge 都独立挂兜底：超时 = 静默失败，给用户明确重试入口 */
  const armGuard = useCallback(() => {
    clearGuard();
    guardTimer.current = setTimeout(() => {
      setPhase("error");
      setMessage("安全验证超时或网络较慢，请点击重试。");
    }, CAPTCHA_TIMEOUT_MS);
  }, [clearGuard]);

  /** 销毁挂件：验证通过后收起，避免 hidden 容器里 reset 的异常 */
  const destroyWidget = useCallback(() => {
    if (widgetId.current) {
      try {
        window.turnstile?.remove(widgetId.current);
      } catch {
        /* 挂件已失效时忽略 */
      }
      widgetId.current = undefined;
    }
    if (widgetHost.current) widgetHost.current.innerHTML = "";
  }, []);

  /** 拿到 token 后直接查询，验证与查询一次点完成 */
  const runQuery = useCallback(
    async (oe: string, tk: string) => {
      setPhase("querying");
      setMessage("");
      setData(null);
      try {
        const res = await fetch("/api/oe-lookup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ oe_code: oe, turnstileToken: tk }),
        });
        const json = (await res.json()) as {
          ok?: boolean;
          data?: LookupData;
          message?: string;
        };
        if (!res.ok || !json.ok || !json.data) {
          setPhase("error");
          setMessage(json.message ?? "查询失败，请稍后重试。");
        } else {
          setData(json.data);
          setPhase("done");
        }
      } catch {
        setPhase("error");
        setMessage("网络异常，请稍后重试。");
      } finally {
        clearGuard();
        destroyWidget();
      }
    },
    [clearGuard, destroyWidget]
  );

  /** 发起一轮完整 challenge：脚本 → 渲染挂件 → 回调自动查询 */
  const startChallenge = useCallback(async () => {
    setPhase("verifying");
    setMessage("");
    // 从点击就计时，把脚本加载时间也算进去
    armGuard();
    try {
      await loadScript();
    } catch {
      clearGuard();
      setPhase("error");
      setMessage("安全组件加载失败，请检查网络后重试。");
      return;
    }
    if (!widgetHost.current || !window.turnstile) {
      clearGuard();
      setPhase("error");
      setMessage("安全组件不可用，请刷新页面重试。");
      return;
    }
    destroyWidget();
    try {
      widgetId.current = window.turnstile.render(widgetHost.current, {
        sitekey: SITE_KEY,
        // always：可见可完成；interaction-only 在部分手机浏览器静默不回调
        appearance: "always",
        execution: "render",
        theme: "light",
        // flexible：宽度自适应、约 65px 高
        size: "flexible",
        callback: (t: string) => {
          clearGuard();
          runQuery(pendingCode.current, t);
        },
        "error-callback": () => {
          clearGuard();
          setPhase("error");
          setMessage("安全验证失败，请点击重试。");
        },
        "expired-callback": () => {
          clearGuard();
          setPhase("error");
          setMessage("安全验证已过期，请点击重试。");
        },
      });
    } catch {
      clearGuard();
      setPhase("error");
      setMessage("安全验证初始化失败，请重试。");
    }
  }, [armGuard, clearGuard, destroyWidget, loadScript, runQuery]);

  // 页面进入即预加载脚本（Cloudflare 建议尽早执行），但不渲染挂件
  useEffect(() => {
    if (!captchaReady) return;
    loadScript().catch(() => {
      /* 首屏预加载失败不打扰用户，等点查询时再试 */
    });
    return () => clearGuard();
  }, [captchaReady, loadScript, clearGuard]);

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!captchaReady) {
      setPhase("error");
      setMessage("体验查询即将开放，敬请期待。");
      return;
    }
    if (phase === "verifying" || phase === "querying") return;
    const trimmed = code.trim();
    if (!trimmed) {
      setPhase("error");
      setMessage("请输入 OE 号。");
      return;
    }
    pendingCode.current = trimmed;
    // token 一次性：每次查询都重新验证，点一次自动完成验证 + 查询
    void startChallenge();
  }

  const verifying = phase === "verifying";
  const querying = phase === "querying";
  const verified = phase === "done" || phase === "querying";

  return (
    <div className="mt-7 rounded-xl border border-brand-green/15 bg-white/80 p-4 shadow-sm backdrop-blur-sm md:mt-8 md:p-5">
      {/* 标题行 */}
      <div className="flex items-center gap-2">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand-green-soft text-brand-green">
          <Search className="h-3.5 w-3.5" strokeWidth={2} />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-bold leading-snug">OE 号免费试查</p>
          <p className="text-[11px] leading-tight text-muted-foreground">
            输入 OE 号，先看看底层数据怎么说话
          </p>
        </div>
        <span className="ml-auto hidden shrink-0 rounded-full bg-brand-green-soft px-2 py-0.5 text-[10px] font-semibold text-brand-green sm:inline-block">
          每天 3 次
        </span>
      </div>

      {/* 查询表单 */}
      <form onSubmit={onSubmit} className="mt-3">
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="例如：06H103495"
            aria-label="OE 号"
            maxLength={32}
            className="h-10 min-w-0 flex-1 rounded-lg border bg-white px-3 text-sm outline-none transition-colors placeholder:text-muted-foreground/60 focus:border-brand-green focus:ring-2 focus:ring-brand-green/20"
          />
          <Button
            type="submit"
            size="default"
            disabled={verifying || querying}
            className="h-10 shrink-0 rounded-lg px-5"
          >
            {querying ? (
              <>
                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> 查询中
              </>
            ) : verifying ? (
              <>
                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> 校验中
              </>
            ) : (
              <>
                免费查询 <ArrowRight className="ml-1 h-4 w-4" />
              </>
            )}
          </Button>
        </div>

        {/* Turnstile 状态：只在验证中显示挂件，完成即销毁，失败给明确重试 */}
        <div className="mt-2.5">
          {captchaReady ? (
            <>
              <div className="min-h-[16px]">
                {phase === "error" ? (
                  <button
                    type="button"
                    onClick={() => void startChallenge()}
                    className="inline-flex items-center gap-1 text-[11px] text-brand-orange-ink underline underline-offset-2"
                  >
                    <ShieldCheck className="h-3 w-3" strokeWidth={1.75} />
                    验证未通过，点击重试
                  </button>
                ) : verified ? (
                  <span className="inline-flex items-center gap-1 text-[11px] text-brand-green">
                    <ShieldCheck className="h-3 w-3" strokeWidth={2} />
                    安全验证已通过
                  </span>
                ) : verifying ? (
                  <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    安全校验中，首次加载可能较慢…
                  </span>
                ) : null}
              </div>
              {/* 挂件容器常驻；验证时 render，结束由 destroyWidget 清空 */}
              <div ref={widgetHost} className="turnstile-host" />
            </>
          ) : (
            <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <ShieldCheck className="h-3.5 w-3.5 text-brand-green" strokeWidth={1.75} />
              体验查询即将开放，完整数据可联系主理人获取。
            </p>
          )}
        </div>
      </form>

      {/* 错误提示 */}
      {phase === "error" && message && (
        <p role="alert" className="mt-2 rounded-lg bg-brand-orange-soft px-3 py-2 text-xs leading-relaxed text-brand-orange-ink">
          {message}
        </p>
      )}

      {/* 查询结果：残缺展示 + 转化收口 */}
      {phase === "done" && data && (
        <div className="mt-4 rounded-xl border border-brand-green/20 bg-brand-green-soft/30 p-4">
          <div className="flex items-baseline justify-between gap-3">
            <p className="truncate text-sm font-bold">{data.oeCode}</p>
            <span className="shrink-0 text-[11px] text-muted-foreground">
              {data.partName}
            </span>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-3">
            <div className="rounded-lg border bg-white px-3 py-2.5">
              <p className="text-[11px] text-muted-foreground">建议售价</p>
              <p className="mt-0.5 text-lg font-bold text-brand-green">
                ¥{data.price.toLocaleString("zh-CN", { maximumFractionDigits: 2 })}
              </p>
            </div>
            <div className="rounded-lg border bg-white px-3 py-2.5">
              <p className="text-[11px] text-muted-foreground">预估毛利</p>
              <p className="mt-0.5 text-lg font-bold text-brand-green">{data.margin || "—"}</p>
            </div>
          </div>

          {/* 适配车型：只给数量，清单马赛克遮挡 */}
          <div className="mt-3 rounded-lg border bg-white px-3 py-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] text-muted-foreground">适配车型</p>
              <p className="text-sm font-bold">共适配 {data.fitmentCount} 款车型</p>
            </div>
            <div
              className="group/mosaic relative mt-2 h-9 select-none overflow-hidden rounded-md bg-muted/60"
              title="完整适配明细仅 999 元/年数据智库年卡提供"
            >
              {/* 马赛克条纹：纯装饰，不含任何真实车型信息 */}
              <div className="flex flex-col justify-center gap-1.5 px-2.5" aria-hidden>
                <span className="block h-2 w-3/5 rounded-full bg-foreground/15 blur-[2px]" />
                <span className="block h-2 w-4/5 rounded-full bg-foreground/15 blur-[2px]" />
              </div>
              <div className="absolute inset-0 flex items-center justify-center bg-white/45 opacity-100 transition-opacity">
                <span className="flex items-center gap-1 text-[11px] font-medium text-foreground/80">
                  <LockKeyhole className="h-3 w-3" /> 完整适配明细仅 999 元/年数据智库年卡提供
                </span>
              </div>
            </div>
          </div>

          <p className="mt-2.5 flex items-center gap-1 text-[11px] text-muted-foreground">
            <ShieldCheck className="h-3 w-3 text-brand-green" strokeWidth={1.75} />
            今日还可免费查询 {data.remaining} 次
          </p>

          {/* 转化收口：结果页企微引导 → 全站统一主理人名片 */}
          <WecomResultCard
            from="home-oe-lookup-result"
            subject={`${data.oeCode} 试查结果 · 三档套餐与完整适配明细`}
          />
        </div>
      )}
    </div>
  );
}
