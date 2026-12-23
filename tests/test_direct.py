"""Method 1, direct passage placement."""

import math
import statistics

import pytest

from fourfold.backends.base import BackendError
from fourfold.scoring.data import load_data
from fourfold.scoring.direct import (
    DirectResult,
    aggregate_axis,
    build_direct_prompt,
    score_direct,
    scores_model,
)
from fourfold.scoring.point import has_point
from tests.fakes import FakeDirectBackend

DATA = load_data()
SENTENCES = [f"Sentence number {n} says something quite plain." for n in range(30)]
DOC = " ".join(SENTENCES)


def reply_by_prompt(table):
    return lambda prompt, pid, text: table[prompt]


def test_aggregate_maps_the_mean_to_the_questionnaire_scale():
    a = aggregate_axis([70.0, 80.0, 90.0] * 10, DATA, 1)
    assert a.mean == pytest.approx(6.0)  # (80 - 50) / 5
    assert a.n_scored == 30 and a.n_passages == 30
    assert a.evidence_share == 1.0
    sd = statistics.stdev([70.0, 80.0, 90.0] * 10) / 5
    half = 1.96 * sd / math.sqrt(30)
    assert a.range == pytest.approx([6.0 - half, 6.0 + half])
    assert a.passage_sd == pytest.approx(sd)
    assert (a.spread, a.min, a.max, a.per_run) == (None, a.mean, a.mean, [a.mean])
    assert not a.thin and not a.low_confidence and not a.not_enough_evidence


def test_fewer_passages_than_the_floor_hide_the_axis_but_keep_its_numbers():
    seven = aggregate_axis([60.0] * 7 + [None] * 10, DATA, 1)
    assert seven.n_scored == 7 and seven.mean == pytest.approx(2.0)
    assert seven.not_enough_evidence and seven.low_confidence and seven.thin
    assert seven.range is not None and not has_point(seven)
    eight = aggregate_axis([60.0] * 8 + [None] * 10, DATA, 1)
    assert eight.thin and eight.low_confidence and not eight.not_enough_evidence
    assert has_point(eight)


def test_aggregate_applies_the_sign_and_counts_none_as_not_scored():
    scores = [20.0] * 25 + [None] * 25
    a = aggregate_axis(scores, DATA, -1)
    assert a.mean == pytest.approx(6.0)  # -(20 - 50) / 5
    assert (a.n_scored, a.n_passages, a.evidence_share) == (25, 50, 0.5)
    assert a.range[0] == a.range[1] == pytest.approx(6.0)  # no spread at all


def test_aggregate_flags_thin_and_empty_axes():
    thin = aggregate_axis([60.0] * 12 + [None] * 5, DATA, 1)
    assert thin.thin and thin.low_confidence and not thin.not_enough_evidence
    empty = aggregate_axis([None] * 8, DATA, 1)
    assert empty.mean is None and empty.range is None
    assert empty.not_enough_evidence and empty.low_confidence and empty.n_scored == 0
    assert aggregate_axis([], DATA, 1).evidence_share == 0.0


def test_aggregate_one_scored_passage_has_the_whole_scale_as_range():
    a = aggregate_axis([100.0], DATA, 1)
    assert a.mean == 10.0 and a.range == [-10.0, 10.0] and a.passage_sd is None
    assert aggregate_axis([75.0], DATA, 1).range == [-10.0, 10.0]


def test_range_is_clipped_to_the_scale():
    a = aggregate_axis([100.0, 90.0], DATA, 1)
    assert a.mean == 9.0 and a.range[1] == 10.0


def test_prompt_numbers_the_passages_and_names_the_scale():
    p = DATA.direct.prompts["economic"]
    text = build_direct_prompt(p, [(4, "Cut taxes."), (5, "Fund schools.")])
    assert "[4] Cut taxes.\n[5] Fund schools." in text
    assert p.question in text and '"Extremely left"' in text and "2 passage ids" in text
    assert "null" in text


