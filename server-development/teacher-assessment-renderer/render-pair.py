#!/usr/bin/env python3
"""Renders original Al-Hani template in an isolated temporary directory.
Only trusted service code can call this. Model is data, never executable.
No signing, storage, or external actions."""
from pathlib import Path
from argparse import ArgumentParser
from decimal import Decimal,InvalidOperation
from collections import Counter
from copy import deepcopy
import json,re,sys,subprocess,os,unicodedata
import fitz
from PIL import Image, ImageFont,ImageDraw
from io import BytesIO
from docx import Document
from docx.shared import Pt,Cm,RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT,WD_CELL_VERTICAL_ALIGNMENT,WD_TABLE_DIRECTION
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.table import Table
from docx.text.paragraph import Paragraph
from docx.text.run import Run

BLACK='000000';RED='B91C1C';BLUE='174EA6'
FONT='Noto Sans Arabic';WIDTH=18.6
NUMS=str.maketrans('0123456789.','٠١٢٣٤٥٦٧٨٩٫')
LETTERS='أبجدهوزحطيكلمنسعفصقرشتثخذضظغ'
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
'skill':'تهيئة ومتابعة المهارات – تقويم تكويني'}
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

def parse_model(m):
 need(isinstance(m,dict),'Invalid model')
 for k,n in [('schoolName',100),('academicYear',30),('grade',40),('subject',50),('variantCode',12)]:
  m[k]=clean(str(m.get(k,'')),n,k)
 sem=str(m.get('semester',''))
 term={'1':'الأول','2':'الثاني','الأول':'الأول','الثاني':'الثاني','first':'الأول','second':'الثاني','١':'الأول','٢':'الثاني'}.get(sem)
 need(term,'Invalid semester')
 mode=m.get('mode');need(mode in MODES,'Unsupported mode')
 need(mode!='final-second' or term=='الثاني','Second round not permitted for first term')
 minutes=m.get('minutes')
 need(isinstance(minutes,int) and not isinstance(minutes,bool) and 1<=minutes<=360,'Invalid duration')
 total=dec(m.get('total'));seen=set();groups=m.get('groups')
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
   if i.get('rubric') is not None and i['rubric']!='':
    i['rubric']=clean(i['rubric'],500,'rubric')
   i['markValue']=dec(i.get('mark'));points+=i['markValue']
   i['partPositions']=part_positions(i['prompt'],i.get('partMarks'),i['markValue'])
   options=i.get('options') or []
   need(isinstance(options,list) and len(options)<=10,'Invalid options')
   opts=[]
   for j,o in enumerate(options):
    if isinstance(o,str):opts.append(clean(o,240,'option'))
    elif isinstance(o,dict):opts.append(clean(o.get('text'),240,'option'))
    else: raise ValueError('Invalid option')
   need(i['type']!='multiple-choice' or len(opts)>=2,'Multiple choice needs options')
   i['displayOptions']=opts
  sums.append(points)
 need(count<=150 and sum(sums)==total,'Allocated marks do not match requested total')
 return m,term,total,sums,count

def setp(p,t):
 if p.runs:p.runs[0].text=t
 else:p.add_run(t)
 for r in p.runs[1:]:r.text=''
def setcell(c,t):
 setp(c.paragraphs[0],t)
def color_run(r,color):r.font.color.rgb=RGBColor.from_string(color)
def mark_cell(c,t,key):
 setcell(c,t);color_run(c.paragraphs[0].runs[0],RED if key else BLACK)
def append_like(p,prev,text,color):
 el=deepcopy(prev._r);p._p.append(el);r=Run(el,p);r.text=text;color_run(r,color);return r
def mark_para(p,prefix,value,key):
 setp(p,prefix);append_like(p,p.runs[0],value,RED if key else BLACK)
def rtl_para(p,center=False,keep=False,size=11,line=17):
 p.alignment=WD_ALIGN_PARAGRAPH.CENTER if center else WD_ALIGN_PARAGRAPH.LEFT
 pp=p._p.get_or_add_pPr()
 if pp.find(qn('w:bidi')) is None: pp.append(OxmlElement('w:bidi'))
 f=p.paragraph_format;f.space_before=Pt(0);f.space_after=Pt(0);f.line_spacing=Pt(line);f.keep_with_next=keep;f.keep_together=True
 return p
