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


DOC = "The author believes in free markets and strong families."
QUOTE = "free markets and strong"


class FakeBackend(BackendBase):
    """Replies from ``respond(test, proposition id, call number)``.

    ``respond`` returns an answer id (a stated item quoting DOC), "not_stated"
    (an item the text does not address), or a tuple ``(basis, quote, answer)``.
    Score ``DOC`` with it so the quotes verify.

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
        answers = [self._item(test, i, call) for i in prompt_ids(prompt)]
        return json.dumps({"answers": answers})

    def _item(self, test, pid, call):
        reply = self.respond(test, pid, call)
        if reply == "not_stated":
            reply = ("not_addressed", "", "agree")
        elif isinstance(reply, str):
            reply = ("stated", QUOTE, reply)
        basis, quote, answer = reply
        return {"id": pid, "basis": basis, "quote": quote, "answer": answer}

    def complete_text(self, prompt: str) -> str:
        self.texts.append(prompt)
        return self.text


def direct_prompt_id(prompt: str) -> str:
    for key, spec in load_data().direct.prompts.items():
        if spec.question in prompt:
            return key
    raise AssertionError("no direct question in prompt")


class FakeDirectBackend(BackendBase):
    """Replies to direct-placement prompts from ``respond(prompt id, passage id, text)``.

    ``respond`` returns a number from 0 to 100, or None for a passage off the topic.
    """

    name = "fake"

    def __init__(self, respond=None, model="fake-model"):
        self.respond = respond or (lambda prompt, pid, text: 50)
        self.model = model
        self.prompts: list[str] = []

    def _raw_json(self, prompt, response_model):
        self.prompts.append(prompt)
        key = direct_prompt_id(prompt)
        body = prompt.split("Your previous reply was rejected")[0]
        rows = re.findall(r"^\[(\d+)\] (.*)$", body, re.MULTILINE)
        scores = [
            {"id": int(i), "score": self.respond(key, int(i), text)} for i, text in rows
        ]
        return json.dumps({"scores": scores})

    def complete_text(self, prompt: str) -> str:
        return "digest"
