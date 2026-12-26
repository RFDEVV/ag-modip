# SSH runner: python ssh_run.py "command"
import sys, paramiko

HOST, USER, PW = "192.168.1.3", "root", "rf"

def run(cmd, timeout=60):
    c = paramiko.SSHClient()
    c.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    c.connect(HOST, username=USER, password=PW, timeout=15)
    _, out, err = c.exec_command(cmd, timeout=timeout)
    o, e = out.read().decode(errors="replace"), err.read().decode(errors="replace")
    code = out.channel.recv_exit_status()
    c.close()
    if o: print(o, end="")
    if e: print(e, end="", file=sys.stderr)
    sys.exit(code)

if __name__ == "__main__":
    run(sys.argv[1] if len(sys.argv) > 1 else "echo connected; whoami; uname -a")
