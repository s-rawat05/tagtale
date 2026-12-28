// "Tally", the Tagtale mascot: a hang tag with a face. Original artwork.

export function Mascot({ title = "Tally, a clothing tag with a friendly face" }: { title?: string }) {
  return (
    <svg viewBox="0 0 400 500" role="img" aria-label={title}>
      <defs>
        <radialGradient id="m-body" cx="50%" cy="38%" r="70%">
          <stop offset="0%" stopColor="#57202a" />
          <stop offset="55%" stopColor="#2c0f15" />
          <stop offset="100%" stopColor="#14060a" />
        </radialGradient>
        <linearGradient id="m-rim" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#ff8a5c" />
          <stop offset="45%" stopColor="#e5322d" />
          <stop offset="100%" stopColor="#5e1219" stopOpacity="0.2" />
        </linearGradient>
        <radialGradient id="m-iris" cx="40%" cy="35%" r="70%">
          <stop offset="0%" stopColor="#ffc15a" />
          <stop offset="60%" stopColor="#e0892b" />
          <stop offset="100%" stopColor="#8f3d12" />
        </radialGradient>
        <linearGradient id="m-string" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ff6a4d" stopOpacity="0" />
          <stop offset="35%" stopColor="#ff6a4d" />
          <stop offset="100%" stopColor="#c4241f" />
        </linearGradient>
        <radialGradient id="m-glow" cx="50%" cy="20%" r="60%">
          <stop offset="0%" stopColor="#ff7b52" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#ff7b52" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* string loop */}
      <path d="M150 0 C 158 60, 182 96, 200 118" fill="none" stroke="url(#m-string)" strokeWidth="7" strokeLinecap="round" />
      <path d="M252 0 C 244 60, 218 96, 200 118" fill="none" stroke="url(#m-string)" strokeWidth="7" strokeLinecap="round" />

      {/* body */}
      <path
        d="M200 64 C 206 64 212 66 217 70 L 302 140 C 310 147 314 156 314 166 L 314 430 C 314 452 298 468 276 468 L 124 468 C 102 468 86 452 86 430 L 86 166 C 86 156 90 147 98 140 L 183 70 C 188 66 194 64 200 64 Z"
        fill="url(#m-body)"
      />
      <path
        d="M200 64 C 206 64 212 66 217 70 L 302 140 C 310 147 314 156 314 166 L 314 430 C 314 452 298 468 276 468 L 124 468 C 102 468 86 452 86 430 L 86 166 C 86 156 90 147 98 140 L 183 70 C 188 66 194 64 200 64 Z"
        fill="url(#m-glow)"
      />
      <path
        d="M200 64 C 206 64 212 66 217 70 L 302 140 C 310 147 314 156 314 166 L 314 430 C 314 452 298 468 276 468 L 124 468 C 102 468 86 452 86 430 L 86 166 C 86 156 90 147 98 140 L 183 70 C 188 66 194 64 200 64 Z"
        fill="none"
        stroke="url(#m-rim)"
        strokeWidth="4"
      />
      {/* stitching */}
      <path
        d="M200 84 L 288 154 C 293 158 296 164 296 171 L 296 426 C 296 440 286 450 272 450 L 128 450 C 114 450 104 440 104 426 L 104 171 C 104 164 107 158 112 154 Z"
        fill="none"
        stroke="#e5322d"
        strokeOpacity="0.55"
        strokeWidth="2.5"
        strokeDasharray="7 8"
        strokeLinecap="round"
      />

      {/* eyelet */}
      <circle cx="200" cy="120" r="15" fill="#0d0406" stroke="#ff7a52" strokeWidth="3" />
      <circle cx="200" cy="120" r="7" fill="#1e0a0e" />

      {/* face */}
      <g className="mascot-eyes">
        <ellipse cx="158" cy="282" rx="30" ry="34" fill="#fff1e8" />
        <ellipse cx="242" cy="282" rx="30" ry="34" fill="#fff1e8" />
        <circle cx="162" cy="288" r="18" fill="url(#m-iris)" />
        <circle cx="246" cy="288" r="18" fill="url(#m-iris)" />
        <circle cx="163" cy="290" r="9" fill="#1a0708" />
        <circle cx="247" cy="290" r="9" fill="#1a0708" />
        <circle cx="156" cy="281" r="5" fill="#fff" />
        <circle cx="240" cy="281" r="5" fill="#fff" />
      </g>
      <path d="M134 236 Q 156 224 178 234" fill="none" stroke="#ffb59e" strokeWidth="5" strokeLinecap="round" />
      <path d="M222 234 Q 244 224 266 236" fill="none" stroke="#ffb59e" strokeWidth="5" strokeLinecap="round" />
      <ellipse cx="128" cy="334" rx="18" ry="10" fill="#ff5a47" opacity="0.45" />
      <ellipse cx="272" cy="334" rx="18" ry="10" fill="#ff5a47" opacity="0.45" />
      <path d="M176 340 Q 200 366 224 340" fill="none" stroke="#ffd9cc" strokeWidth="6" strokeLinecap="round" />

      {/* printed line on the tag */}
      <text x="200" y="418" textAnchor="middle" fill="#f6b3a5" fontFamily="Instrument Serif, Georgia, serif" fontStyle="italic" fontSize="26">
        100% sourced
      </text>
    </svg>
  );
}
