"""Real DOCX/PDF acceptance for reference-style native table layout.
All examples are original synthetic exercises, not copied exam questions.
"""
import copy,importlib.util,json,re,sys,tempfile,subprocess,unittest,uuid,hashlib
from zipfile import ZipFile
from lxml import etree
from pathlib import Path
from decimal import Decimal
from docx import Document
from docx.oxml.ns import qn

ROOT=Path(__file__).resolve().parents[1]
RENDERER=ROOT/'server-development/teacher-assessment-renderer'
sys.path.insert(0,str(RENDERER))
spec=importlib.util.spec_from_file_location('render_pair',RENDERER/'render-pair.py')
rp=importlib.util.module_from_spec(spec);spec.loader.exec_module(rp)
W='http://schemas.openxmlformats.org/wordprocessingml/2006/main'

def item(i,t,p,a,mark='1',**extra):
 return {'id':i,'type':t,'prompt':p,'answer':a,'mark':mark,**extra}
def model():
 groups=[
 {'title':'اختر الإجابة الصحيحة لكل فقرة','items':[item(f'mc{i}','multiple-choice',f'ما ناتج جمع {i} و٣؟',str(i+3),options=[str(i+1),str(i+3),str(i+5),str(i+7)],rubric=str(i+3)) for i in range(1,9)]},
 {'title':'ضع صح أو خطأ أمام العبارات الآتية','items':[item(f'tf{i}','true-false',f'العدد {i*2} يقبل القسمة على ٢ دون باقٍ.','صح',rubric='العبارة صحيحة') for i in range(1,7)]},
 {'title':'أكمل الفراغ','items':[item('fill1','fill-blank','في المستطيل أربع زوايا ........ .','قائمة'),item('fill2','fill-blank','عدد أضلاع المثلث ........ .','٣'),item('fill3','fill-blank','الساعة الواحدة تساوي ........ دقيقة.','60')]},
 {'title':'التوصيل والمطابقة','items':[item('match1','matching','اربط الشكل بالصفة المناسبة: مربع، مثلث. الصفات: ثلاثة أضلاع، أربعة أضلاع متساوية.','مربع: أربعة أضلاع متساوية؛ مثلث: ثلاثة أضلاع'),item('match2','matching','صنّف كائنات المجموعة إلى حيوان ونبات: أرنب، نخلة.','أرنب: حيوان؛ نخلة: نبات'),item('match3','matching','طابق العدد مع الوصف: 20، ۳۱. زوجي، فردي.','20: زوجي؛ ۳۱: فردي')]},
 {'title':'أجب عن الأسئلة الآتية','items':[item('short1','short-answer','أ) احسب 7+٥. ب) احسب 11−٤.','أ) 12؛ ب) ۷','3',partMarks=[{'label':'أ','mark':'1.25'},{'label':'ب','mark':'1.75'}],rubric='درجة لكل طريقة سليمة وفق توزيع الدرجات.'),item('short2','short-answer','اشرح كيف تتحقق من إجابة مسألة جمع.','أستخدم الطرح للتحقق من الناتج؛ فإذا عاد بي إلى العدد الثاني تكون الإجابة صحيحة.','3',rubric='تذكر العملية وتوضح طريقة التحقق.')]}
 ]
 return {'schoolName':'مدرسة تجريبية','academicYear':'1448','semester':2,'grade':5,'section':'أ','trialOnly':True,'subject':'الرياضيات','mode':'final-first','minutes':35,'variantCode':'أ','total':str(sum(Decimal(i['mark']) for g in groups for i in g['items'])),'groups':groups}

