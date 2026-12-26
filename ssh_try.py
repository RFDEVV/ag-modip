import paramiko, sys
HOST = "192.168.1.3"
combos = [("rf","rf"), ("root","rf"), ("rf",""), ("root","root"), ("ubuntu","rf"), ("pi","rf")]
for u, p in combos:
    c = paramiko.SSHClient()
    c.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    try:
        c.connect(HOST, username=u, password=p, timeout=10, allow_agent=False, look_for_keys=False)
        print(f"OK: {u}/{p}")
        _, out, _ = c.exec_command("whoami; uname -a")
        print(out.read().decode())
        c.close()
        sys.exit(0)
    except Exception as e:
        print(f"fail: {u}/{p} -> {type(e).__name__}")
        c.close()
print("all failed")
