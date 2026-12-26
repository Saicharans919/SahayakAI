"""A ceiling can prove an excess; it cannot prove venture cash or headroom."""
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.domain import ProfileBasisReference

# Integer paise is an exact wire value interoperable with the first-party JS
# client. This bound is a representation limit, not a business or spending cap.
Paise = Annotated[int, Field(strict=True, ge=0, le=9_007_199_254_740_991)]


class _Closed(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class DecisionContextRequest(_Closed):
    expected_profile_basis: ProfileBasisReference
    proposed_first_lot_upfront_paise: Paise


class DecisionContextPreview(_Closed):
    profile_basis: ProfileBasisReference
    proposed_first_lot_upfront_paise: Paise
    comparison_basis: Literal["owner_business_spending_ceiling_before_expenses_or_allocation"]
    ceiling_relation: Literal["above_owner_ceiling", "not_above_owner_ceiling_only"]
    excess_above_ceiling_paise: Paise | None
    venture_headroom: Literal["unknown_no_venture_attribution"]
    available_cash: Literal["unknown"]
    verified_market_evidence: Literal["none_admitted"]
    next_check: Literal["check_a_smaller_or_no_spend_first_lot", "check_funds_set_aside_for_this_venture"]
    action_authorized: Literal[False]


def project_first_lot(profile: ProfileBasisReference, proposed_paise: int,
                      witnessed_ceiling_inr: Decimal) -> DecisionContextPreview:
    """Both inputs are already validated. No forecast, borrowing or ledger allocation."""
    ceiling_paise = int(witnessed_ceiling_inr.scaleb(2))
    over = proposed_paise > ceiling_paise
    return DecisionContextPreview(
        profile_basis=profile, proposed_first_lot_upfront_paise=proposed_paise,
        comparison_basis="owner_business_spending_ceiling_before_expenses_or_allocation",
        ceiling_relation="above_owner_ceiling" if over else "not_above_owner_ceiling_only",
        excess_above_ceiling_paise=(proposed_paise - ceiling_paise) if over else None,
        venture_headroom="unknown_no_venture_attribution", available_cash="unknown",
        verified_market_evidence="none_admitted",
        next_check="check_a_smaller_or_no_spend_first_lot" if over else "check_funds_set_aside_for_this_venture",
        action_authorized=False,
    )
