"""Actual read-only CLI boundary; fictional proposal files, no source fetch."""
import importlib.util
import json
import os
import runpy
import sys
from hashlib import sha256
from pathlib import Path
from types import SimpleNamespace

import pytest
from test_reviewed_market_observation import bundle_fixture, row_fixture
from test_reviewed_market_transition import FIRST_DAY, SECOND_DAY, raw
from test_reviewed_market_transition import anchor as market_anchor
from test_reviewed_market_transition import proposal as market_proposal
from test_reviewed_release_transition import DAY, names, notice
from test_reviewed_release_transition import initial as pair_anchor
from test_reviewed_release_transition import propose as pair_proposal

from app.services.knowledge.reviewed_market_transition import MarketTransitionReview
from app.services.knowledge.reviewed_release_transition import TransitionReview

SCRIPT = Path(__file__).resolve().parents[2]/"scripts/review_evidence_release.py"
SPEC = importlib.util.spec_from_file_location("evidence_review_cli", SCRIPT)
cli = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(cli)


def h(data):
    return sha256(data).hexdigest()


def args_for(tmp_path, mode, prior, candidate, day):
    if mode == "market":
        labels = ("market", "continuity")
    else:
        labels = ("catalogue", "desk", "continuity")
    args = [mode]
    paths = {}
    for side, material in (("prior", prior), ("candidate", candidate)):
        for label, data in zip(labels, material):
            ref = f"{side}-{label}"
            path = tmp_path/(ref+".json")
            path.write_bytes(data)
            paths[ref] = path
            args.extend(("--"+ref, str(path)))
    for label, data in zip(labels, prior):
        args.extend(("--approved-prior-"+label, h(data)))
    return args+["--as-of",day.isoformat()],paths


def run(argv, capsys, expected=2):
    code=cli.main(argv)
    capture=capsys.readouterr()
    assert code==expected and capture.err==""
    assert len(capture.out.splitlines())==1
    obj=json.loads(capture.out)
    assert set(obj)=={"verdict","reason",*cli._COUNT_KEYS,*cli._DIGEST_KEYS}
    if expected==2:
        assert obj["verdict"]=="hold" and all(obj[k]==0 for k in cli._COUNT_KEYS)
        assert all(obj[k] is None for k in cli._DIGEST_KEYS)
    else:
        assert obj["verdict"]=="reviewable"
    return obj


def market_args(tmp_path):
    prior=market_anchor()
    data=raw(bundle_fixture(row_fixture()))
    candidate=(data,market_proposal(prior[1],data,FIRST_DAY))
    args,paths=args_for(tmp_path,"market",prior,candidate,FIRST_DAY)
    return args,paths,prior,candidate


def pair_args(tmp_path):
    p=pair_anchor();q=pair_proposal(p,names(),notice())
    args,paths=args_for(tmp_path,"catalogue-desk",p,q,DAY)
    return args,paths,p,q


@pytest.mark.parametrize("argv",[[],["private-path-marker"],["--help"],["market","--unknown","secret-marker"]])
def test_invalid_cli_input_redacted(argv,capsys):
    assert run(argv,capsys)["reason"]=="invalid_arguments"


@pytest.mark.parametrize("edit",["unknown","duplicate","date","invalid_date","pin","capital_pin","missing","extra"])
def test_args_fail_before_any_file_read(tmp_path,capsys,monkeypatch,edit):
    args,paths,_,_=market_args(tmp_path)
    def no_read(*_): raise AssertionError("Files must not be read")
    monkeypatch.setattr(cli,"_read_regular",no_read)
    if edit=="unknown":args[1]="--prior"
    if edit=="duplicate":args[3]=args[1]
    if edit=="date":args[-1]="2031-6-11"
    if edit=="invalid_date":args[-1]="2031-02-30"
    if edit=="pin":args[args.index("--approved-prior-market")+1]="not-a-pin"
    if edit=="capital_pin":args[args.index("--approved-prior-market")+1]="A"*64
    if edit=="missing":args=args[:-2]
    if edit=="extra":args+=["--fixture","true"]
    expected=("invalid_check_date" if edit in {"date","invalid_date"} else
              "missing_prior_pins" if edit in {"pin","capital_pin"} else "invalid_arguments")
    assert run(args,capsys)["reason"]==expected


