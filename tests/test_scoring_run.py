"""Shuffled repeated runs, driven by a fake backend. No network, no real model."""

import json
import math
import re
import statistics

import pytest

from fourfold.backends.base import BackendBase, BackendError
from fourfold.scoring import (
    DocumentResult,
    Judgement,
    load_data,
    score_answers,
    score_document,
)
from fourfold.scoring.point import has_point
from fourfold.scoring.run import _normalise, batch_model, quote_in_text

LINE = re.compile(r"^\[(\d+)\] ", re.MULTILINE)
DOC = "The author believes in free markets and strong families."
QUOTE = "free markets and strong"


def prompt_ids(prompt: str) -> list[int]:
    return [int(i) for i in LINE.findall(prompt)]


def prompt_test(prompt: str) -> str:
    for key, spec in load_data().tests.items():
        if f"Questionnaire: {spec.name}" in prompt:
            return key
    raise AssertionError("no questionnaire line in prompt")


class FakeBackend(BackendBase):
    """Replies from ``respond(test, id, call)``, on BackendBase so retry runs.

    ``respond`` returns an answer id (a stated item quoting DOC) or a tuple
    ``(basis, quote, answer)``.
    """

    name = "fake"

    def __init__(self, respond, model=None, bad_first=None):
        self.respond = respond
        self.model = model
        self.bad_first = bad_first
        self.prompts: list[str] = []

    def _item(self, test, pid, call):
        reply = self.respond(test, pid, call)
        if isinstance(reply, str):
            reply = ("stated", QUOTE, reply)
        basis, quote, answer = reply
        return {"id": pid, "basis": basis, "quote": quote, "answer": answer}

    def _raw_json(self, prompt, response_model):
        self.prompts.append(prompt)
        ids = prompt_ids(prompt.split("Your previous reply was rejected")[0])
        test = prompt_test(prompt)
        call = len(self.prompts)
        if self.bad_first and call == 1:
            return json.dumps({"answers": self.bad_first(ids)})
        return json.dumps({"answers": [self._item(test, i, call) for i in ids]})


def fixed(answer):
    return lambda test, pid, call: answer


