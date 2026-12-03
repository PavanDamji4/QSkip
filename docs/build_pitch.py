"""Render the QSkip workflow diagram and package the pitch guide as DOCX."""
from pathlib import Path
import math
import subprocess
import sys

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
DOCS = ROOT / 'docs'
DIAGRAM = DOCS / 'QSkip_Working_Cycle.png'

def font(size, bold=False):
    path = Path(r'C:\Windows\Fonts\segoeuib.ttf' if bold else r'C:\Windows\Fonts\segoeui.ttf')
    return ImageFont.truetype(str(path), size) if path.exists() else ImageFont.load_default()

def draw_workflow():
    width, height = 1800, 980
    image = Image.new('RGB', (width, height), '#FAF8F5')
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle((46, 42, width-46, height-42), radius=30, fill='white', outline='#E3E7EC', width=2)
    draw.text((92, 78), 'QSkip | Order to pickup', font=font(42, True), fill='#182335')
    draw.text((94, 134), 'A slot-first ordering cycle with capacity checks, timed negotiation and verified handoff', font=font(23), fill='#697586')
    steps = [
        ('01', 'Choose food', 'Student selects available\nitems and a pickup slot.'),
        ('02', 'Check capacity', 'MySQL checks slot status,\ncapacity and order load.'),
        ('03', 'Manager decision', 'Accept the request or send\na different slot / counter-offer.'),
        ('04', 'Confirm & pay', 'Student accepts the offer\nbefore its timer expires, then pays.'),
        ('05', 'Slot queue', 'Payment assigns a pickup\ncode and sequential token.'),
        ('06', 'Prepare order', 'Manager works the queue by\npickup slot and updates status.'),
        ('07', 'Verify pickup', 'Student shows pickup code;\nmanager confirms collection.'),
    ]
    positions = [(90,235),(525,235),(960,235),(1395,235),(1395,575),(960,575),(525,575)]
    card_width, card_height = 325, 225
    for index, ((number, title, body), (x, y)) in enumerate(zip(steps, positions)):
        accent = '#F47721' if index in (0, 2, 3, 6) else '#2E8053'
        draw.rounded_rectangle((x,y,x+card_width,y+card_height), radius=20, fill='white', outline='#E3E7EC', width=3)
        draw.rounded_rectangle((x+20,y+20,x+83,y+83), radius=18, fill=accent)
        bounds=draw.textbbox((0,0),number,font=font(23,True))
        draw.text((x+51-(bounds[2]-bounds[0])/2,y+37),number,font=font(23,True),fill='white')
        draw.text((x+23,y+101),title,font=font(24,True),fill='#182335')
        draw.multiline_text((x+23,y+146),body,font=font(18),fill='#697586',spacing=8)

    def arrow(start, end):
        draw.line((start,end),fill='#F47721',width=7)
        angle=math.atan2(end[1]-start[1],end[0]-start[0]); length=18
        left=(end[0]-length*math.cos(angle-.55),end[1]-length*math.sin(angle-.55))
        right=(end[0]-length*math.cos(angle+.55),end[1]-length*math.sin(angle+.55))
        draw.polygon([end,left,right],fill='#F47721')

    for index in range(3):
        arrow((positions[index][0]+card_width+8,positions[index][1]+card_height//2),(positions[index+1][0]-12,positions[index+1][1]+card_height//2))
    arrow((positions[3][0]+card_width//2,positions[3][1]+card_height+8),(positions[4][0]+card_width//2,positions[4][1]-15))
    for index in (4,5):
        arrow((positions[index][0]-10,positions[index][1]+card_height//2),(positions[index+1][0]+card_width+10,positions[index+1][1]+card_height//2))
    draw.arc((55,440,510,860),start=100,end=260,fill='#F47721',width=6)
    draw.text((105,862),'A new order can begin',font=font(18,True),fill='#F47721')
    image.save(DIAGRAM)

if __name__ == '__main__':
    draw_workflow()
    subprocess.run([sys.executable, str(DOCS / 'md_to_docx.py')], check=True)
    print(DOCS / 'QSkip_Project_Pitch_and_Demo_Guide.docx')
    print(DIAGRAM)
