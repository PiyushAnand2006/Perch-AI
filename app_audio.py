"""Windows process-tree loopback. The capture thread owns its COM interfaces."""
import ctypes as c
import os
import sys
import threading
import uuid

P, U, H = c.c_void_p, c.c_uint32, c.c_long
F = c.WINFUNCTYPE
kernel = c.WinDLL("kernel32")
user = c.WinDLL("user32")
ole = c.WinDLL("ole32")
kernel.OpenProcess.restype = P
user.GetWindow.restype = P


def process_stamp(pid):
    handle = kernel.OpenProcess(0x1000, False, pid)
    if not handle:
        return None
    try:
        creation, exit_time, system, user_time = (c.c_ulonglong() for _ in range(4))
        if kernel.GetProcessTimes(P(handle), c.byref(creation), c.byref(exit_time),
                                  c.byref(system), c.byref(user_time)):
            status = U()
            if kernel.GetExitCodeProcess(P(handle), c.byref(status)) and status.value == 259:
                return creation.value
    finally:
        kernel.CloseHandle(P(handle))


def applications():
    if sys.getwindowsversion().build < 20348:
        return []
    rows = {}

    @F(c.c_int, P, P)
    def visit(hwnd, _):
        win = P(hwnd)
        if user.IsWindowVisible(win) and not user.GetWindow(win, 4):
            pid, title = U(), c.create_unicode_buffer(160)
            user.GetWindowThreadProcessId(win, c.byref(pid))
            if pid.value not in (os.getpid(), os.getppid()) and user.GetWindowTextW(win, title, len(title)):
                stamp = process_stamp(pid.value)
                if stamp:
                    rows[pid.value] = dict(index=f"app:{pid.value}:{stamp}", source="system",
                                           name=f"App · {title.value} ({pid.value})")
        return 1
    user.EnumWindows(visit, 0)
    return list(rows.values())


def guid(value):
    return (c.c_byte * 16).from_buffer_copy(uuid.UUID(value).bytes_le)


def call(obj, slot, types=(), *args):
    table = c.cast(obj, c.POINTER(c.POINTER(P))).contents
    result = F(H, P, *types)(table[slot])(obj, *args)
    if result < 0:
        raise OSError(f"Windows audio error 0x{result & 0xffffffff:08x}")


class Variant(c.Structure):
    _fields_ = [("vt", c.c_ushort), ("reserved", c.c_ushort * 3),
                ("size", U), ("blob", P)]


class Format(c.Structure):
    _pack_ = 2
    _fields_ = [("format", c.c_ushort), ("channels", c.c_ushort),
                ("rate", U), ("bytes", U), ("align", c.c_ushort),
                ("bits", c.c_ushort), ("extra", c.c_ushort)]


class AppStream:
    def __init__(self, device, receive, frame_rate=10):
        _, pid, stamp = device.split(":")
        self.pid, self.stamp = int(pid), int(stamp)
        self.receive = receive
        self.buffer_bytes = (44100 // frame_rate) * 4
        self.stop = threading.Event()
        self.ready = threading.Event()
        self.failure = None
        self.thread = threading.Thread(target=self._run, daemon=True)

    def __enter__(self):
        self.thread.start()
        if not self.ready.wait(12):
            self.stop.set()
            raise TimeoutError("Application capture did not start.")
        if self.failure:
            raise self.failure
        return self

    def __exit__(self, *_):
        self.stop.set()
        self.thread.join(3)

    def is_active(self):
        if self.failure:
            raise self.failure
        return self.thread.is_alive()

    def _run(self):
        client, capture, operation = P(), P(), P()
        started = False
        initialized = ole.CoInitializeEx(None, 0) >= 0
        try:
            if not initialized or process_stamp(self.pid) != self.stamp:
                raise OSError("Select the running application again in Settings.")
            done = threading.Event()
            supported = [bytes(guid(v)) for v in (
                "00000000-0000-0000-C000-000000000046",
                "94EA2B94-E9CC-49E0-C0FF-EE64CA8F5B90",
                "41D949AB-9862-444A-80F6-C261334DA5EB")]

            @F(H, P, P, c.POINTER(P))
            def query(this, iid, out):
                match = c.string_at(iid, 16) in supported
                out[0] = this if match else None
                return 0 if match else -2147467262

            # Python holds this callback object through completion and release.
            ref = F(U, P)(lambda _: 2)
            complete = F(H, P, P)(lambda *_: done.set() or 0)
            table = (P * 4)(*[c.cast(fn, P) for fn in (query, ref, ref, complete)])
            handler = c.pointer(c.cast(table, P))
            params = (U * 3)(1, self.pid, 0)
            variant = Variant(vt=65, size=c.sizeof(params), blob=c.addressof(params))
            iid = guid("1CB9AD4C-DBFA-4c32-B178-C2F568A703B2")
            activate = c.OleDLL("Mmdevapi").ActivateAudioInterfaceAsync
            activate(r"VAD\Process_Loopback", iid, c.byref(variant), handler, c.byref(operation))
            done.wait()
            hr = H()
            call(operation, 3, (P, P), c.byref(hr), c.byref(client))
            if hr.value < 0 or not client:
                raise OSError(f"Process loopback unavailable: {hr.value:#x}")
            fmt = Format(1, 2, 44100, 176400, 4, 16, 0)
            call(client, 3, (U, U, c.c_int64, c.c_int64, P, P),
                 0, 0x80020000, 0, 0, c.byref(fmt), None)
            call(client, 14, (P, P), guid("c8adbd64-e71e-48a0-a4de-185c395cd317"), c.byref(capture))
            call(client, 10)
            started = True
            self.ready.set()
            data, frames, flags = P(), U(), U()
            buf = bytearray()
            tick = 0
            while not self.stop.wait(0.01):
                tick += 1
                if tick % 50 == 0 and process_stamp(self.pid) != self.stamp:
                    raise OSError("The selected application closed. Select another in Settings.")
                while not self.stop.is_set():
                    call(capture, 5, (P,), c.byref(frames))
                    if not frames.value:
                        break
                    call(capture, 3, (P, P, P, P, P), c.byref(data), c.byref(frames),
                         c.byref(flags), None, None)
                    size = frames.value * 4
                    buf.extend(bytes(size) if flags.value & 2 else c.string_at(data, size))
                    call(capture, 4, (U,), frames)
                    if len(buf) >= self.buffer_bytes:
                        if self.receive(bytes(buf), len(buf)//4, None, 0)[1]:
                            raise OSError("Application audio queue overflow.")
                        buf.clear()
        except Exception as exc:
            self.failure = exc
        finally:
            self.ready.set()
            if started:
                call(client, 11)
            for interface in (capture, client, operation):
                if interface:
                    call(interface, 2)
            if initialized:
                ole.CoUninitialize()
