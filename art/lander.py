"""Produce the original LB-07 mesh and its editable Blender scene. Blender 5.1."""
import math, os, sys, random, argparse
from pathlib import Path
import bpy
from mathutils import Vector, Matrix
from math import sin,cos,pi,radians as rad,sqrt,atan2
args = argparse.ArgumentParser()
args.add_argument('--out',default='public')
args.add_argument('--rough',action='store_true')
args.add_argument('--preview',action='store_true')
opt = args.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
out=Path(opt.out).resolve()
out.mkdir(parents=True,exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.unit_settings.system='METRIC'
rng=random.Random(73591)
def simple(name,c,rough=.5,metal=0):
    m=bpy.data.materials.new(name)
    m.diffuse_color=(*c,1)
    m.use_nodes=True
    p=m.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value=(*c,1)
    p.inputs['Metallic'].default_value=metal
    p.inputs['Roughness'].default_value=rough
    return m
hull=simple('P01 rolled stainless',(.57,.60,.63),.30,1)
black=simple('P02 ceramic',(.025,.031,.038),.73)
silver=simple('P03 strut',(.42,.46,.51),.30,1)
dark=simple('P04 graphite',(.072,.085,.103),.4,1)
amber=simple('P05 vermilion',(.82,.102,.018),.39)
def xyz(t,r,z):
    return Vector((r*sin(t),-r*cos(t),z))
# Control rings follow a tangent ogive. The base is hollow between the bells.
profile=[(2.08,4.05),(2.4,4.2),(26,4.2),(28,4.15),(30,4.05),(32,3.83),(34,3.53),(35.8,3.16),(37.4,2.66),(38.8,2.1),(40.1,1.46),(41.1,.89),(41.7,.44),(41.94,.2),(42,.02)]
def radius(z):
    for (z0,r0),(z1,r1) in zip(profile,profile[1:]):
        if z<=z1: return r0+(z-z0)*(r1-r0)/(z1-z0)
    return profile[-1][1]
ship=bpy.data.collections.new('01  |  LB-07')
scene.collection.children.link(ship)
def newmesh(name,verts,faces,materials,slots=None,smooth=False,uv=None,collection=ship):
    data=bpy.data.meshes.new(name)
    data.from_pydata(verts,[],faces)
    data.update()
    for m in materials:data.materials.append(m)
    if slots is not None:data.polygons.foreach_set('material_index',slots)
    if smooth:data.polygons.foreach_set('use_smooth',[True]*len(faces))
    if uv is not None:
        layer=data.uv_layers.new(name='Panel UV')
        layer.data.foreach_set('uv',[v for loop in data.loops for v in uv[loop.vertex_index]])
    ob=bpy.data.objects.new(name,data)
    collection.objects.link(ob)
    return ob
def rod(name,a,b,r,m,n=12):
    d=Vector(b)-Vector(a)
    q=d.to_track_quat('Z','Y')
    v=[Vector(pt)+q@Vector((r*cos(j*2*pi/n),r*sin(j*2*pi/n),0)) for pt in (a,b) for j in range(n)]
    f=[(j,(j+1)%n,n+(j+1)%n,n+j) for j in range(n)]
    f.extend([tuple(reversed(range(n))),tuple(range(n,n*2))])
    return newmesh(name,v,f,[m])
def wing(t,outline,half,m,name):
    a=Vector((cos(t),sin(t),0))
    v=[xyz(t,r,z)+a*d for d in (-half,half) for r,z in outline]
    n=len(outline)
    f=[tuple(range(n)),tuple(reversed(range(n,2*n)))]+[(j,n+j,n+(j+1)%n,(j+1)%n) for j in range(n)]
    ob=newmesh(name,v,f,[m])
    import bmesh
    bm=bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces[:])
    bm.to_mesh(ob.data)
    bm.free()
    return ob
def lathe(name,rows,m,n=64):
    v=[xyz(2*pi*i/n,r,z) for z,r in rows for i in range(n)]
    f=[(j*n+i,j*n+(i+1)%n,(j+1)*n+(i+1)%n,(j+1)*n+i) for j in range(len(rows)-1) for i in range(n)]
    return newmesh(name,v,f,[m],smooth=True)