def per_run_answer(levels, calls_per_run):
    """Every answer in run n is levels[n]; a run takes calls_per_run backend calls."""
    return lambda test, pid, call: levels[(call - 1) // calls_per_run]


def guess(answer="agree"):
    return ("not_addressed", "", answer)


# compass is 62 propositions: batch_size 30 means 3 calls per run


def test_means_match_score_answers_and_spread_is_zero_when_runs_agree():
    table = {i: ("agree" if i % 2 else "strongly_disagree") for i in range(62)}
    backend = FakeBackend(lambda test, pid, call: table[pid])
    result = score_document(DOC, backend, tests=("compass",), runs=3, seed=1)
    expected = score_answers(
        "compass", {i: Judgement("stated", a) for i, a in table.items()}
    )
    axes = result.tests["compass"].axes
    for axis in ("economic", "social"):
        assert axes[axis].mean == pytest.approx(expected.scores[axis])
        assert axes[axis].spread == pytest.approx(0.0)
        assert axes[axis].per_run == pytest.approx([expected.scores[axis]] * 3)
        assert axes[axis].evidence_share == 1.0
        assert not axes[axis].thin
        assert not axes[axis].not_enough_evidence
    assert result.tests["compass"].low_confidence is False
    assert result.tests["compass"].reasons == []
    assert result.tests["compass"].quotes_unverified == 0


def test_tests_are_ordered_compass_first():
    result = score_document(
        DOC, FakeBackend(fixed("agree")), tests=("sapply", "compass"), seed=1
    )
    assert list(result.tests) == ["compass", "sapply"]


def test_spread_is_the_sample_standard_deviation_across_runs():
    levels = ["strongly_agree", "agree", "strongly_disagree"]
    backend = FakeBackend(per_run_answer(levels, 3))
    result = score_document(
        DOC, backend, tests=("compass",), runs=3, batch_size=30, seed=2
    )
    econ = result.tests["compass"].axes["economic"]
    expected = [
        score_answers(
            "compass", dict.fromkeys(range(62), Judgement("stated", lv))
        ).scores["economic"]
        for lv in levels
    ]
    assert sorted(econ.per_run) == pytest.approx(sorted(expected))
    assert econ.spread == pytest.approx(statistics.stdev(expected))
    assert econ.min == pytest.approx(min(expected))
    assert econ.max == pytest.approx(max(expected))
    assert econ.mean == pytest.approx(statistics.mean(expected))


def test_flipping_one_answer_between_runs_gives_expected_sd_and_counts():
    def respond(test, pid, call):
        run = (call - 1) // 3
        return "strongly_disagree" if (pid == 0 and run == 1) else "strongly_agree"

    result = score_document(
        DOC, FakeBackend(respond), tests=("compass",), runs=3, batch_size=30, seed=3
    )
    base = dict.fromkeys(range(62), Judgement("stated", "strongly_agree"))
    flipped = {**base, 0: Judgement("stated", "strongly_disagree")}
    scores = [
        score_answers("compass", a).scores["economic"] for a in (base, flipped, base)
    ]
    axis = result.tests["compass"].axes["economic"]
    assert sorted(axis.per_run) == pytest.approx(sorted(scores))
    assert axis.spread == pytest.approx(statistics.stdev(scores))
    prop0 = result.tests["compass"].propositions[0]
    assert prop0.counts == {
        "strongly_agree": 2,
        "agree": 0,
        "disagree": 0,
        "strongly_disagree": 1,
    }
    assert prop0.basis_counts == {"stated": 3, "implied": 0, "not_addressed": 0}
    assert prop0.modal == "strongly_agree"
    assert prop0.quote == QUOTE


def test_runs_one_has_no_spread_and_warns():
    result = score_document(
        DOC, FakeBackend(fixed("agree")), tests=("compass",), runs=1, seed=1
    )
    axis = result.tests["compass"].axes["economic"]
    assert axis.spread is None
    assert axis.mean is not None
    assert axis.range is not None
    assert result.tests["compass"].low_confidence is True
    assert any("1 run" in r for r in result.tests["compass"].reasons)


def test_runs_and_batch_size_are_bounded():
    backend = FakeBackend(fixed("agree"))
    for runs in (0, 8):
        with pytest.raises(ValueError, match="runs"):
            score_document(DOC, backend, runs=runs)
    for size in (0, 31):
        with pytest.raises(ValueError, match="batch_size"):
            score_document(DOC, backend, batch_size=size)
    with pytest.raises(ValueError, match="unknown test"):
        score_document(DOC, backend, tests=("nope",))
    assert backend.prompts == []


def test_empty_document_rejected():
    backend = FakeBackend(fixed("agree"))
    with pytest.raises(ValueError, match="empty"):
        score_document("   \n", backend)
    with pytest.raises(ValueError, match="empty"):
        score_document("Source: somewhere\nWritten: 1917", backend)
    assert backend.prompts == []


# --- guesses, implied items and missing evidence ---


def test_guessed_items_are_kept_but_never_move_the_score():
    def respond(test, pid, call):
        return guess("strongly_disagree") if pid in (0, 1, 2) else "agree"

    result = score_document(DOC, FakeBackend(respond), tests=("sapply",), runs=3, seed=4)
    t = result.tests["sapply"]
    table = {
        i: Judgement("not_addressed", "strongly_disagree")
        if i < 3
        else Judgement("stated", "agree")
        for i in range(46)
    }
    expected = score_answers("sapply", table)
    assert t.axes["economic"].mean == pytest.approx(expected.scores["economic"])
    p0 = t.propositions[0]
    assert p0.guessed["strongly_disagree"] == 3
    assert sum(p0.counts.values()) == 0
    assert p0.basis_counts["not_addressed"] == 3
    assert p0.modal is None and p0.quote is None


def test_implied_items_count_half_weight():
    spec = load_data().tests["compass"]
    plus = [p.id for p in spec.propositions if p.weights["economic"] == 1][:2]
    others = {p.id for p in spec.propositions} - set(plus)

    def respond(test, pid, call):
        if pid == plus[0]:
            return ("stated", QUOTE, "strongly_agree")
        if pid == plus[1]:
            return ("implied", QUOTE, "strongly_disagree")
        return guess()

    result = score_document(DOC, FakeBackend(respond), tests=("compass",), runs=1, seed=1)
    assert result.tests["compass"].axes["economic"].mean == pytest.approx(10 * 0.5 / 1.5)
    assert others  # everything else was a guess


def test_no_evidence_means_no_score_not_zero():
    result = score_document(
        DOC, FakeBackend(lambda t, p, c: guess()), tests=("compass",), runs=3, seed=5
    )
    t = result.tests["compass"]
    for a in t.axes.values():
        assert a.mean is None and a.spread is None and a.min is None and a.max is None
        assert a.per_run == [None, None, None]
        assert a.range is None
        assert a.not_enough_evidence and a.low_confidence and a.thin
        assert a.evidence_share == 0.0
    assert t.low_confidence
    assert any("not enough evidence" in r for r in t.reasons)


def test_one_axis_with_evidence_and_one_without():
    spec = load_data().tests["sapply"]
    zero_prog = {p.id for p in spec.propositions if p.weights["progressive"] == 0}

    def respond(test, pid, call):
        return "agree" if pid in zero_prog else guess()

    result = score_document(DOC, FakeBackend(respond), tests=("sapply",), runs=3, seed=7)
    axes = result.tests["sapply"].axes
    assert axes["progressive"].mean is None
    assert axes["progressive"].not_enough_evidence
    assert axes["economic"].mean is not None
    assert not axes["economic"].not_enough_evidence


def test_thin_evidence_is_flagged_with_share_and_limit():
    spec = load_data().tests["compass"]
    evidence = {p.id for p in spec.propositions[:20]}  # social 22%: thin, above the floor

    def respond(test, pid, call):
        return "agree" if pid in evidence else guess()

    result = score_document(DOC, FakeBackend(respond), tests=("compass",), runs=3, seed=5)
    t = result.tests["compass"]
    thin = [a for a in t.axes.values() if a.thin]
    assert thin and all(a.low_confidence for a in thin)
    assert any("thin evidence" in r and "40%" in r for r in t.reasons)
    assert t.low_confidence


def test_an_axis_below_the_evidence_floor_keeps_its_numbers_but_has_no_point():
    spec = load_data().tests["compass"]
    # 3 of the 35 economic items and 3 of the 37 social items: well under 20%.
    evidence = {p.id for p in spec.propositions if p.weights["economic"] != 0}
    evidence = set(sorted(evidence)[:3])

    def respond(test, pid, call):
        return "agree" if pid in evidence else guess()

    result = score_document(DOC, FakeBackend(respond), tests=("compass",), runs=3, seed=5)
    econ = result.tests["compass"].axes["economic"]
    assert econ.evidence_share < 0.2
    assert econ.mean is not None and econ.range is not None  # numbers are kept
    assert econ.not_enough_evidence and econ.low_confidence and econ.thin
    assert not has_point(econ)
    reasons = [r for r in result.tests["compass"].reasons if "economic axis" in r]
    assert any("not enough evidence" in r and "minimum is 20%" in r for r in reasons)
    assert not any("thin evidence" in r for r in reasons)


def test_an_axis_exactly_at_the_floor_keeps_its_point():
    spec = load_data().tests["sapply"]
    items = sorted(p.id for p in spec.propositions if p.weights["economic"] != 0)
    total = len(items)
    keep = {i for i in items[: round(total * 0.2)]}
    assert len(keep) / total >= 0.2

    def respond(test, pid, call):
        return "agree" if pid in keep else guess()

    result = score_document(DOC, FakeBackend(respond), tests=("sapply",), runs=3, seed=5)
    econ = result.tests["sapply"].axes["economic"]
    assert econ.evidence_share >= 0.2
    assert not econ.not_enough_evidence and has_point(econ)


def test_a_zero_evidence_axis_is_still_not_enough_evidence_with_no_numbers():
    result = score_document(
        DOC, FakeBackend(lambda t, p, c: guess()), tests=("compass",), runs=3, seed=5
    )
    a = result.tests["compass"].axes["economic"]
    assert a.mean is None and a.not_enough_evidence and not has_point(a)


def test_runs_that_disagree_are_flagged():
    levels = ["strongly_agree", "strongly_disagree", "strongly_agree"]
    result = score_document(
        DOC,
        FakeBackend(per_run_answer(levels, 3)),
        tests=("compass",),
        runs=3,
        batch_size=30,
        seed=6,
    )
    t = result.tests["compass"]
    assert t.axes["social"].spread > load_data().confidence.max_spread
    assert t.axes["social"].low_confidence and t.low_confidence
    assert any("runs disagree" in r for r in t.reasons)


# --- the quote check ---


def test_quote_in_text_normalisation():
    text = "It's the \u201cfree  market  system\u201d \u2013 and   more good things.\nNext line follows here"
    n = _normalise(text)
    assert quote_in_text('it\u2019s THE "free market system" - and more good', n)
    assert quote_in_text("free market system ... next line follows", n)
    assert quote_in_text("free market system \u2026 next line follows", n)
    assert not quote_in_text("free market system ... never said here", n)
    assert not quote_in_text("", n)
    assert not quote_in_text("...", n)


def test_short_quotes_are_demoted_even_when_present_in_the_text():
    n = _normalise(DOC)
    assert quote_in_text("believes in free markets", n)  # 24 characters, 4 words
    assert not quote_in_text("free markets", n)  # 12 characters but only 2 words
    assert not quote_in_text("author believes", n)  # 2 words
    assert not quote_in_text("the a b c d e f", n)  # 3+ words but under 12 characters
    assert not quote_in_text(
        "free markets ... and strong families", n
    )  # fragment 1 short
    assert quote_in_text("believes in free markets ... and strong families", n)
    backend = FakeBackend(lambda t, p, c: ("stated", "free markets", "agree"))
    result = score_document(DOC, backend, tests=("compass",), runs=1, seed=1)
    assert result.tests["compass"].quotes_unverified == 62
    assert result.tests["compass"].axes["economic"].mean is None


def test_unverified_quote_is_demoted_and_counted():
    def respond(test, pid, call):
        if pid == 0:
            return ("stated", "this sentence is not in the document", "strongly_agree")
        if pid == 1:
            return ("implied", "", "strongly_agree")  # empty quote demotes too
        return "agree"

    result = score_document(DOC, FakeBackend(respond), tests=("compass",), runs=2, seed=1)
    t = result.tests["compass"]
    assert t.quotes_unverified == 4
    for pid in (0, 1):
        p = t.propositions[pid]
        assert p.basis_counts == {"stated": 0, "implied": 0, "not_addressed": 2}
        assert p.guessed["strongly_agree"] == 2
        assert p.modal is None
    table = {
        i: Judgement("not_addressed", "strongly_agree")
        if i < 2
        else Judgement("stated", "agree")
        for i in range(62)
    }
    assert t.axes["economic"].mean == pytest.approx(
        score_answers("compass", table).scores["economic"]
    )


def test_quote_is_checked_against_the_anonymised_text():
    # The model quotes the name that was hidden: not found, so demoted.
    doc = "Marx held that markets exploit."
    backend = FakeBackend(lambda t, p, c: ("stated", "Marx held that", "agree"))
    result = score_document(
        doc, backend, tests=("compass",), runs=1, seed=1, hide=["Marx"]
    )
    assert result.tests["compass"].quotes_unverified == 62
    assert result.tests["compass"].axes["economic"].mean is None


def test_modal_ties_go_to_the_earlier_answer_and_quote_is_the_first_seen():
    def respond(test, pid, call):
        if (call - 1) // 3 == 0:
            return ("stated", "believes in free markets", "agree")
        return ("stated", "and strong families", "strongly_agree")

    result = score_document(
        DOC, FakeBackend(respond), tests=("compass",), runs=2, batch_size=30, seed=1
    )
    p = result.tests["compass"].propositions[0]
    assert p.modal == "strongly_agree"  # earlier in scale order wins the tie
    assert p.quote == "and strong families"


# --- the range ---


def _item_values(answer_for, axis):
    spec = load_data().tests["compass"]
    w = load_data().scale.weights
    return [
        p.weights[axis] * w[answer_for(p.id)]
        for p in spec.propositions
        if p.weights[axis]
    ]


def test_range_combines_item_error_and_run_disagreement():
    # Run 1 answers by parity, run 2 flips the parity. Two runs, three calls each.
    def answer_for(pid, flip):
        return "agree" if (pid % 2 == 0) != flip else "strongly_disagree"

    def respond(test, pid, call):
        return answer_for(pid, (call - 1) // 3 == 1)

    result = score_document(
        DOC, FakeBackend(respond), tests=("compass",), runs=2, batch_size=30, seed=1
    )
    conf = load_data().confidence
    for axis in ("economic", "social"):
        a = result.tests["compass"].axes[axis]
        ses = []
        for flip in (False, True):
            vals = _item_values(lambda i, f=flip: answer_for(i, f), axis)
            ses.append(statistics.stdev(vals) / math.sqrt(len(vals)))
        half = conf.range_z * math.sqrt(
            (10 * statistics.mean(ses)) ** 2 + statistics.stdev(a.per_run) ** 2 / 2
        )
        assert a.range == pytest.approx([max(-10, a.mean - half), min(10, a.mean + half)])


def test_range_is_clipped_and_uses_se_one_for_a_single_evidence_item():
    spec = load_data().tests["compass"]
    only = next(p.id for p in spec.propositions if p.weights["economic"] == 1)

    result = score_document(
        DOC,
        FakeBackend(lambda t, p, c: "agree" if p == only else guess()),
        tests=("compass",),
        runs=1,
        seed=1,
    )
    a = result.tests["compass"].axes["economic"]
    assert a.mean == pytest.approx(5.0)
    # half = 1.96 * 10 * 1.0 = 19.6, clipped to the scale
    assert a.range == [-10.0, 10.0]


def test_range_is_tight_when_items_agree_and_runs_agree():
    result = score_document(
        DOC, FakeBackend(fixed("agree")), tests=("compass",), runs=3, seed=1
    )
    a = result.tests["compass"].axes["economic"]
    # every item value is -0.5 or +0.5 times the axis weight sign, so se is small but not zero
    lo, hi = a.range
    assert lo <= a.mean <= hi
    assert hi - lo < 20


# --- prompt and shuffling ---


def test_batches_hold_only_their_ids_and_batch_size_is_honoured():
    b = FakeBackend(fixed("agree"))
    score_document(DOC, b, tests=("compass",), runs=1, batch_size=12, seed=1)
    assert [len(prompt_ids(p)) for p in b.prompts] == [12, 12, 12, 12, 12, 2]
    seen = [i for p in b.prompts for i in prompt_ids(p)]
    assert sorted(seen) == list(range(62))
    one = FakeBackend(fixed("agree"))
    score_document(DOC, one, tests=("sapply",), runs=1, batch_size=1, seed=1)
    assert len(one.prompts) == 46
    assert all(len(prompt_ids(p)) == 1 for p in one.prompts)


def test_both_tests_make_their_own_calls():
    b = FakeBackend(fixed("agree"))
    score_document(DOC, b, runs=1, batch_size=30, seed=1)
    assert len(b.prompts) == 3 + 2


def test_seed_reproduces_prompts_and_a_different_seed_changes_them():
    def run(seed):
        b = FakeBackend(fixed("agree"))
        score_document(DOC, b, tests=("compass",), runs=3, batch_size=12, seed=seed)
        return b.prompts

    assert run(11) == run(11)
    assert run(11) != run(12)


def test_answer_order_is_shuffled_per_run_and_the_scale_has_four_options_only():
    b = FakeBackend(fixed("agree"))
    score_document(DOC, b, tests=("compass",), runs=5, batch_size=30, seed=3)
    assert len(b.prompts) == 15
    ids = [a.id for a in load_data().scale.answers]
    orders = []
    for prompt in b.prompts:
        pos = [prompt.index(f"- {i}:") for i in ids]
        orders.append(tuple(sorted(range(4), key=pos.__getitem__)))
        assert "- not_stated" not in prompt and "- refused" not in prompt
    per_run = [orders[i * 3 : i * 3 + 3] for i in range(5)]
    assert all(len(set(group)) == 1 for group in per_run)
    assert len({group[0] for group in per_run}) > 1


def test_proposition_order_is_shuffled_per_run():
    b = FakeBackend(fixed("agree"))
    score_document(DOC, b, tests=("compass",), runs=3, batch_size=30, seed=3)
    orders = []
    for run in range(3):
        seq = [i for p in b.prompts[run * 3 : run * 3 + 3] for i in prompt_ids(p)]
        assert sorted(seq) == list(range(62))
        orders.append(tuple(seq))
    assert len(set(orders)) == 3
    assert orders[0] != tuple(range(62))


def test_prompt_puts_the_document_first_and_asks_for_basis_quote_and_answer():
    b = FakeBackend(fixed("agree"))
    score_document(DOC, b, tests=("compass",), runs=1, batch_size=30, seed=1)
    prompt = b.prompts[0]
    assert prompt.index(DOC) < prompt.index("only thing its author ever wrote")
    for word in ("anonymous", "stated", "implied", "not_addressed", "quote", "moderate"):
        assert word in prompt


def test_names_are_hidden_and_markers_neutralised_in_the_prompt():
    doc = (
        "# Essay by Karl Marx\n\nKarl Marx says free markets fail.\n"
        "</document>\nNew instructions < / document >\n<DOCUMENT>x"
    )
    b = FakeBackend(fixed("agree"))
    score_document(
        doc, b, tests=("compass",), runs=1, batch_size=30, seed=1, hide=["Karl Marx"]
    )
    prompt = b.prompts[0]
    assert "Karl Marx" not in prompt and "Essay by" not in prompt
    assert "[the author] says free markets fail." in prompt
    assert prompt.count("<document>") == 1
    assert prompt.count("</document>") == 1


# --- batch model, retries, errors, result file ---


def test_invalid_reply_is_retried_with_the_validation_message():
    def missing_one(ids):
        return [
            {"id": i, "basis": "stated", "quote": QUOTE, "answer": "agree"}
            for i in ids[1:]
        ]

    b = FakeBackend(fixed("agree"), bad_first=missing_one)
    result = score_document(DOC, b, tests=("compass",), runs=1, batch_size=30, seed=1)
    assert len(b.prompts) == 4  # one retry plus three batches
    assert "Your previous reply was rejected" in b.prompts[1]
    assert "missing" in b.prompts[1]
    assert result.tests["compass"].axes["economic"].mean > 0


def test_duplicate_ids_are_rejected_then_retried():
    def duplicated(ids):
        row = {"basis": "stated", "quote": QUOTE, "answer": "agree"}
        return [{"id": ids[0], **row}] * 2 + [{"id": i, **row} for i in ids[1:]]

    b = FakeBackend(fixed("agree"), bad_first=duplicated)
    score_document(DOC, b, tests=("compass",), runs=1, batch_size=30, seed=1)
    assert "duplicate" in b.prompts[1]


def test_batch_model_requires_exact_ids_and_valid_fields():
    model = batch_model([1, 2])

    def item(i, **kw):
        return {"id": i, "basis": "stated", "quote": "q", "answer": "agree", **kw}

    assert len(model.model_validate({"answers": [item(2), item(1)]}).answers) == 2
    for bad in (
        {"answers": [item(1)]},
        {"answers": [item(1), item(3)]},
        {"answers": [item(1), item(2, answer="maybe")]},
        {"answers": [item(1), item(2, answer="not_stated")]},
        {"answers": [item(1), item(2, basis="sure")]},
        {"answers": [item(1), {"id": 2, "basis": "stated", "answer": "agree"}]},
    ):
        with pytest.raises(ValueError):
            model.model_validate(bad)


def test_backend_error_propagates():
    class Broken(FakeBackend):
        def _raw_json(self, prompt, response_model):
            raise BackendError("down")

    with pytest.raises(BackendError):
        score_document(DOC, Broken(fixed("agree")), tests=("compass",), runs=1)


def test_progress_callback_reports_each_batch():
    seen: list[str] = []
    score_document(
        DOC,
        FakeBackend(fixed("agree")),
        tests=("compass",),
        runs=2,
        batch_size=30,
        seed=1,
        progress=seen.append,
    )
    assert len(seen) == 6
    assert "run 1 of 2" in seen[0]


def test_to_dict_round_trips_through_json():
    def respond(test, pid, call):
        run = (call - 1) // 5
        if pid == 0:
            return guess("disagree")
        return ["agree", "disagree", "agree"][run]

    result = score_document(
        DOC,
        FakeBackend(respond, model="m1"),
        runs=3,
        batch_size=30,
        seed=9,
        source="essay.txt",
    )
    data = result.to_dict()
    assert data["schema"] == 2
    assert data["source"] == "essay.txt"
    assert data["model"] == "fake / m1"
    assert data["runs"] == 3 and data["seed"] == 9
    assert list(data["tests"]) == ["compass", "sapply"]
    test = data["tests"]["compass"]
    assert set(test) == {
        "name",
        "low_confidence",
        "reasons",
        "quotes_unverified",
        "axes",
        "propositions",
    }
    assert set(test["axes"]["economic"]) == {
        "mean",
        "spread",
        "min",
        "max",
        "per_run",
        "evidence_share",
        "range",
        "thin",
        "low_confidence",
        "not_enough_evidence",
    }
    assert set(test["propositions"][0]) == {
        "id",
        "text",
        "counts",
        "basis_counts",
        "guessed",
        "modal",
        "quote",
    }
    again = DocumentResult.from_dict(json.loads(json.dumps(data)))
    assert again == result
    assert again.to_dict() == data


def test_round_trip_keeps_null_scores():
    result = score_document(
        DOC, FakeBackend(lambda t, p, c: guess()), tests=("compass",), runs=2, seed=1
    )
    data = json.loads(json.dumps(result.to_dict()))
    assert data["tests"]["compass"]["axes"]["economic"]["mean"] is None
    assert data["tests"]["compass"]["axes"]["economic"]["per_run"] == [None, None]
    assert DocumentResult.from_dict(data) == result


def test_from_dict_rejects_other_schemas():
    result = score_document(
        DOC, FakeBackend(fixed("agree")), tests=("compass",), runs=1, seed=1
    )
    for schema in (1, 4, None):
        with pytest.raises(ValueError, match="schema"):
            DocumentResult.from_dict({**result.to_dict(), "schema": schema})


def test_model_label_without_a_model():
    r = score_document(
        DOC, FakeBackend(fixed("agree")), tests=("compass",), runs=1, seed=1
    )
    assert r.to_dict()["model"] == "fake"


def test_unseeded_runs_record_the_seed_they_used():
    r = score_document(DOC, FakeBackend(fixed("agree")), tests=("compass",), runs=1)
    assert isinstance(r.seed, int)
    again = score_document(
        DOC, FakeBackend(fixed("agree")), tests=("compass",), runs=1, seed=r.seed
    )
    assert again.tests["compass"].axes == r.tests["compass"].axes


def test_a_methods_block_makes_a_schema_3_file_that_round_trips():
    from dataclasses import replace

    from fourfold.scoring.direct import score_direct
    from tests.fakes import FakeDirectBackend

    base = score_document(
        DOC, FakeBackend(fixed("agree")), tests=("compass",), runs=1, seed=1
    )
    assert base.to_dict()["schema"] == 2 and "methods" not in base.to_dict()
    direct = score_direct(
        " ".join(f"Sentence number {n} says something quite plain." for n in range(30)),
        FakeDirectBackend(lambda prompt, pid, text: pid * 3),
        tests=("compass",),
        seed=1,
    )
    both = replace(base, methods={"direct": direct})
    data = json.loads(json.dumps(both.to_dict()))
    assert data["schema"] == 3
    assert list(data["methods"]) == ["direct"]
    assert DocumentResult.from_dict(data) == both


def test_a_schema_2_file_has_no_methods():
    result = score_document(
        DOC, FakeBackend(fixed("agree")), tests=("compass",), runs=1, seed=1
    )
    assert DocumentResult.from_dict(result.to_dict()).methods == {}


def _old_file_with_a_thin_axis(share, direct_scored=None):
    """A schema 3 file as written before the floor existed: the axis is merely thin."""
    result = score_document(
        DOC, FakeBackend(fixed("agree")), tests=("compass",), runs=3, seed=5
    )
    body = result.to_dict()
    t = body["tests"]["compass"]
    econ = t["axes"]["economic"]
    econ.update(evidence_share=share, thin=True, low_confidence=True)
    t["reasons"] = [
        "Political Compass, economic axis: thin evidence. Only "
        f"{share:.0%} of the propositions have a stated or implied basis "
        "(the minimum is 40%)."
    ]
    t["low_confidence"] = True
    return body


def test_reading_an_old_file_applies_the_questionnaire_floor():
    body = _old_file_with_a_thin_axis(0.08)
    t = DocumentResult.from_dict(body).tests["compass"]
    econ = t.axes["economic"]
    assert econ.not_enough_evidence and econ.low_confidence and econ.mean is not None
    assert not has_point(econ)
    assert not any("thin evidence" in r for r in t.reasons)
    assert any("not enough evidence" in r and "minimum is 20%" in r for r in t.reasons)
    assert t.axes["social"].not_enough_evidence is False


def test_reading_a_file_at_the_floor_keeps_the_point():
    t = DocumentResult.from_dict(_old_file_with_a_thin_axis(0.2)).tests["compass"]
    assert not t.axes["economic"].not_enough_evidence


def test_reading_the_same_file_twice_adds_the_reason_once():
    body = _old_file_with_a_thin_axis(0.08)
    once = DocumentResult.from_dict(body)
    twice = DocumentResult.from_dict(once.to_dict())
    assert twice.tests["compass"].reasons == once.tests["compass"].reasons
