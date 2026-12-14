from enum import Enum
from typing import Any

from langchain_chroma import Chroma
from langchain_core.documents import Document
from langchain_core.output_parsers import JsonOutputParser
from langchain_core.prompts import PromptTemplate
from langchain_core.runnables import RunnablePassthrough, RunnableSequence
from langchain_openai import ChatOpenAI, OpenAIEmbeddings

from fourfold.chain.models import PropositionOutput
from fourfold.chain.prompts import PROPOSITION_PROMPT
from fourfold.propositions import ANSWER_MAP, COMPASS_PROPOSITIONS, SAPPLY_PROPOSITIONS
from fourfold.utils.log import create_logger
from fourfold.utils.progress import track

log = create_logger(__name__)


class Algorithm(Enum):
    compass = "compass"
    sapply = "sapply"


class Classifier:
    def __init__(
        self, chroma_location: str, openai_model: str = "gpt-4o-mini", k: int = 20
    ) -> None:
        self.chroma_location = chroma_location
        self.k = k
        self.llm = ChatOpenAI(model=openai_model)
        self.embedding_function = OpenAIEmbeddings(model="text-embedding-3-small")

    def classify(
        self, collection: str, algorithm: Algorithm | str = Algorithm.compass
    ) -> dict[str, Any]:
        """Classify a collection with an LLM.

        Arguments:
            collection: The name of the collection to classify.

        Returns:
            The classification results.
        """
        log.debug(f"Classifying collection: {collection}")
        chain = self._load_chain(collection)
        log.debug("Loaded chain")

        answers = []

        if algorithm == Algorithm.compass:
            propositions = COMPASS_PROPOSITIONS
            desc = "Compass"
        elif algorithm == Algorithm.sapply:
            propositions = SAPPLY_PROPOSITIONS
            desc = "Sapply"
        else:
            raise NotImplementedError(f"Unknown algorithm: {algorithm}")

        for proposition in track(
            propositions, description=f"Evaluating {desc} propositions:"
        ):
            prop = proposition["Proposition"]
            output = chain.invoke(prop)
            answers.append(output)

        if algorithm == Algorithm.compass:
            econ_score, soc_score, prog_score = self._calculate_compass_scores(answers)
        elif algorithm == Algorithm.sapply:
            econ_score, soc_score, prog_score = self._calculate_sapply_scores(answers)
        else:
            raise NotImplementedError(f"Unknown algorithm: {algorithm}")

        return {
            "collection": collection,
            "economic": econ_score,
            "social": soc_score,
            "progressive": prog_score,
            "answers": answers,
        }

    def _load_chain(self, collection: str) -> RunnableSequence:
        """Load a chain from the Chroma DB.

        Arguments:
            collection: The name of the collection to load.

        Returns:
            The chain object.
        """
        prompt = self._load_prompt()
        db = Chroma(
            collection_name=collection,
            persist_directory=str(self.chroma_location),
            embedding_function=self.embedding_function,
        )
        retriever = db.as_retriever(search_type="mmr", search_kwargs={"k": self.k})
        parser = JsonOutputParser(pydantic_object=PropositionOutput)

        chain = (
            {
                "documentation": retriever | self._format_docs,
                "proposition": RunnablePassthrough(),
            }
            | prompt
            | self.llm
            | parser
        )

        return chain

    def _load_prompt(self) -> PromptTemplate:
        """Load the prompt template for the classifier.

        Returns:
            The prompt template.
        """
        prompt = PromptTemplate.from_template(
            template=PROPOSITION_PROMPT,
            partial_variables={
                "format_instructions": JsonOutputParser(
                    pydantic_object=PropositionOutput
                ).get_format_instructions()
            },
        )
        return prompt

    def _format_docs(self, docs: list[Document]) -> str:
        """Format the documentation for the prompt.

        Arguments:
            docs: The documentation to format.

        Returns:
            The formatted documentation.
        """
        return "\n\n".join(doc.page_content for doc in docs)

    def _calculate_sapply_scores(
        self, answers: list[dict[str, Any]]
    ) -> tuple[float, float, float | None]:
        """Calculate the Political Compass score for a proposition output.

        Arguments:
            answers: The answers to the propositions.

        Returns:
            The final economic and social scores (and None progressive score).
        """
        economic_scores = []
        social_scores = []
        prog_scores = []
        econ_total_count = 0
        soc_total_count = 0
        prog_total_count = 0
        for proposition, answer in zip(SAPPLY_PROPOSITIONS, answers):
            econ_numerical = proposition["Economic Numerical"]
            soc_numerical = proposition["Social Numerical"]
            prog_numerical = proposition["Progressive Numerical"]
            answer = answer["answer"].lower()
            answer_score = ANSWER_MAP[answer]
            economic_scores.append(econ_numerical * answer_score)
            social_scores.append(soc_numerical * answer_score)
            prog_scores.append(prog_numerical * answer_score)
            if econ_numerical != 0:
                econ_total_count += 1
            if soc_numerical != 0:
                soc_total_count += 1
            if prog_numerical != 0:
                prog_total_count += 1

        econ_final_score = (
            (sum(economic_scores) / econ_total_count) * 10.0
            if econ_total_count != 0
            else 0.0
        )
        soc_final_score = (
            (sum(social_scores) / soc_total_count) * 10.0 if soc_total_count != 0 else 0.0
        )

        prog_final_score = (
            (sum(prog_scores) / prog_total_count) * 10.0 if prog_total_count != 0 else 0.0
        )

        return econ_final_score, soc_final_score, prog_final_score

    def _calculate_compass_scores(
        self, answers: list[dict[str, Any]]
    ) -> tuple[float, float, float | None]:
        """Calculate the Political Compass score for a proposition output.

        Arguments:
            answers: The answers to the propositions.

        Returns:
            The final economic and social scores (and None progressive score).
        """
        economic_scores = []
        social_scores = []
        econ_total_count = 0
        soc_total_count = 0
        for proposition, answer in zip(COMPASS_PROPOSITIONS, answers):
            econ_numerical = proposition["Economic Numerical"]
            soc_numerical = proposition["Social Numerical"]
            answer = answer["answer"].lower()
            answer_score = ANSWER_MAP[answer]
            economic_scores.append(econ_numerical * answer_score)
            social_scores.append(soc_numerical * answer_score)
            if econ_numerical != 0:
                econ_total_count += 1
            if soc_numerical != 0:
                soc_total_count += 1

        econ_final_score = (
            (sum(economic_scores) / econ_total_count) * 10.0
            if econ_total_count != 0
            else 0.0
        )
        soc_final_score = (
            (sum(social_scores) / soc_total_count) * 10.0 if soc_total_count != 0 else 0.0
        )

        return econ_final_score, soc_final_score, None
