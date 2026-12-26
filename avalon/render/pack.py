import glob,os,sys
from PIL import Image
O=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','a',''); t=0
for f in glob.glob('out/*.png'):
    n=os.path.basename(f)[:-4]; i=Image.open(f); size={'s':(132,152)}.get(n[0]) if n[0]=='s' else None
    if size: i=i.resize(size,Image.LANCZOS)
    i.save(O+n+'.webp','WEBP',quality=84 if n in('table','c-id') else 88,alpha_quality=90,method=6); t+=os.path.getsize(O+n+'.webp')
print(len(glob.glob(O+'*')),'files',round(sum(os.path.getsize(x) for x in glob.glob(O+'*'))/1024),'KB')
