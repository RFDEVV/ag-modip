#!/usr/bin/env python3
"""Replace DEX files inside an APK by name, preserving all other entries."""

import argparse
import os
import zipfile


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--apk", required=True)
    parser.add_argument("--dex-dir", required=True)
    parser.add_argument("--out", required=True)
    args = parser.parse_args()

    overrides = {}
    for fn in sorted(os.listdir(args.dex_dir)):
        if fn.endswith(".dex"):
            with open(os.path.join(args.dex_dir, fn), "rb") as f:
                overrides[fn] = f.read()
    print(f"[replace_dex] Loaded {len(overrides)} DEX files: {sorted(overrides)}")

    with zipfile.ZipFile(args.apk, "r") as zin, zipfile.ZipFile(args.out, "w") as zout:
        for item in zin.infolist():
            raw = overrides.pop(item.filename, None)
            if raw is None:
                raw = zin.read(item.filename)
            zi = zipfile.ZipInfo(filename=item.filename, date_time=item.date_time)
            zi.compress_type = item.compress_type
            zi.external_attr = item.external_attr
            zout.writestr(zi, raw, compress_type=item.compress_type)

        if overrides:
            raise RuntimeError(f"Unused DEX overrides: {sorted(overrides)}")


if __name__ == "__main__":
    main()
