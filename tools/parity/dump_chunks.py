"""Dump chunks the game generated into the JSON the chunk parity test reads.

Needs the third-party package hytale-region-parser (MIT, by TheMcSebi):

    python -m venv venv
    venv/Scripts/python -m pip install hytale-region-parser

Usage:

    python -I dump_chunks.py <world dir> <out dir> [max chunks] [--full-check]

<world dir> is a world folder inside a save, the one that holds config.json and
chunks/, for example  %APPDATA%/Hytale/UserData/Saves/<Save>/universe/worlds/default.
Work on a copy of a save you care about; this script only reads.

Writes <out dir>/seed.txt and <out dir>/chunks/<x>.<z>.json. Each chunk file has
the same shape as the bridge's ChunkDataResponse (blocks laid out as
(lz * 32 + lx) * yRange + y) plus `names`, the id to block name table.

Every section's decoded block counts are checked against the counts the game
stored in the section palette, so a wrong decode stops the dump instead of
producing a confident wrong comparison.
"""
import json
import sys
from collections import Counter
from pathlib import Path

from hytale_region_parser import RegionFileParser

SECTION = 32
SECTION_VOLUME = SECTION ** 3
HEIGHT = 320


def decode_indices(section):
    """Palette index for each block of a section, in y, z, x order."""
    raw = bytes(section.block_indices or b"")
    if section.palette_type == 1 and len(raw) >= SECTION_VOLUME // 2:
        out = bytearray(SECTION_VOLUME)
        half = raw[: SECTION_VOLUME // 2]
        out[0::2] = bytes(b >> 4 for b in half)
        out[1::2] = bytes(b & 15 for b in half)
        return bytes(out)
    if section.palette_type == 2 and len(raw) >= SECTION_VOLUME:
        return raw[:SECTION_VOLUME]
    # Type 3 (two byte palette keys) is not handled: the parser reads one byte keys.
    return None


def chunk_blocks(chunk, names):
    """Column-major block ids for one chunk, or None if a section cannot be decoded."""
    blocks = bytearray(SECTION * SECTION * HEIGHT)
    for section in chunk.sections:
        if section.palette_type == 0:
            continue
        indices = decode_indices(section)
        if indices is None:
            return None
        seen = Counter(indices)
        table = bytearray(256)
        for entry in section.block_palette:
            # Stored counts are 16 bit, so a full section of one block wraps around.
            if (seen.get(entry.internal_id, 0) - entry.count) % 65536 != 0:
                raise SystemExit(
                    f"decode check failed in chunk {chunk.chunk_x},{chunk.chunk_z} "
                    f"section {section.section_y}: {entry.name} stored {entry.count}, "
                    f"decoded {seen.get(entry.internal_id, 0)}"
                )
            table[entry.internal_id] = names.setdefault(entry.name, len(names))
        ids = indices.translate(bytes(table))
        base = section.section_y * SECTION
        for y in range(SECTION):
            blocks[base + y :: HEIGHT] = ids[y * 1024 : (y + 1) * 1024]
    return blocks


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    world, out = Path(args[0]), Path(args[1])
    limit = int(args[2]) if len(args) > 2 else 16
    config = json.loads((world / "config.json").read_text(encoding="utf-8"))
    (out / "chunks").mkdir(parents=True, exist_ok=True)
    (out / "seed.txt").write_text(str(config.get("Seed", "")), encoding="utf-8")

    written = 0
    skipped = 0
    block_totals = Counter()
    for region in sorted((world / "chunks").glob("*.region.bin")):
        with RegionFileParser(region) as parser:
            for index in parser.get_chunk_indexes():
                if written >= limit:
                    break
                chunk = parser.read_chunk(index)
                if chunk is None:
                    continue
                names = {"Empty": 0}
                blocks = chunk_blocks(chunk, names)
                if blocks is None:
                    skipped += 1
                    continue
                by_id = {v: k for k, v in names.items()}
                for block_id, count in Counter(blocks).items():
                    block_totals[by_id[block_id]] += count
                heightmap = []
                for column in range(SECTION * SECTION):
                    col = blocks[column * HEIGHT : (column + 1) * HEIGHT]
                    top = 0
                    for y in range(HEIGHT - 1, -1, -1):
                        if col[y]:
                            top = y
                            break
                    heightmap.append(top)
                payload = {
                    "chunkX": chunk.chunk_x,
                    "chunkZ": chunk.chunk_z,
                    "yMin": 0,
                    "yMax": HEIGHT,
                    "sizeX": SECTION,
                    "sizeZ": SECTION,
                    "blocks": list(blocks),
                    "heightmap": heightmap,
                    "dataSource": "save",
                    "names": {str(v): k for k, v in names.items()},
                }
                target = out / "chunks" / f"{chunk.chunk_x}.{chunk.chunk_z}.json"
                target.write_text(json.dumps(payload), encoding="utf-8")
                written += 1
        if written >= limit:
            break

    print(f"seed {config.get('Seed')} | chunks written {written} | skipped (two byte palette) {skipped}")
    for name, count in block_totals.most_common(25):
        print(f"  {name}: {count}")


if __name__ == "__main__":
    main()
