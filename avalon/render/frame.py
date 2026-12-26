# 大頭照用的黃銅盾牌框（中間透明）和快門鈕
from badges import *
from shields import plate
W=720; z,c,m,r,a,k=plate([(hexc('#0a0f0d'),0,np.ones((int(W*46/40),W)))],W=W,rimw=2.9); u=W/40; H=z.shape[0]
mask=svgmask(f'<path d="{EDGE}"/>','0 0 40 46',W,H)[...,3]; d=dist(mask)/u
render('frame',(264,304),z,c,m,r,mask*sm(2.98,2.72,d),k,spp=72)
CAM='<path d="M9 4.500H15L16.600 7H20.500A1.800 1.800 0 0 1 22.300 8.800V18A1.800 1.800 0 0 1 20.500 19.800H3.500A1.800 1.800 0 0 1 1.700 18V8.800A1.800 1.800 0 0 1 3.500 7H7.400ZM12 8.900A4.300 4.300 0 1 0 12 17.500 4.300 4.300 0 0 0 12 8.900ZM12 10.900A2.300 2.300 0 1 1 12 15.500 2.300 2.300 0 0 1 12 10.900Z" fill-rule="evenodd"/>'
medal('cam',CAM,hexc('#14513f'),228,.6,rim=.13,double=False)
