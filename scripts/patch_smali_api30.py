#!/usr/bin/env python3
"""Patch disassembled Smali (API 30 target) for Android 11 compatibility.

- Redirect high-level framework API calls to Lagmod/Compat where a real backport exists.
- For every remaining method referencing an Android framework class/method/field absent
  in API 30 android.jar, insert an SDK_INT early-return guard. This prevents
  NoSuchMethodError/NoClassDefFoundError on Android 11 while preserving full
  functionality on Android 12+ (where the original code runs unmodified).
"""

import argparse
import os
import re
import struct
import zipfile

GLOBAL_INVOKE_REPLACEMENTS = [
    (
        "Landroid/content/pm/PackageManager$PackageInfoFlags;->of(J)Landroid/content/pm/PackageManager$PackageInfoFlags;",
        "Lagmod/Compat;->packageInfoFlagsOf(J)Ljava/lang/Object;",
        True,
    ),
    (
        "Landroid/content/pm/PackageManager;->getPackageInfo(Ljava/lang/String;Landroid/content/pm/PackageManager$PackageInfoFlags;)Landroid/content/pm/PackageInfo;",
        "Lagmod/Compat;->getPackageInfo(Landroid/content/pm/PackageManager;Ljava/lang/String;Ljava/lang/Object;)Landroid/content/pm/PackageInfo;",
        False,
    ),
    (
        "Landroid/content/pm/PackageManager$ResolveInfoFlags;->of(J)Landroid/content/pm/PackageManager$ResolveInfoFlags;",
        "Lagmod/Compat;->resolveInfoFlagsOf(J)Ljava/lang/Object;",
        True,
    ),
    (
        "Landroid/content/pm/PackageManager;->queryIntentActivities(Landroid/content/Intent;Landroid/content/pm/PackageManager$ResolveInfoFlags;)Ljava/util/List;",
        "Lagmod/Compat;->queryIntentActivities(Landroid/content/pm/PackageManager;Landroid/content/Intent;Ljava/lang/Object;)Ljava/util/List;",
        False,
    ),
    (
        "Landroid/os/Bundle;->getParcelable(Ljava/lang/String;Ljava/lang/Class;)Ljava/lang/Object;",
        "Lagmod/Compat;->getParcelable(Landroid/os/Bundle;Ljava/lang/String;Ljava/lang/Class;)Ljava/lang/Object;",
        False,
    ),
    (
        "Landroid/os/Bundle;->getParcelableArray(Ljava/lang/String;Ljava/lang/Class;)[Ljava/lang/Object;",
        "Lagmod/Compat;->getParcelableArray(Landroid/os/Bundle;Ljava/lang/String;Ljava/lang/Class;)[Ljava/lang/Object;",
        False,
    ),
    (
        "Landroid/os/Bundle;->getParcelableArrayList(Ljava/lang/String;Ljava/lang/Class;)Ljava/util/ArrayList;",
        "Lagmod/Compat;->getParcelableArrayList(Landroid/os/Bundle;Ljava/lang/String;Ljava/lang/Class;)Ljava/util/ArrayList;",
        False,
    ),
    (
        "Landroid/os/Bundle;->getSerializable(Ljava/lang/String;Ljava/lang/Class;)Ljava/io/Serializable;",
        "Lagmod/Compat;->getSerializable(Landroid/os/Bundle;Ljava/lang/String;Ljava/lang/Class;)Ljava/io/Serializable;",
        False,
    ),
    (
        "Landroid/content/Intent;->getSerializableExtra(Ljava/lang/String;Ljava/lang/Class;)Ljava/io/Serializable;",
        "Lagmod/Compat;->getSerializableExtra(Landroid/content/Intent;Ljava/lang/String;Ljava/lang/Class;)Ljava/io/Serializable;",
        False,
    ),
    (
        "Landroid/content/Intent;->getParcelableExtra(Ljava/lang/String;Ljava/lang/Class;)Ljava/lang/Object;",
        "Lagmod/Compat;->getParcelableExtra(Landroid/content/Intent;Ljava/lang/String;Ljava/lang/Class;)Ljava/lang/Object;",
        False,
    ),
    (
        "Landroid/app/ActivityOptions;->setSplashScreenStyle(I)Landroid/app/ActivityOptions;",
        "Lagmod/Compat;->setSplashScreenStyle(Landroid/app/ActivityOptions;I)Landroid/app/ActivityOptions;",
        False,
    ),
    (
        "Landroid/app/ActivityOptions;->setPendingIntentBackgroundActivityStartMode(I)Landroid/app/ActivityOptions;",
        "Lagmod/Compat;->setPendingIntentBackgroundActivityStartMode(Landroid/app/ActivityOptions;I)Landroid/app/ActivityOptions;",
        False,
    ),
    (
        "Landroid/app/ActivityOptions;->setShareIdentityEnabled(Z)Landroid/app/ActivityOptions;",
        "Lagmod/Compat;->setShareIdentityEnabled(Landroid/app/ActivityOptions;Z)Landroid/app/ActivityOptions;",
        False,
    ),
    (
        "Landroid/app/BroadcastOptions;->makeBasic()Landroid/app/BroadcastOptions;",
        "Lagmod/Compat;->broadcastOptionsMakeBasic()Ljava/lang/Object;",
        True,
    ),
    (
        "Landroid/app/BroadcastOptions;->setShareIdentityEnabled(Z)Landroid/app/BroadcastOptions;",
        "Lagmod/Compat;->broadcastOptionsSetShareIdentityEnabled(Ljava/lang/Object;Z)Ljava/lang/Object;",
        False,
    ),
    (
        "Landroid/app/BroadcastOptions;->toBundle()Landroid/os/Bundle;",
        "Lagmod/Compat;->broadcastOptionsToBundle(Ljava/lang/Object;)Landroid/os/Bundle;",
        False,
    ),
    (
        "Landroid/content/Context;->sendBroadcast(Landroid/content/Intent;Ljava/lang/String;Landroid/os/Bundle;)V",
        "Lagmod/Compat;->sendBroadcastWithOptions(Landroid/content/Context;Landroid/content/Intent;Ljava/lang/String;Landroid/os/Bundle;)V",
        False,
    ),
    (
        "Landroid/content/Context;->registerReceiver(Landroid/content/BroadcastReceiver;Landroid/content/IntentFilter;I)Landroid/content/Intent;",
        "Lagmod/Compat;->registerReceiver(Landroid/content/Context;Landroid/content/BroadcastReceiver;Landroid/content/IntentFilter;I)Landroid/content/Intent;",
        False,
    ),
    (
        "Landroid/content/Context;->registerReceiver(Landroid/content/BroadcastReceiver;Landroid/content/IntentFilter;Ljava/lang/String;Landroid/os/Handler;I)Landroid/content/Intent;",
        "Lagmod/Compat;->registerReceiver(Landroid/content/Context;Landroid/content/BroadcastReceiver;Landroid/content/IntentFilter;Ljava/lang/String;Landroid/os/Handler;I)Landroid/content/Intent;",
        False,
    ),
    (
        "Landroid/content/Context;->isUiContext()Z",
        "Lagmod/Compat;->isUiContext(Landroid/content/Context;)Z",
        False,
    ),
    (
        "Landroid/view/WindowMetrics;->getDensity()F",
        "Lagmod/Compat;->getWindowMetricsDensity(Landroid/view/WindowMetrics;)F",
        False,
    ),
    (
        "Landroid/content/Context;->getSystemService(Ljava/lang/String;)Ljava/lang/Object;",
        "Lagmod/Compat;->getSystemService(Landroid/content/Context;Ljava/lang/String;)Ljava/lang/Object;",
        False,
    ),
    (
        "Landroid/content/AttributionSource;->getAttributionTag()Ljava/lang/String;",
        "Lagmod/Compat;->getAttributionTagFromSource(Ljava/lang/Object;)Ljava/lang/String;",
        False,
    ),
    (
        "Landroid/app/LocaleManager;->getApplicationLocales()Landroid/os/LocaleList;",
        "Lagmod/Compat;->getApplicationLocales(Ljava/lang/Object;)Landroid/os/LocaleList;",
        False,
    ),
    (
        "Landroid/app/LocaleManager;->setApplicationLocales(Landroid/os/LocaleList;)V",
        "Lagmod/Compat;->setApplicationLocales(Ljava/lang/Object;Landroid/os/LocaleList;)V",
        False,
    ),
]


