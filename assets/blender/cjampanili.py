"""Il Cjampanili. Cathedral tracery, antique field glass and a miniature Friulian clock tower."""
import os
import sys
from math import sin, cos, pi, tau

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import material, box, braid, carve, lathe, part, ribbon, slab, tube
from workshop import (bead, binding, brass, bronze, coal, fillet, finish, hide,
                      cream, iron, lake, leaf, oval, steel, stud, walnut)

body=[carve("carved walnut",[
    (-.338,-.012,.022,.046),(-.316,-.009,.025,.049),(-.25,.006,.025,.046),
    (-.17,.018,.022,.035),(-.153,.016,.019,.031),(-.118,.009,.017,.024),
    (-.085,.016,.018,.019),(-.054,.021,.019,.022),(-.009,.022,.022,.025),
    (.136,.022,.023,.026),(.278,.026,.022,.025),(.41,.035,.02,.016),
    (.488,.039,.018,.014),(.51,.045,.013,.009)],walnut,.66),
    carve("leather edging",[(-.353,-.012,.018,.041),(-.349,-.012,.023,.048),
        (-.333,-.011,.024,.048)],coal),
    carve("sewn leather rest",[(-.308,.034,.023,.01),(-.299,.039,.026,.016),
        (-.19,.05,.024,.017),(-.162,.045,.021,.011)],hide,.66),
    slab("sweep",[(-.061,-.058),(-.052,-.023),(-.026,.018),(.014,.014),
        (-.018,-.044),(-.009,-.058),(-.05,-.067)],.033,walnut,.006),
    ribbon("fillet",[(-.006,-.017),(.032,-.023),(.049,-.016),(.061,.007)],.004,.012,iron),
    carve("cast spine",[(-.089,.06,.016,.012),(-.065,.06,.022,.021),
         (.141,.06,.022,.021),(.169,.06,.016,.017)],iron,.56),
    lathe("taper",[(0,.143),(.016,.143),(.0138,.521),(.011,.823),(.012,.908),
                    (.011,.925),(0,.925)],(0,0,.06),iron,steps=32),
    fillet(.468,.522,.06,.017,coal),fillet(.878,.908,.06,.0145,iron),
    fillet(.91,.925,.06,.013,steel),bead((0,.509,.06),.017,.0019,bronze)]
for s in [-1,1]:
    body += [box("seam",(.002,.109,.003),(s*.025,-.245,.04),bronze,.0005,rot=(.10,0,0)),
             box("tape",(.002,.089,.009),(s*.021,.026,.061),coal,.0017)]
    for y in [-.291,-.264,-.238,-.21]:
        body.append(stud((s*.025,y,.041),.0025,brass))
    for y in [.152,.304]:
        body.append(stud((s*.021,y,.025),.0045,bronze))
    body += [braid([(s*.021,.16,.024),(s*.021,.29,.027),(s*.019,.39,.033)],.0012,bronze)]
    for i in range(9):
        body.append(leaf((s*.021,.165+.017*i,.026),.019,.00175,.35,brass))
for y,z,w,h in [(-.273,.004,.027,.049),(-.206,.013,.026,.049),(.365,.033,.023,.022)]:
    body.append(carve("keeper",[(y-.01,z-.001,w,h),(y-.008,z-.001,w+.001,h+.001),
                       (y+.009,z+.001,w,h)],hide))
# A slender telescope, enamel glass and the lancet pattern of the church windows.
body += [lathe("spyglass", [(0,-.164),(.023,-.164),(.026,-.157),(.025,-.105),(.016,-.079),
         (.015,.112),(.036,.164),(.037,.21),(.034,.217),(0,.217)],(0,0,.122),coal,steps=40,bevel=.00065),
         tube("glass",.019,.003,(0,-.165,.122),lake),
         bead((0,-.166,.122),.02,.0015,bronze),
         bead((0,.204,.122),.0368,.0017,brass)]
for y in [-.056,.087]:
    body.append(box("foot",(.029,.031,.036),(0,y,.09),iron,.003))
    body += [fillet(y-.013,y+.013,.122,.019,iron),bead((0,y,.122),.019,.001,steel)]
    for s in [-1,1]:
        body.append(stud((s*.015,y,.092),.004,brass))
for i in range(16):
    a=tau*i/16
    def point(b,y):
        return (.0373*cos(b),y,.122+.0373*sin(b))
    body.append(braid([point(a-.12,.17),point(a-.12,.189),point(a,.199),
                      point(a+.12,.189),point(a+.12,.17)],.00087,bronze,5))
# The village campanile is a miniature in its own right. Each arch is open:
# the bronze bell can be seen through it from the side as well as from behind.
ashlar = material("cut limestone", (.76,.672,.528), roughness=.87, texture="cjampanili-stone", scale=21)
travertine = material("carved stone", (.678,.565,.401), roughness=.74)
terracotta = material("glazed tiles", (.302,.068,.025), roughness=.59)
gilt = material("gilding", (.87,.512,.14), .72, .29)
ty = .021

