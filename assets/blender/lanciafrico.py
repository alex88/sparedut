"""Lanciafrico. A copper dairy cauldron dressed with hammered leaves and a walnut ladle."""
import os
import sys
from math import sin, cos, pi, tau

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import box, braid, carve, lathe, part, ribbon, slab, tube
from kit import material
from workshop import (bead, binding, brass, bronze, coal, copper, cream, fillet, finish, hide,
                      iron, laurel, mark, oval, steel, stud, verdigris, walnut)

cheese=material("crust",(.94,.74,.51),roughness=.73,texture="lanciafrico_frico",scale=7.1)
body = [lathe("raised copper",[(0,-.121),(.035,-.114),(.062,-.083),
         (.069,-.051),(.063,.012),(.055,.108),(.054,.245),(.057,.319),
         (.063,.351),(.081,.38),(.095,.417),(.099,.454),(.094,.476),
         (.085,.48),(.079,.47),(.074,.41),(.058,.383),(0,.38)],
         (0,0,.1),copper,steps=48,bevel=.0012),
        bead((0,.466,.1),.093,.0067,iron),bead((0,.434,.1),.098,.004,brass),
        bead((0,.381,.1),.081,.003,bronze),bead((0,-.043,.1),.069,.0044,brass),
        fillet(-.126,-.094,.1,.043,bronze),stud((0,-.127,.1),.021,iron,"Y"),
        slab("paddle heel",[(-.044,-.067),(-.029,.043),(.022,.048),
             (.015,-.03),(.004,-.074)],.036,walnut,.006),
        carve("handle",[(.069,.037,.017,.011),(.124,.026,.027,.02),
           (.203,.023,.028,.022),(.257,.024,.026,.022),(.29,.038,.019,.011)],walnut,.73)]
for y in [.018,.091,.263,.327]:
    r=.067 if y<.04 else .062
    body += [fillet(y-.013,y+.013,.1,r,iron),bead((0,y-.011,.1),r,.0019,brass),
             bead((0,y+.011,.1),r,.0019,bronze)]
    for i in range(10):
        a=tau*i/10
        body.append(oval("stud",(r*cos(a),y,.1+r*sin(a)),(.0035,.0035,.0035),brass,8,6))
for s in [-1,1]:
    body += laurel(s*.0545,.118,.10,.118)
    body.append(braid([(s*.05,.03,.13),(s*.077,.037,.136),(s*.081,.068,.134),
           (s*.075,.085,.134),(s*.051,.089,.13)],.004,verdigris))
    for j in range(8):
        y=.394+j*.008
        body.append(stud((s*(.084+.014*sin(j*.26)),y,.1),.0044,bronze))
body += [box("identity",(.049,.109,.006),(0,.178,.155),bronze,.003),
         mark("F R I C O",(0,.178,.1582),.017,cream),
         oval("ladle",(-.04,.305,.154),(.026,.05,.008),walnut,20,10,(.11,0,0)),
         braid([(-.039,.264,.155),(-.041,.123,.156),(-.04,-.068,.17)],.008,walnut,12)]
for y in [.014,.259]:
    body.append(fillet(y-.009,y+.009,.156,.014,hide,-.04))
part("body",body)
disc=lathe("browned crust",[(0,-.019),(.059,-.019),(.071,-.013),(.074,0),
         (.072,.016),(.062,.021),(0,.021)],(0,.43,.1),cheese,steps=50)
for v in disc.data.vertices:
    x,y,z=v.co
    v.co.y += .0017*cos(x*219)*sin(z*253)
part("frico",[disc],pivot=(0,.43,.1),crease=95)
finish((0,.48,.1),(0,.20,0),eye=(-.688,.336,.32))
