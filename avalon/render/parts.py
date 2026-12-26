from kit import *
def polar(N):
    y,x=np.mgrid[0:N,0:N]; x=(x+.5-N/2)/(N/2); y=(y+.5-N/2)/(N/2); return np.hypot(x,y),np.arctan2(y,x),x,y
def bump(r,c,w,h): t=np.clip(1-((r-c)/w)**2,0,1); return h*np.sqrt(t)
def lay(col,metal,rough,coat,a,c,m,ro,co=0):
    a3=a[...,None]; return col*(1-a3)+a3*c, metal*(1-a)+a*m, rough*(1-a)+a*ro, coat*(1-a)+a*co
def table():
    N=2200; r,t,x,y=polar(N); R=.965; f=1/N*2.2
    ring=lambda a,b: sm(a-f,a+f,r)*sm(b+f,b-f,r)
    # 胡桃木：一條一條拼板，木紋順著板子走
    pl=np.floor((x+1)*4.5); fr=((x+1)*4.5)%1; g=np.zeros((N,N)); fig=np.zeros((N,N))
    for k in range(9):
        m=pl==k; n=noise((N,N),900,k+3,(1.6,.05)); w=noise((N,N),700,k+30,(1.3,.35)); g[m]=n[m]+(k*7%5-2)*.32; fig[m]=w[m]
    streak=noise((N,N),500,77,(1.4,.012)); pore=sm(1.1,2.2,streak)
    k=np.clip(.5+.17*g+.1*np.sin(fig*5+x*60),0,1)[...,None]
    wood=hexc('#2c1509')*(1-k)+hexc('#7a4420')*k; wood*=(1-.45*pore)[...,None]; seam=sm(.012,.0,np.minimum(fr,1-fr)); wood*=(1-.75*seam)[...,None]
    col=wood.copy(); metal=np.zeros((N,N)); rough=np.full((N,N),.34)+.1*pore; coat=np.full((N,N),.75); z=-.004*pore*1.0-.004*seam
    # 桌面往邊緣微微下斜，凹槽暗一點
    ao=lambda c,w,s: 1-s*sm(w,0,np.abs(r-c))
    col*= (ao(.9,.05,.6)*ao(.575,.04,.6))[...,None]
    leather=noise((N,N),15,5)*.5+noise((N,N),7,6)*.5
    a=ring(.39,.565); col,metal,rough,coat=lay(col,metal,rough,coat,a,hexc('#0f1614'),0,.55); z=z*(1-a)-.012*a
    a=ring(-1,.40); col,metal,rough,coat=lay(col,metal,rough,coat,a,hexc('#15261f')*(1+.05*leather)[...,None],0,.5,.12); z=z*(1-a)+a*(.00032*leather+.006*(1-(r/.4)**2))
    # 中間皮革壓一圈燙金細線
    for c,w in((.365,.0022),(.352,.0011)): a=sm(w+f,w-f,np.abs(r-c)); col,metal,rough,coat=lay(col,metal,rough,coat,a,GOLD*.9,1,.3)
    # 黃銅圈
    for c,w,h in((.575,.0135,.014),(.395,.0095,.010),(.905,.006,.007)):
        a=ring(c-w,c+w); col,metal,rough,coat=lay(col,metal,rough,coat,a,GOLD*.95,1,.23); z=np.where(a>.5,bump(r,c,w,h),z)
    # 外框：雙層黃銅夾一圈珠子
    a=ring(.915,R); col,metal,rough,coat=lay(col,metal,rough,coat,a,GOLD*.42,1,.42); z=np.where(a>.5,-.004,z)
    for c,w,h in((.921,.0075,.012),(.9555,.0105,.016)): a=ring(c-w,c+w); col,metal,rough,coat=lay(col,metal,rough,coat,a,GOLD,1,.2); z=np.where(a>.5,bump(r,c,w,h),z)
    n=144; tt=((t/(2*np.pi)*n)%1-.5)*2*np.pi/n*.937; dd=np.hypot(tt,r-.937); w=.0078; a=sm(w,w-f*1.5,dd); col,metal,rough,coat=lay(col,metal,rough,coat,a,GOLD*1.02,1,.18); z=np.where(dd<w,np.maximum(z,1.1*np.sqrt(np.clip(w*w-dd*dd,0,1))),z)
    al=sm(R+f,R-f,r); render('table',(1080,1080),nd.gaussian_filter(z,.8)*N/2,np.clip(col,0,1),metal,rough,al,coat,spp=44)