def test_market_real_strict_rejects_fictional_candidate_and_preserves_bytes(tmp_path,capsys):
    args,paths,_,_=market_args(tmp_path)
    old={k:h(p.read_bytes()) for k,p in paths.items()}
    assert run(args,capsys)["reason"]=="invalid_candidate_market"
    assert old=={k:h(p.read_bytes()) for k,p in paths.items()}


@pytest.mark.parametrize("suffix",["home.arpa","localdomain"])
def test_market_extra_obvious_local_hosts_are_held_by_same_cli_gate(tmp_path,capsys,suffix):
    prior=market_anchor()
    row=row_fixture()
    row["source"]["original_url"]=f"https://fictional-market.{suffix}/synthetic-report.pdf"
    candidate=raw(bundle_fixture(row))
    continuity=market_proposal(prior[1],candidate,FIRST_DAY)
    # Existing production-form market parser does not identify these extra
    # local suffixes. These fictional bytes never cause a URL lookup.
    result=cli._verify_market(prior[0],candidate,prior_continuity=prior[1],
                              candidate_continuity=continuity,approved_prior_market=h(prior[0]),
                              approved_prior_continuity=h(prior[1]),as_of=FIRST_DAY)
    assert result.verdict=="reviewable"
    args,paths=args_for(tmp_path,"market",prior,(candidate,continuity),FIRST_DAY)
    before={k:h(p.read_bytes()) for k,p in paths.items()}
    assert run(args,capsys)["reason"]=="nonproduction_source"
    assert before=={k:h(p.read_bytes()) for k,p in paths.items()}


def test_market_local_origin_in_prior_history_cannot_be_hidden_by_withdrawal(tmp_path,capsys):
    empty=market_anchor()
    row=row_fixture()
    row["source"]["original_url"]="https://fictional-market.home.arpa/synthetic-report.pdf"
    old=raw(bundle_fixture(row))
    prior=(old,market_proposal(empty[1],old,FIRST_DAY))
    day=SECOND_DAY.isoformat()
    withdrawn=raw(bundle_fixture(state="withdrawn",revision="fixture-terminal-release",
                                  as_of=day,published_on=day,reviewed_on=day))
    continuity=market_proposal(prior[1],withdrawn,SECOND_DAY)
    assert cli._verify_market(prior[0],withdrawn,prior_continuity=prior[1],
                              candidate_continuity=continuity,approved_prior_market=h(prior[0]),
                              approved_prior_continuity=h(prior[1]),as_of=SECOND_DAY).verdict=="reviewable"
    args,_=args_for(tmp_path,"market",prior,(withdrawn,continuity),SECOND_DAY)
    assert run(args,capsys)["reason"]=="nonproduction_source"

def test_pair_real_verifier_fictional_hosts_not_production_reviewable(tmp_path,capsys):
    args,paths,p,q=pair_args(tmp_path)
    # Old pure pair verifier intentionally accepts these synthetic records;
    # steward shell cannot interpret placeholder origins as a real release.
    expected=cli._verify_pair(p[0],p[1],q[0],q[1],prior_continuity=p[2],candidate_continuity=q[2],
                              approved_prior_catalogue=h(p[0]),approved_prior_desk=h(p[1]),
                              approved_prior_continuity=h(p[2]),as_of=DAY)
    assert expected.verdict=="reviewable"
    assert run(args,capsys)["reason"]=="nonproduction_source"


@pytest.mark.parametrize("mode",["market","catalogue-desk"])
def test_packaged_empty_is_not_a_new_production_release(tmp_path,capsys,mode):
    if mode=="market":
        p=market_anchor();q=(p[0],market_proposal(p[1],p[0],FIRST_DAY));day=FIRST_DAY
    else:
        p=pair_anchor();q=pair_proposal(p);day=DAY
    args,_=args_for(tmp_path,mode,p,q,day)
    run(args,capsys)