def parse_classfile(data: bytes):
    pos = 8
    cp_count = struct.unpack_from(">H", data, pos)[0]
    pos += 2
    cp = [None] * cp_count
    i = 1
    while i < cp_count:
        tag = data[pos]
        pos += 1
        if tag == 1:
            ln = struct.unpack_from(">H", data, pos)[0]
            pos += 2
            cp[i] = ("Utf8", data[pos : pos + ln].decode("utf-8", "replace"))
            pos += ln
        elif tag in (3, 4):
            pos += 4
        elif tag in (5, 6):
            pos += 8
            i += 1
        elif tag in (7, 8, 16, 19, 20):
            cp[i] = (tag, struct.unpack_from(">H", data, pos)[0])
            pos += 2
        elif tag in (9, 10, 11, 12, 17, 18):
            cp[i] = (tag, *struct.unpack_from(">HH", data, pos))
            pos += 4
        elif tag == 15:
            pos += 3
        else:
            raise ValueError(f"Unknown CP tag {tag}")
        i += 1

    def utf8(idx):
        return cp[idx][1] if cp[idx] and cp[idx][0] == "Utf8" else ""

    def cls_name(idx):
        return utf8(cp[idx][1]) if idx and cp[idx] else None

    _acc, this_cls, super_cls = struct.unpack_from(">HHH", data, pos)
    pos += 6
    ifaces_count = struct.unpack_from(">H", data, pos)[0]
    pos += 2
    ifaces = []
    for _ in range(ifaces_count):
        ifaces.append(cls_name(struct.unpack_from(">H", data, pos)[0]))
        pos += 2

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
        _facc, fn, fd = struct.unpack_from(">HHH", data, pos)
        pos += 6
        fields.add((utf8(fn), utf8(fd)))
        pos = skip_attrs(pos)

    methods = set()
    mcount = struct.unpack_from(">H", data, pos)[0]
    pos += 2
    for _ in range(mcount):
        _macc, mn, md = struct.unpack_from(">HHH", data, pos)
        pos += 6
        methods.add((utf8(mn), utf8(md)))
        pos = skip_attrs(pos)

    return cls_name(this_cls), cls_name(super_cls), ifaces, fields, methods