def glyphmask(ch,N,size,font='/usr/share/fonts/opentype/noto/NotoSerifCJK-Black.ttc',idx=3):
    im=Image.new('L',(N,N)); d=ImageDraw.Draw(im); f=ImageFont.truetype(font,int(N*size),index=idx); d.text((N/2,N/2),ch,font=f,fill=255,anchor='mm'); return np.asarray(im,float)/255
def token(name,base,metalb,ch,gc):
    N=640; r,t,x,y=polar(N); f=3/N; al=sm(.965+f,.965-f,r); col=np.zeros((N,N,3))+base*(1+.05*noise((N,N),60,2,(1,.2)))[...,None]; metal=np.full((N,N),metalb*1.); rough=np.full((N,N),.3); coat=np.full((N,N),.5*(1-metalb))
    z=.02*(1-r**2); a=sm(.77-f,.77+f,r); col,metal,rough,coat=lay(col,metal,rough,coat,a,GOLD,1,.24); z=z+bump(r,.868,.1,.075)
    col*= (1-.6*sm(.05,0,np.abs(r-.77)))[...,None]
    if ch: g=nd.gaussian_filter(glyphmask(ch,N,.6),1); e=sm(.35,.65,g); col,metal,rough,coat=lay(col,metal,rough,coat,e,gc,0 if gc[0]<.3 else 1,.35); z-=.022*nd.gaussian_filter(g,2)
    else:
        n=24; w=np.abs(((t/(2*np.pi)*n)%1)-.5)*2; e=(r<.75)*(r>.3); z+=e*.03*w; col*=(1-.3*e*(1-w))[...,None]; z+=bump(r,.0,.27,.07); col*=(1-.6*sm(.04,0,np.abs(r-.28)))[...,None]
    render(name,(108,108),z*N/2,np.clip(col,0,1),metal,rough,al,coat,spp=96)
def crown():
    W,H=900,560; body='M80 480 46 150 250 300 450 60 650 300 854 150 820 480Z'; m=svgmask(f'<path d="{body}" stroke="#000" stroke-width="26" stroke-linejoin="round"/>',f'0 0 {W} {H}',W,H)[...,3]; d=dist(m); y,x=np.mgrid[0:H,0:W]
    z=26*dome(d,26)+40*(1-((x-450)/420)**2); col=gold((H,W),1.0); metal=np.ones((H,W)); rough=np.full((H,W),.2); coat=np.zeros((H,W))
    band=sm(376,380,y)*sm(470,466,y); z+=16*band*dome(np.minimum(y-376,470-y).clip(0),18); col*=(1-.5*sm(8,0,np.abs(y-376)))[...,None]
    for cx,cy,r,c in((450,60,30,None),(46,150,27,None),(854,150,27,None),(450,422,30,'#0e6b46'),(270,422,21,'#efe9da'),(630,422,21,'#efe9da'),(140,422,16,'#0e6b46'),(760,422,16,'#0e6b46')):
        q=np.hypot(x-cx,y-cy); a=sm(r+1.5,r-1.5,q); m=np.maximum(m,a); 
        if c: s=sm(r+9,r+2,q); col*=(1-.6*s)[...,None]; col,metal,rough,coat=lay(col,metal,rough,coat,a,hexc(c),0,.12,1)
        z=np.where(q<r,(40*(1-((cx-450)/420)**2)+34)+np.sqrt(np.clip(r*r-q*q,0,None))*.8,z)
    render('crown',(180,112),nd.gaussian_filter(z,1.2),np.clip(col,0,1),metal,rough,m,coat,spp=96)
