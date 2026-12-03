"""Draw a readable ER diagram for the QSkip report."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
import math

OUT = Path(__file__).resolve().parent / 'ER_Diagram.png'
W,H=2300,1900
BG='#FFFFFF'; INK='#202020'; MUTED='#505050'; BORDER='#707070'; HEADER='#E6E6E6'; SOFT='#F7F7F7'
def f(size,bold=False):
    name=r'C:\Windows\Fonts\arialbd.ttf' if bold else r'C:\Windows\Fonts\arial.ttf'
    return ImageFont.truetype(name,size)

im=Image.new('RGB',(W,H),BG); d=ImageDraw.Draw(im)
d.text((70,36),'QSkip — Entity Relationship Diagram',font=f(48,True),fill=INK)
d.text((72,100),'Campus canteen pre-order, pickup slots, payment and order status history',font=f(25),fill=MUTED)

cards={
 'USERS':(50,170,550,420,['PK  user_id','UQ  email','name, phone','password_hash','role','created_at']),
 'ORDERS':(850,150,1350,480,['PK  order_id','FK  user_id','FK  slot_id','status','total_amount, load_units','token_no, pickup_code','created_at, updated_at']),
 'PAYMENTS':(1650,170,2150,420,['PK  payment_id','UQ + FK  order_id','amount, method','status, txn_ref','paid_at']),
 'TIME_SLOTS':(50,650,550,930,['PK  slot_id','UQ  slot_date + start_time','end_time','capacity_units','used_units','is_open']),
 'MENU_ITEMS':(850,650,1350,930,['PK  item_id','FK  category_id','name, price','prep_minutes','load_units','is_available']),
 'ORDER_ITEMS':(1650,650,2150,900,['PK + FK  order_id','PK + FK  item_id','quantity','price_at_order']),
 'CATEGORIES':(50,1190,550,1380,['PK  category_id','UQ  name']),
 'NOTIFICATIONS':(850,1190,1350,1460,['PK  notif_id','FK  user_id','nullable FK  order_id','message, is_read','created_at']),
 'NEGOTIATIONS':(1650,1190,2150,1480,['PK  offer_id','FK  order_id','FK  proposed_slot_id','message, status','created_at, expires_at']),
 'ORDER_STATUS_LOG':(850,1600,1350,1845,['PK  log_id','FK  order_id','old_status','new_status','changed_at']),
}

def connector(points,label,label_at):
    d.line(points,fill=BORDER,width=5,joint='curve')
    x0,y0=points[-2]; x1,y1=points[-1]; ang=math.atan2(y1-y0,x1-x0); length=18
    p1=(x1-length*math.cos(ang-.55),y1-length*math.sin(ang-.55)); p2=(x1-length*math.cos(ang+.55),y1-length*math.sin(ang+.55))
    d.polygon([(x1,y1),p1,p2],fill=BORDER)
    tx,ty=label_at; box=d.textbbox((tx,ty),label,font=f(20,True)); d.rounded_rectangle((box[0]-6,box[1]-3,box[2]+6,box[3]+3),radius=5,fill=BG)
    d.text((tx,ty),label,font=f(20,True),fill=INK)

# Relationship routes are drawn behind the entity boxes to keep the attributes readable.
connector([(550,235),(850,235)],'1 : N',(660,198))                 # users -> orders
connector([(1350,235),(1650,235)],'1 : 0..1',(1430,198))          # orders -> payments
connector([(550,715),(700,715),(700,370),(850,370)],'1 : N',(610,670)) # slots -> orders
connector([(550,1270),(700,1270),(700,810),(850,810)],'1 : N',(610,1230)) # categories -> menu
connector([(1350,710),(1650,710)],'1 : N',(1430,675))             # menu -> order lines
connector([(1240,480),(1240,550),(1570,550),(1570,820),(1650,820)],'1 : N',(1380,515)) # orders -> lines
connector([(50,330),(25,330),(25,1305),(850,1305)],'1 : N',(55,1120)) # users -> notifications
connector([(900,480),(750,520),(750,1250),(850,1250)],'0..1 : N',(758,1070)) # orders -> notices
connector([(1300,450),(1450,450),(1450,1320),(1650,1320)],'1 : N',(1460,1080)) # orders -> negotiations
connector([(550,850),(640,1050),(1530,1050),(1530,1390),(1650,1390)],'1 : N',(1120,1015)) # slots -> offers
connector([(1300,350),(1430,350),(1430,1720),(1350,1720)],'1 : N',(1440,1620)) # orders -> status log

for name,(x1,y1,x2,y2,fields) in cards.items():
    d.rounded_rectangle((x1,y1,x2,y2),radius=12,fill='white',outline=BORDER,width=4)
    d.rounded_rectangle((x1,y1,x2,y1+58),radius=12,fill=HEADER,outline=BORDER,width=3)
    d.rectangle((x1,y1+38,x2,y1+60),fill=HEADER)
    d.text((x1+20,y1+10),name,font=f(26,True),fill=INK)
    for ix,line in enumerate(fields):
        d.text((x1+22,y1+78+ix*30),line,font=f(20),fill=INK)

d.text((60,1810),'PK = primary key     FK = foreign key     UQ = unique constraint     Arrows point to the many side.',font=f(20),fill=INK)
im.save(OUT,dpi=(220,220))
print(OUT)
