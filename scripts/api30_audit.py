#!/usr/bin/env python3
"""Audit all DEX files in an APK against Android 11 (API 30) android.jar
to detect every Android framework class/method/field absent in API 30."""

import argparse
import io
import json
import struct
import sys
import zipfile


def parse_classfile(data: bytes):
    pos = 8  # skip magic + minor + major
    cp_count = struct.unpack_from(">H", data, pos)[0]
    pos += 2
    cp = [None] * cp_count
    i = 1
    while i < cp_count:
        tag = data[pos]
        pos += 1
        if tag == 1:  # Utf8
            ln = struct.unpack_from(">H", data, pos)[0]
            pos += 2
            cp[i] = ("Utf8", data[pos : pos + ln].decode("utf-8", "replace"))
            pos += ln
        elif tag in (3, 4):  # Integer, Float
            pos += 4
        elif tag in (5, 6):  # Long, Double (takes 2 slots)
            pos += 8
            i += 1
        elif tag in (7, 8, 16, 19, 20):  # Class, String, MethodType, Module, Package
            idx = struct.unpack_from(">H", data, pos)[0]
            pos += 2
            cp[i] = (tag, idx)
        elif tag in (9, 10, 11, 12, 17, 18):  # Fieldref, Methodref, InterfaceMethodref, NameAndType, Dynamic, InvokeDynamic
            a, b = struct.unpack_from(">HH", data, pos)
            pos += 4
            cp[i] = (tag, a, b)
        elif tag == 15:  # MethodHandle
            pos += 3
        else:
            raise ValueError(f"Unknown CP tag {tag} at {pos-1}")
        i += 1

    def get_utf8(idx):
        return cp[idx][1] if cp[idx] and cp[idx][0] == "Utf8" else ""

    def get_class_name(idx):
        if idx == 0 or not cp[idx]:
            return None
        return get_utf8(cp[idx][1])

    _access, this_cls, super_cls = struct.unpack_from(">HHH", data, pos)
    pos += 6
    this_name = get_class_name(this_cls)
    super_name = get_class_name(super_cls)

    ifaces_count = struct.unpack_from(">H", data, pos)[0]
    pos += 2
    ifaces = []
    for _ in range(ifaces_count):
        if_idx = struct.unpack_from(">H", data, pos)[0]
        pos += 2
        n = get_class_name(if_idx)
        if n:
            ifaces.append(n)

    def skip_attrs(p):
        ac = struct.unpack_from(">H", data, p)[0]
        p += 2
        for _ in range(ac):
            _aname, alen = struct.unpack_from(">HI", data, p)
            p += 6 + alen
        return p

    fields = set()
    fcount = struct.unpack_from(">H", data, pos)[0]
    pos += 2
    for _ in range(fcount):
        _facc, fname_idx, fdesc_idx = struct.unpack_from(">HHH", data, pos)
        pos += 6
        fields.add((get_utf8(fname_idx), get_utf8(fdesc_idx)))
        pos = skip_attrs(pos)

    methods = set()
    mcount = struct.unpack_from(">H", data, pos)[0]
    pos += 2
    for _ in range(mcount):
        _macc, mname_idx, mdesc_idx = struct.unpack_from(">HHH", data, pos)
        pos += 6
        methods.add((get_utf8(mname_idx), get_utf8(mdesc_idx)))
        pos = skip_attrs(pos)

    return this_name, super_name, ifaces, fields, methods


def load_android_jar(jar_path: str):
    classes = {}
    with zipfile.ZipFile(jar_path, "r") as z:
        for name in z.namelist():
            if name.endswith(".class"):
                cls, sup, ifaces, fields, methods = parse_classfile(z.read(name))
                if cls:
                    classes[cls] = {
                        "super": sup,
                        "ifaces": ifaces,
                        "fields": fields,
                        "methods": methods,
                    }

    # Resolve inherited members
    resolved_methods = {}
    resolved_fields = {}

    def resolve(cls, visited=None):
        if cls in resolved_methods:
            return resolved_methods[cls], resolved_fields[cls]
        if visited is None:
            visited = set()
        if cls in visited or cls not in classes:
            return set(), set()
        visited.add(cls)
        info = classes[cls]
        mset = set(info["methods"])
        fset = set(info["fields"])
        if info["super"]:
            sm, sf = resolve(info["super"], visited)
            mset |= sm
            fset |= sf
        for iface in info["ifaces"]:
            im, if_ = resolve(iface, visited)
            mset |= im
            fset |= if_
        resolved_methods[cls] = mset
        resolved_fields[cls] = fset
        return mset, fset

    for c in list(classes.keys()):
        resolve(c)

    return classes, resolved_methods, resolved_fields


def uleb128(data, pos):
    res, shift = 0, 0
    while True:
        b = data[pos]
        pos += 1
        res |= (b & 0x7F) << shift
        if not (b & 0x80):
            return res, pos
        shift += 7


def parse_dex(data: bytes):
    header = struct.unpack_from("<8sI20s20I", data, 0)
    strings = []
    for i in range(header[9]):
        off = struct.unpack_from("<I", data, header[10] + i * 4)[0]
        _, p = uleb128(data, off)
        strings.append(data[p : data.find(b"\x00", p)].decode("utf-8", "replace"))
    types = [strings[struct.unpack_from("<I", data, header[12] + i * 4)[0]] for i in range(header[11])]
    protos = []
    for i in range(header[13]):
        _, ret_idx, params_off = struct.unpack_from("<III", data, header[14] + i * 12)
        params = []
        if params_off != 0:
            plen = struct.unpack_from("<I", data, params_off)[0]
            params = [types[x] for x in struct.unpack_from(f"<{plen}H", data, params_off + 4)]
        protos.append(f"({''.join(params)}){types[ret_idx]}")
    methods = []
    for i in range(header[17]):
        c, p, n = struct.unpack_from("<HHI", data, header[18] + i * 8)
        methods.append((types[c], strings[n], protos[p]))
    fields = []
    for i in range(header[15]):
        c, t, n = struct.unpack_from("<HHI", data, header[16] + i * 8)
        fields.append((types[c], strings[n], types[t]))
    class_defs = []
    for i in range(header[19]):
        cls_idx, _acc, _sup, _if, _src, _ann, cdata_off, _sv = struct.unpack_from("<8I", data, header[20] + i * 32)
        class_defs.append((types[cls_idx], cdata_off))
    return types, methods, fields, class_defs


