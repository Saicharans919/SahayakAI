import { CheckCircle2, ClipboardCopy, Globe, Store } from "lucide-react";
import { useState } from "react";

import { apiClient, type DomainPackConfig, type StorefrontPublicResponse } from "../../api/client";
import { getTranslations, type Language, type TranslationBundle } from "../../i18n";
import { interpolate, pickLocalized } from "../../i18n/localize";

interface StorefrontProps {
  t?: TranslationBundle;
  language?: Language;
  authToken?: string | null;
  domainPack: DomainPackConfig;
  founderName?: string;
}

const PRIVATE_KEYS = new Set([
  "household_reserve_inr",
  "total_savings_inr",
  "phone",
  "password",
  "pin",
]);

function hasPrivateField(obj: unknown): boolean {
  if (!obj || typeof obj !== "object") return false;
  if (Array.isArray(obj)) return obj.some(hasPrivateField);
  for (const [key, val] of Object.entries(obj)) {
    if (PRIVATE_KEYS.has(key)) return true;
    if (hasPrivateField(val)) return true;
  }
  return false;
}

export function PublicStorefrontShell({
  t: providedT,
  language = "te",
  authToken = null,
  domainPack,
  founderName = "",
}: StorefrontProps) {
  const t = providedT ?? getTranslations(language);
  const isFood = domainPack.business_category === "food";
  const basePrice = Number(domainPack.default_economics.selling_price_per_unit_inr || 100);
  const offeringEn = domainPack.default_offering_name.en ?? "";
  const offeringTe = domainPack.default_offering_name.te ?? offeringEn;
  const offeringHi = domainPack.default_offering_name.hi ?? offeringEn;
  const offeringDisplay =
    domainPack.default_offering_name[language] ?? offeringEn;
  const displayName = founderName || t.appTitle;
  const unitDisplay = domainPack.unit_labels[language] ?? domainPack.unit_label;

  const [slug, setSlug] = useState(
    `${displayName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "sahayak"}-${domainPack.business_category}`,
  );
  const [ownerConfirmed, setOwnerConfirmed] = useState(false);
  const [published, setPublished] = useState<StorefrontPublicResponse | null>(null);
  const [verifiedPublic, setVerifiedPublic] = useState<StorefrontPublicResponse | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const items = verifiedPublic?.items ??
    published?.items ?? [
      { name_te: offeringTe, name_en: offeringEn, price_inr: String(basePrice) },
      {
        name_te: interpolate(t.storefront.comboLabel, { offering: offeringTe }),
        name_en: interpolate(t.storefront.comboLabel, { offering: offeringEn }),
        price_inr: String(Math.round(basePrice * 1.5)),
      },
    ];

  const cardLabel =
    domainPack.offer_card_type === "menu"
      ? t.storefront.cardMenu
      : domainPack.offer_card_type === "rate_card"
        ? t.storefront.cardRate
        : domainPack.offer_card_type === "catalogue"
          ? t.storefront.cardCatalogue
          : domainPack.offer_card_type === "batch_card"
            ? t.storefront.cardBatch
            : t.storefront.cardDefault;

  const titleDisplay =
    verifiedPublic?.kitchen_title_te ??
    published?.kitchen_title_te ??
    `${displayName} · ${domainPack.display_names[language] ?? domainPack.display_names.en}`;

  const shareMessage = interpolate(t.storefront.shareMessage, {
    title: titleDisplay,
    offering: offeringDisplay,
    price: basePrice,
    unit: unitDisplay,
  });

  async function handlePublishLive() {
    setErrorMsg("");
    setStatusMsg("");
    if (!authToken) {
      setErrorMsg(t.storefront.signInFirst);
      return;
    }
    if (!ownerConfirmed) {
      setErrorMsg(t.storefront.confirmFirst);
      return;
    }
    setPublishing(true);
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
          preorder_cutoff_te: isFood ? t.storefront.cutoffFood : t.storefront.cutoffOther,
          hygiene_note_te: isFood ? t.storefront.noteFood : t.storefront.noteOther,
        },
        authToken,
      );
      setPublished(resp);

      // M11: Verify public GET /v1/ops/storefront/{slug} contains zero private/household data
      const verified = await apiClient.getPublicStorefront(resp.slug);
      if (hasPrivateField(verified)) {
        setVerifiedPublic(null);
        setErrorMsg(t.storefront.publishFailed);
        return;
      }
      setVerifiedPublic(verified);
      setStatusMsg(interpolate(t.storefront.verifiedLinkLabel, { slug: verified.slug }));
    } catch {
      setErrorMsg(t.storefront.publishFailed);
    } finally {
      setPublishing(false);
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
          <p className="text-sm text-inkMuted">{t.storefront.subtitle}</p>
        </div>
      </div>

      {/* Explicit owner confirmation before public publish */}
      <label className="flex items-start gap-2.5 rounded-xl border border-borderSubtle bg-surfaceSubtle p-3 text-sm font-medium text-ink">
        <input
          type="checkbox"
          data-testid="storefront-owner-confirm"
          checked={ownerConfirmed}
          onChange={(e) => {
            setOwnerConfirmed(e.target.checked);
            if (e.target.checked) setErrorMsg("");
          }}
          className="mt-1 h-4 w-4 shrink-0"
        />
        <span>{t.storefront.ownerConfirmLabel}</span>
      </label>

      {authToken && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <label className="font-bold text-inkMuted" htmlFor="storefront-slug-input">
            {t.storefront.slugLabel}
          </label>
          <input
            id="storefront-slug-input"
            data-testid="storefront-slug-input"
            value={slug}
            onChange={(e) => setSlug(e.target.value)}
            className="min-h-[44px] flex-1 rounded-xl border border-borderSubtle bg-surfaceSubtle px-3 py-2 text-sm text-ink"
          />
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {authToken && (
          <button
            type="button"
            data-testid="publish-storefront-btn"
            disabled={!ownerConfirmed || publishing}
            onClick={() => void handlePublishLive()}
            className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-primary bg-primarySoft px-3.5 py-2 text-sm font-bold text-primary disabled:opacity-50"
          >
            <Globe className="h-4 w-4" aria-hidden="true" />
            <span>{verifiedPublic ? t.storefront.updatedBtn : t.storefront.publishBtn}</span>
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
          <span>{copied ? t.storefront.copiedBtn : t.storefront.copyWhatsappBtn}</span>
        </button>
      </div>

      {errorMsg && (
        <div role="alert" className="text-sm font-bold text-danger">
          {errorMsg}
        </div>
      )}

      {statusMsg && (
        <div
          role="status"
          data-testid="storefront-verified-link"
          className="flex items-center gap-2 rounded-xl border border-primary bg-primarySoft px-3 py-2 text-sm font-bold text-primary"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{statusMsg}</span>
        </div>
      )}

      <div className="space-y-2">
        {items.map((item) => (
          <div
            key={item.name_en}
            className="flex items-center justify-between gap-2 rounded-xl border border-borderSubtle bg-surfaceSubtle px-3.5 py-3 text-sm"
          >
            <span className="font-bold text-ink">
              {pickLocalized(language, {
                te: item.name_te,
                hi:
                  item.name_en === offeringEn
                    ? offeringHi
                    : item.name_en === interpolate(t.storefront.comboLabel, { offering: offeringEn })
                      ? interpolate(t.storefront.comboLabel, { offering: offeringHi })
                      : item.name_en,
                en: item.name_en,
              })}{" "}
              ({unitDisplay})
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
