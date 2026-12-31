#!/usr/bin/env python3
"""Renders original Al-Hani template in an isolated temporary directory.
Only trusted service code can call this. Model is data, never executable.
No signing, storage, or external actions."""
from pathlib import Path
from argparse import ArgumentParser
from decimal import Decimal,InvalidOperation
from collections import Counter
from copy import deepcopy
import json,re,sys,subprocess,os,unicodedata,hashlib,itertools,uuid
import fitz
from PIL import Image, ImageFont,ImageDraw
from io import BytesIO
from docx import Document
from docx.shared import Pt,Cm,RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT,WD_CELL_VERTICAL_ALIGNMENT,WD_TABLE_DIRECTION,WD_ROW_HEIGHT_RULE
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.table import Table
from docx.text.paragraph import Paragraph
from docx.text.run import Run
from docx.opc.part import Part
from docx.opc.packuri import PackURI
from docx.opc.constants import RELATIONSHIP_TYPE as RT
from lxml import etree

BLACK='000000';RED='B91C1C';BLUE='174EA6'
FONT='Noto Naskh Arabic';WIDTH=16.5
GRID='718096';LIGHT='F4F7F8';HEADER='EAF0F3'
NUMBER_WIDTH=.85;MARK_WIDTH=2.05;ANSWER_WIDTH=2.85
CHOICE_ROW_GAP=2.5;CHOICE_ITEM_GAP=3
NUMS=str.maketrans('0123456789.','٠١٢٣٤٥٦٧٨٩٫')
DISPLAY_NUMS=str.maketrans('0123456789۰۱۲۳۴۵۶۷۸۹','٠١٢٣٤٥٦٧٨٩٠١٢٣٤٥٦٧٨٩')
LETTERS='أبجدهوزحطيكلمنسعفصقرشتثخذضظغ'
GRADE_NAMES={'1':'الأول الابتدائي','2':'الثاني الابتدائي','3':'الثالث الابتدائي','4':'الرابع الابتدائي','5':'الخامس الابتدائي','6':'السادس الابتدائي'}
MODES={
'monthly1':'الاختبار الشهري التحريري – الفترة الأولى',
'monthly2':'الاختبار الشهري التحريري – الفترة الثانية',
'final-first':'الاختبار النهائي للفصل الدراسي ({term}) – الدور (الأول)',
'final-alternate':'الاختبار النهائي للفصل الدراسي ({term}) – الدور (الأول – بديل)',
'final-second':'الاختبار النهائي للفصل الدراسي ({term}) – الدور (الثاني)',
'diagnostic':'قياس تشخيصي لنواتج التعلم',
'remedial-pre':'القياس القبلي للخطة العلاجية',
'remedial-post':'القياس البعدي للخطة العلاجية',
'nafis':'تدريب مدرسي مستقل وفق نواتج نافس',
'worksheet':'ورقة تدريب للخطة العلاجية',
'skill':'ورقة نشاط مهاري – تقويم تكويني دون درجات'}
TYPES={'true-false','multiple-choice','fill-blank','matching','short-answer','performance'}
def need(ok,why):
 if not ok: raise ValueError(why)
def clean(x,n,field):
 need(isinstance(x,str) and bool(x.strip()) and len(x)<=n, 'Invalid '+field)
 # Preserve teacher-authored text as plain text, strip no data silently.
 need(not any(unicodedata.category(c) in ('Cc','Cf') and c not in '\n\t' for c in x),'Invalid control character')
 return x.strip()
def dec(x):
 need(not isinstance(x,bool),'Invalid point value')
 try: n=Decimal(str(x))
 except (InvalidOperation,ValueError):raise ValueError('Invalid point value')
 need(n.is_finite() and n>0 and n<=1000 and n.as_tuple().exponent>=-3,'Invalid exact point value')
 return n
def ar(x):
 if isinstance(x,Decimal): x=format(x.normalize(),'f')
 return str(x).translate(NUMS)

def display_digits(text):
 # Localize display only: stored questions, numerical marks, part positions
 # and pairing order are unchanged; punctuation and maths operators stay intact.
 return text.translate(DISPLAY_NUMS)

def part_positions(prompt,raw,overall):
 # Every published subpart label must already exist, exactly once, in the
 # teacher-reviewed prompt. A private rubric criterion cannot be turned into
 # a new student instruction or leaked by inventing a missing subpart.
 if raw is None:return []
 need(isinstance(raw,list) and 1<=len(raw)<=16,'Invalid explicit subpart marks')
 parts=[];labels=set();sum_points=Decimal(0)
 for p in raw:
  need(isinstance(p,dict),'Invalid marked subpart')
  value=dec(p.get('mark'));name=clean(p.get('label'),400,'subpart label')
  need(name not in labels,'Duplicate marked subpart label');labels.add(name)
  pat=(r'(?<![\w])' if name[0].isalnum() else '')+re.escape(name)+(r'(?![\w])' if name[-1].isalnum() else '')
  hits=list(re.finditer(pat,prompt))
  # A one-character label is only meaningful as an enumerator when followed
  # by closing punctuation (e.g. أ) / أ- / أ: / (أ)).
  if len(name)==1 and name.isalnum():
   hits=[h for h in hits if re.match(r'\s*[)）.：:\-–ـ]',prompt[h.end():])]
  need(len(hits)==1,'Marked subpart label missing or ambiguous in approved prompt')
  hit=hits[0];end=hit.end()
  # Keep original punctuation with the label (never insert inside (أ)).
  tail=re.match(r'\s*[)）.：:\-–ـ]',prompt[end:])
  if tail:end+=tail.end()
  parts.append((hit.start(),end,value))
  sum_points+=value
 parts.sort()
 need(all(parts[i][1]<=parts[i+1][0] for i in range(len(parts)-1)),'Overlapping marked subparts')
 need(sum_points==overall,'Subpart marks do not add up to item mark')
 return parts

def matching_pairs(raw):
 # Legacy text is accepted only when every pair is explicit. No inference
 # from question wording, no guessed distractors or Internet content.
 if isinstance(raw,dict):pairs=list(raw.items())
 elif isinstance(raw,list):
  pairs=[]
  for row in raw:
   if isinstance(row,(tuple,list)) and len(row)==2:pairs.append(row)
   elif isinstance(row,dict) and set(row)=={'term','definition'}:pairs.append((row['term'],row['definition']))
   elif isinstance(row,str) and ('|' in row or ':' in row):
    pairs.append(row.split('|' if '|' in row else ':',1))
   else:raise ValueError('Matching requires explicit term | definition pairs')
 elif isinstance(raw,str):return matching_pairs([p.strip() for p in raw.split('؛') if p.strip()])
 else:raise ValueError('Invalid matching pairs')
 need(2<=len(pairs)<=6,'Matching requires 2–6 explicit pairs')
 pairs=[(clean(a,120,'matching term'),clean(b,120,'matching definition')) for a,b in pairs]
 def norm(x):return re.sub(r'\s+',' ',unicodedata.normalize('NFKC',display_digits(x))).strip()
 need(len({norm(a) for a,b in pairs})==len(pairs) and len({norm(b) for a,b in pairs})==len(pairs),'Ambiguous matching pairs')
 return pairs
def matching_order(pairs):
 # One deterministic non-identity rotation. No answer is aligned with its term.
 perms=[ix for ix in itertools.permutations(range(len(pairs))) if all(j!=v for j,v in enumerate(ix))]
 index=int(hashlib.sha256(json.dumps(pairs,ensure_ascii=False).encode()).hexdigest()[:8],16)%len(perms)
 return [pairs[j] for j in perms[index]]
def parse_model(m):
 need(isinstance(m,dict),'Invalid model')
 for k,n in [('schoolName',100),('academicYear',30),('grade',40),('subject',50),('variantCode',12)]:
  m[k]=clean(str(m.get(k,'')),n,k)
 if m.get('section') is not None:m['section']=clean(str(m['section']),40,'section')
 need(isinstance(m.get('trialOnly',False),bool),'Invalid trial marker')
 sem=str(m.get('semester',''))
 term={'1':'الأول','2':'الثاني','الأول':'الأول','الثاني':'الثاني','first':'الأول','second':'الثاني','١':'الأول','٢':'الثاني'}.get(sem)
 need(term,'Invalid semester')
 mode=m.get('mode');need(mode in MODES,'Unsupported mode')
 need(m.get('choiceLayout','stacked') in (('stacked','inline','single-row') if mode.startswith('monthly') else ('stacked','inline')),'Invalid multiple-choice layout')
 need(mode!='final-second' or term=='الثاني','Second round not permitted for first term')
 minutes=m.get('minutes')
 need(isinstance(minutes,int) and not isinstance(minutes,bool) and 1<=minutes<=360,'Invalid duration')
 qualitative=mode=='skill'
 if m.get('trialPeriod') is not None:need(m.get('trialOnly') is True and mode=='skill' and m.get('trialPeriod')=='monthly1' and str(m['grade']) in ('1','2') and m['subject'].replace('ال','',1)=='علوم','Trial period label is only for early-grade science without numerical scores')
 if qualitative:need(m.get('total') is None,'Qualitative worksheet must not have points')
 total=Decimal(0) if qualitative else dec(m.get('total'));seen=set();groups=m.get('groups')
 need(isinstance(groups,list) and 1<=len(groups)<=30,'Invalid question groups')
 sums=[]; count=0
 for g in groups:
  g['title']=clean(g.get('title'),240,'question title')
  need(isinstance(g.get('items'),list) and 1<=len(g['items'])<=50,'Invalid item list')
  points=Decimal(0)
  for i in g['items']:
   count+=1
   need(i.get('type') in TYPES,'Unsupported item type')
   iid=clean(str(i.get('id','')),100,'item id')
   need(iid not in seen,'Duplicate item id');seen.add(iid)
   i['prompt']=clean(i.get('prompt'),900,'item prompt')
   i['answer']=clean(i.get('answer'),900,'item answer')
   if i['type']=='matching':
    need(not i.get('visual'),'Matching visuals require reviewed pair-specific images')
    i['matchPairs']=matching_pairs(i.get('matchingPairs',i['answer']))
    i['matchKeyText']=''.join(str(i['matchPairs'].index(pair)+1) for pair in matching_order(i['matchPairs'])) if mode.startswith('monthly') else ''.join(b for a,b in matching_order(i['matchPairs']))
   if i.get('rubric') is not None and i['rubric']!='':
    i['rubric']=clean(i['rubric'],500,'rubric')
   if qualitative:need(i['type']=='performance' and i.get('mark') is None and i.get('partMarks') is None,'Qualitative worksheet cannot contain grades')
   i['markValue']=Decimal(0) if qualitative else dec(i.get('mark'));points+=i['markValue']
   i['partPositions']=[] if qualitative else part_positions(i['prompt'],i.get('partMarks'),i['markValue'])
   if i['type']=='matching' and (mode.startswith('monthly') or mode.startswith('final-')) and i.get('matchingPairMarks') is not None:
    vals=i['matchingPairMarks'];need(isinstance(vals,list) and len(vals)==len(i['matchPairs']),'Invalid matching pair marks');i['pairMarks']=[dec(v) for v in vals];need(sum(i['pairMarks'])==i['markValue'],'Matching pair marks do not sum to group mark')
   if i['type']=='matching' and not i['partPositions']:
    quant=i['markValue']*1000
    if quant%len(i['matchPairs'])==0 and quant>=len(i['matchPairs']):i['matchingPerPair']=i['markValue']/len(i['matchPairs'])
   options=i.get('options') or []
   need(isinstance(options,list) and len(options)<=10,'Invalid options')
   opts=[]
   for j,o in enumerate(options):
    if isinstance(o,str):opts.append(clean(o,240,'option'))
    elif isinstance(o,dict):opts.append(clean(o.get('text'),240,'option'))
    else: raise ValueError('Invalid option')
   need(i['type']!='multiple-choice' or len(opts)>=2,'Multiple choice needs options')
   if i['type']=='multiple-choice':need(len({display_digits(' '.join(o.split())) for o in opts})==len(opts),'Choice options become ambiguous when numerals are localized')
   i['displayOptions']=opts
  sums.append(points)
 need(count<=150 and sum(sums)==total,'Allocated marks do not match requested total')
 return m,term,total,sums,count

def setp(p,t):
 t=display_digits(t)
 if p.runs:p.runs[0].text=t
 else:p.add_run(t)
 for r in p.runs[1:]:r.text=''
