"""Bake homogenous-metal microstructure and roughness into glTF-ready maps."""
import numpy as np,struct,zlib
def image_map(name,a):
    # Bake 8-bit data directly so the normal map isn't color transformed.
    h,w=a.shape[:2]
    def chunk(kind,b):
        return struct.pack(">I",len(b))+kind+b+struct.pack(">I",zlib.crc32(kind+b))
    def bytes_for_rows():
        for row in np.clip(a*255+.5,0,255).astype('uint8'):
            yield b'\0'+row.tobytes()
    b=b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>2I5B',w,h,8,2,0,0,0))+chunk(b'IDAT',zlib.compress(b''.join(bytes_for_rows()),6))+chunk(b'IEND',b'')
    path=out/(name+'.png')
    path.write_bytes(b)
    im=bpy.data.images.load(str(path),check_existing=False)
    im.colorspace_settings.name='Non-Color'
    im.pack()
    return im
def field_texture(name,scale=1):
    w,h=1024,1536
    noise=np.random.default_rng(214)
    def lattice(cols,rows):
        src=noise.uniform(-1,1,(rows+1,cols+1));src[:,-1]=src[:,0]
        x=np.linspace(0,cols,w,endpoint=False);y=np.linspace(0,rows,h,endpoint=False)[:,None]
        i=x.astype(int);j=y.astype(int)
        xf=(x-i)**2*(3-2*(x-i));yf=(y-j)**2*(3-2*(y-j))
        line=src[:,i]*(1-xf)+src[:,i+1]*xf
        return (line[j[:,0]]*(1-yf)+line[j[:,0]+1]*yf).astype('float32')
    u=np.arange(w)/w; z=42-(np.arange(h)/h*40)[:,None]
    count=(z-2)/1.64; rings=np.floor(count); d=count-rings; join=np.minimum(d,1-d)
    fleck=lattice(182,280); flow=lattice(13,130);long=lattice(24,18); oil=lattice(46,77);grain=lattice(24,1180)
    faint=lattice(83,72)
    a=np.exp(-((join-.033)/.029)**2)
    seam=np.exp(-(join/.013)**2)
    lap=np.mod((u+.0625*rings+.019*np.sin(rings*2.91))*6,1)
    thread=np.exp(-((lap-.5)/.0037)**2)
    height=long*.24+flow*.035+grain*.0018+oil*.035+.11*seam-.085*a+faint*.027-.1*thread
    gy,gx=np.gradient(height)
    n=np.stack([-gx*3,-gy*2.1,np.ones_like(gx)],axis=2)
    n/=np.linalg.norm(n,axis=2)[:,:,None]
    n=image_map(name+'-normal',.5+n*.5)
    rough=.28+.05*long+.024*oil+.034*flow+.008*fleck+.021*grain+.075*a+.14*thread+.12*seam+.028*np.sin(rings*8.2)
    rough=np.clip(rough,.165,.56)
    arm=image_map(name+'-orm',np.stack([np.ones_like(rough),rough,np.ones_like(rough)],axis=-1))
    return n,arm
def wire_material(mat,n,arm):
    nt=mat.node_tree
    def node(key,x,y):
        o=nt.nodes.new('ShaderNode'+key);o.location=(x,y);return o
    p=nt.nodes.get('Principled BSDF')
    v=node('TexImage',-720,-30);v.image=arm; s=node('SeparateColor',-360,0)
    nt.links.new(v.outputs[0],s.inputs[0]);nt.links.new(s.outputs[1],p.inputs['Roughness']);nt.links.new(s.outputs[2],p.inputs['Metallic'])
    v=node('TexImage',-720,-410);v.image=n; s=node('NormalMap',-360,-390);s.inputs['Strength'].default_value=.77
    nt.links.new(v.outputs[0],s.inputs['Color']);nt.links.new(s.outputs[0],p.inputs['Normal'])
wire_material(hull,*field_texture('Inox'))
