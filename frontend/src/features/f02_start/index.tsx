import { Scale } from "lucide-react";
import { useEffect, useState } from "react";

import { apiClient, type DomainPackConfig } from "../../api/client";
import { useSession } from "../../app/SessionProvider";
import { PaperTrial, RecordedPilotStatus, paperTrialHeading } from "./paper-trial";
import { PriceNotes } from "./price-notes";
import type { Language, TranslationBundle } from "../../i18n";
import { interpolate } from "../../i18n/localize";

interface F02StartProps {
  t: TranslationBundle;
  language: Language;
  silentMode: boolean;
  authToken: string | null;
  domainPack: DomainPackConfig;
  businessLimitInr: number;
  dailyHours: number;
  onCaptionUpdate: (caption: string) => void;
}

export function F02StartShell({
  t,
  language,
  authToken,
  domainPack,
}: F02StartProps) {
  const session = useSession();
  const heading = paperTrialHeading(language);
  const visit = JSON.stringify([session.founderId, session.generation, session.practiceMode, domainPack.business_category, language]);
  const [record, setRecord] = useState<{ owner: string; status: string } | null>(null);
  const isFood = domainPack.business_category === "food";
  const domainTitle = domainPack.display_names[language] ?? domainPack.display_names.en ?? "";
  const defaultOffering =
    domainPack.default_offering_name[language] ?? domainPack.default_offering_name.en ?? "";
  useEffect(() => {
    setRecord(null);
    if (!authToken) return;
    let current = true;
    void apiClient.listPilotExperiments(authToken).then(rows => {
      if (current && rows[0] && typeof rows[0].status === "string") {
        setRecord({ owner: visit, status: rows[0].status });
      }
    }).catch(() => {});
    return () => { current = false; };
  }, [authToken, visit]);

  // Examples come from the existing domain pack only. The former options
  // request drew on legacy competitor observations whose scopes cannot be established.
  const templates = isFood
    ? [t.flows.f02.foodOpt1, t.flows.f02.foodOpt2, t.flows.f02.foodOpt3]
    : [t.flows.f02.optSmallPack, t.flows.f02.optRegular, t.flows.f02.optSpecial]
      .map(example => interpolate(example, { offering: defaultOffering }));
  const templateLocale = language === "te" || language === "hi" ? language : "en";
  const examples = {
    en: { title: "Starter ideas, not price suggestions", hint: "These are examples from the work category, not local observations, estimated costs or demand." },
    te: { title: "మొదలు పెట్టడానికి కొన్ని ఉదాహరణలు", hint: "ఇవి పని రకానికి సంబంధించిన ఉదాహరణలు మాత్రమే. స్థానికంగా చూసిన వివరాలు, ఖర్చు అంచనాలు, ధర సూచనలు లేదా గిరాకీ లెక్కలు కావు." },
    hi: { title: "शुरू करने के कुछ उदाहरण", hint: "ये काम की श्रेणी के उदाहरण हैं, स्थानीय जानकारी, लागत का अनुमान, सुझाया दाम या माँग नहीं।" },
  }[templateLocale];

  return (
    <div className="space-y-4" data-testid="f02-flow">
      <div className="flex items-start justify-between gap-2 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-ink">
            {t.cards.f02.title} — {domainTitle}
          </h2>
          <p className="text-sm text-inkMuted" lang={heading.locale}>{heading.text}</p>
        </div>
      </div>

      <PaperTrial key={visit} language={language} />

      <section lang={templateLocale} className="space-y-3 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4" data-testid="f02-template-ideas">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primarySoft text-primary">
            <Scale className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
          </span>
          <h3 className="text-base font-bold text-ink">{examples.title}</h3>
        </div>
        <p className="text-sm text-inkMuted">{examples.hint}</p>
        <ul className="space-y-2">
          {templates.map((title, index) => <li key={index} className="rounded-xl border border-borderSubtle bg-surfaceSubtle p-3 font-semibold">
            {title}
          </li>)}
        </ul>
      </section>

      {session.phase !== "locked" && !session.hideAmounts && !session.hydrating && (
        <PriceNotes key={JSON.stringify([visit, session.phase, !!authToken, authToken === session.authToken])} language={language} />
      )}

      {authToken && record?.owner === visit && <RecordedPilotStatus language={language} status={record.status} />}
    </div>
  );
}
