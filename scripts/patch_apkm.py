#!/usr/bin/env python3
"""Patch merged APK's binary AndroidManifest.xml to lower minSdkVersion to Android 11 (API 30),
disable Play Store distribution stamp/split metadata, replace patched DEX files, and repackage
for clean Android 11+ zipalign & apksigner v2/v3 signing."""

import argparse
import os
import struct
import zipfile

PLAY_STAMP_STRINGS = {
    b"com.android.stamp.source": b"com.agmod00.stamp.source",
    b"com.android.stamp.type": b"com.agmod00.stamp.type",
    b"com.android.vending.derived.apk.id": b"com.agmod00.vending.derived.apk.id",
    b"com.android.vending.splits": b"com.agmod00.vending.splits",
    b"com.android.vending.splits.required": b"com.agmod00.vending.splits.required",
}


def parse_string_pool(data: bytes, pos: int):
    ctype, hsize, _csize = struct.unpack_from("<HHI", data, pos)
    if ctype != 0x0001:
        raise ValueError(f"Expected STRING_POOL chunk (0x0001), got 0x{ctype:04x}")
    scount, _stcount, flags, soff, _st_off = struct.unpack_from("<IIIII", data, pos + 8)
    utf8 = bool(flags & (1 << 8))
    offsets = struct.unpack_from(f"<{scount}I", data, pos + hsize)
    sbase = pos + soff
    strings = []
    for o in offsets:
        p = sbase + o
        if utf8:
            b = data[p]
            p += 2 if (b & 0x80) else 1
            b2 = data[p]
            if b2 & 0x80:
                slen = ((b2 & 0x7F) << 8) | data[p + 1]
                p += 2
            else:
                slen = b2
                p += 1
            strings.append(data[p : p + slen].decode("utf-8", "replace"))
        else:
            slen = struct.unpack_from("<H", data, p)[0]
            p += 2
            strings.append(data[p : p + slen * 2].decode("utf-16le", "replace"))
    return strings


def patch_manifest(manifest_bytes: bytes, target_min_sdk: int) -> bytearray:
    data = bytearray(manifest_bytes)
    pos = 8
    strings = None
    patched = False

    while pos < len(data):
        ctype, _hsize, csize = struct.unpack_from("<HHI", data, pos)
        if ctype == 0x0001 and strings is None:
            strings = parse_string_pool(data, pos)
        elif ctype == 0x0102:
            _line, _comment, _ns, name_idx, attr_start, attr_size, attr_count, *_rest = struct.unpack_from(
                "<IIIIHHHHHH", data, pos + 8
            )
            elem_name = strings[name_idx] if name_idx < len(strings) else ""
            if elem_name == "uses-sdk":
                ap = pos + 16 + attr_start
                for _ in range(attr_count):
                    _ans, aname_idx, _araw, _asize, _azero, atype, adata = struct.unpack_from("<IIIHBBI", data, ap)
                    attr_name = strings[aname_idx] if aname_idx < len(strings) else ""
                    if attr_name == "minSdkVersion":
                        if atype not in (0x10, 0x11):
                            raise ValueError(f"Unexpected minSdkVersion attribute type: 0x{atype:02x}")
                        print(f"[patch_apkm] Found minSdkVersion={adata} -> patching to {target_min_sdk}")
                        struct.pack_into("<I", data, ap + 16, target_min_sdk)
                        patched = True
                    elif attr_name == "targetSdkVersion":
                        print(f"[patch_apkm] Preserving targetSdkVersion={adata}")
                    ap += attr_size
        pos += csize

    if not patched:
        raise RuntimeError("Could not find <uses-sdk android:minSdkVersion> in AndroidManifest.xml")

    # Neutralize Play Store stamp / split metadata strings in place (exact same byte lengths)
    raw_bytes = bytes(data)
    for old_b, new_b in PLAY_STAMP_STRINGS.items():
        assert len(old_b) == len(new_b)
        if old_b in raw_bytes:
            raw_bytes = raw_bytes.replace(old_b, new_b)
            print(f"[patch_apkm] Neutralized manifest string: {old_b.decode()} -> {new_b.decode()}")
        old_u16 = old_b.decode("ascii").encode("utf-16le")
        new_u16 = new_b.decode("ascii").encode("utf-16le")
        if old_u16 in raw_bytes:
            raw_bytes = raw_bytes.replace(old_u16, new_u16)
            print(f"[patch_apkm] Neutralized UTF-16 manifest string: {old_b.decode()}")

    return bytearray(raw_bytes)