def add_run(p,text,color=BLACK,bold=False,size=11):
 r=p.add_run(text);r.font.name=FONT;r.font.size=Pt(size);r.bold=bold;color_run(r,color)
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
def no_borders(t):
 borders=OxmlElement('w:tblBorders')
 for side in ['top','left','bottom','right','insideH','insideV']:
  e=OxmlElement('w:'+side);e.set(qn('w:val'),'nil');borders.append(e)
 t._tbl.tblPr.append(borders)
def label(n): return LETTERS[n] if n<len(LETTERS) else ar(n+1)
# Compute explicit answer line count using font width including Arabic shaping.
# Layout reserves same number of 17-point lines in both documents. Long answers
# are split by words and rejected if impossible to accommodate; no tiny fonts.
FONT_PATH=os.environ.get('HANI_ASSESSMENT_FONT','/usr/share/fonts/truetype/noto/NotoSansArabic-Regular.ttf')
F=ImageFont.truetype(FONT_PATH,44)
def wrap_text(x,limit=1400):
 out=[]
 for segment in x.replace('\t',' ').splitlines():
  words=segment.split()
  if not words:out.append('');continue
  row=''
  for w in words:
   need(F.getlength(w,direction='rtl')<=limit,'Unbreakable text too wide')
   candidate=(row+' '+w).strip()
   if row and F.getlength(candidate,direction='rtl')>limit:
    out.append(row);row=w
   else:row=candidate
  out.append(row)
 return out or ['']
def newpara(cell,text,color=BLACK,bold=False,initial=False,keep=True,center=False):
 p=cell.paragraphs[0] if initial else cell.add_paragraph()
 rtl_para(p,center,keep);add_run(p,text,color,bold);return p
def add_item(d,item,index,key):
 # Prompt and point labels are in the SAME paragraph. Answer area uses fixed
 # prewrapped line slots shared by student and key; rubric has reserved lines.
 t=d.add_table(rows=1,cols=1)
 t.autofit=False;t.alignment=WD_TABLE_ALIGNMENT.CENTER;t.table_direction=WD_TABLE_DIRECTION.RTL
 t.columns[0].width=Cm(WIDTH);c=t.cell(0,0);c.width=Cm(WIDTH);c.vertical_alignment=WD_CELL_VERTICAL_ALIGNMENT.TOP
 no_borders(t);row=t.rows[0];tr=row._tr.get_or_add_trPr();tr.append(OxmlElement('w:cantSplit'))
 p=c.paragraphs[0];rtl_para(p,keep=True)
 add_run(p,label(index)+') ',BLACK,True)
 add_run(p,'('+ar(item['markValue'])+' درجة)\u00a0',RED if key else BLACK,True)
 cursor=0
 for _,end,value in item['partPositions']:
  add_run(p,item['prompt'][cursor:end],BLACK)
  add_run(p,' ('+ar(value)+' درجة)\u00a0',RED if key else BLACK,True)
  cursor=end
 add_run(p,item['prompt'][cursor:],BLACK)
 for j,op in enumerate(item['displayOptions']):
  newpara(c,'('+label(j)+') '+op)
 # Keep prompt, choices, answers in one item row. Limit high enough for
 # intended normal content while a too-long item fails rather than clipping.
 ans=wrap_text(item['answer'])
 rub=wrap_text(item['rubric']) if item.get('rubric') else []
 need(len(ans)+len(rub)+len(item['displayOptions'])<=18,'Item too tall for one page')
 newpara(c,'الإجابة:',BLACK,True)
 for text in ans:
  newpara(c,text if key else '................................................................................',BLUE if key else BLACK,False)
 if rub:
  rp=newpara(c,'سلم التصحيح:' if key else ' ',RED if key else BLACK,True);rp.alignment=WD_ALIGN_PARAGRAPH.RIGHT
  for text in rub:
   rp=newpara(c,text if key else ' ',RED if key else BLACK);rp.alignment=WD_ALIGN_PARAGRAPH.RIGHT
 # Last line ends the item. Avoid forcing next item onto same page.
 c.paragraphs[-1].paragraph_format.keep_with_next=False
 # Final tiny spacer independent of text content.
 p=d.add_paragraph();rtl_para(p,line=5);p.paragraph_format.space_after=Pt(2);add_run(p,' ',BLACK,False,2)
