"""Integration coverage for Arabic ActualText and visible paired output."""
import copy
import importlib.util
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from zipfile import ZipFile
from xml.etree import ElementTree as ET

# The repository test path, and isolated lane path, are supported deliberately.
here = Path(__file__).resolve()
renderer = here.parents[1] / 'server-development' / 'teacher-assessment-renderer'
if not renderer.is_dir():
    renderer = here.parent
sys.path.insert(0, str(renderer))
spec = importlib.util.spec_from_file_location('render_pair', renderer / 'render-pair.py')
rp = importlib.util.module_from_spec(spec)
spec.loader.exec_module(rp)
from pdf_semantic import semantic_blue_text

MODEL = {
    'schoolName':'مدرسة تجريبية','academicYear':'1448','semester':1,'grade':5,
    'subject':'العلوم','mode':'monthly1','minutes':15,'variantCode':'أ','total':'4',
    'groups':[{'title':'أجب','items':[
        {'id':'arabic-1','type':'short-answer','prompt':'صف الغلاف الجوي في عبارة قصيرة.',
         'answer':'غلاف من الغازات يحيط بالأرض','mark':'2'},
        {'id':'arabic-2','type':'short-answer','prompt':'ماذا يحدث عندما يتمدد الهواء؟',
         'answer':'يشغل حيزًا أكبر؛ فيتغير حجمه.','rubric':'درجة لذكر مثال صحيح.','mark':'2'}
    ]}]
}

class PairedArabicOutput(unittest.TestCase):
    def test_actualtext_color_and_strict_refusal(self):
        with tempfile.TemporaryDirectory() as directory:
            work=Path(directory)
            (work/'model.json').write_text(json.dumps(MODEL,ensure_ascii=False),encoding='utf-8')
            subprocess.run([sys.executable,str(renderer/'render-pair.py'),'--template',str(renderer/'school-exam-template.docx'),
                            '--work',str(work),'--soffice','soffice'],check=True,timeout=45)
            model,term,total,sums,count=rp.parse_model(copy.deepcopy(MODEL))
            pages,orphans=rp.validate_pdfs(work,count,model)
            self.assertFalse(orphans)
            self.assertGreater(pages,0)
            expected=rp.norm_chars(''.join(i['answer'] for g in model['groups'] for i in g['items']))
            self.assertEqual(rp.norm_chars(semantic_blue_text(work/'key.pdf')),expected)
            self.assertEqual(semantic_blue_text(work/'student.pdf'),'')
            for name in ('student','key'):
                with ZipFile(work/(name+'.docx')) as z:
                    xml=ET.fromstring(z.read('word/document.xml'))
                    W='{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
                    for size in xml.findall('.//'+W+'pgSz'):
                        self.assertAlmostEqual(int(size.attrib[W+'w']),11906,delta=3)
                        self.assertAlmostEqual(int(size.attrib[W+'h']),16838,delta=3)
                with rp.fitz.open(work/(name+'.pdf')) as doc:
                    self.assertEqual(len(doc),pages)
                    for page in doc:
                        self.assertAlmostEqual(page.rect.width,595.28,delta=1)
                        self.assertAlmostEqual(page.rect.height,841.89,delta=1)
            # Alter a single required character; this must never be accepted.
            model['groups'][0]['items'][1]['answer']=model['groups'][0]['items'][1]['answer'].replace('ً','')
            with self.assertRaisesRegex(ValueError,'Answer text truncated or unsupported'):
                rp.validate_pdfs(work,count,model)
            # Even if all positions match, the student's paper cannot contain
            # the key or any blue answer ink.
            model,term,total,sums,count=rp.parse_model(copy.deepcopy(MODEL))
            shutil.copyfile(work/'key.pdf',work/'student.pdf')
            with self.assertRaises(ValueError):
                rp.validate_pdfs(work,count,model)
if __name__=='__main__':
    unittest.main()
