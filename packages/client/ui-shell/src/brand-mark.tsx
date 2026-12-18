import type { SVGProps } from "react"

const BRAND_MARK_STYLE = `
@keyframes orahako-brand-blink {
  0%, 90%, 100% { transform: scaleY(1); }
  94% { transform: scaleY(0.1); }
  98% { transform: scaleY(1); }
}
@keyframes orahako-brand-squish {
  0% { transform: scale(1, 1); }
  30% { transform: scale(1.08, 0.91); }
  65% { transform: scale(0.97, 1.04); }
  100% { transform: scale(1, 1); }
}
:where(.orahako-brand-svg) {
  --brand-hair: oklch(0.425 0.064 38);
  --brand-ear-outer: oklch(0.36 0.022 32);
  --brand-ear-mid: oklch(0.755 0.05 34);
  --brand-ear-light: oklch(0.962 0.011 63);
  --brand-face: oklch(0.956 0.024 62);
  --brand-streak: oklch(0.97 0.01 63);
  --brand-star: oklch(0.99 0 0);
  --brand-clip-gold: oklch(0.84 0.13 86);
  --brand-accent: oklch(0.65 0.145 9);
  --brand-blush: oklch(0.845 0.078 7);
  --brand-eye: oklch(0.24 0.008 275);
}
:where(.dark .orahako-brand-svg) {
  --brand-hair: oklch(0.5 0.064 38);
  --brand-ear-outer: oklch(0.41 0.025 32);
  --brand-ear-mid: oklch(0.76 0.048 34);
  --brand-ear-light: oklch(0.955 0.01 63);
  --brand-face: oklch(0.95 0.022 62);
  --brand-streak: oklch(0.975 0.008 63);
  --brand-star: oklch(0.98 0 0);
  --brand-clip-gold: oklch(0.85 0.13 86);
  --brand-accent: oklch(0.68 0.145 9);
  --brand-blush: oklch(0.82 0.082 7);
  --brand-eye: oklch(0.22 0.008 275);
}
:where(.orahako-brand-svg[data-brand-themed="true"]) {
  --brand-hair: color-mix(in oklch, var(--primary) 70%, var(--sidebar, #fff));
  --brand-ear-outer: color-mix(in oklch, var(--primary) 62%, var(--foreground));
  --brand-ear-mid: color-mix(in oklch, var(--primary) 34%, var(--card, #fff));
  --brand-ear-light: color-mix(in oklch, var(--primary) 16%, var(--card, #fff));
  --brand-face: color-mix(in oklch, var(--card, #fff) 92%, var(--primary));
  --brand-streak: color-mix(in oklch, var(--card, #fff) 97%, var(--primary));
  --brand-star: var(--card, #fff);
  --brand-clip-gold: color-mix(in oklch, oklch(0.84 0.14 86) 76%, var(--primary));
  --brand-accent: var(--primary);
  --brand-blush: color-mix(in oklch, var(--primary) 42%, oklch(0.78 0.14 5));
  --brand-eye: var(--foreground);
}
:where(.dark .orahako-brand-svg[data-brand-themed="true"]) {
  --brand-hair: color-mix(in oklch, var(--primary) 62%, oklch(0.22 0 0));
  --brand-ear-outer: color-mix(in oklch, var(--primary) 34%, oklch(0.2 0 0));
  --brand-ear-mid: color-mix(in oklch, var(--primary) 35%, oklch(0.76 0 0));
  --brand-ear-light: color-mix(in oklch, var(--primary) 16%, oklch(0.94 0 0));
  --brand-face: color-mix(in oklch, oklch(0.95 0.008 70) 88%, var(--primary));
  --brand-streak: color-mix(in oklch, oklch(0.98 0 0) 94%, var(--primary));
  --brand-star: oklch(0.97 0 0);
  --brand-blush: color-mix(in oklch, var(--primary) 30%, oklch(0.76 0.15 5));
  --brand-eye: color-mix(in oklch, oklch(0.2 0 0) 90%, var(--primary));
}
.orahako-brand-eye {
  transform-box: fill-box;
  transform-origin: center;
  animation: orahako-brand-blink 5.2s ease-in-out infinite;
}
.orahako-brand-body {
  transform-box: fill-box;
  transform-origin: center bottom;
}
.orahako-brand-svg:hover .orahako-brand-body {
  animation: orahako-brand-squish 0.42s cubic-bezier(0.34, 1.56, 0.64, 1);
}
@media (prefers-reduced-motion: reduce) {
  .orahako-brand-eye,
  .orahako-brand-svg:hover .orahako-brand-body {
    animation: none;
  }
}
`

