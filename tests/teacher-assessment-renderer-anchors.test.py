import importlib.util
from pathlib import Path
import unittest
path = Path(__file__).resolve().parents[1] / "server-development/teacher-assessment-renderer/render-pair.py"
spec = importlib.util.spec_from_file_location("render_pair", path)
rp = importlib.util.module_from_spec(spec)
spec.loader.exec_module(rp)

def line(*spans):
    index = 0
    out = []
    for text, size, flags in spans:
        chars = []
        for c in text:
            chars.append({"c": c, "bbox": (index, 20, index + 1, 31)})
            index += 1
        out.append({"size": size, "flags": flags, "chars": chars})
    return {"spans": out}

class AnchorWords(unittest.TestCase):
    def test_standalone_modern_text(self):
        self.assertEqual(rp.anchor_words(line(("درجة", 11, 20)), "درجة", 11), [(0, 20, 4, 31)])
    def test_visually_reversed_merged_older_text(self):
        source = line(("أ) (٣", 11, 20), ("ةج", 11, 20), ("رد)", 11, 20),
                      ("قارن درجة الحرارة", 11, 4), (" (١", 11, 20), ("ةجرد)", 11, 20))
        result = rp.anchor_words(source, "درجة", 11)
        self.assertEqual(len(result), 2)
        self.assertEqual(result[0], (5, 20, 9, 31))
    def test_group_merged_with_title(self):
        self.assertEqual(len(rp.anchor_words(line(("لاؤسلا١: أجب", 12, 20)), "السؤال", 12)), 1)
    def test_no_fuzzy_or_unstyled_matches(self):
        source = line(("الدرجة درجة درجات ", 11, 4), ("الدرجة درجات", 11, 20))
        self.assertEqual(rp.anchor_words(source, "درجة", 11), [])
        self.assertEqual(rp.anchor_words(line(("درجة", 12, 20)), "درجة", 11), [])
if __name__ == "__main__":
    unittest.main()