def desc_to_jar(t: str) -> str:
    if t.startswith("L") and t.endswith(";"):
        return t[1:-1]
    return t


def is_framework_type(t: str) -> bool:
    if not t.startswith("Landroid/"):
        return False
    if t.startswith(("Landroid/support/", "Landroidx/")):
        return False
    return True


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--apk", required=True)
    parser.add_argument("--android-jar", required=True)
    parser.add_argument("--out", default="")
    args = parser.parse_args()

    classes, resolved_methods, resolved_fields = load_android_jar(args.android_jar)
    print(f"[api30_audit] Loaded {len(classes)} classes from {args.android_jar}")

    unguarded = {}
    guarded = {}

    with zipfile.ZipFile(args.apk, "r") as z:
        for dex_name in sorted(n for n in z.namelist() if n.endswith(".dex")):
            data = z.read(dex_name)
            types, methods, fields, class_defs = parse_dex(data)

            # Build quick missing method/field index sets for this DEX
            missing_m = {}
            for idx, (c, n, p) in enumerate(methods):
                if not is_framework_type(c):
                    continue
                jc = desc_to_jar(c)
                if jc not in classes:
                    missing_m[idx] = f"[MISSING_CLASS] {c}->{n}{p}"
                elif (n, p) not in resolved_methods[jc]:
                    missing_m[idx] = f"[MISSING_METHOD] {c}->{n}{p}"

            missing_f = {}
            for idx, (c, n, t) in enumerate(fields):
                if not is_framework_type(c):
                    continue
                jc = desc_to_jar(c)
                if jc not in classes:
                    missing_f[idx] = f"[MISSING_CLASS] {c}->{n}:{t}"
                elif (n, t) not in resolved_fields[jc]:
                    missing_f[idx] = f"[MISSING_FIELD] {c}->{n}:{t}"

            for cls_name, cdata_off in class_defs:
                if cdata_off == 0:
                    continue
                if "ExternalSyntheticApiModelOutline" in cls_name or cls_name.startswith("Lagmod/Compat"):
                    continue
                p = cdata_off
                sf, p = uleb128(data, p)
                inf, p = uleb128(data, p)
                dm, p = uleb128(data, p)
                vm, p = uleb128(data, p)
                for _ in range(sf + inf):
                    _, p = uleb128(data, p)
                    _, p = uleb128(data, p)
                for cnt in (dm, vm):
                    midx = 0
                    for _ in range(cnt):
                        diff, p = uleb128(data, p)
                        midx += diff
                        _acc, p = uleb128(data, p)
                        code_off, p = uleb128(data, p)
                        if code_off == 0:
                            continue
                        _regs, _ins, _outs, _tries, _dbg, insns_size = struct.unpack_from("<HHHHII", data, code_off)
                        insns = struct.unpack_from(f"<{insns_size}H", data, code_off + 16)
                        i = 0
                        hits = []
                        has_sdk_check = False
                        while i < len(insns):
                            op = insns[i] & 0xFF
                            if op in (0x6E, 0x6F, 0x70, 0x71, 0x72, 0x74, 0x75, 0x76, 0x77, 0x78) and i + 2 < len(insns):
                                ref = insns[i + 1]
                                if ref in missing_m:
                                    hits.append(missing_m[ref])
                                if ref < len(methods) and methods[ref][0] == "Lagmod/Compat;" and "isAtLeast" in methods[ref][1]:
                                    has_sdk_check = True
                                i += 3
                            elif op in range(0x52, 0x6E) and i + 1 < len(insns):
                                ref = insns[i + 1]
                                if ref in missing_f:
                                    hits.append(missing_f[ref])
                                if ref < len(fields) and fields[ref][0] == "Landroid/os/Build$VERSION;" and fields[ref][1] == "SDK_INT":
                                    has_sdk_check = True
                                i += 2
                            elif op == 0x1B:
                                i += 3
                            elif op in (0x1A, 0x1C, 0x1F, 0x20, 0x22):
                                i += 2
                            else:
                                i += 1
                        if hits:
                            caller = f"{dex_name}:{methods[midx][0]}->{methods[midx][1]}{methods[midx][2]}"
                            target_dict = guarded if has_sdk_check else unguarded
                            for h in sorted(set(hits)):
                                target_dict.setdefault(h, []).append(caller)

    print(f"\n=== API 30 AUDIT: {len(unguarded)} unique missing APIs WITHOUT SDK_INT guard ===")
    for api in sorted(unguarded):
        callers = unguarded[api]
        print(f"  {api}  ({len(callers)} callers)")
        for c in callers[:5]:
            print(f"      <- {c}")

    print(f"\n=== API 30 AUDIT: {len(guarded)} unique missing APIs WITH SDK_INT guard ===")
    for api in sorted(guarded):
        print(f"  {api}  ({len(guarded[api])} callers)")

    if args.out:
        with open(args.out, "w", encoding="utf-8") as f:
            json.dump({"unguarded": unguarded, "guarded": guarded}, f, indent=2)


if __name__ == "__main__":
    main()
