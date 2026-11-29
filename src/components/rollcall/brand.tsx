export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`rc-brand${compact ? " rc-brand-compact" : ""}`} aria-label="RollCall Pro">
      <span className="rc-brand-mark" aria-hidden="true">RC</span>
      <span className="rc-brand-name">ROLLCALL PRO</span>
    </div>
  );
}