def test_scores_model_requires_exactly_the_ids_and_bounds():
    model = scores_model([3, 4])
    ok = model.model_validate(
        {"scores": [{"id": 3, "score": 10}, {"id": 4, "score": None}]}
    )
    assert ok.scores[1].score is None
    for bad in (
        {"scores": [{"id": 3, "score": 10}]},
        {
            "scores": [
                {"id": 3, "score": 10},
                {"id": 4, "score": 5},
                {"id": 9, "score": 5},
            ]
        },
        {
            "scores": [
                {"id": 3, "score": 10},
                {"id": 3, "score": 5},
                {"id": 4, "score": 5},
            ]
        },
        {"scores": [{"id": 3, "score": 101}, {"id": 4, "score": 5}]},
    ):
        with pytest.raises(ValueError):
            model.model_validate(bad)


def test_score_direct_scores_each_scale_once_and_maps_to_both_tests():
    backend = FakeDirectBackend(
        reply_by_prompt({"economic": 80, "authority": 70, "cultural": 30})
    )
    result = score_direct(DOC, backend, seed=1)
    assert result.passages == 30
    assert result.calls == 90  # one passage per request: 3 scales x 30
    assert result.batch_size == 1 and result.prompt_version == 1
    compass, sapply = result.tests["compass"], result.tests["sapply"]
    assert compass.axes["economic"].mean == pytest.approx(6.0)
    assert sapply.axes["economic"].mean == pytest.approx(6.0)
    assert compass.axes["social"].mean == pytest.approx(4.0)
    assert sapply.axes["social"].mean == pytest.approx(4.0)
    assert sapply.axes["progressive"].mean == pytest.approx(
        4.0
    )  # conservative 30 -> -(-4)
    assert result.model == "fake / fake-model"


def test_score_direct_only_asks_the_scales_the_tests_need():
    backend = FakeDirectBackend()
    result = score_direct(DOC, backend, tests=("compass",), seed=1)
    assert result.calls == 60  # economic and authority, one passage per request
    assert set(result.tests) == {"compass"}
    assert all("libertarian" in p or "left" in p for p in backend.prompts)


def test_score_direct_flags_a_text_the_model_calls_off_topic():
    backend = FakeDirectBackend(lambda prompt, pid, text: None)
    result = score_direct(DOC, backend, seed=1)
    axis = result.tests["compass"].axes["economic"]
    assert axis.mean is None and axis.not_enough_evidence
    assert result.tests["compass"].low_confidence
    assert any("not enough evidence" in r for r in result.tests["compass"].reasons)
    assert result.samples == []


def test_score_direct_reports_thin_evidence_in_words():
    backend = FakeDirectBackend(lambda prompt, pid, text: 60 if pid < 12 else None)
    result = score_direct(DOC, backend, seed=1)
    reasons = result.tests["compass"].reasons
    assert any(
        "thin evidence" in r
        and "Only 12 of 30 passages (40%)" in r
        and "minimum is 20" in r
        for r in reasons
    )


def test_score_direct_says_how_few_passages_fall_under_the_floor():
    backend = FakeDirectBackend(lambda prompt, pid, text: 60 if pid < 5 else None)
    result = score_direct(DOC, backend, seed=1)
    econ = result.tests["compass"].axes["economic"]
    assert econ.not_enough_evidence and econ.mean is not None
    reasons = result.tests["compass"].reasons
    assert any(
        "not enough evidence" in r
        and "Only 5 of 30 passages" in r
        and "minimum is 8" in r
        for r in reasons
    )


def test_samples_hold_extremes_and_a_seeded_random_few_in_text_order():
    backend = FakeDirectBackend(lambda prompt, pid, text: pid * 3)
    a = score_direct(DOC, backend, tests=("compass",), seed=7)
    b = score_direct(DOC, backend, tests=("compass",), seed=7)
    c = score_direct(DOC, backend, tests=("compass",), seed=8)
    assert a.samples == b.samples and a.samples != c.samples
    econ = [s for s in a.samples if s.prompt == "economic"]
    ids = [s.id for s in econ]
    assert ids == sorted(ids) and len(ids) == 3 + 3 + 10
    assert {0, 1, 2, 27, 28, 29} <= set(ids)
    assert econ[0].text == SENTENCES[0] and econ[0].score == 0


