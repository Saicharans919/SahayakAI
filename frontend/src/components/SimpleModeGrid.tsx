import {
  ClipboardList,
  Compass,
  Handshake,
  IndianRupee,
  ReceiptText,
  TrendingUp,
} from "lucide-react";

import type { Language, TranslationBundle } from "../i18n";
import { getStaticCardAudioPath, speakText } from "../i18n/audioHelper";
import { ListenPill } from "./ListenPill";

export type FlowCardId = "f01" | "f02" | "f03" | "f04" | "f05" | "connect";

interface SimpleModeGridProps {
  t: TranslationBundle;
  language: Language;
  silentMode: boolean;
  entryMode?: "start_new" | "already_running";
  onSelectFlow: (flow: FlowCardId) => void;
  onCaptionUpdate: (caption: string) => void;
}

const CARD_DEFS: Array<{
  id: FlowCardId;
  icon: typeof Compass;
  bgVar: string;
  fgVar: string;
}> = [
  { id: "f01", icon: Compass, bgVar: "var(--tint-green-bg)", fgVar: "var(--tint-green-fg)" },
  { id: "f02", icon: TrendingUp, bgVar: "var(--tint-marigold-bg)", fgVar: "var(--tint-marigold-fg)" },
  { id: "f03", icon: IndianRupee, bgVar: "var(--tint-sage-bg)", fgVar: "var(--tint-sage-fg)" },
  { id: "f04", icon: ClipboardList, bgVar: "var(--tint-ochre-bg)", fgVar: "var(--tint-ochre-fg)" },
  { id: "f05", icon: ReceiptText, bgVar: "var(--tint-clay-bg)", fgVar: "var(--tint-clay-fg)" },
  { id: "connect", icon: Handshake, bgVar: "var(--tint-terracotta-bg)", fgVar: "var(--tint-terracotta-fg)" },
];

export function SimpleModeGrid({
  t,
  language,
  silentMode,
  entryMode = "start_new",
  onSelectFlow,
  onCaptionUpdate,
}: SimpleModeGridProps) {
  const orderedDefs =
    entryMode === "already_running"
      ? [
          CARD_DEFS[2]!,
          CARD_DEFS[3]!,
          CARD_DEFS[4]!,
          CARD_DEFS[5]!,
          CARD_DEFS[0]!,
          CARD_DEFS[1]!,
        ]
      : CARD_DEFS;

  return (
    <section aria-label={t.homeGreeting} className="w-full">
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
        {orderedDefs.map(({ id, icon: Icon, bgVar, fgVar }) => {
          const card = t.cards[id];
          const spokenText = `${card.title}. ${card.desc}`;
          const isDeemphasized = entryMode === "already_running" && id === "f02";

          return (
            <article
              key={id}
              data-testid={`simple-card-${id}`}
              className={`relative flex min-h-[124px] min-w-0 flex-col rounded-2xl border border-borderSubtle bg-surfaceRaised transition-colors hover:border-primary ${
                isDeemphasized ? "opacity-85" : ""
              }`}
            >
              {/* Primary tile action button — kept first in DOM for accessibility & test parity */}
              <button
                type="button"
                onClick={() => {
                  onCaptionUpdate(spokenText);
                  speakText(spokenText, {
                    language,
                    silentMode,
                    staticAudioClipPath: getStaticCardAudioPath(language, id),
                  });
                  onSelectFlow(id);
                }}
                className="flex h-full min-h-[124px] w-full flex-col items-start justify-between gap-3 rounded-2xl p-3.5 text-left"
              >
                <span
                  className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl"
                  style={{ backgroundColor: bgVar, color: fgVar }}
                >
                  <Icon className="h-6 w-6" strokeWidth={2.25} aria-hidden="true" />
                </span>

                <h2 className="w-full break-words pr-1 text-base font-bold text-ink">
                  {card.title}
                </h2>
              </button>

              {/* Corner 0.75x slow-replay Listen button */}
              <div className="absolute right-2.5 top-2.5">
                <ListenPill
                  variant="icon"
                  text={spokenText}
                  ariaLabel={`${t.repeatAudio}: ${card.title}`}
                  language={language}
                  silentMode={silentMode}
                  slowMode={true}
                  staticAudioClipPath={getStaticCardAudioPath(language, id)}
                  onSpoken={onCaptionUpdate}
                />
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