const TONE = {
  hair: "var(--brand-hair)",
  earOuter: "var(--brand-ear-outer)",
  earMid: "var(--brand-ear-mid)",
  earLight: "var(--brand-ear-light)",
  face: "var(--brand-face)",
  streak: "var(--brand-streak)",
  star: "var(--brand-star)",
  clipGold: "var(--brand-clip-gold)",
  accent: "var(--brand-accent)",
  blush: "var(--brand-blush)",
  eye: "var(--brand-eye)",
} as const

export interface OrahakoBrandMarkProps extends SVGProps<SVGSVGElement> {
  /**
   * When true (e.g. dynamic color is active), synthesizes a harmonious tonal palette
   * from `--primary`. Otherwise uses Shixi's default warm chestnut palette.
   * Built-in palette rules use `:where(...)` (zero specificity) so third-party themes
   * can freely override `--brand-*` tokens on `.orahako-brand-svg`.
   */
  readonly themed?: boolean
}

/**
 * Flat-vector chibi Shixi ("时隙") brand mark for Orahako ("酸橙盒").
 * Renders in Shixi's default warm chestnut palette by default and switches to a
 * `--primary`-derived tonal palette when `themed` is enabled (keeping light skin,
 * dark eyes, white bang streak, and dark-rimmed ears intact under `.dark`),
 * with blinking vertical pill eyes and a soft hover squish.
 */
