PROPOSITION_PROMPT: str = """
You are meant to analyze whether or not an author would strongly agree, agree, disagree,
or strongly disagree with a proposition based on solely portions of their writing.
Do you believe this author would agree or disagree with the proposition based solely on
their writing that has been provided below?

Proposition: {proposition}
Author's Writing: {documentation}

{format_instructions}
"""