def setcell(c,t):
 setp(c.paragraphs[0],t)
def color_run(r,color):r.font.color.rgb=RGBColor.from_string(color)
def mark_cell(c,t,key):
 setcell(c,t);color_run(c.paragraphs[0].runs[0],RED if key else BLACK)
def append_like(p,prev,text,color):
 el=deepcopy(prev._r);p._p.append(el);r=Run(el,p);r.text=display_digits(text);color_run(r,color);return r
def mark_para(p,prefix,value,key):
 setp(p,prefix);append_like(p,p.runs[0],value,RED if key else BLACK)
def rtl_para(p,center=False,keep=False,size=11,line=17):
 p.alignment=WD_ALIGN_PARAGRAPH.CENTER if center else WD_ALIGN_PARAGRAPH.LEFT
 pp=p._p.get_or_add_pPr()
 if pp.find(qn('w:bidi')) is None: pp.append(OxmlElement('w:bidi'))
 f=p.paragraph_format;f.space_before=Pt(0);f.space_after=Pt(0);f.line_spacing=Pt(line);f.keep_with_next=keep;f.keep_together=True
 return p
def add_run(p,text,color=BLACK,bold=False,size=11):
 r=p.add_run(display_digits(text));r.font.name=FONT;r.font.size=Pt(size);r.bold=bold;color_run(r,color)
 pr=r._r.get_or_add_rPr()
 f=pr.rFonts
 if f is not None:
  for k in ['cs','eastAsia']:f.set(qn('w:'+k),FONT)
 if pr.find(qn('w:rtl')) is None: pr.append(OxmlElement('w:rtl'))
 if bold:
  bcs=OxmlElement('w:bCs');bcs.set(qn('w:val'),'1');pr.append(bcs)
 a=OxmlElement('w:szCs');a.set(qn('w:val'),str(int(size*2)));pr.append(a)
 return r
def keep_table(t):
 for row in t.rows:
  trPr=row._tr.get_or_add_trPr();cs=OxmlElement('w:cantSplit');trPr.append(cs)
  for c in row.cells:
   for p in c.paragraphs:p.paragraph_format.keep_with_next=True
def xml_attr(el,tag,value):el.set(qn('w:'+tag),str(value))
def set_borders(parent,tag,rows,color=GRID,size=5):
 old=parent.find(qn('w:'+tag))
 if old is not None:parent.remove(old)
 b=OxmlElement('w:'+tag)
 for side in rows:
  e=OxmlElement('w:'+side);xml_attr(e,'val','single');xml_attr(e,'sz',size);xml_attr(e,'color',color);b.append(e)
 parent.append(b)
def shade(cell,color=LIGHT):
 pr=cell._tc.get_or_add_tcPr();old=pr.find(qn('w:shd'))
 if old is not None:pr.remove(old)
 e=OxmlElement('w:shd');xml_attr(e,'val','clear');xml_attr(e,'fill',color);pr.append(e)
def set_cell_margin(t,top=35,bottom=35,start=65,end=65):
 pr=t._tbl.tblPr;old=pr.find(qn('w:tblCellMar'))
 if old is not None:pr.remove(old)
 e=OxmlElement('w:tblCellMar')
 # left/right supported consistently by older Word & Writer.
 for k,v in [('top',top),('bottom',bottom),('left',start),('right',end)]:
  x=OxmlElement('w:'+k);xml_attr(x,'w',v);xml_attr(x,'type','dxa');e.append(x)
 pr.append(e)
def set_table(t,widths,frame=True):
 t.autofit=False;t.alignment=WD_TABLE_ALIGNMENT.CENTER;t.table_direction=WD_TABLE_DIRECTION.RTL
 for j,width in enumerate(widths):t.columns[j].width=Cm(width)
 for row in t.rows:
  for j,c in enumerate(row.cells):c.width=Cm(widths[j]);c.vertical_alignment=WD_CELL_VERTICAL_ALIGNMENT.TOP
 set_cell_margin(t)
 if frame:set_borders(t._tbl.tblPr,'tblBorders',['top','bottom','left','right','insideH','insideV'])
 return t
def row_keep(row):
 tr=row._tr.get_or_add_trPr()
 if tr.find(qn('w:cantSplit')) is None:tr.append(OxmlElement('w:cantSplit'))
def scale_template_table(t):
 # Keep template cell merges and identity layout; scale native grid and every
 # unique cell width to the same reference content width.
 previous=sum(c.width.cm for c in t.columns);ratio=WIDTH/previous
 for c in t.columns:c.width=Cm(c.width.cm*ratio)
 for row in t.rows:
  for tc in row._tr.tc_lst:
   pr=tc.get_or_add_tcPr();w=pr.find(qn('w:tcW'))
   if w is not None and w.get(qn('w:type'))=='dxa':xml_attr(w,'w',round(int(w.get(qn('w:w')))*ratio))
 row_keep(t.rows[0])
def score_table_format(t):
 widths=[1.6,1.9,1.4,2.2,1.6,1.4,1.6,1.4,1.7,1.7]
 need(abs(sum(widths)-WIDTH)<.01,'Invalid score ledger width')
 for j,width in enumerate(widths):t.columns[j].width=Cm(width)
 for row in t.rows:
  row.height=Pt(13);row.height_rule=WD_ROW_HEIGHT_RULE.AT_LEAST
  pos=0
  for tc in row._tr.tc_lst:
   pr=tc.get_or_add_tcPr();sp=pr.find(qn('w:gridSpan'));n=int(sp.get(qn('w:val'))) if sp is not None else 1
   w=pr.find(qn('w:tcW'))
   if w is not None:xml_attr(w,'w',round(sum(widths[pos:pos+n])*567));xml_attr(w,'type','dxa')
   pos+=n
  row_keep(row)
  for c in row.cells:
   for para in c.paragraphs:
    para.paragraph_format.line_spacing=Pt(13)
    para.paragraph_format.space_before=Pt(0);para.paragraph_format.space_after=Pt(0)
    for run in para.runs:
     run.font.size=Pt(9)
     pr=run._r.get_or_add_rPr();sz=pr.find(qn('w:szCs'))
     if sz is not None:xml_attr(sz,'val',18)
 set_cell_margin(t,top=14,bottom=14,start=40,end=40)
def page_frame(d):
 # Reference has a clean fine black page frame, content inset inside it.
 # This is a Word section property, not an overlay on the resulting PDF.
 for section in d.sections:
  section.left_margin=Cm(2.25);section.right_margin=Cm(2.25)
  section.top_margin=Cm(1.80);section.bottom_margin=Cm(1.80)
  sect=section._sectPr;old=sect.find(qn('w:pgBorders'))
  if old is not None:sect.remove(old)
  b=OxmlElement('w:pgBorders');xml_attr(b,'offsetFrom','page');xml_attr(b,'display','allPages')
  for side in ('top','left','bottom','right'):
   e=OxmlElement('w:'+side);xml_attr(e,'val','single');xml_attr(e,'sz',8);xml_attr(e,'space',31);xml_attr(e,'color',BLACK);b.append(e)
  # Preserve schema ordering relative to later section properties.
  margin=sect.find(qn('w:pgMar'));margin.addnext(b)
 for shape in d.inline_shapes:
  if shape.width.cm>3.4:
   ratio=3.4/shape.width.cm;shape.width=Cm(3.4);shape.height=round(shape.height*ratio)
def label(n): return LETTERS[n] if n<len(LETTERS) else ar(n+1)
FONT_DIR=Path(__file__).resolve().parents[2]/'clean-v5/fonts'
FONT_PATH=str(FONT_DIR/'NotoNaskhArabic-Regular.ttf')
FONT_DIGESTS={'Regular':'8c67eaa2f0086872628fc3f7f760386f83c8be5c5e9a1ba3a38891237b2ac7cb','Bold':'b5cbcb561b4b540ff11d7b6934577dbbbbb9e1d152d47f6f31f19176d58ff39c'}
SYMBOL_FONT='DejaVu Sans'
SYMBOL_DIGESTS={'Regular':'57f73e11f51999432bf7ab22ce55b6f945d5eca1bf824404cfa9ec2e3718c84e','Bold':'a4c5bc453ca281d90ea079e596da7ae0dfeb5777497c29ec254e76d97ff6f890'}
# Exact intersection of the two bundled Naskh cmap tables (verified in tests).
# Latin punctuation and operators are absent; never use the symbol face for
# Arabic letters covered by Naskh.
NASKH_RANGES=((0,0),(13,13),(32,33),(44,44),(46,46),(48,58),(160,160),(171,171),(187,187),(1536,1540),(1542,1563),(1566,1791),(1872,1919),(2208,2208),(2210,2220),(2276,2302),(8203,8209),(8271,8271),(9676,9676),(11841,11841),(64336,64449),(64467,64831),(64848,64911),(64914,64967),(65008,65021),(65136,65140),(65142,65276),(65279,65279))
def face_for_char(c):
 return FONT if c.isspace() or unicodedata.category(c)=='Cf' or any(lo<=ord(c)<=hi for lo,hi in NASKH_RANGES) else SYMBOL_FONT
def face_groups(value):
 return [(face,''.join(chars)) for face,chars in itertools.groupby(value,face_for_char)]
F=ImageFont.truetype(FONT_PATH,44)
SF=ImageFont.truetype(str(FONT_DIR/'DejaVuSans-Regular.ttf'),44)
def text_length(value,direction='rtl'):
 return sum((F if family==FONT else SF).getlength(text,direction=direction) for family,text in face_groups(value))
def wrap_text(x,limit=1400):
 out=[]
 for segment in display_digits(x).replace('\t',' ').splitlines():
  words=segment.split()
  if not words:out.append('');continue
  row=''
  for w in words:
   need(text_length(w)<=limit,'Unbreakable text too wide')
   candidate=(row+' '+w).strip()
   if row and text_length(candidate)>limit:
    out.append(row);row=w
   else:row=candidate
  out.append(row)
 return out or ['']
def newpara(cell,text,color=BLACK,bold=False,initial=False,keep=False,center=False,line=15):
 p=cell.paragraphs[0] if initial else cell.add_paragraph()
 rtl_para(p,center,keep,line=line);add_run(p,text,color,bold);return p
def cell_para(cell,initial=False,center=False,keep=False,line=15):
 p=cell.paragraphs[0] if initial else cell.add_paragraph()
 rtl_para(p,center,keep,line=line)
 return p
def narrow_limit(cm):return int((cm*72/2.54-8)*4*.93)
def group_header(d,g,idx,points,key,qualitative=False):
 # Same frame / left two-cell score box as reference. Heading remains at
 # approved 12pt for strict PDF position verification.
 widths=[WIDTH-1.30,1.30]
 t=set_table(d.add_table(rows=2,cols=2),widths)
 title=t.cell(0,0).merge(t.cell(1,0));title.vertical_alignment=WD_CELL_VERTICAL_ALIGNMENT.CENTER
 shade(title,HEADER);p=title.paragraphs[0];rtl_para(p,keep=True,line=18);add_run(p,'السؤال '+ar(idx)+': '+g['title'],BLACK,True,12)
 for row in t.rows:row_keep(row)
 for r,value in ([(0,' '),(1,'وصف')] if qualitative else [(0,ar(points) if key else ' '),(1,ar(points))]):
  c=t.cell(r,1);shade(c,HEADER if r==1 else 'FFFFFF');c.vertical_alignment=WD_CELL_VERTICAL_ALIGNMENT.CENTER
  newpara(c,value,RED if key else BLACK,True,initial=True,keep=True,center=True,line=15)
 keep_table(t)
 return t
def same_text(a,b):return ' '.join(a.split())==' '.join(b.split())
def item_rubric(item):
 rub=item.get('rubric') or ''
 # Objective rubrics that just repeat the answer need not be printed twice;
 # all distinctive guidance remains private and has paired reserved space.
 if same_text(rub,item['answer']):return ''
 # These fixed categorical phrases repeat exactly the asserted truth value,
 # so they are not a separate explanatory rubric. Never remove other prose.
 if item['type']=='true-false':
  truth={'صح','صحيح','true'};falsehood={'خطأ','خاطئ','false'}
  if item['answer'] in truth and rub.strip() in ('العبارة صحيحة','عبارة صحيحة'):return ''
  if item['answer'] in falsehood and rub.strip() in ('العبارة خاطئة','عبارة خاطئة','العبارة غير صحيحة','عبارة غير صحيحة','العبارة خطأ','عبارة خطأ'):return ''
 return rub
