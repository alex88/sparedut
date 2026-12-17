"""Mitra dal cramâr. An Alpine pedlar's keepsake, a solid fantasy game prop.
Run with bun scripts/models.ts cramar. The scene keeps the animation rig's anchors.
"""
import os
import sys
from math import sin, cos, pi, tau, atan2
import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit
from kit import braid, carve, box, lathe, marker, material, part, ribbon, slab, tube

args = sys.argv[sys.argv.index("--") + 1:]
kit.reset()

oak = material("nut-heartwood", (.335, .118, .046), roughness=.51, texture="walnut", scale=2.7)
strap = material("oxhide", (.45, .29, .21), roughness=.66, texture="mescul_leather", scale=7)
soot = material("anthracite", (.035, .038, .041), metallic=.57, roughness=.57)
iron = material("graphite", (.17, .183, .19), metallic=.79, roughness=.48)
pewter = material("abraded-pewter", (.31, .3, .265), metallic=.87, roughness=.38)
bronze = material("age-darkened-bronze", (.36, .19, .069), metallic=.76, roughness=.46)
bone = material("bone-letters", (.61, .47, .28), roughness=.52)
hessian = material("barkcloth", (.53, .42, .27), texture="hessian", scale=6)
seal = material("sealing-wax", (.115, .009, .004), roughness=.4)


def lettering(at):
    font = bpy.data.curves.new("foundry", "FONT")
    font.body = "C R A M Â R"
    font.align_x = "CENTER"
    font.align_y = "CENTER"
    font.size = .010
    font.extrude = .00018
    font.resolution_u = 3
    label = bpy.data.objects.new("pedlar", font)
    bpy.context.collection.objects.link(label)
    label.location = at
    label.rotation_euler.z = pi/2
    label.data.materials.append(bone)
    return label


body = [
    carve("hand rubbed walnut", [
        (-.286, .005, .020, .039), (-.277, .007, .023, .043),
        (-.251, .012, .023, .043), (-.186, .025, .022, .038),
        (-.137, .034, .020, .032), (-.11, .039, .017, .024),
        (-.084, .036, .015, .016), (-.055, .029, .017, .019),
        (-.039, .023, .02, .021), (-.015, .022, .02, .018),
        (.011, .026, .019, .015), (.063, .025, .019, .012),
        (.103, .023, .021, .015), (.18, .023, .023, .019),
        (.218, .022, .022, .017), (.262, .026, .022, .018),
        (.312, .028, .021, .017), (.326, .035, .016, .01)
    ], oak, .79),
    carve("end grain", [(-.299,.005,.019,.037),(-.295,.005,.022,.042),
                       (-.285,.005,.023,.042),(-.282,.005,.022,.041)], soot),
    slab("palm", [(-.057,-.061),(-.053,-.036),(-.033,.017),(-.025,.032),
                  (.021,.027),(.014,.007),(-.004,-.034),(-.006,-.049),(-.001,-.059),
                  (-.019,-.064),(-.051,-.066)], .034, oak, .006),
    ribbon("swept scroll", [(-.008,-.028),(.024,-.027),(.051,-.022),(.065,-.009),
                            (.073,.021)], .004, .012, iron),
    slab("scallop", [(.255,.02),(.266,-.041),(.281,-.053),(.3,-.05),
                      (.309,-.041),(.301,.019),(.318,.03)], .032, oak, .005),
    carve("hammered mantle", [(-.073,.052,.016,.013),(-.061,.055,.022,.024),
          (-.052,.055,.023,.025),(.132,.055,.023,.025),(.178,.055,.023,.025),
          (.204,.056,.021,.022),(.216,.056,.018,.019)], iron, .46),
    carve("raised spine", [(-.061,.078,.011,.002),(-.05,.079,.016,.004),
          (.152,.079,.016,.004),(.185,.078,.014,.004),(.194,.076,.008,.003)], soot, .41),
    box("maker tablet", (.018,.081,.0016),(0,.105,.0832),iron,.00065),
    lettering((0,.105,.08412)),
    lathe("tapered shell", [(0,.179),(.018,.18),(.019,.211),(.018,.312),
        (.015,.329),(.014,.334),(.013,.433),(.015,.436),(.015,.465),
        (.013,.48),(.011,.485),(0,.485)],(0,0,.06),iron,steps=40,bevel=.00065),
    tube("dark inset",.009,.00035,(0,.485,.06),soot,bevel=.0001),
    box("crown",(.031,.036,.009),(0,-.021,.085),iron,.003),
    box("black inset",(.018,.033,.001),(0,-.02,.0895),soot,.0003),
    box("front crest",(.009,.025,.021),(0,.446,.08),iron,.002),
    box("small pearl",(.003,.002,.006),(0,.433,.088),bone,.0006),
]
for y in (-.24, -.224, -.208):
    z = .014+(y+.24)*.2
    body.append(carve("binding",[(y-.007,z-.001,.024,.0448),(y-.006,z-.001,.025,.046),
                      (y+.006,z+.001,.025,.046),(y+.007,z+.001,.024,.044)],strap,.79))
