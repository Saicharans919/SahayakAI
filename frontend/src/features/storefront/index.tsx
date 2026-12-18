import { ClipboardCopy, Globe, Store } from "lucide-react";
import { useState } from "react";

import { apiClient, type DomainPackConfig, type StorefrontPublicResponse } from "../../api/client";
import type { Language } from "../../i18n";

interface StorefrontProps {
  language?: Language;
  authToken?: string | null;
  domainPack: DomainPackConfig;
  founderName?: string;
}

const CARD_TITLES: Record<string, string> = {
  menu: "Shareable Menu Card",
  rate_card: "Shareable Rate Card",
  catalogue: "Shareable Price List",
  batch_card: "Shareable Batch Card",
};

export function PublicStorefrontShell({
  language = "te",
  authToken = null,
  domainPack,
  founderName = "Lakshmi",
}: StorefrontProps) {
  const isTe = language === "te";
  const isFood = domainPack.business_category === "food";
  const basePrice = Number(domainPack.default_economics.selling_price_per_unit_inr || 100);
  const offeringEn = domainPack.default_offering_name.en ?? "Standard Offer";
  const offeringTe = domainPack.default_offering_name.te ?? offeringEn;

  const [slug, setSlug] = useState(
    `${founderName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "sahayak"}-${domainPack.business_category}`,
  );
  const [published, setPublished] = useState<StorefrontPublicResponse | null>(null);
  const [copied, setCopied] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");

  const items = published?.items ?? [
    { name_te: offeringTe, name_en: offeringEn, price_inr: String(basePrice) },
    {
      name_te: `${offeringTe} (ప్యాక్)`,
      name_en: `${offeringEn} (Combo)`,
      price_inr: String(Math.round(basePrice * 1.5)),
    },
  ];

  const cardLabel = CARD_TITLES[domainPack.offer_card_type] ?? "Shareable Offer Card";
  const titleDisplay =
    published?.kitchen_title_te ??
    `${founderName} · ${domainPack.display_names[language] ?? domainPack.display_names.en}`;
  const shareMessage = `${titleDisplay} — ${offeringEn} ₹${basePrice}/${domainPack.unit_label}. Book before 8 PM on WhatsApp.`;

  async function handlePublishLive() {
    if (!authToken) {
      setStatusMsg(isTe ? "లైవ్ లింక్ కోసం ముందు సైన్ ఇన్ చేయండి." : "Sign in first to share a live link.");
      return;
    }
    try {
      const resp = await apiClient.publishStorefront(
        {
          slug,
          kitchen_title_te: titleDisplay,
          business_category: domainPack.business_category,
          offer_card_type: domainPack.offer_card_type,
          unit_label: domainPack.unit_label,
          items: items.map((i) => ({
            name_te: i.name_te,
            name_en: i.name_en,
            price_inr: String(i.price_inr),
          })),
          preorder_cutoff_te: isFood
            ? "రాత్రి 8 గంటల లోపు ఆర్డర్ చేయండి"
            : "ముందస్తు బుకింగ్ కోసం సంప్రదించండి",
          hygiene_note_te: isFood
            ? "తాజాగా ఇంట్లో వండినది · FSSAI నమోదు"
            : "నమ్మకమైన స్థానిక సేవ · స్పష్టమైన ధర",
        },
        authToken,
      );
      setPublished(resp);
      setStatusMsg(isTe ? `లింక్ సిద్ధమైంది: /${resp.slug}` : `Live link ready: /${resp.slug}`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Could not publish card");
    }
  }

  return (
    <section
      data-testid="public-storefront-card"
      className="space-y-3 rounded-2xl border-2 border-primary bg-surfaceRaised p-4"
    >
      <div className="flex items-start gap-2.5">
        <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primarySoft text-primary">
          <Store className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h3 className="text-base font-bold text-ink">
            {titleDisplay} — {cardLabel}
          </h3>
          <p className="text-sm text-inkMuted">
            {isTe
              ? "కస్టమర్లకు మాత్రమే కనిపించే కార్డ్ — మీ వ్యక్తిగత లెక్కలు ఇందులో ఉండవు."
              : "Customer-only price card — your private money details stay hidden."}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {authToken && (
          <button
            type="button"
            data-testid="publish-storefront-btn"
            onClick={() => void handlePublishLive()}
            className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-primary bg-primarySoft px-3.5 py-2 text-sm font-bold text-primary"
          >
            <Globe className="h-4 w-4" aria-hidden="true" />
            <span>{published ? "Updated ✓" : isTe ? "లైవ్ లింక్" : "Publish Link"}</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            if (navigator.clipboard) {
              void navigator.clipboard.writeText(shareMessage);
            }
            setCopied(true);
          }}
          className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-sm font-bold text-primaryInk"
        >
          <ClipboardCopy className="h-4 w-4" aria-hidden="true" />
          <span>{copied ? "Copied ✓" : isTe ? "WhatsApp లో షేర్" : "Copy for WhatsApp"}</span>
        </button>
      </div>

      {authToken && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <label className="font-bold text-inkMuted" htmlFor="storefront-slug-input">
            {isTe ? "పేరు:" : "Link name:"}
          </label>
          <input
            id="storefront-slug-input"
            value={slug}
            onChange={(e) => setSlug(e.target.value)}
            className="min-h-[44px] flex-1 rounded-xl border border-borderSubtle bg-surfaceSubtle px-3 py-2 text-sm text-ink"
          />
        </div>
      )}

      {statusMsg && (
        <div role="status" className="text-sm font-semibold text-primary">
          {statusMsg}
        </div>
      )}

      <div className="space-y-2">
        {items.map((item) => (
          <div
            key={item.name_en}
            className="flex items-center justify-between gap-2 rounded-xl border border-borderSubtle bg-surfaceSubtle px-3.5 py-3 text-sm"
          >
            <span className="font-bold text-ink">
              {isTe ? item.name_te : item.name_en} ({domainPack.unit_label})
            </span>
            <span className="shrink-0 font-extrabold tabular-nums text-primary">
              ₹{item.price_inr}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}
