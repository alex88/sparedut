"""Panel dal Casot. Salvaged Alpine shutters, forged strapwork and a mountain intarsia."""
import os
import sys
from math import sin, cos, pi, tau

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import box, braid, carve, lathe, part, ribbon, slab, tube
from random import Random
from workshop import (bead, beech, brass, bronze, coal, cream, finish, hide,
                      iron, oval, pine, steel, stud, twine, walnut)
from kit import material
from mathutils import Matrix

rng=Random(106)
stain=material("cedar",(.36,.265,.181),roughness=.85,texture="mescul_beech",scale=1.48)
paint=material("old-forest",(.114,.242,.193),roughness=.88,texture="mescul_beech",scale=2)
body=[]

def board(name,outline,depth,mat,y):
    # The board's silhouette lives in XZ. A quarter turn places the splintered edge upright.
    o=slab(name,[(-u,v) for u,v in outline],depth,mat,.0018,2,at=(0,y,0))
    o.data.transform(Matrix.Rotation(pi/2,4,"Z"))
    return o

for i in range(6):
    x=-.918+i*.166
    outline=[]
    for j in range(10):
        outline.append((x+.018*j,-.533+rng.uniform(-.028,.018)))
    for j in reversed(range(10)):
        outline.append((x+.018*j,.426+rng.uniform(-.018,.026)))
    body.append(board("splintered plank",outline,.037, [stain,paint,stain,walnut,paint,stain][i],0))
    for side in [-1,1]:
        for j in range(5):
            p=x+.012+rng.random()*.13
            q=-.475+rng.random()*.78
            body.append(braid([(p,.0186*side,q),(p+.003,.0186*side,q+.033),
                      (p-.002,.0186*side,q+.121)],.0014,walnut if j%2 else beech,4))
    body.append(box("tongue",(.011,.041,.927),(x+.009,0,-.053),walnut,.0028))

for z in [-.357,.249]:
    body += [box("brace",(.979,.036,.089),(-.42,-.036,z),walnut,.006),
             box("strap",(.981,.011,.036),(-.42,.022,z),iron,.003)]
    for i in range(6):
        x=-.841+.166*i
        body += [stud((x,.028,z),.012,steel,"Y"),stud((x,-.055,z),.009,iron,"Y")]
    for x in [-.89,.049]:
        body.append(box("hinge",(.036,.054,.107),(x,.023,z),iron,.008))
        body.append(box("cramp",(.05,.019,.115),(x,-.049,z),iron,.003))
        body.append(stud((x,-.06,z),.012,bronze,"Y"))
body += [box("brace",(.064,.029,.929),(-.42,-.037,-.053),stain,.003,rot=(0,-1.01,0)),
         box("crest ground",(.41,.013,.222),(-.42,-.06,-.045),paint,.016),
         box("sign",(.43,.012,.235),(-.42,-.049,-.045),walnut,.012)]
for a in [-1,1]:
    body.append(box("edging",(.395,.003,.007),(-.42,-.068,-.045+a*.1),brass,.001))
    body.append(box("edging",(.007,.003,.198),(-.42+a*.194,-.068,-.045),brass,.001))
# Three peaks of the local ranges cut from lighter beech veneer.
body.append(board("ridge",[(-.606,-.13),(-.606,-.088),(-.531,-.01),(-.491,-.055),
   (-.399,.039),(-.372,-.011),(-.354,.009),(-.299,-.055),(-.266,-.034),(-.236,-.091),(-.236,-.13)],.004,beech,-.069))
body.append(board("snow",[(-.46,-.026),(-.399,.039),(-.376,-.008),(-.405,.005),
      (-.412,-.011),(-.421,-.005)],.004,cream,-.072))
body.append(stud((-.537,-.071,.021),.021,brass,"Y"))
for x in [-.838,-.003]:
    body += [braid([(x,-.028,.038),(x,-.085,.024),(x,-.092,-.088),(x,-.028,-.105)],.014,hide,12),
             box("cleat",(.057,.014,.194),(x,-.026,-.036),iron,.005)]
    for z in [.044,-.119]: body.append(stud((x,-.035,z),.009,brass,"Y"))
part("body",body)
finish((-.42,.04,0),(-.84,-.05,-.05),target=(-.42,0,-.05),eye=(-.94,-1.85,.35))
