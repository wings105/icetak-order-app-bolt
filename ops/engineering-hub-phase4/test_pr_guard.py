import unittest
from pr_guard import evaluate
class Gate(unittest.TestCase):
 def check(self, **kw):
  args=dict(base='a',head='b',fresh_base='a',ancestor=True,mergeable=True,paths=['ui.ts'],peers=[])
  args.update(kw)
  return evaluate(**args)
 def test_independent(self): self.assertTrue(self.check(peers=[dict(number=1,base='production',paths=['api.ts'])])['ok'])
 def test_overlap(self): self.assertFalse(self.check(peers=[dict(number=1,base='main',paths=['ui.ts'])])['ok'])
 def test_drift(self): self.assertFalse(self.check(fresh_base='c')['ok'])
 def test_stale_branch(self): self.assertFalse(self.check(ancestor=False)['ok'])
 def test_git_conflict(self): self.assertFalse(self.check(mergeable=False)['ok'])
 def test_unknown(self): self.assertFalse(self.check(mergeable=None)['ok'])
 def test_missing_diff(self): self.assertFalse(self.check(paths=[])['ok'])
if __name__=='__main__': unittest.main(verbosity=2)
