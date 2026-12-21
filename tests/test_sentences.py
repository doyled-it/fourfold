"""The sentence splitter: deterministic rules shared with the TypeScript port."""

from fourfold.scoring.data import load_data
from fourfold.scoring.sentences import split_passages


def split(text, **over):
    return split_passages(text, load_data().direct.splitter, **over)


def test_splits_on_terminators_followed_by_a_capital():
    assert split(
        "Taxes should all fall. Spending should fall too, surely! Do we all agree? We do agree fully."
    ) == [
        "Taxes should all fall.",
        "Spending should fall too, surely!",
        "Do we all agree?",
        "We do agree fully.",
    ]


def test_drops_fragments_below_the_word_minimum():
    assert split("Chapter One\n\nThe state must wither away over time.") == [
        "The state must wither away over time."
    ]


def test_does_not_split_after_abbreviations_or_initials():
    text = "Mr. Smith met Dr. Jones in St. Louis. J. S. Mill disagreed with them."
    assert split(text) == [
        "Mr. Smith met Dr. Jones in St. Louis.",
        "J. S. Mill disagreed with them.",
    ]


def test_does_not_split_before_a_lowercase_letter_or_inside_numbers():
    assert split(
        "The rate was 3.5 percent, e.g. in 1914. then it fell again slowly."
    ) == ["The rate was 3.5 percent, e.g. in 1914. then it fell again slowly."]


def test_closing_quotes_and_brackets_stay_with_the_sentence():
    text = 'He said "we must resist." Then he left the hall (quietly). Nobody at all followed him.'
    assert split(text) == [
        'He said "we must resist."',
        "Then he left the hall (quietly).",
        "Nobody at all followed him.",
    ]


def test_a_paragraph_break_always_ends_a_sentence_and_whitespace_collapses():
    text = "The party leads the nation\nand its people today\n\nthe people follow with   joy always."
    assert split(text) == [
        "The party leads the nation and its people today",
        "the people follow with joy always.",
    ]


def test_runs_of_terminators():
    assert split("Is it really so?! Yes it is so... Indeed it is true.") == [
        "Is it really so?!",
        "Yes it is so...",
        "Indeed it is true.",
    ]


def test_long_runs_are_cut_at_word_boundaries():
    text = " ".join(["word"] * 400)
    parts = split(text)
    assert all(len(p) <= 600 for p in parts)
    assert " ".join(parts) == text


def test_one_overlong_word_is_kept_whole():
    assert split("x" * 700 + " a b c") == ["x" * 700, "a b c"]


def test_empty_text_gives_no_passages():
    assert split("   \n\n  ") == []


def test_non_ascii_capitals_start_a_sentence():
    assert split("La loi est juste. Élan et courage pour tous.") == [
        "La loi est juste.",
        "Élan et courage pour tous.",
    ]
