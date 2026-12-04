import sys; sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__)))
import numpy as np, time
from PIL import Image
import make_video as mv
D=mv.Director()
times=[float(x) for x in sys.argv[1:]]
D.orbs=[]
out={}
# fast-forward: run only the frames needed (particles need history, so run 1.5s before each)
sheet=[]
for ts in times:
    D.P.p=[]; D.orbs=[]; D.pools=[]
    st=D.run(max(0,ts-1.0), ts+2.5*mv.DT, write=False, still_times=[('x',ts)])
    sheet.append(Image.fromarray(st['x']).resize((640,360)))
cols=3; rows=(len(sheet)+cols-1)//cols
S=Image.new('RGB',(640*cols,360*rows))
for i,im in enumerate(sheet): S.paste(im,((i%cols)*640,(i//cols)*360))
S.save('/tmp/vid_test.png')