outlines=[[(3.95,4),(7.6,3.5),(7.6,6.6),(4.5,13.7),(4,14)],[(3.5,31.7),(6.7,30.25),(6.8,31.25),(3.6,36.3),(2.8,36.9)]]
if opt.rough:
    lathe('Fuselage',profile,hull)
    for t in [pi/2,-pi/2]:
        for poly in outlines:wing(t,poly,.23,black,'Flap')
    for i in range(4):
        t=(i+.5)*pi/2
        rod('Leg',xyz(t,4.15,7.55),xyz(t,8,.25),.29,silver)
        rod('Foot',xyz(t,8,0),xyz(t,8,.32),1,dark,24)
    for i in range(5):
        ob=lathe('Bell',[(1.15,1.03),(3.7,.4)],dark)
        if i:ob.location=xyz(i*pi/2,2.12,0)
else:
    exec(compile((Path(__file__).parent/'detail.py').read_text(),'detail.py','exec'))
bpy.context.view_layer.update()
studio=bpy.data.collections.new('02  |  Lighting and cameras')
scene.collection.children.link(studio)
def point(o,loc,focal):
    o.location=loc
    o.rotation_euler=(Vector(focal)-o.location).to_track_quat('-Z','Y').to_euler()
def cam(name,loc,target,lens):
    d=bpy.data.cameras.new(name); d.lens=lens; d.clip_end=10000
    c=bpy.data.objects.new(name,d);studio.objects.link(c);point(c,loc,target);return c
def light(name,kind,loc,power,color,size,focal=(0,0,21)):
    d=bpy.data.lights.new(name,kind)
    d.energy=power;d.color=color
    if kind=='AREA':
        d.shape='RECTANGLE';d.size=size[0];d.size_y=size[1]
    else:d.angle=rad(.58)
    o=bpy.data.objects.new(name,d);studio.objects.link(o);point(o,loc,focal)
world=bpy.data.worlds.new('Low lunar bounce');world.use_nodes=True
world.node_tree.nodes.get('Background').inputs[0].default_value=(.14,.17,.21,1)
world.node_tree.nodes.get('Background').inputs[1].default_value=.38
scene.world=world
light('Sun','SUN',(-85,-33,50),5.6,(1,.95,.87),None,(0,0,0))
light('Reflection left','AREA',(-22,-33,26),38000,(.93,.96,1),(14,54))
light('Reflection right','AREA',(29,-13,33),33000,(.71,.82,1),(6,50))
light('Pale rim','AREA',(11,29,45),68000,(.92,.96,1),(20,36))
light('Bounce','AREA',(8,-10,-12),10100,(.8,.82,.85),(40,27))
scene.camera=cam('Keel',(26,-78,19),(0,0,20.9),61)
cam('Engine detail',(11,-18,-6),(0,0,4.2),40)
cam('Flight deck',(10,-21,30.5),(0,0,33),54)
cam('Aft elevation',(-40,56,12),(0,0,21),51)
cam('Lander',(28,-55,13),(0,0,19.9),42)
deck=simple('Shot deck',(.085,.092,.1),.74)
newmesh('Contact plane',[(-180,-180,-.005),(180,-180,-.005),(180,180,-.005),(-180,180,-.005)],[(0,1,2,3)],[deck],collection=studio)
scene.render.engine='CYCLES'
scene.cycles.samples=12 if opt.preview else 128
scene.cycles.use_denoising=True;scene.cycles.max_bounces=6
scene.view_settings.view_transform='AgX'
scene.view_settings.look='AgX - Medium High Contrast'
scene.render.resolution_x=630;scene.render.resolution_y=840;scene.render.resolution_percentage=100
scene.render.image_settings.file_format='PNG'
scene.render.film_transparent=True
scene.render.filepath=str(out/'study.png')
scene.render.image_settings.color_mode='RGBA'
if not opt.rough:
    bpy.ops.object.select_all(action='DESELECT')
    for obj in ship.all_objects:obj.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(out/'lander.glb'),export_format='GLB',use_selection=True,export_apply=True,export_texcoords=True,export_yup=True,export_animations=False,export_cameras=False,export_lights=False)
    bpy.ops.wm.save_as_mainfile(filepath=str(out/'LB-07.blend'),compress=True)
if opt.preview:bpy.ops.render.render(write_still=True)
