"""Surface modelling and decorative motifs for the travellers' equipment."""
import os
import sys
from math import cos, sin, tau, pi
import bpy
from mathutils import Vector, Matrix
from kit import box, braid, carve, export, lathe, marker, material, part, preview, reset, tube

reset()

# Linear albedo. The fine wear on bare metal is applied by the client at both distances.
iron = material("forged", (.145, .153, .16), .72, .44)
coal = material("charcoal", (.04, .042, .046), .53, .58)
steel = material("burnished", (.295, .297, .274), .78, .41)
brass = material("brushed-brass", (.456, .257, .099), .81, .44)
bronze = material("antiqued", (.233, .116, .053), .72, .51)
verdigris = material("verdigris", (.047, .13, .112), .36, .65)
cream = material("ivory", (.69, .574, .395), .13, .53)
port = material("oxblood", (.18, .018, .016), .27, .47)
amber = material("honey", (.66, .251, .065), .16, .37)
pine = material("fir", (.026, .073, .059), .28, .53)
lake = material("lagoon", (.022, .063, .105), .35, .29)
walnut = material("umber-walnut", (.34, .114, .044), roughness=.51, texture="walnut", scale=2.7)
beech = material("mountain-beech", (.57, .345, .17), roughness=.57, texture="mescul_beech", scale=2.5)
hide = material("saddle-hide", (.48, .30, .208), roughness=.63, texture="mescul_leather", scale=6)
twine = material("waxed-flax", (.586, .418, .226), roughness=.86, texture="hessian", scale=5)
copper = material("hammered", (.42, .235, .134), .77, .44, texture="miedi_copper", scale=2.8)


def finish(tip, left=None, *, target=(0, .1, .035), eye=(-.76, .25, .23)):
    """Keep the original game-space animation markers on the new artwork."""
    args = sys.argv[sys.argv.index("--") + 1:]
    marker("muzzle", tip)
    if left is not None:
        marker("left", left)
    if len(args) > 1:
        key = os.path.splitext(os.path.basename(args[0]))[0]
        preview(os.path.join(args[1], key + "-side.png"), eye=eye, target=target, lens=47)
    export(args[0])


def oval(name, at, radii, mat, n=18, m=10, rot=(0, 0, 0)):
    # Ellipsoids with their proportions baked in before the smooth-angle pass.
    obj = lathe(name, [(0 if i in (0,m) else sin(pi*i/m), -cos(pi*i/m)) for i in range(m+1)],
                at, mat, axis="Z", steps=n)
    obj.data.transform(Matrix.Diagonal(Vector((*radii, 1))))
    obj.rotation_euler = rot
    return obj


def mark(word, at, size, mat=cream, face="top"):
    font = bpy.data.curves.new("stamp", "FONT")
    font.body = word
    font.align_x = "CENTER"
    font.align_y = "CENTER"
    font.size = size
    font.extrude = .00014
    font.resolution_u = 2
    o = bpy.data.objects.new("maker", font)
    bpy.context.collection.objects.link(o)
    o.location = at
    # The local XY plane of each stamp faces the viewer.
    right, up = {"top": ((0,1,0),(-1,0,0)), "left": ((0,-1,0),(0,0,1)),
                 "back": ((1,0,0),(0,0,1)), "right": ((0,1,0),(0,0,1))}[face]
    o.rotation_euler = Matrix((Vector(right), Vector(up), Vector(right).cross(Vector(up)))).transposed().to_euler()
    o.data.materials.append(mat)
    return o


def bead(at, radius, gauge, mat, axis="Y", n=32):
    return lathe("edging", [(radius+gauge*cos(tau*j/7),gauge*sin(tau*j/7))
                  for j in range(8)], at, mat, axis=axis, steps=n)


def stud(at, r=.0038, mat=steel, axis="X"):
    return lathe("stud",[(0,-r*.35),(r,-r*.28),(r,r*.28),(r*.7,r*.48),(0,r*.5)],
                 at, mat, axis=axis, steps=12)


def leaf(at, length, width, angle, mat, face="left"):
    """Pointed repoussé leaf, raised ridge and tapered ends."""
    sections = [(0,.02),(.12,.7),(.4,1),(.73,.58),(1,.015)]
    shape = carve("repousse", [(length*t,0,width*w,width*w*.24) for t,w in sections], mat, .85, 8)
    shape.rotation_euler = (angle, 0, 0) if face == "left" else (0,0,angle)
    if face == "left":
        shape.data.transform(Matrix.Rotation(pi/2,4,"Y"))
    shape.location = at
    return shape


def laurel(x, y, z, length, mat=brass):
    out = [braid([(x,y,z),(x,y+length*.46,z-length*.032),(x,y+length,z)],length*.006,mat)]
    for i in range(5):
        t = i*.145
        for sign in (-1,1):
            out.append(leaf((x,y+length*t,z-length*.031*sin(t*pi)),length*(.215-i*.012),
                            length*.025, sign*(.48+i*.09),mat))
    out.append(leaf((x,y+length*.775,z),length*.218,length*.018,0,mat))
    return out


def dial(at, r, face=cream, pointer=port):
    """Old enamel clock with an applied scale. Viewed from the rear."""
    x,y,z=at
    bits=[tube("bezel",r,.014,at,bronze,steps=32),
          tube("porcelain",r*.917,.004,(x,y-.003,z),face,steps=36),
          bead(at,r*.98,r*.066,brass,n=42)]
    for i in range(24):
        a=i*pi/12
        bits.append(box("tick",(r*.038,.0009,r*(.19 if i%2==0 else .094)),
                        (x+r*.762*sin(a),y-.0037,z+r*.762*cos(a)),coal,.00012,(0,a,0)))
    bits.append(box("needle",(r*.059,.001,r*.91),(x-r*.255,y-.0046,z+r*.12),pointer,.0002,(0,-1.13,0)))
    bits.append(stud((x,y-.006,z),r*.111,brass,"Y"))
    return bits


def binding(start, end, radius, at, mat=hide, count=6):
    x,z = at
    width = (end-start)/count
    out=[]
    for i in range(count):
        obj=lathe("binding",[(radius-.003,0),(radius-.0006,0),(radius,.001),
                             (radius,width-.001),(radius-.0006,width),(radius-.003,width)],
                  (x,start+width*i,z),mat,steps=20)
        for v in obj.data.vertices:
            v.co.y += v.co.x*.102
        out.append(obj)
    return out


def fillet(y0,y1,z,r,mat,x=0):
    """Softly rolled lips of a turned, closed decorative shell."""
    d=min((y1-y0)*.18,r*.16)
    return lathe("turned",[(0,y0),(r-d,y0),(r,y0+d),(r,y1-d),(r-d,y1),(0,y1)],
                 (x,0,z),mat,steps=32,bevel=min(d*.5,.0007))


def eyelet(x, y, z, r=.01):
    return [bead((x,y,z),r,.0019,bronze,"X",24), stud((x,y,z),r*.41,brass)]


def path(name, pts, width, mat, sides=8):
    o=braid(pts,width,mat,sides)
    o.name=name
    return o
