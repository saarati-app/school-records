"""Windows-only DPAPI CurrentUser wrapping. No network, no fallback encryption."""
import ctypes, sys
from ctypes import wintypes

def transform(secret, protect):
    if sys.platform != "win32":
        raise RuntimeError("Windows CurrentUser DPAPI required")
    class Blob(ctypes.Structure):
        _fields_ = [("cbData", wintypes.DWORD), ("pbData", ctypes.POINTER(ctypes.c_ubyte))]
    crypt=ctypes.WinDLL("crypt32", use_last_error=True)
    kernel=ctypes.WinDLL("kernel32", use_last_error=True)
    kernel.LocalFree.argtypes=[wintypes.HLOCAL]
    kernel.LocalFree.restype=wintypes.HLOCAL
    prototype=[ctypes.POINTER(Blob),ctypes.c_void_p,ctypes.POINTER(Blob),ctypes.c_void_p,ctypes.c_void_p,wintypes.DWORD,ctypes.POINTER(Blob)]
    f=crypt.CryptProtectData if protect else crypt.CryptUnprotectData
    f.argtypes=prototype
    f.restype=wintypes.BOOL
    buf=(ctypes.c_ubyte*len(secret)).from_buffer_copy(secret)
    entropy=b"Hani-Hodoor-Coded-Registry-v1"
    extra=(ctypes.c_ubyte*len(entropy)).from_buffer_copy(entropy)
    incoming=Blob(len(secret),buf)
    context=Blob(len(entropy),extra)
    outgoing=Blob()
    # CRYPTPROTECT_UI_FORBIDDEN. No local-machine scope or silent fallback.
    if not f(ctypes.byref(incoming),None,ctypes.byref(context),None,None,1,ctypes.byref(outgoing)):
        raise ctypes.WinError(ctypes.get_last_error())
    try:
        return ctypes.string_at(outgoing.pbData,outgoing.cbData)
    finally:
        if not protect and outgoing.cbData:
            ctypes.memset(outgoing.pbData,0,outgoing.cbData)
        kernel.LocalFree(ctypes.cast(outgoing.pbData,wintypes.HLOCAL))
        ctypes.memset(buf,0,len(secret))

def seal(secret):
    return transform(secret,True)

def unseal(secret):
    return transform(secret,False)
