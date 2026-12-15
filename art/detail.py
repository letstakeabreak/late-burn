"""Construction is carried out in Blender coordinates with Z up and -Y front."""
exec(compile((Path(__file__).parent/'skin.py').read_text(),'skin.py','exec'))
import bmesh
# Metal and insulator palette
chrome=simple('P06 polished fasteners',(.69,.72,.75),.17,1)
moly=simple('P07 nickel molybdenum',(.272,.229,.197),.355,1)
brass=simple('P08 heat discoloured alloy',(.54,.293,.095),.345,1)
copper=simple('P09 cooling circuits',(.44,.15,.056),.29,1)
carbon=simple('P10 nozzle liner',(.012,.013,.018),.86)
band=simple('P11 mill scale',(.238,.253,.272),.405,1)
edge=simple('P12 aluminium',(.61,.626,.656),.43,1)
white=simple('P13 chalk ceramic',(.68,.67,.616),.62)
rubber=simple('P14 nacelle gasket',(.009,.011,.013),.76)
glass=simple('P15 metallised glass',(.018,.065,.115),.089,1)
night=simple('P16 graphite stencil',(.003,.004,.006),.82)
tile=[simple('P17 shield %d'%i,(k*.82,k*.925,k),.69+.025*i) for i,k in enumerate([.026,.035,.042,.048])]
lamps=[]
for name,col in [('ice',(.56,.87,1)),('sodium',(1,.25,.024)),('cherry',(1,.018,.007))]:
    m=simple('Light '+name,col,.33)
    p=m.node_tree.nodes['Principled BSDF']
    p.inputs['Emission Color'].default_value=(*col,1)
    p.inputs['Emission Strength'].default_value=3
    lamps.append(m)

def bevel(o,width=.025,segments=2):
    mod=o.modifiers.new('Soft milled edges','BEVEL');mod.width=width;mod.segments=segments;mod.harden_normals=True
    mod.limit_method='ANGLE'
    return o
def ring(name,z,r,thick,height,mat,n=104):
    return lathe(name,[(z-height/2,r-thick),(z-height*.37,r),(z+height*.37,r),(z+height/2,r-thick)],mat,n)
def strip(name,z0,z1,angle,width,offset,m,n=24,shrink=0):
    v=[]
    for z,w in [(z0,width),(z1,width-shrink)]:
        for i in range(n+1):v.append(xyz(angle-w*.5+(w*i/n),radius(z)+offset,z))
    f=[(i,i+1,n+2+i,n+1+i) for i in range(n)]
    return newmesh(name,v,f,[m],smooth=True)
def wedge(a,center,d,w,h,mat,name,soft=.018):
    r,z=center
    verts=[xyz(a,r+i*d*.5,z+k*h*.5)+Vector((cos(a),sin(a),0))*j*w*.5 for k in (-1,1) for j in (-1,1) for i in (-1,1)]
    faces=[(0,2,3,1),(4,5,7,6),(0,1,5,4),(2,6,7,3),(1,3,7,5),(0,4,6,2)]
    o=newmesh(name,verts,faces,[mat])
    return bevel(o,soft) if soft else o
def pipe(name,points,r,m,n=8):
    points=list(map(Vector,points))
    u=(points[1]-points[0]).normalized().orthogonal().normalized()
    vtx=[]
    for j,p in enumerate(points):
        axis=(points[min(j+1,len(points)-1)]-points[max(j-1,0)]).normalized()
        side=axis.cross(u).normalized();u=side.cross(axis).normalized()
        vtx.extend([p+r*(u*cos(i*2*pi/n)+side*sin(i*2*pi/n)) for i in range(n)])
    return newmesh(name,vtx,[(j*n+i,j*n+(i+1)%n,(j+1)*n+(i+1)%n,(j+1)*n+i) for j in range(len(points)-1) for i in range(n)],[m],smooth=True)
def cylr(name,t,z,r1,r2,width,m,n=16):
    return rod(name,xyz(t,r1,z),xyz(t,r2,z),width,m,n)
def eccentric(name,origin,axis,offset,r,m,n=16):
    return rod(name,origin-axis*offset,origin+axis*offset,r,m,n)
def lathe_at(name,rows,m,n,where):
    o=lathe(name,rows,m,n)
    o.location=where
    return o
