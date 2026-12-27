#!/usr/bin/env python3
"""Sanitize patched Smali:
1. Remove ALL injected SDK_INT guards (and injected .locals) from abstract/native methods.
2. Add exact-caller guards for remaining unguarded API30 callers."""

import argparse
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from patch_smali_api30 import split_methods  # noqa: E402
from patch_smali_pass2 import insert_guard  # noqa: E402

GUARD_START = re.compile(r"^[ \t]*invoke-static/range \{\}, Lagmod/Compat;->isAtLeast\d+\(\)Z\s*$")
LABEL_LINE = re.compile(r"^[ \t]*:agmod\w+\s*$")


def strip_abstract_guards(text: str):
    blocks = split_methods(text)
    removed = 0
    changed = text
    offset = 0
    for start, end, hdr, body in blocks:
        if not (" abstract " in hdr or " native " in hdr):
            continue
        lines = body.splitlines(keepends=True)
        out = []
        i = 0
        while i < len(lines):
            if GUARD_START.match(lines[i]):
                j = i + 1
                while j < len(lines) and not LABEL_LINE.match(lines[j]):
                    j += 1
                if j < len(lines):
                    j += 1
                    removed += 1
                    i = j
                    continue
            # remove any .locals directive that our patchers injected into abstract/native
            if re.match(r"^[ \t]*\.locals\s+\d+\s*$", lines[i]):
                removed += 1
                i += 1
                continue
            out.append(lines[i])
            i += 1
        new_body = "".join(out)
        if new_body != body:
            changed = changed[: offset + start] + new_body + changed[offset + end :]
            offset += len(new_body) - len(body)
    return changed, removed


def find_smali(smali_dirs, cls_desc):
    rel = cls_desc.lstrip("L").rstrip(";") + ".smali"
    for d in smali_dirs:
        p = os.path.join(d, *rel.split("/"))
        if os.path.exists(p):
            return p
    return None


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--smali-dirs", nargs="+", required=True)
    parser.add_argument("--audit-json", default="")
    args = parser.parse_args()

    total_removed = 0
    for d in args.smali_dirs:
        for root, _dirs, files in os.walk(d):
            for fn in files:
                if not fn.endswith(".smali"):
                    continue
                path = os.path.join(root, fn)
                with open(path, "r", encoding="utf-8") as f:
                    orig = f.read()
                if "Lagmod/Compat;->isAtLeast" in orig or " abstract " in orig or " native " in orig:
                    fixed, n = strip_abstract_guards(orig)
                    if n:
                        with open(path, "w", encoding="utf-8") as f:
                            f.write(fixed)
                        total_removed += n
    print(f"[sanitize] Removed {total_removed} illegal guards/.locals from abstract/native methods")

    if args.audit_json:
        audit = json.load(open(args.audit_json, encoding="utf-8"))
        targets = {}
        for api, callers in audit["unguarded"].items():
            for c in callers:
                dex, sig = c.split(":", 1)
                cls_desc, rest = sig.split(";->", 1)
                mname = rest.split("(", 1)[0]
                targets.setdefault(cls_desc, set()).add(mname)

        label = 0
        patched = 0
        for cls_desc, mnames in targets.items():
            path = find_smali(args.smali_dirs, cls_desc)
            if not path:
                print(f"[sanitize] WARN no smali for {cls_desc}")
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
                if " abstract " in hdr or " native " in hdr or "Lagmod/Compat;->isAtLeast" in body:
                    continue
                label += 1
                nb, ok = insert_guard(body, hdr, "isAtLeast31", label)
                if not ok:
                    continue
                changed = changed[: offset + start] + nb + changed[offset + end :]
                offset += len(nb) - len(body)
                patched += 1
            if changed != orig:
                with open(path, "w", encoding="utf-8") as f:
                    f.write(changed)
        print(f"[sanitize] Added {patched} exact guards")


if __name__ == "__main__":
    main()