def load_api30(jar_path: str):
    classes = {}
    with zipfile.ZipFile(jar_path, "r") as z:
        for name in z.namelist():
            if name.endswith(".class"):
                c, s, ifs, f, m = parse_classfile(z.read(name))
                if c:
                    classes[c] = {"super": s, "ifaces": ifs, "fields": f, "methods": m}

    rm, rf = {}, {}

    def resolve(c, visited):
        if c in rm:
            return rm[c], rf[c]
        if c in visited or c not in classes:
            return set(), set()
        visited.add(c)
        info = classes[c]
        ms, fs = set(info["methods"]), set(info["fields"])
        if info["super"]:
            a, b = resolve(info["super"], visited)
            ms |= a
            fs |= b
        for x in info["ifaces"]:
            a, b = resolve(x, visited)
            ms |= a
            fs |= b
        rm[c], rf[c] = ms, fs
        return ms, fs

    for c in list(classes):
        resolve(c, set())
    return classes, rm, rf


def replace_global_invokes(text: str, stats: dict) -> str:
    for old_sig, new_sig, is_static in GLOBAL_INVOKE_REPLACEMENTS:
        escaped = re.escape(old_sig)
        if is_static:
            pattern = re.compile(r"invoke-static(/range)?\s+(\{[^}]+\}),\s*" + escaped)
        else:
            pattern = re.compile(r"invoke-(?:virtual|direct|interface|super)(/range)?\s+(\{[^}]+\}),\s*" + escaped)

        def _sub(m, new_sig=new_sig):
            stats[old_sig] = stats.get(old_sig, 0) + 1
            return f"invoke-static{m.group(1) or ''} {m.group(2)}, {new_sig}"

        text = pattern.sub(_sub, text)
    return text


def return_insns(ret_type: str) -> str:
    if ret_type == "V":
        return "return-void"
    if ret_type in ("Z", "B", "S", "C", "I"):
        return "const/4 v0, 0x0\n    return v0"
    if ret_type == "J":
        return "const-wide/16 v0, 0\n    return-wide v0"
    if ret_type == "F":
        return "const/4 v0, 0x0\n    int-to-float v0, v0\n    return v0"
    if ret_type == "D":
        return "const-wide/16 v0, 0\n    long-to-double v0, v0\n    return-wide v0"
    return "const/4 v0, 0x0\n    return-object v0"


def split_methods(text: str):
    starts = [m.start() for m in re.finditer(r"^\.method\s", text, re.MULTILINE)]
    ends = [m.start() for m in re.finditer(r"^\.end method\s*$", text, re.MULTILINE)]
    blocks = []
    for s in starts:
        e = next((x for x in ends if x > s), len(text))
        e = text.find("\n", e)
        e = len(text) if e == -1 else e + 1
        hdr = text[s : text.find("\n", s)]
        blocks.append((s, e, hdr, text[s:e]))
    return blocks


