
import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { ApiError, apiClient, type CapitalFirewallResponse } from "../../api/client";
import { useSession, type CapitalFirewallViewState } from "../../app/SessionProvider";
import type { Language } from "../../i18n";
import { exactNumber, formatPaise } from "../../i18n/localNumbers";

import beta from "../../i18n/beta-budget.json";
const copy = {
  ...beta,
  en: {
    title: "Set a business spending limit", total: "Total savings you want to plan with (₹)",
    reserve: "Amount to keep for home (₹)", unknown: "No saved limit confirmed for this account.",
    confirmed: "Confirmed limit on your account", review: "Review these amounts",
    missing: "Enter both amounts. Enter 0 only if you mean zero.",
    invalid: "Enter one amount using digits and up to two decimal places.",
    conflict: "The amount for home is more than total savings. Check the amounts.",
    draft: "Draft limit from your entries", notCash: "This is not a check of cash on hand.",
    notSaved: "These amounts are not saved yet.", noOwner: "This is a private draft. It cannot be saved from this session.",
    save: "Save this reviewed limit", clear: "Clear draft", masked: "Budget amounts are hidden.",
    saving: "Saving the reviewed amounts…", saved: "Saved and read back from your account.",
    unconfirmed: "Could not confirm the saved result. Check the account before trying again.",
    failed: "Could not save. Check your entries or try again.",
    protected: "Your existing saved amounts were not overwritten.",
    busy: "A previous save for this account is still finishing. Wait before saving again.",
  },
  te: {
    title: "వ్యాపార ఖర్చుకు పరిమితి పెట్టుకోండి", total: "ఈ లెక్కకు తీసుకునే మొత్తం పొదుపు (₹)",
    reserve: "ఇంటి కోసం పక్కన పెట్టే మొత్తం (₹)", unknown: "ఈ ఖాతాలో సేవ్ చేసిన పరిమితి ఇంకా నిర్ధారణ కాలేదు.",
    confirmed: "మీ ఖాతాలో నిర్ధారించిన పరిమితి", review: "ఈ మొత్తాలను చూసుకోండి",
    missing: "రెండు మొత్తాలూ రాయండి. సున్నా అయితేనే 0 రాయండి.",
    invalid: "అంకెలతో ఒక మొత్తాన్ని రాయండి. చుక్క తర్వాత రెండు అంకెల వరకు రాయవచ్చు.",
    conflict: "ఇంటి కోసం పక్కన పెట్టే మొత్తం పొదుపు కంటే ఎక్కువగా ఉంది. లెక్కలు చూసుకోండి.",
    draft: "మీరు రాసిన లెక్క బట్టి ముసాయిదా పరిమితి", notCash: "ఇది చేతిలో ఉన్న డబ్బును నిర్ధారించదు.",
    notSaved: "ఈ మొత్తాలు ఇంకా సేవ్ చేయలేదు.", noOwner: "ఇది మీ ముసాయిదా మాత్రమే. ఈ సెషన్ నుంచి సేవ్ చేయలేరు.",
    save: "చూసుకున్న పరిమితిని సేవ్ చేయండి", clear: "ముసాయిదా తొలగించండి", masked: "బడ్జెట్ మొత్తాలు దాచబడ్డాయి.",
    saving: "చూసుకున్న మొత్తాలను సేవ్ చేస్తున్నాం…", saved: "సేవ్ చేసి, మీ ఖాతాలో మళ్లీ చూసి నిర్ధారించాం.",
    unconfirmed: "సేవ్ అయిన లెక్కను నిర్ధారించలేకపోయాం. మళ్లీ ప్రయత్నించే ముందు ఖాతాలో చూడండి.",
    failed: "సేవ్ కాలేదు. లెక్కలు చూసుకోండి లేదా మళ్లీ ప్రయత్నించండి.",
    protected: "ముందు సేవ్ చేసిన మొత్తాలను మార్చలేదు.",
    busy: "ఈ ఖాతాకు ముందు చేసిన సేవ్ ఇంకా పూర్తికాలేదు. మళ్లీ సేవ్ చేసే ముందు ఆగండి.",
  },
  hi: {
    title: "कारोबार के ख़र्च की सीमा तय करें", total: "इस योजना में शामिल कुल बचत (₹)",
    reserve: "घर के लिए अलग रखने की रकम (₹)", unknown: "इस खाते में कोई सहेजी हुई सीमा अभी पक्की नहीं हुई है।",
    confirmed: "आपके खाते में पक्की की गई सीमा", review: "इन रक़मों को जाँचें",
    missing: "दोनों रक़में लिखें। सच में शून्य हो तभी 0 लिखें।",
    invalid: "अंकों में एक रकम लिखें, दशमलव के बाद ज़्यादा से ज़्यादा दो अंक।",
    conflict: "घर के लिए रखी जाने वाली रकम कुल बचत से ज़्यादा है। दोनों रक़में जाँचें।",
    draft: "आपकी लिखी रक़मों से बनी मसौदा सीमा", notCash: "यह हाथ में मौजूद नक़दी की पुष्टि नहीं है।",
    notSaved: "ये रक़में अभी सहेजी नहीं गई हैं।", noOwner: "यह निजी मसौदा है। इस सत्र से इसे सहेजा नहीं जा सकता।",
    save: "जाँची हुई सीमा सहेजें", clear: "मसौदा मिटाएँ", masked: "बजट की रक़में छिपी हैं।",
    saving: "जाँची हुई रक़में सहेजी जा रही हैं…", saved: "सहेजकर खाते से दोबारा जाँच लिया गया।",
    unconfirmed: "सहेजी हुई रकम की पुष्टि नहीं हो सकी। दोबारा कोशिश करने से पहले खाता देखें।",
    failed: "सहेज नहीं सके। रक़में जाँचें या फिर कोशिश करें।",
    protected: "पहले से सहेजी हुई रक़में बदली नहीं गईं।",
    busy: "इस खाते में पिछला सहेजना अभी चल रहा है। फिर से सहेजने से पहले रुकें।",
  },
} as const;
type Locale = keyof typeof copy;
type Field = "total" | "reserve";
type Review = Readonly<{ total: number; reserve: number; cap: number }>;
type Notice = "missing" | "invalid" | "conflict" | "saving" | "saved" | "unconfirmed" | "failed" | "protected" | "busy";
const digits = { kn: /^[0-9\u0ce6-\u0cef.]*$/u, ta: /^[0-9\u0be6-\u0bef.]*$/u, ml: /^[0-9\u0d66-\u0d6f.]*$/u, en: /^[0-9.]*$/u, te: /^[0-9౦-౯.]*$/u, hi: /^[0-9०-९.]*$/u } as const;
const empty = () => ({ total: "", reserve: "" });

