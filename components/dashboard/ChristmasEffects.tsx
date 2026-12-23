"use client";
// components/dashboard/ChristmasEffects.tsx
// Snow, string lights and a passing sleigh. Shows Dec 1 to Dec 25 only.

import { useEffect, useMemo, useState } from "react";

const STORAGE_KEY = "employee-dashboard-xmas-off";
const BULBS = ["#ef4444", "#facc15", "#22c55e", "#38bdf8", "#f472b6"];

export function useChristmas() {
  // Both start false so server and browser HTML match.
  const [inSeason, setInSeason] = useState(false);
  const [off, setOff] = useState(false);

  useEffect(() => {
    const now = new Date();
    setInSeason(now.getMonth() === 11 && now.getDate() <= 25);
    try {
      setOff(window.localStorage.getItem(STORAGE_KEY) === "1");
    } catch {
      /* ignore */
    }
  }, []);

  const toggle = () => {
    const next = !off;
    setOff(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
    } catch {
      /* ignore */
    }
  };

  return { inSeason, on: inSeason && !off, toggle };
}

// Place inside a `relative` parent (your header).
export function XmasLights() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 top-0 flex justify-around border-t-2 border-emerald-900/60 px-4"
    >
      <style>{`
        @keyframes xmas-twinkle {
          0%, 100% { opacity: 1; box-shadow: 0 0 10px 3px currentColor; }
          50% { opacity: .45; box-shadow: 0 0 2px 0 currentColor; }
        }
        .xmas-bulb { animation: xmas-twinkle 1.8s ease-in-out infinite; }
        @media (prefers-reduced-motion: reduce) { .xmas-bulb { animation: none; } }
      `}</style>
      {Array.from({ length: 24 }, (_, i) => (
        <span
          className={`xmas-bulb h-3.5 w-2.5 rounded-b-full rounded-t-sm ${
            i >= 12 ? "hidden sm:block" : ""
          }`}
          key={i}
          style={{
            color: BULBS[i % BULBS.length],
            backgroundColor: "currentColor",
            animationDelay: `${(i % BULBS.length) * 0.3}s`,
            marginTop: i % 2 ? 4 : 0,
          }}
        />
      ))}
    </div>
  );
}

// Leaping reindeer, facing left (the way the sleigh travels).
function Reindeer({ delay = 0 }: { delay?: number }) {
  return (
    <svg height="54" overflow="visible" viewBox="0 0 76 56" width="72">
      <g className="xmas-gallop" style={{ animationDelay: `${delay}s` }}>
        <g
          className="xmas-hip-f"
          style={{
            transformOrigin: "34px 36px",
            animationDelay: `${delay + -0.09}s`,
          }}
        >
          <path
            d="M34 36 V45"
            stroke="#6b4220"
            strokeLinecap="round"
            strokeWidth="4.5"
          />
          <g
            className="xmas-knee-f"
            style={{
              transformOrigin: "34px 45px",
              animationDelay: `${delay + -0.09}s`,
            }}
          >
            <path
              d="M34 45 V54"
              stroke="#6b4220"
              strokeLinecap="round"
              strokeWidth="3"
            />
          </g>
        </g>
        <g
          className="xmas-hip-h"
          style={{
            transformOrigin: "54px 35px",
            animationDelay: `${delay + -0.09}s`,
          }}
        >
          <path
            d="M54 35 V44"
            stroke="#6b4220"
            strokeLinecap="round"
            strokeWidth="4.5"
          />
          <g
            className="xmas-knee-h"
            style={{
              transformOrigin: "54px 44px",
              animationDelay: `${delay + -0.09}s`,
            }}
          >
            <path
              d="M54 44 V53"
              stroke="#6b4220"
              strokeLinecap="round"
              strokeWidth="3"
            />
          </g>
        </g>
        <g
          className="xmas-hip-f"
          style={{
            transformOrigin: "31px 36px",
            animationDelay: `${delay + 0}s`,
          }}
        >
          <path
            d="M31 36 V45"
            stroke="#8b5a2b"
            strokeLinecap="round"
            strokeWidth="4.5"
          />
          <g
            className="xmas-knee-f"
            style={{
              transformOrigin: "31px 45px",
              animationDelay: `${delay + 0}s`,
            }}
          >
            <path
              d="M31 45 V54"
              stroke="#8b5a2b"
              strokeLinecap="round"
              strokeWidth="3"
            />
          </g>
        </g>
        <g
          className="xmas-hip-h"
          style={{
            transformOrigin: "51px 36px",
            animationDelay: `${delay + 0}s`,
          }}
        >
          <path
            d="M51 36 V45"
            stroke="#8b5a2b"
            strokeLinecap="round"
            strokeWidth="4.5"
          />
          <g
            className="xmas-knee-h"
            style={{
              transformOrigin: "51px 45px",
              animationDelay: `${delay + 0}s`,
            }}
          >
            <path
              d="M51 45 V54"
              stroke="#8b5a2b"
              strokeLinecap="round"
              strokeWidth="3"
            />
          </g>
        </g>
        <path d="M57 28 Q65 20 66 25 Q65 31 58 33 Z" fill="#8b5a2b" />
        <path
          d="M28 34 C30 26 40 28 46 28 C54 25 62 28 59 35 C56 41 48 37 42 39 C34 42 27 40 28 34 Z"
          fill="#8b5a2b"
        />
        <path d="M29 36 L19 17 L26 13 L40 30 Z" fill="#8b5a2b" />
        <path
          d="M27 14 C26 8 20 9 16 13 L8 18 Q5 22 10 23 L20 22 Q27 21 27 14 Z"
          fill="#8b5a2b"
        />
        <path d="M25 11 L33 8 L28 15 Z" fill="#6b4220" />
        <path
          d="M22 10 C22 4 27 1 37 2 M26 4 L25 0 M31 2 L35 0 M19 10 C16 5 16 3 19 0 M17 5 L12 2"
          fill="none"
          stroke="#5b3a1a"
          strokeLinecap="round"
          strokeWidth="2"
        />
        <circle cx="18" cy="15" fill="#1f130a" r="1.3" />
        <circle cx="7.5" cy="20" fill="#dc2626" r="2.6" />
        <path
          d="M22 22 L32 29"
          stroke="#dc2626"
          strokeLinecap="round"
          strokeWidth="3"
        />
        <circle cx="27" cy="27" fill="#facc15" r="2" />
      </g>
    </svg>
  );
}

