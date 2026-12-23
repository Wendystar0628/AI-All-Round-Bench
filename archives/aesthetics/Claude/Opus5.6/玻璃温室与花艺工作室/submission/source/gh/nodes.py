"""Small expression layer over Blender node trees.

`T(tree)` wraps a node tree; `V` wraps an output socket and overloads arithmetic, so shader
maths can be written as ordinary expressions while still producing ordinary, editable nodes.
"""
import bpy

FLOAT, VEC, COL, SHADER = "f", "v", "c", "s"
_KIND = {"VALUE": FLOAT, "INT": FLOAT, "BOOLEAN": FLOAT, "VECTOR": VEC, "RGBA": COL, "SHADER": SHADER, "ROTATION": VEC}


class V:
    __slots__ = ("T", "s", "k")

    def __init__(self, T, sock, kind=None):
        self.T, self.s = T, sock
        self.k = kind or _KIND.get(sock.type, FLOAT)

    def _bin(self, op, o, rev=False):
        a, b = (o, self) if rev else (self, o)
        ka = a.k if isinstance(a, V) else (FLOAT if isinstance(a, (int, float)) else VEC)
        kb = b.k if isinstance(b, V) else (FLOAT if isinstance(b, (int, float)) else VEC)
        if ka == FLOAT and kb == FLOAT:
            return self.T.math(op, a, b)
        r = self.T.vmath(op, a, b)
        if COL in (ka, kb):
            r.k = COL
        return r

    def __add__(self, o): return self._bin("ADD", o)
    def __radd__(self, o): return self._bin("ADD", o, True)
    def __sub__(self, o): return self._bin("SUBTRACT", o)
    def __rsub__(self, o): return self._bin("SUBTRACT", o, True)
    def __mul__(self, o): return self._bin("MULTIPLY", o)
    def __rmul__(self, o): return self._bin("MULTIPLY", o, True)
    def __truediv__(self, o): return self._bin("DIVIDE", o)
    def __rtruediv__(self, o): return self._bin("DIVIDE", o, True)
    def __pow__(self, o): return self.T.math("POWER", self, o)
    def __neg__(self): return self * -1.0

    @property
    def x(self): return self.T.sep(self)[0]
    @property
    def y(self): return self.T.sep(self)[1]
    @property
    def z(self): return self.T.sep(self)[2]
    @property
    def r(self): return self.T.sepc(self)[0]
    @property
    def g(self): return self.T.sepc(self)[1]
    @property
    def b(self): return self.T.sepc(self)[2]