def write_doc(m,term,total,sums,template,pages,key,dest,breaks=()):
 d=Document(template);ps=list(d.paragraphs);ts=list(d.tables)
 hdr=ts[0].cell(0,2).paragraphs
 # Canonical logo and government/department identity untouched.
 setp(ts[0].cell(0,0).paragraphs[3],m['schoolName'])
 for idx,val in [(2,'المادة: '+m['subject']),(3,'الصف: '+ar(m['grade'])),
                 (4,'الزمن: '+ar(m['minutes'])+' دقيقة'),(5,'عدد الصفحات: '+ar(pages))]:setp(hdr[idx],val)
 title=MODES[m['mode']].format(term=term)
 if m['mode'].startswith('monthly'):title+=' – الفصل الدراسي ('+term+')'
 setp(ps[1],title)
 setp(ps[2],'العام الدراسي: '+ar(m['academicYear'])+' هـ – النموذج ('+m['variantCode']+')'+(' – نموذج الإجابة: خاص بالمعلم' if key else ' – ورقة الطالب'))
 if key:color_run(ps[2].runs[0],'A22C35')
 mark_para(ps[3],'الدرجة الكلية للاختبار: ',ar(total)+' درجة',key)
 mark_para(ps[4],'الدرجة النهائية بعد التصحيح: ............... من ',ar(total),key)
 # Dynamic score rows from template — preserve all column/merge/border formats.
 score=ts[2]
 exemplar=deepcopy(score.rows[2]._tr)
 totalrow=score.rows[6]._tr
 for r in list(score.rows)[2:6]:r._tr.getparent().remove(r._tr)
 for idx,points in enumerate(sums,1):
  row=deepcopy(exemplar);totalrow.addprevious(row)
  rr=score.rows[idx+1]
  setcell(rr.cells[0],'س '+ar(idx));mark_cell(rr.cells[1],ar(points),key)
 mark_cell(score.rows[len(score.rows)-1].cells[1],ar(total),key)
 # Duplicate original main-question mark box/template once per real group.
 markbox=deepcopy(ts[3]._tbl)
 conclusion=deepcopy(ps[-1]._p)
 body=d.element.body
 start=ts[3]._tbl
 seen=False
 for el in list(body):
  if el is start:seen=True
  if seen and el.tag!=qn('w:sectPr'):body.remove(el)
 for idx,g in enumerate(m['groups'],1):
  if idx in breaks:d.add_page_break()
  tbl=deepcopy(markbox);body.insert_element_before(tbl,'w:sectPr')
  t=Table(tbl,d)
  setp(t.cell(0,0).paragraphs[0],'السؤال '+ar(idx)+': '+g['title'])
  mark_cell(t.cell(1,1),ar(sums[idx-1]),key)
  keep_table(t)
  for k,item in enumerate(g['items']):add_item(d,item,k,key)
 body.insert_element_before(conclusion,'w:sectPr')
 # Do not put model, answer key, or teacher identity in document metadata.
 core=d.core_properties
 core.title=title;core.subject='نموذج الإجابة — خاص بالمعلم' if key else 'ورقة الطالب'
 core.comments='';core.keywords='';core.author='';core.last_modified_by=''
 d.save(dest)
def convert(office,work):
 profile=(work/'office-profile').resolve().as_uri()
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
 chars=[]
 for span in line.get('spans',[]):
  eligible=abs(span['size']-size)<.05 and (not bold or span['flags']&16) and (color is None or span.get('color')==color)
  for char in span.get('chars',[]):
   for c in unicodedata.normalize('NFKC',char['c']):
    if unicodedata.category(c)=='Cf':continue
    chars.append((c,eligible,char['bbox']))
 text=''.join(x[0] for x in chars)
 boxes=[]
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
def anchors(d,item_color=None):
 out=[]
 for i,p in enumerate(d):
  for block in p.get_text('rawdict')['blocks']:
   for line in block.get('lines',[]):
    for word,size,kind in [('السؤال',12,'group'),('درجة',11,'item')]:
     for bbox in anchor_words(line,word,size,color=item_color if kind=='item' else None):
      out.append((i,kind,bbox))
 return sorted(out,key=lambda x:(x[0],round(x[2][1],1),-x[2][0]))
