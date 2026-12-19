export function Logo({ collapsed = false, size = 34 }) {
  return (
    <div className="flex items-center gap-3 select-none">
      <div
        className="relative flex items-center justify-center rounded-xl shrink-0"
        style={{ width: size, height: size }}
      >
        <div
          className="absolute inset-0 rounded-xl opacity-75 blur-md"
          style={{
            background:
              'linear-gradient(135deg, rgba(139,92,246,0.75) 0%, rgba(99,102,241,0.55) 55%, rgba(34,211,238,0.6) 100%)',
          }}
        />
        <svg
          width={size}
          height={size}
          viewBox="0 0 40 40"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="relative z-10"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="piq-bg" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#1E1B4B" />
              <stop offset="50%" stopColor="#0F172A" />
              <stop offset="100%" stopColor="#082F49" />
            </linearGradient>
            <linearGradient id="piq-stroke" x1="6" y1="4" x2="34" y2="36" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#C4B5FD" />
              <stop offset="50%" stopColor="#818CF8" />
              <stop offset="100%" stopColor="#22D3EE" />
            </linearGradient>
          </defs>
          <rect
            x="1"
            y="1"
            width="38"
            height="38"
            rx="11"
            fill="url(#piq-bg)"
            stroke="url(#piq-stroke)"
            strokeWidth="1.4"
            strokeOpacity="0.7"
          />
          {/* Geometric evidence prism / check shield */}
          <path
            d="M20 7.5L30.5 13.5V22.5C30.5 27.6 25.9 31.3 20 33C14.1 31.3 9.5 27.6 9.5 22.5V13.5L20 7.5Z"
            stroke="url(#piq-stroke)"
            strokeWidth="1.8"
            fill="rgba(99, 102, 241, 0.14)"
          />
          <path
            d="M15.2 20.1L18.5 23.4L25.2 16.4"
            stroke="#E0F2FE"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="20" cy="11.8" r="1.4" fill="#22D3EE" />
        </svg>
      </div>
      {!collapsed && (
        <div className="min-w-0 leading-tight">
          <div className="flex items-center gap-1.5">
            <span className="font-display text-[17px] font-bold tracking-tight text-white">
              Proof<span className="gradient-text-violet">IQ</span>
            </span>
            <span className="rounded-md border border-violet-400/25 bg-violet-500/10 px-1.5 py-0.5 font-mono text-[9px] font-medium uppercase tracking-wider text-violet-300">
              AI
            </span>
          </div>
          <p className="truncate text-[11px] font-medium text-slate-400">
            Evidence &amp; Decision Agent
          </p>
        </div>
      )}
    </div>
  )
}
