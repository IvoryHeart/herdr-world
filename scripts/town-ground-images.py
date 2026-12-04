"""Bake exact fixed Town pixels into a deduplicated 8px tile atlas (Pillow)."""
import json
import math
from pathlib import Path
from PIL import Image

source = Path(".agents/town-ground-painters")
output = Path("web/src/world/town/art")
tile = 8
tiles = {}
images = {}
for name in ["wild", "sea", "quay"]:
    image = Image.open(source / f"{name}.png").convert("RGBA")
    indexes = []
    for y in range(0, image.height, tile):
        for x in range(0, image.width, tile):
            piece = image.crop((x, y, x + tile, y + tile))
            key = piece.tobytes()
            if key not in tiles:
                tiles[key] = (len(tiles), piece)
            indexes.append(tiles[key][0])
    images[name] = (image.width, image.height, indexes)
columns = math.ceil(math.sqrt(len(tiles)))
map_y = math.ceil(len(tiles) / columns) * tile
width = max(columns * tile, max(w // tile for w, _, _ in images.values()))
height = map_y + sum(h // tile for _, h, _ in images.values())
atlas = Image.new("RGBA", (width, height), (0, 0, 0, 255))
for index, piece in tiles.values():
    atlas.paste(piece, ((index % columns) * tile, (index // columns) * tile))
metadata = {"tile": tile, "columns": columns, "images": {}}
for name, (w, h, indexes) in images.items():
    metadata["images"][name] = {"width": w, "height": h, "mapY": map_y}
    for n, index in enumerate(indexes):
        atlas.putpixel((n % (w // tile), map_y + n // (w // tile)),
                       (index & 255, index >> 8, 0, 255))
    map_y += h // tile
output.mkdir(parents=True, exist_ok=True)
atlas.save(output / "ground.webp", lossless=True, method=6, quality=100)
(output / "ground.json").write_text(json.dumps(metadata, indent=2) + "\n")
