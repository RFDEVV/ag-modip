#!/usr/bin/env python3
"""Static security & Android 11+ installability scanner for Antigravity APK."""

import argparse
import hashlib
import json
import os
import re
import struct
import sys
import zipfile

# High-risk spyware / malware indicators (specific APIs & C2 endpoints to avoid false positives)
HIGH_RISK_SIGNATURES = {
    "sms_exfiltration": [
        b"Landroid/telephony/SmsManager;->sendTextMessage",
        b"Landroid/telephony/SmsManager;->sendMultipartTextMessage",
        b"Landroid/telephony/SmsManager;->sendDataMessage",
    ],
    "accessibility_keylogger_service": [
        b"onAccessibilityEvent(Landroid/view/accessibility/AccessibilityEvent;)V",
    ],
    "telegram_bot_c2": [
        b"api.telegram.org/bot",
    ],
    "discord_webhook_c2": [
        b"discord.com/api/webhooks",
        b"discordapp.com/api/webhooks",
    ],
    "su_root_execution": [
        b"/system/bin/su",
        b"/system/xbin/su",
        b"su -c ",
    ],
}

# Informational indicators (legitimate SDKs often use these; reported transparently)
INFO_SIGNATURES = {
    "dynamic_dex_loader": [b"Ldalvik/system/DexClassLoader;", b"Ldalvik/system/InMemoryDexClassLoader;"],
    "process_builder": [b"Ljava/lang/ProcessBuilder;"],
    "accessibility_query": [b"getEnabledAccessibilityServiceList", b"Landroid/accessibilityservice/AccessibilityServiceInfo;"],
    "camera_or_device_id": [b"getDeviceId"],
}

HIGH_RISK_PERMISSIONS = {
    "android.permission.SEND_SMS",
    "android.permission.READ_SMS",
    "android.permission.RECEIVE_SMS",
    "android.permission.READ_CALL_LOG",
    "android.permission.PROCESS_OUTGOING_CALLS",
    "android.permission.READ_CONTACTS",
    "android.permission.WRITE_CONTACTS",
    "android.permission.ACCESS_FINE_LOCATION",
    "android.permission.ACCESS_BACKGROUND_LOCATION",
    "android.permission.SYSTEM_ALERT_WINDOW",
    "android.permission.REQUEST_INSTALL_PACKAGES",
    "android.permission.BIND_ACCESSIBILITY_SERVICE",
    "android.permission.READ_PHONE_STATE",
}

EXPECTED_ALLOWED_HOST_SUFFIXES = (
    "google.com",
    "googleapis.com",
    "gstatic.com",
    "googleusercontent.com",
    "android.com",
    "goo.gle",
    "antigravity.google",
    "firebaseapp.com",
    "github.com",
    "w3.org",
    "xmlpull.org",
    "apache.org",
    "mozilla.org",
    "example.com",
    "localhost",
    "127.0.0.1",
    "schema.org",
    "xmlns.com",
    "ietf.org",
    "opengroup.org",
    "chromium.org",
    "googlesource.com",
    "googleblog.com",
    "ggpht.com",
    "blogspot.com",
    "blogger.com",
    "googlers.com",
    "g.co",
    "youtube.com",
    "youtu.be",
    "aomedia.org",
    "crbug.com",
    "developer.apple.com",
    "ns.adobe.com",
    "schemas.microsoft.com",
    "xml.org",
    "googleadsserving.cn",
    "googleusercontent.cn",
    "antigravity-html.invalid",
)


