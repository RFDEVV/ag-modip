#!/usr/bin/env python3
"""Patch disassembled Smali directories (classes..classes4) to backport Android 12-15
API calls to Android 11 (API 30) safely using Lagmod/Compat; and SDK_INT guards."""

import argparse
import os
import re
import sys

# (smali_invoke_target, compat_target, is_static_in_original)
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

GAP = r"(?:[ \t]*\n|[ \t]*\.line[^\n]*\n)*"


def replace_global_invokes(text: str, stats: dict) -> str:
    for old_sig, new_sig, is_static in GLOBAL_INVOKE_REPLACEMENTS:
        escaped = re.escape(old_sig)
        if is_static:
            pattern = re.compile(r"invoke-static(/range)?\s*(\{[^}]+\}),\s*" + escaped)
        else:
            pattern = re.compile(r"invoke-(?:virtual|direct|interface|super)(/range)?\s*(\{[^}]+\}),\s*" + escaped)

        def _sub(m):
            rng = m.group(1) or ""
            regs = m.group(2)
            stats[old_sig] = stats.get(old_sig, 0) + 1
            return f"invoke-static{rng} {regs}, {new_sig}"

        text = pattern.sub(_sub, text)
    return text


def guard_method_entry(text: str, method_header_regex: str, compat_check: str, ret_insn: str, tag: str) -> tuple[str, int]:
    """Insert an early return guard right after `.locals`/`.registers`/`.param` in matching method."""
    pat = re.compile(
        r"(" + method_header_regex + r"\n"
        r"(?:[ \t]*\.(?:locals|registers|param|annotation)[^\n]*\n"
        r"|[ \t]*\.annotation[\s\S]*?\.end annotation\n"
        r"|[ \t]*\.prologue[^\n]*\n"
        r"|[ \t]*\.line[^\n]*\n"
        r"|[ \t]*\n)*)"
    )
    count = 0

    def _sub(m):
        nonlocal count
        count += 1
        lbl = f"agmod_ok_{tag}_{count}"
        guard = (
            f"    invoke-static {{}}, Lagmod/Compat;->{compat_check}()Z\n"
            f"    move-result v0\n"
            f"    if-eqz v0, :{lbl}\n"
            f"    {ret_insn}\n"
            f"    :{lbl}\n"
        )
        return m.group(1) + guard

    return pat.sub(_sub, text), count


