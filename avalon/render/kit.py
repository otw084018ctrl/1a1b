# 用高度圖＋材質圖建模，Cycles 打光算圖
import bpy, numpy as np, math, io, re, sys, os
from scipy import ndimage as nd
import cairosvg
from PIL import Image, ImageDraw, ImageFont
PAGE=open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','page.html'),encoding='utf-8').read()
EDGE='M2 2H38V22C38 33 30 40.5 20 44.5 10 40.5 2 33 2 22Z'
def svgmask(body,vb,w,h):
    s=f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}" width="{w}" height="{h}" preserveAspectRatio="none">{body}</svg>'
    return np.asarray(Image.open(io.BytesIO(cairosvg.svg2png(bytestring=s.encode(),output_width=w,output_height=h))).convert('RGBA'),float)/255
def emblem(id):
    return re.search(r'<symbol id="e-%s" viewBox="0 0 24 24">(.*?)</symbol>'%id,PAGE,re.S).group(1).replace('currentColor','#000')
def hexc(h): 
    c=np.array([int(h[i:i+2],16)/255 for i in (1,3,5)]); return np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4)
def sm(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def dist(m): return nd.distance_transform_edt(m>.5)   # 距離邊緣幾個像素
def dome(d,w): t=np.clip(d/w,0,1); return np.sqrt(np.clip(1-(1-t)**2,0,1))
def noise(shape,scale,seed=0,stretch=(1,1)):
    r=np.random.default_rng(seed); n=np.zeros(shape); a=1
    for o in range(4):
        sy,sx=max(2,int(shape[0]/(scale*stretch[0]/2**o))),max(2,int(shape[1]/(scale*stretch[1]/2**o)))
        g=r.random((sy+3,sx+3)); yy=np.linspace(1,sy+1,shape[0]); xx=np.linspace(1,sx+1,shape[1])
        n+=a*nd.map_coordinates(g,np.meshgrid(yy,xx,indexing='ij'),order=3,mode='nearest'); a*=.5
    return (n-n.mean())/n.std()
GOLD=np.array([.94,.53,.16]); SILVER=np.array([.88,.87,.84])
def env():
    H,W=256,512; v=(np.arange(H)+.5)/H*math.pi; u=(np.arange(W)+.5)/W*2*math.pi; U,V=np.meshgrid(u,v)
    x=np.cos(U)*np.sin(V); y=np.sin(U)*np.sin(V); z=np.cos(V)
    im=np.zeros((H,W,3)); im+= (.05+.8*np.clip(z,0,1)**4)[...,None]*np.array([1,.96,.9])
    def soft(d,size,power,col):
        d=np.array(d)/np.linalg.norm(d); c=x*d[0]+y*d[1]+z*d[2]; im[:]+= (power*sm(math.cos(size*1.25),math.cos(size*.8),c))[...,None]*np.array(col)
    soft((-.55,.75,.75),.42,9.5,(1,.95,.86)); soft((.9,.25,.55),.2,3.2,(.85,.93,1)); soft((-.1,-.9,.35),.22,1.6,(1,.8,.6)); soft((.15,.35,1),.16,2.2,(1,1,1))
    return im
def setup():
    bpy.ops.wm.read_factory_settings(use_empty=True); s=bpy.context.scene; s.render.engine='CYCLES'; s.cycles.device='CPU'; s.render.film_transparent=True
    s.cycles.use_denoising=True; s.cycles.max_bounces=5; s.cycles.sample_clamp_indirect=4; s.view_settings.view_transform='Khronos PBR Neutral'; s.view_settings.exposure=-.42
    s.render.image_settings.file_format='PNG'; s.render.image_settings.color_mode='RGBA'
    w=bpy.data.worlds.new('w'); s.world=w; w.use_nodes=True; nt=w.node_tree; e=env(); im=bpy.data.images.new('env',e.shape[1],e.shape[0],float_buffer=True)
    im.pixels.foreach_set(np.dstack([e[::-1],np.ones(e.shape[:2])]).astype(np.float32).ravel()); t=nt.nodes.new('ShaderNodeTexEnvironment'); t.image=im; nt.links.new(t.outputs[0],nt.nodes['Background'].inputs[0])
    return s
def img(name,a):
    h,w=a.shape[:2]; a=a if a.ndim==3 else np.repeat(a[...,None],3,2); im=bpy.data.images.new(name,w,h,float_buffer=True); im.colorspace_settings.name='Non-Color'
    im.pixels.foreach_set(np.dstack([a[::-1],np.ones((h,w))]).astype(np.float32).ravel()); return im
def render(name,out,z,col,metal,rough,alpha,coat=None,spp=40,px=None):
    """z 單位：像素。所有陣列同尺寸；out=(寬,高)"""
    s=setup(); H,W=z.shape; step=max(1,int(math.ceil(max(H,W)/1500))); zz=z[::step,::step]; h,w=zz.shape
    yy,xx=np.meshgrid(np.linspace(0,H,h),np.linspace(0,W,w),indexing='ij'); co=np.stack([(xx-W/2),(H/2-yy),zz],-1).reshape(-1,3).astype(np.float32)/W
    i=np.arange(h*w).reshape(h,w); q=np.stack([i[1:,:-1],i[1:,1:],i[:-1,1:],i[:-1,:-1]],-1).reshape(-1,4).astype(np.int32)
    me=bpy.data.meshes.new('m'); me.vertices.add(len(co)); me.vertices.foreach_set('co',co.ravel()); me.loops.add(q.size); me.loops.foreach_set('vertex_index',q.ravel()); me.polygons.add(len(q)); me.polygons.foreach_set('loop_start',np.arange(0,q.size,4,dtype=np.int32))
    uv=me.uv_layers.new(name='u'); uvv=np.stack([xx/W,1-yy/H],-1).reshape(-1,2).astype(np.float32); uv.data.foreach_set('uv',uvv[q.ravel()].ravel()); me.update(); me.polygons.foreach_set('use_smooth',np.ones(len(q),bool)); 
    o=bpy.data.objects.new('o',me); s.collection.objects.link(o); mt=bpy.data.materials.new('x'); mt.use_nodes=True; nt=mt.node_tree; b=nt.nodes['Principled BSDF']; me.materials.append(mt)
    def tex(n,a,inp): t=nt.nodes.new('ShaderNodeTexImage'); t.image=img(n,a); t.interpolation='Cubic'; nt.links.new(t.outputs[0],b.inputs[inp])
    tex('c',col,'Base Color'); tex('m',metal,'Metallic'); tex('r',rough,'Roughness'); tex('a',alpha,'Alpha')
    if coat is not None: tex('k',coat,'Coat Weight'); b.inputs['Coat Roughness'].default_value=.07
    cam=bpy.data.cameras.new('c'); cam.type='ORTHO'; cam.ortho_scale=max(1,H/W); co=bpy.data.objects.new('cam',cam); co.location=(0,0,3); s.collection.objects.link(co); s.camera=co
    s.render.resolution_x,s.render.resolution_y=out; s.render.resolution_percentage=100; s.cycles.samples=spp; s.render.filepath=os.path.abspath(f'out/{name}.png'); bpy.ops.render.render(write_still=True)
def gold(sh,v=1): return np.ones(sh+(3,))*GOLD*v

# ---- 盾牌：黃銅包邊、掐絲琺瑯，底下壓一層菱格紋（紋章學的 diapering） ----
def diaper(H,W,p):
    y,x=np.mgrid[0:H,0:W].astype(float); a=np.abs(((x+y)/p)%1-.5)*2; b=np.abs(((x-y)/p)%1-.5)*2; line=np.maximum(sm(.86,.98,a),sm(.86,.98,b)); dot=sm(.55,.2,np.hypot(1-a if False else a,b)); return line,dot
def plate(cells,W=720,emb=None,embcol=GOLD,embscale=.6,rimw=2.6):
    H=int(W*46/40); u=W/40; m=svgmask(f'<path d="{EDGE}"/>','0 0 40 46',W,H)[...,3]; d=dist(m)/u
    y,x=np.mgrid[0:H,0:W]/u; bulge=2.6*(1-((x-20)/19)**2*.75-((y-19)/27)**2*.55)
    rim=dome(d,rimw/2)*(d<rimw/2)+(d>=rimw/2)*dome(rimw-d,rimw/2)*(d<rimw); field=d>=rimw
    z=bulge+np.where(field,-.1,.25+1.05*rim); col=np.zeros((H,W,3)); metal=np.ones((H,W)); rough=np.full((H,W),.24); coat=np.zeros((H,W)); col[:]=GOLD*.92
    col*= (1-.8*sm(.6,0,np.abs(d-rimw)))[...,None]
    line,dot=diaper(H,W,u*3.3)
    for c,met,mask in cells:
        q=mask*field; dd=dist(q)/u; inn=sm(.34,.5,dd); a=inn[...,None]; tone=(1+.10*dot-.16*line+.03*noise((H,W),u*9,3))[...,None]
        if met: col=col*(1-a)+a*c*tone; metal=metal*(1-inn)+inn*.95; rough=rough*(1-inn)+inn*(.3+.12*line); z+=inn*(-.14+.03*dot-.035*line)
        else: col=col*(1-a)+a*c*tone; metal*=1-inn; rough=rough*(1-inn)+inn*.3; coat=np.maximum(coat,inn); z+=inn*(.1*dome(np.maximum(dd-.34,0),1.6)+.012*dot-.018*line-.05)
    if emb:
        s=W*embscale; off=((40/embscale-40)/2)
        vw=24/embscale; em=svgmask(emblem(emb),f'{-(vw-24)/2} {-(vw*46/40-24)/2+1.1} {vw} {vw*46/40}',W,H)[...,3]; e=dist(em)/u; a=sm(0,.12,e)
        z=np.where(e>0,np.maximum(z,0)*0+bulge+.15+1.15*dome(e,1.25),z); shade=nd.gaussian_filter(em,u*.55)*(em<.5); col*=(1-.62*np.clip(shade*1.7,0,1))[...,None]
        a3=a[...,None]; col=col*(1-a3)+a3*embcol; metal=metal*(1-a)+a; rough=rough*(1-a)+a*.22; coat*=1-a
    z=nd.gaussian_filter(z,1.1); return z*u,np.clip(col,0,1),metal,np.clip(rough,.05,1),m,coat
