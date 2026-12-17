"""Cassele dal Miedi. An apothecary flask with a porcelain dial and pressed chamomile."""
import os
import sys
from math import sin, cos, pi, tau

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import box, braid, carve, lathe, part, ribbon, slab, tube
from workshop import (amber, bead, brass, bronze, coal, copper, cream, dial, fillet, finish,
                      hide, iron, leaf, mark, oval, pine, port, steel, stud, verdigris, walnut)

case = [lathe("hammered flask",[(0,-.183),(.032,-.18),(.05,-.169),(.063,-.149),
          (.068,-.114),(.068,.006),(.062,.042),(.049,.068),(.031,.084),(0,.084)],
          (0,0,.082),copper,steps=48),
        slab("walnut",[(-.038,-.067),(-.029,-.004),(-.025,.035),(.028,.04),
          (.024,.007),(.009,-.058),(.017,-.071),(-.023,-.076)],.036,walnut,.006),
        fillet(.047,.14,.05,.024,bronze),
        fillet(.111,.244,.05,.018,iron),
        fillet(.118,.23,.041,.018,walnut),
        lathe("wand",[(0,.2),(.013,.201),(.012,.253),(.008,.268),(.006,.383),(.009,.404),
                    (.013,.412),(.013,.429),(.006,.44),(0,.44)],(0,0,.05),brass,steps=28),
        bead((0,.121,.05),.022,.003,brass),bead((0,.242,.05),.016,.002,copper),
        bead((0,.409,.05),.012,.003,verdigris),
        bead((0,-.157,.082),.058,.004,bronze),bead((0,.048,.082),.06,.004,bronze)]
case += dial((0,-.183,.086),.037)
# Worn straps with stitched edges and square buckles.
for y in [-.102,.003]:
    case += [fillet(y-.013,y+.013,.082,.0718,hide),
             bead((0,y-.01,.082),.0713,.0013,brass),bead((0,y+.01,.082),.0713,.0013,brass)]
    for s in [-1,1]:
        case.append(box("buckle",(.009,.033,.028),(s*.071,y,.076),brass,.003))
        case.append(box("tongue",(.01,.021,.018),(s*.072,y,.076),hide,.002))
        case.append(stud((s*.078,y,.075),.003,bronze))
    for j in range(10):
        a=tau*j/10
        case.append(oval("stud",(cos(a)*.0717,y,.082+sin(a)*.0717),(.0029,.0029,.0029),bronze,8,6))
for s in [-1,1]:
    case += [tube("oval",.035,.004,(s*.068-.002,-.05,.082),pine,"X"),
             bead((s*.07,-.05,.082),.034,.002,brass,"X"),
             stud((s*.071,-.05,.082),.009,amber)]
    for i in range(12):
        a=i*tau/12
        case.append(oval("petal",(s*.071,-.05+.016*cos(a),.082+.016*sin(a)),
                         (.0025,.010,.0032),cream,10,6,(a,0,0)))
    case.append(stud((s*.018,-.003,-.04),.004,brass))
case += [braid([(-.022,-.112,.134),(-.03,-.126,.165),(-.034,-.09,.177),
         (-.034,-.033,.176),(-.031,.02,.162),(-.029,.025,.134)],.0046,verdigris),
         box("label",(.028,.073,.004),(0,-.049,.1504),cream,.0019),
         mark("MIEDI",(0,-.049,.1527),.013,port),
         box("red enamel",(.005,.017,.002),(0,-.077,.1528),port,.0004),
         box("red enamel",(.017,.005,.002),(0,-.077,.1529),port,.0004)]
part("body",case)
part("pouch",[tube("plunger",.009,.029,(.001,-.059,.15),steel,"Z"),
      lathe("mushroom",[(0,0),(.012,0),(.021,.004),(.021,.011),(.015,.015),(0,.016)],
      (0,-.059,.174),walnut,"Z"),bead((0,-.059,.183),.021,.0017,brass,"Z")],pivot=(0,-.06,.15))
finish((0,.44,.05),(0,.18,.03),eye=(-.63,.24,.25))
