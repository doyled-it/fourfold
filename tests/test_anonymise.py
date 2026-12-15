from fourfold.scoring.anonymise import anonymise


def test_hidden_names_are_replaced_case_insensitively_longest_first():
    text = "Karl Marx wrote this. karl marx said so. MARX agreed."
    out = anonymise(text, hide=["Marx", "Karl Marx"])
    assert out == "[the author] wrote this. [the author] said so. [the author] agreed."


def test_no_hide_leaves_ordinary_text_alone():
    text = "Markets are good.\n\nStates are bad."
    assert anonymise(text) == text


def test_headings_with_a_hidden_name_are_dropped():
    text = "# The State and Revolution\n\nBody text.\n\n## Chapter by Lenin\n\nMore."
    out = anonymise(text, hide=["Lenin", "The State and Revolution"])
    assert "#" not in out
    assert "Body text." in out and "More." in out


def test_title_block_headings_at_the_top_are_dropped_but_later_headings_stay():
    lines = ["# A Plain Title", "", "## Subtitle", ""]
    lines += [f"Paragraph {i}." for i in range(8)]
    lines += ["", "## A Later Section", "", "End."]
    out = anonymise("\n".join(lines))
    assert "A Plain Title" not in out and "Subtitle" not in out
    assert "## A Later Section" in out


def test_by_line_at_the_top_is_dropped_but_by_in_prose_stays():
    text = "The Law\n\nby Frederic Bastiat\n\nLaw is organized justice.\nWritten by hand is slow; by Friday we ship."
    out = anonymise(text, hide=["Bastiat"])
    assert "by Frederic" not in out
    assert "Law is organized justice." in out
    assert "by Friday we ship" in out


def test_source_and_publication_metadata_lines_are_dropped():
    text = "\n".join(
        [
            "Written: 1917",
            "Source: Collected Works, Volume 25",
            "First published in 1918 by Progress",
            "Translated: Someone",
            "Transcription/Markup: A. Person",
            "Proofread: B. Person",
            "Copyright: none",
            "Copyleft: Marxists Internet Archive",
            "Public domain",
            "",
            "The real argument starts here.",
            "Source of all power is the people.",
            "Written laws are fine.",
        ]
    )
    out = anonymise(text)
    for gone in (
        "1917",
        "Collected Works",
        "Progress",
        "Someone",
        "A. Person",
        "B. Person",
    ):
        assert gone not in out
    assert "Copyleft" not in out and "Public domain" not in out
    assert "The real argument starts here." in out
    assert "Source of all power is the people." in out
    assert "Written laws are fine." in out


def test_blank_runs_collapse_and_text_is_stripped():
    out = anonymise("\n\n\nA.\n\n\n\n\nB.\n\n\n")
    assert out == "A.\n\nB."


def test_a_name_with_regex_characters_is_matched_literally():
    assert anonymise("J. V. Stalin spoke (Stalin).", hide=["J. V. Stalin", "Stalin"]) == (
        "[the author] spoke ([the author])."
    )


def test_body_lines_that_merely_begin_with_a_metadata_word_are_kept():
    text = "\n".join(
        [
            "Public domain works belong to everyone, the author argues.",
            "Translated ideas rarely survive the crossing intact.",
            "First published critiques of the plan were harsh.",
            "Proofread copy is rarely perfect.",
            "Markup of prices is how merchants live.",
        ]
    )
    assert anonymise(text) == text


def test_metadata_word_alone_or_with_a_colon_or_year_is_still_dropped():
    text = "Public domain\nCopyleft.\nTranscription/Markup: A. Person\nFirst published 1902\nReal text."
    assert anonymise(text) == "Real text."


def test_multi_word_names_match_across_line_breaks_and_extra_spaces():
    text = "Karl\nMarx wrote. Then karl   marx spoke.\nKarl \n Marx again."
    out = anonymise(text, hide=["Karl Marx"])
    assert out == "[the author] wrote. Then [the author] spoke.\n[the author] again."
