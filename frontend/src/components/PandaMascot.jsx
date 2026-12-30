import { useState } from 'react'

const CHEER_LINES = [
  'Bamboo-powered help! 🎋',
  'Ask me anything! ✨',
  'Let’s ship this! 🚀',
  'Need a deadline check?',
]

export function PandaWalker({ fast = false, onGreet }) {
  const [jumping, setJumping] = useState(false)
  const [bubble, setBubble] = useState('')
  const [burstKey, setBurstKey] = useState(0)

  const handleBoop = (e) => {
    e.stopPropagation()
    setJumping(true)
    setBurstKey((k) => k + 1)
    const line = CHEER_LINES[Math.floor(Math.random() * CHEER_LINES.length)]
    setBubble(line)
    onGreet?.(line)
    setTimeout(() => setJumping(false), 560)
    setTimeout(() => setBubble(''), 2000)
  }

  return (
    <div
      className="pointer-events-none absolute -top-[43px] left-0 right-0 h-[48px] z-20 select-none"
      aria-hidden="true"
    >
      <div className={`panda-track absolute bottom-0 ${fast ? 'panda-fast' : ''}`}>
        {/* Speech bubble on click */}
        {bubble && (
          <div className="absolute -top-7 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-slate-900 text-white px-2.5 py-0.5 text-[10px] font-semibold shadow-lg animate-pop border border-white/15">
            {bubble}
          </div>
        )}

        {/* Click sparkle burst */}
        {burstKey > 0 && jumping && (
          <div key={burstKey} className="absolute top-2 left-1/2 -translate-x-1/2 pointer-events-none">
            <span
              className="absolute text-xs"
              style={{ '--dx': '-18px', animation: 'panda-sparkle 0.65s ease-out forwards' }}
            >
              ✨
            </span>
            <span
              className="absolute text-xs"
              style={{ '--dx': '18px', animation: 'panda-sparkle 0.7s ease-out forwards' }}
            >
              💚
            </span>
            <span
              className="absolute text-[10px]"
              style={{ '--dx': '0px', animation: 'panda-sparkle 0.6s ease-out forwards' }}
            >
              🎋
            </span>
          </div>
        )}

        {/* Clickable Panda */}
        <button
          type="button"
          onClick={handleBoop}
          title="Say hi to Panda!"
          className={`pointer-events-auto relative block cursor-pointer focus:outline-none ${
            jumping ? 'panda-jumping' : ''
          }`}
        >
          <div className="panda-flip-wrap relative">
            {/* Soft bamboo leaf trail behind walking panda */}
            <span
              className="panda-trail-dot absolute bottom-3 left-0 h-2 w-2 rounded-full bg-emerald-300/80 blur-[0.5px]"
              style={{ animationDelay: '0s' }}
            />
            <span
              className="panda-trail-dot absolute bottom-4 left-1 h-1.5 w-1.5 rounded-full bg-indigo-200/80"
              style={{ animationDelay: '0.45s' }}
            />

            <svg
              width="54"
              height="48"
              viewBox="0 0 60 54"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              className="drop-shadow-[0_3px_6px_rgba(15,23,42,0.28)]"
            >
              {/* Soft ground shadow sitting on chatbox edge */}
              <ellipse
                cx="30"
                cy="49"
                rx="15"
                ry="3.2"
                fill="rgba(15,23,42,0.45)"
                className="panda-shadow-pulse"
              />

              <g className="panda-body-bob">
                {/* Back arm */}
                <g className="panda-arm-right">
                  <ellipse cx="41" cy="34" rx="4.6" ry="7.2" fill="#1E293B" />
                  <circle cx="41.5" cy="39" r="3" fill="#0F172A" />
                </g>

                {/* Cute bamboo leaf sprig held by back arm when fast/walking */}
                <g className="panda-arm-right" style={{ transformOrigin: '39px 31px' }}>
                  <path
                    d="M43 32 C47 26, 51 22, 54 19"
                    stroke="#10B981"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                  <ellipse
                    cx="53"
                    cy="21"
                    rx="4.5"
                    ry="2"
                    transform="rotate(-32 53 21)"
                    fill="#34D399"
                  />
                  <ellipse
                    cx="49"
                    cy="26"
                    rx="3.6"
                    ry="1.6"
                    transform="rotate(-10 49 26)"
                    fill="#6EE7B7"
                  />
                </g>

                {/* Back leg */}
                <g className="panda-leg-right">
                  <ellipse cx="36" cy="43.5" rx="5.2" ry="6" fill="#0F172A" />
                  <ellipse cx="37.5" cy="47.2" rx="4.5" ry="2.6" fill="#1E293B" />
                </g>

                {/* Front leg */}
                <g className="panda-leg-left">
                  <ellipse cx="24" cy="43.5" rx="5.2" ry="6" fill="#1E293B" />
                  <ellipse cx="25.5" cy="47.2" rx="4.5" ry="2.6" fill="#0F172A" />
                </g>

                {/* Round fluffy tail */}
                <circle cx="15.5" cy="38" r="4" fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="0.8" />

                {/* Body */}
                <ellipse cx="30" cy="36.5" rx="13.5" ry="10.8" fill="#FFFFFF" />
                {/* Belly soft shading */}
                <ellipse cx="31" cy="39" rx="9" ry="6.5" fill="#F1F5F9" />
                {/* Signature shoulder band */}
                <path
                  d="M17.5 34.5 C21 28, 39 28, 42.5 34.5 C40 31.5, 20 31.5, 17.5 34.5 Z"
                  fill="#0F172A"
                />

                {/* Front arm */}
                <g className="panda-arm-left">
                  <ellipse cx="20.5" cy="35" rx="4.5" ry="7.4" fill="#0F172A" />
                  <circle cx="21" cy="40" r="3" fill="#1E293B" />
                </g>

                {/* Head */}
                <g className="panda-head">
                  {/* Ears */}
                  <circle cx="20" cy="11.5" r="5.6" fill="#0F172A" />
                  <circle cx="20" cy="11.5" r="2.7" fill="#334155" />
                  <circle cx="40.5" cy="11.5" r="5.6" fill="#0F172A" />
                  <circle cx="40.5" cy="11.5" r="2.7" fill="#334155" />

                  {/* Face base */}
                  <ellipse
                    cx="30.5"
                    cy="20"
                    rx="14.2"
                    ry="11.8"
                    fill="#FFFFFF"
                    stroke="#E2E8F0"
                    strokeWidth="0.7"
                  />

                  {/* Subtle forehead shine */}
                  <ellipse cx="28" cy="12.5" rx="5.5" ry="2" fill="#FFFFFF" opacity="0.9" />

                  {/* Eye patches */}
                  <ellipse
                    cx="25.5"
                    cy="19.5"
                    rx="4.4"
                    ry="5"
                    transform="rotate(-14 25.5 19.5)"
                    fill="#0F172A"
                  />
                  <ellipse
                    cx="37"
                    cy="19.5"
                    rx="4.4"
                    ry="5"
                    transform="rotate(14 37 19.5)"
                    fill="#0F172A"
                  />

                  {/* Glossy blinking eyes */}
                  <g className="panda-eye-blink">
                    <circle cx="26.2" cy="19.1" r="2.1" fill="#FFFFFF" />
                    <circle cx="26.8" cy="19.1" r="1.15" fill="#0F172A" />
                    <circle cx="27.3" cy="18.3" r="0.55" fill="#FFFFFF" />

                    <circle cx="36.4" cy="19.1" r="2.1" fill="#FFFFFF" />
                    <circle cx="37" cy="19.1" r="1.15" fill="#0F172A" />
                    <circle cx="37.5" cy="18.3" r="0.55" fill="#FFFFFF" />
                  </g>

                  {/* Rosy cheeks */}
                  <ellipse cx="21.5" cy="23.5" rx="2.7" ry="1.4" fill="#FDA4AF" opacity="0.65" />
                  <ellipse cx="41" cy="23.5" rx="2.7" ry="1.4" fill="#FDA4AF" opacity="0.65" />

                  {/* Nose */}
                  <ellipse cx="31.5" cy="22.8" rx="2.3" ry="1.5" fill="#0F172A" />
                  <ellipse cx="31" cy="22.3" rx="0.8" ry="0.4" fill="#64748B" />

                  {/* Cute smile */}
                  <path
                    d="M28.6 25.1 C29.8 26.8, 31 26.2, 31.5 24.8 C32 26.2, 33.2 26.8, 34.4 25.1"
                    stroke="#0F172A"
                    strokeWidth="1.2"
                    strokeLinecap="round"
                    fill="none"
                  />
                </g>
              </g>
            </svg>
          </div>
        </button>
      </div>
    </div>
  )
}