// Keep one explicit in-flight budget save per owner, including a same-owner
// route re-entry. This is transient UI coordination, not persisted authority.
const pendingOwnerSaves = new Set<string>();
function serverPaise(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  const match = /^(\d+)(?:\.(\d{1,2}))?$/u.exec(String(value));
  if (!match || match[1].length > 14) return null;
  const exact = BigInt(match[1]) * 100n + BigInt((match[2] ?? "").padEnd(2, "0"));
  return exact <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(exact) : null;
}
function recordedCap(record: CapitalFirewallViewState | null): number | null {
  if (!record || record.hydrated !== true) return null;
  const total = serverPaise(record.totalSavingsInr);
  const reserve = serverPaise(record.householdReserveInr);
  const limit = serverPaise(record.businessLimitInr);
  return total !== null && reserve !== null && limit !== null && reserve <= total && total - reserve === limit ? limit : null;
}
function confirms(record: CapitalFirewallResponse | null, review: Review): boolean {
  return !!record && record.reserve_protected === true &&
    serverPaise(record.total_savings_inr) === review.total && serverPaise(record.household_reserve_inr) === review.reserve &&
    serverPaise(record.business_limit_inr) === review.cap;
}
function wire(paise: number) {
  const exact = BigInt(paise);
  return (exact / 100n).toString() + "." + (exact % 100n).toString().padStart(2, "0");
}

