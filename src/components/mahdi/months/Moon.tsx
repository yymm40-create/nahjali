// The moon of a night, drawn from its phase (0 = new, 0.5 = full): a disc and its lit part. Colours from the tokens.

export default function Moon({ phase, size = 44, label }: { phase: number; size?: number; label?: string }) {
  const r = 10, cx = 12, cy = 12;
  const k = (1 - Math.cos(2 * Math.PI * phase)) / 2; // lit share
  const rx = Math.abs(1 - 2 * k) * r;
  const waxing = phase < 0.5;
  const crescent = k < 0.5;
  // waxing: lit on the right; the terminator bulges to the lit side while a crescent
  const d = waxing
    ? `M${cx} ${cy - r}A${r} ${r} 0 0 1 ${cx} ${cy + r}A${rx} ${r} 0 0 ${crescent ? 0 : 1} ${cx} ${cy - r}z`
    : `M${cx} ${cy - r}A${r} ${r} 0 0 0 ${cx} ${cy + r}A${rx} ${r} 0 0 ${crescent ? 1 : 0} ${cx} ${cy - r}z`;
  return (
    <svg className="mo-moon" width={size} height={size} viewBox="0 0 24 24" role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <circle className="disc" cx={cx} cy={cy} r={r} strokeWidth="0.8" />
      {k > 0.01 && <path className="lit" d={d} />}
    </svg>
  );
}
