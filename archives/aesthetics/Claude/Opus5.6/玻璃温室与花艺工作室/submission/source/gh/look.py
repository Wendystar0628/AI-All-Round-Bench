"""Colour management, compositor, depth of field and render settings."""
import bpy
from mathutils import Vector
from . import core
from .nodes import T, V, new_group


# ------------------------------------------------------------------ depth of field: focus targets and stops per camera
FOCUS = {
    "TOUR_Cam_01": ((0.0, -8.2, 2.6), 5.6), "TOUR_Cam_02": ((0.0, 0.0, 1.3), 4.0), "TOUR_Cam_03": ((0.0, 0.0, 1.05), 2.2), "TOUR_Cam_04": ((0.0, 0.0, 2.2), 4.0),
    "TOUR_Cam_05": ((4.95, 0.9, 1.1), 2.4), "TOUR_Cam_06": ((0.0, 5.72, 0.88), 1.8), "TOUR_Cam_07": ((-4.57, 3.53, 1.00), 3.2), "TOUR_Cam_08": ((-10.6, 0.1, 1.15), 3.2),
    "TOUR_Cam_09": ((-10.9, 0.15, 1.05), 2.0), "TOUR_Cam_10": ((0.0, 0.0, 5.0), 5.6),
    "STILL_01": ((0.0, 0.0, 1.3), 4.0), "STILL_02": ((0.0, 3.2, 6.0), 4.0), "STILL_03": ((0.0, 0.0, 1.15), 2.0), "STILL_04": ((-4.57, 3.53, 1.00), 4.0),
    "STILL_05": ((-11.0, 0.2, 1.08), 2.2), "STILL_06": ((0.0, 0.0, 4.5), 5.6),
}


def cameras(col):
    for name, (p, stop) in FOCUS.items():
        cam = bpy.data.objects.get(name)
        if cam is None:
            raise RuntimeError("camera missing: " + name)
        e = bpy.data.objects.new("GH_Focus_" + name.replace("_Cam", ""), None)
        e.empty_display_size = 0.08
        e.location = p
        col.objects.link(e)
        d = cam.data.dof
        d.use_dof = True
        d.focus_object = e
        d.aperture_fstop = stop
        d.aperture_blades = 9
        d.aperture_ratio = 1.0


# ------------------------------------------------------------------ compositor
def _inp(n, name, kind=None, val=None):
    for s in n.inputs:
        if s.name == name and (kind is None or s.type == kind) and not s.is_unavailable:
            s.default_value = val
            return s
    raise KeyError(name)


def compositor():
    sc = bpy.context.scene
    ng = bpy.data.node_groups.new("GH Grade", "CompositorNodeTree")
    ng.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
    t = T(ng)
    L = ng.links.new
    rl = t.new("CompositorNodeRLayers")
    rl.scene = sc
    out = t.new("NodeGroupOutput")
    img = rl.outputs["Image"]

    # 1. bloom on lamps, flames and glints, plus a broad veil from the sun
    bl = t.new("CompositorNodeGlare", "Bloom: lamps, flames, glints")
    _inp(bl, "Type", val="Bloom"); _inp(bl, "Quality", val="High")
    _inp(bl, "Threshold", val=1.35); _inp(bl, "Smoothness", val=0.55); _inp(bl, "Clamp", val=True); _inp(bl, "Maximum", val=14.0)
    _inp(bl, "Strength", val=0.13); _inp(bl, "Size", val=0.42); _inp(bl, "Tint", val=(1.0, 0.86, 0.68, 1.0))
    L(img, bl.inputs["Image"])
    fg = t.new("CompositorNodeGlare", "Fog glow: wide warm veil")
    _inp(fg, "Type", val="Fog Glow"); _inp(fg, "Quality", val="Medium")
    _inp(fg, "Threshold", val=1.8); _inp(fg, "Smoothness", val=0.6); _inp(fg, "Clamp", val=True); _inp(fg, "Maximum", val=8.0)
    _inp(fg, "Strength", val=0.045); _inp(fg, "Size", val=0.62); _inp(fg, "Tint", val=(1.0, 0.78, 0.55, 1.0))
    L(bl.outputs["Image"], fg.inputs["Image"])

    # 2. grade: violet-blue in the shadows, gold in the highlights
    cb = t.new("CompositorNodeColorBalance", "Grade: cool shadows, golden lights")
    _inp(cb, "Type", val="Offset/Power/Slope (ASC-CDL)")
    _inp(cb, "Offset", "RGBA", (0.0010, 0.0014, 0.0046, 1.0))
    _inp(cb, "Slope", "RGBA", (1.045, 1.000, 0.945, 1.0))
    _inp(cb, "Power", "RGBA", (1.000, 1.004, 1.012, 1.0))
    L(fg.outputs["Image"], cb.inputs["Image"])
    hs = t.new("CompositorNodeHueSat", "Saturation")
    _inp(hs, "Saturation", val=1.05)
    L(cb.outputs["Image"], hs.inputs["Image"])
    col = V(t, hs.outputs["Image"])

    # 3. vignette
    ic = t.new("CompositorNodeImageCoordinates")
    L(img, ic.inputs["Image"])
    nrm, pix = V(t, ic.outputs["Normalized"]), V(t, ic.outputs["Pixel"])
    dx, dy = (nrm.x - 0.5) * 2.0, (nrm.y - 0.5) * 2.0
    r2 = (dx * dx + dy * dy * 0.80) / 1.80
    vig = 1.0 - t.map(r2, 0.16, 1.05, 0.0, 1.0, smooth=True) * 0.36

    # 4. film grain: faint, brightness-aware, re-seeded every frame
    st = t.new("CompositorNodeSceneTime")
    fr = V(t, st.outputs["Frame"])
    g = t.noise(t.xyz(pix.x * 0.62, pix.y * 0.62, fr * 17.31), 1.0, 0.0, 0.5)
    gr = 1.0 + (g - 0.5) * 0.050
    k = t.vmath("SCALE", col, scale=vig * gr)
    k.k = "c"
    L(k.s, out.inputs[0])
    t.layout(dx=230)
    sc.compositing_node_group = ng
    sc.render.use_compositing = True
    sc.render.use_sequencer = False
    sc.render.compositor_device = "GPU"
    sc.render.compositor_precision = "AUTO"
    return ng


