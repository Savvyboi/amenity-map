"""Small dependency-free resource measurements for retained build reports."""
import ctypes
from ctypes import wintypes
import os
import shutil


def metrics():
    result = {'free_disk_bytes':shutil.disk_usage('.').free, 'pid':os.getpid()}
    if os.name == 'nt':
        class Counters(ctypes.Structure):
            _fields_ = [('cb', wintypes.DWORD), ('faults', wintypes.DWORD)] + [(key, ctypes.c_size_t) for key in (
                'peak_working_set', 'working_set', 'peak_paged', 'paged', 'peak_nonpaged', 'nonpaged', 'pagefile', 'peak_pagefile')]
        counters = Counters(); counters.cb = ctypes.sizeof(counters)
        kernel, psapi = ctypes.windll.kernel32, ctypes.windll.psapi
        kernel.GetCurrentProcess.restype = wintypes.HANDLE
        psapi.GetProcessMemoryInfo.argtypes = [wintypes.HANDLE, ctypes.c_void_p, wintypes.DWORD]
        if psapi.GetProcessMemoryInfo(kernel.GetCurrentProcess(), ctypes.byref(counters), counters.cb):
            result.update({'peak_working_set_bytes':counters.peak_working_set, 'working_set_bytes':counters.working_set})
        else: result['memory_measurement'] = 'unavailable'
    return result
