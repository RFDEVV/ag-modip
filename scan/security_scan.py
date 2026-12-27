import argparse
import json
import os
import re
import sys
import zipfile

SUSPECT_KEYWORDS = [
    "keylog", "keystroke", "clipboard", "sms", "ussd", "financial", "bank",
    "credit_card", "exfilfiltrate", "exfil", "steal", "send_sms",
    "sendTextMessage", "getSimSerial", "getSubscriberId", "getDeviceId",
    "imei", "imsi", "root", "su ", "superuser", "magisk", "dexclassloader",
    "pathclassloader", "runtime.exec", "processbuilder", "reverse_shell",
    "webhook", "discord", "telegram", "bot", "c2", "command and control",
    "private key", "jks", "bks", "rsa", "aes", "cipher", "secretkey",
    "ivparameter", "base64", "adb", "shell", "su -c", "getruntime"
]

# Permission yang berisiko tinggi dan harus ditinjau manual
DANGEROUS_PERMISSIONS = [
    "android.permission.SEND_SMS",
    "android.permission.READ_SMS",
    "android.permission.RECEIVE_SMS",
    "android.permission.CALL_PHONE",
    "android.permission.RECORD_AUDIO",
    "android.permission.CAMERA",
    "android.permission.ACCESS_FINE_LOCATION",
    "android.permission.ACCESS_COARSE_LOCATION",
    "android.permission.READ_CONTACTS",
    "android.permission.READ_EXTERNAL_STORAGE",
    "android.permission.WRITE_EXTERNAL_STORAGE",
]


def extract_strings(data):
    return [m.decode("ascii", "ignore") for m in re.findall(rb"[\x20-\x7e]{4,}", data)]


def scan_apk(apk_path):
    results = {
        "file": apk_path,
        "size_bytes": os.path.getsize(apk_path),
        "suspect_strings": [],
        "permissions": [],
        "dangerous_permissions": [],
        "network_cleartext": False,
        "risk": "low",
        "notes": [],
    }

    with zipfile.ZipFile(apk_path) as z:
        names = z.namelist()

        # Cek manifest
        manifest = None
        for n in names:
            if n.endswith("AndroidManifest.xml"):
                manifest = z.read(n)
                break

        if manifest:
            text = manifest.decode("ascii", "ignore")
            for perm in DANGEROUS_PERMISSIONS:
                if perm in text:
                    results["permissions"].append(perm)
                    results["dangerous_permissions"].append(perm)
            if "cleartextTrafficPermitted=\"true\"" in text:
                results["network_cleartext"] = True
                results["risk"] = "medium"
            if "android:allowBackup=\"true\"" in text:
                results["notes"].append("allowBackup=true - cadar cadangan diizinkan")

        # Cek semua .dex untuk string mencurigakan
        for n in names:
            if n.endswith(".dex"):
                data = z.read(n)
                for s in extract_strings(data):
                    sl = s.lower()
                    for kw in SUSPECT_KEYWORDS:
                        if kw in sl:
                            results["suspect_strings"].append({
                                "file": n,
                                "keyword": kw,
                                "sample": s[:200]
                            })
                            break

    # Tentang risiko
    if results["suspect_strings"]:
        results["risk"] = "high"
    elif results["dangerous_permissions"]:
        results["risk"] = "medium"

    return results


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--apk", required=True)
    parser.add_argument("--out", default="scan/security_report.json")
    args = parser.parse_args()

    report = scan_apk(args.apk)

    os.makedirs(os.path.dirname(args.out), exist_ok=True)
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2)

    print(json.dumps(report, indent=2))

    # Exit code 1 jika risiko tinggi agar CI gagal
    if report["risk"] == "high":
        sys.exit(1)


if __name__ == "__main__":
    main()
