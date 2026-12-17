"""Mescul de Polente. A hand-hewn beech paddle with a chipped edge and maize carving."""
import os
import sys
from math import sin, cos, pi, tau

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import box, braid, carve, lathe, part, ribbon, slab, tube
from random import Random
from workshop import (amber, bead, beech, binding, brass, bronze, cream, fillet, finish,
                      hide, iron, leaf, oval, stud, twine, walnut)

rng=Random(87)
body=[lathe("turned beech",[(0,-.091),(.016,-.088),(.019,-.082),(.018,-.063),(.014,-.051),
     (.013,.106),(.015,.133),(.014,.25),(.018,.285),(.016,.488),(.021,.543),(.024,.575),
     (.02,.59),(0,.59)],(0,0,0),beech,steps=26,bevel=.001),
     carve("spatula",[(.517,0,.017,.013),(.554,0,.025,.014),(.602,.001,.04,.013),
       (.661,.001,.057,.012),(.732,.002,.071,.01),(.782,.003,.073,.009),
       (.814,.006,.064,.007),(.833,.008,.046,.006),(.84,.009,.021,.005)],beech,.68,32),
     fillet(-.085,-.073,0,.02,bronze),
     bead((0,-.099,0),.018,.003,iron,"Z"),
     *binding(-.063,.079,.016,(0,0),hide,11),
     *binding(.178,.281,.016,(0,0),hide,8)]
for y in [-.062,.081,.178,.284,.479,.525]:
    body += [bead((0,y,0),.0175,.0018,bronze),bead((0,y+.004,0),.0178,.001,brass)]
for i in range(10):
    body.append(bead((0,.499+i*.0033,0),.018+i*.00039,.00185,twine))
for s in [-1,1]:
    body.append(braid([(s*.018,.549,.007),(s*.039,.627,.01),(s*.061,.724,.0085),
          (s*.061,.784,.01),(s*.042,.823,.011)],.0024,walnut))
    for j in range(8):
        y=.64+j*.018
        body.append(leaf((s*.005,y,.013),.034,.006,s*.69,walnut,"top"))
        body.append(leaf((s*.007,y+.006,.014),.018,.0027,s*.69,brass,"top"))
body.append(braid([(0,.607,.014),(0,.715,.0128),(0,.826,.014)],.002,walnut))
for j in range(39):
    a=rng.uniform(-1.35,1.35)
    x=.064*sin(a)
    y=.765+.065*cos(a)+rng.uniform(-.015,.008)
    body.append(oval("maize",(x,y,.013),(.003+rng.random()*.005,.005,.0035),
                     amber if j%3 else cream,8,5))
body.append(braid([(.013,-.106,0),(.049,-.138,.014),(.069,-.111,.022),(.056,-.069,.009),
                   (.035,-.068,-.006),(.01,-.103,-.002)],.0037,twine))
part("body",body)
finish((0,.84,0),(0,.24,0),target=(0,.36,0),eye=(-.41,.7,.98))
