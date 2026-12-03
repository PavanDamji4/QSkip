"""Build the supplied Markdown guide as a DOCX using only Python's standard library."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
from xml.sax.saxutils import escape

HERE = Path(__file__).resolve().parent
SOURCE = HERE / 'QSkip_Project_Pitch_and_Demo_Guide.md'
OUTPUT = HERE / 'QSkip_Project_Pitch_and_Demo_Guide.docx'
IMAGE = HERE / 'QSkip_Working_Cycle.png'

def paragraph(text, style=None, code=False):
    ppr = f'<w:pPr><w:pStyle w:val="{style}"/></w:pPr>' if style else ''
    if code: ppr = '<w:pPr><w:ind w:left="220"/><w:shd w:fill="F1F4F8"/></w:pPr>'
    if not text: return '<w:p/>'
    safe = escape(text)
    runpr = '<w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/><w:sz w:val="17"/></w:rPr>' if code else ''
    return f'<w:p>{ppr}<w:r>{runpr}<w:t xml:space="preserve">{safe}</w:t></w:r></w:p>'

def picture_paragraph():
    cx, cy = 6309936, 3435408
    return f'''<w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="{cx}" cy="{cy}"/><wp:docPr id="1" name="QSkip Working Cycle"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="0" name="QSkip_Working_Cycle.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="{cx}" cy="{cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>'''

def build():
    body=[]; in_code=False
    for raw in SOURCE.read_text(encoding='utf-8').splitlines():
        s=raw.rstrip()
        if s.strip().startswith('```'):
            in_code=not in_code; continue
        if s == '[[DIAGRAM]]': body.append(picture_paragraph()); continue
        if in_code: body.append(paragraph(s,code=True)); continue
        if s.startswith('# '): body.append(paragraph(s[2:],'Title'))
        elif s.startswith('## '): body.append(paragraph(s[3:],'Heading1'))
        elif s.startswith('### '): body.append(paragraph(s[4:],'Heading2'))
        elif s.startswith('|'):
            cells=[x.strip() for x in s.strip('|').split('|')]
            if cells and all(set(c) <= {'-',':',' '} for c in cells): continue
            body.append(paragraph('   •   '.join(cells)))
        elif s.startswith('- '): body.append(paragraph('•  '+s[2:]))
        elif s:
            # Remove lightweight Markdown emphasis/code delimiters for a clean Word reading copy.
            clean=s.replace('**','').replace('`','')
            body.append(paragraph(clean))
        else: body.append('<w:p/>')
    xml='''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>'''+''.join(body)+'''<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="900" w:right="900" w:bottom="900" w:left="900" w:header="450" w:footer="450"/></w:sectPr></w:body></w:document>'''
    styles='''<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:rPr><w:rFonts w:ascii="Aptos" w:hAnsi="Aptos"/><w:sz w:val="20"/><w:color w:val="283342"/></w:rPr><w:pPr><w:spacing w:after="120"/></w:pPr></w:style><w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:rPr><w:b/><w:sz w:val="36"/><w:color w:val="F47721"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:uiPriority w:val="9"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="120"/></w:pPr><w:rPr><w:b/><w:sz w:val="30"/><w:color w:val="182335"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:uiPriority w:val="9"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="180" w:after="80"/></w:pPr><w:rPr><w:b/><w:sz w:val="24"/><w:color w:val="F47721"/></w:rPr></w:style></w:styles>'''
    rels='''<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/QSkip_Working_Cycle.png"/></Relationships>'''
    content='''<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>'''
    package_rels='''<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'''
    with ZipFile(OUTPUT,'w',ZIP_DEFLATED) as z:
        z.writestr('[Content_Types].xml',content); z.writestr('_rels/.rels',package_rels)
        z.writestr('word/document.xml',xml); z.writestr('word/styles.xml',styles)
        z.writestr('word/_rels/document.xml.rels',rels); z.write(IMAGE,'word/media/QSkip_Working_Cycle.png')
    print(OUTPUT)

if __name__=='__main__': build()
