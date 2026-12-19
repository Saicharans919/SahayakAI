import {
  ClipboardList,
  Compass,
  Handshake,
  IndianRupee,
  ReceiptText,
  TrendingUp,
} from "lucide-react";

import type { Language, TranslationBundle } from "../i18n";
import { audioController } from "../voice/audioController";

export type FlowCardId = "f01" | "f02" | "f03" | "f04" | "f05" | "connect";

interface SimpleModeGridProps {
  t: TranslationBundle;
  language: Language;
  silentMode: boolean;
  entryMode?: "start_new" | "already_running";
  onSelectFlow: (flow: FlowCardId | "bill") => void;
  onCaptionUpdate: (caption: string) => void;
}

interface GridTileDef {
  id: FlowCardId | "bill";
  title: string;
  desc: string;
  icon: typeof Compass;
  bgVar: string;
  fgVar: string;
}

export function SimpleModeGrid({
  t,
  language,
  silentMode,
  onSelectFlow,
  onCaptionUpdate,
}: SimpleModeGridProps) {
  const primaryTiles: GridTileDef[] = [
    {
      id: "f04",
      title: t.cards.f04.title,
      desc: t.cards.f04.desc,
      icon: ClipboardList,
      bgVar: "var(--tint-ochre-bg)",
      fgVar: "var(--tint-ochre-fg)",
    },
    {
      id: "bill",
      title: t.bill.title,
      desc: t.cards.f05.desc,
      icon: ReceiptText,
      bgVar: "var(--tint-clay-bg)",
      fgVar: "var(--tint-clay-fg)",
    },
    {
      id: "f03",
      title: t.cards.f03.title,
      desc: t.cards.f03.desc,
      icon: IndianRupee,
      bgVar: "var(--tint-sage-bg)",
      fgVar: "var(--tint-sage-fg)",
    },
    {
      id: "f05",
      title: t.flows.f05.tabSchemes,
      desc: t.cards.f05.desc,
      icon: Compass,
      bgVar: "var(--tint-green-bg)",
      fgVar: "var(--tint-green-fg)",
    },
  ];

  const secondaryTiles: GridTileDef[] = [
    {
      id: "f01",
      title: t.cards.f01.title,
      desc: t.cards.f01.desc,
      icon: Compass,
      bgVar: "var(--tint-green-bg)",
      fgVar: "var(--tint-green-fg)",
    },
    {
      id: "f02",
      title: t.cards.f02.title,
      desc: t.cards.f02.desc,
      icon: TrendingUp,
      bgVar: "var(--tint-marigold-bg)",
      fgVar: "var(--tint-marigold-fg)",
    },
    {
      id: "connect",
      title: t.cards.connect.title,
      desc: t.cards.connect.desc,
      icon: Handshake,
      bgVar: "var(--tint-terracotta-bg)",
      fgVar: "var(--tint-terracotta-fg)",
    },
  ];

  function handleTileClick(tile: GridTileDef) {
    const spokenText = `${tile.title}. ${tile.desc}`;
    onCaptionUpdate(spokenText);
    void audioController.playServerTts(spokenText, {
      language,
      silentMode,
    });
    onSelectFlow(tile.id);
  }

  return (
    <section aria-label={t.homeGreeting} className="w-full space-y-3">
      {/* Primary 2x2 Task Grid — calm, uncluttered, zero corner clutter */}
      <div className="grid grid-cols-2 gap-3">
        {primaryTiles.map((tile) => {
          const Icon = tile.icon;
          return (
            <button
              key={tile.id}
              type="button"
              data-testid={`simple-card-${tile.id}`}
              onClick={() => handleTileClick(tile)}
              className="flex min-h-[116px] w-full flex-col items-start justify-between gap-3 rounded-2xl border border-borderStrong bg-surfaceRaised p-4 text-left transition-colors hover:border-primary"
            >
              <span
                className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl"
                style={{ backgroundColor: tile.bgVar, color: tile.fgVar }}
              >
                <Icon className="h-6 w-6" strokeWidth={2.25} aria-hidden="true" />
              </span>
              <span className="w-full break-words text-base font-bold text-ink">{tile.title}</span>
            </button>
          );
        })}
      </div>

      {/* Compact Secondary Shortcuts */}
      <div className="grid grid-cols-3 gap-2">
        {secondaryTiles.map((tile) => {
          const Icon = tile.icon;
          return (
            <button
              key={tile.id}
              type="button"
              data-testid={`simple-card-${tile.id}`}
              onClick={() => handleTileClick(tile)}
              className="flex min-h-[64px] w-full flex-col items-center justify-center gap-1.5 rounded-2xl border border-borderSubtle bg-surfaceRaised px-2 py-2.5 text-center transition-colors hover:border-primary"
            >
              <Icon className="h-5 w-5 shrink-0 text-primary" strokeWidth={2.25} aria-hidden="true" />
              <span className="break-words text-sm font-bold text-ink">{tile.title}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
