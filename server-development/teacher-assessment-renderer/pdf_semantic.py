"""Exact color-specific Unicode from trusted LibreOffice-produced PDFs.

pypdf parses PDF operators and ToUnicode CMaps. PDF ActualText replaces the
marked glyph sequence exactly once, per PDF 32000 semantics. This is separate
from MuPDF geometric/visible-span checks and never rewrites the output PDFs.
"""
from collections import Counter
from pypdf import PdfReader
from pypdf._cmap import get_encoding
from pypdf.generic import ContentStream,TextStringObject,ByteStringObject

def require(ok):
    if not ok:
        raise ValueError('Unsupported semantic PDF text structure')

def semantic_blue_text(path, target=(23,78,166), page_index=None, font_size=None):
    doc = PdfReader(path,strict=True)
    result = []
    for i,page in enumerate(doc.pages):
        if page_index is not None and i!=page_index:continue
        resources = page['/Resources']
        fonts = resources['/Font']
        xobjects = resources.get('/XObject',{})
        color, font, render_mode, size = (0,0,0), None, 0, None
        saved, marked, mappings = [], [], {}
        def actual_block():
            return next((m for m in reversed(marked) if m is not None),None)
        def decode(raw):
            require(font is not None)
            if font not in mappings:
                f = fonts[font].get_object()
                require('/ToUnicode' in f)
                _, mapping = get_encoding(f)
                subtype = f.get('/Subtype')
                if subtype in ('/TrueType','/Type1'):
                    sz=1
                else:
                    require(subtype=='/Type0' and f.get('/Encoding') in ('/Identity-H','/Identity-V'))
                    sz=2
                mappings[font] = sz,mapping
            sz,mapping = mappings[font]
            require(len(raw)%sz == 0)
            chars = []
            for n in range(0,len(raw),sz):
                chunk = raw[n:n+sz]
                k = chunk.decode('charmap' if sz==1 else 'utf-16-be',errors='surrogatepass')
                require(k in mapping and isinstance(mapping[k],str))
                chars.append(mapping[k])
            return ''.join(chars)
        def show(x):
            nonlocal color
            require(isinstance(x,(TextStringObject,ByteStringObject)))
            raw=x.original_bytes if isinstance(x,TextStringObject) else bytes(x)
            if not raw:
                return
            require(color is not None)
            a=actual_block()
            selected=color==target and (font_size is None or size is not None and abs(size-font_size)<.05)
            if a is not None:
                # A single ActualText run must be genuinely painted in the
                # same text color, never inserted as invisible metadata.
                require(a['color'] is None or a['color']==color)
                a['color']=color
                a['painted']+=len(raw)
                require(a['selected'] is None or a['selected']==selected)
                a['selected']=selected
                if selected:
                    require(render_mode==0)
                    require(font is not None and font in fonts)
            elif selected:
                require(render_mode==0)
                result.append(decode(raw))
        for operands,op in ContentStream(page.get_contents(),doc).operations:
            if op==b'q':
                saved.append((color,font,render_mode,size))
            elif op==b'Q':
                require(bool(saved))
                color,font,render_mode,size=saved.pop()
            elif op==b'rg':
                require(len(operands)==3 and all(0<=float(i)<=1 for i in operands))
                color=tuple(round(float(i)*255) for i in operands)
            elif op==b'g':
                require(len(operands)==1 and 0<=float(operands[0])<=1)
                color=(round(float(operands[0])*255),)*3
            elif op in (b'k',b'cs',b'sc',b'scn'):
                color=None  # nonstandard fill color must not bypass the check
            elif op==b'Tf':
                font=str(operands[0]);size=float(operands[1])
            elif op==b'Tr':
                render_mode=int(operands[0])
            elif op in (b'BMC',b'BDC'):
                block=None
                if op==b'BDC':
                    props=operands[1]
                    require(isinstance(props,dict)) # LO uses direct properties
                    if '/ActualText' in props:
                        require(actual_block() is None)
                        actual=props['/ActualText']
                        require(isinstance(actual,TextStringObject))
                        block={'text':str(actual),'painted':0,'color':None,'selected':None}
                marked.append(block)
            elif op==b'EMC':
                require(bool(marked))
                block=marked.pop()
                if block is not None and block['selected'] is True:
                    require(block['painted']>0)
                    result.append(block['text'])
            elif op==b'Tj' or op==b"'" or op==b'"':
                show(operands[-1])
            elif op==b'TJ':
                for part in operands[0]:
                    if isinstance(part,(TextStringObject,ByteStringObject)):show(part)
                    else:require(isinstance(part,(int,float)))
            elif op==b'Do':
                # Images (logo and watermark) cannot carry PDF text. Reject
                # forms because their content would need a recursive audit.
                require(xobjects[operands[0]].get_object().get('/Subtype')=='/Image')
        require(not saved and not marked)
    return ''.join(result)
