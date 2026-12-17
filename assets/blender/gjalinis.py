"""Cjanon des Gjalinis. Copper aviary with a feathered lid and a nesting hen."""
import os
import sys
from math import sin, cos, pi, tau

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import box, braid, carve, lathe, part, ribbon, slab, tube
from workshop import (amber, bead, binding, brass, bronze, coal, copper, cream, dial,
                      fillet, finish, hide, iron, laurel, leaf, oval, pine, port, stud, walnut)

z = .075
nest = [lathe("aviary", [(0,-.241),(.058,-.241),(.054,-.218),(.054,-.055),
             (.072,-.037),(.072,.24),(.078,.32),(.074,.36),(.056,.364),(0,.364)],
             (0,0,z),copper,steps=48),
        fillet(-.238,-.21,z,.068,pine),fillet(-.073,-.032,z,.068,pine),fillet(-.051,-.015,z,.076,bronze),
        fillet(.194,.251,z,.08,pine),
        fillet(.318,.373,z,.08,bronze),
        lathe("rolled edge",[(.056,.368),(.076,.365),(.082,.374),(.082,.391),
               (.077,.399),(.062,.397),(.056,.389),(.056,.368)],(0,0,z),brass,steps=48),
        fillet(.371,.38,z,.062,coal)]
nest += binding(-.216,-.062,.072,(0,z),hide,10)
nest += dial((0,-.246,z),.045)
for y,r in [(-.229,.066),(-.052,.073),(-.018,.074),(.191,.075),(.251,.075),(.326,.081),(.365,.081)]:
    nest.append(bead((0,y,z),r,.0032,brass,n=44))
for j in range(12):
    a=j*tau/12
    nest.append(oval("clout",(.08*cos(a),.22,z+.08*sin(a)),(.005,.005,.005),brass,10,6))
    if j%6 and j!=3:
        nest.append(braid([(.0718*cos(a),y,z+.0718*sin(a)) for y in (-.016,.194)],.0019,bronze))
for sign in [-1,1]:
    nest.append(box("frieze",(.008,.165,.053),(.071*sign,.086,z),pine,.004))
    nest += laurel(.075*sign,.014,z,.144)
    for y in (-.012,.202):
        nest.append(stud((.077*sign,y,z)))
nest += [tube("collar",.045,.027,(0,.121,.137),iron,"Z"),
         bead((0,.121,.162),.044,.003,brass,"Z"),
         box("bridge",(.034,.033,.09),(0,.013,.024),walnut,.007,(.16,0,0))]
part("body",nest)
lid=[tube("enamel",.043,.009,(0,.121,.164),pine,"Z"),
     bead((0,.121,.172),.041,.002,brass,"Z"),
     tube("hinge",.008,.061,(-.03,.0795,.1655),bronze,"X"),
     braid([(0,.093,.173),(0,.124,.177),(0,.154,.173)],.0017,brass)]
for s in [-1,1]:
    for j in range(4):
        lid.append(leaf((0,.1+j*.011,.174),.026-.003*j,.005,s*.91,brass,"top"))
part("lid",lid,pivot=(0,.0795,.1655))

hen=[oval("breast",(0,.401,.079),(.049,.052,.045),walnut,26,16),
     oval("ruff",(0,.422,.104),(.034,.035,.043),cream,22,12,(-.32,0,0)),
     oval("head",(0,.439,.132),(.027,.027,.028),cream,24,16),
     carve("beak",[(.457,.129,.014,.011),(.468,.128,.012,.008),(.484,.124,.001,.001)],amber),
     oval("wattle",(0,.462,.114),(.009,.007,.012),port)]
for j in range(4):
    hen.append(oval("comb",(0,.421+j*.011,.156),(.006,.009,.009+.006*sin(j)),port,14,9,(-.38,0,0)))
for s in [-1,1]:
    hen += [oval("eye",(.024*s,.449,.136),(.004,.004,.004),coal),
            oval("glint",(.027*s,.45,.137),(.001,.001,.001),cream,8,5),
            oval("wing",(.04*s,.402,.083),(.012,.036,.023),bronze)]
    for j in range(5):
        hen.append(leaf((s*.05,.43-j*.003,.088+j*.003),.061-j*.004,.009,pi+.56-j*.23,
                        walnut if j%2 else amber))
        hen.append(leaf((s*.028,.437,.116),.028,.005,pi+.8+j*.24,cream))
part("frico",hen,pivot=(0,.36,.085),crease=58)
finish((0,.45,z))
