"""Motosee. A battered alpine forestry exhibit with flaking red enamel."""
import os
import sys
from math import sin, cos, pi, tau

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import box, braid, carve, lathe, part, ribbon, slab, tube
from random import Random
from kit import material
from workshop import (bead, brass, bronze, coal, cream, finish, hide, iron, mark, oval,
                      pine, port, steel, stud)

paint=material("vermilion",(.49,.062,.015),.36,.51)
edge=material("bruised paint",(.213,.032,.011),.31,.61)
rng=Random(798)
body=[
  carve("pressed shell",[(.042,.035,.042,.058),(.067,.041,.064,.077),
      (.118,.051,.07,.092),(.196,.061,.071,.083),(.248,.062,.063,.078),
      (.276,.037,.053,.058)],paint,.46,28),
  box("boot",(.143,.222,.042),(0,.16,-.023),coal,.012),
  box("cover",(.098,.134,.034),(0,.16,.135),edge,.012),
  box("badge",(.052,.105,.006),(0,.16,.152),coal,.002),
  mark("CARNIE",(0,.16,.1555),.022,cream),
  ribbon("swept loop",[(.071,-.016),(-.052,-.015),(-.079,-.002),
         (-.084,.038),(-.059,.063),(.032,.068),(.068,.056)],.026,.037,coal,.007),
  box("red spine",(.036,.105,.018),(0,-.022,.069),paint,.006),
  braid([(.047,.16,.033),(.107,.166,.101),(.085,.196,.183),
         (.065,.198,.211),(-.061,.2,.211),(-.102,.185,.196),(-.112,.141,.02),
         (-.066,.093,-.012)],.014,coal,12),
  tube("wrapped rail",.019,.133,(-.072,.199,.211),hide,"X",steps=24,bevel=.0017),
  box("fin",(.19,.012,.097),(0,.266,.161),coal,.006,rot=(-.26,0,0)),
  box("scarlet stripe",(.19,.015,.013),(0,.277,.199),paint,.004,rot=(-.26,0,0)),
  tube("fan",.067,.03,(-.089,.135,.041),coal,"X",steps=40,bevel=.004),
  bead((-.089,.135,.041),.061,.0036,iron,"X",44),
  tube("centre",.031,.006,(-.094,.135,.041),cream,"X",steps=40,bevel=.001),
  mark("F 76",(-.097,.135,.041),.019,port,"left"),
  box("cladding",(.026,.151,.093),(.063,.172,.028),iron,.007)]
for i in range(18):
    a=tau*i/18
    body.append(box("louvre",(.003,.026,.004),(-.089,.135+.046*cos(a),.041+.046*sin(a)),
                    iron,.001,rot=(a+.25,0,0)))
for i in range(6):
    body.append(box("grille",(.004,.047,.005),(-.06,.223,.057+i*.009),coal,.001,rot=(.08,0,0)))
    body.append(box("cool grey",(.142,.006,.007),(0,.104+i*.019,.118),iron,.001))
for i in range(28):
    body.append(oval("paint fleck",(-.07,.116+rng.random()*.077,.09+rng.random()*.011),
                     (.0018,.001+rng.random()*.005,.0015),steel,7,5))
for s in [-1,1]:
    for y in [.084,.22]:
        body.append(stud((s*.068,y,.073),.006,steel))
blade=slab("side silhouette",[(.203,-.001),(.364,-.011),(.686,-.006),(.711,-.002),(.731,.014),
          (.732,.033),(.717,.049),(.698,.054),(.392,.061),(.205,.051)],
          .014,steel,.003,at=(.035,0,0))
body.extend([blade,mark("C A R N I E",(.0275,.506,.025),.034,coal,"left"),
       stud((.026,.699,.025),.013,iron),bead((.026,.699,.025),.016,.002,coal,"X")])
for s in [-1,1]:
    body.append(box("pinstripe",(.001,.348,.0015),(.0276,.49,.025+s*.023),edge,.00045))
part("body",body)

runners=[]
for s in [-1,1]:
    for i in range(19):
        y=.225+i*.024
        z=.025+s*.033
        runners += [box("track",(.019,.023,.009),(.035,y,z),coal,.0014),
                    stud((.025,y,z),.003,steel)]
        if i%2==0:
            runners.append(box("link",(.022,.016,.009),(.035,y,z+s*.006),iron,.0018,rot=(s*.37,0,0)))
part("chain",runners,pivot=(.035,0,.025))
finish((.035,.732,.025),(-.01,.20,.21),target=(0,.314,.07),eye=(-.94,.526,.42))