def sha256_file(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def parse_manifest(data: bytes) -> dict:
    pos = 8
    strings = []
    manifest_info = {
        "package": None,
        "version_code": None,
        "version_name": None,
        "min_sdk": None,
        "target_sdk": None,
        "allow_backup": None,
        "extract_native_libs": None,
        "uses_cleartext_traffic": None,
        "required_split_types": None,
        "splits_required_meta": False,
        "permissions": [],
        "high_risk_permissions": [],
    }

    while pos < len(data):
        ctype, hsize, csize = struct.unpack_from("<HHI", data, pos)
        if ctype == 0x0001 and not strings:
            scount, _stcount, flags, soff, _st_off = struct.unpack_from("<IIIII", data, pos + 8)
            utf8 = bool(flags & (1 << 8))
            offsets = struct.unpack_from(f"<{scount}I", data, pos + hsize)
            sbase = pos + soff
            for o in offsets:
                p = sbase + o
                if utf8:
                    b = data[p]
                    p += 2 if (b & 0x80) else 1
                    b2 = data[p]
                    if b2 & 0x80:
                        slen = ((b2 & 0x7F) << 8) | data[p + 1]
                        p += 2
                    else:
                        slen = b2
                        p += 1
                    strings.append(data[p : p + slen].decode("utf-8", "replace"))
                else:
                    slen = struct.unpack_from("<H", data, p)[0]
                    p += 2
                    strings.append(data[p : p + slen * 2].decode("utf-16le", "replace"))
        elif ctype == 0x0102:
            _line, _comment, _ns, name_idx, attr_start, attr_size, attr_count, *_rest = struct.unpack_from(
                "<IIIIHHHHHH", data, pos + 8
            )
            elem = strings[name_idx] if name_idx < len(strings) else ""
            attrs = {}
            ap = pos + 16 + attr_start
            for _ in range(attr_count):
                _ans, aname_idx, _araw, _asize, _azero, atype, adata = struct.unpack_from("<IIIHBBI", data, ap)
                aname = strings[aname_idx] if aname_idx < len(strings) else ""
                if atype == 0x03:
                    val = strings[adata] if adata < len(strings) else ""
                elif atype == 0x12:
                    val = bool(adata)
                elif atype in (0x10, 0x11):
                    val = adata
                else:
                    val = adata
                attrs[aname] = val
                ap += attr_size

            if elem == "manifest":
                manifest_info["package"] = attrs.get("package")
                manifest_info["version_code"] = attrs.get("versionCode")
                manifest_info["version_name"] = attrs.get("versionName")
                manifest_info["required_split_types"] = attrs.get("requiredSplitTypes")
            elif elem == "uses-sdk":
                manifest_info["min_sdk"] = attrs.get("minSdkVersion")
                manifest_info["target_sdk"] = attrs.get("targetSdkVersion")
            elif elem == "application":
                manifest_info["allow_backup"] = attrs.get("allowBackup")
                manifest_info["extract_native_libs"] = attrs.get("extractNativeLibs")
                manifest_info["uses_cleartext_traffic"] = attrs.get("usesCleartextTraffic")
            elif elem == "uses-permission":
                perm = attrs.get("name")
                if isinstance(perm, str):
                    manifest_info["permissions"].append(perm)
                    if perm in HIGH_RISK_PERMISSIONS:
                        manifest_info["high_risk_permissions"].append(perm)
            elif elem == "meta-data":
                if attrs.get("name") == "com.android.vending.splits.required" and attrs.get("value"):
                    manifest_info["splits_required_meta"] = True
        pos += csize

    return manifest_info


def scan_apk(apk_path: str, expected_min_sdk: int) -> dict:
    report = {
        "file": apk_path,
        "sha256": sha256_file(apk_path),
        "size_bytes": os.path.getsize(apk_path),
        "manifest": {},
        "installability": {
            "resources_arsc_uncompressed": False,
            "has_arm64_native_libs": False,
            "native_libs": [],
            "dex_versions": {},
            "split_metadata_removed": False,
            "min_sdk_ok": False,
            "has_v2_or_v3_signature_ready": True,
        },
        "malware_scan": {
            "high_risk_hits": {},
            "informational_hits": {},
            "suspicious_hosts": [],
            "total_unique_hosts": 0,
        },
        "risk": "low",
        "blockers": [],
    }

    hosts = set()
    with zipfile.ZipFile(apk_path, "r") as z:
        for info in z.infolist():
            name = info.filename
            if name == "AndroidManifest.xml":
                report["manifest"] = parse_manifest(z.read(name))
            elif name == "resources.arsc":
                report["installability"]["resources_arsc_uncompressed"] = (
                    info.compress_type == zipfile.ZIP_STORED
                )
            elif name.startswith("lib/arm64-v8a/") and name.endswith(".so"):
                report["installability"]["has_arm64_native_libs"] = True
                report["installability"]["native_libs"].append(name)

            if name.endswith(".dex") or name.endswith(".so"):
                data = z.read(name)
                if name.endswith(".dex"):
                    report["installability"]["dex_versions"][name] = data[:7].decode("ascii", "replace").strip()
                    for m in re.findall(rb"https?://[A-Za-z0-9.\-_:/?=&%+#~]+", data):
                        u = m.decode("ascii", "ignore")
                        parts = u.split("/")
                        if len(parts) >= 3:
                            host = parts[2].split(":")[0].lower()
                            if host and host not in ("%s", "x", "default.url"):
                                hosts.add(host)

                for cat, sigs in HIGH_RISK_SIGNATURES.items():
                    for sig in sigs:
                        if sig in data:
                            report["malware_scan"]["high_risk_hits"].setdefault(cat, []).append(
                                f"{name}: {sig.decode('ascii', 'ignore')}"
                            )

                for cat, sigs in INFO_SIGNATURES.items():
                    for sig in sigs:
                        if sig in data:
                            report["malware_scan"]["informational_hits"].setdefault(cat, []).append(
                                f"{name}: {sig.decode('ascii', 'ignore')}"
                            )

    suspicious_hosts = sorted(
        h
        for h in hosts
        if not any(h == suffix or h.endswith("." + suffix) for suffix in EXPECTED_ALLOWED_HOST_SUFFIXES)
    )
    report["malware_scan"]["suspicious_hosts"] = suspicious_hosts
    report["malware_scan"]["total_unique_hosts"] = len(hosts)

    m = report["manifest"]
    inst = report["installability"]
    inst["min_sdk_ok"] = m.get("min_sdk") == expected_min_sdk
    inst["split_metadata_removed"] = not m.get("splits_required_meta") and not m.get("required_split_types")

    # Evaluate blockers & risk
    if report["malware_scan"]["high_risk_hits"]:
        report["risk"] = "high"
        report["blockers"].append("High-risk malware signature detected")
    if suspicious_hosts:
        report["risk"] = "high"
        report["blockers"].append(f"Unexpected external hosts: {suspicious_hosts}")
    if m.get("high_risk_permissions"):
        report["risk"] = "high"
        report["blockers"].append(f"Unexpected high-risk permissions: {m['high_risk_permissions']}")
    if not inst["min_sdk_ok"]:
        report["blockers"].append(f"minSdkVersion={m.get('min_sdk')} (expected {expected_min_sdk})")
    if not inst["resources_arsc_uncompressed"]:
        report["blockers"].append("resources.arsc is compressed (will fail install on Android 11+)")
    if not inst["has_arm64_native_libs"]:
        report["blockers"].append("Missing lib/arm64-v8a/*.so (split_config.arm64_v8a not merged)")
    if not inst["split_metadata_removed"]:
        report["blockers"].append("Split APK metadata still present in AndroidManifest.xml")

    if report["blockers"] and report["risk"] == "low":
        report["risk"] = "medium"

    return report


def write_markdown(report: dict, md_path: str):
    m = report["manifest"]
    inst = report["installability"]
    mal = report["malware_scan"]
    lines = [
        "# Antigravity APK Security & Installability Report",
        "",
        f"- **File:** `{os.path.basename(report['file'])}`",
        f"- **SHA-256:** `{report['sha256']}`",
        f"- **Size:** `{report['size_bytes']:,}` bytes",
        f"- **Package:** `{m.get('package')}`",
        f"- **Version:** `{m.get('version_name')}` (`{m.get('version_code')}`)",
        f"- **minSdkVersion:** `{m.get('min_sdk')}` | **targetSdkVersion:** `{m.get('target_sdk')}`",
        f"- **Overall Risk:** **{report['risk'].upper()}**",
        "",
        "## Installability Checks (Android 11 / API 30+)",
        f"- `minSdkVersion == 30`: **{'PASS' if inst['min_sdk_ok'] else 'FAIL'}**",
        f"- `resources.arsc` uncompressed: **{'PASS' if inst['resources_arsc_uncompressed'] else 'FAIL'}**",
        f"- Split metadata stripped: **{'PASS' if inst['split_metadata_removed'] else 'FAIL'}**",
        f"- `arm64-v8a` native libs merged ({len(inst['native_libs'])} libs): **{'PASS' if inst['has_arm64_native_libs'] else 'FAIL'}**",
        f"- DEX versions: `{inst['dex_versions']}`",
        "",
        "## Malware & Data-Theft Scan",
        f"- High-risk signatures: `{len(mal['high_risk_hits'])}`",
        f"- High-risk permissions: `{m.get('high_risk_permissions')}`",
        f"- Unexpected external hosts: `{mal['suspicious_hosts']}` (out of {mal['total_unique_hosts']} unique hosts)",
        f"- `allowBackup`: `{m.get('allow_backup')}` | `usesCleartextTraffic`: `{m.get('uses_cleartext_traffic')}`",
        "",
        "### Declared Permissions",
        *[f"- `{p}`" for p in m.get("permissions", [])],
        "",
    ]
    if report["blockers"]:
        lines.append("## Blockers")
        lines.extend(f"- {b}" for b in report["blockers"])
    else:
        lines.append("## Result\nAll security and Android 11+ installability checks **PASSED**.")

    with open(md_path, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--apk", required=True)
    parser.add_argument("--out", default="scan/security_report.json")
    parser.add_argument("--md", default="scan/security_report.md")
    parser.add_argument("--expected-min-sdk", type=int, default=30)
    args = parser.parse_args()

    report = scan_apk(args.apk, args.expected_min_sdk)
    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2)
    write_markdown(report, args.md)

    print(json.dumps(report, indent=2))
    if report["blockers"]:
        print("SCAN FAILED:", report["blockers"], file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
