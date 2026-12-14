import unittest
from pathlib import Path

from fourfold.plot.plot import plot_results


class TestPlotResults(unittest.TestCase):
    def setUp(self):
        self.economic_values = [-8, 2, 5]
        self.social_values = [-7, 3, 1]
        self.collection_names = ["Chomsky - Al Jazeera", "Test1", "Test2"]
        self.progressive_values = [3, -2, 1]
        self.save_path = "./test_plot.png"

    def tearDown(self):
        # Clean up the test plot file
        Path(self.save_path).unlink(missing_ok=True)

    def test_plot_results(self):
        # If the test plot file already exists, delete it
        Path(self.save_path).unlink(missing_ok=True)

        plot_results(
            self.economic_values,
            self.social_values,
            self.collection_names,
            self.progressive_values,
            self.save_path,
        )

        # Check that the plot was saved to the correct path
        self.assertTrue(Path(self.save_path).exists())


if __name__ == "__main__":
    unittest.main()
