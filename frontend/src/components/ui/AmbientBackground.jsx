export function AmbientBackground() {
  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
      {/* Base deep navy-black gradient */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 80% 55% at 50% -10%, rgba(79, 70, 229, 0.18), transparent 62%), radial-gradient(ellipse 60% 45% at 88% 12%, rgba(34, 211, 238, 0.08), transparent 55%), #080A12',
        }}
      />

      {/* Animated ambient orbs */}
      <div
        className="animate-ambient-a absolute -top-28 left-[18%] h-[460px] w-[460px] rounded-full opacity-30 blur-[120px]"
        style={{
          background: 'radial-gradient(circle, rgba(139, 92, 246, 0.55) 0%, rgba(79, 70, 229, 0.15) 55%, transparent 72%)',
        }}
      />
      <div
        className="animate-ambient-b absolute top-[36%] -right-24 h-[420px] w-[420px] rounded-full opacity-22 blur-[130px]"
        style={{
          background: 'radial-gradient(circle, rgba(34, 211, 238, 0.42) 0%, rgba(99, 102, 241, 0.16) 55%, transparent 75%)',
        }}
      />
      <div
        className="absolute -bottom-36 left-[34%] h-[380px] w-[540px] rounded-full opacity-18 blur-[125px]"
        style={{
          background: 'radial-gradient(circle, rgba(99, 102, 241, 0.48) 0%, transparent 70%)',
        }}
      />

      {/* Ultra-subtle geometric grid */}
      <div
        className="hairline-grid absolute inset-0 opacity-60"
        style={{
          maskImage: 'radial-gradient(ellipse 75% 65% at 50% 25%, black 20%, transparent 80%)',
          WebkitMaskImage: 'radial-gradient(ellipse 75% 65% at 50% 25%, black 20%, transparent 80%)',
        }}
      />
    </div>
  )
}
