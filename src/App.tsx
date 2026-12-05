import { giftConfig } from './config/giftConfig';

/**
 * T-01 工程底座占位页。
 * 果冻海、群岛与提灯旅人将在 T-04 起接入，这里仅展示品牌占位与安全区适配。
 */
export default function App() {
  return (
    <main className="relative min-h-[100dvh] overflow-hidden bg-skyTop text-slate-100">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_18%_18%,rgba(179,136,255,0.22),transparent_42%),radial-gradient(circle_at_82%_12%,rgba(79,255,176,0.16),transparent_38%),radial-gradient(circle_at_50%_100%,rgba(57,229,201,0.24),transparent_55%)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-black/40 to-transparent"
      />

      <section className="safe-inline relative mx-auto flex min-h-[100dvh] w-full max-w-md flex-col items-center justify-center px-6 py-16 text-center">
        <p className="mb-3 text-[0.68rem] uppercase tracking-[0.42em] text-auroraPrimary/80">
          Starlight Jelly Island
        </p>

        <h1 className="bg-gradient-to-b from-white via-[#F2F8FF] to-[#A9F7E6] bg-clip-text text-4xl font-semibold leading-tight text-transparent drop-shadow-[0_0_22px_rgba(79,255,176,0.28)]">
          午夜微缩星境
        </h1>

        <p className="mt-4 max-w-xs text-sm leading-7 text-slate-300/90">
          一座正在凝结的果冻海群岛，
          <br />
          和一整年的好朋友祝福。
        </p>

        <div className="mt-10 flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-4 py-2 text-xs text-slate-300/80 backdrop-blur">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-auroraPrimary/70" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-auroraPrimary" />
          </span>
          工程底座已就绪 · 果冻海正在凝结
        </div>

        <div className="mt-8 rounded-2xl border border-white/10 bg-white/[0.035] px-5 py-4 text-sm text-slate-300 shadow-glow-jelly backdrop-blur">
          <p className="text-[0.7rem] uppercase tracking-[0.3em] text-warmAccent/80">To</p>
          <p className="mt-1 text-base font-medium text-white">{giftConfig.recipient.nickname}</p>
          <p className="mt-1 text-xs leading-6 text-slate-400">
            {giftConfig.recipient.welcomeSubtitle}
          </p>
        </div>

        <p className="mt-10 text-[0.65rem] tracking-[0.24em] text-slate-500">
          FIRST STAGE · LOOK-DEV IN PROGRESS
        </p>
      </section>
    </main>
  );
}
