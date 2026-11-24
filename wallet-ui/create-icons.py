import struct
import zlib
from pathlib import Path


ROOT = Path(__file__).resolve().parent
SIZE = 512
SCALE = 2
LARGE = SIZE * SCALE


def rounded_rect(x, y, left, top, right, bottom, radius):
    closest_x = min(max(x, left + radius), right - radius)
    closest_y = min(max(y, top + radius), bottom - radius)
    return (x - closest_x) ** 2 + (y - closest_y) ** 2 <= radius**2


def in_b_mark(x, y, scale):
    stem = rounded_rect(x, y, 132 * scale, 89 * scale, 205 * scale, 423 * scale, 28 * scale)
    upper = rounded_rect(x, y, 171 * scale, 89 * scale, 380 * scale, 278 * scale, 70 * scale)
    lower = rounded_rect(x, y, 171 * scale, 232 * scale, 408 * scale, 423 * scale, 76 * scale)
    outside = stem or upper or lower
    upper_cutout = rounded_rect(x, y, 207 * scale, 139 * scale, 322 * scale, 211 * scale, 31 * scale)
    lower_cutout = rounded_rect(x, y, 207 * scale, 298 * scale, 348 * scale, 360 * scale, 30 * scale)
    return outside and not (upper_cutout or lower_cutout)


def make_png(size):
    scale = size / SIZE
    large = size * SCALE
    pixels = []
    for y in range(large):
        row = bytearray()
        for x in range(large):
            point_x = (x + 0.5) / SCALE
            point_y = (y + 0.5) / SCALE
            if rounded_rect(point_x, point_y, 18 * scale, 18 * scale,
                            size - 18 * scale, size - 18 * scale, 112 * scale):
                amount = point_y / size
                background = (
                    round(8 + (8 - 8) * amount),
                    round(44 + (127 - 44) * amount),
                    round(41 + (104 - 41) * amount),
                )
                if in_b_mark(point_x, point_y, scale):
                    color = (165, 230, 212, 255)
                elif 365 * scale <= point_x <= 388 * scale and 365 * scale <= point_y <= 388 * scale:
                    color = (201, 166, 107, 255)
                else:
                    color = (*background, 255)
            else:
                color = (0, 0, 0, 0)
            row.extend(color)
        pixels.append(row)

    downsampled = bytearray()
    for y in range(size):
        downsampled.append(0)
        for x in range(size):
            samples = [
                pixels[y * SCALE + dy][(x * SCALE + dx) * 4:(x * SCALE + dx) * 4 + 4]
                for dy in range(SCALE)
                for dx in range(SCALE)
            ]
            downsampled.extend(
                round(sum(sample[channel] for sample in samples) / len(samples))
                for channel in range(4)
            )

    def chunk(name, data):
        body = name + data
        return struct.pack(">I", len(data)) + body + struct.pack(">I", zlib.crc32(body) & 0xFFFFFFFF)

    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">2I5B", size, size, 8, 6, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(downsampled, 9))
        + chunk(b"IEND", b"")
    )


png = make_png(SIZE)
(ROOT / "bi3lyx-icon.png").write_bytes(png)
icon_png = make_png(256)
ico_header = struct.pack("<HHH", 0, 1, 1)
ico_entry = struct.pack("<BBBBHHII", 0, 0, 0, 0, 1, 32, len(icon_png), 22)
(ROOT / "bi3lyx-icon.ico").write_bytes(ico_header + ico_entry + icon_png)