class NativeFramedLayout(unittest.TestCase):
 def test_ambiguous_localized_numerals_rejected(self):
  source=model();source['groups'][0]['items'][0]['options']=['1','١','4','6']
  with self.assertRaisesRegex(ValueError,'ambiguous'):rp.parse_model(source)
  with self.assertRaisesRegex(ValueError,'Ambiguous'):rp.matching_pairs('20: زوجي؛ ٢٠: فردي')
  self.assertEqual(rp.display_digits('50 + ۲ = 52.'),'٥٠ + ٢ = ٥٢.')
 def test_writing_space_inline_and_dotted_once(self):
  source=model()
  for mode in ('monthly1','final-first'):
   with self.subTest(mode=mode),tempfile.TemporaryDirectory() as path:
    w=Path(path);sample=copy.deepcopy(source);sample['mode']=mode
    sample['groups']=[sample['groups'][2],sample['groups'][4]]
    sample['total']=str(sum(Decimal(i['mark']) for g in sample['groups'] for i in g['items']))
    (w/'model.json').write_text(json.dumps(sample,ensure_ascii=False))
    subprocess.run([sys.executable,str(RENDERER/'render-pair.py'),'--template',str(RENDERER/'school-exam-template.docx'),'--work',str(w),'--soffice','soffice'],check=True,timeout=45)
    student,key=Document(w/'student.docx'),Document(w/'key.docx');offset=3 if mode.startswith('final-') else 2
    for rs,rk in zip(student.tables[offset].rows[1:],key.tables[offset].rows[1:]):
     self.assertEqual(len(rs.cells),3)
     self.assertEqual(len(re.findall(r'\.{20,}',rs.cells[1].text)),1)
     self.assertFalse(re.search(r'\.{3,}',rk.cells[1].text))
     self.assertFalse(any(p._p.xpath('.//w:pBdr') for p in rs.cells[1].paragraphs))
     self.assertTrue(any(str(r.font.color.rgb)==rp.BLUE for r in rk.cells[1].paragraphs[0].runs))
    for row in student.tables[offset+1].rows[1:]:
     writing=[p for p in row.cells[1].paragraphs if p._p.xpath('.//w:pBdr')]
     self.assertTrue(writing)
     self.assertTrue(all(p.paragraph_format.line_spacing.pt>=21 and p.paragraph_format.space_before.pt>=2 for p in writing))
 def test_mixed_types_and_paired_frames(self):
  with tempfile.TemporaryDirectory() as path:
   w=Path(path);source=model();(w/'model.json').write_text(json.dumps(source,ensure_ascii=False))
   subprocess.run([sys.executable,str(RENDERER/'render-pair.py'),'--template',str(RENDERER/'school-exam-template.docx'),'--work',str(w),'--soffice','soffice'],check=True,timeout=45)
   m,term,total,sums,count=rp.parse_model(copy.deepcopy(source));pages,orphan=rp.validate_pdfs(w,count,m)
   self.assertGreaterEqual(pages,2);self.assertFalse(orphan)
   student=Document(w/'student.docx');key=Document(w/'key.docx')
   for d in (student,key):
    section=d.sections[0]
    for element in (d.element,section.footer._element,section.header._element):
     self.assertTrue(all(not re.search('[0-9۰-۹]',node.text or '') for node in element.iter(qn('w:t'))))
    self.assertEqual([x.get(qn('w:instr')) for x in section.footer._element.iter(qn('w:fldSimple'))],['PAGE','NUMPAGES'])
    self.assertAlmostEqual(section.page_width.cm,21,places=2)
    self.assertAlmostEqual(section.page_height.cm,29.7,places=2)
    self.assertIsNotNone(section._sectPr.find(qn('w:pgBorders')))
    self.assertEqual(len(d.tables),3+len(source['groups']))
    self.assertTrue(all(x in ' '.join(c.text for row in d.tables[2].rows for c in row.cells) for x in ('المصحح','المراجع','المدقق')))
    self.assertIn('الصف: الخامس الابتدائي / الشعبة: أ',d.tables[0].cell(0,2).text)
    self.assertIn('التاريخ:',d.tables[0].cell(0,2).text)
    self.assertTrue(any('عرض فني تجريبي فقط' in p.text for p in d.paragraphs))
    self.assertTrue(any('عرض تجريبي فقط' in p.text for p in d.sections[0].footer.paragraphs))
   for idx,g in enumerate(source['groups']):
    ts,tk=student.tables[3+idx],key.tables[3+idx]
    self.assertTrue(ts.cell(0,0).text.startswith('السؤال '))
    for doc_score in (ts.rows[0].cells[-1],tk.rows[0].cells[-1]):
     self.assertEqual(len(doc_score.paragraphs),2)
     self.assertEqual(doc_score.paragraphs[0].text.strip(),'')
     self.assertGreaterEqual(doc_score.paragraphs[0].paragraph_format.line_spacing.pt,15)
     self.assertTrue(doc_score.paragraphs[0]._p.xpath('.//w:pBdr/w:bottom'))
     self.assertEqual(doc_score.paragraphs[1].text.strip(),rp.ar(sums[idx]))
    self.assertEqual(str(ts.rows[0].cells[-1].paragraphs[1].runs[0].font.color.rgb),rp.BLACK)
    self.assertEqual(str(tk.rows[0].cells[-1].paragraphs[1].runs[0].font.color.rgb),rp.RED)
    self.assertEqual(len(ts.rows),1+len(g['items']))
    self.assertEqual(len(tk.rows),len(ts.rows))
    for n,it in enumerate(g['items']):
     rs,rk=ts.rows[n+1],tk.rows[n+1]
     self.assertIsNotNone(rs._tr.get_or_add_trPr().find(qn('w:cantSplit')))
     self.assertEqual(rs.cells[0].text,rp.ar(n+1))
     self.assertEqual(rs.cells[-1].text.strip(),'')
     self.assertIn('درجة',rk.cells[-1].text)
     if it['type']=='matching':
      self.assertTrue(any(str(r.font.color.rgb)==rp.RED for r in rk.cells[-1].paragraphs[-1].runs))
      self.assertTrue(all(str(r.font.color.rgb)!=rp.RED for pp in rs.cells[-1].paragraphs for r in pp.runs))
      ps=rp.matching_pairs(it['answer']);order=rp.matching_order(ps);self.assertTrue(all(a!=b for a,b in zip(ps,order)))
      self.assertEqual(len(rs.cells[1].tables),1);self.assertEqual(len(rk.cells[1].tables),1)
      ts2,tk2=rs.cells[1].tables[0],rk.cells[1].tables[0]
      self.assertEqual(len(ts2.rows),len(ps)+1)
      for j,(term,_) in enumerate(ps):
       self.assertIn(rp.display_digits(term),ts2.cell(j+1,0).text)
       self.assertIn(rp.display_digits(order[j][1]),ts2.cell(j+1,2).text)
       self.assertIn(rp.display_digits(order[j][1]),tk2.cell(j+1,2).text)
       self.assertFalse(any(str(r.font.color.rgb)==rp.BLUE for pp in ts2.cell(j+1,2).paragraphs for r in pp.runs))
       self.assertEqual(''.join(r.text for pp in tk2.cell(j+1,2).paragraphs for r in pp.runs if str(r.font.color.rgb)==rp.BLUE),rp.display_digits(order[j][1]))
     else:
      self.assertEqual(str(rk.cells[-1].paragraphs[0].runs[0].font.color.rgb),rp.RED)
      self.assertEqual(str(rs.cells[-1].paragraphs[0].runs[0].font.color.rgb),rp.BLACK)
      self.assertFalse(any(str(r.font.color.rgb)==rp.BLUE for c in rs.cells for p in c.paragraphs for r in p.runs))
      blue=''.join(r.text for c in rk.cells for p in c.paragraphs for r in p.runs if str(r.font.color.rgb)==rp.BLUE)
      self.assertEqual(rp.norm_chars(blue),rp.norm_chars(rp.display_digits(it['answer'])))
     if it['type']=='multiple-choice':
      self.assertTrue(all(rp.display_digits(op) in rs.cells[1].text for op in it['options']))
   print(f'FRAMED_NATIVE_ROWS_AND_A4_MATCHED_{count}_ITEMS_{pages}_PAGES')
 def test_final_only_header_diff_and_same_native_question_body(self):
  source=model();source['choiceLayout']='inline';source['grade']=5
  source['groups']=[dict(g,items=g['items'][:n]) for g,n in zip(source['groups'],[2,2,2,1,2])]
  for g in source['groups']:
   for i in g['items']: i['mark']='2';i.pop('partMarks',None)
  source['total']='18'
  # Render each actual mode. For the same source, student and key body table
  # text, rows, columns, borders and item marks must be equivalent; final
  # variants alone retain the correction/review header. Page breaks may differ.
  with tempfile.TemporaryDirectory() as path:
   base=Path(path);references={}
   for mode in ['monthly1','monthly2','final-first','final-alternate','final-second']:
    w=base/mode;w.mkdir();sample=copy.deepcopy(source);sample['mode']=mode
    (w/'model.json').write_text(json.dumps(sample,ensure_ascii=False))
    subprocess.run([sys.executable,str(RENDERER/'render-pair.py'),'--template',str(RENDERER/'school-exam-template.docx'),'--work',str(w),'--soffice','soffice'],check=True,timeout=45)
    student,key=Document(w/'student.docx'),Document(w/'key.docx');final=mode.startswith('final-');offset=3 if final else 2
    headers=' '.join(c.text for t in student.tables[:offset] for r in t.rows for c in r.cells)
    for word in ('المصحح','المراجع','المدقق'): self.assertEqual(word in headers,final)
    def geometry(d):
     return [(t._tbl.tblPr.xml,[[c.text for c in r.cells] for r in t.rows]) for t in d.tables[offset:]]
    # Page continuation can split native tables; direct per-mode compact_group
    # uses one implementation. Check no student item marks regardless of pages.
    m,_,_,_,count=rp.parse_model(copy.deepcopy(sample));rp.validate_pdfs(w,count,m)
    self.assertTrue(all('درجة' not in row.cells[-1].text for t in student.tables[offset:] for row in t.rows[1:]))
    self.assertEqual([g['title'] for g in sample['groups']],[g['title'] for g in source['groups']])
    if final not in references:references[final]=(geometry(student),geometry(key))
    elif len(student.tables[offset:])==len(references[final][0]):
     self.assertEqual((geometry(student),geometry(key)),references[final])
 def test_compact_monthly_student_key_and_layout(self):
  for mode,layout in [('monthly1','inline'),('monthly2','stacked')]:
   with self.subTest(mode=mode,layout=layout),tempfile.TemporaryDirectory() as path:
    w=Path(path);source=model();source['mode']=mode;source['choiceLayout']=layout
    source['groups']=[dict(g,items=g['items'][:n]) for g,n in zip(source['groups'],[4,3,2,0,1]) if n]
    for g in source['groups']:
     for i in g['items']:
      i['mark']='2';i.pop('partMarks',None)
    source['total']='20';(w/'model.json').write_text(json.dumps(source,ensure_ascii=False))
    subprocess.run([sys.executable,str(RENDERER/'render-pair.py'),'--template',str(RENDERER/'school-exam-template.docx'),'--work',str(w),'--soffice','soffice'],check=True,timeout=45)
    m,_,_,_,count=rp.parse_model(copy.deepcopy(source));pages,orphan=rp.validate_pdfs(w,count,m)
    self.assertFalse(orphan)
    if layout=='inline':self.assertEqual(pages,1)
    ds,dk=Document(w/'student.docx'),Document(w/'key.docx')
    self.assertEqual(len(ds.tables),2+len(source['groups']))
    self.assertEqual(len(dk.tables),len(ds.tables))
    self.assertFalse(any('المصحح' in c.text or 'المراجع' in c.text or 'المدقق' in c.text for t in ds.tables for row in t.rows for c in row.cells))
    for t,k,g in zip(ds.tables[2:],dk.tables[2:],source['groups']):
     self.assertEqual(len(t.rows),1+len(g['items']))
     for row,kr in zip(t.rows[1:],k.rows[1:]):
      self.assertEqual(row.cells[-1].text.strip(),'')
      self.assertIn('درجة',kr.cells[-1].text)
    if layout=='inline':self.assertEqual(len(ds.tables[2].rows[1].cells[1].tables),1)
    else:self.assertEqual(len(ds.tables[2].rows[1].cells[1].tables),0)
 def test_monthly_five_pairs_exact_wordbank_embedded_fonts(self):
  with tempfile.TemporaryDirectory() as path:
   w=Path(path);source=model();source['mode']='monthly1';source['choiceLayout']='inline'
   source['groups']=[
    {'title':'أكمل الفراغ','items':[item('a','fill-blank','........ هو الماء المتجمد.','الثلج','2'),item('b','fill-blank','تهطل ........ من السحب.','الأمطار','2')],'wordBank':['الأمطار','الثلج']},
    {'title':'التوصيل والمطابقة','items':[item('c','matching','طابق العناصر','الرياح: حركة الهواء؛ المطر: قطرات الماء؛ الثلج: بلورات الجليد؛ الغيم: قطرات في الجو؛ النهار: وقت ظهور الشمس','5',matchingPairMarks=['1']*5)]}
   ];source['total']='9';(w/'model.json').write_text(json.dumps(source,ensure_ascii=False))
   subprocess.run([sys.executable,str(RENDERER/'render-pair.py'),'--template',str(RENDERER/'school-exam-template.docx'),'--work',str(w),'--soffice','soffice'],check=True,timeout=45)
   self.assertEqual(rp.validate_pdfs(w,3,rp.parse_model(copy.deepcopy(source))[0])[0],1)
   ns={'w':W};ns['r']='http://schemas.openxmlformats.org/officeDocument/2006/relationships'
   for kind in ['student','key']:
    with ZipFile(w/(kind+'.docx')) as z:
     font=etree.fromstring(z.read('word/fontTable.xml'))
     for family,prefix,digests in [(rp.FONT,'HaniNaskh',rp.FONT_DIGESTS),(rp.SYMBOL_FONT,'HaniSymbols',rp.SYMBOL_DIGESTS)]:
      for style,digest in digests.items():
       field=font.find('w:font[@w:name="'+family+'"]/w:embed'+style,ns);self.assertIsNotNone(field)
       key=uuid.UUID(field.attrib[qn('w:fontKey')]).bytes[::-1];self.assertEqual(field.attrib[qn('w:subsetted')],'0')
       raw=z.read('word/fonts/'+prefix+style+'.odttf');plain=bytes(v^key[j%16] for j,v in enumerate(raw[:32]))+raw[32:]
       self.assertEqual(hashlib.sha256(plain).hexdigest(),digest)
   import fitz
   with fitz.open(w/'student.pdf') as pdf:
    spans=[sp for b in pdf[0].get_text('dict')['blocks'] for l in b.get('lines',[]) for sp in l['spans']]
    for symbol in ['(',')']:
     self.assertTrue(any(symbol in sp['text'] and 'DejaVu' in sp['font'] for sp in spans),symbol)

   st=Document(w/'student.docx');self.assertEqual(len(st.tables[-1].rows),2)
   self.assertEqual(len(st.tables[-1].rows[1].cells[1].tables[0].rows),6)
 def test_header_blocks_and_wordbank_optional_responsive(self):
  import fitz
  for n,bank_on in [(2,True),(4,True),(5,True),(5,False)]:
   with self.subTest(words=n,show=bank_on),tempfile.TemporaryDirectory() as path:
    w=Path(path);source=model();source['mode']='monthly1';source['schoolName']='مدرسة المثال الابتدائية'
    words=['الثلج','المطر','الرياح','الغيوم','الطقس'][:n]
    group={'title':'أكمل الفراغ','items':[item(str(j),'fill-blank','جملة '+str(j+1)+' تحتاج إلى ........ .',word) for j,word in enumerate(words)]}
    if bank_on:group['wordBank']=words[::-1]
    source['groups']=[group];source['total']=str(n)
    (w/'model.json').write_text(json.dumps(source,ensure_ascii=False))
    subprocess.run([sys.executable,str(RENDERER/'render-pair.py'),'--template',str(RENDERER/'school-exam-template.docx'),'--work',str(w),'--soffice','soffice'],check=True,timeout=45)
    for kind in ['student','key']:
     doc=Document(w/(kind+'.docx'));head=doc.tables[0]
     for ix in (0,2):
      ps=[p for p in head.cell(0,ix).paragraphs if p.text.strip()]
      self.assertTrue(all(p.paragraph_format.left_indent==p.paragraph_format.right_indent for p in ps))
     nested=doc.tables[2].cell(0,0).tables
     self.assertEqual(len(nested),int(bank_on))
     if bank_on:self.assertEqual(len(nested[0].rows),1);self.assertEqual(len(nested[0].columns),n+(1 if n<=3 else 0))
     with fitz.open(w/(kind+'.pdf')) as pdf:
      self.assertEqual(len(pdf),1);lines=[l for b in pdf[0].get_text('dict')['blocks'] for l in b.get('lines',[]) if 55<l['bbox'][1]<110]
      for side,expected in ((lambda l:l['bbox'][0]>350,4),(lambda l:l['bbox'][2]<240,3)):
       # LibreOffice may split a single RTL line into several glyph spans.
       ends_by_y={}
       for l in sorted((l for l in lines if side(l)),key=lambda l:l['bbox'][1]):
        y=l['bbox'][1];baseline=next((b for b in ends_by_y if abs(b-y)<1.2),y)
        ends_by_y[baseline]=max(ends_by_y.get(baseline,0),l['bbox'][2])
       ends=list(ends_by_y.values())[:expected];self.assertEqual(len(ends),expected)
       self.assertLess(max(ends)-min(ends),2.5)

 def test_choice_spacing_is_small_and_local_to_multiple_choice(self):
  for mode,layout in [('monthly1','inline'),('final-first','stacked')]:
   with self.subTest(mode=mode,layout=layout),tempfile.TemporaryDirectory() as path:
    w=Path(path);source=model();source['mode']=mode;source['choiceLayout']=layout
    source['groups']=[dict(g,items=g['items'][:n]) for g,n in zip(source['groups'],[3,3,2,1,1])]
    for g in source['groups']:
     for i in g['items']:i['mark']='2' if mode=='monthly1' else '4';i.pop('partMarks',None)
    # Force long options onto two real rows when the teacher chooses inline.
    options=['الاختيار الأول يشمل وصفاً مطولاً للمفهوم','الاختيار الثاني يتضمن شرحاً مختلفاً للمفهوم','الاختيار الثالث يحمل وصفاً مطولاً آخر','الاختيار الرابع يشمل توضيحاً مفصلاً للمفهوم']
    for i in source['groups'][0]['items']:i['options']=options;i['answer']=options[1];i.pop('rubric',None)
    source['total']='20' if mode=='monthly1' else '40';(w/'model.json').write_text(json.dumps(source,ensure_ascii=False))
    subprocess.run([sys.executable,str(RENDERER/'render-pair.py'),'--template',str(RENDERER/'school-exam-template.docx'),'--work',str(w),'--soffice','soffice'],check=True,timeout=45)
    parsed,_,_,_,count=rp.parse_model(copy.deepcopy(source));_,orphan=rp.validate_pdfs(w,count,parsed);self.assertFalse(orphan);self.assertEqual(count,10)
    offset=2 if mode=='monthly1' else 3
    for d in (Document(w/'student.docx'),Document(w/'key.docx')):
     mc=d.tables[offset]
     for idx,row in enumerate(mc.rows[1:]):
      expected=4 if idx==0 else rp.CHOICE_ITEM_GAP
      self.assertEqual(row.cells[1].paragraphs[0].paragraph_format.space_before.pt,expected)
      self.assertEqual(row.cells[0].paragraphs[0].paragraph_format.space_before.pt,expected)
      if layout=='inline':
       t=row.cells[1].tables[0];self.assertEqual(len(t.rows),1);self.assertEqual(len(t.columns),4)
       gap=t._tbl.tblPr.find(qn('w:tblCellMar')).find(qn('w:top'))
       self.assertEqual(int(gap.get(qn('w:w'))),int(rp.CHOICE_ROW_GAP*20))
      else:
       self.assertTrue(all(p.paragraph_format.space_before.pt==rp.CHOICE_ROW_GAP for p in row.cells[1].paragraphs[1:5]))
     # True/false row spacing is untouched (including the original 4pt lead).
     tf=d.tables[offset+1]
     self.assertEqual(tf.rows[1].cells[1].paragraphs[0].paragraph_format.space_before.pt,4)
     self.assertEqual(tf.rows[2].cells[1].paragraphs[0].paragraph_format.space_before.pt,0)
    print('MULTIPLE_CHOICE_LOCAL_SPACING_AND_ALL_FIVE_TYPES_A4_PASS',mode,layout)
 def test_long_monthly_never_leaves_last_item_or_conclusion_alone(self):
  with tempfile.TemporaryDirectory() as path:
   w=Path(path);source=model();source['mode']='monthly1';source['choiceLayout']='inline';source['grade']=2
   source['groups']=[
    {'title':'صح أو خطأ','items':[item('tf'+str(i),'true-false','العدد '+str(i)+' أكبر من ٢.','صح' if i>2 else 'خطأ') for i in range(1,9)]},
    {'title':'اختر الإجابة الصحيحة','items':[item('mc'+str(i),'multiple-choice','ما ناتج جمع '+str(i)+' و٣؟',str(i+3),options=[str(i+1),str(i+3),str(i+5)],**({'visual':{'kind':'clock','hour':3}} if i==1 else {})) for i in range(1,12)]},
    {'title':'أكمل الفراغ','items':[item('last','fill-blank','الساعة الواحدة تساوي ........ دقيقة.','60')]}
   ]
   source['total']='20';(w/'model.json').write_text(json.dumps(source,ensure_ascii=False))
   subprocess.run([sys.executable,str(RENDERER/'render-pair.py'),'--template',str(RENDERER/'school-exam-template.docx'),'--work',str(w),'--soffice','soffice'],check=True,timeout=45)
   m,_,_,_,n=rp.parse_model(copy.deepcopy(source))
   with rp.fitz.open(w/'key.pdf') as d:
    counts=rp.page_tail_counts(d,m)
    self.assertEqual(sum(counts.values()),20);self.assertTrue(rp.page_tail_ok(d,m,n))
    self.assertTrue(all(counts.get(i,0)>0 for i in range(len(d))))
    if len(d)>1:self.assertGreaterEqual(counts[len(d)-1],2)
    self.assertTrue(rp.conclusion_on_page(d,len(d)-1))
   with rp.fitz.open(w/'student.pdf') as d:self.assertTrue(rp.conclusion_on_page(d,len(d)-1))
   print('LONG_MONTHLY_FULL_ROWS_AND_CONCLUSION_PASS')
 def test_unbreakable_item_refused(self):
  with tempfile.TemporaryDirectory() as path:
   w=Path(path);m=model();m['groups']=[{'title':'أجب','items':[item('long','short-answer','ا'*850,'قصير')]}];m['total']='1'
   (w/'model.json').write_text(json.dumps(m,ensure_ascii=False))
   result=subprocess.run([sys.executable,str(RENDERER/'render-pair.py'),'--template',str(RENDERER/'school-exam-template.docx'),'--work',str(w),'--soffice','soffice'],capture_output=True,text=True,timeout=45)
   self.assertNotEqual(result.returncode,0);self.assertIn('Unbreakable text too wide',result.stderr)
   self.assertFalse((w/'student.pdf').exists())
if __name__=='__main__':unittest.main()
