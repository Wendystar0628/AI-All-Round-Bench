"""Which object gets which material.  Defaults keep the white-box class; rules split a class where objects differ."""
import re
import bpy
from . import materials as M

R = {
    "MAT_Bark": [(r"Stem_(WallIvy|KentiaCane)", "MAT_Stem_Woody"), (r"Bark_Loose", "MAT_Bulb_Skin")],
    "MAT_Brick": [(r"Brick_DadoCore", "MAT_Mortar"), (r"Brick_DwarfWall", "MAT_Brick_Dwarf"), (r"Brick_GardenWall", "MAT_Brick_Garden"), (r"Brick_(GardenPier|PorchWing)", "MAT_Brick_Pattern")],
    "MAT_CastIron": [
        (r"Iron_Gate|Grate_|CastIron_(Fire|Flue|Hearth|RaisedStove|Stove|ToolCradle)|Wood_Wheelbarrow|Iron_(TrussBolt|TieStrap|DryingNail)|CastIron_WardTray|Iron_UmbrellaDrip", "MAT_CastIron_Black"),
        (r"Iron_Basket|CastIron_Orchid|Stem_OrchidClip|Iron_\w+Lantern\w*_Link|Iron_Umbrella", "MAT_Iron_Wire"),
        (r"CastIron_(Fork|Hoe|Rake|Spade|Tine|ToolFerrule|ToolTang|Shear)|Iron_WS_Shear", "MAT_Steel_Tool"),
        (r"Iron_(Dome|Hand|Porch|Street|Tea|Walk)Lantern", "MAT_CastIron_Green"),
        (r"CastIron_(Staging|Ward)|Iron_(Wardian|ParkBench|DoorJamb)", "MAT_CastIron_Sage")],
    "MAT_Ceramic_Glazed": [(r"Ceramic_WS_", "MAT_Ceramic_Mug")],
    "MAT_Copper": [(r"Copper_(LanternCap|CapSeam)", "MAT_Copper_Roof"), (r"Copper_(CurvedTrowel|HandTool|Can|Rose|Watering|Sconce)|Brazier_Copper|Grate_\w*HeatingPipe", "MAT_Copper_Bright")],
    "MAT_Dried_Flower": [(r"Leaf_Fallen", "MAT_Leaf_Fallen")],
    "MAT_Emitter_Candidate": [
        (r"Brazier_Fire|Stove_Fire", "MAT_Emitter_Embers"), (r"Lamp_(DomeLantern|HandLantern|PorchLantern|CabinetCandlestick)", "MAT_Emitter_Flame"), (r"Lamp_Pendant", "MAT_Emitter_Bulb"),
        (r"Lamp_DeskLamp", "MAT_Emitter_Bulb_Desk"), (r"Lamp_(Street|Tea|Walk)Lantern", "MAT_Emitter_Bulb_Street"), (r"Lamp_Sconce", "MAT_Emitter_Bulb_Sconce")],
    "MAT_Galvanized": [(r"Galvanized_WS_(FlowerKnife|Secateur|Shear)|Galvanized_Trowel", "MAT_Steel_Tool"), (r"Iron_(Downpipe|EavesGutter)", "MAT_CastIron")],
    "MAT_Glass_Pane": [(r"Glass_MirrorPlate", "MAT_Mirror"), (r"Glass_WardianCase", "MAT_Glass_Vessel"), (r"Glass_DoorPane", "MAT_Glass_Door"), (r"Glass_(Pane_|GardenTransom|SkylightPane)", "MAT_Glass_Pane_Studio")],
    "MAT_Glass_Vessel": [(r"Glass_Vessel_PropagationCloche", "MAT_Glass_Cloche")],
    "MAT_Gravel": [(r"Gravel_(DriveAggregate|WS_Jar)", "MAT_Gravel_Stone")],
    "MAT_Hedge": [(r"Hedge_BoxwoodLeaves", "MAT_Hedge_Leaf"), (r"Leaf_Conifer", "MAT_Leaf_Conifer")],
    "MAT_Lamp_Shade_Glass": [(r"Glass_Sconce", "MAT_Lamp_Opal")],
    "MAT_Lawn": [(r"Lawn_DistantRidge", "MAT_Lawn_Ridge")],
    "MAT_Leaf_Broad": [(r"Leaf_Deciduous", "MAT_Leaf_Tree"), (r"Leaf_(Lavender|RackHerb)", "MAT_Leaf_Lavender"), (r"Leaf_LilyPad", "MAT_Leaf_LilyPad"), (r"Leaf_Geranium", "MAT_Leaf_Geranium"),
                       (r"Leaf_Hosta", "MAT_Leaf_Hosta"), (r"Leaf_Hydrangea", "MAT_Leaf_Hydrangea"), (r"Leaf_Seedling", "MAT_Leaf_Seedling")],
    "MAT_Leaf_Ivy": [(r"Leaf_WallIvy", "MAT_Leaf_IvyWall")],
    "MAT_Leather": [(r"Leather_(OpenBook|Pocket|WS_FieldGuide)", "MAT_Book_Cover"), (r"Leather_GardeningGlove", "MAT_Leather_Glove")],
    "MAT_Linen": [(r"Linen_FoldedUmbrella", "MAT_Linen_Umbrella"), (r"Linen_HalfDrawnCurtain", "MAT_Linen_Curtain"), (r"Linen_(Rug|WornDoorRug)", "MAT_Rug"), (r"Linen_WS_LinenWovenStripe", "MAT_Linen_Stripe"),
                  (r"Linen_(Apron|GardenApron)", "MAT_Linen_Apron"), (r"Linen_(RibbonSpool|LooseTail)", "MAT_Ribbon"), (r"Linen_DeskLamp", "MAT_Lampshade")],
    "MAT_Paper": [(r"Paper_(OpenBook|PocketVolume|WS_FieldGuidePaper)", "MAT_Paper_Printed"), (r"Paper_(WS_Kraft|WS_Unfurled|HalfWrapped)", "MAT_Paper_Kraft"), (r"Paper_WS_Newspaper", "MAT_Newspaper"),
                  (r"Paper_\w*Etching_Fern", "MAT_Ink_Green"), (r"Paper_\w*Etching_(RayFloret|Bud_)", "MAT_Ink_Rose"), (r"Paper_\w*Etching_FlowerDisc", "MAT_Ink_Ochre"), (r"Paper_\w*Etching", "MAT_Ink_Green"),
                  (r"Paper_(SeedEnvelope|EnvelopeFlap)_0*1$", "MAT_Paper_Seed_A"), (r"Paper_(SeedEnvelope|EnvelopeFlap)_0*2$", "MAT_Paper_Seed_B"), (r"Paper_(SeedEnvelope|EnvelopeFlap)_0*3$", "MAT_Paper_Seed_C")],
    "MAT_Petal_Lily": [(r"Petal_LilyStamen", "MAT_Lily_Stamen")],
    "MAT_Petal_Orchid": [(r"Petal_OrchidBud", "MAT_Petal_OrchidBud")],
    "MAT_Petal_Rose": [(r"Stem_(VaseBouquet|TeaVase|Bucket4)", "MAT_Petal_Rose_Blush"), (r"Stem_(FloorBasket|Bucket2)", "MAT_Petal_Rose_Cream"), (r"Stem_(ShelfBasket|Bucket1)", "MAT_Petal_Rose_Burgundy")],
    "MAT_Plaster": [(r"Plaster_Joints", "MAT_Mortar")],
    "MAT_Porcelain": [(r"Porcelain_TeaPotReliefBand", "MAT_Porcelain_Blue")],
    "MAT_Soil": [(r"Floor_Joint", "MAT_Soil_Joint")],
    "MAT_Stem": [(r"Stem_(Boxwood|WS_CutTwig|IvyRunner|Hydrangea)", "MAT_Stem_Woody")],
    "MAT_Stone_Coping": [(r"Stone_Coping_\d+$", "MAT_Stone_Coping_Pond")],
    "MAT_Stone_Flag": [(r"Stone_Flag_Botanical", "MAT_Tile_Black")],
    "MAT_Stone_Rough": [(r"Stone_(PondLining|Island)", "MAT_Stone_Submerged")],
    "MAT_Tile": [(r"Tile_PorchDiamondBlack", "MAT_Tile_Black"), (r"Tile_PorchDiamondIvory", "MAT_Tile_Ivory"), (r"Tile_(PlainClay|RidgeCap)", "MAT_Tile_Roof")],
    "MAT_Twine": [(r"Twine_BroomRush", "MAT_Straw"), (r"Twine_\w*Wick", "MAT_Twine_Wick")],
    "MAT_Water": [(r"Water_FountainBasin", "MAT_Water_Basin"), (r"Water_Stream", "MAT_Water_Stream"), (r"Water_Splash", "MAT_Water_Splash"), (r"Water_TableVase", "MAT_Water_Vase")],
    "MAT_Wicker": [(r"Wicker_(GardenHat|HatBrim)", "MAT_Straw")],
    "MAT_Wood_Furniture": [
        (r"Wood_WS_(Bench|Joinery|Stool|Chopping)", "MAT_Wood_Bench"),
        (r"Wood_WS_(Cabinet|NorthShelf|Shelf)|Wood_(Cabinet|Drawer|Coat|SeedBox)|Wood_Furniture_Drawer|Wood_UmbrellaCrook", "MAT_Wood_Dark"),
        (r"Wood_Furniture_(Nursery|Propagation|SeedFlat|Staging|Trough|Ladder)|Wood_(BootBench|Crate|Rack|Wheelbarrow|ToolBoard)|Iron_ParkBench", "MAT_Wood_Weathered"), (r"Wood_SplitBillet", "MAT_Firewood")],
    "MAT_Wood_Structure": [
        (r"Wood_(DoorRail|DoorStile|FieldedPanel|GlazingBar|GlazingStile|RaisedPanel)_|Wood_(Fanlight|Passage|TransomBar)|Wood_Structure_(Door|RaisedDoor)", "MAT_Wood_Door"),
        (r"Wood_(GardenDoor|Structure_(Muntin|Sash|Window))|Wood_Skylight", "MAT_Wood_Painted"),
        (r"Wood_(Bucket|Rack|Wheelbarrow)|Wood_Structure_(Ladder|ToolRack)|Stem_OrchidStake", "MAT_Wood_Weathered")],
}

