import logging
import os
import unittest

from fourfold.utils.log import LogFilter, create_logger


class TestLogger(unittest.TestCase):
    def test_create_logger(self):
        logger_name = "test_logger"
        logger = create_logger(logger_name)
        self.assertIsInstance(logger, logging.Logger)
        self.assertEqual(logger.name, logger_name)
        self.assertEqual(
            logger.level, logging.getLevelName(os.environ.get("LOGLEVEL", "INFO"))
        )

    def test_log_filter(self):
        log_filter = LogFilter()
        self.assertEqual(str(log_filter), "LogFilter")

        # Test messages that should be filtered out
        self.assertFalse(log_filter.filter(logging.makeLogRecord({"msg": "dealloc"})))
        self.assertFalse(
            log_filter.filter(
                logging.makeLogRecord({"msg": "Number of requested results"})
            )
        )
        self.assertFalse(
            log_filter.filter(logging.makeLogRecord({"msg": "HTTP Request:"}))
        )

        # Test a message that should not be filtered out
        self.assertTrue(
            log_filter.filter(logging.makeLogRecord({"msg": "This is a test message"}))
        )


if __name__ == "__main__":
    unittest.main()
