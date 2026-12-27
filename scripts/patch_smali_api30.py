#!/usr/bin/env python3
"""Backport Android 12-15 framework API calls in Smali to Android 11 (API 30).

1. Replace framework API 33/34 invokes with Lagmod/Compat shims (internal SDK_INT checks).
2. Insert SDK_INT early-return guards in any method that still calls a framework API
   unavailable on API 30, using the method's return descriptor for safe returns.
"""

import argparse
import os
import re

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

# Unsafe framework APIs still needing a method-level SDK_INT guard, mapped to min API.
UNSAFE_APIS = {
    31: [
        "Lcv;->getSplashScreen()",
        "Landroid/window/SplashScreen;->setOnExitAnimationListener(",
        "Landroid/graphics/RenderEffect;->createOffsetEffect(",
        "Landroid/graphics/RenderEffect;->createBlurEffect(",
        "Landroid/graphics/RenderNode;->setRenderEffect(",
        "Landroid/view/Display;->getRoundedCorner(",
        "Landroid/view/WindowInsets;->getRoundedCorner(",
        "Landroid/view/RoundedCorner;->",
        "Landroid/view/ScrollCaptureTarget;",
        "Landroid/view/ScrollCaptureSession;->getSurface(",
        "Landroid/content/Context;->getAttributionSource(",
        "Landroid/view/View;->getRootSurfaceControl(",
        "Landroid/view/AttachedSurfaceControl;->applyTransactionOnDraw(",
        "Lami$$ExternalSyntheticApiModelOutline0;->",
        "Laco$$ExternalSyntheticApiModelOutline0;->",
        "Lcom/google/android/material/bottomsheet/BottomSheetBehavior;->aM()F",
        "Lcom/google/android/material/bottomsheet/BottomSheetBehavior;->ba(",
        "Landroid/media/metrics/MediaMetricsManager;",
    ],
    33: [
        "Lcoh;->v(Landroid/window/OnBackInvokedDispatcher;)V",
        "Landroid/app/Activity;->getOnBackInvokedDispatcher(",
        "Landroid/view/View;->findOnBackInvokedDispatcher(",
        "Landroid/window/OnBackInvokedDispatcher;->",
        "Landroid/content/pm/PackageManager;->getInstallSourceInfo(",
        "Landroid/content/pm/InstallSourceInfo;->",
        "Landroid/content/pm/PackageManager;->getInstallerPackageName(",
    ],
    35: [
        "Laci$$ExternalSyntheticApiModelOutline0;->m(",
        "Landroid/media/LoudnessCodecController;",
    ],
}

METHOD_RE = re.compile(r"^\.method\s+(.*)$", re.MULTILINE)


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
    """Return list of (start, end, header_line, body) for each .method ... .end method block."""
    starts = [m.start() for m in re.finditer(r"^\.method\s", text, re.MULTILINE)]
    ends = [m.start() for m in re.finditer(r"^\.end method\s*$", text, re.MULTILINE)]
    blocks = []
    for s in starts:
        e = next((x for x in ends if x > s), len(text))
        e = text.find("\n", e)
        if e == -1:
            e = len(text)
        else:
            e += 1
        hdr = text[s : text.find("\n", s)]
        blocks.append((s, e, hdr, text[s:e]))
    return blocks


def patch_method(body: str, hdr: str, min_api: int, label_id: int) -> tuple[str, bool]:
    """Insert SDK_INT guard into one smali method body."""
    m = re.match(r"\.method\s+[^\n]*\)([^\s]+)", hdr)
    if not m:
        return body, False
    ret_type = m.group(1)

    lines = body.splitlines(keepends=True)
    locals_idx = None
    locals_val = 0
    reg_idx = None
    reg_val = 0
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
        # Advance past .param / .annotation / .prologue / .line directives before first instruction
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
        # Convert .registers N to .locals (N - parameter_count), ensuring >= 1 local
        params = 1 if " static " not in hdr else 0
        for ch in re.search(r"\(((.*?))\)", hdr).group(1):
            if ch == "J" or ch == "D":
                params += 2
            else:
                params += 1
        locals_count = max(1, reg_val - params)
        lines[reg_idx] = f"    .locals {locals_count}\n"
        insert_at = reg_idx + 1
        while insert_at < len(lines):
            st = lines[insert_at].strip()
            if st.startswith((".param ", ".prologue", ".line ", ".local ")) or st == "":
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
        # For constructors, insert guard immediately AFTER super.<init> call
        for i, ln in enumerate(lines):
            if "invoke-direct" in ln and ";-><init>()V" in ln:
                lines.insert(i + 1, insns)
                return "".join(lines), True
        # Fallback: after first invoke-direct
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
    args = parser.parse_args()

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
                    best_api = None
                    for api, sigs in UNSAFE_APIS.items():
                        if any(sig in body for sig in sigs):
                            best_api = api if best_api is None else max(best_api, api)
                    if best_api is None:
                        continue
                    if "Lagmod/Compat;->isAtLeast" in body:
                        continue
                    label_id += 1
                    patched_body, ok = patch_method(body, hdr, best_api, label_id)
                    if ok:
                        abs_start = offset + start
                        abs_end = offset + end
                        new_text = new_text[:abs_start] + patched_body + new_text[abs_end:]
                        offset += len(patched_body) - len(body)
                        key = f"API{best_api}"
                        guard_stats[key] = guard_stats.get(key, 0) + 1
                        changed = True

                if changed:
                    with open(path, "w", encoding="utf-8") as f:
                        f.write(new_text)

    print(f"[patch_smali_api30] Global Compat replacements:")
    for k, v in sorted(global_stats.items()):
        print(f"  {v:3d}x {k}")
    print(f"[patch_smali_api30] Method-level SDK_INT guards: {guard_stats}")


if __name__ == "__main__":
    main()