for y in (.202,.215,.306,.32,.334,.431,.461):
    r = .021 if y<.33 else .016
    body.append(lathe("rolled lip",[(r-.004,0),(r,.001),(r,.005),(r-.004,.006)],
                      (0,y,.06),pewter if y in (.215,.334) else soot, bevel=.00045))
for i in range(6):
    body.append(tube("tooled leather",.0197,.013,(0,.224+.0133*i,.06),
                     strap,steps=32,bevel=.0012))
for side in [-1,1]:
    body += [
        box("border",(.002,.224,.0026),(side*.017,.067,.079),pewter,.00053),
        box("raised edge",(.002,.224,.002),(side*.023,.068,.04),pewter,.00045),
        box("hollow",(.0015,.147,.014),(side*.0227,.067,.058),soot,.00065),
        box("line",(.001,.131,.001),(side*.0236,.067,.054),bronze,.00025),
        slab("saddle", [(-.072,.043),(-.061,.061),(-.037,.073),(-.012,.07),
             (.002,.063),(-.01,.047),(-.03,.044)],.0024,soot,.001,at=(side*.022,0,0)),
        box("cheek",(.006,.032,.016),(side*.013,-.024,.091),iron,.002),
    ]
    for y,z in [(-.042,.059),(.015,.058),(.136,.058),(.17,.048)]:
        body.append(tube("stud",.0046,.0023,(side*.023-.00115,y,z),pewter,axis="X",steps=14,bevel=.00048))
        body.append(box("mark",(.00036,.006,.00087),(side*.0242,y,z),soot,.00014,rot=(y*14+.7,0,0)))
    for y, z, width, angle in [(-.024,-.023,.018,-.36),(.284,-.014,.017,.089)]:
        body.append(box("cheek inlay",(.004,.024,.054),(side*width,y,z),
                        strap,.002,rot=(angle,0,0)))
        for j in range(10):
            t=(j-4.5)*.003
            body.append(box("pressed rib",(.001,.019,.00095),
                            (side*(width+.002),y-t*sin(angle),z+t*cos(angle)),
                            soot,.00038,rot=(angle+.15,0,0)))
        for t in [-.021,.021]:
            body.append(tube("pin",.0019,.0015,
                (side*(width+.002)-.00075,y-t*sin(angle),z+t*cos(angle)),
                bronze,axis="X",steps=9,bevel=.00029))
    for j in range(6):
        y = .018 + j*.018
        body.append(braid([(side*.0227,y,.067),(side*.0228,y+.009,.071),
                           (side*.0223,y+.016,.068)],.00052,pewter))
    # Long pale vein in the wood. Each leaf follows the sculpted side.
    body.append(braid([(side*.0228,-.197,.028),(side*.0221,-.176,.033),
                       (side*.0212,-.155,.034),(side*.0206,-.139,.034)],.00062,bronze))
    for j in range(5):
        y = -.19+.008*j
        x = side*(.0226-.00036*j)
        body.append(braid([(x,y,.031),(x,y+.006,.04),(x-side*.0008,y+.013,.041)],.00075,bronze))