def groupmark():
    return set(ship.objects[:])
def bundle(old,name,pivot=None):
    # Objects sharing a finish become one primitive per finish, while articulation stays separate.
    items=[ob for ob in list(ship.objects) if ob not in old]
    for ob in items:ob['batch']=name
    if pivot is not None:
        for ob in items:ob['pivot']=list(pivot)

# Segmented hull with a rolled lip and circumference-to-height UVs.
n=128
rows=sorted(set([z for z,r in profile]+[2+i*1.64 for i in range(1,25)]+[28+i*.25 for i in range(56)]))
v=[];f=[];uv=[]
for j,z in enumerate(rows):
    for i in range(n+1):
        t=2*pi*(i/n-.5)
        v.append(xyz(t,radius(z)+.006*sin(t*8+z*.24),z))
        uv.append((i/n,(z-2)/40))
        if i<n and j<len(rows)-1:
            k=j*(n+1)+i;f.append((k,k+1,k+n+2,k+n+1))
newmesh('01 pressure hull',v,f,[hull],smooth=True,uv=uv)
for i in range(1,24):
    z=2+1.64*i
    ring('Weld %02d'%i,z,radius(z)+.023,.028,.045,band if i%4==0 else silver)
    if i in [2,7,12,16,18]:
        ring('Weld bead',z-.06,radius(z-.06)+.018,.025,.024,moly)
    a=rad(16+(i*17)%132)
    pipe('Longitudinal seam',[xyz(a,radius(s)+.009,s) for s in [z-1.61,z-.8,z-.018]],.013,band,5)
# Partial, curved ceramic faces. Every tile follows the nose profile.
# A small tangent-space bake rounds each tile lip. The face positions are
# curved around the hull while the UVs stay local to a single tile.
sy,sx=np.mgrid[-1:1:128j,-1:1:128j]
hd=np.maximum(np.abs(sx),np.abs(sx)*.5+np.abs(sy)*.8660254)
bead=np.clip((.86-hd)/.052,0,1)
grit=np.random.default_rng(701).standard_normal(sx.shape)*.038
dy,dx=np.gradient(bead*1.9+grit)
field=np.stack([-dx,dy,np.ones_like(dx)],axis=2)
field/=np.linalg.norm(field,axis=2)[:,:,None]
ceramic=image_map('Ceramic-normal',field*.5+.5)
for m in tile:
    nt=m.node_tree
    bm=nt.nodes.new('ShaderNodeTexImage');bm.image=ceramic;bm.location=(-670,-260)
    no=nt.nodes.new('ShaderNodeNormalMap');no.location=(-350,-260)
    no.inputs['Strength'].default_value=.55
    nt.links.new(bm.outputs['Color'],no.inputs['Color'])
    nt.links.new(no.outputs['Normal'],nt.nodes['Principled BSDF'].inputs['Normal'])
v=[];f=[];which=[];tileuv=[]
size=.173
for j in range(151):
    z=2.35+j*size*1.5
    if z>41.66:break
    R=radius(z)
    pitch=sqrt(3)*size/R
    for i in range(int(2*pi/pitch)+2):
        a=-(i+(j%2)*.5)*pitch+rad(11 if z>36 else 0)
        edgeangle=rad(-17)+.10*sin(z*.14)+max(0,z-32)*.029- (.20 if 12.9<z<26 else 0)
        if a<rad(-180)-edgeangle or a>edgeangle:continue
        k=len(v)
        for l in range(6):
            b=pi/6+l*pi/3;tz=z+size*.967*sin(b);tt=a+size*.967*cos(b)/R
            v.append(xyz(tt,radius(tz)+.079,tz))
            tileuv.append((.5+.489*cos(b),.5+.489*sin(b)))
        f.append(tuple(range(k,k+6)))
        which.append(rng.choices([0,1,2,3],[10,63,24,3])[0])
newmesh('02 carbon hex shields',v,f,tile,which,uv=tileuv)
for z0,z1 in zip(rows,rows[1:]):
    if z0<2.2:continue
    mid=(z0+z1)/2
    boundary=rad(17)-.10*sin(mid*.14)-max(0,mid-32)*.029+(.20 if 12.9<mid<26 else 0)
    strip('Ceramic bed',z0,z1,-pi/2,pi-2*boundary,.065,carbon,72)
