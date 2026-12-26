"""Fictional public label grants and controlled dates; no founder, real locations, HTTP or database."""
import json
from copy import deepcopy
from dataclasses import FrozenInstanceError, asdict
from datetime import date, datetime
from functools import partial

import pytest

from app.services.knowledge import reviewed_work_catalogue as catalogue

D = date.fromisoformat
DAY = D("2026-02-15")
AREA = catalogue.AreaKey("fiction-state", "fiction-body")
ACTIVE = {"effective":"2026-01-01","expires":"2026-04-30","verified":"2026-02-01","review_by":"2026-03-31"}
A_SCOPE = {"purpose":"civil_work_area_names","place_role":"work","state_key":AREA.state_key,"civil_area_key":AREA.civil_area_key}
B_SCOPE = {"purpose":"activity_vocabulary_only","activity_key":"repair-bags"}
TOKENS = ("en","te","hi")
LABS = (
    ("Fictional State", "District Workspace", "Repair bags"),
    ("ఊహా రాష్ట్రం", "స్థానిక పరిధి", "సంచులు బాగుచేయడం"),
    ("काल्पनिक राज्य", "स्थानीय क्षेत्र", "थैले ठीक करना"),
)


def fixture():
    out = {"format":"reviewed_work_catalogue_v1","revision":"trial-r1","status":"reviewed",
           "as_of":"2026-02-08","valid_through":"2026-04-30","documents":[],"entries":[]}
    for sector,scope in (("civil", A_SCOPE),("activity", B_SCOPE)):
        doc = "example-" + sector
        out["documents"].append(dict(id=doc,authority="Fictional Public Committee",original_url="https://example.invalid/notices/"+sector,
             locator="Section 2",published="2025-12-01",status="reviewed",scope=dict(scope),
             reuse="display_public_catalogue_names_only",languages=list(TOKENS),**ACTIVE))
        trans = {}
        for language,(state,area,act) in zip(TOKENS,LABS):
            labels = {"state_label":state,"area_label":area} if sector=="civil" else {"activity_label":act}
            trans[language] = dict(review="reviewed_for_public_display",document_id=doc,verified="2026-02-04",
                                    review_by="2026-03-15",**labels)
        out["entries"].append(dict(scope=dict(scope),document_id=doc,status="reviewed",public_name_class="public_catalogue_label",
                                   translations=trans,**ACTIVE))
    return out


def decode(obj):
    return catalogue._decode(json.dumps(obj,ensure_ascii=False,sort_keys=True).encode())


def held(result, status):
    assert result.status == status and result.areas == () and result.activities == ()


def test_shipped_fixed_asset_is_empty_and_never_guesses():
    cat = catalogue.load_catalogue()
    for lang in TOKENS:
        opts = cat.options(DAY,lang);held(opts,"empty")
        assert opts.as_of == DAY and opts.locale == lang and opts.release_revision.startswith("initial-empty-v1:")
        assert cat.select(opts.release_revision,AREA,"repair-bags",as_of=DAY,locale=lang) is None
    held(cat.options("2026-02-15","en"),"invalid")
    held(cat.options(datetime(2026,2,15),"en"),"invalid")
    held(cat.options(DAY,"ta"),"invalid")


@pytest.mark.parametrize("language,labels",zip(TOKENS,LABS))
def test_localized_options_have_only_reviewed_names_and_exact_selection(language, labels):
    c=decode(fixture());opts=c.options(DAY,language)
    assert opts.status=="ready" and len(opts.areas)==len(opts.activities)==1
    place,act=opts.areas[0],opts.activities[0]
    assert (place.state_label,place.civil_area_label,act.label)==labels
    assert place.key==AREA and act.key=="repair-bags"
    pick=partial(c.select,as_of=DAY,locale=language)
    selection=pick(opts.release_revision,AREA,"repair-bags")
    assert selection.area==place and selection.activity==act
    assert set(asdict(selection))=={"release_revision","as_of","locale","area","activity"}
    assert "example.invalid" not in repr(opts) and "reviewed_by" not in repr(opts)
    assert pick("trial-r1",AREA,"repair-bags") is None
    assert pick(opts.release_revision,catalogue.AreaKey("other-state",AREA.civil_area_key),"repair-bags") is None
    assert pick(opts.release_revision,AREA,"Repair bags") is None
    with pytest.raises(FrozenInstanceError): selection.area.state_label="Different"


def test_release_and_each_source_rights_at_exact_day_without_last_good():
    obj=fixture();c=decode(obj)
    held(c.options(D("2026-02-07"),"en"),"not_effective")
    assert c.options(D("2026-03-15"),"hi").status=="ready"
    held(c.options(D("2026-03-16"),"hi"),"expired")
    obj["documents"][0]["expires"]="2026-02-16"
    c=decode(obj);assert c.options(D("2026-02-16"),"en").status=="ready"
    held(c.options(D("2026-02-17"),"en"),"expired") # other activity also withheld
    assert c.select(c.options(DAY,"en").release_revision,AREA,"repair-bags",as_of=D("2026-02-17"),locale="en") is None
    alternatives=fixture();alternatives["entries"][1]["translations"]["hi"]["activity_label"]="झोले ठीक करना"
    a=decode(alternatives); assert c.options(DAY,"hi").release_revision!=a.options(DAY,"hi").release_revision
    assert a.select(c.options(DAY,"hi").release_revision,AREA,"repair-bags",as_of=DAY,locale="hi") is None


