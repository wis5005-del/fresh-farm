// 시장 진열대 느낌의 일러스트 (사진 대신 SVG로 표현): 매달린 조명 + 과일 상자
const CRATES = [
  { x: 6, fruit: ["#c8342b", "#d9453a"] },
  { x: 106, fruit: ["#f08a1c", "#f7a339"] },
  { x: 206, fruit: ["#8bb53a", "#a5c85a"] },
  { x: 306, fruit: ["#e0502f", "#ee6a45"] },
];

export function ProduceShelf({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 400 110"
      preserveAspectRatio="xMidYMax slice"
      className={`block w-full ${className}`}
      aria-hidden="true"
    >
      {CRATES.map((c, ci) => (
        <g key={ci}>
          {/* 과일 */}
          {[0, 1, 2, 3, 4].map((i) => (
            <circle key={`a${i}`} cx={c.x + 12 + i * 19} cy={58} r={10} fill={c.fruit[i % 2]} />
          ))}
          {[0, 1, 2, 3].map((i) => (
            <circle key={`b${i}`} cx={c.x + 21 + i * 19} cy={47} r={10} fill={c.fruit[(i + 1) % 2]} />
          ))}
          {[0, 1, 2].map((i) => (
            <circle key={`c${i}`} cx={c.x + 31 + i * 19} cy={37} r={9} fill={c.fruit[i % 2]} />
          ))}
          {[0, 1, 2, 3, 4].map((i) => (
            <circle key={`h${i}`} cx={c.x + 8 + i * 19} cy={54} r={2.4} fill="#fff" opacity=".35" />
          ))}
          {/* 나무 상자 */}
          <rect x={c.x} y={62} width={88} height={48} fill="#a06a3a" />
          <rect x={c.x} y={62} width={88} height={6} fill="#b97d48" />
          <path d={`M${c.x} 80H${c.x + 88}M${c.x} 96H${c.x + 88}`} stroke="#7d4f27" strokeWidth="1.5" />
          <rect x={c.x} y={62} width={88} height={48} fill="none" stroke="#6e4422" strokeWidth="1.2" />
        </g>
      ))}
    </svg>
  );
}

export function Lamps({ className = "" }: { className?: string }) {
  const xs = [60, 200, 340];
  return (
    <svg viewBox="0 0 400 120" className={`block w-full ${className}`} aria-hidden="true" preserveAspectRatio="xMidYMin slice">
      {xs.map((x, i) => (
        <g key={i}>
          <defs>
            <radialGradient id={`lg${i}`} gradientUnits="userSpaceOnUse" cx={x} cy={50 + (i % 2) * 8} r={52}>
              <stop offset="0%" stopColor="#ffe9a6" stopOpacity="0.5" />
              <stop offset="100%" stopColor="#ffe9a6" stopOpacity="0" />
            </radialGradient>
          </defs>
          <circle className="glow" cx={x} cy={50 + (i % 2) * 8} r={52} fill={`url(#lg${i})`} />
          <path d={`M${x} 0V${28 + (i % 2) * 8}`} stroke="#0d0d0d" strokeWidth="1.5" />
          <path
            d={`M${x - 20} ${50 + (i % 2) * 8}c0-14 8-22 20-22s20 8 20 22z`}
            transform={`translate(0 ${(i % 2) * 0})`}
            fill="#0f0f0f"
          />
          <ellipse cx={x} cy={50 + (i % 2) * 8} rx={13} ry={2.5} fill="#fff4cf" />
        </g>
      ))}
    </svg>
  );
}
