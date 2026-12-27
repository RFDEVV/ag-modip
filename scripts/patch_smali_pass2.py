#!/usr/bin/env python3
"""Second-pass patcher: insert SDK_INT guards into smali methods that still reference
Android framework APIs absent from API 30 (e.g. string/blob references missed by regex)."""

import argparse
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from patch_smali_api30 import return_insns, split_methods  # noqa: E402


def insert_guard(body: str, hdr: str, api_check: str, label_id: int):
    m = re.match(r"\.method\s+[^\n]*\)([^\s]+)", hdr)
    ret_type = m.group(1) if m else "V"

    lines = body.splitlines(keepends=True)
    locals_idx, reg_idx = None, None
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
        f"    invoke-static/range {{}}, Lagmod/Compat;->{api_check}()Z\n"
        f"    move-result v0\n"
        f"    if-nez v0, :agmod_p2_ok_{label_id}\n"
        f"    {return_insns(ret_type)}\n"
        f"    :agmod_p2_ok_{label_id}\n"
    )
    if "<init>" in hdr:
        for i, ln in enumerate(lines):
            if "invoke-direct" in ln and ";-><init>" in ln:
                lines.insert(i + 1, insns)
                return "".join(lines), True
        return body, False
    lines.insert(insert_at, insns)
    return "".join(lines), True


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--smali-dirs", nargs="+", required=True)
    parser.add_argument("--audit-json", required=True)
    args = parser.parse_args()

    audit = json.load(open(args.audit_json, encoding="utf-8"))

    missing_classes = set()
    missing_members = []
    for api in audit["unguarded"]:
        kind, body = api.split("] ", 1)
        if kind == "[MISSING_CLASS":
            c = body.split(";->")[0].lstrip("L")
            missing_classes.add(c)
        else:
            c, rest = body.split(";->", 1)
            missing_members.append((c.lstrip("L"), rest.split("(")[0].split(":")[0]))
    missing_members = sorted(set(missing_members))

    print(f"[pass2] {len(missing_classes)} classes, {len(missing_members)} member names unguarded")

    label_id = 0
    patched_methods = 0
    for d in args.smali_dirs:
        for root, _dirs, files in os.walk(d):
            for fn in files:
                if not fn.endswith(".smali") or fn.startswith("Compat"):
                    continue
                path = os.path.join(root, fn)
                with open(path, "r", encoding="utf-8") as f:
                    orig = f.read()

                blocks = split_methods(orig)
                changed = orig
                offset = 0
                for start, end, hdr, body in blocks:
                    if "Lagmod/Compat;->isAtLeast31" in body:
                        continue
                    hit = any(c in body for c in missing_classes) or any(
                        c in body and mn in body for c, mn in missing_members
                    )
                    if not hit:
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

    print(f"[pass2] Patched {patched_methods} methods")


if __name__ == "__main__":
    main()