# ---- 卡牌 ----
def foil(W,H,body): return svgmask(body,f'0 0 {W} {H}',W,H)[...,3]
def card(name,stock,W,H,body,relief=None,rc=GOLD,out=None,rbox=None,rad=.075,frame=True,sheen=.28):
    m=foil(W,H,f'<rect x="1" y="1" width="{W-2}" height="{H-2}" rx="{W*rad}"/>'); d=dist(m); y,x=np.mgrid[0:H,0:W]; p=W/84
    linen=np.sin(x/p*np.pi)*.5+np.sin(y/p*np.pi)*.5; vig=1-.35*np.clip(np.hypot((x-W/2)/(W*.75),(y-H/2)/(H*.72)),0,1)**2.2
    col=np.zeros((H,W,3))+stock*(vig*(1+.022*linen))[...,None]; metal=np.zeros((H,W)); rough=np.full((H,W),.5); coat=np.full((H,W),sheen); z=.05*linen*p
    f=foil(W,H,body); a=f; col,metal,rough,coat=lay(col,metal,rough,coat,a,GOLD*.95,1,.27); z=z*(1-a)+a*p*.4
    if relief is not None:
        cx,cy,s=rbox; vb=f'{-(cx-s/2)*24/s} {-(cy-s/2)*24/s} {W*24/s} {H*24/s}'; e=svgmask(emblem(relief),vb,W,H)[...,3]; dd=dist(e); w=s/24*1.15; a=sm(0,2,dd)
        sh=nd.gaussian_filter(e,s*.03); col*=(1-.6*np.clip(sh*1.5,0,1)*(1-e))[...,None]; col,metal,rough,coat=lay(col,metal,rough,coat,a,rc,1,.2); z=np.where(dd>0,w*1.05*dome(dd,w)+p*.6,z)
    z-= (3.4*p*(1-dome(d,2.8*p)))*.25
    render(name,out,nd.gaussian_filter(z,.8),np.clip(col,0,1),metal,rough,m,coat,spp=36)
def frame(W,H,inner=True):
    u=W/100; c='#000'; o=f'<g fill="none" stroke="{c}"><rect x="{5*u}" y="{5*u}" width="{W-10*u}" height="{H-10*u}" rx="{3.2*u}" stroke-width="{1.5*u}"/>'
    if inner:
        a=8.6*u; k=7*u; X,Y=W-a,H-a
        o+=f'<path stroke-width="{.75*u}" d="M{a+k} {a}H{X-k}A{k} {k} 0 0 0 {X} {a+k}V{Y-k}A{k} {k} 0 0 0 {X-k} {Y}H{a+k}A{k} {k} 0 0 0 {a} {Y-k}V{a+k}A{k} {k} 0 0 0 {a+k} {a}Z"/></g>'
        for x,y in((a,a),(X,a),(a,Y),(X,Y)): sx=1 if x==a else -1; sy=1 if y==a else -1; q=2.1*u; cx,cy=x+sx*1.7*u,y+sy*1.7*u; o+=f'<path d="M{cx} {cy-q}L{cx+q} {cy}L{cx} {cy+q}L{cx-q} {cy}Z"/>'
        return o
    return o+'</g>'