def item_prompt(p,item,key):
 cursor=0
 for _,end,value in item['partPositions']:
  add_run(p,item['prompt'][cursor:end],BLACK)
  add_run(p,' ('+ar(value)+' درجة)\u00a0',RED if key else BLACK,True)
  cursor=end
 add_run(p,item['prompt'][cursor:],BLACK)
def response_rule(p,comfortable=False):
 pr=p._p.get_or_add_pPr();b=OxmlElement('w:pBdr')
 for side in ('bottom','between'):
  e=OxmlElement('w:'+side);xml_attr(e,'val','dotted');xml_attr(e,'sz',5);xml_attr(e,'space',1);xml_attr(e,'color','76808B' if comfortable else 'A0A8B3');b.append(e)
 pr.append(b)
def inline_fill(item):
 # The single reviewed completion is written directly in the question.
 # Reserve a comfortable, proportional blank; do not create another answer
 # cell or writing line far from the sentence.
 prompt=item['prompt'];answer=item['answer']
 hits=list(re.finditer(r'(?:[._]{3,}|…+|⋯+)',prompt))
 need(len(hits)<=1,'Use one answer blank per completion item')
 if hits:before,after=prompt[:hits[0].start()],prompt[hits[0].end():]
 else:before,after=prompt.rstrip()+'  ',''
 if after.strip()=='.':after='' # avoid a stray dot beyond the blank
 target=max(text_length('.'*28),text_length(display_digits(answer))*1.35+text_length('  '))
 dots=max(28,min(62,int(target/max(1,text_length('.'))+1)))
 blank='.'*dots
 missing=max(0,text_length(blank)-text_length(display_digits(answer)))
 pad=' '*max(0,min(35,round(missing/max(1,text_length(' ')))))
 return before,after,blank,answer,pad

def answer_area(cell,item,key,width,initial=False,compact=False,comfortable=False):
 ans=wrap_text(item['answer'],narrow_limit(width))
 slots=max(len(ans),len(item['partPositions']),2 if item['type'] in ('short-answer','performance') and not compact and not comfortable else 1)
 need(slots<=18,'Item answer too tall for one page')
 # Both variants have the same number of writing lines; on the answer key
 # the reviewed answer occupies those corresponding lines in blue.
 for k in range(slots):
  text=ans[k] if k<len(ans) else ' '
  if compact:
   blank='(       )' if item['type']=='true-false' else '................'
   p=newpara(cell,text if key else blank,BLUE if key and k<len(ans) else BLACK,False,initial=initial and k==0,center=True,line=15)
  else:
   p=newpara(cell,text if key else ' ',BLUE if key and k<len(ans) else BLACK,False,initial=initial and k==0,line=21 if comfortable else 19)
   if comfortable:
    p.paragraph_format.space_before=Pt(4 if k==0 else 2)
    p.paragraph_format.space_after=Pt(3)
   response_rule(p,comfortable)
 return slots
def add_rubric(cell,item,key,width,qualitative=False):
 rub=item_rubric(item)
 if not rub:return 0
 lines=wrap_text(rub,narrow_limit(width))
 need(len(lines)<=14,'Rubric too tall for one page')
 newpara(cell,('مستويات الأداء:' if qualitative else 'سلم التصحيح:') if key else ' ',RED if key else BLACK,True,line=15)
 for text in lines:newpara(cell,text if key else ' ',BLACK,False,line=15)
 return len(lines)+1
