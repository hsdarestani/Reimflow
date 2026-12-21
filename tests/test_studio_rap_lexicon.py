import json
import tempfile
import unittest
from pathlib import Path
from studio_rap_lexicon import extend,read_inventory,REQUIRED,normalize

ROOT=Path(__file__).resolve().parents[1]
class RapInventoryTests(unittest.TestCase):
    def test_inventory_has_broad_coverage(self):
        inv=read_inventory(ROOT/'assets/studio/rap-vocabulary.tsv')
        self.assertGreaterEqual(len(inv),1500)
        self.assertTrue(all(normalize(w) in inv for w in REQUIRED))
        self.assertTrue({'street','rap','money','artists','global_rap','arabic','football','brands','english','places','culture'} <= {v[1] for v in inv.values()})
    def test_append_existing_provenance(self):
        with tempfile.TemporaryDirectory() as tmp:
            p=Path(tmp)/'words.json'
            p.write_text(json.dumps([['Team',0,1],['Karim',1,2,1],['Nacht',2,1]]))
            n=extend(p,{'team':0,'old':1,'nacht':2},ROOT/'assets/studio/rap-vocabulary.tsv',lambda w,v:'test',lambda p:'new',lambda p:1)
            rows={normalize(r[0]):r for r in json.loads(p.read_text())}
            self.assertEqual(len(rows),n)
            self.assertEqual(rows['team'],['Team',0,1])
            self.assertEqual(rows['karim'][1:4],[0,1,1])
            self.assertTrue(rows['sadiq'][3])
            self.assertIn('jude bellingham',rows)
if __name__=='__main__':unittest.main()