def norm_chars(x):
 # Extracted RTL character order is implementation-dependent; glyph presence
 # check intentionally disregards direction and whitespace. Page geometry and
 # visible output QA are checked separately.
 return Counter(c for c in unicodedata.normalize('NFKC',x) if not c.isspace() and unicodedata.category(c)!='Cf')
def validate_pdfs(work,expected,model,pages=None):
 a=fitz.open(work/'student.pdf');b=fitz.open(work/'key.pdf')
 need(len(a)==len(b)>0 and len(a)<=80,'Student/key page counts differ')
 for x,y in zip(a,b):
  need(abs(x.rect.width-y.rect.width)<.01 and abs(x.rect.height-y.rect.height)<.01,'Page dimensions differ')
  for p in [x,y]:
   need(abs(p.rect.width-595)<2 and abs(p.rect.height-842)<2,'Unexpected paper size')
   for block in p.get_text('dict')['blocks']:
    if 'lines' not in block:continue
    for line in block['lines']:
     for s in line['spans']:
      z=fitz.Rect(s['bbox']);need(z.x0>=0 and z.y0>=0 and z.x1<=p.rect.width+.1 and z.y1<=p.rect.height+.1,'Text outside page')
 xa=anchors(a);ya=anchors(b)
 marked_count=expected+sum(len(i['partPositions']) for g in model['groups'] for i in g['items'])
 need(len(xa)==len(ya) and len(xa)==len(model['groups'])+marked_count,'Rendered question or part point label missing')
 need(sum(q[1]=='item' for q in xa)==marked_count,'Rendered point label missing')
 need(sum(q[1]=='group' for q in xa)==len(model['groups']),'Rendered question heading missing')
 need(sum(q[1]=='item' for q in anchors(a,int(BLACK,16)))==marked_count,'Student point label color incorrect')
 need(sum(q[1]=='item' for q in anchors(b,int(RED,16)))==marked_count,'Key point label color incorrect')
 for u,v in zip(xa,ya):
  need(u[:2]==v[:2] and max(abs(i-j) for i,j in zip(u[2],v[2]))<.15,'Student/key question positions differ')
 # Check all answer characters were rendered in blue and no answer-colored
 # text exists in student PDF. This fails closed on truncation or unsupported
 # missing glyphs rather than accepting an apparently complete key.
 def colored(d,col):
  return ''.join(s['text'] for p in d for block in p.get_text('dict')['blocks'] if 'lines' in block
   for line in block['lines'] for s in line['spans'] if s['color']==col)
 expected_chars=norm_chars(''.join(i['answer'] for g in model['groups'] for i in g['items']))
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
 heading_indexes=[i for i,q in enumerate(xa) if q[1]=='group']
 orphans=[]
 for g,idx in enumerate(heading_indexes,1):
  need(idx+1<len(xa) and xa[idx+1][1]=='item','Question group has no rendered first item')
  if xa[idx][0]!=xa[idx+1][0]:orphans.append(g)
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
 pages=1;breaks=set()
 for attempt in range(3):
  for f in ['student.pdf','key.pdf']:
   (w/f).unlink(missing_ok=True)
  for key,name in [(False,'student'),(True,'key')]:
   write_doc(m,term,total,sums,template,pages,key,w/(name+'.docx'),breaks)
  convert(a.soffice,w);n,orphans=validate_pdfs(w,count,m)
  if n==pages and not orphans:break
  need(not any(g in breaks for g in orphans),'Question group too large to fit its opening item')
  # Only force page break where actual renderer orphaned a heading. Avoid
  # one-page-per-question default for otherwise compact tests.
  breaks.update(orphans);pages=n
 else:raise ValueError('Unable to stabilize pair pagination')
 apply_watermark(w)
 n,orphans=validate_pdfs(w,count,m,pages)
 need(not orphans,'Orphan question heading')
 print(json.dumps({'pages':n,'items':count,'total':str(total)}))
if __name__=='__main__':
 try:main()
 except Exception as e:
  # Only validation/runtime category, never raw documents/key output.
  print('Renderer validation failed: '+str(e)[:250],file=sys.stderr);sys.exit(1)