lathe('Nose cap',[(41.49,.657),(41.73,.481),(41.9,.314),(42.015,.124),(42.022,.001)],black)
# Structural bands, thermal break, and inspections on the polished side.
for z,h,r,m in [(2.32,.49,4.26,dark),(2.58,.13,4.25,edge),(2.7,.07,4.235,amber),(3.24,.12,4.239,band),(5.30,.22,4.25,band),(14.05,.17,4.236,band),(14.28,.07,4.244,edge),(25.78,.14,4.235,dark),(26.18,.56,4.248,amber),(26.56,.072,4.24,edge),(28.24,.13,4.197,silver)]:
    ring('Reinforced skirt',z,r,.09,h,m)
for i in range(44):
    t=i*pi/22
    if pi+rad(15)<t<2*pi-rad(15):continue
    wedge(t,(4.209,2.94),.114,.22,.31,dark,'Skirt vent',.015)
    for z in (2.8,3.075):wedge(t,(4.266,z),.026,.247,.027,edge,'Clamp',0)
    cylr('Latch bolt',t,2.52,4.19,4.29,.039,chrome,8)
for i in range(20):
    a=rad(-10)+i*.14
    for z in (5.3,14.05,25.78):cylr('Retainer',a,z,4.2,4.275,.039,chrome,8)
# Recessed panoramic bridge, six individually framed pressure windows.
def panel(a,z,rwidth,h,corner,offset,slant,material,name):
    coords=[(-rwidth/2+corner,-h/2),(rwidth/2-corner,-h/2),(rwidth/2,-h/2+corner),(rwidth/2-slant,h/2-corner),(rwidth/2-slant-corner,h/2),(-rwidth/2+slant+corner,h/2),(-rwidth/2+slant,h/2-corner),(-rwidth/2,-h/2+corner)]
    center=xyz(a,radius(z)+offset,z)
    points=[center]+[xyz(a+d/radius(z),radius(z+v)+offset,z+v) for d,v in coords]
    faces=[(0,i+1,1+(i+1)%8) for i in range(8)]
    return newmesh(name,points,faces,[material],smooth=True)
for i in range(6):
    a=rad(-8+i*16)
    z=32.36-.07*abs(i-2.5)
    for width,h,bump,m in [(1.09,1.70,.064,dark),(.984,1.574,.090,edge),(.918,1.49,.117,rubber),(.810,1.358,.148,glass)]:
        panel(a,z,width,h,.14,bump,.06,m,'Bridge port')
    for t in [-.081,.081]:
        cylr('Bridge keeper',a+t,z-.737,radius(z-.737)+.07,radius(z-.737)+.126,.028,chrome,8)
    panel(a,z-.565,.44,.047,.009,.166,0,lamps[0] if i%2 else silver,'Window trim')
for a in (rad(30),rad(146)):
    for d in (-.174,.174):
        t=a+d
        cylr('RCS housing',t,36.5,2.91,3.21,.28,dark,16)
        cylr('RCS rim',t,36.5,3.19,3.25,.219,edge,16)
        cylr('RCS bore',t,36.5,3.24,3.269,.167,rubber,16)
for t in [rad(0),rad(143)]:
    for width,h,bump,m in [(1.97,2.47,.045,dark),(1.83,2.34,.069,edge),(1.68,2.16,.095,moly),(1.61,2.07,.118,silver)]:
        panel(t,28.99,width,h,.31,bump,0,m,'Access hatch')
    cylr('Hatch rim',t,29.38,4.168,4.291,.37,dark,32)
    cylr('Hatch glass',t,29.38,4.287,4.32,.276,glass,32)
    for s in (-1,1):
        wedge(t+.174*s,(4.255,28.74),.137,.085,.35,chrome,'Dock lock')
        wedge(t+.138*s,(4.272,28.12),.1,.24,.06,amber,'Mark')