@pytest.mark.parametrize("mode",["market","catalogue-desk"])
def test_fake_forwarding_only_exact_bytes_pins_date_and_bounded_output(tmp_path,capsys,monkeypatch,mode):
    # No fabricated rights or production source: the two real EMPTY assets
    # serve solely as unmistakably harmless bytes for this fake review result.
    if mode=="market":
        p=market_anchor();q=(p[0],p[1]);day=FIRST_DAY
        args,_=args_for(tmp_path,mode,p,q,day)
        def fake(prior,candidate,**kw):
            assert (prior,candidate)==(p[0],q[0])
            assert kw==dict(prior_continuity=p[1],candidate_continuity=q[1],approved_prior_market=h(p[0]),
                            approved_prior_continuity=h(p[1]),as_of=day)
            return MarketTransitionReview("reviewable","continuity_checks_passed",0,h(q[0]),h(q[1]))
        monkeypatch.setattr(cli,"_verify_market",fake)
    else:
        p=pair_anchor();q=p;day=DAY
        args,_=args_for(tmp_path,mode,p,q,day)
        def fake(pc,pd,cc,cd,**kw):
            assert (pc,pd,cc,cd)==(p[0],p[1],q[0],q[1])
            assert kw==dict(prior_continuity=p[2],candidate_continuity=q[2],approved_prior_catalogue=h(p[0]),
                            approved_prior_desk=h(p[1]),approved_prior_continuity=h(p[2]),as_of=day)
            return TransitionReview("reviewable","continuity_checks_passed",0,0,0,h(q[0]),h(q[1]),h(q[2]))
        monkeypatch.setattr(cli,"_verify_pair",fake)
    out=run(args,capsys,0)
    assert out["continuity_sha256"]==h(q[-1])


def test_digest_mismatch_short_circuits_candidate_read(tmp_path,capsys,monkeypatch):
    args,paths,_,_=market_args(tmp_path)
    args[args.index("--approved-prior-market")+1]="0"*64
    old=cli._read_regular
    seen=[]
    def track(path,limit):
        seen.append(path)
        assert "candidate" not in Path(path).name
        return old(path,limit)
    monkeypatch.setattr(cli,"_read_regular",track)
    assert run(args,capsys)["reason"]=="prior_pin_mismatch"
    assert set(seen)=={str(paths["prior-market"]),str(paths["prior-continuity"])}


@pytest.mark.parametrize("kind",["missing","empty","oversize","directory"])
def test_bounded_regular_file_validation(tmp_path,capsys,kind):
    args,paths,_,_=market_args(tmp_path)
    path=paths["candidate-market"]
    if kind=="empty":path.write_bytes(b"")
    elif kind=="oversize":path.write_bytes(b"x"*(cli._LIMIT["market"]+1))
    elif kind=="missing":args[args.index("--candidate-market")+1]=str(tmp_path/"absent-file")
    else:args[args.index("--candidate-market")+1]=str(tmp_path)
    reason={"missing":"input_file_unavailable","empty":"invalid_input_size","oversize":"invalid_input_size",
            "directory":"unsafe_input_path"}[kind]
    assert run(args,capsys)["reason"]==reason


@pytest.mark.parametrize("value",["//fiction.invalid/share/f",r"\\fiction.invalid\share\f","../untrusted-file"])
def test_remote_or_parent_path_held_without_file_io(tmp_path,capsys,monkeypatch,value):
    args,paths,_,_=market_args(tmp_path)
    # Make this unsafe path the first file; never call an operating-system
    # network path. The lexical gate must hold before any lstat/open.
    args[args.index("--prior-continuity")+1]=value
    monkeypatch.setattr(cli,"_regular_chain",lambda *_:pytest.fail("Unsafe path reached filesystem"))
    assert run(args,capsys)["reason"]=="unsafe_input_path"


@pytest.mark.parametrize("value",["C:relative.json",r"C:\temp\foo:alternate",r"\\.\NUL"])
def test_windows_special_path_held_without_file_io(monkeypatch,value):
    if os.name!="nt":pytest.skip("Windows path semantics")
    monkeypatch.setattr(cli,"_regular_chain",lambda *_:pytest.fail("Unsafe path reached filesystem"))
    with pytest.raises(cli._Hold,match="unsafe_input_path"):
        cli._read_regular(value,100)