for y in [.071,.139]:
    body.append(tube("pearl",.0018,.001,(0,y,.084),pewter,axis="Z",steps=12,bevel=.00027))
part("body",body)

# A stamped travelling tin with fluted edges and a pressed edelweiss on both sides.
hub = (0,.13,-.04)
tin = [lathe("canister",[(0,-.028),(.045,-.028),(.056,-.024),(.061,-.024),
        (.064,-.021),(.064,.021),(.061,.024),(.056,.024),(.045,.028),(0,.028)],
         hub,iron,axis="X",steps=64,bevel=.001),
       box("neck",(.037,.045,.03),(0,.13,.017),soot,.003)]
for s in [-1,1]:
    def face(r, a, height):
        return (s*height,.13+cos(a)*r,-.04+sin(a)*r)
    for r, h, wire, m in [(.059,.024,.00145,pewter),(.046,.0275,.002,soot),
                          (.041,.0282,.00079,bronze),(.014,.028,.0014,pewter)]:
        tin.append(braid([face(r,tau*i/64,h) for i in range(65)],wire,m))
    for i in range(12):
        a = i*tau/12
        tin.append(braid([face(.014,a-.04,.028),face(.021,a-.20,.0284),
                          face(.035 if i%2 else .039,a,.028),
                          face(.021,a+.20,.0284),face(.014,a+.04,.028)],
                          .001, bronze if i%2 else pewter))
    for i in range(8):
        tin.append(tube("bead",.0022,.0027,face(.052,tau*i/8,.026-s*.00135),
                        pewter,axis="X",steps=12,bevel=.0005))
    tin.append(tube("centre",.009,.004,face(0,0,.029-s*.002),soot,axis="X",steps=12))
for i in range(24):
    a=tau*i/24
    tin.append(box("flute",(.032,.0021,.005),(0,.13+.064*cos(a),-.04+.064*sin(a)),
                   soot,.0007,rot=(a,0,0)))
part("mag",tin,pivot=(0,.13,0))
part("bolt",[lathe("finial",[(0,0),(.004,0),(.004,.01),(.008,.013),(.008,.018),
     (.005,.021),(0,.021)],(0,.02,.081),pewter,axis="Z",steps=20,bevel=.0004)],
     pivot=(0,.02,.092))

# The swinging sachet is folded and tied with cord, finished with a red wax seal.
hang=(0,.21,.032)
bag=lathe("gathered linen",[(0,0),(.017,.002),(.024,.007),(.029,.023),
    (.026,.044),(.014,.055),(.009,.061),(.013,.067),(.017,.071),(0,.073)],
    (0,.21,-.105),hessian,axis="Z",steps=48)
for v in bag.data.vertices:
    x,y,z = v.co
    t = atan2(y,x)
    v.co.x *= (.97+.09*cos(7*t+27*z)+.046*sin(11*t))*.76
    v.co.y *= 1+.08*cos(7*t+27*z)
    v.co.z += .002*sin(6*t+11*z)
sachet=[bag, braid([hang,(-.006,.21,-.015),(0,.21,-.045)],.00188,strap),
        tube("wax",.009,.004,(-.023,.21,-.075),seal,axis="X",steps=18),
        tube("cord",.012,.005,(0,.21,-.047),strap,axis="Z",steps=22)]
for i in range(3):
    sachet.append(tube("cinnamon",.003,.033,(.005*i-.005,.209,-.05),
                      oak,axis="Z",steps=9,bevel=.0004))
    sachet[-1].rotation_euler=(.11*i,.38*(i-1),0)
part("pouch",sachet,pivot=hang,crease=110)
marker("muzzle",(0,.485,.06))
marker("left",(0,.28,-.012))
if len(args)>1:
    kit.preview(os.path.join(args[1],"cramar-side.png"),eye=(-.63,.18,.16),target=(0,.09,.02),lens=50)
kit.export(args[0])
