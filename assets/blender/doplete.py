"""Dopiete di Pre Checo. Vine scrolls, smoky pewter and a tiny votive cross."""
import os
import sys
from math import sin, cos, pi, tau

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import box, braid, carve, lathe, part, ribbon, slab, tube
from workshop import (bead, binding, brass, bronze, coal, cream, fillet, finish, hide,
                      iron, leaf, mark, port, steel, stud, walnut)

stock = carve("fiddleback walnut", [
    (-.319,-.027,.02,.045),(-.31,-.027,.024,.052),(-.275,-.022,.025,.052),
    (-.226,-.012,.025,.05),(-.157,.006,.022,.042),(-.137,.008,.021,.036),
    (-.115,.005,.018,.028),(-.094,.008,.016,.02),(-.071,.015,.016,.016),
    (-.05,.021,.017,.017),(-.021,.029,.019,.02),(.027,.032,.021,.022)],walnut,.82)
body=[stock,carve("heel",[(-.333,-.027,.018,.042),(-.33,-.027,.023,.049),
     (-.315,-.027,.024,.05)],hide,.75),
     carve("leaf silver", [(-.021,.033,.016,.019),(-.01,.035,.024,.023),
     (.038,.037,.026,.023),(.078,.039,.025,.021),(.084,.039,.023,.019)],steel,.55),
     ribbon("flourish",[(-.044,.004),(-.014,.003),(.004,-.009),(.033,-.012),(.053,-.006),(.06,.018)],
            .0035,.011,iron),
     box("black niello",(.022,.081,.002),(0,.033,.0599),iron,.001),
     mark("P R E   C H E C O",(0,.039,.06105),.0076),
     stud((0,.008,.0615),.004,brass,"Z")]
for s in [-1,1]:
    # The scroll and vine relief follow the swept sides.
    for j in range(3):
        y=.007+.022*j
        x=s*(.025 if j==0 else .026)
        body.append(braid([(x,y+.009*cos(t*.31)*(1-t/41),.037+.009*sin(t*.31)*(1-t/41))
                           for t in range(37)],.00066,coal))
        for a in [-1,1]:
            body.append(leaf((x,y-.009,.037+a*.005),.018,.0018,a*.32,bronze))
    for q in [.004,.066]:
        body.append(stud((s*.025,q,.041),.0039,brass))
    body += [box("votive",(.002,.007,.039),(s*.0249,-.249,-.016),brass,.0006,rot=(-.16,0,0)),
             box("crosspiece",(.002,.025,.006),(s*.0252,-.25,-.009),brass,.0006,rot=(-.16,0,0))]
    body.append(braid([(s*.023,-.274,-.018),(s*.025,-.235,-.032),
                       (s*.022,-.176,-.006),(s*.021,-.147,.007)],.00125,bronze))
    body.append(box("acanthus",(.008,.031,.009),(s*.015,.006,.06),iron,.002,rot=(-.25,0,0)))
    for j in range(9):
        y=-.086+j*.005
        body.append(braid([(s*.015,y,.005+j*.0017),(s*.0164,y+.012,.022+j*.0016)],.00064,bronze))
part("body",body)

wings=[carve("walnut sweep",[(.119,.024,.015,.011),(.145,.024,.021,.016),
       (.248,.025,.022,.016),(.319,.028,.021,.015),(.347,.03,.019,.013),
       (.357,.033,.012,.008)],walnut,.75),
       box("fineline",(.006,.55,.005),(0,.36,.056),iron,.0012),
       box("inlaid pearl",(.003,.007,.004),(0,.623,.0605),cream,.0011)]
for s in [-1,1]:
    x=s*.0125
    wings.append(lathe("twin shadow",[(0,.079),(.013,.079),(.013,.156),(.011,.265),
        (.0108,.528),(.0118,.644),(0,.645)],(x,0,.047),iron,steps=32))
    wings += [fillet(.082,.109,.047,.014,coal,x),bead((x,.115,.047),.0128,.00096,brass),
              bead((x,.637,.047),.0118,.00086,steel)]
    wings.append(braid([(s*.019,.158,.021),(s*.0217,.224,.022),(s*.0208,.30,.027)],.00092,bronze))
    for i in range(8):
        wings.append(leaf((s*.021,.163+.017*i,.022),.013,.0016,.49,brass))
    part("shells"+str(0 if s==1 else 1),[fillet(.075,.132,.047,.009,port,x),
         fillet(.071,.081,.047,.0098,brass,x)],pivot=(x,.08,.047))
part("barrels",wings,pivot=(0,.08,.035))
finish((0,.645,.047),(0,.25,.005))