# ------------------------------------------------------------------ colour management and engine
def settings():
    sc = bpy.context.scene
    r = sc.render
    r.engine = "BLENDER_EEVEE"
    r.resolution_x, r.resolution_y, r.resolution_percentage = 1920, 1080, 100
    r.film_transparent = False
    r.use_motion_blur = False
    r.image_settings.file_format = "PNG"
    r.image_settings.color_mode = "RGB"
    r.image_settings.color_depth = "8"
    r.image_settings.compression = 15
    r.use_persistent_data = True
    vs = sc.view_settings
    vs.view_transform = "AgX"
    vs.look = "AgX - Medium High Contrast"
    vs.exposure = 0.45
    vs.gamma = 1.0
    vs.use_white_balance = True
    vs.white_balance_temperature = 5700
    vs.white_balance_tint = 10
    e = sc.eevee
    e.taa_render_samples = 16
    e.taa_samples = 8
    e.shadow_pool_size = "1024"
    e.shadow_resolution_scale = 0.35
    e.shadow_ray_count = 2
    e.shadow_step_count = 6
    e.use_shadows = True
    e.light_threshold = 0.01
    e.use_raytracing = True
    e.ray_tracing_method = "SCREEN"
    o = e.ray_tracing_options
    o.resolution_scale = "2"
    o.trace_max_roughness = 0.45
    o.screen_trace_quality = 0.35
    o.screen_trace_thickness = 0.25
    o.use_denoise = o.denoise_spatial = o.denoise_temporal = o.denoise_bilateral = True
    e.use_fast_gi = True
    e.fast_gi_method = "GLOBAL_ILLUMINATION"
    e.fast_gi_resolution = "2"
    e.fast_gi_ray_count = 2
    e.fast_gi_step_count = 8
    e.fast_gi_distance = 4.0
    e.volumetric_tile_size = "4"
    e.volumetric_samples = 96
    e.volumetric_sample_distribution = 0.55
    e.volumetric_ray_depth = 8
    e.use_volumetric_shadows = True
    e.volumetric_shadow_samples = 24
    e.volumetric_light_clamp = 0.0
    e.use_volume_custom_range = False
    e.clamp_surface_direct = 0.0
    e.clamp_surface_indirect = 8.0
    e.clamp_volume_direct = 0.0
    e.gi_irradiance_pool_size = "64"
    e.gi_cubemap_resolution = "512"
    e.use_overscan = True
    e.overscan_size = 3.0
    sc.frame_current = 1


def build():
    c = bpy.data.collections.new("GH_Focus")
    bpy.context.scene.collection.children.link(c)
    c.hide_render = True
    cameras(c)
    compositor()
    settings()
