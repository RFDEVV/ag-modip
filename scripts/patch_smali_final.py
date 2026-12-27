#!/usr/bin/env python3
"""Smali final guard pass: insert isAtLeast31 guard at the top of every method listed
in audit JSON, plus ensure <clinit> fields referencing API30-missing classes are guarded."""

import argparse
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from patch_smali_api30 import split_methods, return_insns  # noqa: E402


def inject_guard(body, hdr, label):
    m = re.match(r"\.method\s+[^\n]*\)([^\s]+)", hdr)
    ret_type = m.group(1) if m else "V"
    lines = body.splitlines(keepends=True)
    locals_idx = reg_idx = None
    for i, ln in enumerate(lines):
        s = ln.strip()
        if s.startswith(".locals "):
            locals_idx = i
            if int(s.split()[1]) < 1:
                lines[i] = "    .locals 1\n"
            break
        if s.startswith(".registers "):
            reg_idx = i
            if int(s.split()[1]) < 1:
                lines[i] = "    .registers 1\n"
            break
    if locals_idx is None and reg_idx is None:
        lines.insert(1, "    .locals 1\n")
        insert_at = 2
    else:
        insert_at = (locals_idx if locals_idx is not None else reg_idx) + 1
    while insert_at < len(lines):
        st = lines[insert_at].strip()
        if st.startswith(".annotation "):
            depth = 1
            insert_at += 1
            while insert_at < len(lines) and depth > 0:
                s2 = lines[insert_at].strip()
                if s2.startswith(".annotation "):
                    depth += 1
                elif s2 == ".end annotation":
                    depth -= 1
                insert_at += 1
            continue
        if st.startswith((".param ", ".prologue", ".line ", ".local ", ".restart ")) or st == "":
            insert_at += 1
            continue
        break
    insns = (
        f"    invoke-static/range {{}}, Lagmod/Compat;->isAtLeast31()Z\n"
        f"    move-result v0\n"
        f"    if-nez v0, :agmod_f_ok_{label}\n"
        f"    {return_insns(ret_type)}\n"
        f"    :agmod_f_ok_{label}\n"
    )
    if "<init>" in hdr:
        for i, ln in enumerate(lines):
            if "invoke-direct" in ln and ";-><init>" in ln:
                lines.insert(i + 1, insns)
                return "".join(lines)
        return body
    lines.insert(insert_at, insns)
    return "".join(lines)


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

    label = 0
    patched = 0
    for d in args.smali_dirs:
        dex_name = os.path.basename(d) + ".dex"
        wanted = dex_callers.get(dex_name, set())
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
                    m = re.search(r"\s([\w$]+|<init>|<clinit>)\((.*?)\)([^\s]+)\s*$", hdr)
                    if not m:
                        continue
                    sig = f"{cls_name}->{m.group(1)}({m.group(2)}){m.group(3)}"
                    if sig not in wanted:
                        continue
                    if "Lagmod/Compat;->isAtLeast31" in body:
                        continue
                    label += 1
                    new_body = inject_guard(body, hdr, label)
                    changed = changed[: offset + start] + new_body + changed[offset + end :]
                    offset += len(new_body) - len(body)
                    patched += 1
                if changed != orig:
                    with open(path, "w", encoding="utf-8") as f:
                        f.write(changed)

    print(f"[pass_final] Patched {patched} exact caller methods (audit unguarded: {len(audit['unguarded'])})")


if __name__ == "__main__":
    main()