def rosette(cx,cy,R):
    o=f'<g fill="none" stroke="#000"><circle cx="{cx}" cy="{cy}" r="{R}" stroke-width="{R*.035}"/><circle cx="{cx}" cy="{cy}" r="{R*.93}" stroke-width="{R*.014}"/><circle cx="{cx}" cy="{cy}" r="{R*.5}" stroke-width="{R*.03}"/><circle cx="{cx}" cy="{cy}" r="{R*.44}" stroke-width="{R*.014}"/>'
    for k in range(12): a=k*math.pi/6; o+=f'<path stroke-width="{R*.014}" d="M{cx+math.cos(a)*R*.5} {cy+math.sin(a)*R*.5}L{cx+math.cos(a)*R*.93} {cy+math.sin(a)*R*.93}"/>'
    o+='</g>'
    for k in range(12): a=(k+.5)*math.pi/6; s=R*.0062; o+=f'<path transform="translate({cx+math.cos(a)*R*.715} {cy+math.sin(a)*R*.715}) rotate({math.degrees(a)-90}) scale({s}) translate(-20 -22)" d="{EDGE}"/>'
    st=''.join(f'{"M" if k==0 else "L"}{cx+math.cos(k*math.pi/8-math.pi/2)*R*(.4 if k%4==0 else .24 if k%2==0 else .1)} {cy+math.sin(k*math.pi/8-math.pi/2)*R*(.4 if k%4==0 else .24 if k%2==0 else .1)}' for k in range(16)); return o+f'<path d="{st}Z"/>'
def sprig(cx,cy,w,s=1):
    return f'<g transform="translate({cx} {cy}) scale({w/100} {s*w/100})"><path d="M0-7 4 0 0 7-4 0Z"/><path d="M8-.8H46V.8H8ZM-8-.8H-46V.8H-8Z"/><path d="M14 0C18-6 25-6 28 0 25 6 18 6 14 0ZM-14 0C-18-6-25-6-28 0-25 6-18 6-14 0Z"/><circle cx="50" r="2"/><circle cx="-50" r="2"/></g>'
G,B,Rr,N_=hexc('#0f3a2e'),hexc('#12406e'),hexc('#7a1a22'),hexc('#18211f')
if __name__=='__main__':
    from shields import plate
    J={}
    J['table']=table; J['crown']=crown
    J['t-yes']=lambda:token('t-yes',hexc('#eadfc6'),0,'贊',hexc('#4a2a10')); J['t-no']=lambda:token('t-no',hexc('#1c1816'),0,'反',GOLD*1.1); J['t-back']=lambda:token('t-back',GOLD*.8,1,'',GOLD)
    W,H=720,1090
    J['c-back']=lambda:card('c-back',G,W,H,frame(W,H)+rosette(W/2,H/2,W*.33)+sprig(W/2,H*.13,W*.5)+sprig(W/2,H*.87,W*.5),out=(330,500))
    J['c-ok']=lambda:card('c-ok',B,W,H,frame(W,H)+sprig(W/2,H*.915,W*.42),'loyal',out=(330,500),rbox=(W/2,H*.4,W*.66))
    J['c-no']=lambda:card('c-no',Rr,W,H,frame(W,H)+sprig(W/2,H*.915,W*.42),'fail',SILVER*.9,out=(330,500),rbox=(W/2,H*.4,W*.66))
    for k,c in(('good',B),('evil',Rr)): J['c-'+k]=lambda k=k,c=c:card('c-'+k,c,W,H,frame(W,H)+sprig(W/2,H*.915,W*.42),out=(330,500))
    J['c-id']=lambda:card('c-id',N_,1080,1500,frame(1080,1500)+sprig(540,1392,360),out=(720,1000),rad=.045)
    cells=lambda c:(lambda n:[(c,0,np.ones((int(n*46/40),n)))])
    side=dict(merlin='good',percival='good',loyal='good',assassin='evil',morgana='evil',mordred='evil',oberon='evil',minion='evil')
    for k,sd in side.items():
        J['p-'+k]=lambda k=k,sd=sd:(lambda z,c,m,r,a,q:render('p-'+k,(156,180),z,c,m,r,a,q))(*plate(cells(hexc('#1a5c9a') if sd=='good' else hexc('#a3222c'))(620),620,k))
        J['n-'+k]=lambda k=k:(lambda z,c,m,r,a,q:render('n-'+k,(288,331),z,c,m,r,a,q))(*plate(cells(hexc('#26322f'))(720),720,k))
    J['n-lady']=lambda:(lambda z,c,m,r,a,q:render('n-lady',(156,180),z,c,m,r,a,q))(*plate(cells(hexc('#26322f'))(620),620,'lady'))
    for a in (sys.argv[1:] or J): J[a]()
