# Windows helper for Right Alt push-to-talk and pasting. A low-level hook keeps
# Right Alt from activating the focused app's menu when the key is released.
$native = @'
using System;
using System.Runtime.InteropServices;
using System.Threading;

public static class AvanKeys {
    private const int WH_KEYBOARD_LL = 13;
    private const int VK_RMENU = 0xA5;
    private const int VK_MENU = 0x12;
    private const int WM_KEYDOWN = 0x100;
    private const int WM_KEYUP = 0x101;
    private const int WM_SYSKEYDOWN = 0x104;
    private const int WM_SYSKEYUP = 0x105;
    private const int WM_APP_PASTE = 0x8001;
    private static readonly HookProc callback = OnKey;
    private static IntPtr hook;
    private static bool rightAltDown;
    private static uint messageThread;

    private delegate IntPtr HookProc(int code, IntPtr message, IntPtr data);
    [DllImport("user32.dll", SetLastError = true)]
    private static extern IntPtr SetWindowsHookEx(int id, HookProc proc, IntPtr module, uint threadId);
    [DllImport("user32.dll")]
    private static extern bool UnhookWindowsHookEx(IntPtr handle);
    [DllImport("user32.dll")]
    private static extern IntPtr CallNextHookEx(IntPtr handle, int code, IntPtr message, IntPtr data);
    [DllImport("user32.dll")]
    private static extern int GetMessage(IntPtr message, IntPtr window, uint min, uint max);
    [DllImport("user32.dll")]
    private static extern bool TranslateMessage(IntPtr message);
    [DllImport("user32.dll")]
    private static extern IntPtr DispatchMessage(IntPtr message);
    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool PostThreadMessage(uint threadId, uint message, IntPtr wParam, IntPtr lParam);
    [DllImport("kernel32.dll")]
    private static extern IntPtr GetModuleHandle(string module);
    [DllImport("kernel32.dll")]
    private static extern uint GetCurrentThreadId();
    [DllImport("user32.dll")]
    private static extern void keybd_event(byte key, byte scan, uint flags, UIntPtr extra);
    [DllImport("user32.dll")]
    private static extern short GetAsyncKeyState(int key);

    private static IntPtr OnKey(int code, IntPtr message, IntPtr data) {
        if (code >= 0) {
            int vk = Marshal.ReadInt32(data);
            int scan = Marshal.ReadInt32(data, 4);
            int flags = Marshal.ReadInt32(data, 8);
            bool isRightAlt = vk == VK_RMENU || (vk == VK_MENU && scan == 0x38 && (flags & 1) != 0);
            if (isRightAlt) {
                long kind = message.ToInt64();
                bool down = kind == WM_KEYDOWN || kind == WM_SYSKEYDOWN;
                bool up = kind == WM_KEYUP || kind == WM_SYSKEYUP;
                if (down && !rightAltDown) {
                    rightAltDown = true;
                    Console.WriteLine("DOWN");
                    Console.Out.Flush();
                } else if (up && rightAltDown) {
                    rightAltDown = false;
                    Console.WriteLine("UP");
                    Console.Out.Flush();
                }
                return new IntPtr(1);
            }
        }
        return CallNextHookEx(hook, code, message, data);
    }

    private static void Paste() {
        // AltGr can leave a synthetic Ctrl pressed briefly after Right Alt goes
        // up. Wait for both modifiers before sending a normal Ctrl+V chord.
        for (int i = 0; i < 50 && ((GetAsyncKeyState(0x12) & 0x8000) != 0 || (GetAsyncKeyState(0x11) & 0x8000) != 0); i++) {
            Thread.Sleep(20);
        }
        keybd_event(0x11, 0, 0, UIntPtr.Zero); // Ctrl
        Thread.Sleep(30);
        keybd_event(0x56, 0, 0, UIntPtr.Zero); // V
        Thread.Sleep(50);
        keybd_event(0x56, 0, 2, UIntPtr.Zero);
        Thread.Sleep(20);
        keybd_event(0x11, 0, 2, UIntPtr.Zero);
    }

    public static void Run() {
        messageThread = GetCurrentThreadId();
        hook = SetWindowsHookEx(WH_KEYBOARD_LL, callback, GetModuleHandle(null), 0);
        if (hook == IntPtr.Zero) throw new InvalidOperationException("Keyboard hook failed: " + Marshal.GetLastWin32Error());

        // Console input may block synchronously in Windows PowerShell. Keep it
        // off the hook's message-loop thread so key events are never delayed.
        var reader = new Thread(() => {
            string command;
            while ((command = Console.ReadLine()) != null) {
                if (command == "PASTE") {
                    if (!PostThreadMessage(messageThread, WM_APP_PASTE, IntPtr.Zero, IntPtr.Zero)) {
                        Console.Error.WriteLine("Could not queue paste: " + Marshal.GetLastWin32Error());
                    }
                }
            }
            Environment.Exit(0);
        });
        reader.IsBackground = true;
        reader.Start();

        IntPtr msg = Marshal.AllocHGlobal(64);
        try {
            while (GetMessage(msg, IntPtr.Zero, 0, 0) > 0) {
                if (Marshal.ReadInt32(msg, IntPtr.Size) == WM_APP_PASTE) {
                    Paste();
                } else {
                    TranslateMessage(msg);
                    DispatchMessage(msg);
                }
            }
        } finally {
            UnhookWindowsHookEx(hook);
            Marshal.FreeHGlobal(msg);
        }
    }
}
'@
Add-Type -TypeDefinition $native
[AvanKeys]::Run()
