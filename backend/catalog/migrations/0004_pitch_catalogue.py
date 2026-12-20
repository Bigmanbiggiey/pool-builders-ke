"""The material studio's pitch catalogue (PLAN-3D.md, phase J): 27 options and 6 looks.

Our product vision for the pitch, not claims about SPBK's stock: names and one-liners describe how
each option looks. SPBK renames, hides or adds options in Studio. No prices."""

from django.db import migrations

# layer, key, name, line, colour, water, pattern
OPTIONS = [
    ("finish", "white-plaster", "Classic white plaster", "Bright and timeless.", "#EEF4F3", "#3CC8E6", "plaster"),
    ("finish", "ocean-quartz", "Ocean quartz", "Blue quartz that sparkles.", "#3B82C4", "#1E9ED6", "quartz"),
    ("finish", "grey-quartz", "Grey quartz", "Soft, calm grey.", "#8FA3A8", "#2A9BAE", "quartz"),
    ("finish", "midnight-pebble", "Midnight pebble", "Dark river pebble, dramatic.", "#1B252B", "#0E5674", "pebble"),
    ("finish", "sand-pebble", "Sand pebble", "Warm sandy pebble.", "#CDBB96", "#45C0BC", "pebble"),
    ("finish", "aqua-mosaic", "Aqua glass mosaic", "Small glass tiles that glitter.", "#4CC9E0", "#22BCD8", "mosaic"),
    ("finish", "porcelain", "Full porcelain tile", "Large, clean tiles.", "#E9EEF0", "#33B3DC", "tile"),
    ("waterline", "none", "No band", "Finish runs to the top.", "#E6ECEE", "", "none"),
    ("waterline", "blue-mosaic", "Blue glass mosaic", "The classic blue band.", "#2E6FD1", "", "mosaic"),
    ("waterline", "turquoise-mosaic", "Turquoise mosaic", "Bright, beach-hotel feel.", "#27C1D2", "", "mosaic"),
    ("waterline", "stone-look", "Stone-look porcelain", "A natural stone look.", "#B5AA97", "", "tile"),
    ("waterline", "matte-black", "Matte black", "A sharp, modern line.", "#1F2428", "", "tile"),
    ("coping", "coral-stone", "Coral stone", "Pale stone, the coast classic.", "#EDE2CC", "", "stone"),
    ("coping", "granite", "Charcoal granite", "Dark and sleek.", "#3B4146", "", "quartz"),
    ("coping", "travertine", "Travertine-look porcelain", "Warm, honey-toned.", "#E3D3B5", "", "stone"),
    ("coping", "bullnose", "Bullnose concrete", "Rounded, simple, clean.", "#D6D4CE", "", "smooth"),
    ("coping", "timber-look", "Timber-look porcelain", "The look of wood, in tile.", "#A7794E", "", "plank"),
    ("decking", "coral-stone", "Coral stone", "Pale stone all round.", "#E8DBC0", "", "stone"),
    ("decking", "cabro", "Cabro paving", "Familiar paving, warm brown.", "#B7A189", "", "brick"),
    ("decking", "stamped", "Stamped concrete", "One smooth, patterned surface.", "#CBBFAE", "", "stone"),
    ("decking", "porcelain", "Porcelain tile", "Large pale tiles.", "#E6E2DA", "", "tile"),
    ("decking", "timber", "Timber / composite", "Warm planks, resort feel.", "#9E6C44", "", "plank"),
    ("decking", "lawn", "Lawn edge", "Grass up to the coping.", "#5F9C4B", "", "grass"),
    ("glow", "warm", "Warm white", "Golden, like candlelight.", "#FFD9A0", "", "light"),
    ("glow", "cool", "Cool white", "Clean white light.", "#EEF8FF", "", "light"),
    ("glow", "blue", "Ocean blue", "Glowing blue water.", "#7DBEFF", "", "light"),
    ("glow", "colour", "Colour-changing", "Shifts colour through the evening.", "#E38BFF", "", "light"),
]

# key, name, line, finish, waterline, coping, decking, glow, dusk
LOOKS = [
    ("diani", "Diani", "White sand, turquoise water.", "white-plaster", "turquoise-mosaic", "coral-stone", "coral-stone", "warm", False),
    ("lamu", "Lamu", "Coral stone and lagoon water.", "sand-pebble", "blue-mosaic", "coral-stone", "coral-stone", "warm", False),
    ("naivasha", "Naivasha Dusk", "Dark, still water at evening.", "midnight-pebble", "matte-black", "granite", "timber", "warm", True),
    ("karen", "Karen Garden", "Soft greys and lawn.", "grey-quartz", "stone-look", "travertine", "lawn", "cool", False),
    ("westlands", "Westlands Modern", "Crisp tiles, sharp black lines.", "porcelain", "matte-black", "granite", "porcelain", "cool", False),
    ("mara", "Mara Lodge", "Timber, stone and deep blue.", "ocean-quartz", "stone-look", "timber-look", "timber", "warm", False),
]


def load(apps, schema_editor):
    MaterialOption = apps.get_model("catalog", "MaterialOption")
    Look = apps.get_model("catalog", "Look")
    made = {}
    order: dict[str, int] = {}
    for layer, key, name, line, colour, water, pattern in OPTIONS:
        order[layer] = order.get(layer, 0) + 1
        made[(layer, key)] = MaterialOption.objects.create(
            layer=layer, key=key, name=name, line=line, colour=colour, water=water, pattern=pattern, order=order[layer])
    for i, (key, name, line, finish, waterline, coping, decking, glow, dusk) in enumerate(LOOKS, 1):
        Look.objects.create(
            key=key, name=name, line=line, dusk=dusk, order=i,
            finish=made[("finish", finish)], waterline=made[("waterline", waterline)], coping=made[("coping", coping)],
            decking=made[("decking", decking)], glow=made[("glow", glow)])


def unload(apps, schema_editor):
    apps.get_model("catalog", "Look").objects.all().delete()
    apps.get_model("catalog", "MaterialOption").objects.all().delete()


class Migration(migrations.Migration):
    dependencies = [("catalog", "0003_materials")]
    operations = [migrations.RunPython(load, unload)]
