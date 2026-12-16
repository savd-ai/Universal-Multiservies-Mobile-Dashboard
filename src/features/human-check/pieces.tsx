"use client";

import { cn } from "@/components/ui/cn";

// Board pieces shared by the games and their walkthroughs. A Slot sits on a cell and glides when its cell changes
// (CSS transition), so a piece keeps its React key while it moves; what it shows (tile, sweet, light) pops, drops,
// flips or bursts inside it. Look and keyframes: candy.css.

/** Whether the visitor asked for less motion: animations are off and nothing waits for them. */
export function calm(): boolean {
  return typeof window !== "undefined" && (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);
}

/** Delay that deals a board in from its top left corner. */
export const dealDelay = (cell: number, size: number) => `${(Math.floor(cell / size) + (cell % size)) * 28}ms`;

export function Board({ size, gap = 8, className, children, ...props }: { size: number; gap?: number } & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...props} className={cn("hc-board w-full touch-none select-none", className)} style={{ padding: gap }}>
      <div className="hc-slots" style={{ "--n": size, "--g": `${gap}px` } as React.CSSProperties}>
        {children}
      </div>
    </div>
  );
}

export function Slot({ cell, size, className, children, ms, z }: { cell: number; size: number; className?: string; children?: React.ReactNode; ms?: number; z?: number }) {
  return (
    <div className={cn("hc-slot", className)} style={{ "--c": cell % size, "--r": Math.floor(cell / size), ...(ms ? { "--ms": `${ms}ms` } : {}), zIndex: z } as React.CSSProperties}>
      {children}
    </div>
  );
}

// ---------------------------------------------------------------- 2048 tiles

/** candy gradient per tile value (2 … 2048); dark text on the light candies */
const TILE_CANDY: Record<number, [string, boolean]> = {
  2: ["linear-gradient(160deg, #ffa9d2, #ff4f9a)", false],
  4: ["linear-gradient(160deg, #ffc58a, #ff7a2f)", false],
  8: ["linear-gradient(160deg, #fff3a0, #ffc21a)", true],
  16: ["linear-gradient(160deg, #c3ff9b, #3fd45a)", true],
  32: ["linear-gradient(160deg, #8ff5e2, #13b8a6)", false],
  64: ["linear-gradient(160deg, #9ed6ff, #2b7bff)", false],
  128: ["linear-gradient(160deg, #dcb5ff, #8b3dff)", false],
  256: ["linear-gradient(160deg, #ffa3e6, #d62fbf)", false],
  512: ["linear-gradient(140deg, #ffe066, #ff6b6b 50%, #c13cff)", false],
  1024: ["linear-gradient(140deg, #6bffd8, #3d7bff 50%, #b53dff)", false],
  2048: ["linear-gradient(140deg, #fff6b0, #ffc400 45%, #ff7a00)", true],
};

export function Tile2048({ value, className, style }: { value: number; className?: string; style?: React.CSSProperties }) {
  const [background, dark] = TILE_CANDY[value] ?? ["linear-gradient(140deg, #ff6bd6, #6b5bff)", false];
  return (
    <div className={cn("hc-tile hc-face", dark && "hc-tile-dark", className)} style={{ background, fontSize: value >= 1000 ? "32cqw" : value >= 100 ? "38cqw" : "46cqw", ...style }}>
      {value}
    </div>
  );
}

// ---------------------------------------------------------------- slide puzzle tiles

export function numberTileStyle(n: number): React.CSSProperties {
  const hue = (n * 47 + 320) % 360;
  const light = hue > 25 && hue < 205; // orange to sky blue: white digits would be hard to read
  return {
    background: `linear-gradient(160deg, hsl(${hue} 95% 76%), hsl(${hue} 85% ${light ? 58 : 52}%))`,
    fontSize: "44cqw",
    ...(light ? { color: "#3d1650", textShadow: "0 1px 0 rgba(255, 255, 255, 0.55)" } : {}),
  };
}

// ---------------------------------------------------------------- sweets

export const SWEET_NAMES = ["Strawberry drop", "Orange chew", "Lemon diamond", "Lime gem", "Blueberry drop", "Grape star"];

export function Sweet({ kind, className, style }: { kind: number; className?: string; style?: React.CSSProperties }) {
  return (
    <div className={cn("hc-face", className)} style={style}>
      <span className={`hc-sweet hc-sweet-${kind}`} />
    </div>
  );
}

// ---------------------------------------------------------------- the win

const CONFETTI = ["#ff4f9a", "#ffd21f", "#3fd45a", "#2f8bff", "#b03dff", "#ff8a1f"];

/** Sweets raining over the page when a game is won (decoration; fixed pattern, no randomness needed). */
export function Confetti() {
  return (
    <div aria-hidden className="hc-confetti">
      {Array.from({ length: 42 }, (_, i) => (
        <span
          key={i}
          style={{
            left: `${(i * 37) % 100}%`,
            background: CONFETTI[i % CONFETTI.length],
            borderRadius: i % 3 === 0 ? "9999px" : "4px",
            width: 8 + ((i * 5) % 9),
            height: 8 + ((i * 7) % 9),
            animationDelay: `${(i * 53) % 420}ms`,
            animationDuration: `${1100 + ((i * 131) % 700)}ms`,
          }}
        />
      ))}
    </div>
  );
}