# Twin fluid raceways with stepped fairings and saddles.
for t in [rad(62),rad(126)]:
    for j in (-1,1):
        u=t+j*.043
        pipe('Riser',[xyz(u,r,z) for r,z in [(4.15,3.15),(4.49,3.64),(4.566,4.12),(4.566,24.2),(4.526,24.55),(4.09,25.2)]],.134 if j==1 else .106,band if j==1 else silver,16)
    for i in range(12):
        z=4+i*1.75
        wedge(t,(4.358,z),.37,.73,.125,dark,'Saddle')
        wedge(t,(4.71,z),.061,.723,.124,silver,'Strap')
        for h in (-.054,.054):cylr('Saddle bolt',t+h,z,4.68,4.787,.04,moly,8)
# Unbranded ship number, small registration lines and service marks.
def decal(text,t,z,size,r,m):
    d=bpy.data.curves.new('Mark '+text,type='FONT');d.body=text;d.align_x='CENTER';d.align_y='CENTER';d.size=size;d.extrude=.006;d.resolution_u=12
    o=bpy.data.objects.new('Mark '+text,d);ship.objects.link(o);d.materials.append(m)
    bpy.context.view_layer.objects.active=o;o.select_set(True);bpy.ops.object.convert(target='MESH');o.select_set(False)
    # Thin glyphs must bend onto the hull instead of disappearing into it.
    bm=bmesh.new();bm.from_mesh(o.data)
    bmesh.ops.triangulate(bm,faces=list(bm.faces))
    for _ in range(4):
        edges=[e for e in bm.edges if e.calc_length()>.31]
        if not edges:break
        bmesh.ops.subdivide_edges(bm,edges=edges,cuts=1,use_grid_fill=True)
    bm.to_mesh(o.data);bm.free()
    for vert in o.data.vertices:
        x,y,h=vert.co; vert.co=xyz(t+x/r,radius(z+y)+.053+h,z+y)
decal('07',rad(26),21.23,3.44,4.2,night)
decal('L A T E   B U R N',rad(26),19.36,.387,4.2,night)
strip('Registration',19.85,19.985,rad(26),.69,.045,amber,26)
for a in (rad(2),rad(51),rad(134)):
    for j in range(4):
        wedge(a,(4.228,15.05+j*.14),.027,.37 if not j else .65,.071,night,'Inspection mark',0)
    wedge(a,(4.245,16.2),.06,.48,.71,band,'Coupler')
    for z in (16.08,16.29):cylr('Service port',a,z,4.25,4.31,.089,carbon,12)
# Tapered four-plane silhouette. Gaps prevent moving flaps from
# intersecting the heat shield, with exposed actuator hardware at their roots.
for side in (-1,1):
    t=side*rad(93)
    tangent=Vector((cos(t),sin(t),0))
    for idx in range(2):
        aft=idx==0
        z0,z1=(3.58,13.83) if aft else (31.62,36.78)
        r0,r1=(4.37,4.37) if aft else (4.04,3.02)
        outline=([(4.41,3.82),(7.98,3.22),(8.35,3.65),(8.35,6.5),(8.17,7.12),(5.28,13.44),(4.41,13.68)] if aft else
                 [(4.14,31.74),(7.21,30.48),(7.43,30.88),(7.41,31.68),(4.14,36.33),(3.15,36.79)])
        for mat,width,ratio in [(black,.302,1),(band,.315,.954),(silver,.331,.91)]:
            rc=sum(r for r,z in outline)/len(outline);zc=sum(z for r,z in outline)/len(outline)
            pts=[(rc+(r-rc)*ratio,zc+(z-zc)*ratio) for r,z in outline]
            ob=wing(t,pts,width,mat,('Aft' if aft else 'Canard')+' skin')
            bevel(ob,.078 if ratio==1 else .022)
        # Inset ribs and edge strips on both sides.
        for s in (-1,1):
            def at(r,z,d=.34):return xyz(t,r,z)+s*tangent*d
            for j in range(6 if aft else 3):
                z=z0+(.98 if aft else .65)+j*(1.36 if aft else 1.11)
                rfrom=(4.63 if aft else 4.32-.2*(z-z0))
                rto=(min(7.94,7.89-(z-6.85)*.45) if aft else 6.4-.68*(z-32))
                if rto>rfrom:
                    rod('Hinge seam',at(rfrom,z),at(rto,z-.23),.022,band,6)
                    for k in range(4):
                        r=rfrom+(rto-rfrom)*k/4
                        rod('Bolt',at(r,z-.23*k/4,.315),at(r,z-.23*k/4,.358),.026,chrome,6)
            stripe=([(7.77,3.56),(8.062,3.82),(8.06,6.67),(7.77,7.11)] if aft else [(6.63,31.12),(7.07,31.01),(7.07,31.67),(6.63,32.27)])
            strip_obj=wing(t,stripe,.012,amber,'Tip identifier')
            strip_obj.location+=tangent*s*.341
        start,end=xyz(t,r0,z0),xyz(t,r1,z1)
        rod('Root shroud',start,end,.25,dark,16)
        for j in range(6):
            a=start.lerp(end,j/6+.007);b=start.lerp(end,(j+1)/6-.007)
            rod('Hinge',a,b,.28,band if j%2 else silver,16)
            rod('Hinge ring',a,a.lerp(b,.095),.315,brass if j%3==0 else dark,16)
        tip=xyz(t,8.3 if aft else 7.35,3.74 if aft else 31.26)
        eccentric('Navigation light',tip,Vector((0,0,1)),.12,.113,lamps[0 if side>0 else 2],12)