class T:
    """Node tree builder."""

    def __init__(self, tree, clear=True):
        self.t = tree
        if clear:
            tree.nodes.clear()
        self._sep, self._sepc, self._single = {}, {}, {}

    # -- plumbing --------------------------------------------------------
    def new(self, idname, label=None, **props):
        n = self.t.nodes.new(idname)
        for k, v in props.items():
            setattr(n, k, v)
        if label:
            n.label = label
        return n

    def set(self, sock, val):
        if val is None:
            return
        if isinstance(val, V):
            self.t.links.new(val.s, sock)
            return
        if sock.type in ("RGBA",):
            if isinstance(val, (int, float)):
                val = (val, val, val, 1.0)
            elif len(val) == 3:
                val = (*val, 1.0)
        elif sock.type in ("VECTOR",):
            if isinstance(val, (int, float)):
                val = (val, val, val)
            val = tuple(val)[: len(sock.default_value)]
        sock.default_value = val

    def out(self, node, key=0, kind=None):
        return V(self, node.outputs[key], kind)

    @staticmethod
    def sock(node, ident):
        for s in node.inputs:
            if s.identifier == ident:
                return s
        return node.inputs[ident]

    # -- constants / coordinates ----------------------------------------
    def value(self, v, label=None):
        n = self.new("ShaderNodeValue", label)
        n.outputs[0].default_value = v
        return self.out(n)

    def rgb(self, c, label=None):
        n = self.new("ShaderNodeRGB", label)
        n.outputs[0].default_value = (*c[:3], 1.0)
        return self.out(n)

    def _one(self, key, idname, out, **props):
        if key not in self._single:
            self._single[key] = self.new(idname, **props)
        return self.out(self._single[key], out)

    @property
    def uv(self): return self._one("tc", "ShaderNodeTexCoord", "UV")
    @property
    def obj(self): return self._one("tc", "ShaderNodeTexCoord", "Object")
    @property
    def gen(self): return self._one("tc", "ShaderNodeTexCoord", "Generated")
    @property
    def refl(self): return self._one("tc", "ShaderNodeTexCoord", "Reflection")
    @property
    def window(self): return self._one("tc", "ShaderNodeTexCoord", "Window")
    @property
    def pos(self): return self._one("geo", "ShaderNodeNewGeometry", "Position")
    @property
    def nrm(self): return self._one("geo", "ShaderNodeNewGeometry", "Normal")
    @property
    def gnrm(self): return self._one("geo", "ShaderNodeNewGeometry", "True Normal")
    @property
    def incoming(self): return self._one("geo", "ShaderNodeNewGeometry", "Incoming")
    @property
    def backface(self): return self._one("geo", "ShaderNodeNewGeometry", "Backfacing")
    @property
    def rnd(self): return self._one("oi", "ShaderNodeObjectInfo", "Random")
    @property
    def objloc(self): return self._one("oi", "ShaderNodeObjectInfo", "Location")
    @property
    def viewdist(self): return self._one("cd", "ShaderNodeCameraData", "View Distance")

    def uvmap(self, name):
        n = self.new("ShaderNodeUVMap")
        n.uv_map = name
        return self.out(n)

    def attr(self, name, out="Fac", kind="GEOMETRY"):
        k = ("attr", name, kind)
        if k not in self._single:
            n = self.new("ShaderNodeAttribute")
            n.attribute_name = name
            n.attribute_type = kind
            self._single[k] = n
        return self.out(self._single[k], out)

    # -- maths -----------------------------------------------------------
    def math(self, op, a, b=None, c=None, clamp=False):
        n = self.new("ShaderNodeMath", operation=op, use_clamp=clamp)
        for i, v in enumerate((a, b, c)):
            if v is not None:
                self.set(n.inputs[i], v)
        return self.out(n)

    def vmath(self, op, a, b=None, c=None, scale=None):
        n = self.new("ShaderNodeVectorMath", operation=op)
        for i, v in enumerate((a, b, c)):
            if v is not None:
                self.set(n.inputs[i], v)
        if scale is not None:
            self.set(n.inputs["Scale"], scale)
        return self.out(n, "Value" if op in ("DOT_PRODUCT", "LENGTH", "DISTANCE") else "Vector")

    def abs(self, a): return self.math("ABSOLUTE", a)
    def sin(self, a): return self.math("SINE", a)
    def cos(self, a): return self.math("COSINE", a)
    def frac(self, a): return self.math("FRACT", a)
    def floor(self, a): return self.math("FLOOR", a)
    def min(self, a, b): return self.math("MINIMUM", a, b)
    def max(self, a, b): return self.math("MAXIMUM", a, b)
    def sat(self, a): return self.math("ADD", a, 0.0, clamp=True)
    def exp(self, a): return self.math("EXPONENT", a)
    def dot(self, a, b): return self.vmath("DOT_PRODUCT", a, b)
    def length(self, a): return self.vmath("LENGTH", a)
    def norm(self, a): return self.vmath("NORMALIZE", a)
    def scale(self, a, s): return self.vmath("SCALE", a, scale=s)

    def sep(self, v):
        key = (v.s.node.name, v.s.identifier)
        if key not in self._sep:
            n = self.new("ShaderNodeSeparateXYZ")
            self.t.links.new(v.s, n.inputs[0])
            self._sep[key] = (self.out(n, 0), self.out(n, 1), self.out(n, 2))
        return self._sep[key]

    def sepc(self, v):
        key = (v.s.node.name, v.s.identifier)
        if key not in self._sepc:
            n = self.new("ShaderNodeSeparateColor")
            self.t.links.new(v.s, n.inputs[0])
            self._sepc[key] = (self.out(n, 0), self.out(n, 1), self.out(n, 2))
        return self._sepc[key]

    def xyz(self, x=0.0, y=0.0, z=0.0):
        n = self.new("ShaderNodeCombineXYZ")
        for i, v in enumerate((x, y, z)):
            self.set(n.inputs[i], v)
        return self.out(n)

    def rgbc(self, r=0.0, g=0.0, b=0.0):
        n = self.new("ShaderNodeCombineColor")
        for i, v in enumerate((r, g, b)):
            self.set(n.inputs[i], v)
        return self.out(n)

    def map(self, v, a, b, c=0.0, d=1.0, smooth=False, clamp=True):
        n = self.new("ShaderNodeMapRange", interpolation_type="SMOOTHSTEP" if smooth else "LINEAR", clamp=clamp)
        for i, x in enumerate((v, a, b, c, d)):
            self.set(n.inputs[i], x)
        return self.out(n, 0)

    def step(self, v, a, b):
        return self.map(v, a, b, smooth=True)

    def mix(self, f, a, b, mode="MIX", clamp=False):
        """Colour mix."""
        n = self.new("ShaderNodeMix", data_type="RGBA", blend_type=mode, clamp_result=clamp)
        self.set(self.sock(n, "Factor_Float"), f)
        self.set(self.sock(n, "A_Color"), a)
        self.set(self.sock(n, "B_Color"), b)
        return V(self, [s for s in n.outputs if s.identifier == "Result_Color"][0], COL)

    def lerp(self, f, a, b):
        n = self.new("ShaderNodeMix", data_type="FLOAT")
        self.set(self.sock(n, "Factor_Float"), f)
        self.set(self.sock(n, "A_Float"), a)
        self.set(self.sock(n, "B_Float"), b)
        return V(self, [s for s in n.outputs if s.identifier == "Result_Float"][0], FLOAT)

    def vlerp(self, f, a, b):
        n = self.new("ShaderNodeMix", data_type="VECTOR")
        self.set(self.sock(n, "Factor_Float"), f)
        self.set(self.sock(n, "A_Vector"), a)
        self.set(self.sock(n, "B_Vector"), b)
        return V(self, [s for s in n.outputs if s.identifier == "Result_Vector"][0], VEC)

    def ramp(self, f, stops, interp="LINEAR"):
        n = self.new("ShaderNodeValToRGB")
        cr = n.color_ramp
        cr.interpolation = interp
        while len(cr.elements) < len(stops):
            cr.elements.new(0.5)
        for e, (p, c) in zip(cr.elements, stops):
            e.position = p
            e.color = (c, c, c, 1) if isinstance(c, (int, float)) else (*c[:3], 1)
        self.set(n.inputs[0], f)
        return self.out(n, "Color")

    def hsv(self, c, h=0.5, s=1.0, v=1.0, fac=1.0):
        n = self.new("ShaderNodeHueSaturation")
        self.set(n.inputs["Hue"], h)
        self.set(n.inputs["Saturation"], s)
        self.set(n.inputs["Value"], v)
        self.set(n.inputs["Fac"] if "Fac" in n.inputs else n.inputs["Factor"], fac)
        self.set(n.inputs["Color"], c)
        return self.out(n, "Color")

    def mapping(self, v, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1)):
        n = self.new("ShaderNodeMapping")
        self.set(n.inputs["Vector"], v)
        self.set(n.inputs["Location"], loc)
        self.set(n.inputs["Rotation"], rot)
        self.set(n.inputs["Scale"], scale)
        return self.out(n)

    def rot2(self, v, ang, center=(0, 0, 0)):
        n = self.new("ShaderNodeVectorRotate", rotation_type="Z_AXIS")
        self.set(n.inputs["Vector"], v)
        self.set(n.inputs["Center"], center)
        self.set(n.inputs["Angle"], ang)
        return self.out(n)

    # -- textures ---------------------------------------------------------
    def noise(self, vec=None, scale=5.0, detail=2.0, rough=0.5, dist=0.0, w=None, dims=None, color=False):
        n = self.new("ShaderNodeTexNoise", noise_dimensions=dims or ("4D" if w is not None else "3D"))
        if vec is not None:
            self.set(n.inputs["Vector"], vec)
        if w is not None:
            self.set(n.inputs["W"], w)
        self.set(n.inputs["Scale"], scale)
        self.set(n.inputs["Detail"], detail)
        self.set(n.inputs["Roughness"], rough)
        self.set(n.inputs["Distortion"], dist)
        return self.out(n, 1 if color else 0)

    def voronoi(self, vec=None, scale=5.0, feature="F1", out="Distance", w=None, rand=1.0, smooth=None, metric="EUCLIDEAN", dims=None):
        n = self.new("ShaderNodeTexVoronoi", feature=feature, voronoi_dimensions=dims or ("4D" if w is not None else "3D"))
        if feature not in ("DISTANCE_TO_EDGE", "N_SPHERE_RADIUS"):
            n.distance = metric
        if vec is not None:
            self.set(n.inputs["Vector"], vec)
        if w is not None:
            self.set(n.inputs["W"], w)
        self.set(n.inputs["Scale"], scale)
        self.set(n.inputs["Randomness"], rand)
        if smooth is not None:
            self.set(n.inputs["Smoothness"], smooth)
        return self.out(n, out)

    def white(self, vec=None, w=None, color=False):
        dims = "4D" if (vec is not None and w is not None) else ("1D" if w is not None else "3D")
        n = self.new("ShaderNodeTexWhiteNoise", noise_dimensions=dims)
        if vec is not None:
            self.set(n.inputs["Vector"], vec)
        if w is not None:
            self.set(n.inputs["W"], w)
        return self.out(n, "Color" if color else "Value")

    def img(self, image, vec=None, box=None, interp="Linear", ext="REPEAT"):
        """Image texture; returns the colour output (use .r .g .b for packed masks)."""
        if isinstance(image, str):
            image = bpy.data.images[image]
        n = self.new("ShaderNodeTexImage", interpolation=interp, extension=ext)
        n.image = image
        if box is not None:
            n.projection = "BOX"
            n.projection_blend = box
        self.set(n.inputs["Vector"], vec)
        r = self.out(n, "Color")
        return r

    def alpha_of(self, colour):
        return self.out(colour.s.node, "Alpha")

    def bump(self, height, strength=0.3, dist=0.01, normal=None, invert=False):
        n = self.new("ShaderNodeBump", invert=invert)
        self.set(n.inputs["Strength"], strength)
        self.set(n.inputs["Distance"], dist)
        self.set(n.inputs["Height"], height)
        if normal is not None:
            self.set(n.inputs["Normal"], normal)
        return self.out(n)

    def nmap(self, col, strength=1.0, uv=None):
        n = self.new("ShaderNodeNormalMap")
        if uv:
            n.uv_map = uv
        self.set(n.inputs["Strength"], strength)
        self.set(n.inputs["Color"], col)
        return self.out(n)

    def fresnel(self, ior=1.45, normal=None):
        n = self.new("ShaderNodeFresnel")
        self.set(n.inputs["IOR"], ior)
        self.set(n.inputs["Normal"], normal)
        return self.out(n)

    def facing(self, blend=0.5, normal=None):
        n = self.new("ShaderNodeLayerWeight")
        self.set(n.inputs["Blend"], blend)
        self.set(n.inputs["Normal"], normal)
        return self.out(n, "Facing")

    def ao(self, dist=0.1, samples=8, inside=False, only_local=False, normal=None):
        n = self.new("ShaderNodeAmbientOcclusion", samples=samples, inside=inside, only_local=only_local)
        self.set(n.inputs["Distance"], dist)
        self.set(n.inputs["Normal"], normal)
        return self.out(n, "AO")

    def blackbody(self, k):
        n = self.new("ShaderNodeBlackbody")
        self.set(n.inputs[0], k)
        return self.out(n)

    def lightpath(self, out):
        return self._one("lp", "ShaderNodeLightPath", out)

    def group(self, ng, **inputs):
        n = self.new("ShaderNodeGroup")
        n.node_tree = ng
        for k, v in inputs.items():
            self.set(n.inputs[k.replace("_", " ")], v)
        n.label = ng.name
        return n

    # -- closures ---------------------------------------------------------
    def principled(self, color=(0.8, 0.8, 0.8), rough=0.5, metal=0.0, normal=None, spec=None, **kw):
        n = self.new("ShaderNodeBsdfPrincipled")
        self.set(n.inputs["Base Color"], color)
        self.set(n.inputs["Roughness"], rough)
        self.set(n.inputs["Metallic"], metal)
        self.set(n.inputs["Normal"], normal)
        if spec is not None:
            self.set(n.inputs["Specular IOR Level"], spec)
        names = dict(sheen="Sheen Weight", sheen_rough="Sheen Roughness", sheen_tint="Sheen Tint", coat="Coat Weight",
                     coat_rough="Coat Roughness", coat_tint="Coat Tint", sss="Subsurface Weight", sss_radius="Subsurface Radius",
                     sss_scale="Subsurface Scale", trans="Transmission Weight", ior="IOR", alpha="Alpha", emit="Emission Color",
                     emit_str="Emission Strength", aniso="Anisotropic", aniso_rot="Anisotropic Rotation", spec_tint="Specular Tint",
                     coat_normal="Coat Normal")
        for k, v in kw.items():
            self.set(n.inputs[names[k]], v)
        return self.out(n)

    def diffuse(self, color, rough=0.0, normal=None):
        n = self.new("ShaderNodeBsdfDiffuse")
        self.set(n.inputs["Color"], color)
        self.set(n.inputs["Roughness"], rough)
        self.set(n.inputs["Normal"], normal)
        return self.out(n)

    def translucent(self, color, normal=None):
        n = self.new("ShaderNodeBsdfTranslucent")
        self.set(n.inputs["Color"], color)
        self.set(n.inputs["Normal"], normal)
        return self.out(n)

    def glossy(self, color=(1, 1, 1), rough=0.05, normal=None):
        n = self.new("ShaderNodeBsdfAnisotropic")
        self.set(n.inputs["Color"], color)
        self.set(n.inputs["Roughness"], rough)
        self.set(n.inputs["Normal"], normal)
        return self.out(n)

    def refraction(self, color=(1, 1, 1), rough=0.0, ior=1.33, normal=None):
        n = self.new("ShaderNodeBsdfRefraction")
        self.set(n.inputs["Color"], color)
        self.set(n.inputs["Roughness"], rough)
        self.set(n.inputs["IOR"], ior)
        self.set(n.inputs["Normal"], normal)
        return self.out(n)

    def transparent(self, color=(1, 1, 1)):
        n = self.new("ShaderNodeBsdfTransparent")
        self.set(n.inputs["Color"], color)
        return self.out(n)

    def emission(self, color, strength=1.0):
        n = self.new("ShaderNodeEmission")
        self.set(n.inputs["Color"], color)
        self.set(n.inputs["Strength"], strength)
        return self.out(n)

    def mixs(self, f, a, b):
        n = self.new("ShaderNodeMixShader")
        self.set(n.inputs[0], f)
        self.t.links.new(a.s, n.inputs[1])
        self.t.links.new(b.s, n.inputs[2])
        return self.out(n)

    def adds(self, a, b):
        n = self.new("ShaderNodeAddShader")
        self.t.links.new(a.s, n.inputs[0])
        self.t.links.new(b.s, n.inputs[1])
        return self.out(n)

    def output(self, surface=None, volume=None, displacement=None, thickness=None, kind="ShaderNodeOutputMaterial"):
        n = self.new(kind)
        for key, v in (("Surface", surface), ("Volume", volume), ("Displacement", displacement), ("Thickness", thickness)):
            if v is not None and key in n.inputs:
                self.set(n.inputs[key], v)
        return n

    # -- tidy --------------------------------------------------------------
    def layout(self, dx=210, dy=36):
        """Arrange nodes in columns by distance from the output so the tree is readable in the editor."""
        nodes = list(self.t.nodes)
        depth = {n: 0 for n in nodes}
        users = {}
        for l in self.t.links:
            users.setdefault(l.from_node, set()).add(l.to_node)
        order, seen = [], set()

        def visit(n):
            if n in seen:
                return
            seen.add(n)
            for u in users.get(n, ()):
                visit(u)
            order.append(n)

        for n in nodes:
            visit(n)
        for n in order:
            us = users.get(n, ())
            depth[n] = max((depth[u] + 1 for u in us), default=0)
        cols = {}
        for n in nodes:
            cols.setdefault(depth[n], []).append(n)
        for d, ns in cols.items():
            y = 0.0
            for n in ns:
                n.location = (-d * dx, -y)
                y += dy * (2 + len([s for s in n.inputs if not s.hide and not s.is_unavailable]))


def new_group(name, inputs=(), outputs=(), kind="ShaderNodeTree"):
    """inputs/outputs: (name, 'Float'|'Vector'|'Color'|'Shader', default)."""
    ng = bpy.data.node_groups.get(name)
    if ng:
        bpy.data.node_groups.remove(ng)
    ng = bpy.data.node_groups.new(name, kind)
    for nm, ty, *df in inputs:
        s = ng.interface.new_socket(nm, in_out="INPUT", socket_type="NodeSocket" + ty)
        if df and df[0] is not None:
            v = df[0]
            s.default_value = (*v, 1.0) if ty == "Color" and len(v) == 3 else v
    for nm, ty in outputs:
        ng.interface.new_socket(nm, in_out="OUTPUT", socket_type="NodeSocket" + ty)
    t = T(ng)
    gi = t.new("NodeGroupInput")
    go = t.new("NodeGroupOutput")
    ins = {s.name: V(t, s) for s in gi.outputs if s.name}
    return ng, t, ins, go
