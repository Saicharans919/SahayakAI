/* Bounded, in-memory next action for an ordinary fictional rehearsal.
 *
 * Create one workflow per session. Scope keys are role-prefixed, opaque
 * handles supplied by the caller, never raw names, free text, locations or
 * personal data. The only required key is offerKey. Use asOf for the current
 * fictional quote-check date. Every evidence envelope
 * must carry the exact current draft receipt:
 *
 * buyer:     {draft,basis:"unchecked_statement",state:"stated"|"unknown",buyerKey?}
 * costs:     {draft,basis:"fictional_rehearsal",state:"incomplete"|"complete",
 *             deliveryKey?,asOf?,validThrough?,rows:["unpriced"|"needs_review"|"selected_fictional_quote",...]}
 * exception: {draft,basis:"fictional_rehearsal",state:"unresolved"|"rehearsed"|"unknown",
 *             fallback?:"no_spend"}
 * cash:      {draft,basis:"fictional_rehearsal",scope:"business_only",
 *             state:"unknown"|"zero"|"positive",paise?}
 *
 * Returned codes are for local UI copy only: no record, market fact, payment,
 * recommendation to borrow, message, eligibility, sale or demand finding.
 */
(function install(root, create) {
  const api = create();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.OpenBusinessNextStep = api;
})(globalThis, function createOpenBusinessNextStep() {
  "use strict";
  const freeze = Object.freeze;
  const scopeKeys = ["offerKey", "buyerKey", "sellingKey", "operatingKey", "deliveryKey", "asOf"];
  const envelopeKeys = ["buyer", "costs", "exception", "cash"];
  const rowStates = ["unpriced", "needs_review", "selected_fictional_quote"];
  const object = x => x !== null && typeof x === "object" && !Array.isArray(x);
  const scopeId = x => typeof x === "string" && /^[a-z][a-z0-9_-]{0,39}$/.test(x);
  const amount = x => Number.isSafeInteger(x) && x >= 0;
  const day = x => typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x) && !x.startsWith("0000")
    && Number.isFinite(Date.parse(x+"T00:00:00Z")) && new Date(x+"T00:00:00Z").toISOString().slice(0,10)===x;
  const maybe = (value, allowed) => allowed.includes(value);
  const plainState = freeze({
    buyer:"unknown", costs:"unknown", exception:"unknown", cash:"unknown",
    externalEvidence:"not_supported_in_demo",
  });
  const scopeFrom = scope => {
    if (!object(scope) || !scopeId(scope.offerKey)) return null;
    const result = {};
    for (const key of scopeKeys) {
      const handle = scope[key];
      if (handle != null && !(key==="asOf"?day(handle):scopeId(handle))) return null;
      result[key] = handle ?? null;
    }
    return freeze(result);
  };

  function create() {
    let active = null;
    function put(scope, changed = []) {
      // The receipt contains no context: identity alone binds later calls.
      const receipt = freeze({kind:"open_business_rehearsal_draft",fictional:true});
      active = {receipt,scope,changed:freeze([...changed])};
      return receipt;
    }
    const current = receipt => active !== null && receipt === active.receipt;
    const response = (action, reason, intents=plainState, extra={}) => freeze({
      action, reason, fictional:true, intentBasis:freeze({...intents}),
      rowIndex:extra.rowIndex??null, reviewFields:freeze([...(extra.reviewFields??[])]),
      requiresSpend:false, contactAuthorized:false, paymentAuthorized:false,
    });
    const pause = reason => response("pause",reason);
    function begin(input) {
      active=null;
      if (!object(input) || input.fictional !== true || input.intent !== "ordinary_planning") return null;
      const scope=scopeFrom(input.scope);
      return scope===null?null:put(scope);
    }
    function correct(input) {
      if (!object(input) || !current(input.draft)) return null;
      const scope=scopeFrom(input.scope);
      if (scope===null) {active=null;return null;}
      const newer=scopeKeys.filter(k=>scope[k]!==active.scope[k]);
      if (!newer.length) return active.receipt;
      const review=scopeKeys.filter(k=>active.changed.includes(k)||newer.includes(k));
      return put(scope,review);
    }
    function acknowledge(input) {
      if (!object(input) || !current(input.draft) || input.reviewed !== true) return null;
      return active.changed.length?put(active.scope):active.receipt;
    }
    function clear() {
      active=null;
      return pause("cleared");
    }

    function recommend(input) {
      if (!object(input)) return pause("scope_missing");
      if (!current(input.draft)) return pause("stale_draft");
      if (input.stop === true) return clear();
      const scope=active.scope;
      for (const key of envelopeKeys) {
        const packet=input[key];
        if (packet==null) continue;
        if (!object(packet) || packet.draft!==active.receipt) return pause("stale_context");
        const recognized=key==="buyer"?"unchecked_statement":"fictional_rehearsal";
        if (packet.basis!==recognized) return pause("unsupported_evidence");
      }

      const buyer=input.buyer??null, costs=input.costs??null, exception=input.exception??null, cash=input.cash??null;
      let buyerBasis="unknown", costBasis="unknown", exceptionBasis="unknown", cashState="unknown", rowIndex=-1;
      if (buyer) {
        if (!maybe(buyer.state,["stated","unknown"])) return pause("invalid_context");
        if (buyer.buyerKey!=null && buyer.buyerKey!==scope.buyerKey) return pause("wrong_buyer_scope");
        if (buyer.state==="stated" && (!scope.buyerKey || buyer.buyerKey!==scope.buyerKey))
          return pause("wrong_buyer_scope");
        if (buyer.state==="stated") buyerBasis="unchecked_statement";
      }
      if (costs) {
        if ((costs.deliveryKey??null)!==scope.deliveryKey) return pause("wrong_quote_scope");
        if ((costs.asOf??null)!==scope.asOf) return pause("wrong_quote_date");
        if (!maybe(costs.state,["incomplete","complete"])||!Array.isArray(costs.rows)||costs.rows.length>50)
          return pause("invalid_context");
        const rows=Array.from(costs.rows);
        if (!rows.every(v=>rowStates.includes(v))) return pause("invalid_context");
        if (costs.state==="complete"&&(!rows.length||rows.some(v=>v!=="selected_fictional_quote")))
          return pause("invalid_context");
        const hasSelection=rows.includes("selected_fictional_quote");
        if (hasSelection && !scope.deliveryKey) return pause("wrong_quote_scope");
        // For an envelope describing selected rows, validThrough is the earliest
        // fictional expiry among those rows. Never reuse it after that date.
        if (hasSelection && (!scope.asOf || !day(costs.validThrough) || costs.validThrough<scope.asOf))
          return pause("stale_quote_terms");
        rowIndex=rows.findIndex(v=>v!=="selected_fictional_quote");
        costBasis="fictional_rehearsal";
      }
      if (exception) {
        if (!maybe(exception.state,["unresolved","rehearsed","unknown"])) return pause("invalid_context");
        if (exception.state!=="unknown") exceptionBasis="fictional_rehearsal";
      }
      if (cash?.scope==="business_only" && amount(cash.paise)) {
        if (cash.state==="zero" && cash.paise===0) cashState="zero";
        else if (cash.state==="positive" && cash.paise>0) cashState="positive";
      }
      const basis={buyer:buyerBasis,costs:costBasis,exception:exceptionBasis,cash:cashState,
        externalEvidence:plainState.externalEvidence};

      if (active.changed.length) return response(
        "review_changed_plan","context_changed",basis,{reviewFields:active.changed});
      if (exception?.state==="unresolved") {
        return exception.fallback==="no_spend"
          ? response("rehearse_small_no_spend","rehearse_exception_only",basis)
          : response("pause","exception_unresolved",basis);
      }
      if (buyerBasis==="unknown") return response("clarify_buyer","buyer_not_yet_stated",basis);
      if (costs?.state==="incomplete" && scope.deliveryKey && rowIndex>=0) {
        return response("verify_one_scoped_local_cost","one_scoped_cost_missing",basis,{rowIndex});
      }
      if (costs?.state==="incomplete") return response(
        "rehearse_small_no_spend","cost_scope_or_rows_missing",basis);
      if (costs?.state==="complete") return response(
        "rehearse_small_no_spend","fictional_estimate_only",basis);
      return response("rehearse_small_no_spend","one_small_trial",basis);
    }

    return freeze({begin,correct,acknowledge,recommend,clear});
  }
  return freeze({create});
});
