"""Private rootless operator: encrypt enrollment payload; never log a password."""
import base64, json, os, pathlib, re, selectors, subprocess, sys, time
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric.x25519 import X25519PrivateKey, X25519PublicKey
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
INFO=b"hani-exclusive-owner-enrollment-v1"
def derive(shared):
    return HKDF(algorithm=hashes.SHA256(), length=32, salt=None, info=INFO).derive(shared)
def encode_for(public, account, password):
    private=X25519PrivateKey.generate()
    ephemeral=private.public_key().public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)
    nonce=os.urandom(12)
    ciphertext=AESGCM(derive(private.exchange(X25519PublicKey.from_public_bytes(public)))).encrypt(nonce,json.dumps({"account":account,"password":password}).encode(),INFO)
    return base64.urlsafe_b64encode(ephemeral+nonce+ciphertext).decode()
def decode_for(private, envelope):
    raw=base64.urlsafe_b64decode(envelope)
    if not 60<=len(raw)<=1024: raise ValueError("Invalid envelope")
    sender=X25519PublicKey.from_public_bytes(raw[:32])
    return json.loads(AESGCM(derive(private.exchange(sender))).decrypt(raw[32:44],raw[44:],INFO))
def private_prepare(sha, account, password):
    if not re.fullmatch(r"[a-zA-Z0-9_-]{1,128}",account) or account.startswith("acceptance-") or not 16<=len(password)<=128: raise ValueError("Invalid account/password")
    if not re.fullmatch(r"[0-9a-f]{40}",sha): raise ValueError("Invalid SHA")
    secret=password.encode()
    env=dict(os.environ,HANI_OWNER_PREPARE_CONFIRM="PREPARE_EXCLUSIVE_SYNTHETIC_OWNER",HANI_OWNER_TEMPORARY="1")
    proc=subprocess.Popen(["script","-qefc",f"bash deploy/mrfqy-owner-prepare.sh {sha}","/dev/null"],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,env=env)
    prompts=[(b"Choose your exclusive owner account ID",account.encode()),(b"Choose your NEW owner password",secret),(b"Confirm NEW owner password",secret)]
    sel=selectors.DefaultSelector();sel.register(proc.stdout,selectors.EVENT_READ)
    log=bytearray();index=offset=0;deadline=time.monotonic()+240
    try:
        while time.monotonic()<deadline:
            if not sel.select(timeout=2):
                if proc.poll() is not None: break
                continue
            chunk=os.read(proc.stdout.fileno(),65536)
            if not chunk: break
            log.extend(chunk)
            if len(log)>1024*1024: raise RuntimeError("excess private output")
            if index<len(prompts):
                marker,answer=prompts[index];pos=log.find(marker,offset);end=log.find(b": ",pos+len(marker)) if pos>=0 else -1
                if end>=0:
                    time.sleep(.1);proc.stdin.write(answer+b"\n");proc.stdin.flush();offset=end+2;index+=1
        if proc.poll() is None: proc.wait(timeout=10)
    finally:
        if proc.poll() is None: proc.kill();proc.wait()
        print(bytes(log).replace(secret,b"[REDACTED]").replace(account.encode(),b"[OWNER]").decode("utf-8",errors="replace"))
    if index!=3 or proc.returncode!=0 or b"HANI_OWNER_PRIVATE_PREPARE_OK" not in log: raise RuntimeError("Private preparation failed; inspect state")
def main():
    if os.getuid()==0 or len(sys.argv)<2: raise SystemExit(2)
    state=pathlib.Path.home()/".hani-mrfqy-staging"
    if not state.is_dir() or state.is_symlink() or not (state/"release.sha").is_file(): raise SystemExit(2)
    key=state/"owner-enrollment.key"
    if sys.argv[1]=="public-key" and len(sys.argv)==2:
        private=X25519PrivateKey.generate()
        fd=os.open(key,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW,0o600)
        with os.fdopen(fd,"wb") as f: f.write(private.private_bytes(serialization.Encoding.Raw,serialization.PrivateFormat.Raw,serialization.NoEncryption()))
        print("OWNER_ENROLL_PUBLIC="+private.public_key().public_bytes(serialization.Encoding.Raw,serialization.PublicFormat.Raw).hex())
    elif sys.argv[1]=="enroll" and len(sys.argv)==4:
        fd=os.open(key,os.O_RDONLY|os.O_NOFOLLOW)
        with os.fdopen(fd,"rb") as f: private=X25519PrivateKey.from_private_bytes(f.read(32))
        try: payload=decode_for(private,sys.argv[3])
        finally: key.unlink()
        private_prepare(sys.argv[2],payload["account"],payload["password"])
    else: raise SystemExit(2)
if __name__=="__main__": main()
