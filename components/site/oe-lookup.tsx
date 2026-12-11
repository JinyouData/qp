"use client";

/* eslint-disable @next/next/no-img-element */

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, Loader2, LockKeyhole, Search, ShieldCheck } from "lucide-react";

import { Button } from "@/components/ui/button";
import { WecomDialog } from "@/components/site/wecom-dialog";

/* ============================================================
   首屏「OE 号免费试查」极简组件

   展示口径（残缺但有用）：
   - 建议售价 / 预估毛利 / 适配车型「共 N 款」
   - 车型清单：马赛克遮挡，悬浮提示「完整适配清单请登录中控台查看」
   - 绝不渲染供应商 / 来源价字段（接口本身也不返回）
   转化收口：结果下方「前往金游智库解锁完整查询权限」→ 企微名片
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
    };
  }
}

export function OeLookup() {
  const [code, setCode] = useState("");
  const [token, setToken] = useState("");
  const [status, setStatus] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [message, setMessage] = useState("");
  const [data, setData] = useState<LookupData | null>(null);
  const [verified, setVerified] = useState(false);
  const [captchaError, setCaptchaError] = useState(false);
  const [wecomOpen, setWecomOpen] = useState(false);
  const widgetHost = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | undefined>(undefined);
  const scriptLoaded = useRef(false);
  /** 回调是否已完成：用于 15 秒兜底，避免脚本静默失败时一直转 */
  const doneRef = useRef(false);
  /** 供重试时重新渲染挂件（脚本加载失败/挂件未生成时用） */
  const renderRef = useRef<() => void>(() => {});

  const captchaReady = Boolean(SITE_KEY);

  // 显式渲染 Turnstile（脚本只加载一次；失败可重试，完成自动收起）
  useEffect(() => {
    if (!captchaReady || !widgetHost.current) return;
    let cancelled = false;
    let guard: ReturnType<typeof setTimeout> | undefined;

    const render = () => {
      if (cancelled || !widgetHost.current || !window.turnstile) return;
      if (widgetHost.current.childElementCount > 0) return;
      doneRef.current = false;
      widgetId.current = window.turnstile.render(widgetHost.current, {
        sitekey: SITE_KEY,
        // 注意：interaction-only 在部分手机浏览器（如微信内置 Safari）会静默不回调，
        // 导致一直转；改回 always 保证可见可完成，验证通过后由状态行自动收起挂件。
        appearance: "always",
        execution: "render",
        callback: (t: string) => {
          doneRef.current = true;
          setToken(t);
          setVerified(true);
          setCaptchaError(false);
        },
        "error-callback": () => {
          doneRef.current = false;
          setToken("");
          setVerified(false);
          setCaptchaError(true);
        },
        "expired-callback": () => {
          doneRef.current = false;
          setToken("");
          setVerified(false);
          setCaptchaError(false);
        },
        theme: "light",
        // flexible：宽度自适应容器、高度 65px，比 compact 的 140px 矮很多
        size: "flexible",
      });
    };
    renderRef.current = render;

    // 15 秒内既没成功也没明确报错 → 判定静默失败，给用户重试入口，绝不无限转
    guard = setTimeout(() => {
      if (!cancelled && !doneRef.current) setCaptchaError(true);
    }, 15000);

    if (window.turnstile) {
      render();
    } else if (!scriptLoaded.current) {
      scriptLoaded.current = true;
      const script = document.createElement("script");
      script.src = TURNSTILE_SCRIPT;
      script.async = true;
      script.defer = true;
      script.onload = render;
      script.onerror = () => {
        if (!cancelled) setCaptchaError(true);
      };
      document.head.appendChild(script);
    }
    return () => {
      cancelled = true;
      if (guard) clearTimeout(guard);
    };
  }, [captchaReady]);

  const resetCaptcha = useCallback(() => {
    setToken("");
    setVerified(false);
    setCaptchaError(false);
    doneRef.current = false;
    try {
      // 挂件没生成（脚本加载失败/首次尚未渲染）时重新渲染，否则只 reset 换一次性令牌
      if (
        window.turnstile &&
        (!widgetHost.current || widgetHost.current.childElementCount === 0)
      ) {
        renderRef.current();
      } else {
        window.turnstile?.reset(widgetId.current);
      }
    } catch {
      renderRef.current();
    }
  }, []);

  const verifying = captchaReady && !verified && !captchaError;

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!captchaReady) {
      setStatus("error");
      setMessage("体验查询即将开放，敬请期待。");
      return;
    }
    if (captchaError) {
      setStatus("error");
      setMessage("安全验证失败，请点击下方重试。");
      return;
    }
    if (!token) {
      setStatus("error");
      setMessage("安全校验中，请稍候再点一次。");
      return;
    }
    setStatus("loading");
    setMessage("");
    setData(null);
    try {
      const res = await fetch("/api/oe-lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ oe_code: code.trim(), turnstileToken: token }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        data?: LookupData;
        message?: string;
      };
      if (!res.ok || !json.ok || !json.data) {
        setStatus("error");
        setMessage(json.message ?? "查询失败，请稍后重试。");
      } else {
        setData(json.data);
        setStatus("done");
      }
    } catch {
      setStatus("error");
      setMessage("网络异常，请稍后重试。");
    } finally {
      // 令牌一次性；无论成败都重置，防止复用
      resetCaptcha();
    }
  }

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
            disabled={status === "loading" || verifying}
            className="h-10 shrink-0 rounded-lg px-5"
          >
            {status === "loading" ? (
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

        {/* Turnstile 状态：interaction-only 模式下绝大多数访客看不到挂件；
            验证通过后收起挂件，只留一行极轻的状态提示，不再一直挂着大方框 */}
        <div className="mt-2.5">
          {captchaReady ? (
            <>
              <div className="min-h-[16px]">
                {captchaError ? (
                  <button
                    type="button"
                    onClick={resetCaptcha}
                    className="inline-flex items-center gap-1 text-[11px] text-brand-orange-ink underline underline-offset-2"
                  >
                    <ShieldCheck className="h-3 w-3" strokeWidth={1.75} />
                    安全验证失败，点击重试
                  </button>
                ) : verified ? (
                  <span className="inline-flex items-center gap-1 text-[11px] text-brand-green">
                    <ShieldCheck className="h-3 w-3" strokeWidth={2} />
                    安全验证已通过
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    安全校验中…
                  </span>
                )}
              </div>
              {/* 保持挂载，reset 时才能重新Challenge；验证通过后视觉收起 */}
              <div ref={widgetHost} className={verified ? "hidden" : "turnstile-host"} />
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
      {status === "error" && message && (
        <p role="alert" className="mt-2 rounded-lg bg-brand-orange-soft px-3 py-2 text-xs leading-relaxed text-brand-orange-ink">
          {message}
        </p>
      )}

      {/* 查询结果：残缺展示 + 转化收口 */}
      {status === "done" && data && (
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
              title="完整适配清单请登录中控台查看"
            >
              {/* 马赛克条纹：纯装饰，不含任何真实车型信息 */}
              <div className="flex flex-col justify-center gap-1.5 px-2.5" aria-hidden>
                <span className="block h-2 w-3/5 rounded-full bg-foreground/15 blur-[2px]" />
                <span className="block h-2 w-4/5 rounded-full bg-foreground/15 blur-[2px]" />
              </div>
              <div className="absolute inset-0 flex items-center justify-center bg-white/45 opacity-100 transition-opacity">
                <span className="flex items-center gap-1 text-[11px] font-medium text-foreground/80">
                  <LockKeyhole className="h-3 w-3" /> 完整适配清单请登录中控台查看
                </span>
              </div>
            </div>
          </div>

          <p className="mt-2.5 flex items-center gap-1 text-[11px] text-muted-foreground">
            <ShieldCheck className="h-3 w-3 text-brand-green" strokeWidth={1.75} />
            今日还可免费查询 {data.remaining} 次
          </p>

          {/* 转化收口：解锁完整权限 → 企微名片 */}
          <Button
            type="button"
            variant="orange"
            className="mt-3 h-11 w-full rounded-lg text-sm font-bold"
            onClick={() => setWecomOpen(true)}
          >
            👉 前往金游智库解锁完整查询权限
          </Button>
          <p className="mt-2 text-center text-[11px] text-muted-foreground">
            还没有账号？扫码添加主理人，备注「官网」优先通过
          </p>
        </div>
      )}

      <WecomDialog
        open={wecomOpen}
        onOpenChange={setWecomOpen}
        from="home-oe-lookup-unlock"
        subject="OE 号免费试查 · 解锁完整权限"
      />
    </div>
  );
}
