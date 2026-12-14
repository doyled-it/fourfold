import os
import unittest
from pathlib import Path

from langchain_core.documents import Document
from langchain_core.prompts import PromptTemplate
from langchain_core.runnables import RunnableSequence

from fourfold.chain.classifier import Classifier


class TestClassifier(unittest.TestCase):
    def setUp(self):
        os.environ["OPENAI_API_KEY"] = "test_openai_api_key"
        path = Path(__file__).parent / "test_chroma_location"
        self.classifier = Classifier(chroma_location=path)

    def test_init(self):
        self.assertEqual(
            self.classifier.chroma_location,
            Path(__file__).parent / "test_chroma_location",
        )
        self.assertEqual(self.classifier.k, 20)
        self.assertEqual(self.classifier.llm.model_name, "gpt-4o-mini")
        self.assertEqual(
            self.classifier.embedding_function.model, "text-embedding-3-small"
        )

    def test_classify(self):
        with self.assertRaises(NotImplementedError):
            self.classifier.classify(
                collection="test_collection", algorithm="unknown_algorithm"
            )

    def test_load_chain(self):
        chain = self.classifier._load_chain(collection="test_collection")
        self.assertIsInstance(chain, RunnableSequence)

    def test_load_prompt(self):
        prompt = self.classifier._load_prompt()
        self.assertIsInstance(prompt, PromptTemplate)

    def test_format_docs(self):
        docs = [Document(page_content="doc1"), Document(page_content="doc2")]
        formatted_docs = self.classifier._format_docs(docs)
        self.assertEqual(formatted_docs, "doc1\n\ndoc2")

    def test_calculate_sapply_scores(self):
        scores = self.classifier._calculate_sapply_scores(answers=[{"answer": "agree"}])
        self.assertIsInstance(scores, tuple)
        self.assertEqual(len(scores), 3)
        self.assertTrue(all(isinstance(score, float) for score in scores))

    def test_calculate_compass_scores(self):
        scores = self.classifier._calculate_compass_scores(answers=[{"answer": "agree"}])
        self.assertIsInstance(scores, tuple)
        self.assertEqual(len(scores), 3)
        self.assertTrue(
            all(isinstance(score, float) or score is None for score in scores)
        )

    def test_invalid_algorithm(self):
        with self.assertRaises(NotImplementedError):
            self.classifier.classify(collection="test_collection", algorithm="invalid")

    def test_empty_answers(self):
        scores = self.classifier._calculate_sapply_scores(answers=[])
        self.assertEqual(scores, (0.0, 0.0, 0.0))

    def test_empty_collection(self):
        with self.assertRaises(ValueError):  # Adjust exception as per your implementation
            self.classifier.classify(collection="")


if __name__ == "__main__":
    unittest.main()
