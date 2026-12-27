#!/usr/bin/env python3
"""Third-pass patcher: exact caller-level SDK_INT guards for any remaining API30-missing refs.

Uses the audit JSON's exact `class->method` caller list so no false negatives from
string/blob heuristics remain.
"""

import argparse
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from patch_smali_api30 import return_insns, split_methods  # noqa: E402
from patch_smali_pass2 import insert_guard  # noqa: E402


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--smali-dirs", nargs="+", required=True)
    parser.add_argument("--audit-json", required=True)
    args = parser.parse_args()

    audit = json.load(open(args.audit_json, encoding="utf-8"))
    dex_callers = {}
    for api, callers in audit["unguarded"].items():
        for c in callers:
            dex, method = c.split(":", 1)
            dex_callers.setdefault(dex, set()).add(method)

    print("[pass3] Callers by DEX:", {k: len(v) for k, v in dex_callers.items()})

    label_id = 0
    patched_methods = 0
    for d in args.smali_dirs:
        dex_basename = os.path.basename(d) + ".dex"
        wanted = dex_callers.get(dex_basename, set())
        if not wanted:
            continue
        for root, _dirs, files in os.walk(d):
            for fn in files:
                if not fn.endswith(".smali") or fn.startswith("Compat"):
                    continue
                rel = os.path.relpath(os.path.join(root, fn), d).replace("\\", "/")[:-6]
                cls_name = "L" + rel + ";"
                path = os.path.join(root, fn)
                with open(path, "r", encoding="utf-8") as f:
                    orig = f.read()

                blocks = split_methods(orig)
                changed = orig
                offset = 0
                for start, end, hdr, body in blocks:
                    # Extract method name + descriptor from header: .method ... NAME(params)RET
                    m = re.search(r"\s([\w$]+|<init>|<clinit>)\((.*?)\)([^\s]+)\s*$", hdr)
                    if not m:
                        continue
                    full_sig = f"{cls_name}->{m.group(1)}({m.group(2)}){m.group(3)}"
                    if full_sig not in wanted:
                        continue
                    if "Lagmod/Compat;->isAtLeast31" in body:
                        continue
                    label_id += 1
                    patched_body, ok = insert_guard(body, hdr, "isAtLeast31", label_id)
                    if not ok:
                        continue
                    changed = changed[: offset + start] + patched_body + changed[offset + end :]
                    offset += len(patched_body) - len(body)
                    patched_methods += 1

                if changed != orig:
                    with open(path, "w", encoding="utf-8") as f:
                        f.write(changed)

    print(f"[pass3] Patched {patched_methods} exact caller methods")


if __name__ == "__main__":
    main()
