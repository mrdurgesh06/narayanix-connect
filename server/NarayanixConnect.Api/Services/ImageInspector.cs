namespace NarayanixConnect.Api.Services;

/// <summary>What the bytes of an uploaded image really are (never trust the file name or the browser's content type).</summary>
public sealed record ImageInfo(string Format, string Extension, string ContentType, int Width, int Height, bool HasTransparency);

/// <summary>
/// Reads just the headers of PNG / JPEG / WebP files: confirms the content really is that format, and returns the
/// pixel size and whether a PNG / WebP carries transparency (signatures should be transparent PNGs).
/// Nothing is decoded, so a hostile file cannot cost memory or CPU. SVG and everything else is rejected.
/// </summary>
public static class ImageInspector
{
    public const int MinSide = 8;
    public const int MaxSide = 8000;
    public const long MaxPixels = 36_000_000;

    public static bool TryInspect(ReadOnlySpan<byte> d, out ImageInfo? info, out string? error)
    {
        info = null;
        error = null;

        if (d.Length < 16)
        {
            error = "The file is empty or too small to be an image.";
            return false;
        }

        bool ok;
        if (IsPng(d)) ok = ReadPng(d, out info, out error);
        else if (d[0] == 0xFF && d[1] == 0xD8 && d[2] == 0xFF) ok = ReadJpeg(d, out info, out error);
        else if (IsWebp(d)) ok = ReadWebp(d, out info, out error);
        else
        {
            error = "Only PNG, JPG or WebP images are allowed (the file content is not one of these).";
            return false;
        }

        if (!ok) return false;

        if (info!.Width < MinSide || info.Height < MinSide)
        {
            error = $"The image is too small ({info.Width}x{info.Height}px).";
            info = null;
            return false;
        }

        if (info.Width > MaxSide || info.Height > MaxSide || (long)info.Width * info.Height > MaxPixels)
        {
            error = $"The image is too large ({info.Width}x{info.Height}px). Maximum is {MaxSide}px per side.";
            info = null;
            return false;
        }

        return true;
    }

    private static bool IsPng(ReadOnlySpan<byte> d) =>
        d.Length >= 8 && d[0] == 0x89 && d[1] == 0x50 && d[2] == 0x4E && d[3] == 0x47 &&
        d[4] == 0x0D && d[5] == 0x0A && d[6] == 0x1A && d[7] == 0x0A;

    private static bool IsWebp(ReadOnlySpan<byte> d) =>
        d.Length >= 16 && d[0] == 0x52 && d[1] == 0x49 && d[2] == 0x46 && d[3] == 0x46 &&
        d[8] == 0x57 && d[9] == 0x45 && d[10] == 0x42 && d[11] == 0x50;

    private static uint BE32(ReadOnlySpan<byte> d, int o) => (uint)((d[o] << 24) | (d[o + 1] << 16) | (d[o + 2] << 8) | d[o + 3]);

    private static bool ReadPng(ReadOnlySpan<byte> d, out ImageInfo? info, out string? error)
    {
        info = null;
        error = null;

        // First chunk must be IHDR: length(4) "IHDR"(4) width(4) height(4) depth(1) colorType(1) ...
        if (d.Length < 33 || BE32(d, 12) != 0x49484452)
        {
            error = "The PNG file is damaged (no header).";
            return false;
        }

        var width = (int)BE32(d, 16);
        var height = (int)BE32(d, 20);
        var colorType = d[25];
        var alpha = colorType == 4 || colorType == 6;

        // A palette / grey PNG can also be transparent through a tRNS chunk (it comes before the first IDAT).
        if (!alpha)
        {
            var o = 8;
            while (o + 12 <= d.Length)
            {
                var len = BE32(d, o);
                var type = BE32(d, o + 4);
                if (type == 0x74524E53) { alpha = true; break; }  // "tRNS"
                if (type == 0x49444154 || type == 0x49454E44) break; // IDAT / IEND
                var next = (long)o + 12 + len;
                if (next > d.Length) break;
                o = (int)next;
            }
        }

        if (width <= 0 || height <= 0)
        {
            error = "The PNG file is damaged (invalid size).";
            return false;
        }

        info = new ImageInfo("png", ".png", "image/png", width, height, alpha);
        return true;
    }

    private static bool ReadJpeg(ReadOnlySpan<byte> d, out ImageInfo? info, out string? error)
    {
        info = null;
        error = null;
        var o = 2;

        while (o + 4 <= d.Length)
        {
            if (d[o] != 0xFF) { o++; continue; }
            var marker = d[o + 1];
            if (marker == 0xFF) { o++; continue; }
            if (marker == 0xD8 || marker == 0x01 || (marker >= 0xD0 && marker <= 0xD7)) { o += 2; continue; }
            if (marker == 0xD9 || marker == 0xDA) break; // end of image / start of scan: no frame header found

            var len = (d[o + 2] << 8) | d[o + 3];
            if (len < 2) break;

            // SOF0..SOF15 except DHT(C4), JPG(C8), DAC(CC) carry the frame size.
            if (marker is >= 0xC0 and <= 0xCF && marker != 0xC4 && marker != 0xC8 && marker != 0xCC)
            {
                if (o + 9 > d.Length) break;
                var height = (d[o + 5] << 8) | d[o + 6];
                var width = (d[o + 7] << 8) | d[o + 8];
                if (width <= 0 || height <= 0) break;
                info = new ImageInfo("jpeg", ".jpg", "image/jpeg", width, height, false);
                return true;
            }

            o += 2 + len;
        }

        error = "The JPEG file is damaged (no image header found).";
        return false;
    }

    private static bool ReadWebp(ReadOnlySpan<byte> d, out ImageInfo? info, out string? error)
    {
        info = null;
        error = null;
        var fourCc = System.Text.Encoding.ASCII.GetString(d.Slice(12, 4));

        int width, height;
        var alpha = false;

        if (fourCc == "VP8X" && d.Length >= 30)
        {
            alpha = (d[20] & 0x10) != 0;
            width = 1 + (d[24] | (d[25] << 8) | (d[26] << 16));
            height = 1 + (d[27] | (d[28] << 8) | (d[29] << 16));
        }
        else if (fourCc == "VP8L" && d.Length >= 25 && d[20] == 0x2F)
        {
            var bits = (uint)(d[21] | (d[22] << 8) | (d[23] << 16) | (d[24] << 24));
            width = (int)(bits & 0x3FFF) + 1;
            height = (int)((bits >> 14) & 0x3FFF) + 1;
            alpha = ((bits >> 28) & 1) == 1;
        }
        else if (fourCc == "VP8 " && d.Length >= 30 && d[23] == 0x9D && d[24] == 0x01 && d[25] == 0x2A)
        {
            width = (d[26] | (d[27] << 8)) & 0x3FFF;
            height = (d[28] | (d[29] << 8)) & 0x3FFF;
        }
        else
        {
            error = "The WebP file is damaged or uses an unsupported variant.";
            return false;
        }

        info = new ImageInfo("webp", ".webp", "image/webp", width, height, alpha);
        return true;
    }
}
