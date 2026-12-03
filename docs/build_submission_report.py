"""Build the student submission report as a formatted, clickable DOCX (stdlib only)."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
from xml.sax.saxutils import escape
import re

HERE = Path(__file__).resolve().parent
SOURCE = HERE / 'DBMS_Project_Report.md'
OUTPUT = HERE / 'QSkip_Short_Project_Report.docx'
ER_IMAGE = HERE / 'ER_Diagram.png'
NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'

def rpr(bold=False, italic=False, code=False, size=None, color=None):
    props=[]
    if bold: props.append('<w:b/>')
    if italic: props.append('<w:i/>')
    if code: props.append('<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/>')
    if size: props.append(f'<w:sz w:val="{size}"/>')
    if color: props.append(f'<w:color w:val="{color}"/>')
    return '<w:rPr>'+''.join(props)+'</w:rPr>' if props else ''

def rich_runs(text):
    parts=re.split(r'(`[^`]+`|\*\*[^*]+\*\*)',text)
    runs=[]
    for part in parts:
        if not part: continue
        if part.startswith('`') and part.endswith('`'):
            value=part[1:-1]; rp=rpr(code=True,size=18,color='000000')
        elif part.startswith('**') and part.endswith('**'):
            value=part[2:-2]; rp=rpr(bold=True)
        else: value=part; rp=''
        runs.append(f'<w:r>{rp}<w:t xml:space="preserve">{escape(value)}</w:t></w:r>')
    return ''.join(runs)

def p(text='', style=None, align=None, before=None, after=None, bookmark=None, code=False):
    ppr=[]
    if style: ppr.append(f'<w:pStyle w:val="{style}"/>')
    if align: ppr.append(f'<w:jc w:val="{align}"/>')
    spacing=[]
    if before is not None: spacing.append(f'w:before="{before}"')
    if after is not None: spacing.append(f'w:after="{after}"')
    if spacing: ppr.append('<w:spacing '+' '.join(spacing)+'/>' )
    if code: ppr.append('<w:ind w:left="220"/><w:shd w:fill="F2F4F7"/>')
    prefix='<w:pPr>'+''.join(ppr)+'</w:pPr>' if ppr else ''
    if code:
        runs=f'<w:r>{rpr(code=True,size=16)}<w:t xml:space="preserve">{escape(text)}</w:t></w:r>'
    else: runs=rich_runs(text)
    if bookmark:
        bid,name=bookmark
        return f'<w:p>{prefix}<w:bookmarkStart w:id="{bid}" w:name="{name}"/>{runs}<w:bookmarkEnd w:id="{bid}"/></w:p>'
    return f'<w:p>{prefix}{runs}</w:p>'

def page_break(): return '<w:p><w:r><w:br w:type="page"/></w:r></w:p>'

def table(rows, header=True, widths=None):
    if not rows: return ''
    cols=max(len(row) for row in rows)
    widths=widths or [9360//cols]*cols
    borders='<w:tblBorders><w:top w:val="single" w:sz="5" w:color="C9D1DA"/><w:left w:val="single" w:sz="5" w:color="C9D1DA"/><w:bottom w:val="single" w:sz="5" w:color="C9D1DA"/><w:right w:val="single" w:sz="5" w:color="C9D1DA"/><w:insideH w:val="single" w:sz="4" w:color="D8DEE6"/><w:insideV w:val="single" w:sz="4" w:color="D8DEE6"/></w:tblBorders>'
    grid=''.join(f'<w:gridCol w:w="{widths[min(i,len(widths)-1)]}"/>' for i in range(cols))
    output=[f'<w:tbl><w:tblPr><w:tblW w:w="9360" w:type="dxa"/><w:tblLayout w:type="fixed"/>{borders}</w:tblPr><w:tblGrid>{grid}</w:tblGrid>']
    for ri,row in enumerate(rows):
        if header and ri==0: output.append('<w:tr><w:trPr><w:tblHeader/></w:trPr>')
        else: output.append('<w:tr>')
        for ci in range(cols):
            value=row[ci].strip() if ci<len(row) else ''
            fill='D9DEE5' if header and ri==0 else ('F7F8FA' if ri%2==0 else 'FFFFFF')
            runs=rich_runs(value)
            if header and ri==0: runs=runs.replace('<w:r>','<w:r>'+rpr(bold=True,color='000000'))
            output.append(f'<w:tc><w:tcPr><w:tcW w:w="{widths[min(ci,len(widths)-1)]}" w:type="dxa"/><w:shd w:fill="{fill}"/><w:vAlign w:val="center"/></w:tcPr><w:p><w:pPr><w:spacing w:after="40"/></w:pPr>{runs}</w:p></w:tc>')
        output.append('</w:tr>')
    output.append('</w:tbl><w:p/>')
    return ''.join(output)

def screenshot_box(label):
    border='<w:tblBorders><w:top w:val="single" w:sz="12" w:color="E89951"/><w:left w:val="single" w:sz="12" w:color="E89951"/><w:bottom w:val="single" w:sz="12" w:color="E89951"/><w:right w:val="single" w:sz="12" w:color="E89951"/></w:tblBorders>'
    rows=[]
    rows.append('<w:tr><w:tc><w:tcPr><w:tcW w:w="9360" w:type="dxa"/><w:shd w:fill="FFF5EA"/></w:tcPr><w:p>'+rich_runs('SCREENSHOT TO ADD: '+label)+'</w:p></w:tc></w:tr>')
    rows.append('<w:tr><w:trPr><w:trHeight w:val="1450" w:hRule="atLeast"/></w:trPr><w:tc><w:tcPr><w:tcW w:w="9360" w:type="dxa"/></w:tcPr><w:p><w:pPr><w:jc w:val="center"/></w:pPr>'+rich_runs('[Paste the matching screenshot in this space]')+'</w:p></w:tc></w:tr>')
    return '<w:tbl><w:tblPr><w:tblW w:w="9360" w:type="dxa"/>'+border+'</w:tblPr><w:tblGrid><w:gridCol w:w="9360"/></w:tblGrid>'+''.join(rows)+'</w:tbl><w:p/>'

def er_picture():
    cx,cy=6096000,5562600
    return f'''<w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="{cx}" cy="{cy}"/><wp:docPr id="1" name="QSkip Entity Relationship Diagram"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="0" name="ER_Diagram.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="{cx}" cy="{cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>'''

def process_picture():
    cx,cy=5900000,2360000
    return f'''<w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="{cx}" cy="{cy}"/><wp:docPr id="2" name="QSkip Order Status Life Cycle"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="1" name="QSkip_Order_Status_Life_Cycle.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rId5"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="{cx}" cy="{cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>'''

def slug(title):
    val=re.sub(r'[^a-zA-Z0-9]+','_',title).strip('_').lower()
    return ('sec_'+val)[:38]

def build_body():
    lines=SOURCE.read_text(encoding='utf-8').splitlines()
    # The first project title/subtitle are used on the cover page.
    content=[]; headings=[]; in_code=False; code=[]
    i=next((n for n,line in enumerate(lines) if line.strip()=='## Abstract'),0)
    bookmark_id=10
    while i<len(lines):
        line=lines[i].rstrip()
        if line=='---': i+=1; continue
        if line.startswith('```'):
            if in_code:
                content.extend(p(c,code=True,after=20) for c in code); content.append(p('')); code=[]; in_code=False
            else: in_code=True
            i+=1; continue
        if in_code: code.append(line); i+=1; continue
        if line.startswith('## ') or line.startswith('### ') or line.startswith('#### '):
            depth=len(line)-len(line.lstrip('#'))
            level=1 if depth==2 else 2
            title=line[depth+1:].strip()
            if not title: i+=1; continue
            mark=slug(title); headings.append((title,mark,level))
            content.append(p(title,'Heading1' if level==1 else 'Heading2',before=240 if level==1 else 160,after=100,bookmark=(bookmark_id,mark)))
            bookmark_id+=1; i+=1; continue
        if line.startswith('[[SCREENSHOT:'):
            content.append(screenshot_box(line.removeprefix('[[SCREENSHOT:').removesuffix(']]').strip())); i+=1; continue
        if line.strip() == '[[PROCESS_CYCLE]]':
            content.append(process_picture()); i+=1; continue
        if line.strip() == '[[ER_DIAGRAM]]':
            content.append(er_picture()); i+=1; continue
        if line.startswith('![Entity relationship diagram]'):
            content.append(er_picture()); content.append(p('Figure 1. Entity relationship diagram of the QSkip database.',align='center')); i+=1; continue
        if line.strip().startswith('|'):
            table_lines=[]
            while i<len(lines) and lines[i].strip().startswith('|'):
                cells=[v.strip() for v in lines[i].strip().strip('|').split('|')]
                if not all(re.fullmatch(r':?-{3,}:?',v.replace(' ','')) for v in cells): table_lines.append(cells)
                i+=1
            content.append(table(table_lines)); continue
        if line.startswith('- '): content.append(p('•  '+line[2:],after=60)); i+=1; continue
        if re.match(r'^\d+\. ',line): content.append(p(line,after=60)); i+=1; continue
        if line.startswith('> '): content.append(p(line[2:],'Quote')); i+=1; continue
        if line.strip(): content.append(p(line.replace('  ',' '),after=100))
        i+=1
    return content,headings

def cover_and_frontmatter(headings):
    parts=[]
    parts += [p('QSkip','Title',align='center',before=1400,after=120),p('CAMPUS CANTEEN PRE-ORDER AND PICKUP QUEUE','Subtitle',align='center',after=80),p('SHORT PROJECT REPORT','Heading1',align='center',before=80,after=800)]
    parts.append(p('Submitted in partial fulfillment of the requirements for the DBMS course','Normal',align='center',after=600))
    parts.append(table([['Institution / College','________________________________________'],['Department','________________________________________'],['Academic year / semester','________________________________________'],['Project guide / faculty','________________________________________']],header=False,widths=[3600,5760]))
    parts += [p('PROJECT TEAM — GROUP OF THREE','Heading2',align='center',before=360,after=80),table([['Member','Name','Roll / Registration No.'],['1','____________________________','____________________________'],['2','____________________________','____________________________'],['3','____________________________','____________________________']],widths=[900,4230,4230]),p('Place: ________________________________     Date: ________________________________','Normal',align='center',before=500),page_break()]

    parts += [p('CERTIFICATE','Title',align='center',before=700,after=500),p('This is to certify that the project report titled “QSkip — Campus Canteen Pre-Order System” is submitted by the following group of students as part of the requirements for the DBMS course. The work has been completed under the guidance of the faculty member named below. The project and report are submitted for academic evaluation.','Normal',before=100,after=450)]
    parts.append(table([['Student name','Roll / registration number'],['________________________________','________________________________'],['________________________________','________________________________'],['________________________________','________________________________']],header=True,widths=[4680,4680]))
    parts += [p('College / Institution: ______________________________________________________________','Normal',before=280),p('Department / Course / Semester: _____________________________________________________','Normal'),p('Project guide / faculty name: _______________________________________________________','Normal'),p('Academic year: __________________________    Submission date: _______________________','Normal',after=700)]
    parts.append(table([['Project Guide / Supervisor','Head of Department','External Examiner'],['Signature: __________________','Signature: __________________','Signature: __________________'],['Date: ______________________','Date: ______________________','Date: ______________________']],header=True,widths=[3120,3120,3120]))
    parts += [p('(Fill in the institution, student, course and signature details manually before submission.)','Caption',align='center',before=400),page_break()]

    parts += [p('INDEX','Title',align='center',before=200,after=80),p('Click a section title to jump to that part of the report.')]
    for title,anchor,level in headings:
        indent='  ' if level==2 else ''
        parts.append(f'<w:p><w:pPr><w:ind w:left="{360 if level==2 else 0}"/><w:spacing w:after="90"/></w:pPr><w:hyperlink w:anchor="{anchor}" w:history="1"><w:r><w:rPr><w:color w:val="000000"/><w:u w:val="single"/></w:rPr><w:t xml:space="preserve">{escape(indent+title)}</w:t></w:r></w:hyperlink></w:p>')
    parts.append(page_break())
    return parts

def make_docx():
    body,headings=build_body()
    doc=cover_and_frontmatter(headings)+body
    document='''<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>'''+''.join(doc)+'''<w:sectPr><w:footerReference w:type="default" r:id="rId3"/><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1080" w:right="1080" w:bottom="1080" w:left="1080" w:header="500" w:footer="500"/></w:sectPr></w:body></w:document>'''
    styles='''<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="21"/><w:color w:val="000000"/></w:rPr><w:pPr><w:spacing w:after="110" w:line="280" w:lineRule="auto"/></w:pPr></w:style><w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:rPr><w:b/><w:rFonts w:ascii="Times New Roman"/><w:sz w:val="40"/><w:color w:val="000000"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Subtitle"><w:name w:val="Subtitle"/><w:basedOn w:val="Normal"/><w:rPr><w:b/><w:sz w:val="25"/><w:color w:val="000000"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:uiPriority w:val="9"/><w:qFormat/><w:pPr><w:keepNext/><w:outlineLvl w:val="0"/><w:spacing w:before="300" w:after="140"/></w:pPr><w:rPr><w:b/><w:sz w:val="30"/><w:color w:val="000000"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:uiPriority w:val="9"/><w:qFormat/><w:pPr><w:keepNext/><w:outlineLvl w:val="1"/><w:spacing w:before="190" w:after="100"/></w:pPr><w:rPr><w:b/><w:sz w:val="24"/><w:color w:val="000000"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:pPr><w:ind w:left="500"/></w:pPr><w:rPr><w:i/><w:color w:val="000000"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Caption"><w:name w:val="Caption"/><w:basedOn w:val="Normal"/><w:rPr><w:i/><w:sz w:val="18"/><w:color w:val="000000"/></w:rPr></w:style></w:styles>'''
    footer='''<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:color w:val="000000"/><w:sz w:val="18"/></w:rPr><w:t>QSkip Project Report  •  Page </w:t></w:r><w:fldSimple w:instr="PAGE"><w:r><w:t>1</w:t></w:r></w:fldSimple></w:p></w:ftr>'''
    content='''<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/></Types>'''
    rootrels='''<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'''
    rels='''<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/ER_Diagram.png"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/><Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId5" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/QSkip_Order_Status_Life_Cycle.png"/></Relationships>'''
    with ZipFile(OUTPUT,'w',ZIP_DEFLATED) as z:
        z.writestr('[Content_Types].xml',content); z.writestr('_rels/.rels',rootrels)
        z.writestr('word/document.xml',document); z.writestr('word/styles.xml',styles); z.writestr('word/footer1.xml',footer)
        z.writestr('word/_rels/document.xml.rels',rels); z.write(ER_IMAGE,'word/media/ER_Diagram.png')
        z.write(HERE / 'QSkip_Order_Status_Life_Cycle.png','word/media/QSkip_Order_Status_Life_Cycle.png')
    print(OUTPUT)

if __name__=='__main__': make_docx()
