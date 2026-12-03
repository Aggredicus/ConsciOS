import importlib.util
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location("amee_model", Path("development/amee-model/worker.py"))
worker = importlib.util.module_from_spec(spec)
spec.loader.exec_module(worker)

class Backend:
    def __init__(self, prompt_count=40, generated=20, finish="stop", text='{"summary":"fixture","changes":[]}'):
        self.prompt_count = prompt_count
        self.generated = generated
        self.finish = finish
        self.text = text
        self.called = False

    def tokenize(self, data, add_bos, special):
        assert isinstance(data, bytes) and add_bos and not special
        return list(range(self.prompt_count))

    def create_completion(self, **kwargs):
        self.called = True
        assert len(kwargs["prompt"]) == self.prompt_count
        assert kwargs["max_tokens"] == min(100-self.prompt_count, 256-self.prompt_count-1)
        assert kwargs["temperature"] == 0 and not kwargs["stream"]
        return {"usage":{"prompt_tokens":self.prompt_count,"completion_tokens":self.generated,
                         "total_tokens":self.prompt_count+self.generated},
                "choices":[{"finish_reason":self.finish,"text":self.text}]}

class TestModel(unittest.TestCase):
    def setUp(self):
        self.digest = "a"*64
        expert = {"modelRevision":"sha256:"+self.digest}
        self.job = {"mode":"reviewed-proposal","expert":expert,"role":"SelfModel","jobId":"fixture",
                    "sourceCommit":"b"*40,"task":"proposal","assignedPaths":[],"files":[],"limits":{"tokens":100}}
        self.config = {"version":1,"expert":expert,"n_ctx":256,"seed":42}

    def generate(self, backend):
        return worker.generate_proposal(self.job,self.config,backend,self.digest,"c"*64)

    def test_proposal(self):
        result=self.generate(Backend())
        self.assertEqual(result["telemetry"]["totalTokens"],60)
        self.assertEqual(result["result"]["changes"],[])

    def test_budget_before_generation(self):
        backend=Backend(prompt_count=100)
        with self.assertRaisesRegex(ValueError,"budget"):
            self.generate(backend)
        self.assertFalse(backend.called)

    def test_backend_budget_violation(self):
        with self.assertRaisesRegex(ValueError,"accounting"):
            self.generate(Backend(generated=61))

    def test_incomplete(self):
        with self.assertRaisesRegex(ValueError,"Incomplete"):
            self.generate(Backend(finish="length"))

    def test_bad_json(self):
        with self.assertRaisesRegex(ValueError,"Duplicate"):
            self.generate(Backend(text='{"summary":"x","summary":"y","changes":[]}'))

    def test_wrong_identity(self):
        self.config["expert"]={"modelRevision":"wrong"}
        with self.assertRaisesRegex(ValueError,"identity"):
            self.generate(Backend())

if __name__ == "__main__":
    unittest.main()
