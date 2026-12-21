import math
import os
import bpy
import bmesh
from mathutils import Vector

OUT_DIR = os.path.dirname(os.path.abspath(__file__))
os.makedirs(OUT_DIR, exist_ok=True)


PRESETS = {
    "tall": {
        "name": "PlasticStool_Tall",
        "z_levels":    [0.000, 0.012, 0.020, 0.145, 0.395, 0.422, 0.436, 0.440],
        "half_widths": [0.183, 0.181, 0.172, 0.158, 0.132, 0.128, 0.122, 0.114],
        "radii":       [0.036, 0.035, 0.032, 0.032, 0.030, 0.028, 0.024, 0.020],
        "thickness":   0.014,
        "win_z":       (0.148, 0.382),
        "win_hw":      (0.098, 0.078),
        "win_r":       (0.028, 0.030),
        "leg_z":       (-0.04, 0.088),
        "leg_hw":      (0.114, 0.106),
        "leg_r":       (0.010, 0.028),
        "hole_r":      0.016,
        "dish_r":      0.095,
        "bevel_w":     0.0028,
    },
    "chubby": {
        "name": "PlasticStool_Chubby",
        # Square-ish chunky desktop-pet silhouette (~0.38m wide x 0.335m tall)
        "z_levels":    [0.000, 0.014, 0.024, 0.115, 0.285, 0.314, 0.330, 0.335],
        "half_widths": [0.194, 0.191, 0.180, 0.170, 0.154, 0.148, 0.140, 0.130],
        "radii":       [0.046, 0.044, 0.042, 0.042, 0.040, 0.036, 0.030, 0.024],
        "thickness":   0.017,
        "win_z":       (0.118, 0.275),
        "win_hw":      (0.098, 0.086),
        "win_r":       (0.032, 0.034),
        "leg_z":       (-0.04, 0.068),
        "leg_hw":      (0.112, 0.104),
        "leg_r":       (0.012, 0.028),
        "hole_r":      0.019,
        "dish_r":      0.110,
        "bevel_w":     0.0034,
    },
}


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def create_rounded_rect_loop(hx, hy, radius, z, corner_segs=8):
    r = min(radius, hx * 0.9, hy * 0.9)
    corners = [
        (hx - r, hy - r, 0.0, math.pi * 0.5),
        (-hx + r, hy - r, math.pi * 0.5, math.pi),
        (-hx + r, -hy + r, math.pi, math.pi * 1.5),
        (hx - r, -hy + r, math.pi * 1.5, math.pi * 2.0),
    ]
    pts = []
    for cx, cy, a0, a1 in corners:
        for i in range(corner_segs + 1):
            t = i / corner_segs
            a = a0 + (a1 - a0) * t
            pts.append(Vector((cx + r * math.cos(a), cy + r * math.sin(a), z)))
    return pts


def make_frustum_mesh(name, z_levels, half_widths, radii, corner_segs=8, cap_top=True, cap_bottom=False):
    bm = bmesh.new()
    rings = []
    for z, hw, r in zip(z_levels, half_widths, radii):
        pts = create_rounded_rect_loop(hw, hw, r, z, corner_segs=corner_segs)
        ring = [bm.verts.new(p) for p in pts]
        rings.append(ring)

    n = len(rings[0])
    for i in range(len(rings) - 1):
        r0 = rings[i]
        r1 = rings[i + 1]
        for j in range(n):
            j2 = (j + 1) % n
            bm.faces.new((r0[j], r0[j2], r1[j2], r1[j]))

    if cap_bottom:
        bm.faces.new(list(reversed(rings[0])))
    if cap_top:
        bm.faces.new(rings[-1])

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def make_tapered_arch_cutter(name, axis, z0, z1, hw0, hw1, depth, r_bot, r_top, corner_segs=8):
    bm = bmesh.new()

    def rounded_xz_loop(x_pos):
        rb = min(r_bot, hw0 * 0.9, (z1 - z0) * 0.45)
        rt = min(r_top, hw1 * 0.9, (z1 - z0) * 0.45)
        corners = [
            (hw0 - rb, z0 + rb, -math.pi * 0.5, 0.0, rb),
            (hw1 - rt, z1 - rt, 0.0, math.pi * 0.5, rt),
            (-hw1 + rt, z1 - rt, math.pi * 0.5, math.pi, rt),
            (-hw0 + rb, z0 + rb, math.pi, math.pi * 1.5, rb),
        ]
        pts = []
        for cu, cz, a0, a1, r in corners:
            for i in range(corner_segs + 1):
                t = i / corner_segs
                a = a0 + (a1 - a0) * t
                u = cu + r * math.cos(a)
                z = cz + r * math.sin(a)
                if axis == 'X':
                    pts.append(Vector((x_pos, u, z)))
                else:
                    pts.append(Vector((u, x_pos, z)))
        return pts

    ring0 = [bm.verts.new(p) for p in rounded_xz_loop(-depth)]
    ring1 = [bm.verts.new(p) for p in rounded_xz_loop(depth)]
    n = len(ring0)
    for j in range(n):
        j2 = (j + 1) % n
        bm.faces.new((ring0[j], ring0[j2], ring1[j2], ring1[j]))
    bm.faces.new(list(reversed(ring0)))
    bm.faces.new(ring1)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def apply_boolean(target, cutter, operation='DIFFERENCE', solver='EXACT'):
    mod = target.modifiers.new(name=f"Bool_{cutter.name}", type='BOOLEAN')
    mod.operation = operation
    mod.solver = solver
    mod.object = cutter
    bpy.context.view_layer.objects.active = target
    bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.data.objects.remove(cutter, do_unlink=True)


