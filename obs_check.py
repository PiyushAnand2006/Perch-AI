"""Run the portable OBS display source, returning only pixel counts."""

import ctypes as c
import os
import sys
import time
from pathlib import Path

import numpy as np

base = Path(__file__).resolve().parent / ".runtime/obs"
folder = base / "bin/64bit"
os.chdir(folder)
dlls = os.add_dll_directory(str(folder))
lib = c.CDLL(str(folder / "obs.dll"))
ptr = c.c_void_p
u = c.c_uint32
char = c.c_char_p


def bind(name, restype, *args):
    func = getattr(lib, "obs_" + name)
    func.restype = restype
    func.argtypes = args
    return func


class Video(c.Structure):
    _fields_ = [("graphics", char), ("fields", u * 12)]


class Frame(c.Structure):
    _fields_ = [("data", ptr * 8), ("stride", u * 8), ("stamp", c.c_uint64)]


counts = []


@c.CFUNCTYPE(None, ptr, c.POINTER(Frame))
def receive(_, frame):
    f = frame.contents
    pixels = np.ctypeslib.as_array(
        c.cast(f.data[0], c.POINTER(c.c_ubyte)), shape=(360, f.stride[0])
    )[:, :2560].reshape(360, 640, 4)
    b, g, r, _ = pixels.transpose(2, 0, 1)
    counts.append(int(((b > 200) & (g < 60) & (r > 200)).sum()))


def main():

    c.windll.user32.SetProcessDpiAwarenessContext(ptr(-4))
    w, h = [c.windll.user32.GetSystemMetrics(i) for i in [0, 1]]
    assert bind("startup", c.c_bool, char, char, ptr)(b"en-US", None, None)
    info = Video(b"libobs-d3d11", (u * 12)(10, 1, w, h, 640, 360, 7, 0, 0, 0, 0, 2))
    assert bind("reset_video", c.c_int, ptr)(c.byref(info)) == 0
    module = ptr()
    plugin = base / "core/win-capture"
    assert (
        bind("open_module", c.c_int, ptr, char, char)(
            c.byref(module),
            str(plugin / "win-capture.dll").encode(),
            str(plugin / "data").encode(),
        )
        == 0
    )
    assert bind("init_module", c.c_bool, ptr)(module)
    bind("post_load_modules", None)()
    cfg = bind("data_create", ptr)()
    monitor = c.windll.user32.MonitorFromPoint(c.c_int64(0), 1)
    mi = c.create_string_buffer(72)
    c.c_uint32.from_buffer(mi).value = 72
    assert c.windll.user32.GetMonitorInfoA(monitor, mi)
    bind("data_set_string", None, ptr, char, char)(
        cfg, b"monitor_id", mi.raw[40:].split(b"\0")[0]
    )
    bind("data_set_int", None, ptr, char, c.c_longlong)(
        cfg, b"method", int(sys.argv[1])
    )
    source = bind("source_create", ptr, char, char, ptr, ptr)(
        b"monitor_capture", b"Test display", cfg, None
    )
    assert source
    bind("data_release", None, ptr)(cfg)
    output = bind("set_output_source", None, u, ptr)
    output(0, source)
    print(
        "source size showing", bind("source_showing", c.c_bool, ptr)(source), flush=True
    )
    bind("add_raw_video_callback", None, ptr, ptr, ptr)(None, receive, None)
    try:
        time.sleep(5)
        print("OBS_READY", flush=True)
        for line in sys.stdin:
            if line.strip() == "end":
                break
            counts.clear()
            time.sleep(1.2)
            print(
                "source size",
                bind("source_get_width", u, ptr)(source),
                bind("source_get_height", u, ptr)(source),
                flush=True,
            )
            print("OBS_COUNT", max(counts[-5:], default=-1), flush=True)
    finally:
        bind("remove_raw_video_callback", None, ptr, ptr)(receive, None)
        output(0, None)
        bind("source_release", None, ptr)(source)
        bind("shutdown", None)()


if __name__ == "__main__":
    main()
