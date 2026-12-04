"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale } from "@/components/i18n/LocaleProvider";

export interface CodeCanvasProps {
  code: string;
  language: "javascript" | "php" | "html-css";
  onCanaryTriggered: () => void;
}

const LINE_HEIGHT = 22;
const PADDING_X = 16;
const PADDING_Y = 14;
const GUTTER_WIDTH = 44;
const FONT_SIZE = 13;

const KEYWORD_SET = new Set([
  "function",
  "const",
  "let",
  "var",
  "return",
  "if",
  "else",
  "for",
  "while",
  "async",
  "await",
  "try",
  "catch",
  "throw",
  "new",
  "true",
  "false",
  "null",
  "undefined",
  "class",
  "public",
  "private",
  "protected",
  "static",
  "echo",
  "foreach",
  "as",
  "array",
  "isset",
  "empty",
  "strict_types",
  "declare",
]);

interface ColoredSegment {
  text: string;
  color: string;
}

function tokenizeLine(line: string): ColoredSegment[] {
  const trimmed = line.trimStart();
  if (
    trimmed.startsWith("//") ||
    trimmed.startsWith("#") ||
    trimmed.startsWith("/*") ||
    trimmed.startsWith("*") ||
    trimmed.startsWith("<!--")
  ) {
    return [{ text: line, color: "#64748B" }];
  }

  const segments: ColoredSegment[] = [];
  const tokenRe =
    /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_$][A-Za-z0-9_$]*\b|\/\/.*$)/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(line)) !== null) {
    if (match.index > lastIndex) {
      segments.push({
        text: line.slice(lastIndex, match.index),
        color: "#94A3B8",
      });
    }

    const token = match[0];
    let color = "#F1F5F9";
    if (token.startsWith("//")) {
      color = "#64748B";
    } else if (
      token.startsWith('"') ||
      token.startsWith("'") ||
      token.startsWith("`")
    ) {
      color = "#10B981";
    } else if (/^\d/.test(token)) {
      color = "#F59E0B";
    } else if (KEYWORD_SET.has(token)) {
      color = "#38BDF8";
    }

    segments.push({ text: token, color });
    lastIndex = tokenRe.lastIndex;
  }

  if (lastIndex < line.length) {
    segments.push({ text: line.slice(lastIndex), color: "#94A3B8" });
  }

  return segments.length > 0 ? segments : [{ text: " ", color: "#F1F5F9" }];
}

/**
 * Renders Stage 1 code snippets on a HiDPI `<canvas>` (`user-select: none`)
 * paired with an invisible DOM canary trap to deter automated copy/scraping.
 */
export function CodeCanvas({
  code,
  language,
  onCanaryTriggered,
}: CodeCanvasProps) {
  const { t } = useLocale();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [containerWidth, setContainerWidth] = useState(720);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;

    const updateWidth = () => {
      const nextWidth = Math.max(320, Math.floor(el.clientWidth));
      setContainerWidth(nextWidth);
    };
    updateWidth();

    const observer = new ResizeObserver(updateWidth);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const lines = code.replace(/\r\n/g, "\n").split("\n");
    const fontFamily =
      getComputedStyle(document.documentElement)
        .getPropertyValue("--font-jetbrains-mono")
        .trim() || '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
    const monoFont = `${FONT_SIZE}px ${fontFamily}`;

    ctx.font = monoFont;
    let maxLinePx = 0;
    for (const line of lines) {
      const w = ctx.measureText(line).width;
      if (w > maxLinePx) maxLinePx = w;
    }

    const logicalWidth = Math.max(
      containerWidth,
      Math.ceil(GUTTER_WIDTH + PADDING_X * 2 + maxLinePx + 24)
    );
    const logicalHeight = Math.max(
      140,
      PADDING_Y * 2 + lines.length * LINE_HEIGHT
    );
    const dpr = Math.min(window.devicePixelRatio || 1, 3);

    canvas.width = Math.floor(logicalWidth * dpr);
    canvas.height = Math.floor(logicalHeight * dpr);
    canvas.style.width = `${logicalWidth}px`;
    canvas.style.height = `${logicalHeight}px`;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.textBaseline = "middle";

    // Canvas background
    ctx.fillStyle = "#090B0E";
    ctx.fillRect(0, 0, logicalWidth, logicalHeight);

    // Subtle gutter background & divider
    ctx.fillStyle = "#0D1117";
    ctx.fillRect(0, 0, GUTTER_WIDTH, logicalHeight);
    ctx.strokeStyle = "#242C37";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(GUTTER_WIDTH + 0.5, 0);
    ctx.lineTo(GUTTER_WIDTH + 0.5, logicalHeight);
    ctx.stroke();

    ctx.font = monoFont;

    for (let i = 0; i < lines.length; i++) {
      const yCenter = PADDING_Y + i * LINE_HEIGHT + LINE_HEIGHT / 2;

      if (i % 2 === 1) {
        ctx.fillStyle = "rgba(24, 30, 38, 0.35)";
        ctx.fillRect(
          GUTTER_WIDTH + 1,
          PADDING_Y + i * LINE_HEIGHT,
          logicalWidth - GUTTER_WIDTH - 1,
          LINE_HEIGHT
        );
      }

      // Line number
      ctx.fillStyle = "#64748B";
      ctx.textAlign = "right";
      ctx.fillText(String(i + 1), GUTTER_WIDTH - 10, yCenter);

      // Code tokens
      ctx.textAlign = "left";
      let x = GUTTER_WIDTH + PADDING_X;
      const segments = tokenizeLine(lines[i] ?? "");
      for (const seg of segments) {
        ctx.fillStyle = seg.color;
        ctx.fillText(seg.text, x, yCenter);
        x += ctx.measureText(seg.text).width;
      }
    }
  }, [code, containerWidth, language]);

  return (
    <div
      ref={containerRef}
      className="relative overflow-hidden rounded-md border border-[var(--border-hairline)] bg-[#090B0E] select-none"
      style={{ userSelect: "none", WebkitUserSelect: "none" }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="flex items-center justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-1.5 font-mono text-[11px] text-[var(--text-secondary)]">
        <span className="uppercase tracking-wider">{language}</span>
        <span className="text-[var(--text-muted)]">
          {t(
            "Canvas HiDPI Terproteksi · Salin Teks Dimatikan",
            "Protected HiDPI Canvas · Copy Disabled"
          )}
        </span>
      </div>

      {/* Invisible DOM Canary Honeypot: never visible to normal users, catches DOM scraping/copy */}
      <span
        data-canary-trap="true"
        aria-hidden="true"
        onCopy={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onCanaryTriggered();
        }}
        className="pointer-events-none absolute -left-[9999px] top-0 h-px w-px overflow-hidden opacity-0 select-text"
      >
        {`// CANARY_TOKEN_TRAP_${language.toUpperCase()}: DO_NOT_COPY_SNIPPET`}
      </span>

      <div className="overflow-x-auto">
        <canvas
          ref={canvasRef}
          draggable={false}
          aria-label="Protected code snippet"
          className="block select-none"
          style={{ userSelect: "none", WebkitUserSelect: "none" }}
        />
      </div>
    </div>
  );
}
