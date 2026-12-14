import unittest

from fourfold.utils.progress import track


class TestTrack(unittest.TestCase):
    def test_track_known_length(self):
        iterable = range(10)
        description = "Test"
        total = len(iterable)
        result = list(track(iterable, description, total))
        self.assertEqual(result, list(iterable))

    def test_track_unknown_length(self):
        iterable = iter(range(10))
        description = "Test"
        result = list(track(iterable, description))
        self.assertEqual(result, list(range(10)))

    def test_track_no_description_total(self):
        iterable = iter(range(10))
        result = list(track(iterable))
        self.assertNotEqual(result, iterable)


if __name__ == "__main__":
    unittest.main()
