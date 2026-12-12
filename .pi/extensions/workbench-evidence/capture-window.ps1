$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)

try {
    Add-Type -AssemblyName System.Drawing
    Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using System.Text;

public static class WorkbenchWindowCapture {
    private delegate bool WindowCallback(IntPtr handle, IntPtr data);

    [StructLayout(LayoutKind.Sequential)]
    private struct Rect { public int Left, Top, Right, Bottom; }

    public sealed class Window {
        public IntPtr Handle { get; set; }
        public string Title { get; set; }
    }

    [DllImport("user32.dll")]
    private static extern bool EnumWindows(WindowCallback callback, IntPtr data);
    [DllImport("user32.dll")]
    private static extern bool IsWindowVisible(IntPtr handle);
    [DllImport("user32.dll")]
    private static extern bool IsIconic(IntPtr handle);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetWindowText(IntPtr handle, StringBuilder text, int count);
    [DllImport("user32.dll")]
    private static extern bool GetWindowRect(IntPtr handle, out Rect rect);
    [DllImport("user32.dll")]
    private static extern bool PrintWindow(IntPtr handle, IntPtr deviceContext, uint flags);
    [DllImport("user32.dll")]
    private static extern bool SetForegroundWindow(IntPtr handle);
    [DllImport("user32.dll")]
    private static extern bool BringWindowToTop(IntPtr handle);
    [DllImport("user32.dll")]
    private static extern IntPtr GetWindowDpiAwarenessContext(IntPtr handle);
    [DllImport("user32.dll")]
    private static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
    [DllImport("dwmapi.dll")]
    private static extern int DwmGetWindowAttribute(IntPtr handle, int attribute, out int value, int size);

    public static List<Window> ListWindows() {
        var windows = new List<Window>();
        EnumWindows(delegate(IntPtr handle, IntPtr _) {
            int cloaked;
            if (!IsWindowVisible(handle) || IsIconic(handle) ||
                (DwmGetWindowAttribute(handle, 14, out cloaked, sizeof(int)) == 0 && cloaked != 0)) return true;
            var title = new StringBuilder(1024);
            if (GetWindowText(handle, title, title.Capacity) > 0 && !String.IsNullOrWhiteSpace(title.ToString()))
                windows.Add(new Window { Handle = handle, Title = title.ToString() });
            return true;
        }, IntPtr.Zero);
        return windows;
    }

    public static void Save(IntPtr handle, string path) {
        // PrintWindow paints in the target's coordinate space.
        IntPtr previous = SetThreadDpiAwarenessContext(GetWindowDpiAwarenessContext(handle));
        try { SaveBitmap(handle, path); }
        finally { if (previous != IntPtr.Zero) SetThreadDpiAwarenessContext(previous); }
    }

    private static bool IsBlank(Bitmap bitmap) {
        int left = bitmap.Width / 10;
        int right = bitmap.Width - left;
        int top = bitmap.Height / 8;
        int bottom = bitmap.Height - top;
        int stepX = Math.Max(1, (right - left) / 24);
        int stepY = Math.Max(1, (bottom - top) / 24);
        int min = 255;
        int max = 0;
        for (int y = top; y < bottom; y += stepY) {
            for (int x = left; x < right; x += stepX) {
                Color color = bitmap.GetPixel(x, y);
                int luminance = (color.R + color.G + color.B) / 3;
                if (luminance < min) min = luminance;
                if (luminance > max) max = luminance;
                if (max - min > 18) return false;
            }
        }
        return true;
    }

    private static void SaveBitmap(IntPtr handle, string path) {
        Rect bounds;
        if (!IsWindowVisible(handle) || IsIconic(handle) || !GetWindowRect(handle, out bounds))
            throw new InvalidOperationException("The selected window is no longer available.");
        int width = bounds.Right - bounds.Left;
        int height = bounds.Bottom - bounds.Top;
        if (width <= 0 || height <= 0)
            throw new InvalidOperationException("The selected window has no visible area.");
        using (var bitmap = new Bitmap(width, height, PixelFormat.Format24bppRgb)) {
            using (var graphics = Graphics.FromImage(bitmap)) {
                IntPtr context = graphics.GetHdc();
                bool captured;
                try { captured = PrintWindow(handle, context, 2); }
                finally { graphics.ReleaseHdc(context); }
                if (!captured || IsBlank(bitmap)) {
                    // Chromium and some GPU-rendered windows return a blank
                    // PrintWindow surface; capture the visible screen area instead.
                    SetForegroundWindow(handle);
                    BringWindowToTop(handle);
                    System.Threading.Thread.Sleep(160);
                    using (var screen = Graphics.FromImage(bitmap)) {
                        screen.CopyFromScreen(bounds.Left, bounds.Top, 0, 0, bitmap.Size, CopyPixelOperation.SourceCopy);
                    }
                }
            }
            bitmap.Save(path, ImageFormat.Png);
        }
    }
}
'@

    $title = $env:PI_WORKBENCH_SHOT_TITLE
    $windows = @([WorkbenchWindowCapture]::ListWindows())
    $matching = @($windows | Where-Object { [string]::Equals($_.Title, $title, [StringComparison]::OrdinalIgnoreCase) })
    if ($matching.Count -eq 0) {
        $matching = @($windows | Where-Object { $_.Title.IndexOf($title, [StringComparison]::OrdinalIgnoreCase) -ge 0 })
    }
    if ($matching.Count -eq 0) {
        $candidates = @($windows | Select-Object -First 12 -ExpandProperty Title)
        @{ status = 'missing'; candidates = $candidates } | ConvertTo-Json -Compress
    } elseif ($matching.Count -gt 1) {
        $candidates = @($matching | Select-Object -First 12 -ExpandProperty Title)
        @{ status = 'ambiguous'; candidates = $candidates } | ConvertTo-Json -Compress
    } else {
        [WorkbenchWindowCapture]::Save($matching[0].Handle, $env:PI_WORKBENCH_SHOT_IMAGE)
        @{ status = 'captured'; title = $matching[0].Title } | ConvertTo-Json -Compress
    }
} catch {
    @{ status = 'failed'; reason = $_.Exception.GetBaseException().Message } | ConvertTo-Json -Compress
}
