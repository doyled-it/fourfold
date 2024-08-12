PROPOSITION_PROMPT = """
You are meant to analyze whether or not an author would strongly agree, agree, disagree,
or strongly disagree with a proposition based on solely portions of their writing.
Do you believe this author would agree or disagree with the proposition based solely on their writing?

Proposition: {proposition}
Documentation: {documentation}

{format_instructions}
"""
