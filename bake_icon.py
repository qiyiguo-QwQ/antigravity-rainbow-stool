import math
import os
import bpy
from mathutils import Vector

OUT_DIR = os.path.dirname(os.path.abspath(__file__))
BLEND_IN = os.path.join(OUT_DIR, "plastic_stool_tall_clay.blend")
PNG_OUT = os.path.join(OUT_DIR, "rainbow_stool_icon.png")

bpy.ops.wm.open_mainfile(filepath=BLEND_IN)
scene = bpy.context.scene

# Remove ground plane so background is 100% transparent
for obj in list(bpy.data.objects):
    if obj.name == "Ground":
        bpy.data.objects.remove(obj, do_unlink=True)

stool = bpy.data.objects.get("PlasticStool_Tall")
if not stool:
    raise RuntimeError("PlasticStool_Tall not found in blend")

# Build vibrant vertical rainbow plastic shader matching Antigravity / meme stool
mat = bpy.data.materials.new("RainbowPlasticIcon")
nt = mat.node_tree
nt.nodes.clear()

out = nt.nodes.new("ShaderNodeOutputMaterial")
bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
bsdf.inputs["Roughness"].default_value = 0.36
bsdf.inputs["Specular IOR Level"].default_value = 0.55

texcoord = nt.nodes.new("ShaderNodeTexCoord")
sep = nt.nodes.new("ShaderNodeSeparateXYZ")
mapr = nt.nodes.new("ShaderNodeMapRange")
mapr.inputs["From Min"].default_value = 0.0
mapr.inputs["From Max"].default_value = 0.44
mapr.inputs["To Min"].default_value = 0.0
mapr.inputs["To Max"].default_value = 1.0

ramp = nt.nodes.new("ShaderNodeValToRGB")
ramp.color_ramp.interpolation = 'B_SPLINE'
elts = ramp.color_ramp.elements
# Bottom purple -> blue -> cyan -> green -> yellow -> orange -> top coral red
stops = [
    (0.00, (0.36, 0.16, 0.88, 1.0)),
    (0.18, (0.10, 0.42, 0.96, 1.0)),
    (0.36, (0.08, 0.78, 0.68, 1.0)),
    (0.55, (0.42, 0.86, 0.18, 1.0)),
    (0.73, (0.98, 0.82, 0.10, 1.0)),
    (0.87, (0.98, 0.40, 0.10, 1.0)),
    (1.00, (0.94, 0.14, 0.18, 1.0)),
]
elts[0].position, elts[0].color = stops[0]
elts[1].position, elts[1].color = stops[-1]
for pos, col in stops[1:-1]:
    e = elts.new(pos)
    e.color = col

nt.links.new(texcoord.outputs["Object"], sep.inputs["Vector"])
nt.links.new(sep.outputs["Z"], mapr.inputs["Value"])
nt.links.new(mapr.outputs["Result"], ramp.inputs["Fac"])
nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

stool.data.materials.clear()
stool.data.materials.append(mat)

# Transparent crisp icon render
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 48
scene.cycles.use_denoising = True
scene.render.resolution_x = 512
scene.render.resolution_y = 512
scene.render.film_transparent = True
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGBA'

# Tight framing for desktop icon visibility
cam = scene.camera
cam.data.lens = 50
cam.location = Vector((0.68, -0.68, 0.44))
direction = Vector((0.0, 0.0, 0.215)) - cam.location
cam.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()

scene.render.filepath = PNG_OUT
bpy.ops.render.render(write_still=True)
print("ICON_PNG_DONE:", PNG_OUT)
