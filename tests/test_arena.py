import sqlite3, unittest
import arena
class TestArena(unittest.TestCase):
 def setUp(self):
    self.db=sqlite3.connect(':memory:')
    self.addCleanup(self.db.close)
    arena.setup(self.db)
 def call(self,u,action='view',**kw):
    return arena.run(self.db,u,dict(action=action,**kw))
 def enter(self,u,text):
    return self.call(u,'submit',answer=text,battle=True)
 def test_blind(self):
    self.assertNotIn('example',self.call('a')[1])
    self.assertEqual(self.call('a','practice',answer='Michelin Pilot')[1]['match']['count'],5)
    self.assertEqual(self.call('a')[1]['done'],[])
    self.assertTrue(self.enter('a','Michelin Pilot')[1]['practice'])
    self.assertEqual(self.enter('b','michelin pilot')[0],409)
    self.enter('b','Kapital')
    r=self.enter('c','Kino')[1]
    self.assertEqual(set(r['options']),{'Michelin Pilot','Kapital'})
    self.assertFalse(r['reuse'])
    vote=dict(sound=0,creative=1,pair=r['pair'])
    self.assertEqual(self.call('c','vote',**vote)[1]['voted'],[0])
    with self.assertRaises(ValueError):self.call('c','vote',**vote)
    self.assertNotIn('answer',self.call('c','erase')[1])
 def test_report(self):
    self.enter('a','Worte')
    r=self.enter('b','Laute')[1]
    i=r['options'].index('Worte')
    res=self.call('b','report',index=i,pair=r['pair'])[1]
    self.assertNotIn('Worte',res['options'])
    self.assertNotIn('Worte',self.enter('c','Sätze')[1]['options'])