def duplicate(obj,i,fresh_key):
    doc=deepcopy(obj["documents"][i]);row=deepcopy(obj["entries"][i]);doc["id"]+="-second"
    row["document_id"]=doc["id"]
    for t in row["translations"].values(): t["document_id"]=doc["id"]
    if fresh_key:
        fld="activity_key" if i==1 else "civil_area_key"
        row["scope"][fld]+="-second";doc["scope"][fld]=row["scope"][fld]
    obj["documents"].append(doc);obj["entries"].append(row)


@pytest.mark.parametrize("variant",["wrong-role","sell","area-grant","activity-as-place","wrong-reuse","revoked-doc","withdrawn-row",
    "missing-hi","unreviewed-te","no-translation-rights","translation-wrong-source","future-verification",
    "translation-before-publication","free-phone","contact-prose","email","private-class","personal-note","arbitrary-place-url","reversed-dates",
    "same-key","ambiguous-area-label","ambiguous-activity-label","same-state-different-spelling","extra-grant","duplicate-doc","private-meta"])
def test_one_bad_record_withholds_entire_snapshot(variant):
    obj=fixture();doc=obj["documents"][0];row=obj["entries"][0];te=row["translations"]["te"]
    if variant in ("wrong-role","sell"):doc["scope"]["place_role"]="production" if variant=="wrong-role" else "sell"
    elif variant=="area-grant":doc["scope"]["civil_area_key"]="other-area"
    elif variant=="activity-as-place":obj["documents"][1]["scope"]["place_role"]="work"
    elif variant=="wrong-reuse":doc["reuse"]="read_only_no_republication"
    elif variant=="revoked-doc":doc["status"]="withdrawn"
    elif variant=="withdrawn-row":row["status"]="withdrawn"
    elif variant=="missing-hi":del row["translations"]["hi"]
    elif variant=="unreviewed-te":te["review"]="translated"
    elif variant=="no-translation-rights":doc["languages"]=["en","hi"]
    elif variant=="translation-wrong-source":te["document_id"]="other"
    elif variant=="future-verification":te["verified"]="2026-02-09"
    elif variant=="translation-before-publication":te["verified"]="2025-10-01"
    elif variant=="free-phone":te["area_label"]="నా నంబర్ 9876543210"
    elif variant=="contact-prose":row["translations"]["hi"]["area_label"]="मेरा नाम मोहन है"
    elif variant=="email":row["translations"]["en"]["area_label"]="me@example.invalid"
    elif variant=="private-class":row["public_name_class"]="founder_private"
    elif variant=="personal-note":row["private_note"]="extra"
    elif variant=="arbitrary-place-url":row["scope"]["civil_area_key"]="https://example.invalid"
    elif variant=="reversed-dates":doc["expires"]="2025-01-01"
    elif variant=="same-key":duplicate(obj,0,False)
    elif variant=="ambiguous-area-label":duplicate(obj,0,True)
    elif variant=="ambiguous-activity-label":duplicate(obj,1,True)
    elif variant=="same-state-different-spelling":duplicate(obj,0,True);obj["entries"][2]["translations"]["en"]["state_label"]="Fictional Alternate State"
    elif variant=="extra-grant":obj["documents"].append(dict(doc,id="unused"))
    elif variant=="duplicate-doc":obj["documents"].append(deepcopy(doc))
    elif variant=="private-meta":doc["original_url"]="https://example.invalid/doc?contact=private"
    opt=decode(obj).options(DAY,"en");held(opt,"invalid");assert opt.release_revision is None


def test_malformed_duplicate_json_or_missing_asset_never_restores_previous(monkeypatch):
    assert decode(fixture()).options(DAY,"te").status=="ready"
    for raw in (b'{"revision":"a","revision":"b"}',b"{}",b"null",b"garbage",b"x"*1048577):
        held(catalogue._decode(raw).options(DAY,"te"),"invalid")
    def missing(_):raise FileNotFoundError()
    monkeypatch.setattr(catalogue.resources,"files",missing)
    held(catalogue.load_catalogue().options(DAY,"en"),"invalid")


def test_activity_vocab_independent_of_area_and_neither_is_default():
    subset=fixture();subset["documents"]=subset["documents"][1:];subset["entries"]=subset["entries"][1:]
    c=decode(subset);q=c.options(DAY,"hi");assert q.areas==() and len(q.activities)==1
    assert c.select(q.release_revision,AREA,"repair-bags",as_of=DAY,locale="hi") is None
