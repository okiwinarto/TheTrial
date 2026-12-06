"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale } from "@/components/i18n/LocaleProvider";
import {
  KNOWLEDGE_PILLAR_LABELS,
  type KnowledgePillar,
} from "@/lib/seed/knowledge-questions";

export interface ScenarioCanvasProps {
  prompt: string;
  pillar?: string;
  watermarkText: string;
  onCanaryTriggered: () => void;
}

const PADDING_X = 20;
const PADDING_Y = 20;
const FONT_SIZE = 15;
const LINE_HEIGHT = 24;
const PARAGRAPH_GAP = 10;

function resolvePillarLabel(pillar: string | undefined, locale: "id" | "en"): string {
  if (pillar && pillar in KNOWLEDGE_PILLAR_LABELS) {
    return KNOWLEDGE_PILLAR_LABELS[pillar as KnowledgePillar][locale];
  }
  return locale === "id" ? "Wawasan Dunia Kerja" : "Workplace Knowledge";
}

function wrapParagraphs(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxTextWidth: number
): Array<{ text: string; isParagraphBreakBefore: boolean }> {
  const paragraphs = text.replace(/\r\n/g, "\n").split(/\n{2,}/);
  const lines: Array<{ text: string; isParagraphBreakBefore: boolean }> = [];

  paragraphs.forEach((rawParagraph, pIndex) => {
    const subLines = rawParagraph.split("\n");
    subLines.forEach((subLine, subIdx) => {
      const words = subLine.trim().split(/\s+/).filter(Boolean);
      if (words.length === 0) {
        return;
      }

      let currentLine = "";
      let firstLineOfParagraph = pIndex > 0 && subIdx === 0;

      for (const word of words) {
        const candidate = currentLine ? `${currentLine} ${word}` : word;
        if (ctx.measureText(candidate).width <= maxTextWidth || !currentLine) {
          currentLine = candidate;
        } else {
          lines.push({
            text: currentLine,
            isParagraphBreakBefore: firstLineOfParagraph,
          });
          firstLineOfParagraph = false;
          currentLine = word;
        }
      }

      if (currentLine) {
        lines.push({
          text: currentLine,
          isParagraphBreakBefore: firstLineOfParagraph,
        });
      }
    });
  });

  return lines.length > 0
    ? lines
    : [{ text: " ", isParagraphBreakBefore: false }];
}

/**
 * Renders Stage 0 (Knowledge Sprint) scenario text onto a HiDPI `<canvas>` (`user-select: none`)
 * with a subtle candidate watermark and invisible DOM canary honeypot to deter copy/scraping into AI tools.
 */
export function ScenarioCanvas({
  prompt,
  pillar,
  watermarkText,
  onCanaryTriggered,
}: ScenarioCanvasProps) {
  const { locale, t } = useLocale();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [containerWidth, setContainerWidth] = useState(720);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;

    const updateWidth = () => {
      const nextWidth = Math.max(300, Math.floor(el.clientWidth));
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

    const logicalWidth = Math.max(300, containerWidth);
    const maxTextWidth = Math.max(220, logicalWidth - PADDING_X * 2);

    const fontFamily =
      getComputedStyle(document.documentElement)
        .getPropertyValue("--font-plus-jakarta")
        .trim() ||
      '"Plus Jakarta Sans", ui-sans-serif, system-ui, -apple-system, sans-serif';
    const textFont = `500 ${FONT_SIZE}px ${fontFamily}`;

    ctx.font = textFont;
    const wrappedLines = wrapParagraphs(ctx, prompt, maxTextWidth);

    let contentHeight = 0;
    for (const line of wrappedLines) {
      if (line.isParagraphBreakBefore) contentHeight += PARAGRAPH_GAP;
      contentHeight += LINE_HEIGHT;
    }

    const logicalHeight = Math.max(128, PADDING_Y * 2 + contentHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 3);

    canvas.width = Math.floor(logicalWidth * dpr);
    canvas.height = Math.floor(logicalHeight * dpr);
    canvas.style.width = `${logicalWidth}px`;
    canvas.style.height = `${logicalHeight}px`;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Background surface
    ctx.fillStyle = "#090B0E";
    ctx.fillRect(0, 0, logicalWidth, logicalHeight);

    // Subtle left accent bar
    ctx.fillStyle = "#38BDF8";
    ctx.fillRect(0, 0, 3, logicalHeight);

    // Subtle repeating diagonal watermark tied to candidate identity
    const safeWatermark = watermarkText.trim() || "THE TRIAL";
    ctx.save();
    ctx.font = `600 11px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillStyle = "rgba(148, 163, 184, 0.065)";
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    const stepX = 240;
    const stepY = 86;
    for (let y = 24; y < logicalHeight + stepY; y += stepY) {
      for (let x = 40; x < logicalWidth + stepX; x += stepX) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(-0.24);
        ctx.fillText(safeWatermark, 0, 0);
        ctx.restore();
      }
    }
    ctx.restore();

    // Foreground question text
    ctx.font = textFont;
    ctx.fillStyle = "#F1F5F9";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";

    let cursorY = PADDING_Y;
    for (const line of wrappedLines) {
      if (line.isParagraphBreakBefore) {
        cursorY += PARAGRAPH_GAP;
      }
      ctx.fillText(line.text, PADDING_X, cursorY + LINE_HEIGHT / 2);
      cursorY += LINE_HEIGHT;
    }
  }, [containerWidth, prompt, watermarkText]);

  const pillarLabel = resolvePillarLabel(pillar, locale);

  return (
    <div
      ref={containerRef}
      className="relative overflow-hidden rounded-md border border-[var(--border-hairline)] bg-[#090B0E] select-none"
      style={{ userSelect: "none", WebkitUserSelect: "none" }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-1.5 font-mono text-[11px] text-[var(--text-secondary)]">
        <span className="uppercase tracking-wider text-[var(--accent-focus)]">
          {pillarLabel}
        </span>
        <span className="text-[var(--text-muted)]">
          {t(
            "Canvas Terproteksi · Salin Teks Dimatikan",
            "Protected Canvas · Copy Disabled"
          )}
        </span>
      </div>

      {/* Invisible DOM Canary Honeypot */}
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
        {`// CANARY_TOKEN_TRAP_KNOWLEDGE_${(pillar ?? "general").toUpperCase()}: DO_NOT_COPY`}
      </span>

      <canvas
        ref={canvasRef}
        draggable={false}
        aria-label="Protected scenario prompt"
        className="block w-full select-none"
        style={{ userSelect: "none", WebkitUserSelect: "none" }}
      />
    </div>
  );
}