def test_the_document_is_anonymised_before_it_is_split():
    seen = []
    backend = FakeDirectBackend(lambda prompt, pid, text: seen.append(text) or 50)
    score_direct(
        "Karl Marx wrote that the workers must rule the whole state.",
        backend,
        tests=("compass",),
        hide=["Karl Marx"],
        seed=1,
    )
    assert seen and all("Marx" not in t for t in seen)


def test_batch_size_is_checked():
    for bad in (0, 51):
        with pytest.raises(ValueError, match="batch size"):
            score_direct(DOC, FakeDirectBackend(), batch_size=bad)
    with pytest.raises(ValueError, match="unknown test"):
        score_direct(DOC, FakeDirectBackend(), tests=("nope",))
    with pytest.raises(ValueError, match="empty"):
        score_direct("  ", FakeDirectBackend())
    with pytest.raises(ValueError, match="no passages"):
        score_direct("Hi there.", FakeDirectBackend())


def test_a_reply_missing_a_passage_is_retried_then_fails():
    class Short(FakeDirectBackend):
        def _raw_json(self, prompt, response_model):
            return '{"scores": []}'

    with pytest.raises(BackendError):
        score_direct(DOC, Short(), seed=1)


def test_round_trip_through_a_dict():
    backend = FakeDirectBackend(lambda prompt, pid, text: (pid * 7) % 101)
    result = score_direct(DOC, backend, seed=3)
    assert DirectResult.from_dict(result.to_dict()) == result


def test_a_larger_batch_size_sends_fewer_requests():
    result = score_direct(DOC, FakeDirectBackend(), batch_size=25, seed=1)
    assert result.calls == 6  # 3 scales x batches of 25 and 5
    assert result.batch_size == 25


def test_prompt_wording_can_be_replaced_for_robustness_runs():
    import json
    import re

    from fourfold.backends.base import BackendBase
    from fourfold.scoring.data import load_data

    class Recorder(BackendBase):
        name = "fake"
        model = "m"

        def __init__(self):
            self.prompts = []

        def _raw_json(self, prompt, response_model):
            self.prompts.append(prompt)
            ids = re.findall(r"^\[(\d+)\] ", prompt, re.MULTILINE)
            return json.dumps({"scores": [{"id": int(i), "score": 50} for i in ids]})

        def complete_text(self, prompt):
            return ""

    prompts = {
        k: v.model_copy(update={"question": f"REWORDED {k}"})
        for k, v in load_data().direct.prompts.items()
    }
    backend = Recorder()
    score_direct(DOC, backend, tests=("compass",), seed=1, prompts=prompts)
    assert backend.prompts and all("REWORDED" in p for p in backend.prompts)


def test_reading_an_old_direct_block_applies_the_passage_floor():
    backend = FakeDirectBackend(lambda prompt, pid, text: 60 if pid < 12 else None)
    body = score_direct(DOC, backend, seed=1).to_dict()
    econ = body["tests"]["compass"]["axes"]["economic"]
    econ.update(n_scored=3, evidence_share=0.1, thin=True, low_confidence=True)
    body["tests"]["compass"]["reasons"] = [
        "Political Compass, economic axis: thin evidence. Only 3 of 30 passages "
        "(10%) were scored on this axis (the minimum is 20 passages)."
    ]
    t = DirectResult.from_dict(body).tests["compass"]
    assert t.axes["economic"].not_enough_evidence and not has_point(t.axes["economic"])
    assert not any("thin evidence" in r and "economic" in r for r in t.reasons)
    assert any("not enough evidence" in r and "minimum is 8" in r for r in t.reasons)
    assert t.low_confidence
