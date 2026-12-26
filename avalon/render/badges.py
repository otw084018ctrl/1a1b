# 麥克風按鈕、任務徽章
from parts import *
MIC='<path d="M12 1.500A3.700 3.700 0 0 1 15.700 5.200V11A3.700 3.700 0 0 1 8.300 11V5.200A3.700 3.700 0 0 1 12 1.500Z"/><path d="M5.300 10.500V11A6.700 6.700 0 0 0 18.700 11V10.500M12 17.700V21.300M8 21.700H16" fill="none" stroke="#000" stroke-width="2" stroke-linecap="round"/>'
def medal(name,body,base,out,size,rim=.12,rc=GOLD,double=True,spp=64):
    N=760; r,t,x,y=polar(N); f=3/N; al=sm(.965+f,.965-f,r); col=np.zeros((N,N,3))+base; metal=np.zeros((N,N)); rough=np.full((N,N),.3); coat=np.full((N,N),.9); z=.05*(1-r**2)
    # 琺瑯底下的放射刻紋
    n=48; w=np.abs(((t/(2*np.pi)*n)%1)-.5)*2; col*=(1+.16*(w-.5)*sm(.1,.5,r))[...,None]; z+=.004*w*sm(.1,.5,r)
    c=.965-rim; a=sm(c-f,c+f,r); col*=(1-.7*sm(.06,0,np.abs(r-c)))[...,None]; col,metal,rough,coat=lay(col,metal,rough,coat,a,GOLD,1,.2); z=np.where(r>c,.03+bump(r,.965-rim/2,rim/2,.075),z)
    if double:
        q=.735; a=sm(.014+f,.014-f,np.abs(r-q)); col,metal,rough,coat=lay(col,metal,rough,coat,a,GOLD,1,.22); z+=bump(r,q,.014,.014)*(np.abs(r-q)<.014)
    v=24/size; e=svgmask(body.replace('currentColor','#000'),f'{-(v-24)/2} {-(v-24)/2} {v} {v}',N,N)[...,3]; d=dist(e); wd=N*size/24*1.05; a=sm(0,2,d); sh=nd.gaussian_filter(e,N*.018); col*=(1-.65*np.clip(sh*1.5,0,1)*(1-e))[...,None]
    col,metal,rough,coat=lay(col,metal,rough,coat,a,rc,1,.19); z=np.where(d>0,.05*(1-r**2)+.012+wd*dome(d,wd)/(N/2),z)
    render(name,(out,out),nd.gaussian_filter(z,1)*N/2,np.clip(col,0,1),metal,rough,al,coat,spp=spp)
if __name__=='__main__':
    medal('mic',MIC,hexc('#14513f'),216,.66,rim=.13,double=False)
    medal('b-sword',emblem('loyal'),hexc('#3a2410'),96,.74,rim=.15,double=False)
