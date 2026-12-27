#!/usr/bin/env python3
"""Exact caller-level guard pass using audit JSON caller signatures (for audit.json produced
after pass2/pass3). Matches smali file paths from class descriptors directly."""

import argparse
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from patch_smali_api30 import split_methods  # noqa: E402
from patch_smali_pass2 import insert_guard  # noqa: E402


def smali_path_for_class(smali_dirs, cls_desc):
    rel = cls_desc.lstrip("L").rstrip(";") + ".smali"
    for d in smali_dirs:
        cand = os.path.join(d, *rel.split("/"))
        if os.path.exists(cand):
            return cand
    return None


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--smali-dirs", nargs="+", required=True)
    parser.add_argument("--audit-json", required=True)
    args = parser.parse_args()

    audit = json.load(open(args.audit_json, encoding="utf-8"))
    targets = {}
    for api, callers in audit["unguarded"].items():
        for c in callers:
            dex, sig = c.split(":", 1)
            cls_desc, rest = sig.split(";->", 1)
            mname = rest.split("(", 1)[0]
            targets.setdefault(cls_desc, set()).add(mname)

    print(f"[exact] {len(targets)} classes, {sum(len(v) for v in targets.values())} methods to guard")

    label = 0
    patched = 0
    for cls_desc, mnames in targets.items():
        path = smali_path_for_class(args.smali_dirs, cls_desc)
        if not path:
            print(f"[exact] WARN missing smali for {cls_desc}")
            continue
        with open(path, "r", encoding="utf-8") as f:
            orig = f.read()
        blocks = split_methods(orig)
        changed = orig
        offset = 0
        for start, end, hdr, body in blocks:
            m = re.search(r"\s([\w$]+|<init>|<clinit>)\(", hdr)
            if not m or m.group(1) not in mnames:
                continue
            if "Lagmod/Compat;->isAtLeast31" in body:
                continue
            label += 1
            new_body, ok = insert_guard(body, hdr, "isAtLeast31", label)
            if not ok:
                continue
            changed = changed[: offset + start] + new_body + changed[offset + end :]
            offset += len(new_body) - len(body)
            patched += 1
        if changed != orig:
            with open(path, "w", encoding="utf-8") as f:
                f.write(changed)

    print(f"[exact] Patched {patched} methods")


if __name__ == "__main__":
    main()