def patch_specific_files(smali_dirs: list[str]) -> dict:
    applied = {}

    def find_file(rel_path: str):
        for d in smali_dirs:
            cand = os.path.join(d, rel_path)
            if os.path.exists(cand):
                return cand
        return None

    # 1. MobileMainActivity.onCreate: guard getSplashScreen + Ljyv + setOnExitAnimationListener
    p = find_file("com/google/android/apps/antigravity/mobile/MobileMainActivity.smali")
    if not p:
        raise FileNotFoundError("MobileMainActivity.smali not found")
    with open(p, "r", encoding="utf-8") as f:
        s = f.read()
    splash_pat = re.compile(
        r"([ \t]*invoke-virtual \{([vp]\d+)\}, Lcv;->getSplashScreen\(\)Landroid/window/SplashScreen;\n"
        + GAP
        + r"[ \t]*move-result-object ([vp]\d+)\n"
        + GAP
        + r"[ \t]*new-instance [vp]\d+, Ljyv;\n"
        + GAP
        + r"[ \t]*iget-object [vp]\d+, \2, Lcom/google/android/apps/antigravity/mobile/MobileMainActivity;->D:Ljyw;\n"
        + GAP
        + r"[ \t]*invoke-direct \{[^}]+\}, Ljyv;-><init>\(Ljyw;\)V\n"
        + GAP
        + r"[ \t]*invoke-interface \{[^}]+\}, Landroid/window/SplashScreen;->setOnExitAnimationListener\(Landroid/window/SplashScreen\$OnExitAnimationListener;\)V)"
    )
    m = splash_pat.search(s)
    if not m:
        raise RuntimeError("Failed to match SplashScreen block in MobileMainActivity.smali")
    reg = m.group(3)
    s = (
        s[: m.start()]
        + f"    invoke-static {{}}, Lagmod/Compat;->isAtLeast31()Z\n"
        + f"    move-result {reg}\n"
        + f"    if-eqz {reg}, :agmod_skip_splash\n"
        + m.group(1)
        + "\n    :agmod_skip_splash"
        + s[m.end() :]
    )
    with open(p, "w", encoding="utf-8") as f:
        f.write(s)
    applied["MobileMainActivity.onCreate_splash"] = 1

    # 2. Llr.smali -> onCreate: guard getOnBackInvokedDispatcher + Lcoh;->v
    p = find_file("lr.smali")
    if not p:
        raise FileNotFoundError("lr.smali not found")
    with open(p, "r", encoding="utf-8") as f:
        s = f.read()
    lr_pat = re.compile(
        r"([ \t]*invoke-virtual \{([vp]\d+)\}, Llr;->h\(\)Lcoh;\n"
        + GAP
        + r"[ \t]*move-result-object ([vp]\d+)\n"
        + GAP
        + r"[ \t]*invoke-virtual \{\2\}, Llr;->getOnBackInvokedDispatcher\(\)Landroid/window/OnBackInvokedDispatcher;\n"
        + GAP
        + r"[ \t]*move-result-object [vp]\d+\n"
        + GAP
        + r"[ \t]*invoke-virtual \{[^}]+\}, Ljava/lang/Object;->getClass\(\)Ljava/lang/Class;\n"
        + GAP
        + r"[ \t]*invoke-virtual \{[^}]+\}, Lcoh;->v\(Landroid/window/OnBackInvokedDispatcher;\)V)"
    )
    m = lr_pat.search(s)
    if not m:
        raise RuntimeError("Failed to match OnBackInvoked block in lr.smali")
    reg = m.group(3)
    s = (
        s[: m.start()]
        + f"    invoke-static {{}}, Lagmod/Compat;->isAtLeast33()Z\n"
        + f"    move-result {reg}\n"
        + f"    if-eqz {reg}, :agmod_skip_lr_back\n"
        + m.group(1)
        + "\n    :agmod_skip_lr_back"
        + s[m.end() :]
    )
    with open(p, "w", encoding="utf-8") as f:
        f.write(s)
    applied["Llr.onCreate_back"] = 1

    # 3. Lmd.smali -> a(Lgbj;Lgbc;)V: guard Llq->getOnBackInvokedDispatcher + Lcoh;->v
    p = find_file("md.smali")
    if not p:
        raise FileNotFoundError("md.smali not found")
    with open(p, "r", encoding="utf-8") as f:
        s = f.read()
    md_pat = re.compile(
        r"([ \t]*iget-object ([vp]\d+), p0, Lmd;->a:Ljava/lang/Object;\n"
        + GAP
        + r"(?:[ \t]*check-cast [vp]\d+, Lcoh;\n" + GAP + r")?"
        + r"[ \t]*iget-object [vp]\d+, p0, Lmd;->b:Ljava/lang/Object;\n"
        + GAP
        + r"(?:[ \t]*check-cast [vp]\d+, Llq;\n" + GAP + r")?"
        + r"[ \t]*invoke-virtual \{[^}]+\}, Llq;->getOnBackInvokedDispatcher\(\)Landroid/window/OnBackInvokedDispatcher;\n"
        + GAP
        + r"[ \t]*move-result-object [vp]\d+\n"
        + GAP
        + r"[ \t]*invoke-virtual \{[^}]+\}, Ljava/lang/Object;->getClass\(\)Ljava/lang/Class;\n"
        + GAP
        + r"[ \t]*invoke-virtual \{[^}]+\}, Lcoh;->v\(Landroid/window/OnBackInvokedDispatcher;\)V)"
    )
    m = md_pat.search(s)
    if not m:
        raise RuntimeError("Failed to match OnBackInvoked block in md.smali")
    reg = m.group(2)
    s = (
        s[: m.start()]
        + f"    invoke-static {{}}, Lagmod/Compat;->isAtLeast33()Z\n"
        + f"    move-result {reg}\n"
        + f"    if-eqz {reg}, :agmod_skip_md_back\n"
        + m.group(1)
        + "\n    :agmod_skip_md_back"
        + s[m.end() :]
    )
    with open(p, "w", encoding="utf-8") as f:
        f.write(s)
    applied["Lmd.a_back"] = 1

    # 4. Ldk.smali -> R(Window) and E()
    p = find_file("dk.smali")
    if not p:
        raise FileNotFoundError("dk.smali not found")
    with open(p, "r", encoding="utf-8") as f:
        s = f.read()
    dk_pat = re.compile(
        r"([ \t]*invoke-virtual \{([vp]\d+)\}, Landroid/app/Activity;->getOnBackInvokedDispatcher\(\)Landroid/window/OnBackInvokedDispatcher;\n"
        + GAP
        + r"[ \t]*move-result-object ([vp]\d+)\n"
        + GAP
        + r"[ \t]*iput-object \3, p0, Ldk;->ac:Landroid/window/OnBackInvokedDispatcher;)"
    )
    m = dk_pat.search(s)
    if not m:
        raise RuntimeError("Failed to match getOnBackInvokedDispatcher in dk.smali")
    reg = m.group(3)
    s = (
        s[: m.start()]
        + f"    invoke-static {{}}, Lagmod/Compat;->isAtLeast33()Z\n"
        + f"    move-result {reg}\n"
        + f"    if-eqz {reg}, :agmod_skip_dk_back\n"
        + m.group(1)
        + "\n    :agmod_skip_dk_back"
        + s[m.end() :]
    )
    s, c = guard_method_entry(s, r"\.method public final E\(\)V", "isAtLeast33", "return-void", "dk_e")
    if c == 0:
        s, c = guard_method_entry(s, r"\.method [^\n]* E\(\)V", "isAtLeast33", "return-void", "dk_e")
    assert c > 0, "Failed to guard Ldk;->E()V"
    with open(p, "w", encoding="utf-8") as f:
        f.write(s)
    applied["Ldk.R_E_back"] = c

    # 5. Toolbar.smali -> t()V
    p = find_file("android/support/v7/widget/Toolbar.smali")
    if p:
        with open(p, "r", encoding="utf-8") as f:
            s = f.read()
        s, c = guard_method_entry(s, r"\.method [^\n]* t\(\)V", "isAtLeast33", "return-void", "toolbar_t")
        assert c > 0, "Failed to guard Toolbar;->t()V"
        with open(p, "w", encoding="utf-8") as f:
            f.write(s)
        applied["Toolbar.t"] = c

    # 6. Lhny.smali -> e(Z)V
    p = find_file("hny.smali")
    if p:
        with open(p, "r", encoding="utf-8") as f:
            s = f.read()
        s, c = guard_method_entry(s, r"\.method [^\n]* e\(Z\)V", "isAtLeast33", "return-void", "hny_e")
        assert c > 0, "Failed to guard Lhny;->e(Z)V"
        with open(p, "w", encoding="utf-8") as f:
            f.write(s)
        applied["Lhny.e"] = c

    # 7. Lfke.smali -> onAttachedToWindow()V: nullify findOnBackInvokedDispatcher on API < 33
    p = find_file("fke.smali")
    if p:
        with open(p, "r", encoding="utf-8") as f:
            s = f.read()
        fke_pat = re.compile(
            r"([ \t]*invoke-virtual \{([vp]\d+)\}, [^\s]+->findOnBackInvokedDispatcher\(\)Landroid/window/OnBackInvokedDispatcher;\n"
            + GAP
            + r"[ \t]*move-result-object ([vp]\d+))"
        )
        m = fke_pat.search(s)
        assert m, "Failed to match findOnBackInvokedDispatcher in fke.smali"
        reg = m.group(3)
        s = (
            s[: m.start()]
            + f"    invoke-static {{}}, Lagmod/Compat;->isAtLeast33()Z\n"
            + f"    move-result {reg}\n"
            + f"    if-eqz {reg}, :agmod_null_fke\n"
            + m.group(1)
            + f"\n    goto :agmod_done_fke\n    :agmod_null_fke\n    const/4 {reg}, 0x0\n    :agmod_done_fke"
            + s[m.end() :]
        )
        with open(p, "w", encoding="utf-8") as f:
            f.write(s)
        applied["Lfke.onAttachedToWindow"] = 1

    # 8. Layl.smali -> c(ZLandroid/view/View;)V: nullify getRootSurfaceControl on API < 33
    p = find_file("ayl.smali")
    if p:
        with open(p, "r", encoding="utf-8") as f:
            s = f.read()
        ayl_pat = re.compile(
            r"([ \t]*invoke-virtual \{([vp]\d+)\}, Landroid/view/View;->getRootSurfaceControl\(\)Landroid/view/AttachedSurfaceControl;\n"
            + GAP
            + r"[ \t]*move-result-object ([vp]\d+))"
        )
        m = ayl_pat.search(s)
        assert m, "Failed to match getRootSurfaceControl in ayl.smali"
        reg = m.group(3)
        s = (
            s[: m.start()]
            + f"    invoke-static {{}}, Lagmod/Compat;->isAtLeast33()Z\n"
            + f"    move-result {reg}\n"
            + f"    if-eqz {reg}, :agmod_null_ayl\n"
            + m.group(1)
            + f"\n    goto :agmod_done_ayl\n    :agmod_null_ayl\n    const/4 {reg}, 0x0\n    :agmod_done_ayl"
            + s[m.end() :]
        )
        with open(p, "w", encoding="utf-8") as f:
            f.write(s)
        applied["Layl.c"] = 1

    # 9. Lqgh.smali -> <init>: guard getAttributionSource() + Lqmw;-><init> on API < 31
    p = find_file("qgh.smali")
    if p:
        with open(p, "r", encoding="utf-8") as f:
            s = f.read()
        qgh_pat = re.compile(
            r"([ \t]*invoke-virtual \{([vp]\d+)\}, Landroid/content/Context;->getAttributionSource\(\)Landroid/content/AttributionSource;\n"
            + GAP
            + r"[ \t]*move-result-object ([vp]\d+)\n"
            + GAP
            + r"[ \t]*new-instance ([vp]\d+), Lqmw;\n"
            + GAP
            + r"[ \t]*invoke-direct \{\4, \3\}, Lqmw;-><init>\(Landroid/content/AttributionSource;\)V\n"
            + GAP
            + r"[ \t]*iput-object \4, p0, Lqgh;->d:Lqmw;)"
        )
        m = qgh_pat.search(s)
        assert m, "Failed to match getAttributionSource in qgh.smali"
        reg = m.group(3)
        s = (
            s[: m.start()]
            + f"    invoke-static {{}}, Lagmod/Compat;->isAtLeast31()Z\n"
            + f"    move-result {reg}\n"
            + f"    if-eqz {reg}, :agmod_skip_attr\n"
            + m.group(1)
            + "\n    :agmod_skip_attr"
            + s[m.end() :]
        )
        with open(p, "w", encoding="utf-8") as f:
            f.write(s)
        applied["Lqgh.<init>"] = 1

    # 10. Leib.smali -> n(Legl;)V (RenderEffect API 31)
    p = find_file("eib.smali")
    if p:
        with open(p, "r", encoding="utf-8") as f:
            s = f.read()
        s, c = guard_method_entry(s, r"\.method [^\n]* n\(Legl;\)V", "isAtLeast31", "return-void", "eib_n")
        assert c > 0, "Failed to guard Leib;->n(Legl;)V"
        with open(p, "w", encoding="utf-8") as f:
            f.write(s)
        applied["Leib.n"] = c

    # 11. Levh.smali -> k(Display, I)Lfrx; (RoundedCorner API 31)
    p = find_file("evh.smali")
    if p:
        with open(p, "r", encoding="utf-8") as f:
            s = f.read()
        s, c = guard_method_entry(s, r"\.method [^\n]* k\(Landroid/view/Display;I\)Lfrx;", "isAtLeast31", "const/4 v0, 0x0\n    return-object v0", "evh_k")
        assert c > 0, "Failed to guard Levh;->k"
        with open(p, "w", encoding="utf-8") as f:
            f.write(s)
        applied["Levh.k"] = c

    # 12. BottomSheetBehavior.smali -> aM()F and ba(FLandroid/view/RoundedCorner;)F
    p = find_file("com/google/android/material/bottomsheet/BottomSheetBehavior.smali")
    if p:
        with open(p, "r", encoding="utf-8") as f:
            s = f.read()
        s, c1 = guard_method_entry(s, r"\.method [^\n]* aM\(\)F", "isAtLeast31", "const/4 v0, 0x0\n    return v0", "bs_am")
        s, c2 = guard_method_entry(s, r"\.method [^\n]* ba\(FLandroid/view/RoundedCorner;\)F", "isAtLeast31", "return p1", "bs_ba")
        assert c1 > 0 and c2 > 0, f"Failed to guard BottomSheetBehavior ({c1}, {c2})"
        with open(p, "w", encoding="utf-8") as f:
            f.write(s)
        applied["BottomSheetBehavior.aM_ba"] = c1 + c2

    # 13. Leuf.smali -> onScrollCaptureSearch & Leyg.smali -> onScrollCaptureStart (API 31)
    p = find_file("euf.smali")
    if p:
        with open(p, "r", encoding="utf-8") as f:
            s = f.read()
        s, c = guard_method_entry(s, r"\.method [^\n]* onScrollCaptureSearch\(Landroid/graphics/Rect;Landroid/graphics/Point;Ljava/util/function/Consumer;\)V", "isAtLeast31", "return-void", "euf_sc")
        assert c > 0, "Failed to guard Leuf;->onScrollCaptureSearch"
        with open(p, "w", encoding="utf-8") as f:
            f.write(s)
        applied["Leuf.onScrollCaptureSearch"] = c

    p = find_file("eyg.smali")
    if p:
        with open(p, "r", encoding="utf-8") as f:
            s = f.read()
        s, c = guard_method_entry(s, r"\.method [^\n]* onScrollCaptureStart\(Landroid/view/ScrollCaptureSession;Landroid/os/CancellationSignal;Ljava/lang/Runnable;\)V", "isAtLeast31", "return-void", "eyg_sc")
        assert c > 0, "Failed to guard Leyg;->onScrollCaptureStart"
        with open(p, "w", encoding="utf-8") as f:
            f.write(s)
        applied["Leyg.onScrollCaptureStart"] = c

    # 14. Lgtc.smali -> a(MediaCodec)V and b(I)V (LoudnessCodecController API 35)
    p = find_file("gtc.smali")
    if p:
        with open(p, "r", encoding="utf-8") as f:
            s = f.read()
        s, c1 = guard_method_entry(s, r"\.method [^\n]* a\(Landroid/media/MediaCodec;\)V", "isAtLeast35", "return-void", "gtc_a")
        s, c2 = guard_method_entry(s, r"\.method [^\n]* b\(I\)V", "isAtLeast35", "return-void", "gtc_b")
        assert c1 > 0 and c2 > 0, f"Failed to guard Lgtc ({c1}, {c2})"
        with open(p, "w", encoding="utf-8") as f:
            f.write(s)
        applied["Lgtc.a_b"] = c1 + c2

    return applied


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--smali-dirs", nargs="+", required=True)
    args = parser.parse_args()

    global_stats = {}
    file_count = 0
    for d in args.smali_dirs:
        for root, _dirs, files in os.walk(d):
            for fn in files:
                if not fn.endswith(".smali"):
                    continue
                if fn.startswith("Compat"):
                    continue
                path = os.path.join(root, fn)
                with open(path, "r", encoding="utf-8") as f:
                    orig = f.read()
                patched = replace_global_invokes(orig, global_stats)
                if patched != orig:
                    with open(path, "w", encoding="utf-8") as f:
                        f.write(patched)
                    file_count += 1

    specific_stats = patch_specific_files(args.smali_dirs)
    print(f"[patch_smali] Modified {file_count} files with global Compat replacements:")
    for k, v in sorted(global_stats.items()):
        print(f"  {v:3d}x {k}")
    print("[patch_smali] Specific block/method guards applied:")
    for k, v in sorted(specific_stats.items()):
        print(f"  {v:3d}x {k}")


if __name__ == "__main__":
    main()