export function BudgetBasis({ language, authToken, hideAmounts, planScope }: {
  language: Language; authToken: string | null; hideAmounts: boolean; planScope: string;
}) {
  const s = useSession();
  const locale = language;
  const owner = s.phase === "authenticated" && !s.hydrating && !s.practiceMode && !!authToken &&
    s.authToken === authToken ? s.founderId : null;
  if (hideAmounts || s.hideAmounts || s.phase === "locked") {
    return <p lang={locale} data-testid="f01-budget-masked">{copy[locale].masked}</p>;
  }
  const key = JSON.stringify([s.phase, s.generation, s.founderId, s.hydrating, s.practiceMode, !!owner, language, planScope]);
  return <BudgetDraft key={key} locale={locale} confirmed={owner ? recordedCap(s.capitalFirewall) : null}
    token={owner ? authToken : null} owner={owner} refresh={s.refreshCapitalFirewall} />;
}

function BudgetDraft({ locale, confirmed, token, owner, refresh }: {
  locale: Locale; confirmed: number | null; token: string | null; owner: string | null;
  refresh: () => Promise<CapitalFirewallResponse | null>;
}) {
  const c = copy[locale];
  const id = useId();
  const [draft, setDraft] = useState(empty);
  const [bad, setBad] = useState<Partial<Record<Field, boolean>>>({});
  const [review, setReview] = useState<Review | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [queued, setQueued] = useState<{ stamp: number; review: Review } | null>(null);
  const claimed = useRef(0);
  const serial = useRef(0);
  const [rendered, setRendered] = useState(0);
  const live = useRef(false);
  const committedToken = useRef(token);
  function clear() {
    setRendered(++serial.current);
    setDraft(empty());
    setBad({});
    setReview(null);
    setNotice(null);
    setQueued(null);
  }
  useLayoutEffect(() => {
    live.current = true;
    if (committedToken.current !== token) {
      committedToken.current = token;
      clear();
    }
    return () => { live.current = false; };
  }, [token]);
  useEffect(() => {
    const visibility = () => { if (document.visibilityState !== "visible") clear(); };
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", clear);
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", clear);
    };
  }, []);
  function current(stamp: number) {
    return live.current && committedToken.current === token && serial.current === stamp && document.visibilityState === "visible";
  }
  function advance() {
    const next = ++serial.current;
    setRendered(next);
    return next;
  }
  function edit(field: Field, value: string) {
    if (!current(rendered)) return;
    advance();
    const invalid = value.length > 32 || !digits[locale].test(value);
    setDraft(previous => ({ ...previous, [field]: invalid ? "" : value }));
    setBad(previous => ({ ...previous, [field]: invalid }));
    setReview(null);
    setNotice(invalid ? "invalid" : null);
  }
  function check(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!current(rendered)) return;
    advance();
    const total = exactNumber({ text: draft.total, locale }, "rupees");
    const reserve = exactNumber({ text: draft.reserve, locale }, "rupees");
    setReview(null);
    if (bad.total || bad.reserve || total.status === "invalid" || reserve.status === "invalid") {
      setNotice("invalid");
    } else if (total.status !== "ok" || reserve.status !== "ok") {
      setNotice("missing");
    } else if (reserve.value > total.value) {
      setNotice("conflict");
    } else {
      setNotice(null);
      setReview({ total: total.value, reserve: reserve.value, cap: total.value - reserve.value });
    }
  }
  function save() {
    if (!owner || !token || !review || !current(rendered) || notice === "saving") return;
    const stamp = advance();
    setNotice("saving");
    setQueued({ stamp, review });
  }

  // Dispatch only from a committed current visit: a same-turn owner change or
  // Hide can unmount the draft before its queued command has any effect.
  useEffect(() => {
    if (!queued || !owner || !token || !current(queued.stamp) || claimed.current === queued.stamp) return;
    claimed.current = queued.stamp;
    if (pendingOwnerSaves.has(owner)) { setNotice("busy"); return; }
    pendingOwnerSaves.add(owner);
    const { stamp, review } = queued;
    void (async () => {
      try {
        const result = await apiClient.saveCapitalFirewall({
          total_savings_inr: wire(review.total), household_reserve_inr: wire(review.reserve),
        }, token);
        if (!current(stamp)) return;
        if (!confirms(result, review)) {
          setReview(null);
          setNotice("unconfirmed");
          return;
        }
        const observed = await refresh();
        if (!current(stamp)) return;
        setReview(null);
        setNotice(confirms(observed, review) ? "saved" : "unconfirmed");
      } catch (error) {
        if (!current(stamp)) return;
        const protectedFact = error instanceof ApiError && (error.status === 409 || error.code === "CONFIRMED_FACT_PROTECTED");
        setReview(null);
        setNotice(protectedFact ? "protected" : "unconfirmed");
      } finally {
        pendingOwnerSaves.delete(owner);
      }
    })();
  }, [queued, owner, token, refresh]);

  return <section lang={locale} data-testid="capital-firewall-card"
    className="space-y-3 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4">
    <h3 className="text-base font-bold">{c.title}</h3>
    {confirmed === null
      ? <p data-testid="f01-budget-unknown">{c.unknown}</p>
      : <div className="rounded-xl bg-surfaceSubtle p-3">
        <p className="font-semibold">{c.confirmed}</p>
        <p data-testid="f01-confirmed-budget-cap" data-amount="true">{formatPaise(confirmed, locale)}</p>
      </div>}
    <p className="text-sm text-inkMuted">{c.notCash}</p>
    <form noValidate autoComplete="off" className="space-y-3" onSubmit={check}>
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        {(["total", "reserve"] as const).map(field => {
          const fieldId = id + "-" + field;
          return <div key={field} className="space-y-1">
            <label htmlFor={fieldId} className="block font-semibold">{c[field]}</label>
            <input id={fieldId} data-testid={field === "total" ? "f01-savings-input" : "f01-reserve-input"}
              className="min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2"
              value={draft[field]} type="text" inputMode="decimal" autoComplete="off" spellCheck={false}
              aria-invalid={bad[field] || undefined} onChange={event => edit(field, event.currentTarget.value)} />
          </div>;
        })}
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="submit" data-testid="f01-budget-review" className="min-h-[48px] rounded-xl bg-primary px-4 py-2 font-semibold text-primaryInk">{c.review}</button>
        <button type="button" data-testid="f01-budget-clear" className="min-h-[48px] rounded-xl border border-borderStrong px-4 py-2 font-semibold"
          onClick={() => { if (current(rendered)) clear(); }}>{c.clear}</button>
      </div>
    </form>
    {review && <section data-testid="f01-budget-draft" className="space-y-2 rounded-xl border border-borderSubtle p-3">
      <h4 className="font-semibold">{c.draft}</h4>
      <dl>
        <div><dt>{c.total}</dt><dd data-testid="fw-savings" data-amount="true">{formatPaise(review.total, locale)}</dd></div>
        <div><dt>{c.reserve}</dt><dd data-testid="fw-reserve" data-amount="true">{formatPaise(review.reserve, locale)}</dd></div>
      </dl>
      <p data-testid="fw-business-limit" data-amount="true" className="font-bold">{formatPaise(review.cap, locale)}</p>
      <p>{c.notSaved}</p>
      {owner && token
        ? <button type="button" data-testid="f01-budget-save" disabled={notice === "saving"} onClick={save}
          className="min-h-[48px] rounded-xl bg-primary px-4 py-2 font-semibold text-primaryInk disabled:opacity-50">{c.save}</button>
        : <p>{c.noOwner}</p>}
    </section>}
    {notice && <p role="status" data-testid="f01-budget-notice" data-notice={notice}>{c[notice]}</p>}
  </section>;
}