AMBER, AQUA = "MAT_Glass_Colored_Candidate", "MAT_Glass_Colored_Aqua"
BOTTLES = ["MAT_Glass_Bottle_Aqua", "MAT_Glass_Bottle_Amber", "MAT_Glass_Bottle_Green", "MAT_Glass_Vessel", "MAT_Glass_Bottle_Cobalt"]


def coloured(name):
    """Coloured glazing plan: a ring of amber and aqua fans, a sprinkling in the dome, alternating door fanlights."""
    m = re.match(r"Glass_FanPane_B\d+_S(\d+)$", name)
    if m:
        return [AMBER, None, AQUA, AQUA, None, AMBER][(int(m[1]) - 1) % 6]
    m = re.match(r"Glass_DomePane_R(\d+)_S(\d+)$", name)
    if m and int(m[1]) == 2:
        return {0: AMBER, 3: AQUA}.get(int(m[2]) % 6)
    if m and int(m[1]) == 8:                      # a jewelled crown under the lantern
        return {0: AMBER, 2: AQUA}.get(int(m[2]) % 4)
    m = re.match(r"Glass_(PassageFan|Fanlight_Outer|Fanlight_Inner)\w*?_?(\d+)(?:_\d+)?$", name)
    if m:
        return AMBER if int(re.findall(r"\d+", name)[0]) % 2 == 0 else AQUA
    if re.match(r"Glass_FanBoss", name):
        return AMBER
    return None


