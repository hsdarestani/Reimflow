import importlib.util
import io
import json
import pathlib
import unittest
from unittest.mock import patch

ROOT=pathlib.Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location("rhyme_api",ROOT/"api.py")
api=importlib.util.module_from_spec(spec)
spec.loader.exec_module(api)


class Response:
    def __enter__(self): return self
    def __exit__(self,*args): pass
    def read(self,size=-1):
        payload={"output":[{"type":"message","content":[{"type":"output_text","text":json.dumps({"analysis":{"input":"Blue Talisman","interpreted_as":"Blue Talisman"},"rhymes":[]})}]}]}
        return json.dumps(payload).encode()


class WireResponse(Response):
    def __init__(self,data): self.data=data
    def read(self,size=-1):
        return json.dumps({"output":[{"type":"message","content":[{"type":"output_text","text":json.dumps(self.data)}]}]}).encode()


class RhymeModelsTest(unittest.TestCase):
    def test_ordered_assonance_from_end(self):
        lex=api.rhyme_lexicon
        a,b=lex.RAP_READINGS.values()
        self.assertEqual(lex.vowel_chain(a),"ieiio")
        self.assertEqual(lex.vowel_chain(b),"ieiio")
        self.assertEqual(lex.vowel_chain("haʊ̯s"),"U")
        self.assertEqual(lex.matching_end("ieiio","ieiia"),0)
        self.assertEqual(lex.matching_end("ieiio","iieio"),2)
        self.assertEqual(lex.matching_end("ieiio","aeiio"),4)
        rows=[{"ipa":x} for x in ("ieiia","iieio","aeiio",b)]
        self.assertEqual(lex.rank_endings(a,rows),rows[::-1])

    def test_empty_results_are_not_cached(self):
        import tempfile
        with tempfile.TemporaryDirectory() as tmp, patch.object(api,"DB_PATH",tmp+"/cache.sqlite"):
            api.cache_put("empty",{"rhymes":[],"quality_reviewed":True})
            self.assertIsNone(api.cache_get("empty"))
            with api.db() as c:
                c.execute("INSERT INTO cache VALUES(?,?,?)",("old",json.dumps({"rhymes":[]}),int(api.time.time())))
            self.assertIsNone(api.cache_get("old"))
            api.cache_put("good",{"rhymes":[{"word":"Pracht"}]})
            self.assertEqual(api.cache_get("good")["rhymes"][0]["word"],"Pracht")

    def test_cross_boundary_slant_requires_phonetic_evidence(self):
        self.assertTrue(api.rhyme_lexicon.cross_boundary_match("ˈkaltənaxt","ˈkaltə naxt"))
        self.assertFalse(api.rhyme_lexicon.cross_boundary_match("ˈkaltənaxt","ˈɡʁoːsə maxt"))
        self.assertFalse(api.rhyme_lexicon.cross_boundary_match("ˈkaltənaxt","naxt"))

    def test_compact_generation_and_review_preserve_public_fields(self):
        wire={"a":{"p":"Nacht","i":"naxt","s":1,"l":"Deutsch","c":None,"n":""},
              "r":[{"w":"Pracht","p":"Pracht","i":"praxt","s":1,"t":"Nomen","g":"Standard","k":"Perfekter Reim"}]}
        requests=[]
        def spy(req,timeout):
            body=json.loads(req.data)
            requests.append(body)
            if len(requests)==1: return WireResponse(wire)
            return WireResponse({"accepted":[{"i":0,"g":True,"s":"stark","p":"end_word","r":"Gleicher Reimkern /axt/."}]})
        with patch.object(api,"OPENAI_API_KEY","mock"),patch.object(api.urllib.request,"urlopen",side_effect=spy):
            raw,_=api.call_openai("Nacht",api.RHYME_SCHEMA,"reimflow_quality_candidates",api.DEVELOPER_PROMPT)
            raw=api.sanitize(raw,"Nacht")
            checked,_=api.call_openai(api.rhyme_quality.review_input("Nacht",raw),api.rhyme_quality.QUALITY_SCHEMA,
                "reimflow_independent_review",api.rhyme_quality.QUALITY_PROMPT)
        final=api.rhyme_quality.review_and_filter("Nacht",raw,checked)
        self.assertEqual(final["analysis"]["input"],"Nacht")
        self.assertEqual(final["rhymes"][0]["word"],"Pracht")
        self.assertEqual(final["rhymes"][0]["pronunciation"],"Pracht")
        self.assertTrue(final["rhymes"][0]["german_valid"])
        self.assertTrue(final["quality_reviewed"])
        self.assertEqual(set(requests[0]["text"]["format"]["schema"]["properties"]),{"a","r"})
        self.assertEqual(set(requests[1]["text"]["format"]["schema"]["properties"]),{"accepted"})

    def test_compact_review_fails_closed_on_rejected_missing_duplicate_or_invalid_indices(self):
        initial={"rhymes":[{"word":x} for x in ("Pracht","Macht","Nacht","Licht","Sicht")]}
        good={"g":True,"s":"stark","p":"end_word","r":"Passender Klang"}
        verdicts={"accepted":[{"i":0,**good},{"i":1,**good},{"i":1,**good},
            {"i":2,**good,"g":False},{"i":3,**good,"s":"schwach"},{"i":9,**good}]}
        out=api.rhyme_quality.decode_compact_review(api.rhyme_quality.review_input("Nacht",initial),verdicts)
        self.assertEqual([r["word"] for r in out["review"]],["Pracht"])
        self.assertEqual(api.rhyme_quality.decode_compact_review(api.rhyme_quality.review_input("Nacht",initial),{"accepted":[]}),{"review":[]})

    def test_generation_omits_fields_overwritten_by_independent_review(self):
        schema=api.RHYME_SCHEMA["properties"]
        self.assertFalse({"input","interpreted_as"} & set(schema["analysis"]["properties"]))
        fields=schema["rhymes"]["items"]
        self.assertFalse({"score","confidence","explanation"} & set(fields["properties"]))
        self.assertEqual(set(fields["required"]),set(fields["properties"]))
        raw={"analysis":{"ipa":"naxt"},"rhymes":[{"word":"Pracht","ipa":"prax t","syllables":1}]}
        clean=api.sanitize(raw,"Nacht")
        self.assertEqual(clean["analysis"]["input"],"Nacht")
        self.assertEqual(clean["analysis"]["interpreted_as"],"Nacht")
        self.assertEqual(clean["rhymes"][0]["score"],0)

    def test_model_ids_and_time_budgets(self):
        self.assertIn("gpt-5.6-sol",api.FALLBACK_MODELS)
        self.assertNotIn("gpt-6-luna",api.FALLBACK_MODELS)
        self.assertIn("gpt-5.6-terra",api.QUALITY_MODEL)

    def test_success_after_primary_model_timeout(self):
        original=api.OPENAI_API_KEY
        original_models=api.FALLBACK_MODELS
        attempts=[]
        try:
            api.OPENAI_API_KEY="fake-test-token"
            api.FALLBACK_MODELS=["gpt-5.6-sol","gpt-5.5"]
            def respond(req,timeout):
                body=json.loads(req.data)
                attempts.append((body,timeout))
                if len(attempts)==1: raise api.urllib.error.HTTPError(req.full_url,404,"model unavailable",None,io.BytesIO(b"not found"))
                return Response()
            with patch.object(api.urllib.request,"urlopen",side_effect=respond):
                data,model=api.call_openai("Blue Talisman",api.RHYME_SCHEMA,"test_rhymes",api.DEVELOPER_PROMPT)
            self.assertEqual(model,"gpt-5.5")
            self.assertEqual(len(attempts),2)
            self.assertEqual(attempts[0][0]["reasoning"]["effort"],"medium")
            self.assertEqual(attempts[1][0]["reasoning"]["effort"],"medium")
            self.assertLessEqual(attempts[0][1],65)
            self.assertEqual(data["analysis"]["input"],"Blue Talisman")
        finally:
            api.OPENAI_API_KEY=original
            api.FALLBACK_MODELS=original_models

    def test_incomplete_reasoning_response_retries_quality_model(self):
        previous=api.OPENAI_API_KEY
        calls=[]
        class Incomplete:
            def __enter__(self): return self
            def __exit__(self,*args): return False
            def read(self,size=-1):
                return json.dumps({"status":"incomplete","incomplete_details":{"reason":"max_output_tokens"},"output":[{"type":"reasoning"}]}).encode()
        try:
            api.OPENAI_API_KEY="fake-test-token"
            def respond(req,timeout):
                body=json.loads(req.data)
                calls.append((body["model"],body["max_output_tokens"]))
                return Incomplete() if len(calls)==1 else Response()
            with patch.object(api.urllib.request,"urlopen",side_effect=respond):
                data,model=api.call_openai("Blue Talisman",api.RHYME_SCHEMA,
                    "unit_retry","German only",models=["gpt-5.6-sol","gpt-5.5"])
            self.assertEqual(model,"gpt-5.5")
            self.assertEqual(calls,[("gpt-5.6-sol",8500),("gpt-5.5",8500)])
            self.assertEqual(data["analysis"]["input"],"Blue Talisman")
        finally:
            api.OPENAI_API_KEY=previous

    def test_fast_generation_and_compact_independent_review_payloads(self):
        prev=api.OPENAI_API_KEY
        api.OPENAI_API_KEY="mock-for-unit-test"
        requests=[]
        try:
            def spy(req,timeout):
                body=json.loads(req.data)
                requests.append(body)
                if body["text"]["format"]["name"]=="reimflow_quality_candidates":
                    return WireResponse({"a":{"p":"Nacht","i":"naxt","s":1,"l":"Deutsch","c":None,"n":""},"r":[]})
                return Response()
            with patch.object(api.urllib.request,"urlopen",side_effect=spy):
                api.call_openai("Pokerface",api.RHYME_SCHEMA,
                    "reimflow_quality_candidates",api.DEVELOPER_PROMPT,
                    effort="low",max_output_tokens=4300,
                    models=["gpt-5.6-sol"],service_tier="fast")
                api.call_openai("Pokerface",api.RHYME_SCHEMA,
                    "reimflow_independent_review","German review",
                    effort="low",max_output_tokens=2700,
                    models=["gpt-5.6-terra"],service_tier="fast")
            self.assertEqual([x["max_output_tokens"] for x in requests],[4300,2700])
            self.assertTrue(all(x["service_tier"]=="fast" for x in requests))
            self.assertTrue(all(x["text"]["verbosity"]=="low" for x in requests))
            self.assertTrue(all(x["reasoning"]["effort"]=="low" for x in requests))
        finally:
            api.OPENAI_API_KEY=prev

    def test_transient_rate_limit_has_single_bounded_retry(self):
        prev=api.OPENAI_API_KEY
        api.OPENAI_API_KEY="mock"
        attempts=[]
        try:
            def respond(req,timeout):
                attempts.append(json.loads(req.data))
                if len(attempts)==1:
                    raise api.urllib.error.HTTPError(req.full_url,429,"Too Many Requests",
                        {"Retry-After":"0"},io.BytesIO(b"rate-limited"))
                return Response()
            with patch.object(api.urllib.request,"urlopen",side_effect=respond),patch.object(api.time,"sleep") as sleep:
                result,model=api.call_openai("Pokerface",api.RHYME_SCHEMA,"test","prompt",
                    models=["gpt-5.6-terra"],service_tier="default")
            self.assertEqual(model,"gpt-5.6-terra")
            self.assertEqual(len(attempts),2)
            self.assertNotIn("service_tier",attempts[0])
            self.assertEqual(sleep.call_count,1)
            self.assertLessEqual(sleep.call_args.args[0],5)
        finally:
            api.OPENAI_API_KEY=prev

    def test_persistent_rate_limit_does_not_retry_forever(self):
        prev=api.OPENAI_API_KEY
        api.OPENAI_API_KEY="mock"
        attempts=[]
        try:
            def respond(req,timeout):
                attempts.append(1)
                raise api.urllib.error.HTTPError(req.full_url,429,"Busy",
                    {"Retry-After":"8"},io.BytesIO(b"rate-limited"))
            with patch.object(api.urllib.request,"urlopen",side_effect=respond),patch.object(api.time,"sleep") as sleep:
                with self.assertRaisesRegex(RuntimeError,"OPENAI_HTTP_429"):
                    api.call_openai("Pokerface",api.RHYME_SCHEMA,"test","prompt",
                        models=["gpt-5.6-terra"])
            self.assertEqual(len(attempts),2)
            self.assertEqual(sleep.call_args.args[0],5)
        finally:
            api.OPENAI_API_KEY=prev

    def test_exhausted_credits_do_not_retry_or_block_cache(self):
        import tempfile
        old_key,old_db=api.OPENAI_API_KEY,api.DB_PATH
        old_until=api._quota_block_until
        attempts=[]
        try:
            with tempfile.TemporaryDirectory() as tmp:
                api.DB_PATH=tmp+"/db.sqlite3"
                api.OPENAI_API_KEY="unit-test"
                api._quota_block_until=0.0
                def quota(req,timeout):
                    attempts.append(1)
                    err=json.dumps({"error":{"type":"insufficient_quota",
                        "code":"credit_balance_exhausted"}}).encode()
                    raise api.urllib.error.HTTPError(req.full_url,429,"no credits",
                        {"Retry-After":"60"},io.BytesIO(err))
                with patch.object(api.urllib.request,"urlopen",side_effect=quota),patch.object(api.time,"sleep") as sleep:
                    with self.assertRaises(api.APIQuotaExhausted):
                        api.call_openai("Pokerface",api.RHYME_SCHEMA,"test","prompt",
                            models=["gpt-5.6-sol"])
                self.assertEqual(len(attempts),1)
                sleep.assert_not_called()
                self.assertTrue(api._quota_unavailable())

                class Client:
                    headers={}
                    client_address=("127.0.0.111",9876)
                    path="/api/rhymes"
                    def read_json(self): return {"query":"Pokerface"}
                    def send_json(self,status,payload): self.result=(status,payload)

                client=Client()
                api.Handler.do_POST(client)
                self.assertEqual(client.result[0],503)
                self.assertEqual(client.result[1]["error"],"AI_UNAVAILABLE")
                self.assertEqual(len(attempts),1)
        finally:
            api.OPENAI_API_KEY,api.DB_PATH=old_key,old_db
            api._quota_block_until=old_until

    def test_standard_mode_does_not_force_paid_fast_tier(self):
        old=api.OPENAI_API_KEY
        api.OPENAI_API_KEY="mock"
        seen=[]
        try:
            def inspect(req,timeout):
                seen.append(json.loads(req.data))
                return Response()
            with patch.object(api.urllib.request,"urlopen",side_effect=inspect):
                api.call_openai("Nacht",api.RHYME_SCHEMA,"test","prompt",
                    models=["gpt-5.6-sol"],service_tier="default")
            self.assertNotIn("service_tier",seen[0])
        finally:
            api.OPENAI_API_KEY=old

    def test_no_credentials_stored_in_response(self):
        self.assertNotIn("Authorization",api.RHYME_SCHEMA)
        self.assertNotIn("api_key",api.RHYME_SCHEMA)

if __name__=="__main__": unittest.main()