export function OrahakoBrandMark({ className, themed = false, ...props }: OrahakoBrandMarkProps) {
  return (
    <svg
      viewBox="0 0 100 100"
      fill="none"
      aria-hidden="true"
      data-brand-themed={themed ? "true" : undefined}
      className={className ? `orahako-brand-svg ${className}` : "orahako-brand-svg"}
      {...props}
    >
      <style>{BRAND_MARK_STYLE}</style>
      <g className="orahako-brand-body">
        {/* Wavy bob hair & top ahoge */}
        <path
          d="M50.9 8.4Q52.5 8.2 53.8 8.3Q55.0 8.4 55.3 9.0Q55.5 9.5 53.4 11.2Q51.2 12.9 50.7 14.1Q50.2 15.2 50.4 16.5Q50.7 17.8 53.9 17.6Q57.1 17.4 60.9 18.4Q64.8 19.4 67.6 17.8Q70.5 16.1 73.2 15.4Q75.9 14.7 77.4 14.9Q78.9 15.1 80.3 16.2Q81.7 17.3 82.9 20.5Q84.1 23.6 84.1 26.7Q84.1 29.7 83.2 32.7Q82.4 35.7 84.1 39.6Q85.8 43.5 86.4 48.8Q87.1 54.2 88.1 56.7Q89.1 59.2 91.8 62.9Q94.5 66.6 95.3 68.8Q96.2 71.0 95.5 73.2Q94.8 75.4 92.5 78.0Q90.1 80.7 90.1 81.6Q90.1 82.4 91.3 83.6Q92.5 84.8 92.5 85.3Q92.5 85.8 91.4 86.3Q90.3 86.9 88.8 86.9Q87.3 86.9 85.3 85.8Q83.2 84.6 81.7 86.1Q80.2 87.6 78.5 88.1Q76.9 88.6 74.3 90.3Q71.8 92.0 70.6 92.0Q69.5 92.0 69.1 91.6Q68.6 91.1 69.1 89.9Q69.5 88.6 66.5 89.6Q63.4 90.6 59.4 91.1Q55.4 91.6 47.8 91.5Q40.3 91.3 35.4 90.0Q30.5 88.6 30.3 88.9Q30.0 89.1 30.5 90.3Q31.0 91.5 29.6 91.7Q28.2 92.0 26.7 91.3Q25.2 90.6 24.1 89.6Q23.1 88.6 21.5 88.1Q19.8 87.6 18.1 86.1Q16.4 84.6 14.6 85.8Q12.7 86.9 10.4 86.6Q8.0 86.3 7.8 85.5Q7.5 84.8 8.5 83.9Q9.5 83.1 9.7 81.9Q9.9 80.7 7.2 77.5Q4.5 74.3 4.2 72.5Q3.8 70.6 4.3 69.1Q4.8 67.6 8.0 63.1Q11.2 58.6 12.1 56.4Q12.9 54.2 13.6 48.8Q14.2 43.5 15.9 39.6Q17.6 35.7 16.8 32.7Q15.9 29.7 15.9 26.5Q15.9 23.3 16.8 20.8Q17.6 18.3 18.7 17.0Q19.8 15.8 21.1 15.2Q22.5 14.7 26.0 15.4Q29.5 16.1 32.4 17.8Q35.2 19.4 39.9 18.4Q44.6 17.4 44.5 15.3Q44.5 13.2 45.0 12.4Q45.5 11.6 47.4 10.1Q49.3 8.7 50.9 8.4Z"
          style={{ fill: TONE.hair }}
        />
        {/* Dark-rimmed fluffy raccoon ears */}
        <path
          d="M20.6 15.9Q22.6 14.9 26.1 15.5Q29.5 16.1 32.4 17.8Q35.2 19.4 36.3 20.9Q37.4 22.3 33.8 24.7Q30.2 27.2 27.6 29.8Q25.0 32.4 23.3 35.2Q21.6 38.1 21.0 38.3Q20.5 38.6 19.4 37.3Q18.3 36.1 17.3 33.5Q16.3 31.0 16.1 27.3Q15.9 23.6 17.3 20.3Q18.6 16.9 20.6 15.9Z"
          style={{ fill: TONE.earOuter }}
        />
        <path
          d="M73.4 15.5Q76.0 14.9 77.6 15.2Q79.2 15.4 80.3 16.2Q81.4 16.9 82.7 20.5Q84.1 24.0 83.9 27.3Q83.7 30.7 82.9 33.2Q82.1 35.7 80.8 37.2Q79.5 38.6 79.0 38.3Q78.4 38.1 76.7 35.2Q75.0 32.4 72.4 29.8Q69.8 27.2 66.2 24.7Q62.6 22.3 62.6 22.0Q62.6 21.6 64.5 19.9Q66.5 18.1 68.6 17.1Q70.8 16.1 73.4 15.5Z"
          style={{ fill: TONE.earOuter }}
        />
        <path
          d="M19.9 20.5Q21.0 18.9 22.0 19.0Q23.1 19.1 24.1 19.8Q25.2 20.5 27.4 23.6Q29.7 26.7 29.7 27.2Q29.7 27.7 25.9 32.0Q22.1 36.2 21.4 35.6Q20.6 35.1 19.9 33.7Q19.3 32.4 18.8 29.9Q18.3 27.3 18.6 24.6Q18.9 22.0 19.9 20.5Z"
          style={{ fill: TONE.earMid }}
        />
        <path
          d="M76.4 19.5Q77.7 18.9 78.3 18.9Q78.9 18.8 79.5 19.4Q80.1 19.9 80.7 21.8Q81.4 23.6 81.2 27.3Q81.1 31.0 79.6 33.6Q78.2 36.2 74.3 32.0Q70.3 27.7 71.5 25.2Q72.7 22.6 73.9 21.4Q75.2 20.1 76.4 19.5Z"
          style={{ fill: TONE.earMid }}
        />
        <path
          d="M22.8 23.6Q23.0 23.0 25.1 23.1Q27.2 23.1 28.4 25.1Q29.7 27.0 26.7 30.4Q23.8 33.9 22.9 33.5Q22.0 33.0 22.3 31.9Q22.6 30.7 21.6 30.0Q20.6 29.4 20.8 28.7Q21.0 28.0 22.1 27.0Q23.3 26.0 23.0 25.2Q22.6 24.3 22.8 23.6Z"
          style={{ fill: TONE.earLight }}
        />
        <path
          d="M72.7 23.6Q73.7 23.0 75.3 22.9Q76.9 22.8 77.1 23.6Q77.4 24.3 77.0 25.2Q76.7 26.0 78.0 27.3Q79.4 28.7 79.4 29.0Q79.4 29.4 78.4 30.0Q77.4 30.7 77.7 31.7Q78.0 32.7 77.6 33.3Q77.2 33.9 76.7 33.9Q76.2 33.9 73.3 30.6Q70.3 27.3 71.0 25.8Q71.7 24.3 72.7 23.6Z"
          style={{ fill: TONE.earLight }}
        />
        {/* Face */}
        <path
          d="M60.9 45.3Q61.6 44.5 62.3 44.8Q62.9 45.1 62.3 46.5Q61.6 47.8 61.8 48.2Q62.1 48.7 63.6 48.2Q65.1 47.6 67.0 49.5Q68.8 51.3 71.9 51.9Q75.0 52.5 74.8 55.0Q74.5 57.4 72.8 57.4Q71.2 57.4 70.6 57.7Q70.1 58.1 69.4 57.6Q68.6 57.2 69.6 58.2Q70.6 59.2 70.6 60.4Q70.6 61.6 69.6 64.1Q68.6 66.6 67.8 67.6Q67.0 68.6 67.2 69.2Q67.5 69.8 68.6 70.1Q69.6 70.3 68.3 73.0Q67.0 75.7 63.7 77.4Q60.4 79.2 57.4 79.9Q54.4 80.6 48.0 80.4Q41.6 80.2 37.9 78.9Q34.2 77.5 32.3 74.4Q30.4 71.3 31.9 70.1Q33.4 69.0 31.7 66.6Q30.0 64.3 29.5 62.4Q29.0 60.6 29.4 58.4Q29.7 56.2 30.4 55.8Q31.2 55.4 32.5 56.5Q33.7 57.6 34.1 57.2Q34.4 56.9 34.4 55.0Q34.4 53.2 34.9 51.7Q35.4 50.2 36.5 49.2Q37.6 48.3 38.5 50.8Q39.4 53.2 41.5 55.6Q43.6 58.1 44.8 57.7Q46.0 57.4 48.2 59.1Q50.3 60.7 52.4 61.4Q54.4 62.1 54.8 61.7Q55.2 61.2 54.9 59.7Q54.5 58.2 55.1 58.1Q55.7 58.1 57.0 56.6Q58.2 55.2 59.4 52.5Q60.6 49.8 60.4 48.0Q60.2 46.1 60.9 45.3Z"
          style={{ fill: TONE.face }}
        />
        {/* Bold swooping white bang streak */}
        <path
          d="M56.2 31.4Q55.9 30.7 56.3 30.6Q56.7 30.5 57.6 31.6Q58.6 32.7 59.4 34.6Q60.2 36.4 60.7 39.9Q61.2 43.5 62.3 44.8Q63.3 46.1 66.4 48.6Q69.5 51.0 73.0 51.3Q76.5 51.7 76.6 52.1Q76.7 52.5 75.9 53.2Q75.0 53.9 77.1 54.3Q79.2 54.7 79.5 55.0Q79.7 55.2 79.5 55.6Q79.2 56.0 77.4 56.9Q75.5 57.7 72.8 57.7Q70.1 57.7 69.1 57.2Q68.1 56.7 65.9 54.6Q63.6 52.5 61.7 48.9Q59.7 45.3 58.2 47.1Q56.7 49.0 56.0 49.3Q55.4 49.7 54.4 49.6Q53.5 49.5 55.2 45.1Q56.9 40.8 56.7 36.4Q56.5 32.0 56.2 31.4Z"
          style={{ fill: TONE.streak }}
        />
        {/* Signature hairclips: accent bar + gold cross (left), gold lightning + white 4-point star (right) */}
        <path
          d="M30.7 42.9Q30.7 42.4 33.5 43.7Q36.2 45.0 36.7 45.6Q37.1 46.1 36.5 46.6Q35.9 47.0 34.4 46.3Q32.9 45.6 31.8 44.5Q30.7 43.5 30.7 42.9Z"
          style={{ fill: TONE.accent }}
        />
        <path
          d="M27.3 48.3L32.3 50.5M30.9 46.9L28.7 51.9"
          style={{ stroke: TONE.clipGold }}
          strokeWidth={2.1}
          strokeLinecap="round"
        />
        <path
          d="M64.6 38.8L67.6 34.8L68.3 36.9L71.2 35.6L68.1 39.6L67.5 37.5Z"
          style={{ fill: TONE.clipGold }}
        />
        <path
          d="M69.5 39.6Q69.6 38.1 70.1 38.0Q70.5 37.9 71.3 39.3Q72.2 40.6 73.8 40.9Q75.4 41.1 75.4 41.4Q75.4 41.8 74.2 42.8Q73.0 43.8 72.7 45.4Q72.5 47.0 72.2 47.0Q71.8 47.0 70.8 45.6Q69.8 44.3 68.4 44.0Q67.0 43.8 67.0 43.5Q67.0 43.1 68.1 42.1Q69.3 41.1 69.5 39.6Z"
          style={{ fill: TONE.star }}
        />
        {/* Soft pink oval blushes */}
        <ellipse cx={35.2} cy={72.5} rx={3.7} ry={1.8} style={{ fill: TONE.blush }} />
        <ellipse cx={64.4} cy={72} rx={3.7} ry={1.9} style={{ fill: TONE.blush }} />
        {/* Blinking vertical pill eyes */}
        <rect
          x={36.6}
          y={56.2}
          width={4}
          height={14}
          rx={2}
          className="orahako-brand-eye"
          style={{ fill: TONE.eye }}
        />
        <rect
          x={59.4}
          y={55.9}
          width={4}
          height={13.8}
          rx={2}
          className="orahako-brand-eye"
          style={{ fill: TONE.eye }}
        />
      </g>
    </svg>
  )
}