def build_stool(cfg):
    top_z = cfg["z_levels"][-1]
    stool = make_frustum_mesh(
        cfg["name"],
        cfg["z_levels"],
        cfg["half_widths"],
        cfg["radii"],
        corner_segs=8,
        cap_top=True,
        cap_bottom=False,
    )

    solid = stool.modifiers.new(name="Solidify", type='SOLIDIFY')
    solid.thickness = cfg["thickness"]
    solid.offset = -1.0
    solid.use_even_offset = True
    bpy.context.view_layer.objects.active = stool
    bpy.ops.object.modifier_apply(modifier=solid.name)

    for axis in ('X', 'Y'):
        c = make_tapered_arch_cutter(
            f"CutWin{axis}", axis,
            z0=cfg["win_z"][0], z1=cfg["win_z"][1],
            hw0=cfg["win_hw"][0], hw1=cfg["win_hw"][1],
            depth=0.35,
            r_bot=cfg["win_r"][0], r_top=cfg["win_r"][1],
        )
        apply_boolean(stool, c)

    for axis in ('X', 'Y'):
        c = make_tapered_arch_cutter(
            f"CutLeg{axis}", axis,
            z0=cfg["leg_z"][0], z1=cfg["leg_z"][1],
            hw0=cfg["leg_hw"][0], hw1=cfg["leg_hw"][1],
            depth=0.35,
            r_bot=cfg["leg_r"][0], r_top=cfg["leg_r"][1],
        )
        apply_boolean(stool, c)

    # Finger hole
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=32,
        radius=cfg["hole_r"],
        depth=0.10,
        location=(0.0, 0.0, top_z - 0.008),
    )
    hole = bpy.context.active_object
    hole.name = "FingerHole"
    apply_boolean(stool, hole)

    # Subtle recessed top seat dish
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=48,
        radius=cfg["dish_r"],
        depth=0.008,
        location=(0.0, 0.0, top_z + 0.0025),
    )
    dish = bpy.context.active_object
    dish.name = "SeatDish"
    apply_boolean(stool, dish)

    # Ground at z = 0
    bbox = [stool.matrix_world @ Vector(c) for c in stool.bound_box]
    min_z = min(v.z for v in bbox)
    stool.location.z -= min_z
    bpy.context.view_layer.objects.active = stool
    bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)

    bm = bmesh.new()
    bm.from_mesh(stool.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(stool.data)
    bm.free()

    bev = stool.modifiers.new(name="Bevel", type='BEVEL')
    bev.width = cfg["bevel_w"]
    bev.segments = 2
    bev.limit_method = 'ANGLE'
    bev.angle_limit = math.radians(32.0)
    bpy.context.view_layer.objects.active = stool
    bpy.ops.object.modifier_apply(modifier=bev.name)

    for poly in stool.data.polygons:
        poly.use_smooth = True

    return stool


def make_clay_material():
    mat = bpy.data.materials.new(name="ClayGray")
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Roughness"].default_value = 0.62
    bsdf.inputs["Specular IOR Level"].default_value = 0.42

    ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
    ao.samples = 16
    ao.inputs["Distance"].default_value = 0.14
    ao.inputs["Color"].default_value = (0.64, 0.65, 0.68, 1.0)

    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = 'RGBA'
    mix.blend_type = 'MULTIPLY'
    mix.inputs["Factor"].default_value = 0.38
    mix.inputs["A"].default_value = (0.62, 0.63, 0.66, 1.0)

    nt.links.new(ao.outputs["Color"], mix.inputs["B"])
    nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
    return mat


def make_ground_material():
    mat = bpy.data.materials.new(name="StudioGround")
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (0.14, 0.145, 0.16, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.88
    return mat


def setup_studio(res_x=1024, res_y=1024):
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 56
    scene.cycles.use_denoising = True
    scene.render.resolution_x = res_x
    scene.render.resolution_y = res_y
    scene.render.image_settings.file_format = 'PNG'
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'

    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    bg = world.node_tree.nodes.get("Background")
    bg.inputs["Color"].default_value = (0.09, 0.095, 0.11, 1.0)
    bg.inputs["Strength"].default_value = 0.7

    bpy.ops.mesh.primitive_plane_add(size=10.0, location=(0.0, 0.0, 0.0))
    ground = bpy.context.active_object
    ground.name = "Ground"
    ground.data.materials.append(make_ground_material())

    def add_area_light(name, loc, target, energy, size, color=(1, 1, 1)):
        data = bpy.data.lights.new(name=name, type='AREA')
        data.energy = energy
        data.size = size
        data.color = color
        obj = bpy.data.objects.new(name, data)
        bpy.context.collection.objects.link(obj)
        obj.location = loc
        direction = Vector(target) - Vector(loc)
        obj.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()

    add_area_light("KeyLight", (1.4, -1.5, 1.6), (0, 0, 0.20), 95.0, 1.1, (1.0, 0.97, 0.93))
    add_area_light("FillLight", (-1.5, -0.8, 1.0), (0, 0, 0.20), 34.0, 1.4, (0.88, 0.93, 1.0))
    add_area_light("RimLight", (-0.3, 1.6, 1.2), (0, 0, 0.22), 58.0, 0.9, (0.95, 0.97, 1.0))

    cam_data = bpy.data.cameras.new("Camera")
    cam_data.lens = 52
    cam = bpy.data.objects.new("Camera", cam_data)
    bpy.context.collection.objects.link(cam)
    scene.camera = cam
    return cam


def point_camera(cam, loc, target=(0.0, 0.0, 0.20)):
    cam.location = Vector(loc)
    direction = Vector(target) - cam.location
    cam.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()


def export_single_preset(key):
    clear_scene()
    stool = build_stool(PRESETS[key])
    clay = make_clay_material()
    stool.data.materials.append(clay)
    cam = setup_studio(1024, 1024)

    blend_path = os.path.join(OUT_DIR, f"plastic_stool_{key}_clay.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)

    bpy.ops.object.select_all(action='DESELECT')
    stool.select_set(True)
    bpy.context.view_layer.objects.active = stool
    glb_path = os.path.join(OUT_DIR, f"plastic_stool_{key}_clay.glb")
    bpy.ops.export_scene.gltf(
        filepath=glb_path,
        use_selection=True,
        export_format='GLB',
    )

    if key == "chubby":
        point_camera(cam, (0.78, -0.78, 0.50), (0.0, 0.0, 0.175))
        bpy.context.scene.render.filepath = os.path.join(OUT_DIR, "clay_chubby_34.png")
        bpy.ops.render.render(write_still=True)

    return blend_path, glb_path


def render_comparison():
    clear_scene()
    clay = make_clay_material()

    tall = build_stool(PRESETS["tall"])
    tall.data.materials.append(clay)
    tall.location = Vector((-0.26, 0.0, 0.0))
    tall.rotation_euler.z = math.radians(18.0)

    chubby = build_stool(PRESETS["chubby"])
    chubby.data.materials.append(clay)
    chubby.location = Vector((0.26, 0.0, 0.0))
    chubby.rotation_euler.z = math.radians(-18.0)

    cam = setup_studio(1280, 760)
    point_camera(cam, (0.0, -1.35, 0.58), (0.0, 0.0, 0.20))

    blend_both = os.path.join(OUT_DIR, "plastic_stool_both_clay.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend_both)

    out_png = os.path.join(OUT_DIR, "clay_compare_both.png")
    bpy.context.scene.render.filepath = out_png
    bpy.ops.render.render(write_still=True)
    return out_png


def main():
    export_single_preset("tall")
    export_single_preset("chubby")
    cmp_png = render_comparison()
    print("ALL_DONE:", cmp_png)


if __name__ == "__main__":
    main()
