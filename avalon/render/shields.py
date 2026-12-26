from kit import *
V,P,T,K,A=[hexc(c) for c in('#1f7a4c','#6a3a86','#c0662a','#17191a','#5f7a78')]; W_=hexc('#efe9da'); O=GOLD
def sh(base,over):
    def f(W):
        H=int(W*46/40); full=np.ones((H,W)); rest=full.copy(); out=[]
        for c,met,path in over: m=svgmask(path,'0 0 40 46',W,H)[...,3]; out.append((c,met,m)); rest=np.clip(rest-m,0,1)
        return [(base[0],base[1],rest)]+out
    return f
p=lambda d:f'<path d="{d}"/>'
S=[ sh((W_,0),[(V,0,p('M0 0H20V46H0Z'))]),
 sh((O,1),[(K,0,p('M0 34 20 14 40 34V45L20 25 0 45Z'))]),
 sh((W_,0),[(P,0,p('M0 0H12L40 32V46H28L0 14Z'))]),
 sh((W_,0),[(K,0,p('M14.5 0H25.5V14.5H40V25.5H25.5V46H14.5V25.5H0V14.5H14.5Z'))]),
 sh((V,0),[(O,1,p('M0 0H7L20 14 33 0H40V6L26 21 40 36V46H34L20 28 6 46H0V36L14 21 0 6Z'))]),
 sh((T,0),[(W_,0,p('M9 0H16.500V46H9ZM23.500 0H31V46H23.500Z'))]),
 sh((K,0),[(W_,0,p('M0 10H40V18.500H0ZM0 27H40V35.500H0Z'))]),
 sh((P,0),[(O,1,p('M20 0H40V21H20ZM0 21H20V46H0Z'))]),
 sh((A,0),[(W_,0,p('M0 0H40L20 38Z'))]),
 sh((T,0),[(O,1,'<circle cx="20" cy="20" r="10.500"/>'),(K,0,'<circle cx="20" cy="20" r="5.200"/>')]),
 sh((V,0),[(W_,0,p('M2 0H11V12H2ZM20 0H29V12H20ZM11 12H20V23H11ZM29 12H38V23H29ZM2 23H11V34H2ZM20 23H29V34H20ZM11 34H20V46H11ZM29 34H38V46H29Z'))])]
if __name__=='__main__':
    for i in ([int(x) for x in sys.argv[1:]] or range(11)):
        z,c,m,r,a,k=plate(S[i](720)); render(f's{i}',(264,304),z,c,m,r,a,k)