def pick(name, cls):
    if cls == "MAT_Glass_Pane":
        c = coloured(name)
        if c:
            return c
    if cls == "MAT_Glass_Vessel":
        m = re.match(r"Glass_(Square)?CuttingBottle_(\d+)", name)
        if m:
            return BOTTLES[(int(m[2]) * 2 + (1 if m[1] else 0)) % 5]
    if cls == "MAT_Petal_Geranium":
        k = int(re.search(r"_(\d+)_", name)[1])
        return ["MAT_Petal_Geranium", "MAT_Petal_Geranium_Pink", "MAT_Petal_Geranium", "MAT_Petal_Geranium_Coral", "MAT_Petal_Geranium_Pink"][k % 5]
    for pat, new in R.get(cls, ()):
        if re.match(pat, name):
            return new
    return cls


def run():
    """Shared meshes keep data slots when every user agrees, otherwise the object overrides its slot."""
    users = {}
    for o in bpy.data.objects:
        if o.type == "MESH":
            users.setdefault(o.data, []).append(o)
    count = {}
    for me, obs in users.items():
        for i, m in enumerate(list(me.materials)):
            cls = m.name
            want = [pick(o.name, cls) for o in obs]
            common = max(set(want), key=want.count)
            me.materials[i] = M.build(common)
            for o, w in zip(obs, want):
                count[w] = count.get(w, 0) + 1
                if w != common:
                    o.material_slots[i].link = "OBJECT"
                    o.material_slots[i].material = M.build(w)
    return count
