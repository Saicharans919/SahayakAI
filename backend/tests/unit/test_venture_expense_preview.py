"""Selected-visit HMAC authoring boundary, no database or key file."""
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from uuid import UUID

import pytest

from app.services.blueprint.venture_attribution import ScopeRef
from app.services.blueprint.venture_expense_preview import ExpenseDraft, ExpensePreviewSigner

O,V,S,W=(UUID(int=i) for i in range(1,5))
NOW=datetime(2032,1,2,tzinfo=UTC)
D=ExpenseDraft(ScopeRef(V,S,1),1,"19.25","Synthetic cloth","Paid manually","Synthetic shop")


def signer():return ExpensePreviewSigner(b"x"*32)


def test_mint_exact_scope_positive_and_expiry():
    s=signer()
    p=s.mint(owner=O,draft=D,now=NOW,selection_expiry=NOW+timedelta(minutes=3))
    assert p and p.expires_at==NOW+timedelta(minutes=3)
    assert len(p.operation_id)==38 and p.operation_id.startswith("vexp1_")
    assert s.verify(owner=O,preview=p)
    assert not s.verify(owner=W,preview=p)
    assert not ExpensePreviewSigner(b"y"*32).verify(owner=O,preview=p)
    assert s.mint(owner=O,draft=D,now=NOW,selection_expiry=NOW) is None
    p2=s.mint(owner=O,draft=D,now=NOW,selection_expiry=NOW+timedelta(minutes=15))
    assert p2.expires_at==NOW+timedelta(minutes=5) and p2.operation_id!=p.operation_id


@pytest.mark.parametrize("d",[
    replace(D,amount="0.00"),replace(D,amount="1"),replace(D,amount="1.250"),
    replace(D,amount="01.00"),replace(D,amount="-1.00"),replace(D,amount="NaN"),
    replace(D,amount="10000000000.00"),replace(D,amount=12.50),
    replace(D,scope=ScopeRef(V,S,2)),replace(D,scope=ScopeRef(V,S,True)),
    replace(D,scope=ScopeRef(UUID(int=0),S,1)),replace(D,revision=True),
    replace(D,revision=0),replace(D,revision=2**53),replace(D,item=""),
    replace(D,item=" leading"),replace(D,item="embedded\nline"),replace(D,item="\ud800"),
    replace(D,note="a"*241),replace(D,counterparty="a"*121),
])
def test_invalid_review_never_mints(d):
    assert signer().mint(owner=O,draft=d,now=NOW,selection_expiry=NOW+timedelta(minutes=5)) is None


def test_every_exact_review_field_bound():
    s=signer();p=s.mint(owner=O,draft=D,now=NOW,selection_expiry=NOW+timedelta(minutes=5))
    for d in (replace(D,scope=ScopeRef(W,S,1)),replace(D,scope=ScopeRef(V,W,1)),
              replace(D,revision=2),replace(D,amount="20.25"),replace(D,item="Other item"),
              replace(D,note=None),replace(D,counterparty="Other shop")):
        assert not s.verify(owner=O,preview=replace(p,draft=d))
    for changed in (replace(p,operation_id="vexp1_"+"a"*32),replace(p,action_id="vexpact1_"+"a"*32),
                    replace(p,expires_at=NOW+timedelta(minutes=8)),replace(p,tag="0"*64)):
        assert not s.verify(owner=O,preview=changed)
    with pytest.raises(ValueError):ExpensePreviewSigner(bytes(32))
    with pytest.raises(ValueError):ExpensePreviewSigner(b"short")