export function MiniPandaPeek() {
  return (
    <span
      className="panda-peek-bob pointer-events-none absolute -top-[18px] left-1/2 -translate-x-1/2 select-none"
      aria-hidden="true"
    >
      <svg width="32" height="22" viewBox="0 0 32 22" fill="none" xmlns="http://www.w3.org/2000/svg">
        {/* Ears */}
        <circle cx="7.5" cy="6.5" r="4" fill="#0F172A" />
        <circle cx="24.5" cy="6.5" r="4" fill="#0F172A" />
        {/* Head */}
        <ellipse cx="16" cy="14" rx="10.5" ry="8.5" fill="#FFFFFF" stroke="#E2E8F0" strokeWidth="0.6" />
        {/* Eye patches */}
        <ellipse cx="12" cy="13.5" rx="3.1" ry="3.4" transform="rotate(-12 12 13.5)" fill="#0F172A" />
        <ellipse cx="20" cy="13.5" rx="3.1" ry="3.4" transform="rotate(12 20 13.5)" fill="#0F172A" />
        {/* Eyes */}
        <g className="panda-eye-blink">
          <circle cx="12.2" cy="13.1" r="1.4" fill="#FFFFFF" />
          <circle cx="12.5" cy="13.1" r="0.7" fill="#0F172A" />
          <circle cx="19.8" cy="13.1" r="1.4" fill="#FFFFFF" />
          <circle cx="20.1" cy="13.1" r="0.7" fill="#0F172A" />
        </g>
        {/* Nose & cheeks */}
        <ellipse cx="16" cy="16" rx="1.6" ry="1" fill="#0F172A" />
        <ellipse cx="9" cy="16.5" rx="1.8" ry="0.9" fill="#FDA4AF" opacity="0.65" />
        <ellipse cx="23" cy="16.5" rx="1.8" ry="0.9" fill="#FDA4AF" opacity="0.65" />
        {/* Cute waving paw */}
        <g className="panda-wave">
          <ellipse cx="25" cy="19.5" rx="2.8" ry="2.2" fill="#0F172A" />
        </g>
      </svg>
    </span>
  )
}