# Engine well and five individually jacketed expansion bells.
lathe('Skirt internal',[(2.1,4.05),(2.08,3.82),(3.69,3.79),(3.7,.001)],dark)
lathe('Thrust bulkhead',[(3.69,.001),(3.69,3.9)],black)
for i in range(16):
    t=i*pi/8
    rod('Thrust gusset',xyz(t,3.77,2.12),xyz(t,2.95,3.79),.086,band,8)
    rod('Tension strut',xyz(t,3.76,2.28),xyz(t+.31,3.7,3.61),.065,moly,8)
    wedge(t,(3.96,2.085),.32,.172,.156,silver,'Upper lug')
for i in range(5):
    pivot=xyz(i*pi/2,2.24 if i else 0,0)
    factor=1 if i else .94
    zoff=.20 if i else 0
    def lat(name,rows,mat,n=40):
        return lathe_at(name,[(z+zoff,r*factor) for z,r in rows],mat,n,pivot)
    shape=[(1.12,1.03),(1.26,1.015),(1.54,.95),(1.86,.845),(2.19,.687),(2.47,.484),(2.6,.405),(2.74,.39),(2.88,.47),(3.21,.51),(3.6,.48)]
    lat('Regenerative bell',shape,moly)
    lat('Graphite throat',[(z,r-.065) for z,r in reversed(shape)]+[(1.112,1.005),(1.115,1.03)],carbon)
    lat('Chamber',[(3.32,.01),(3.32,.51),(3.77,.51)],copper)
    lat('Throat liner',[(2.53,.386),(2.53,.07)],brass)
    for k,(z,r) in enumerate(shape[:-1]):
        dz=.069 if k%3==0 else .034
        lat('Cooling bands',[(z-dz/2,r+.018),(z+dz/2,r+.018),(z+dz*.64,r-.005)],chrome if k==0 else (copper if k%3 else band))
    for j in range(16):
        t=j*pi/8
        pipe('Cooling tube',[pivot+xyz(t,r*factor+.019,z+zoff) for z,r in shape[:8]],.013,brass if j%4==0 else band,5)
    for j in range(8):
        t=j*pi/4+.196
        rod('Pump clamp',pivot+xyz(t,.54,3.046+zoff),pivot+xyz(t,.64,3.046+zoff),.058,edge,6)
    for j in range(4):
        t=j*pi/2+.39
        pipe('Gimbal jack',[pivot+xyz(t,r,z+zoff) for r,z in [(.62,2.38),(.75,2.64),(.75,3.02),(1.13,3.66)]],.057,silver,8)
        rod('Actuator',pivot+xyz(t,.761,2.99+zoff),pivot+xyz(t,1.125,3.72+zoff),.094,dark,10)
        pipe('Feed line',[pivot+xyz(t+.36,r,z+zoff) for r,z in [(.44,2.85),(.62,2.95),(.66,3.07),(.66,3.51)]],.07,copper,10)
