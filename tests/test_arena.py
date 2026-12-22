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
 def test_release(self):
    self.call('a','submit',answer='Reim im Büro',battle=True,reuse=True)
    data=dict(action='review',state='approved',id=1)
    self.assertEqual(arena.run(self.db,'admin',data)[0],403)
    self.assertEqual(arena.run(self.db,'admin',data,True)[0],409)
    for u in 'bcdef':
        r=self.call(u,'judge')[1]
        self.assertNotIn('Michelin Pilot',r['options'])
        self.call(u,'vote',pair=r['pair'],sound=1,creative=0)
    self.assertEqual(arena.run(self.db,'admin',data,True)[0],200)
    self.assertEqual(len(self.call('g','search',query='PIRELLI ZERO')[1]['items']),1)
    self.call('a','erase')
    self.assertFalse(self.call('g','search',query='Pirelli Zero')[1]['items'])
 def test_ai(self):
    self.call('a','submit',answer='Mein Rauch',battle=True,round=9)
    q=self.call('b',round=9)[1]['quiz']
    self.assertIsNone(q['side'])
    self.assertIn('Mein Rauch',q['options'])
    self.assertIsNotNone(self.call('b','guess',round=9,guess=0,choice=1)[1]['quiz']['side'])
 def test_moderation_session(self):
    import platform_api as p, tempfile, pathlib
    from unittest.mock import patch, Mock
    with tempfile.TemporaryDirectory() as d, patch.object(p,'DATABASE',d+'/game.db'), patch.object(p,'MEDIA_DIR',pathlib.Path(d)):
        p.initialize()
        with p.connection() as c:
            c.execute("INSERT INTO rf_users(id,username,email,display_name,role,password_hash,created_at) VALUES(1,'editor','editor@example.org','editor','admin','unused',0)")
        h=Mock(command='POST',path='/api/platform/arena',client_address=('127.0.0.1',1))
        h.headers={'Content-Type':'application/json','X-Reimflow-Client':'1','X-Arena':'1','Cookie':'__Host-arena='+'b'*64}
        h.read_json.return_value={'action':'manage'}
        p.handle(h)
        self.assertEqual(h.send_json.call_args.args[0],403)
        h.headers['Cookie']+='; rf_session='+p.new_session(1)
        p.handle(h)
        self.assertEqual(h.send_json.call_args.args[0],200)
 def test_cold_start(self):
    self.call('x',round=9)
    self.call('x','guess',round=9,choice=0,guess=1)
    q=self.call('x',round=10)[1]['quiz']
    self.assertIsNone(q['source'])
    self.assertEqual(len(q['options']),2)
    a=self.call('x','guess',round=10,choice=0,guess=1)[1]
    self.assertIn('Heine',a['quiz']['source'])
    self.assertIn(10,a['solved'])
    b=self.call('x',round=3)[1]
    c=self.call('x','vote',round=3,pair=b['pair'],sound=1,creative=1)[1]
    self.assertEqual(c['verdict'],[b['options'][1]]*2)
 def test_sprint(self):
    r=20+arena.hard()[0]
    self.assertGreater(self.call('x','timer',round=r)[1]['left'],28)
    from unittest.mock import patch
    with patch.object(arena,'evaluate',return_value={'count':2}):
        self.assertEqual(self.call('x','submit',answer='Zwei Laute',round=r,battle=True)[1]['points'],24)
        self.assertEqual(self.call('y','submit',answer='Andere Laute',round=r,battle=True)[1]['points'],14)

 def test_progress(self):
    self.assertEqual(self.call('a',round=2)[1]['round'],0)
    self.assertEqual(self.call('a','submit',round=1,battle=True,answer='Hallo')[0],409)
    self.call('a','practice',answer='Michelin Pilot')
    self.assertEqual(self.call('a',round=2)[1]['round'],1)
    self.assertEqual(self.call('b',round=2)[1]['round'],0)
    self.assertEqual(self.call('a')[1]['xp'],0)
    self.assertFalse(self.call('a')[1]['weekly'])
    self.assertEqual(self.call('a','profile',public=True)[1]['weekly'][0][1],1)
    self.assertFalse(self.call('a','erase')[1]['completed'])