// Full-screen overlay. Never blocks clicks.
export function XmasSky() {
  const flakes = useMemo(
    () =>
      Array.from({ length: 36 }, () => ({
        left: Math.random() * 100,
        size: 8 + Math.random() * 12,
        duration: 9 + Math.random() * 10,
        delay: -Math.random() * 19, // negative: already falling on load
        drift: -40 + Math.random() * 80,
      })),
    [],
  );

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-40 !mt-0 overflow-hidden"
    >
      <style>{`
        @keyframes xmas-fall {
          from { transform: translate3d(0, -5vh, 0) rotate(0deg); }
          to { transform: translate3d(var(--drift), 105vh, 0) rotate(360deg); }
        }
        @keyframes xmas-sleigh {
          from { transform: translateX(100vw); }
          to { transform: translateX(-100%); }
        }
        .xmas-flake { animation: xmas-fall linear infinite; }
        .xmas-sleigh { animation: xmas-sleigh 12s linear infinite; }
        .xmas-gallop { animation: xmas-gallop .65s linear infinite; }
        @keyframes xmas-gallop {
          0%, 100% { transform: translateY(-3px) rotate(0deg); }
          25% { transform: translateY(0) rotate(-4deg); }
          50% { transform: translateY(2px) rotate(0deg); }
          75% { transform: translateY(0) rotate(4deg); }
        }
        .xmas-hip-f { animation: xmas-hip-f .65s linear infinite; }
        @keyframes xmas-hip-f {
          0%, 100% { transform: rotate(55deg); }
          25% { transform: rotate(15deg); }
          50% { transform: rotate(-30deg); }
          75% { transform: rotate(20deg); }
        }
        .xmas-knee-f { animation: xmas-knee-f .65s linear infinite; }
        @keyframes xmas-knee-f {
          0%, 100% { transform: rotate(0deg); }
          25% { transform: rotate(-10deg); }
          50% { transform: rotate(-15deg); }
          75% { transform: rotate(-90deg); }
        }
        .xmas-hip-h { animation: xmas-hip-h .65s linear infinite; }
        @keyframes xmas-hip-h {
          0%, 100% { transform: rotate(-55deg); }
          25% { transform: rotate(-10deg); }
          50% { transform: rotate(35deg); }
          75% { transform: rotate(-10deg); }
        }
        .xmas-knee-h { animation: xmas-knee-h .65s linear infinite; }
        @keyframes xmas-knee-h {
          0%, 100% { transform: rotate(0deg); }
          25% { transform: rotate(30deg); }
          50% { transform: rotate(10deg); }
          75% { transform: rotate(70deg); }
        }
        .xmas-gallop { transform-origin: 40px 34px; }
        .xmas-bob { animation: xmas-bob .65s ease-in-out infinite; }
        @keyframes xmas-bob { 50% { transform: translateY(3px); } }
        @media (prefers-reduced-motion: reduce) {
          .xmas-flake, .xmas-sleigh { display: none; }
        }
      `}</style>
      {flakes.map((f, i) => (
        <span
          className="xmas-flake absolute top-0 text-sky-300"
          key={i}
          style={
            {
              left: `${f.left}%`,
              fontSize: f.size,
              opacity: 0.75,
              animationDuration: `${f.duration}s`,
              animationDelay: `${f.delay}s`,
              "--drift": `${f.drift}px`,
            } as React.CSSProperties
          }
        >
          ❄
        </span>
      ))}
      <span className="xmas-sleigh absolute left-0 top-16 whitespace-nowrap text-3xl">
        <span className="inline-flex items-end gap-1">
          <Reindeer delay={-0.45} />
          <Reindeer delay={-0.3} />
          <Reindeer delay={-0.15} />
          <Reindeer />
          <span className="xmas-bob relative inline-block h-12 w-16">
            {/* Santa first, so the sleigh covers his lower half */}
            <span className="absolute bottom-3 left-5 leading-none">🎅</span>
            <svg
              className="absolute bottom-0 left-0"
              height="30"
              viewBox="0 0 64 30"
              width="64"
            >
              <path
                d="M4 4 Q6 14 18 13 L44 13 Q50 2 60 3 L56 20 Q54 23 50 23 L16 23 Q4 22 4 4 Z"
                fill="#dc2626"
              />
              <path
                d="M2 24 Q3 29 10 28 L60 28 M18 23 V28 M46 23 V28"
                fill="none"
                stroke="#d97706"
                strokeLinecap="round"
                strokeWidth="2.5"
              />
            </svg>
          </span>
        </span>
      </span>
    </div>
  );
}
