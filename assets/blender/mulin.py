"""Il Mulin. A weathered waterwheel, turned ash spokes and flour-dusted millstone."""
import os
import sys
from math import sin, cos, pi, tau

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import box, braid, carve, lathe, part, ribbon, slab, tube
from kit import material
from workshop import (bead, binding, brass, bronze, coal, cream, fillet, finish, hide,
                      iron, leaf, mark, oval, steel, stud, verdigris, walnut)

stone=material("grist",(.65,.622,.52),roughness=.92,texture="mulin_stone",scale=4.8)
case=[fillet(-.084,.044,.07,.111,stone),fillet(-.074,.039,.07,.115,iron),
      fillet(.037,.095,.07,.091,walnut),bead((0,.043,.07),.099,.006,bronze),
      bead((0,-.083,.07),.106,.006,iron),
      bead((0,-.085,.07),.066,.005,walnut),bead((0,-.084,.07),.054,.002,bronze),
      fillet(-.113,-.08,.07,.029,bronze),stud((0,-.115,.07),.016,steel,"Y"),
      slab("bent handle",[(-.044,-.086),(-.041,-.027),(.028,-.021),
                       (.011,-.078),(.005,-.098),(-.04,-.102)],.041,walnut),
      slab("crank",[(.199,.035),(.281,.034),(.281,.004),(.268,-.024),
                    (.273,-.105),(.247,-.115),(.229,-.087),(.232,-.014)],.039,walnut,.007,at=(0,0,-.012)),
      box("underside",(.053,.21,.019),(0,.164,-.0045),iron,.004)]
for s in [-1,1]:
    case.append(box("corner",(.008,.084,.066),(s*.113,-.014,.077),walnut,.005))
    for y in [-.046,.012]:
        case.append(stud((s*.117,y,.074),.0056,brass))
for i in range(18):
    a=tau*i/18
    def rim(r,y,b=a):
        return r*cos(b),y,.07+r*sin(b)
    case.append(box("water paddle",(.033,.089,.009),rim(.12,-.017),walnut,.002,(0,-a+.13,0)))
    case.append(braid([rim(.067,-.085),rim(.081,-.085,a+.092),rim(.105,-.084,a+.135)],.00125,coal,5))
    case.append(stud(rim(.113,-.065),.004,brass,"Y"))
    if i%2==0:
        case.append(box("spoke",(.083,.012,.014),rim(.066,-.092),walnut,.0019,(0,-a,0)))
        case.append(stud(rim(.088,-.099),.0042,bronze,"Y"))
for y in [-.061,.026]:
    case += [bead((0,y,.07),.129,.006,iron),bead((0,y,.07),.119,.0024,brass)]
part("body",case)

wheel=[fillet(.082,.54,.07,.026,coal)]
for i in range(6):
    a=i*pi/3
    x,z=cos(a)*.049,.07+sin(a)*.049
    wheel.append(fillet(.099,.548,z,.015,iron,x))
    for y in [.161,.448,.539]:
        wheel.append(bead((x,y,z),.015,.0018,steel))
for y in [.101,.174,.453,.51]:
    wheel += [fillet(y-.011,y+.011,.07,.069,iron),bead((0,y-.008,.07),.069,.0024,bronze),
              bead((0,y+.009,.07),.069,.002,steel)]
    for i in range(10):
        a=tau*i/10
        wheel.append(oval("bead",(.069*cos(a),y,.07+.069*sin(a)),(.0034,.0034,.0034),brass,10,6))
part("spinner",wheel,pivot=(0,.1,.07))

satchel=[box("flour tin",(.073,.126,.112),(.128,.058,.027),verdigris,.009),
         box("lid",(.081,.134,.014),(.128,.058,.085),iron,.004),
         box("medallion",(.064,.002,.033),(.128,-.0056,.048),bronze,.002),
         mark("MULIN",(.128,-.007,.048),.015,cream,"back")]
for x in [.104,.151]:
    satchel += [box("strap",(.014,.136,.122),(x,.058,.031),hide,.0024),
                stud((x,-.011,.03),.005,brass,"Y")]
part("mag",satchel,pivot=(.06,0,0))
finish((0,.548,.07),(0,.26,-.06),eye=(-.76,.38,.28))
