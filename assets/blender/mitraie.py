"""Mitraie. A fluted bronze and enamel installation with a saddlebag and alpine emblems."""
import os
import sys
from math import sin, cos, pi, tau

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import box, braid, carve, lathe, part, ribbon, slab, tube
from workshop import (bead, binding, brass, bronze, coal, cream, fillet, finish, hide, iron,
                      laurel, mark, oval, pine, steel, stud, twine, walnut)

x,z=-.09,.06
cast=[carve("cast housing", [(-.047,z,.06,.058),(-.034,z,.069,.069),(.039,z,.07,.07),
       (.285,z,.07,.069),(.32,z,.059,.059),(.329,z,.05,.05)],iron,.32),
      box("crown",(.124,.337,.033),(x,.135,.126),pine,.009),
      box("crest",(.083,.203,.007),(x,.156,.143),bronze,.003),
      mark("F R I U L",(x,.156,.147),.031),
      box("apron",(.155,.026,.153),(x,-.047,z),bronze,.012),
      box("enamel",(.132,.009,.13),(x,-.062,z),pine,.006),
      mark("UDIN",(x,-.067,z+.018),.034,cream,"back"),
      mark("• 76 •",(x,-.067,z-.017),.021,brass,"back"),
      fillet(.289,.763,z,.055,pine,x),fillet(.727,.842,z,.033,iron,x),
      fillet(.821,.85,z,.037,bronze,x),fillet(.849,.852,z,.026,coal,x)]
cast[0].location.x=x
for i in range(18):
    a=i*tau/18
    cast.append(fillet(.35,.722,z+cos(a)*.053,.0054,bronze if i%3==0 else iron,x+sin(a)*.053))
for y in (.308,.347,.528,.708,.743):
    cast += [fillet(y-.013,y+.013,z,.061,iron,x),
             bead((x,y+.008,z),.061,.0019,brass),bead((x,y-.008,z),.061,.0019,steel)]
for s in (-1,1):
    cx=x+s*.09
    cast.append(box("wing",(.04,.04,.05),(x+s*.077,-.043,.046),iron,.009))
    cast.append(lathe("turned walnut",[(0,-.074),(.021,-.074),(.021,-.061),(.017,-.052),
              (.019,.008),(.017,.039),(.021,.055),(.018,.066),(0,.066)],(cx,-.06,0),walnut,axis="Z"))
    for h in (-.066,.051):
        cast.append(bead((cx,-.06,h),.02,.0024,brass,"Z"))
    cast.append(box("cheek",(.011,.265,.081),(x+.07*s,.145,.058),pine,.006))
    cast+=laurel(x+.076*s,.041,.066,.207,brass)
    for y in (.012,.076,.135,.199,.269):
        cast.append(stud((x+.05*s,y,.143),.005,steel,"Z"))
        for h in (.025,.094):
            cast.append(stud((x+.076*s,y,h),.004,steel))
    for h in (.013,.107):
        cast.append(stud((x+.052*s,-.067,h),.0045,brass,"Y"))
cast += [box("saddlebag",(.091,.153,.127),(.026,.214,.015),hide,.017),
         box("flap",(.099,.159,.05),(.027,.213,.063),walnut,.01)]
for y in (.171,.255):
    cast += [box("leatherwork",(.108,.019,.142),(.026,y,.016),hide,.006),
             box("buckle",(.009,.028,.027),(.08,y,.026),brass,.003)]
    for i in range(8):
        cast.append(box("stitch",(.004,.002,.001),(-.004+.009*i,y,.088),twine,.0002))
part("body",cast)
finish((x,.85,z),(-.18,-.06,0))
