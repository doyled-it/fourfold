from pydantic import BaseModel, Field


class PropositionOutput(BaseModel):
    observation: str = Field(
        ...,
        description=(
            "It's always good to think about what you see in the documentation you've "
            "been given."
        ),
    )
    proposition: str = Field(
        ...,
        description=(
            "What is the proposition that you're being asked to evaluate? What is the "
            "claim that you're being asked to consider? Restate it here."
        ),
    )
    meaning: str = Field(
        ...,
        description=(
            "What does it mean to strongly disagree with the proposition? What does it "
            "mean to strongly agree with the proposition? What does it mean to agree? "
            "What does it mean to disagree? Ensure you focused on the proposition "
            "closely."
        ),
    )
    thought: str = Field(
        ...,
        description=(
            "What do you think about the question? How does it relate to the "
            "documentaton? Why would the author agree or disagree with the proposition?"
        ),
    )
    intermediate_answer: str = Field(
        ...,
        description=(
            "Based on the documentation provided and your reasoning above, do you think "
            "the author of this writing would strongly agree, agree, disagree, or "
            "strongly disagree with the proposition? Even if the author's writing "
            "doesn't have anything to do with the proposition, make an educated guess "
            "as to what position the author might take. Your answer should only be one "
            "of: 'Strongly Disagree', 'Disagree', 'Agree', or 'Strongly Agree'."
        ),
    )
    answer: str = Field(
        ...,
        description=(
            "What is your final answer? Does the reasoning from observation and "
            "proposition to meaning and thought to intermediate answer make "
            "sense logically? If so or if not, what is your final answer? Must be one "
            "of: 'Strongly Disagree', 'Disagree', 'Agree', or 'Strongly Agree'."
        ),
    )
    confidence: float = Field(
        ...,
        description=(
            "How confident are you in your answer? This should be a number between 0 "
            "and 1."
        ),
    )