def min_api_for_body(body: str, api30_classes, api30_methods, api30_fields) -> int:
    """Compute minimum Android API required by all framework refs in smali body."""
    missing_api = 0
    # Method references: Linvoke-*/{...}, Lpkg/Class;->method(params)ret
    for m in re.finditer(r"L(android/[\w/$]+);->([\w$]+)\(([^)]*)\)(\S+)", body):
        cls = m.group(1)
        if cls.startswith(("android/support/", "androidx/")):
            continue
        name, params, ret = m.group(2), m.group(3), m.group(4)
        if cls not in api30_classes:
            missing_api = max(missing_api, 31)
        elif (name, f"({params}){ret}") not in api30_methods[cls]:
            missing_api = max(missing_api, 31)
    # Field references: Lpkg/Class;->field:Type  (exclude method descriptors containing ')')
    for m in re.finditer(r"L(android/[\w/$]+);->([\w$]+):(\S+)", body):
        cls = m.group(1)
        if cls.startswith(("android/support/", "androidx/")):
            continue
        name, ftype = m.group(2), m.group(3)
        if ")" in ftype:
            continue
        if cls not in api30_classes:
            missing_api = max(missing_api, 31)
        elif (name, ftype) not in api30_fields[cls]:
            missing_api = max(missing_api, 31)
    # Type references: new-instance, check-cast, const-class, .local, .param etc.
    for m in re.finditer(r"\bL(android/[\w/$]+);", body):
        cls = m.group(1)
        if cls.startswith(("android/support/", "androidx/")):
            continue
        if cls not in api30_classes:
            missing_api = max(missing_api, 31)
    # R8 API-model reflection outlines: call newer Android APIs reflectively
    if "ExternalSyntheticApiModelOutline" in body:
        missing_api = max(missing_api, 31)
    return missing_api


def patch_method(body: str, hdr: str, min_api: int, label_id: int):
    m = re.match(r"\.method\s+[^\n]*\)([^\s]+)", hdr)
    if not m:
        return body, False
    ret_type = m.group(1)

    lines = body.splitlines(keepends=True)
    locals_idx, locals_val = None, 0
    reg_idx, reg_val = None, 0
    for i, ln in enumerate(lines):
        s = ln.strip()
        if s.startswith(".locals "):
            locals_idx, locals_val = i, int(s.split()[1])
            break
        if s.startswith(".registers "):
            reg_idx, reg_val = i, int(s.split()[1])
            break

    if locals_idx is not None:
        if locals_val < 1:
            lines[locals_idx] = "    .locals 1\n"
        insert_at = locals_idx + 1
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
    elif reg_idx is not None:
        params = 0 if " static " in hdr else 1
        mparams = re.search(r"\(((.*?))\)", hdr)
        if mparams:
            for ch in mparams.group(1):
                params += 2 if ch in "JD" else 1
        locals_count = max(1, reg_val - params)
        lines[reg_idx] = f"    .locals {locals_count}\n"
        insert_at = reg_idx + 1
        while insert_at < len(lines):
            st = lines[insert_at].strip()
            if st.startswith((".param ", ".prologue", ".line ", ".local ", ".restart ")) or st == "":
                insert_at += 1
                continue
            break
    else:
        return body, False

    check = f"isAtLeast{min_api}"
    insns = (
        f"    invoke-static {{}}, Lagmod/Compat;->{check}()Z\n"
        f"    move-result v0\n"
        f"    if-nez v0, :agmod_ok_{label_id}\n"
        f"    {return_insns(ret_type)}\n"
        f"    :agmod_ok_{label_id}\n"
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
    parser.add_argument("--android-jar", required=True)
    args = parser.parse_args()

    api30_classes, api30_methods, api30_fields = load_api30(args.android_jar)
    print(f"[patch_smali] Loaded {len(api30_classes)} API30 classes")

    global_stats = {}
    guard_stats = {}
    label_id = 0

    for d in args.smali_dirs:
        for root, _dirs, files in os.walk(d):
            for fn in files:
                if not fn.endswith(".smali") or fn.startswith("Compat"):
                    continue
                path = os.path.join(root, fn)
                with open(path, "r", encoding="utf-8") as f:
                    orig = f.read()

                text = replace_global_invokes(orig, global_stats)
                blocks = split_methods(text)
                changed = text != orig
                new_text = text
                offset = 0

                for start, end, hdr, body in blocks:
                    if "Lagmod/Compat;->isAtLeast" in body:
                        continue
                    need_api = min_api_for_body(body, api30_classes, api30_methods, api30_fields)
                    if need_api == 0:
                        continue
                    if need_api > 35:
                        # array data payloads / false positives -> cap to 35
                        need_api = 35
                    label_id += 1
                    patched_body, ok = patch_method(body, hdr, need_api, label_id)
                    if ok:
                        abs_start, abs_end = offset + start, offset + end
                        new_text = new_text[:abs_start] + patched_body + new_text[abs_end:]
                        offset += len(patched_body) - len(body)
                        key = f"API{need_api}"
                        guard_stats[key] = guard_stats.get(key, 0) + 1
                        changed = True

                if changed:
                    with open(path, "w", encoding="utf-8") as f:
                        f.write(new_text)

    print(f"[patch_smali] Global Compat replacements:")
    for k, v in sorted(global_stats.items()):
        print(f"  {v:3d}x {k}")
    print(f"[patch_smali] Method-level SDK_INT guards: {guard_stats}")


if __name__ == "__main__":
    main()
