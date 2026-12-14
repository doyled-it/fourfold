import os
import unittest
from pathlib import Path
from unittest import mock

from langchain_community.document_loaders import UnstructuredMarkdownLoader
from typer.testing import CliRunner
from unstructured.cleaners.core import clean_extra_whitespace

from fourfold import cli
from fourfold.chain.classifier import Algorithm


class TestCLI(unittest.TestCase):
    def setUp(self):
        os.environ["OPENAI_API_KEY"] = "fake-key"
        self.runner = CliRunner()

    def test_version_callback(self):
        result = self.runner.invoke(cli.cli, ["--version"])
        self.assertEqual(result.exit_code, 0)
        self.assertIn("fourfold CLI", result.stdout)

    @mock.patch("fourfold.cli.Chroma.add_documents")
    def test_upload_file(self, mock_add_documents):
        result = self.runner.invoke(
            cli.cli, ["upload", "test_collection", "--file", "README.md"]
        )
        self.assertEqual(result.exit_code, 0)
        docs = UnstructuredMarkdownLoader(
            file_path="README.md", post_processors=[clean_extra_whitespace]
        ).load_and_split()
        self.runner.invoke(cli.cli, ["rm", "test_collection"])
        mock_add_documents.assert_called_once_with(docs)

    @mock.patch("fourfold.cli.Chroma.add_documents")
    @mock.patch("fourfold.cli.UnstructuredURLLoader")
    def test_upload_url(self, mock_add_documents, mock_url_loader):
        result = self.runner.invoke(
            cli.cli, ["upload", "test_collection", "--url", "https://example.com"]
        )
        self.assertEqual(result.exit_code, 0)
        self.runner.invoke(cli.cli, ["rm", "test_collection"])
        mock_add_documents.assert_called()
        mock_url_loader.assert_called()

    @mock.patch("fourfold.cli.Path.exists", return_value=False)
    def test_upload_file_not_found(self, mock_exists):
        result = self.runner.invoke(
            cli.cli, ["upload", "test_collection", "--file", "test.txt"]
        )
        self.assertNotEqual(result.exit_code, 0)
        self.assertIsInstance(result.exception, FileNotFoundError)
        mock_exists.assert_called_once_with()

    def test_upload_no_file_or_url(self):
        result = self.runner.invoke(cli.cli, ["upload", "test_collection"])
        self.assertNotEqual(result.exit_code, 0)
        self.assertIsInstance(result.exception, ValueError)

    def test_upload_both_file_and_url(self):
        result = self.runner.invoke(
            cli.cli,
            [
                "upload",
                "test_collection",
                "--file",
                "README.md",
                "--url",
                "http://example.com",
            ],
        )
        self.assertNotEqual(result.exit_code, 0)
        self.assertIsInstance(result.exception, ValueError)

    @mock.patch("fourfold.cli.Path.exists", return_value=True)
    @mock.patch("fourfold.cli.log.error")
    def test_upload_unsupported_file_type(self, mock_log_error, mock_exists):
        result = self.runner.invoke(
            cli.cli, ["upload", "test_collection", "--file", "unsupported.xyz"]
        )
        self.assertNotEqual(result.exit_code, 0)
        self.assertIsInstance(result.exception, ValueError)
        mock_log_error.assert_called_once()

    # Mock the nltk download
    @mock.patch("fourfold.cli.nltk.download")
    @mock.patch("fourfold.cli.Chroma.add_documents")
    def test_upload_html_file(self, mock_nltk_download, mock_add_documents):
        path = Path(__file__).parent / "test_files/test.html"
        result = self.runner.invoke(
            cli.cli, ["upload", "test_collection", "--file", f"{path}"]
        )
        print(result)
        self.assertEqual(result.exit_code, 0)
        self.runner.invoke(cli.cli, ["rm", "test_collection"])
        mock_add_documents.assert_called()

    def test_classify(self):
        result = self.runner.invoke(cli.cli, ["classify", "test_collection"])
        self.assertNotEqual(result.exit_code, 0)

    def test_ls(self):
        result = self.runner.invoke(cli.cli, ["ls"])
        self.assertEqual(result.exit_code, 0)

    def test_plot(self):
        plot_path = Path(__file__).parent / "test_plot.png"
        plot_path.unlink() if plot_path.exists() else None
        result = self.runner.invoke(
            cli.cli,
            [
                "plot",
                "data/sapply-outputs/chomsky-truthout-sapply.json",
                "-s",
                f"{plot_path}",
            ],
        )
        self.assertEqual(result.exit_code, 0)
        self.assertTrue(plot_path.exists())
        plot_path.unlink()

    def test_rm(self):
        result = self.runner.invoke(cli.cli, ["rm", "test_collection"])
        self.assertEqual(result.exit_code, 0)

    @mock.patch("fourfold.cli.Client")
    def test_ls_collections(self, mock_client):
        mock_client.return_value.list_collections.return_value = [
            mock.Mock(name="test_collection")
        ]
        result = self.runner.invoke(cli.cli, ["ls"])
        self.assertEqual(result.exit_code, 0)
        self.assertIn("test_collection", result.stdout)

    @mock.patch("fourfold.cli.Chroma")
    def test_rm_collection(self, mock_chroma):
        result = self.runner.invoke(cli.cli, ["rm", "test_collection"])
        self.assertEqual(result.exit_code, 0)
        mock_chroma.return_value.delete_collection.assert_called_once()

    @mock.patch("fourfold.cli.Classifier.classify")
    def test_classify_mocked(self, mock_classify):
        # Configure the mock to return a specific value
        mock_classify.return_value = {"economic": 0.5, "social": 0.5, "progressive": 0.5}

        # Invoke the CLI command
        result = self.runner.invoke(
            cli.cli, ["classify", "test_collection", "-a", "sapply"]
        )

        # Assertions
        self.assertEqual(result.exit_code, 0)
        self.assertIn(
            "Classification results for collection: test_collection", result.stdout
        )

        # Verify that the mock was called with the expected arguments
        mock_classify.assert_called_once_with(
            "test_collection", algorithm=Algorithm.sapply
        )


if __name__ == "__main__":
    unittest.main()