def course(level, width, height, mat=travertine):
    body.append(box("course", (width,width,height), (0,ty,level), mat, min(.00055,height*.2)))

course(.137,.031,.018,bronze)
course(.143,.036,.003,gilt)
course(.148,.042,.006,bronze)
course(.152,.038,.003,travertine)
course(.155,.035,.003,ashlar)
course(.182,.031,.053,ashlar)
for i in range(4):
    a = i*pi/2
    def point(u,depth,h):
        return u*cos(a)+depth*sin(a), ty+u*sin(a)-depth*cos(a), h
    def trim(u,d,h,w,t,length,mat,angle=0):
        return box("voussoir",(w,t,length),point(u,d,h),mat,.00019,(0,angle,a))

    # Rusticated corners and inset lancets below the clock.
    for j in range(7):
        body.append(trim(.013,.0156,.16+j*.007,.005 if j%2 else .0062,.0012,.0066,travertine))
    body.append(trim(0,.0156,.166,.0032,.00052,.011,coal))
    body.append(trim(0,.016,.159,.0055,.0015,.001,travertine))
    # Enamel dials on all four faces, with radial indices and distinct hands.
    for rad,depth,mat in [(.011,.0156,bronze),(.0095,.0163,cream)]:
        disc=tube("clock",rad,.0012,point(0,depth,.192),mat,"Y",steps=32,bevel=.00023)
        disc.rotation_euler.z = a+pi
        body.append(disc)
    for j in range(12):
        b=j*tau/12
        body.append(trim(.0077*sin(b),.0176,.192+.0077*cos(b),
                         .00058,.00045,.0022 if j%3==0 else .0012,coal,b))
    for b,length in [(-1.03,.0053),(1.04,.0077)]:
        body.append(trim(length*.45*sin(b),.01793,.192+length*.45*cos(b),.00087,.00042,length,coal,b))
    body.append(oval("boss",point(0,.0182,.192),(.001,.001,.001),gilt,10,6))

    # The open gallery has four shared corner piers, spring courses and radial stones.
    body.append(trim(.0122,.0122,.223,.006,.006,.026,ashlar))
    body.append(trim(.0122,.0122,.228,.0075,.0075,.0021,travertine))
    for j in range(11):
        b=(j+.5)*pi/11-pi/2
        body.append(trim(.0117*sin(b),.013,.228+.0117*cos(b),.00385,.0059,
                         .0068 if j==5 else .0057,travertine,b))
    for s in [-1,1]:
        body.append(trim(s*.0113,.0129,.237,.008,.004,.0065,ashlar))
    body.append(braid([point(.019,.019,.246),point(.011,.011,.259),point(.001,.001,.285)],.0008,bronze))

for level,width,height,mat in [(.206,.034,.002,travertine),(.209,.039,.004,ashlar),
                              (.212,.034,.002,bronze),(.241,.033,.003,travertine),
                              (.244,.04,.003,bronze)]:
    course(level,width,height,mat)
body.append(box("oak beam",(.021,.0045,.004),(0,ty,.236),walnut,.0005))
# The bell hangs from the beam. Leave the gallery open in the distant mesh too.
bell = [lathe("campana",[(0,.237),(.004,.235),(.005,.232),(.0058,.224),(.0084,.22),
                       (.0088,.218),(.0071,.218),(.0052,.221),(0,.223)],(0,ty,0),gilt,axis="Z",steps=28),
         bead((0,ty,.219),.0086,.00055,bronze,"Z"),
         tube("stem",.0009,.006,(0,ty,.22),bronze,"Z"),
         oval("clapper",(0,ty,.2175),(.0019,.0026,.0023),bronze)]
# Stepped overhanging courses on a square pitched roof.
for j in range(10):
    r=.027*(1-j/10)
    tile=lathe("tiles",[(0,0),(r,0),(r,.00094),(r-.0037,.0049),(0,.0049)],
               (0,ty,.245+j*.0039),terracotta,axis="Z",steps=4)
    tile.rotation_euler.z=pi/4
    body.append(tile)
body += [oval("finial",(0,ty,.285),(.0033,.0033,.0035),gilt),
         box("cross",(.0019,.0019,.017),(0,ty,.294),gilt,.00035),
         box("crossbar",(.011,.002,.0018),(0,ty,.297),gilt,.00032)]

part("body",body)
part("bell",bell,pivot=(0,ty,.236))["articulated_far"] = True
part("bolt",[fillet(-.095,-.025,.06,.016,steel),braid([(.01,-.066,.064),
    (.038,-.073,.051),(.051,-.083,.022)],.005,iron,10),
    tube("terminal",.011,.019,(.051,-.083,.011),walnut,"Z",bevel=.003)],pivot=(0,-.03,.06))
finish((0,.925,.06),(0,.3,.012),target=(0,.27,.05),eye=(-1.28,.61,.41))