def verify_min_sdk(manifest_bytes: bytes, expected_min_sdk: int):
    pos = 8
    strings = None
    while pos < len(manifest_bytes):
        ctype, _hsize, csize = struct.unpack_from("<HHI", manifest_bytes, pos)
        if ctype == 0x0001 and strings is None:
            strings = parse_string_pool(manifest_bytes, pos)
        elif ctype == 0x0102:
            _line, _comment, _ns, name_idx, attr_start, attr_size, attr_count, *_rest = struct.unpack_from(
                "<IIIIHHHHHH", manifest_bytes, pos + 8
            )
            if strings[name_idx] == "uses-sdk":
                ap = pos + 16 + attr_start
                for _ in range(attr_count):
                    _ans, aname_idx, _araw, _asize, _azero, _atype, adata = struct.unpack_from(
                        "<IIIHBBI", manifest_bytes, ap
                    )
                    if strings[aname_idx] == "minSdkVersion":
                        if adata != expected_min_sdk:
                            raise AssertionError(f"Verification failed: minSdkVersion={adata} != {expected_min_sdk}")
                        print(f"[patch_apkm] Verified patched minSdkVersion={adata}")
                        return
                    ap += attr_size
        pos += csize
    raise AssertionError("Verification failed: minSdkVersion not found after patch")


def should_strip_entry(name: str) -> bool:
    upper = name.upper()
    if upper == "META-INF/MANIFEST.MF":
        return True
    if upper.startswith("META-INF/") and upper.endswith((".SF", ".RSA", ".DSA", ".EC")):
        return True
    if name == "stamp-cert-sha256":
        return True
    return False


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True, help="Merged input APK path")
    parser.add_argument("--output", required=True, help="Patched unaligned output APK path")
    parser.add_argument("--dex-dir", default="", help="Optional directory containing patched classes*.dex files")
    parser.add_argument("--min-sdk", type=int, default=30, help="Target minSdkVersion (default: 30 / Android 11)")
    args = parser.parse_args()

    os.makedirs(os.path.dirname(os.path.abspath(args.output)), exist_ok=True)

    dex_overrides = {}
    if args.dex_dir and os.path.isdir(args.dex_dir):
        for fn in os.listdir(args.dex_dir):
            if fn.endswith(".dex"):
                dex_overrides[fn] = os.path.join(args.dex_dir, fn)
        print(f"[patch_apkm] Overriding DEX files: {sorted(dex_overrides.keys())}")

    with zipfile.ZipFile(args.input, "r") as zin, zipfile.ZipFile(args.output, "w") as zout:
        for item in zin.infolist():
            if should_strip_entry(item.filename):
                continue

            if item.filename in dex_overrides:
                with open(dex_overrides[item.filename], "rb") as df:
                    raw = df.read()
                dex_overrides.pop(item.filename)
            else:
                raw = zin.read(item.filename)

            if item.filename == "AndroidManifest.xml":
                raw = bytes(patch_manifest(raw, args.min_sdk))
                verify_min_sdk(raw, args.min_sdk)

            if item.filename == "resources.arsc" or item.filename.endswith(".so"):
                compress_type = zipfile.ZIP_STORED
            else:
                compress_type = item.compress_type

            zi = zipfile.ZipInfo(filename=item.filename, date_time=item.date_time)
            zi.compress_type = compress_type
            zi.external_attr = item.external_attr
            zout.writestr(zi, raw, compress_type=compress_type)

        # Write any extra DEX files if added
        for fn, path in sorted(dex_overrides.items()):
            with open(path, "rb") as df:
                raw = df.read()
            zi = zipfile.ZipInfo(filename=fn)
            zi.compress_type = zipfile.ZIP_DEFLATED
            zout.writestr(zi, raw, compress_type=zipfile.ZIP_DEFLATED)

    print(f"[patch_apkm] Wrote patched APK: {args.output} ({os.path.getsize(args.output)} bytes)")


if __name__ == "__main__":
    main()