# Four yokes, dampers and parallel foot pads are separate articulated pieces.
# Local hinge positions are preserved in world-space when the glTF is baked.
for idx in range(4):
    a=(idx+.5)*pi/2
    tangent=Vector((cos(a),sin(a),0))
    radial=xyz(a,1,0)
    up=Vector((0,0,1))
    pivot=xyz(a,4.48,7.48)
    ankle=xyz(a,8,.52)
    second=xyz(a,4.42,4.32)
    for z,r,w,h,m in [(7.45,4.263,1.82,1.34,band),(7.45,4.467,1.39,.8,dark),(4.32,4.27,.92,.87,band),(4.32,4.45,.83,.44,dark)]:
        wedge(a,(r,z),.42,w,h,m,'Hardpoint',.082)
    eccentric('Trunnion',pivot,tangent,1.06,.27,dark,20)
    for s in (-1,1):
        eccentric('Pin cap',pivot+tangent*.96*s,tangent,.13,.198,chrome,12)
        eccentric('Pin lock',pivot+tangent*1.093*s,tangent,.025,.126,brass,6)
    old=groupmark()
    for s in (-1,1):
        start=pivot+tangent*.79*s
        end=ankle+tangent*.145*s
        for f0,f1,m,r in [(0,.955,silver,.166),(.039,.46,band,.191),(.096,.31,edge,.198),(.462,.49,chrome,.196),(.49,.59,amber,.187),(.92,1,dark,.215)]:
            rod('Trailing link',start.lerp(end,f0),start.lerp(end,f1),r,m,12)
        pipe('Hose',[start.lerp(end,p)+radial*o for p,o in [(0,.18),(.08,.272),(.43,.246),(.87,.21),(.94,.13)]],.034,rubber,6)
    for b in [.12,.44,.78]:
        pt=pivot.lerp(ankle,b);span=.79*(1-b)+.145*b
        eccentric('Spreader',pt,tangent,span,.092,dark,8)
    eccentric('Ankle',ankle,tangent,.46,.29,band,16)
    for side in [-1,1]:
        eccentric('Bush cap',ankle+tangent*.46*side,tangent,.049,.21,brass,20)
        eccentric('Hub hex nut',ankle+tangent*.53*side,tangent,.062,.13,chrome,6)
    bundle(old,'Yoke_%02d'%idx,pivot)
    old=groupmark()
    # The uncoupled foot can keep its sole parallel to the deck in the renderer.
    for iz,(z0,z1,r,m) in enumerate([(0,.125,1.04,carbon),(.123,.195,1.012,silver),(.196,.27,.87,band),(.275,.339,.53,dark),(.33,.51,.25,chrome)]):
        rod('Sole',xyz(a,8,z0),xyz(a,8,z1),r,m,28)
    for i in range(8):
        v=xyz(i*pi/4,.72,0)
        rod('Sole fastener',xyz(a,8,.25)+v,xyz(a,8,.308)+v,.063,moly,6)
    bundle(old,'Foot_%02d'%idx,ankle)
    old=groupmark()
    for b0,b1,r,m in [(0,.63,.22,band),(.02,.10,.235,brass),(.18,.54,.226,edge),(.54,.63,.237,dark),(.62,.86,.127,chrome),(.83,.956,.166,moly),(.94,1,.179,dark)]:
        rod('Ram',second.lerp(ankle,b0),second.lerp(ankle,b1),r,m,16)
    bundle(old,'Ram_%02d'%idx,second)

# Reduce draw calls and retain a separate joint origin for every actuator.
bpy.context.view_layer.update()
groups={}
for ob in list(ship.objects):
    groups.setdefault(ob.get('batch','Body'),[]).append(ob)
for group,items in groups.items():
    bpy.ops.object.select_all(action='DESELECT')
    for o in items:o.select_set(True)
    bpy.context.view_layer.objects.active=items[0]
    pivot=Vector(items[0].get('pivot',(0,0,0)))
    bpy.ops.object.convert(target='MESH')
    bpy.ops.object.join()
    combo=bpy.context.active_object
    combo.name=group
    combo.data.name=group+' | flight geometry'
    scene.cursor.location=pivot
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
    bpy.ops.object.transform_apply(location=False,rotation=True,scale=True)
    bpy.ops.object.material_slot_remove_unused()
scene.cursor.location=(0,0,0)
for obj in ship.all_objects:
    print('FLIGHT MESH',obj.name,len(obj.data.polygons),tuple(round(x,3) for x in obj.location))