def visual_image(spec,compact=False):
 # Draw from an allowlisted data grammar, never input SVG, external files or URLs.
 need(isinstance(spec,dict),'Invalid visual spec')
 kind=spec.get('kind')
 w,h=900,390
 if kind=='count' and isinstance(spec.get('groups'),list) and spec['groups'] and all(type(n)==int for n in spec['groups']) and max(spec['groups'])<=10:h=200
 im=Image.new('RGB',(w,h),'white')
 d=ImageDraw.Draw(im)
 ink='#171717'
 def picture(name):
  need(name in ('orange','apple','book','pencil','door','eye','camel','fish','duck'),'Unknown original picture')
  path=Path(__file__).resolve().parents[2]/'clean-v5'/('assessment-picture-'+name+'.jpg')
  need(path.is_file(),'Original educational picture missing')
  return Image.open(path).convert('RGB')
 def paste_picture(name,cx,cy,maxwidth,maxheight):
  photo=picture(name);photo.thumbnail((int(maxwidth),int(maxheight)));im.paste(photo,(round(cx-photo.width/2),round(cy-photo.height/2)))
 def fruit(cx,cy,r,name):
  if not name:
   d.ellipse((cx-r,cy-r,cx+r,cy+r),outline=ink,width=4,fill='#E9E9E9');return
  paste_picture(name,cx,cy,r*2+12,r*2+12)
 if kind=='count':
  groups=spec.get('groups')
  need(set(spec) in ({'kind','groups'},{'kind','groups','fruit'}) and spec.get('fruit') in (None,'orange','apple') and isinstance(groups,list) and 1<=len(groups)<=2 and all(type(n)==int and 1<=n<=20 for n in groups),'Invalid count visual')
  for i,n in enumerate(groups):
   x0=22+i*460 if len(groups)==2 else 240
   if not compact or len(groups)>1:d.rounded_rectangle((x0,16,x0+418,h-18),radius=12,outline='#A3AEB7' if compact else ink,width=3 if compact else 5)
   for j in range(n):
    cx=x0+50+(j%5)*78;cy=64+(j//5)*82
    fruit(cx,cy,27,spec.get('fruit'))
 elif kind=='subtract':
  total,removed=spec.get('total'),spec.get('removed')
  need(set(spec) in ({'kind','total','removed'},{'kind','total','removed','fruit'}) and spec.get('fruit') in (None,'orange','apple') and type(total)==int and type(removed)==int and 2<=total<=20 and 1<=removed<total,'Invalid subtraction visual')
  if not compact:d.rounded_rectangle((72,16,828,370),radius=25,outline=ink,width=5)
  for j in range(total):
   cx=145+(j%10)*68;cy=112+(j//10)*142
   fruit(cx,cy,26,spec.get('fruit'))
   if j<removed:
    d.line([(cx-28,cy-28),(cx+28,cy+28)],fill=ink,width=7)
    d.line([(cx+28,cy-28),(cx-28,cy+28)],fill=ink,width=7)
 elif kind=='weather':
  need(set(spec)=={'kind','target'} and spec.get('target') in ('sun','rain','snow','wind','cloud'),'Invalid weather visual')
  t=spec['target']
  if t=='sun':
   d.ellipse((340,88,560,308),fill='#F6D26A',outline=ink,width=7)
   for a,b in [((450,22),(450,70)),((450,326),(450,370)),((275,198),(323,198)),((577,198),(625,198)),((320,70),(350,101)),((550,295),(580,326)),((320,326),(350,295)),((550,101),(580,70))]:d.line([a,b],fill=ink,width=9)
  elif t=='wind':
   for y in (95,190,285):
    d.line([(230,y),(650,y)],fill=ink,width=13)
    d.arc((600,y-72,700,y+28),180,350,fill=ink,width=13)
  else:
   d.rounded_rectangle((260,114,652,236),radius=58,fill='#DCE0E3',outline=ink,width=6)
   for box in [(321,58,450,192),(412,28,554,193),(495,74,605,190)]:d.ellipse(box,fill='#DCE0E3',outline=ink,width=6)
   d.rounded_rectangle((276,134,633,219),radius=42,fill='#DCE0E3')
   if t=='rain':
    for x in (320,410,500,590):d.line([(x,259),(x-30,332)],fill='#245988',width=12)
   elif t=='snow':
    for x in (336,450,564):
     y=294
     d.line([(x,y-32),(x,y+32)],fill=ink,width=5)
     d.line([(x-28,y-16),(x+28,y+16)],fill=ink,width=5)
     d.line([(x+28,y-16),(x-28,y+28)],fill=ink,width=5)
 elif kind=='clock':
  import math
  hour=spec.get('hour');need(set(spec)=={'kind','hour'} and type(hour)==int and 1<=hour<=12,'Invalid clock visual')
  cx,cy,r=450,195,167
  d.ellipse((cx-r,cy-r,cx+r,cy+r),fill='white',outline='#2A6A91',width=12)
  font=ImageFont.truetype(FONT_PATH,33)
  for n in range(1,13):
   a=math.pi*n/6-math.pi/2;x=cx+133*math.cos(a);y=cy+133*math.sin(a)
   d.text((x,y),ar(n),font=font,fill=ink,anchor='mm')
  d.line([(cx,cy),(cx,cy-115)],fill='#266699',width=10)
  a=math.pi*hour/6-math.pi/2;d.line([(cx,cy),(cx+82*math.cos(a),cy+82*math.sin(a))],fill='#B82932',width=13)
  d.ellipse((cx-10,cy-10,cx+10,cy+10),fill=ink)
 elif kind=='money':
  values=spec.get('values');need(set(spec)=={'kind','values'} and isinstance(values,list) and 2<=len(values)<=6 and all(type(v)==int and v in (1,2,5,10,50) for v in values),'Invalid educational money values')
  font=ImageFont.truetype(FONT_PATH,40)
  small=ImageFont.truetype(FONT_PATH,24)
  colors={1:'#F9E7AA',2:'#E4E6E7',5:'#CDE7F2',10:'#E5D9F5',50:'#F9D9B8'}
  for j,n in enumerate(values):
   cx=450+(j-(len(values)-1)/2)*139;cy=195
   d.rounded_rectangle((cx-62,cy-57,cx+62,cy+57),radius=15,fill=colors[n],outline='#456073',width=4)
   d.text((cx,cy-10),ar(n),font=font,fill=ink,anchor='mm')
   d.text((cx,cy+31),'ريال',font=small,fill=ink,anchor='mm',direction='rtl')
 elif kind=='dayNight':
  target=spec.get('target');need(set(spec)=={'kind','target'} and target in ('lit','dark'),'Invalid day/night visual')
  d.ellipse((40,95,240,295),fill='#F9BE45',outline='#9A6922',width=7)
  for y in (125,195,265):
   d.line([(255,y),(477,y)],fill='#EBA52E',width=8);d.polygon([(477,y),(453,y-13),(453,y+13)],fill='#EBA52E')
  # The left hemisphere faces the sun, the right hemisphere is in shadow.
  d.ellipse((490,40,800,350),fill='#25475E',outline='#183449',width=5)
  d.pieslice((490,40,800,350),90,270,fill='#77B9D9',outline='#183449',width=4)
  d.polygon([(545,100),(589,82),(622,135),(592,173),(562,155),(537,190),(509,170)],fill='#77A75E')
  d.polygon([(585,204),(635,222),(609,303),(583,320),(570,272)],fill='#79A963')
  if target=='lit':tx,ty,sx,sy=566,195,555,365
  else:tx,ty,sx,sy=734,195,755,365
  d.line([(sx,sy),(tx,ty+14)],fill='#CB302D',width=7);d.polygon([(tx,ty),(tx-12,ty+28),(tx+12,ty+28)],fill='#CB302D')
 elif kind=='objectChoices':
  targets=spec.get('targets')
  need(set(spec)=={'kind','targets'} and isinstance(targets,list) and len(targets)==3 and len(set(targets))==3,'Invalid picture choices')
  font=ImageFont.truetype(FONT_PATH,42)
  for i,t in enumerate(targets):
   pic=Image.open(visual_image({'kind':'object','target':t},compact=True));pic.thumbnail((220,235))
   cx=150+i*300;im.paste(pic,(cx-pic.width//2,20+(235-pic.height)//2))
   d.text((cx,295),'١٢٣'[i],font=font,fill=ink,anchor='mm')
 elif kind=='object':
  need(set(spec)=={'kind','target'} and spec.get('target') in ('book','pencil','door','eye','apple','orange','sun','camel','fish','duck'),'Invalid object visual')
  t=spec['target']
  if t=='sun':
   d.ellipse((350,95,550,295),fill='#F8CF62',outline='#A46924',width=6)
   for x,y,xx,yy in [(450,20,450,75),(450,315,450,370),(275,195,330,195),(570,195,625,195),(310,55,348,93),(552,297,590,335),(310,335,348,297),(552,93,590,55)]:d.line([(x,y),(xx,yy)],fill='#A46924',width=10)
  else:paste_picture(t,450,195,700,355)
 elif kind in ('plant','face'):
  targets={'plant':{'root':(455,318),'stem':(450,246),'leaf':(355,125),'seed':(445,322)},'face':{'eyes':(400,135),'nose':(452,213),'mouth':(447,266)}}[kind]
  need(set(spec)=={'kind','target'} and spec.get('target') in targets,'Invalid diagram visual')
  if kind=='plant':
   d.rectangle((250,279,650,374),fill='#E8D6B7')
   d.line([(250,278),(650,278)],fill='#856749',width=5)
   if spec['target']=='seed':
    d.ellipse((401,300,475,345),fill='#C49B60',outline='#725231',width=5)
    d.line([(445,306),(462,273),(460,208)],fill='#478445',width=11)
    d.ellipse((382,193,454,242),fill='#7BAC60',outline='#477642',width=4)
    d.ellipse((465,179,541,227),fill='#84B366',outline='#477642',width=4)
   else:
    d.line([(450,279),(450,63)],fill=ink,width=12)
    d.ellipse((420,26,480,84),outline=ink,width=6)
    d.ellipse((285,72,440,162),outline=ink,fill='#83B965',width=6)
    d.line([(316,112),(450,142)],fill=ink,width=4)
    d.ellipse((455,135,595,219),outline=ink,fill='#72AA56',width=6)
    d.line([(566,171),(450,192)],fill=ink,width=4)
    for path in [[(450,278),(405,307),(380,350)],[(450,278),(455,318),(442,364)],[(450,278),(482,314),(525,348)],[(405,307),(363,313)],[(482,314),(490,349)]]:d.line(path,fill=ink,width=7)
  else:
   d.ellipse((292,24,607,366),outline=ink,width=7)
   for cx in (390,510):
    d.ellipse((cx-37,108,cx+37,164),outline=ink,width=5);d.ellipse((cx-9,126,cx+9,144),fill=ink)
   d.line([(450,165),(423,213),(465,220)],fill=ink,width=6)
   d.arc((398,234,505,291),10,170,fill=ink,width=7)
  tx,ty=targets[spec['target']];sx,sy=(735,ty)
  d.line([(sx,sy),(tx+18,ty)],fill=ink,width=7)
  d.polygon([(tx,ty),(tx+27,ty-15),(tx+27,ty+15)],fill=ink)
  d.ellipse((sx-18,sy-18,sx+18,sy+18),outline=ink,width=5,fill='white')
 else:raise ValueError('Invalid visual kind')
 if compact:
  from PIL import ImageChops
  box=ImageChops.difference(im,Image.new('RGB',im.size,'white')).getbbox()
  if box:
   x0,y0,x1,y1=box;im=im.crop((max(0,x0-18),max(0,y0-18),min(w,x1+18),min(h,y1+18)))
 stream=BytesIO();im.save(stream,format='PNG');stream.seek(0);return stream
def add_visual(cell,item,width):
 if item.get('visual') is None:return 0
 p=cell_para(cell,center=True,line=15)
 # Explicit physical image size holds identical question/key geometry.
 p.paragraph_format.line_spacing=1
 p.add_run().add_picture(visual_image(item['visual']),width=Cm(min(width-.35,7.5)))
 return 74
def choice_options(cell,options,answer,key,width,layout,line=14,size=11):
 # Two actual columns, not whitespace positioning. Long options wrap in their
 # respective cells; color is the only difference between student and key.
 if layout=='stacked':
  for j,op in enumerate(options):
   q=cell_para(cell,line=line);q.paragraph_format.space_before=Pt(CHOICE_ROW_GAP);add_run(q,'('+label(j)+') ',BLACK,size=size)
   add_run(q,op,BLUE if key and j==answer else BLACK,size=size)
  return line*sum(len(wrap_text('('+label(j)+') '+op,narrow_limit(width))) for j,op in enumerate(options))+CHOICE_ROW_GAP*len(options)
 cols=len(options) if layout=='single-row' else 2
 # Short/numeric options can all share a line; long options retain two columns.
 if layout!='single-row' and 3<=len(options)<=4 and width>=7.5:
  target=(width-.20)/len(options)
  if all(len(wrap_text('('+label(j)+') '+op,max(8,int(narrow_limit(target)*.85))))==1 for j,op in enumerate(options)):cols=len(options)
 wid=max(1,(width-.20)/cols)
 t=set_table(cell.add_table(rows=(len(options)+cols-1)//cols,cols=cols),[wid]*cols,frame=False)
 set_cell_margin(t,top=int(CHOICE_ROW_GAP*20),bottom=0,start=90 if layout=="single-row" else 45,end=90 if layout=="single-row" else 45)
 count=0
 for row in t.rows:
  row_keep(row)
 for j,op in enumerate(options):
  c=t.cell(j//cols,j%cols);q=cell_para(c,initial=True,line=line)
  if layout=='single-row':q.alignment=WD_ALIGN_PARAGRAPH.CENTER
  option_size=max(10,size-.5) if layout=='single-row' else size
  add_run(q,'('+label(j)+') ',BLACK,size=option_size);add_run(q,op,BLUE if key and j==answer else BLACK,size=option_size)
 for j in range(0,len(options),cols):
  count+=max(len(wrap_text('('+label(k)+') '+options[k],narrow_limit(wid))) for k in range(j,min(j+cols,len(options))))
 # The mandatory Word paragraph after a nested table is not a writing line.
 tail=cell.paragraphs[-1];rtl_para(tail,line=1);add_run(tail,' ',BLACK,False,2)
 return line*count+CHOICE_ROW_GAP*len(t.rows)
def compact_mode(m):
 return m['mode']!='skill'
def final_mode(m):
 return m['mode'].startswith('final-')
def matching_content(content,item,key,width,early=False,tight=False):
 # Native editable text for both columns; only the connecting dots/lines are
 # an inline image (no externally sourced graphics). Same cells and dimensions
 # on the student and teacher copy. The right column is never aligned by answer.
 pairs=item['matchPairs'];order=matching_order(pairs);n=len(pairs)
 reading=12 if early else 11
 gap=2.65;right=(width-gap)*.48;left=width-gap-right
 size=reading
 linesA=[wrap_text(ar(j+1)+'. '+a,narrow_limit(right)) for j,(a,b) in enumerate(pairs)]
 linesB=[wrap_text(label(j)+'. '+b,narrow_limit(left)) for j,(a,b) in enumerate(order)]
 need(all(len(x)<=3 for x in linesA+linesB),'Matching phrase too long; shorten phrase')
 heights=[max(14,14*max(len(a),len(b))) for a,b in zip(linesA,linesB)]
 # A concise item instruction replaces the redundant legacy prompt when the
 # source already contains explicit pairs. The terms and definitions are not
 # changed; keep context if the teacher provided an additional distinct stem.
 lead=cell_para(content,initial=True,line=1);add_run(lead,' ',size=2)
 stem=item['prompt']
 if not re.search(r'ص[ِّ]?ل كل عنصر|صل كل عنصر',stem) and not all(a in stem and b in stem for a,b in pairs):
  lead=cell_para(content,line=14);add_run(lead,stem,size=reading)
 table=set_table(content.add_table(rows=n+1,cols=3),[right,gap,left],frame=False)
 set_cell_margin(table,top=0,bottom=0,start=0,end=0)
 for j,word in [(0,'العمود (أ)'),(2,'العمود (ب)')]:
  p=cell_para(table.cell(0,j),initial=True,center=True,line=13);add_run(p,word,BLACK,True,10)
 row_keep(table.rows[0]);table.rows[0].height=Pt(13);table.rows[0].height_rule=WD_ROW_HEIGHT_RULE.EXACTLY
 for j in range(n):
  row=table.rows[j+1];row_keep(row);row.height=Pt(heights[j]);row.height_rule=WD_ROW_HEIGHT_RULE.EXACTLY
  a,_,b=row.cells
  for cell,value,align,color in [(a,linesA[j],WD_ALIGN_PARAGRAPH.RIGHT,BLACK),(b,linesB[j],WD_ALIGN_PARAGRAPH.LEFT,BLUE if key else BLACK)]:
   cell.vertical_alignment=WD_CELL_VERTICAL_ALIGNMENT.CENTER
   p=cell_para(cell,initial=True,line=14);p.alignment=align
   if cell is a:p.paragraph_format.left_indent=Pt(-4)
   # Labels stay black, only reviewed answer definitions turn blue.
   labeltext=(ar(j+1)+'. ') if cell is a else (label(j)+'. ')
   raw=(pairs[j][0] if cell is a else order[j][1])
   add_run(p,labeltext,BLACK,False,size);add_run(p,raw,color,False,size)
  for p in a.paragraphs+b.paragraphs:p.paragraph_format.keep_with_next=j<n-1
 center=table.cell(1,1).merge(table.cell(n,1));center.vertical_alignment=WD_CELL_VERTICAL_ALIGNMENT.CENTER
 for p in list(center.paragraphs)[1:]:p._p.getparent().remove(p._p)
 # Image only contains the terminals and line paths. Text is native and editable.
 # Line endpoints span the central gap; the text is aligned toward each dot.
 scale=6;w=round((gap*72/2.54-2)*scale);h=round(sum(heights)*scale)
 im=Image.new('RGBA',(w,h),(255,255,255,0));dr=ImageDraw.Draw(im)
 ys=[round((sum(heights[:j])+heights[j]/2)*scale) for j in range(n)]
 color='#'+(BLUE if key else BLACK);radius=round(2.0*scale);x1=w-radius-1;x2=radius+round(9*scale)
 if key:
  for j,pair in enumerate(pairs):dr.line([(x1,ys[j]),(x2,ys[order.index(pair)])],fill=color,width=round(.9*scale))
 for y in ys:
  for x in (x1,x2):dr.ellipse((x-radius,y-radius,x+radius,y+radius),fill=color)
 buf=BytesIO();im.save(buf,format='PNG');buf.seek(0)
 q=cell_para(center,initial=True,center=True,line=1);q.paragraph_format.line_spacing=1;q.add_run().add_picture(buf,width=Pt(w/scale),height=Pt(h/scale-1))
 tail=content.paragraphs[-1];rtl_para(tail,line=1);add_run(tail,' ',BLACK,False,2)
 return heights
def numbered_matching(content,item,key,width,early=False,tight=False):
 pairs=item['matchPairs'];order=matching_order(pairs);n=len(pairs)
 reading=12
 lead=cell_para(content,initial=True,line=14)
 add_run(lead,'اكتب رقم المصطلح المناسب من العمود (أ) في القوس أمام تعريفه في العمود (ب).',size=reading)
 right=width*.46;left=width-right-.18
 t=set_table(content.add_table(rows=n+1,cols=2),[right,left],frame=False)
 set_cell_margin(t,top=0,bottom=0,start=45,end=45)
 for j,word in enumerate(('العمود (أ)','العمود (ب)')):
  q=cell_para(t.cell(0,j),initial=True,center=True,line=14);add_run(q,word,BLACK,True,10)
 heights=[]
 for j,(a,b) in enumerate(zip(pairs,order)):
  row=t.rows[j+1];row_keep(row)
  a_cell,b_cell=row.cells
  q=cell_para(a_cell,initial=True,line=15);q.alignment=WD_ALIGN_PARAGRAPH.LEFT
  add_run(q,ar(j+1)+'. '+a[0],size=reading)
  q=cell_para(b_cell,initial=True,line=15);q.alignment=WD_ALIGN_PARAGRAPH.LEFT
  add_run(q,'( ',size=reading)
  add_run(q,ar(pairs.index(b)+1) if key else '   ',BLUE if key else BLACK,size=reading)
  add_run(q,' )  '+b[1],size=reading)
  h=max(19,15*max(len(wrap_text(ar(j+1)+'. '+a[0],narrow_limit(right)*.85)),len(wrap_text('(   ) '+b[1],narrow_limit(left)*.85))))
  heights.append(h);row.height=Pt(h);row.height_rule=WD_ROW_HEIGHT_RULE.EXACTLY
 tail=content.paragraphs[-1];rtl_para(tail,line=1);add_run(tail,' ',BLACK,False,2)
 return heights
def compact_group(d,g,idx,points,key,choice_layout,early=False,tight=False,monthly=False):
 # One written-exam question body for monthly, final, alternative, and second-round.
 # Final-only review/score entry belongs to the header; item scores remain in the key.
 separate=all(i['type']=='true-false' and len(i['answer'])<=60 for i in g['items'])
 widths=[.65,WIDTH-.65-1.85-(2.35 if separate else 0)]
 if separate:widths.append(2.35)
 widths.append(1.85)
 t=set_table(d.add_table(rows=len(g['items'])+1,cols=len(widths)),widths,frame=False)
 set_borders(t._tbl.tblPr,'tblBorders',['top','bottom','left','right'],color='A2B0A8',size=3)
 set_cell_margin(t,top=12,bottom=12,start=50,end=50)
 title=t.cell(0,0).merge(t.cell(0,len(widths)-2));shade(title,HEADER);title.vertical_alignment=WD_CELL_VERTICAL_ALIGNMENT.CENTER
 p=title.paragraphs[0];rtl_para(p,keep=True,line=16)
 if monthly and g.get('wordBank'):
  # Fit the entire bank as one inline or below-heading block. Never put
  # some choices beside the heading and the remainder on a separate row.
  bank=g['wordBank'];need(Counter(bank)==Counter(i['answer'] for i in g['items']),'Invalid word bank')
  need(all(i['type']=='fill-blank' and i['answer'] in bank for i in g['items']),'Missing word-bank answer')
  title_width=sum(widths[:-1])-.24
  heading_width=5.0
  word_widths=[text_length(display_digits(w))*10/44+9 for w in bank]
  inline=len(bank)<=3 and max(word_widths)<(title_width-heading_width)/len(bank)*72/2.54
  if inline:
   rtl_para(p,line=1);add_run(p,' ',size=2)
   cols=len(bank)+1
   bank_table=set_table(title.add_table(rows=1,cols=cols),[heading_width]+[(title_width-heading_width)/len(bank)]*len(bank),frame=False)
   q=cell_para(bank_table.cell(0,0),initial=True,keep=True,line=16);add_run(q,'السؤال '+ar(idx)+': '+g['title'],BLACK,True,12)
  else:
   add_run(p,'السؤال '+ar(idx)+': '+g['title'],BLACK,True,12)
   # Four or five short choices can occupy the full width beneath the heading.
   # Use fewer balanced columns only if the measured text cannot fit legibly.
   cols=min(len(bank),5)
   while cols>1 and max(word_widths)>title_width/cols*72/2.54:cols-=1
   bank_table=set_table(title.add_table(rows=(len(bank)+cols-1)//cols,cols=cols),[title_width/cols]*cols,frame=False)
  set_cell_margin(bank_table,top=10,bottom=10,start=45,end=45)
  for j,word in enumerate(bank,1 if inline else 0):
   c=bank_table.cell(j//cols,j%cols);shade(c,'FFFFFF')
   set_borders(c._tc.get_or_add_tcPr(),'tcBorders',['top','bottom','left','right'],color='A2B0A8',size=4)
   q=cell_para(c,initial=True,center=True,keep=True,line=16);add_run(q,word,BLACK,False,10)
  tail=title.paragraphs[-1];rtl_para(tail,line=1);add_run(tail,' ',size=2)
 else:add_run(p,'السؤال '+ar(idx)+': '+g['title'],BLACK,True,12)
 # One native question score box: the writable upper half is separate from
 # the printed maximum below. No per-item scoring boxes on the student copy.
 score=t.cell(0,len(widths)-1);shade(score,'FFFFFF');pr=score._tc.get_or_add_tcPr()
 set_borders(pr,'tcBorders',['left','right','bottom','top'],color=GRID,size=4)
 earned=newpara(score,' ',BLACK,initial=True,keep=True,center=True,line=15)
 set_borders(earned._p.get_or_add_pPr(),'pBdr',['bottom'],color=GRID,size=4)
 newpara(score,ar(points),RED if key else BLACK,True,keep=True,center=True,line=13)
 row_keep(t.rows[0])
 # Keep the header with its first item; do not keep the entire group together.
 for c in t.rows[0].cells:
  for p in c.paragraphs:p.paragraph_format.keep_with_next=True
 for idx,item in enumerate(g['items']):
  row=t.rows[idx+1];row_keep(row);number,content,*tail=row.cells;mark=tail[-1]
  newpara(number,ar(idx+1),BLACK,True,initial=True,center=True,line=14)
  content_width=widths[1]
  if item['type']=='matching':
   heights=(numbered_matching if monthly else matching_content)(content,item,key,content_width,early,tight);height=31+sum(heights) if monthly else 17+sum(heights)
   if len(g['items'])==1:number.paragraphs[0].clear()
   if 'matchingPerPair' in item or 'pairMarks' in item:
    pm=cell_para(mark,initial=True,center=True,line=15);add_run(pm,' ',size=2)
    order=matching_order(item['matchPairs'])
    for j,h in enumerate(heights):
     pm=cell_para(mark,center=True,line=h)
     if key:add_run(pm,ar(item['pairMarks'][item['matchPairs'].index(order[j])] if 'pairMarks' in item else item['matchingPerPair'])+' درجة',RED if key else BLACK,True,9)
     else:add_run(pm,' ',BLACK,False,9)
   else:
    pm=cell_para(mark,initial=True,center=True,line=14)
    if key:add_run(pm,ar(item['markValue'])+' درجة',RED if key else BLACK,True,9)
    else:add_run(pm,' ',BLACK,False,9)
   # Explicit marked subparts are never silently dropped.
   if item['partPositions'] and key:
    for start,end,v in item['partPositions']:
     pp=cell_para(mark,center=True,line=12);add_run(pp,item['prompt'][start:end]+' '+ar(v)+' درجة',RED if key else BLACK,True,9)
   need(height<=540,'Matching block too tall')
   for c in row.cells:
    for pp in c.paragraphs:pp.paragraph_format.keep_with_next=False
   continue
  spec=item.get('visual');side=bool(spec and spec.get('kind') in ('object','count','subtract','plant','weather','face','clock') and (spec.get('kind')!='count' or sum(spec.get('groups',[]))<=7) and (spec.get('kind')!='subtract' or spec.get('total',0)<=8))
  textcell=content;imagecell=content
  if side:
   # An original color picture beside the text, rather than a broad empty
   # line beneath it. Use one undivided outer question frame.
   lead=content.paragraphs[0];rtl_para(lead,line=1);add_run(lead,' ',BLACK,False,2)
   image_width=3.6;content_width=widths[1]-image_width-.15
   sub=set_table(content.add_table(rows=1,cols=2),[content_width,image_width],frame=False)
   set_cell_margin(sub,top=10,bottom=10,start=45,end=45);row_keep(sub.rows[0])
   textcell,imagecell=sub.rows[0].cells
   tailp=content.paragraphs[-1];rtl_para(tailp,line=1);add_run(tailp,' ',BLACK,False,2)
  prompt_lines=len(wrap_text(item['prompt'],narrow_limit(content_width)))
  text_line=(14 if tight else 15) if early else (13 if tight else 14);read_size=(12 if tight else 13) if early else (12 if monthly else 11)
  height=text_line*prompt_lines
  p=cell_para(textcell,initial=True,line=text_line)
  if item['type']=='fill-blank':
   before,after,blank,answer,pad=inline_fill(item)
   add_run(p,before,size=read_size)
   if key:add_run(p,answer,BLUE,size=read_size);add_run(p,pad,size=read_size)
   else:add_run(p,blank,size=read_size)
   add_run(p,after,size=read_size)
   prompt_lines=max(len(wrap_text(before+blank+after,narrow_limit(content_width))),len(wrap_text(before+answer+pad+after,narrow_limit(content_width))))
   height=text_line*prompt_lines
   p.paragraph_format.space_before=Pt(3);p.paragraph_format.space_after=Pt(3)
   height+=6
  else:add_run(p,item['prompt'],size=read_size)
  pm=cell_para(mark,initial=True,center=True,line=14)
  if key:add_run(pm,ar(item['markValue'])+' درجة',RED if key else BLACK,True,9)
  else:add_run(pm,' ',BLACK,False,9)
  pic_height=0
  if spec:
   pic=visual_image(spec,compact=True);img=Image.open(pic);ratio=img.height/img.width;pic.seek(0)
   v=cell_para(imagecell,initial=side,center=True,line=12);v.paragraph_format.line_spacing=1
   max_pic=((1.7 if tight else 1.9) if spec.get('kind')=='clock' else 2.25);width_cm=min((image_width if side else widths[1])-.35,8.3,max_pic/max(.01,ratio));v.add_run().add_picture(pic,width=Cm(width_cm));pic_height=width_cm*ratio*72/2.54+5
   if not side:height+=pic_height
  options=item['displayOptions']
  if item['type']=='multiple-choice':
   matched=[j for j,o in enumerate(options) if same_text(o,item['answer'])]
   need(len(matched)==1,'Choice answer must match exactly one approved option')
   # Narrow picture/text rows still respect the teacher's preferred layout.
   height+=choice_options(textcell,options,matched[0],key,content_width,choice_layout,line=text_line,size=(11 if tight else 12) if early else (12 if monthly else 11))+2
  elif item['type']=='fill-blank':
   pass # one inline blank and matching answer; no separate far-left line
  elif separate:
   height=max(height,15*answer_area(tail[0],item,key,widths[2],initial=True,compact=True))
  elif item['type']=='short-answer':
   if monthly and item.get('enumeratedAnswers'):
    ans=item['enumeratedAnswers'];need(len(ans)==2 and '\n'.join(ans)==item['answer'],'Invalid enumerated answers')
    for j,value in enumerate(ans,1):
     q=cell_para(textcell,line=18);q.paragraph_format.space_before=Pt(2);q.paragraph_format.space_after=Pt(2)
     add_run(q,ar(j)+'- ',BLACK,size=read_size)
     add_run(q,value if key else ' ',BLUE if key else BLACK,size=read_size)
     if key:add_run(q,'  ('+ar(item['markValue']/len(ans))+')',RED,True,9)
     response_rule(q,True)
    height+=44
   else:height+=26*answer_area(textcell,item,key,content_width,comfortable=True)
  else:height+=19*answer_area(textcell,item,key,content_width,compact=item['type']=='true-false')
  if side:height=max(height,pic_height)
  # A short objective key does not need a second copy of the same answer.
  rub=item_rubric(item)
  if re.sub(r'^الإجابة المعيارية:\s*','',rub).strip()==item['answer'].strip() or monthly and item.get('enumeratedAnswers') and rub.strip()=='؛ '.join(item['enumeratedAnswers']):rub=''
  if rub:
   lines=wrap_text(rub,narrow_limit(widths[1]));need(len(lines)<=14,'Rubric too tall');height+=12*len(lines)
   for j,x in enumerate(lines):
    q=cell_para(content,line=12)
    if key:
     if j==0:add_run(q,'معيار التصحيح: ',RED,True,9)
     add_run(q,x,BLACK,False,9)
    else:add_run(q,' ',BLACK,False,9)
  if item['partPositions']:
   height+=12
   q=cell_para(content,line=12)
   if key:
    for start,end,v in item['partPositions']:add_run(q,item['prompt'][start:end]+' '+ar(v)+' درجة  ',RED if key else BLACK,True,9)
   else:add_run(q,' ',BLACK,False,9)
  if idx>0 and item['type']=='multiple-choice' and g['items'][idx-1]['type']=='multiple-choice':
   for c in row.cells:c.paragraphs[0].paragraph_format.space_before=Pt(CHOICE_ITEM_GAP)
   height+=CHOICE_ITEM_GAP
  if idx==0:
   for c in row.cells:c.paragraphs[0].paragraph_format.space_before=Pt(4)
   height+=4
  need(height<=540,'Item too tall for one compact A4 page without splitting')
  for c in row.cells:
   for p in c.paragraphs:p.paragraph_format.keep_with_next=False
 return t
def add_group_items(d,g,key,qualitative=False,choice_layout="stacked",period_preview=False):
 # Native table, exactly one indivisible rectangular row per approved item.
 # A dedicated answer column for true/false resembles the reference and
 # keeps student/key geometry; arbitrary matching content stays verbatim
 # because the model carries plain prompts, not invented matching columns.
 compact=all(i['type'] in ('true-false','fill-blank') and not i.get('displayOptions') and len(i['answer'])<=60 for i in g['items'])
 matching=all(i['type']=='matching' for i in g['items'])
 separate=compact or matching
 answer_width=4.3 if matching else ANSWER_WIDTH
 widths=[NUMBER_WIDTH,WIDTH-NUMBER_WIDTH-MARK_WIDTH-(answer_width if separate else 0)]
 if separate:widths.append(answer_width)
 widths.append(MARK_WIDTH)
 t=set_table(d.add_table(rows=len(g['items'])+int(separate),cols=len(widths)),widths)
 if separate:
  header=t.rows[0];row_keep(header)
  # Repeat table's own column header when a long objective group continues.
  header._tr.get_or_add_trPr().append(OxmlElement('w:tblHeader'))
  for c,title in zip(header.cells,('م','المطلوب' if matching else 'العبارة','الإجابة','الدرجة')):
   shade(c,HEADER);newpara(c,title,BLACK,True,initial=True,center=True,keep=True,line=15)
 for idx,item in enumerate(g['items']):
  row=t.rows[idx+int(separate)];row_keep(row)
  cells=row.cells;number,content,marks=cells[0],cells[1],cells[-1]
  shade(number);shade(marks);number.vertical_alignment=WD_CELL_VERTICAL_ALIGNMENT.TOP;marks.vertical_alignment=WD_CELL_VERTICAL_ALIGNMENT.TOP
  newpara(number,ar(idx+1),BLACK,True,initial=True,center=True,line=15)
  # The full item mark is its own cell, not a fragment floating beside the
  # title. Every explicit subpart mark remains next to its approved label.
  newpara(marks,'مهارة' if qualitative else ar(item['markValue'])+' درجة',BLACK if qualitative else RED if key else BLACK,True,initial=True,center=True,line=15)
  p=cell_para(content,initial=True,line=16);item_prompt(p,item,key)
  if (period_preview or qualitative) and item.get('visual'):
   pic=visual_image(item['visual'],compact=True);im=Image.open(pic);ratio=im.height/im.width;pic.seek(0);w=min(6.2,2.0/max(.01,ratio));v=cell_para(content,center=True,line=12);v.paragraph_format.line_spacing=1;v.add_run().add_picture(pic,width=Cm(w));visual_height=w*ratio*72/2.54+3
  else:visual_height=add_visual(content,item,widths[1])
  options=item['displayOptions']
  matched=[j for j,o in enumerate(options) if same_text(o,item['answer'])]
  option_height=0
  if item['type']=='multiple-choice':
   need(len(matched)==1,'Choice answer must match exactly one approved option')
   option_height=choice_options(content,options,matched[0],key,widths[1],choice_layout,line=15)
   answer_lines=0
  elif separate:
   answer_lines=answer_area(cells[2],item,key,widths[2],initial=True,compact=compact)
  else:
   # For writing and matching questions, keep the student's response lines
   # and the teacher answer inside the same bounded item row.
   if (period_preview or qualitative) and len(item['answer'])<=100:
    p=newpara(content,item['answer'] if key else ' ',BLUE if key else BLACK,False,line=16);response_rule(p);answer_lines=1
   else:answer_lines=answer_area(content,item,key,widths[1])
  if (period_preview or qualitative) and item_rubric(item):
   rub=item_rubric(item);lines=wrap_text(rub,narrow_limit(widths[1]));need(len(lines)<=14,'Skill criteria too tall')
   rubric_lines=len(lines)
   for j,line in enumerate(lines):
    q=cell_para(content,line=14)
    if j==0:add_run(q,'مستويات الأداء: ' if key else ' ',RED if key else BLACK,True,9)
    add_run(q,line if key else ' ',BLACK,False,9)
  else:rubric_lines=add_rubric(content,item,key,widths[1],qualitative)
  prompt_for_measure=item['prompt']+' '+(' '.join('('+ar(v)+' درجة)' for _,_,v in item['partPositions']))
  prompt_lines=len(wrap_text(prompt_for_measure,narrow_limit(widths[1])))
  height=visual_height+16*prompt_lines+option_height+15*rubric_lines+(0 if separate else 19*answer_lines)
  if idx>0 and item['type']=='multiple-choice' and g['items'][idx-1]['type']=='multiple-choice':
   for c in row.cells:c.paragraphs[0].paragraph_format.space_before=Pt(CHOICE_ITEM_GAP)
   height+=CHOICE_ITEM_GAP
  if separate:height=max(height,(15 if compact else 19)*answer_lines)
  need(height<=560,'Item too tall for one A4 page without splitting')
  # No keep-next beyond an item row; Word/Writer may break between rows only.
  for cell in cells:
   for para in cell.paragraphs:para.paragraph_format.keep_with_next=False
 return t
def embed_school_font(d):
 # Full OFL-licensed regular and bold faces: Word can edit text without relying
 # on the teacher's locally installed fonts. The font parts are ECMA-376
 # obfuscated, not secret; reverse the UUID bytes and XOR the first 32 bytes.
 font_table=d.part.part_related_by(RT.FONT_TABLE)
 root=etree.fromstring(font_table.blob)
 for family,prefix,digests,part_prefix in [(FONT,'NotoNaskhArabic',FONT_DIGESTS,'HaniNaskh'),(SYMBOL_FONT,'DejaVuSans',SYMBOL_DIGESTS,'HaniSymbols')]:
  font=root.find(qn('w:font')+"[@"+qn('w:name')+"='"+family+"']")
  if font is None:
   font=OxmlElement('w:font');font.set(qn('w:name'),family);root.append(font)
  for style,tag in [('Regular','embedRegular'),('Bold','embedBold')]:
   f=FONT_DIR/f'{prefix}-{style}.ttf';data=f.read_bytes()
   need(hashlib.sha256(data).hexdigest()==digests[style],'School font digest changed')
   need(font.find(qn('w:'+tag)) is None,'Unexpected pre-existing embedded font')
   key=uuid.uuid5(uuid.NAMESPACE_URL,'hani-school-font:'+digests[style])
   xor=key.bytes[::-1]
   obscured=bytes(b^xor[j%16] for j,b in enumerate(data[:32]))+data[32:]
   part=Part(PackURI('/word/fonts/'+part_prefix+style+'.odttf'),'application/vnd.openxmlformats-officedocument.obfuscatedFont',obscured,d.part.package)
   eid=font_table.relate_to(part,RT.FONT)
   el=OxmlElement('w:'+tag);el.set(qn('r:id'),eid);el.set(qn('w:fontKey'),'{'+str(key).upper()+'}');el.set(qn('w:subsetted'),'0');font.append(el)
 font_table._blob=etree.tostring(root,encoding='UTF-8',xml_declaration=True,standalone=True)
 settings=d.settings.element
 before=settings.find(qn('w:proofState'))
 for name,value in [('embedTrueTypeFonts','1'),('saveSubsetFonts','0')]:
  element=settings.find(qn('w:'+name))
  if element is None:
   element=OxmlElement('w:'+name)
   if before is None:settings.append(element)
   else:before.addprevious(element)
  element.set(qn('w:val'),value)
def unify_template_face(d):
 # Change typography, not the existing page geometry and drawing objects.
 def face(run):
  run.font.name=FONT
  fonts=run._r.get_or_add_rPr().rFonts
  for tag in ('ascii','hAnsi','cs','eastAsia'):
   fonts.set(qn('w:'+tag),FONT)
  for tag in ('asciiTheme','hAnsiTheme','cstheme','eastAsiaTheme'):
   fonts.attrib.pop(qn('w:'+tag),None)
 def walk(container):
  for p in container.paragraphs:
   for el in p._p.xpath('.//w:r'):
    face(Run(el,p))
  for t in container.tables:
   for row in t.rows:
    for cell in row.cells:walk(cell)
 for fonts in d.styles.element.xpath('.//w:rFonts'):
  for tag in ('ascii','hAnsi','cs','eastAsia'):fonts.set(qn('w:'+tag),FONT)
  for tag in ('asciiTheme','hAnsiTheme','cstheme','eastAsiaTheme'):fonts.attrib.pop(qn('w:'+tag),None)
 walk(d)
 for section in d.sections:walk(section.header);walk(section.footer)
def apply_symbol_fallback(d):
 # Preserve Naskh shaping within Arabic words, but give punctuation and math
 # symbols an explicit editable, embedded face. Do not touch images/fields.
 roots=[d.element]+[s.header._element for s in d.sections]+[s.footer._element for s in d.sections]
 seen=set()
 for root in roots:
  if id(root) in seen:continue
  seen.add(id(root))
  for el in list(root.iter(qn('w:r'))):
   if any(x.tag not in {qn('w:rPr'),qn('w:t'),qn('w:tab'),qn('w:br'),qn('w:cr')} for x in el):continue
   par=el
   while par is not None and par.tag!=qn('w:p'):par=par.getparent()
   if par is None:continue
   p=Paragraph(par,d);run=Run(el,p);value=run.text
   if not value or all(face==FONT for face,_ in face_groups(value)):continue
   groups=face_groups(value);template=deepcopy(el)
   for j,(family,chunk) in enumerate(groups):
    target=el if j==0 else deepcopy(template)
    if j:previous.addnext(target)
    q=Run(target,p);q.text=chunk;q.font.name=family
    fonts=q._r.get_or_add_rPr().rFonts
    for tag in ('ascii','hAnsi','cs','eastAsia'):fonts.set(qn('w:'+tag),family)
    for tag in ('asciiTheme','hAnsiTheme','cstheme','eastAsiaTheme'):fonts.attrib.pop(qn('w:'+tag),None)
    previous=target
def center_rtl_header_block(cell,size=10,line=12):
 paras=[p for p in cell.paragraphs if p.text.strip()]
 if not paras:return
 available=cell.width.pt-10
 longest=max(text_length(display_digits(p.text))*size/44 for p in paras)
 inset=max(0,(available-longest)/2-2)
 cell.vertical_alignment=WD_CELL_VERTICAL_ALIGNMENT.CENTER
 for p in paras:
  rtl_para(p,line=line)
  p.paragraph_format.left_indent=Pt(inset)
  p.paragraph_format.right_indent=Pt(inset)
  for r in p.runs:
   r.font.size=Pt(size)
   rr=r._r.get_or_add_rPr();cs=rr.find(qn('w:szCs'))
   if cs is None:cs=OxmlElement('w:szCs');rr.append(cs)
   cs.set(qn('w:val'),str(int(size*2)))

def write_doc(m,term,total,sums,template,pages,key,dest,breaks=(),split_tail=False,tight=False):
 d=Document(template);unify_template_face(d);embed_school_font(d);ps=list(d.paragraphs);ts=list(d.tables)
 page_frame(d)
 if m['mode'].startswith('monthly'):
  for section in d.sections:section.top_margin=Cm(1.25 if tight else 1.35);section.bottom_margin=Cm(1.25 if tight else 1.35)
 for t in ts[:3]:scale_template_table(t)
 if compact_mode(m):
  # Keep the original ministry identity but tighten only paragraph spacing.
  # A smaller front block preserves reading size for the actual questions.
  for x in ps[:5]:
   x.paragraph_format.space_before=Pt(1);x.paragraph_format.space_after=Pt(2)
  ps[0].paragraph_format.line_spacing=Pt(15 if m['mode'].startswith('monthly') else 17)
  ps[1].paragraph_format.line_spacing=Pt(16 if m['mode'].startswith('monthly') else 18)
  for c in ts[0].rows[0].cells:
   for x in c.paragraphs:
    if x.text:x.paragraph_format.line_spacing=Pt(13);x.paragraph_format.space_after=Pt(0)
 # Three equal, lightly framed cells: ministry identity, canonical ministry-only
 # logo, exam metadata. Keep both editable Word and PDF on the same template.
 head=ts[0]
 set_table(head,[6.1,4.3,6.1],frame=True)
 set_borders(head._tbl.tblPr,'tblBorders',('top','left','bottom','right','insideV'),'A9B9B1',4)
 set_cell_margin(head,top=45,bottom=45,start=90,end=90)
 for ix in (0,2):
  c=head.cell(0,ix)
  c.vertical_alignment=WD_CELL_VERTICAL_ALIGNMENT.CENTER
  for x in c.paragraphs:
   x.alignment=WD_ALIGN_PARAGRAPH.LEFT
   x.paragraph_format.space_before=Pt(0);x.paragraph_format.space_after=Pt(0);x.paragraph_format.line_spacing=Pt(12.5 if m['mode'].startswith('monthly') or final_mode(m) else 14)
   for r in x.runs:
    r.font.name=FONT;r._r.get_or_add_rPr().rFonts.set(qn('w:cs'),FONT)
 logo=head.cell(0,1)
 logo.vertical_alignment=WD_CELL_VERTICAL_ALIGNMENT.CENTER
 for x in list(logo.paragraphs)[1:]:x._p.getparent().remove(x._p)
 pp=logo.paragraphs[0];pp.clear();pp.alignment=WD_ALIGN_PARAGRAPH.CENTER
 pp.add_run().add_picture(str(Path(__file__).resolve().parents[2]/'moe-logo4955.png'),width=Cm(3.8))
 hdr=head.cell(0,2).paragraphs
 setp(ts[0].cell(0,0).paragraphs[3],m['schoolName'])
 grade=GRADE_NAMES.get(str(m['grade']),ar(m['grade']))
 if m.get('section'):grade+=' / الشعبة: '+m['section']
 for idx,val in [(2,'المادة: '+m['subject']),(3,'الصف: '+grade),
                 (4,'الزمن: '+ar(m['minutes'])+' دقيقة'),(5,'عدد الصفحات: '+ar(pages))]:setp(hdr[idx],val)
 title=MODES[m['mode']].format(term=term)
 if m.get('trialPeriod')=='monthly1':title='اختبار الفترة الأولى – العلوم (تقويم تكويني) – الفصل الدراسي ('+term+')'
 if m['mode'].startswith('monthly'):title+=' – الفصل الدراسي ('+term+')'
 setp(ps[1],title)
 setp(ps[2],'العام الدراسي: '+ar(m['academicYear'])+' هـ – النموذج ('+m['variantCode']+')'+(' – نموذج الإجابة: خاص بالمعلم' if key else ' – ورقة الطالب'))
 if key:color_run(ps[2].runs[0],'A22C35')
 if m.get('trialOnly'):
  # The marker is a real native Word paragraph and repeated footer, not an
  # image overlay; it is visible in both editable Word and PDF on all pages.
  p=d.add_paragraph();rtl_para(p,center=True,line=17);add_run(p,'عرض فني تجريبي فقط – غير معتمد للاستخدام الرسمي',RED,True,12)
  ps[2]._p.addnext(p._p)
  for section in d.sections:
   if section.footer.paragraphs:
    add_run(section.footer.paragraphs[0],'  |  عرض تجريبي فقط – غير معتمد',RED,True,9)
 if not m['mode'].startswith('monthly'):
  for c in (head.cell(0,0),head.cell(0,2)):center_rtl_header_block(c,size=10,line=13)
 if m['mode'].startswith('monthly'):
  for para in ps[:3]:
   para._p.getparent().remove(para._p)
  right_cell=head.cell(0,0);left_cell=head.cell(0,2)
  for c,lines in [(right_cell,['المملكة العربية السعودية','وزارة التعليم','إدارة تعليم محافظة الأحساء',m['schoolName']]),(left_cell,['المادة: '+m['subject'],'الصف: '+grade,'الفصل الدراسي '+term+' – الفترة '+('الأولى' if m['mode']=='monthly1' else 'الثانية')])]:
   paras=list(c.paragraphs)
   for j,line in enumerate(lines):
    q=paras[j];q.clear();rtl_para(q,line=12)
    rr=add_run(q,line,BLACK,False,10);rr.font.name=FONT;rr._r.get_or_add_rPr().rFonts.set(qn('w:cs'),FONT)
   for q in paras[len(lines):]:q._p.getparent().remove(q._p)
   center_rtl_header_block(c)
  set_cell_margin(head,top=25,bottom=25,start=90,end=90)
  # Compact monthly-only name row with writable total score box at the far left.
  name_table=set_table(ts[1],[14.65,1.85],frame=True)
  set_borders(name_table._tbl.tblPr,'tblBorders',['top','bottom','left','right'],color='A9B9B1',size=4)
  set_cell_margin(name_table,top=20,bottom=20,start=85,end=85)
  namecell,scorecell=name_table.rows[0].cells
  for c in (namecell,scorecell):
   for q in list(c.paragraphs)[1:]:q._p.getparent().remove(q._p)
   c.paragraphs[0].clear()
  namecell.vertical_alignment=WD_CELL_VERTICAL_ALIGNMENT.CENTER
  q=namecell.paragraphs[0];rtl_para(q,line=19);add_run(q,'اسم الطالب: ................................................................................................',size=11)
  set_borders(scorecell._tc.get_or_add_tcPr(),'tcBorders',['top','bottom','left','right'],color=RED,size=8)
  q=scorecell.paragraphs[0];rtl_para(q,center=True,line=13);add_run(q,' ',RED,size=10)
  set_borders(q._p.get_or_add_pPr(),'pBdr',['bottom'],color=RED,size=5)
  q=cell_para(scorecell,center=True,line=13);add_run(q,ar(total),RED,True,11)
  # Trial disclosure remains visible in repeated footer; no extra front block.
  if m.get('trialOnly'):p._p.getparent().remove(p._p)
 qualitative=m['mode']=='skill'
 if qualitative:
  setp(ps[3],'تقويم الفترة الأولى دون درجات رقمية' if m.get('trialPeriod') else 'ورقة نشاط مهاري دون درجات')
  setp(ps[4],'يُوثّق الأداء الوصفي في سجل المهارات')
  ts[2]._tbl.getparent().remove(ts[2]._tbl)
 else:
  mark_para(ps[3],'الدرجة الكلية للاختبار: ',ar(total)+' درجة',key)
  if m['mode'].startswith('monthly'):
   # Total is displayed only in the red fraction-style box beside the name.
   ps[3]._p.getparent().remove(ps[3]._p)
   ps[4]._p.getparent().remove(ps[4]._p)
  else:mark_para(ps[4],'الدرجة النهائية بعد التصحيح: ............... من ',ar(total),key)
  if not final_mode(m):
   ts[2]._tbl.getparent().remove(ts[2]._tbl)
  # Dynamic score rows from template — preserve final-examination controls.
  score=ts[2]
  if final_mode(m):
   exemplar=deepcopy(score.rows[2]._tr)
   totalrow=score.rows[6]._tr
   for r in list(score.rows)[2:6]:r._tr.getparent().remove(r._tr)
   for idx,points in enumerate(sums,1):
    row=deepcopy(exemplar);totalrow.addprevious(row)
    rr=score.rows[idx+1]
    setcell(rr.cells[0],'س '+ar(idx));mark_cell(rr.cells[1],ar(points),key)
   mark_cell(score.rows[len(score.rows)-1].cells[1],ar(total),key)
   score_table_format(score)
 # Duplicate original main-question mark box/template once per real group.
 conclusion=deepcopy(ps[-1]._p)
 body=d.element.body
 start=ts[3]._tbl
 seen=False
 for el in list(body):
  if el is start:seen=True
  if seen and el.tag!=qn('w:sectPr'):body.remove(el)
 tail_rows=[];tail_spacers=[]
 # A continuation must contain at least two actual items. If the final
 # group itself has only one, move one intact item from the previous group.
 tail_group=len(m['groups']);tail_take=2
 if len(m['groups'][-1]['items'])==1 and tail_group>1:tail_group-=1;tail_take=1
 for idx,g in enumerate(m['groups'],1):
  if idx in breaks or (split_tail and idx==tail_group and idx>1 and len(g['items'])==tail_take):d.add_page_break()
  if compact_mode(m):compact_group(d,g,idx,sums[idx-1],key,('single-row' if m['mode'].startswith('monthly') and m.get('choiceLayout')=='inline' else m.get('choiceLayout','stacked')),early=str(m['grade']) in ('1','2'),tight=tight,monthly=m['mode'].startswith('monthly'))
  else:
   group_header(d,g,idx,sums[idx-1],key,qualitative)
   add_group_items(d,g,key,qualitative,m.get('choiceLayout','stacked'),period_preview=bool(m.get('trialPeriod')))
  # Capture actual item rows. Each item is indivisible and the final two
  # items must stay with the conclusion, including across a group boundary.
  group_table=d.tables[-1]
  # Fallback for Writer versions that ignore keepNext at the boundary
  # between a multi-page table and a normal paragraph. Move a real tail
  # block (two intact rows, never only the greeting) into a new table.
  if split_tail and idx==tail_group and len(g['items'])>tail_take:
   copied=deepcopy(group_table._tbl)
   for rr in list(copied.tr_lst)[:-tail_take]:copied.remove(rr)
   for rr in list(group_table._tbl.tr_lst)[-tail_take:]:group_table._tbl.remove(rr)
   d.add_page_break()
   body.insert_element_before(copied,'w:sectPr')
   group_table=Table(copied,d._body)
   tail_rows.extend((idx,r) for r in group_table.rows)
  else:tail_rows.extend((idx,r) for r in group_table.rows[-len(g['items']):])
  # Small inter-group separation, never between individual rows.
  p=d.add_paragraph();rtl_para(p,line=3 if tight else 5);p.paragraph_format.space_after=Pt(1 if tight else 2);add_run(p,' ',BLACK,False,2)
  tail_spacers.append((idx,p))
 if tail_rows:
  # Word/Writer honor keepNext across native table rows; keep last group
  # header and two final rows with the greeting, never leave it alone.
  first_tail_group=tail_rows[-min(2,len(tail_rows))][0]
  for _,row in tail_rows[-min(2,len(tail_rows)):]:
   for cell in row.cells:
    for pp in cell.paragraphs:pp.paragraph_format.keep_with_next=True
  for idx,p in tail_spacers:
   if idx>=first_tail_group:p.paragraph_format.keep_with_next=True
 body.insert_element_before(conclusion,'w:sectPr')
 Paragraph(conclusion,d._body).paragraph_format.keep_together=True
 # Do not put model, answer key, or teacher identity in document metadata.
 core=d.core_properties
 core.title=title;core.subject='نموذج الإجابة — خاص بالمعلم' if key else 'ورقة الطالب'
 core.comments='';core.keywords='';core.author='';core.last_modified_by=''
 # Localize the existing template text and cached field results too. Keep
 # PAGE/NUMPAGES fields live and editable; never alter their instruction codes.
 for part in [d.element]+[section.footer._element for section in d.sections]+[section.header._element for section in d.sections]:
  for node in part.iter(qn('w:t')):
   if node.text:node.text=display_digits(node.text)
 apply_symbol_fallback(d)
 d.save(dest)
def convert(office,work):
 profile_dir=work/'office-profile'
 profile=(profile_dir).resolve().as_uri()
 # Arabic-Indic glyphs for Writer's dynamic PAGE and NUMPAGES fields,
 # which cannot be localized by converting literal runs in the document.
 # Configure only the renderer's unique temporary profile.
 conf=profile_dir/'user'/'registrymodifications.xcu'
 if not conf.exists():
  conf.parent.mkdir(parents=True,exist_ok=True)
  conf.write_text('<?xml version="1.0" encoding="UTF-8"?><oor:items xmlns:oor="http://openoffice.org/2001/registry"><item oor:path="/org.openoffice.Office.Common/I18N/CTL"><prop oor:name="CTLTextNumerals" oor:op="fuse"><value>1</value></prop><prop oor:name="CTLFont" oor:op="fuse"><value>true</value></prop></item></oor:items>',encoding='utf-8')
 # No shell and unique profile. Restrict deadline, progress logs never returned.
 r=subprocess.run([office,'-env:UserInstallation='+profile,'--headless','--convert-to','pdf','--outdir',str(work),str(work/'student.docx'),str(work/'key.docx')],stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=22)
 need(r.returncode==0 and all((work/f).is_file() for f in ['student.pdf','key.pdf']),'Office conversion failed')
def words(p,cut=0):
 return [w for w in p.get_text('words') if w[1]>=cut]
def anchor_words(line, word, size, bold=True, color=None):
 # MuPDF releases differ: older Debian builds concatenate several styled
 # runs into one line and may return Arabic glyphs in visual (reversed)
 # order. Locate complete label words by raw character geometry instead of
 # requiring a line to contain only the label. Count every occurrence and
 # preserve its exact bounding box for student/key position verification.
 chars=[];special=[]
 for span in line.get('spans',[]):
  eligible=abs(span['size']-size)<.05 and (not bold or span['flags']&16) and (color is None or span.get('color')==color)
  if word=='درجة' and eligible and 'NotoNaskhArabic' in span.get('font',''):
   # Some Writer builds place Arabic ligature letters in extraction order
   # rather than logical order. Identify the painted span by its geometry and
   # exact glyph membership; PDF semantic red text is separately verified.
   letters=Counter();rect=None
   for c in span.get('chars',[]):
    ch=c['c']
    if ch in word:
     if c['bbox'][2]-c['bbox'][0]<.01 and letters[ch]:continue
     letters[ch]+=1;r=fitz.Rect(c['bbox']);rect=r if rect is None else rect.include_rect(r)
   if letters==Counter(word) and rect is not None:
    special.append(tuple(rect));continue
  for char in span.get('chars',[]):
   if 'NotoNaskhArabic' in span.get('font','') and char['bbox'][2]-char['bbox'][0]<.01 and chars and chars[-1][0]==char['c']:continue
   for c in unicodedata.normalize('NFKC',char['c']):
    if unicodedata.category(c)=='Cf':continue
    chars.append((c,eligible,char['bbox']))
 text=''.join(x[0] for x in chars)
 boxes=list(special)
 def letter(c):return unicodedata.category(c).startswith('L')
 for k in range(len(chars)):
  n=len(word)
  if text[k:k+n] not in (word,word[::-1]):continue
  if k and letter(text[k-1]) or k+n<len(text) and letter(text[k+n]):continue
  if not all(c[1] for c in chars[k:k+n]):continue
  r=fitz.Rect(chars[k][2])
  for c in chars[k+1:k+n]:r.include_rect(c[2])
  boxes.append(tuple(float(v) for v in r))
 return boxes
def anchors(d,item_color=None,qualitative=False,item_size=11):
 out=[]
 for i,p in enumerate(d):
  for block in p.get_text('rawdict')['blocks']:
   for line in block.get('lines',[]):
    for word,size,kind in [('السؤال',12,'group'),('مهارة' if qualitative else 'درجة',item_size,'item')]:
     for bbox in anchor_words(line,word,size,color=item_color if kind=='item' else None):
      out.append((i,kind,bbox))
 return sorted(out,key=lambda x:(x[0],round(x[2][1],1),-x[2][0]))
def norm_chars(x):
 # Extracted RTL character order is implementation-dependent; glyph presence
 # check intentionally disregards direction and whitespace. Page geometry and
 # visible output QA are checked separately.
 return Counter(c for c in unicodedata.normalize('NFKC',x) if not c.isspace() and unicodedata.category(c)!='Cf')
def drawing_geometry(page):
 # Native table and section borders/fills must stay in precisely the same
 # positions. Exclude no foreground path; watermark is a private raster.
 out=[]
 for drawing in page.get_drawings():
  rect=tuple(float(x) for x in drawing['rect'])
  need(rect[0]>=-.1 and rect[1]>=-.1 and rect[2]<=page.rect.width+.1 and rect[3]<=page.rect.height+.1,'Border outside A4 page')
  out.append((drawing['type'],rect))
 return sorted(out,key=lambda x:(x[0],*(round(v,1) for v in x[1])))
def page_tail_counts(doc,model):
 compact=compact_mode(model);qualitative=model['mode']=='skill'
 rows=anchors(doc,int(RED,16),item_size=9) if compact else anchors(doc,qualitative=qualitative,item_size=11)
 return Counter(q[0] for q in rows if q[1]=='item' and (not compact or q[2][0]<120))
def conclusion_on_page(doc,page_index):
 if 'تمنياتنا' in unicodedata.normalize('NFKC',doc[page_index].get_text()):return True
 from pdf_semantic import semantic_blue_text
 actual=semantic_blue_text(doc.name,(0,0,0),page_index)
 return 'تمنياتنا' in actual or 'تمنياتنا'[::-1] in actual
def page_tail_ok(doc,model,expected):
 counts=page_tail_counts(doc,model)
 return (sum(counts.values())>=expected and all(counts.get(i,0)>0 for i in range(len(doc)))
  and (len(doc)==1 or counts.get(len(doc)-1,0)>=2)
  and conclusion_on_page(doc,len(doc)-1))
def validate_pdfs(work,expected,model,pages=None):
 a=fitz.open(work/'student.pdf');b=fitz.open(work/'key.pdf')
 need(len(a)==len(b)>0 and len(a)<=80,'Student/key page counts differ')
 for x,y in zip(a,b):
  need(abs(x.rect.width-y.rect.width)<.01 and abs(x.rect.height-y.rect.height)<.01,'Page dimensions differ')
  gx,gy=drawing_geometry(x),drawing_geometry(y)
  need(len(gx)==len(gy) and all(u[0]==v[0] and max(abs(i-j) for i,j in zip(u[1],v[1]))<.15 for u,v in zip(gx,gy)),'Student/key table geometry differs')
  for p in [x,y]:
   need(abs(p.rect.width-595)<2 and abs(p.rect.height-842)<2,'Unexpected paper size')
   for block in p.get_text('dict')['blocks']:
    if 'lines' not in block:continue
    for line in block['lines']:
     for s in line['spans']:
      z=fitz.Rect(s['bbox']);need(z.x0>=0 and z.y0>=0 and z.x1<=p.rect.width+.1 and z.y1<=p.rect.height+.1,'Text outside page')
      if z.y1<p.rect.height-32:need(not re.search('[0-9۰-۹]',s['text']),'Non-Arabic display digit in assessment body')
 qualitative=model['mode']=='skill'
 compact=compact_mode(model)
 xa=anchors(a,qualitative=qualitative,item_size=9 if compact else 11);ya=anchors(b,qualitative=qualitative,item_size=9 if compact else 11)
 marked_count=expected+sum(len(i['partPositions'])+(len(i['matchPairs'])-1 if 'matchingPerPair' in i or 'pairMarks' in i else 0) for g in model['groups'] for i in g['items'])
 if compact:
  sg=[q for q in xa if q[1]=='group'];kg=[q for q in ya if q[1]=='group']
  need(len(sg)==len(kg)==len(model['groups']),'Rendered question heading missing')
  after_heading=xa[next(i for i,q in enumerate(xa) if q[1]=='group'):]
  need(sum(q[1]=='item' for q in after_heading)==0,'Student per-item marks unexpectedly visible or missing')
  need(sum(q[1]=='item' for q in anchors(b,int(RED,16),item_size=9))==marked_count,'Key point labels missing')
  if FONT=='Noto Naskh Arabic':
   from pdf_semantic import semantic_blue_text
   semantic_marks=semantic_blue_text(work/'key.pdf',(185,28,28),font_size=9)
   need(semantic_marks.count('درجة')+semantic_marks.count('ةجرد')==marked_count,'Semantic point label count differs')
  for u,v in zip(sg,kg):need(u[:2]==v[:2] and max(abs(i-j) for i,j in zip(u[2],v[2]))<.15,'Student/key question positions differ')
 else:
  need(len(xa)==len(ya) and len(xa)==len(model['groups'])+marked_count,'Rendered question or part point label missing')
  need(sum(q[1]=='item' for q in xa)==marked_count,'Rendered point label missing')
  need(sum(q[1]=='group' for q in xa)==len(model['groups']),'Rendered question heading missing')
  need(sum(q[1]=='item' for q in anchors(a,int(BLACK,16),qualitative))==marked_count,'Student point label color incorrect')
  need(sum(q[1]=='item' for q in anchors(b,int(BLACK if qualitative else RED,16),qualitative))==marked_count,'Key point label color incorrect')
  for u,v in zip(xa,ya):need(u[:2]==v[:2] and max(abs(i-j) for i,j in zip(u[2],v[2]))<.15,'Student/key question positions differ')
 # Check all answer characters were rendered in blue and no answer-colored
 # text exists in student PDF. This fails closed on truncation or unsupported
 # missing glyphs rather than accepting an apparently complete key.
 def colored(d,col):
  return ''.join(s['text'] for p in d for block in p.get_text('dict')['blocks'] if 'lines' in block
   for line in block['lines'] for s in line['spans'] if s['color']==col)
 expected_chars=norm_chars(display_digits(''.join(i.get('matchKeyText',i['answer']) for g in model['groups'] for i in g['items'])))
 need(not colored(a,int(BLUE,16)),'Unexpected answer ink on student paper')
 visible_blue=colored(b,int(BLUE,16))
 need(bool(visible_blue),'Answer ink missing')
 if norm_chars(visible_blue)!=expected_chars:
  # Some PDF extractors misread Arabic glyph clusters even though the PDF
  # carries exact /ActualText. Verify the original stream semantically with
  # pypdf (including color and painted glyph operators), never drop marks,
  # normalize away diacritics, or waive an actual content mismatch.
  from pdf_semantic import semantic_blue_text
  need(not semantic_blue_text(work/'student.pdf'),'Unexpected semantic answer ink on student paper')
  need(norm_chars(semantic_blue_text(work/'key.pdf'))==expected_chars,'Answer text truncated or unsupported')
 # Detect any group heading orphan and return group numbers to break before.
 anchor_rows=ya if compact else xa
 heading_indexes=[i for i,q in enumerate(anchor_rows) if q[1]=='group']
 orphans=[]
 for g,idx in enumerate(heading_indexes,1):
  need(idx+1<len(anchor_rows) and anchor_rows[idx+1][1]=='item','Question group has no rendered first item')
  if anchor_rows[idx][0]!=anchor_rows[idx+1][0]:orphans.append(g)
 if pages is not None:
  need(page_tail_ok(b,model,expected),'Empty or isolated item continuation, or conclusion displaced')
  for doc in (a,b):
   need(all(not conclusion_on_page(doc,i) for i in range(len(doc)-1)),'Conclusion appears before the final item page')
   need(conclusion_on_page(doc,len(doc)-1),'Conclusion missing on final page')
 if pages is not None:need(len(a)==pages,'Printed page count changed')
 return len(a),orphans
def apply_watermark(work):
 f=ImageFont.truetype(FONT_PATH,80)
 im=Image.new('RGBA',(1300,300),(0,0,0,0));draw=ImageDraw.Draw(im)
 draw.text((650,150),'نموذج الإجابة خاص بالمعلم',font=f,fill=(165,37,52,28),anchor='mm',direction='rtl',language='ar')
 im=im.rotate(15,expand=True,resample=Image.Resampling.BICUBIC);buf=BytesIO();im.save(buf,format='PNG')
 path=work/'key.pdf';d=fitz.open(path)
 for p in d:p.insert_image(fitz.Rect(105,265,495,440),stream=buf.getvalue(),overlay=True)
 out=work/'key-marked.pdf';d.save(out,garbage=4,deflate=True);d.close();os.replace(out,path)
def main():
 ap=ArgumentParser();ap.add_argument('--template',required=True);ap.add_argument('--work',required=True);ap.add_argument('--soffice',required=True);a=ap.parse_args()
 w=Path(a.work).resolve();template=Path(a.template)
 m,term,total,sums,count=parse_model(json.loads((w/'model.json').read_text()))
 pages=1;breaks=set();split_tail=False;tight=False
 for attempt in range(6):
  for f in ['student.pdf','key.pdf']:
   (w/f).unlink(missing_ok=True)
  for key,name in [(False,'student'),(True,'key')]:
   write_doc(m,term,total,sums,template,pages,key,w/(name+'.docx'),breaks,split_tail,tight)
  convert(a.soffice,w);n,orphans=validate_pdfs(w,count,m)
  with fitz.open(w/'key.pdf') as doc:
   tail_ok=page_tail_ok(doc,m,count);last_count=page_tail_counts(doc,m).get(n-1,0)
  # If a short monthly exam spills just a few items, try one modestly more
  # compact setting before adding a continuation; never reduce A4 dimensions
  # or early-grade question lettering below 12 pt.
  if m['mode'].startswith('monthly') and 1<n<=2 and count>=8 and (last_count<=max(2,count//5) or any(i['type']=='matching' for g in m['groups'] for i in g['items']) and last_count<=max(5,count//3)) and not tight:
   tight=True;pages=n;continue
  if n==pages and not orphans and tail_ok:break
  if not tail_ok:
   need(not split_tail,'Continuation page cannot contain a full tail block without clipping; reduce the number or length of items')
   split_tail=True
  need(not any(g in breaks for g in orphans),'Question group too large to fit its opening item')
  # Only force page break where actual renderer orphaned a heading. Avoid
  # one-page-per-question default for otherwise compact tests.
  breaks.update(orphans);pages=n
 else:raise ValueError('Unable to stabilize pair pagination')
 apply_watermark(w)
 n,orphans=validate_pdfs(w,count,m,pages)
 need(not orphans,'Orphan question heading')
 print(json.dumps({'pages':n,'items':count,'total':None if m['mode']=='skill' else str(total)}))
if __name__=='__main__':
 try:main()
 except Exception as e:
  # Only validation/runtime category, never raw documents/key output.
  print('Renderer validation failed: '+str(e)[:250],file=sys.stderr);sys.exit(1)