def test_reparse_ancestor_and_nonregular_final_never_opened(tmp_path,monkeypatch):
    nested=tmp_path/"nested-fixture";nested.mkdir()
    target=nested/"review.json";target.write_bytes(b"{}")
    original=Path.lstat
    def reparse(self,*a,**k):
        s=original(self,*a,**k)
        if self==nested:
            return SimpleNamespace(st_mode=s.st_mode,st_file_attributes=0x400)
        return s
    monkeypatch.setattr(Path,"lstat",reparse)
    monkeypatch.setattr(os,"open",lambda *_:pytest.fail("Reparse path reached open"))
    with pytest.raises(cli._Hold,match="unsafe_input_path"):cli._read_regular(str(target),10)


def test_open_identity_change_holds_without_read(tmp_path,monkeypatch):
    target=tmp_path/"review.json";target.write_bytes(b"{}")
    actual=os.fstat
    def changed(fd):
        s=actual(fd)
        return SimpleNamespace(st_mode=s.st_mode,st_ino=s.st_ino+1,st_dev=s.st_dev,st_size=s.st_size,
                               st_mtime_ns=s.st_mtime_ns,st_ctime_ns=s.st_ctime_ns)
    monkeypatch.setattr(os,"fstat",changed)
    monkeypatch.setattr(os,"read",lambda *_:pytest.fail("Changed identity reached read"))
    with pytest.raises(cli._Hold,match="input_changed"):cli._read_regular(str(target),10)


@pytest.mark.parametrize("method",["handle","path"])
def test_same_method_ctime_drift_is_held(tmp_path,monkeypatch,method):
    target=tmp_path/"review.json";target.write_bytes(b"{}")
    calls=0
    original=os.fstat if method=="handle" else Path.lstat
    def changed(value,*args,**kwargs):
        nonlocal calls
        s=original(value,*args,**kwargs)
        if method=="path" and value!=target:
            return s
        calls+=1
        if calls!=2:
            return s
        fields=("st_mode","st_ino","st_dev","st_size","st_mtime_ns","st_ctime_ns","st_file_attributes")
        out={k:getattr(s,k,0) for k in fields}
        out["st_ctime_ns"]+=1
        return SimpleNamespace(**out)
    if method=="handle":monkeypatch.setattr(os,"fstat",changed)
    else:monkeypatch.setattr(Path,"lstat",changed)
    with pytest.raises(cli._Hold,match="input_changed"):
        cli._read_regular(str(target),10)

@pytest.mark.parametrize("url",["https://fixture.invalid/row","https://example.com/row","https://localhost/row",
                                "https://127.0.0.1/row","https://[::1]/row","https://foo.localdomain/row"])
def test_reserved_host_syntax_held_without_network(url):
    assert cli._public_host(url) is False


def test_unknown_validator_reason_or_forged_digest_does_not_leak(tmp_path,capsys,monkeypatch):
    args,_,_,_=market_args(tmp_path)
    monkeypatch.setattr(cli,"_verify_market",lambda *a,**k:MarketTransitionReview("hold","private_fiction_marker"))
    assert run(args,capsys)["reason"]=="validator_result_invalid"
    monkeypatch.setattr(cli,"_verify_market",lambda *a,**k:MarketTransitionReview("reviewable","continuity_checks_passed",1,"0"*64,"1"*64))
    assert run(args,capsys)["reason"]=="validator_result_invalid"


def test_actual_script_entry_redacts_invalid_path(capsys,monkeypatch):
    monkeypatch.setattr(sys,"argv",[str(SCRIPT),"untrusted-input-with-private-marker"])
    with pytest.raises(SystemExit) as exc:
        runpy.run_path(str(SCRIPT),run_name="__main__")
    assert exc.value.code==2
    c=capsys.readouterr()
    assert c.err=="" and "private-marker" not in c.out
    assert json.loads(c.out)["reason"]=="invalid_arguments"
