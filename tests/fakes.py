"""A fake backend for tests and for the sample-result script. No network."""

import json
import re

from fourfold.backends.base import BackendBase
from fourfold.scoring import load_data

LINE = re.compile(r"^\[(\d+)\] ", re.MULTILINE)


def prompt_ids(prompt: str) -> list[int]:
    return [
        int(i) for i in LINE.findall(prompt.split("Your previous reply was rejected")[0])
    ]


def prompt_test(prompt: str) -> str:
    for key, spec in load_data().tests.items():
        if f"Questionnaire: {spec.name}" in prompt:
            return key
    raise AssertionError("no questionnaire line in prompt")


class FakeBackend(BackendBase):
    """Answers from ``respond(test, proposition id, call number) -> answer id``.

    It sits on BackendBase, so the real validate-and-retry path runs.
    """

    name = "fake"

    def __init__(self, respond=None, model="fake-model", text="digest"):
        self.respond = respond or (lambda test, pid, call: "agree")
        self.model = model
        self.text = text
        self.prompts: list[str] = []
        self.texts: list[str] = []

    def _raw_json(self, prompt, response_model):
        self.prompts.append(prompt)
        call = len(self.prompts)
        test = prompt_test(prompt)
        answers = [
            {"id": i, "answer": self.respond(test, i, call)} for i in prompt_ids(prompt)
        ]
        return json.dumps({"answers": answers})

    def complete_text(self, prompt: str) -> str:
        self.texts.append(prompt)
        return self.text
