"""La Mandi. A blackened silver swallow on burgundy walnut."""
import os
import sys
from math import sin, cos, pi, tau

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import box, braid, carve, lathe, part, ribbon, slab, tube
from workshop import (bead, bronze, brass, coal, cream, finish, hide, iron, leaf,
                      mark, port, steel, stud, walnut)

shape = [(-.058,.064),(-.052,.048),(-.035,.035),(-.048,-.046),
         (-.055,-.067),(-.052,-.075),(-.004,-.074),(.001,-.059),
         (.008,-.007),(.022,.031),(.068,.037),(.131,.047),(.145,.065)]
back = slab("swept silhouette",shape,.034,iron,.004)
body=[back, ribbon("oval",[(.004,-.003),(.031,-.006),(.051,-.002),(.059,.007),
                            (.062,.028),(.057,.044)],.004,.012,iron),
      box("shadow",(.022,.078,.006),(0,.1,.049),coal,.002)]
for s in [-1,1]:
    face = (-.018*s,0,0)
    body.append(slab("rosewood", [(-.035,.032),(-.046,-.057),(-.039,-.067),
                  (-.011,-.065),(.005,.011),(.000,.024),(-.014,.033)],.008,walnut,.003,at=face))
    body.append(slab("inset", [(-.032,.003),(-.04,-.048),(-.015,-.05),(-.006,-.007),
                  (-.011,.008)],.002,hide,.0008,at=(-.022*s,0,0)))
    for i in range(10):
        y=-.034+i*.0022
        body.append(braid([(s*.023,y-.004,-.047),(s*.023,y+.002,-.009)],.00052,bronze,4))
    for y,z in [(-.017,.020),(-.027,-.058),(.013,.049)]:
        body.append(stud((s*(.022 if z<.025 else .017),y,z),.0037,brass))
    body.append(bead((s*.022,-.018,.017),.0085,.00078,brass,"X"))
    body.append(box("border",(.0015,.093,.003),(s*.017,.068,.054),steel,.0006))
    for angle in (-.48,.48):
        body.append(leaf((s*.0177,.02,.046),.022,.002,angle*.39,brass))
part("body",body)

crown = [
    carve("silver arch",[(-.054,.073,.014,.014),(-.048,.074,.018,.018),
        (.092,.074,.018,.018),(.112,.074,.0155,.017),(.168,.074,.015,.017),
        (.18,.075,.013,.014)],iron,.43),
    box("top facet",(.018,.19,.003),(0,.052,.091),coal,.0011),
    mark("M A N D I",(0,.068,.09268),.009),
    box("crest",(.006,.013,.008),(0,.16,.093),steel,.0013),
    box("pearl",(.002,.003,.004),(0,.153,.095),cream,.0003),
    tube("seal",.011,.006,(0,.179,.075),coal),bead((0,.184,.075),.009,.0009,steel)
]
for s in [-1,1]:
    crown.append(box("brow",(.008,.015,.01),(s*.009,-.038,.092),iron,.0016))
    crown.append(box("inlaid line",(.001,.131,.0016),(s*.01785,.028,.08),steel,.00035))
    crown.append(box("porcelain",(.0028,.001,.003),(s*.0088,-.0455,.093),cream,.0004))
    for j in range(9):
        crown.append(box("fluting",(.002,.0025,.025),(s*.0178,-.041+j*.0048,.073),
                         coal,.0006,rot=(-.27,0,0)))
    for j in range(3):
        crown.append(leaf((s*.0182,.018,.069+j*.003),.028-j*.004,.0014,.095,brass))
    crown.append(leaf((s*.018,.021,.071),.015,.0017,-.29,brass))
crown.append(leaf((0,-.013,.09265),.027,.0019,0,brass,"top"))
for a in (-.57,.57):
    crown.append(leaf((0,.001,.0927),.018,.0027,a,brass,"top"))
part("slide",crown,pivot=(0,.06,.075))
part("mag",[box("heel",(.039,.052,.008),(0,-.027,-.074),coal,.0028),
     box("trim",(.04,.049,.0017),(0,-.027,-.071),bronze,.0008),
     box("red leather",(.027,.032,.066),(0,-.023,-.04),port,.004,rot=(-.2,0,0))],
     pivot=(0,-.02182,-.06864))
finish((0,.185,.075),target=(0,.054,.013),eye=(-.33,.092,.16))
