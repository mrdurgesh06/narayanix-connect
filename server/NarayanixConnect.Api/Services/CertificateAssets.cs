using Azure;
using Azure.Storage.Blobs;
using Azure.Storage.Blobs.Models;
using Azure.Storage.Blobs.Specialized;
using System.Text.RegularExpressions;

namespace NarayanixConnect.Api.Services;

/// <summary>
/// The private Azure Blob container for certificate images. Configuration (backend environment only, never sent to the browser):
///   AzureBlob__ConnectionString, AzureBlob__Container (default "narayanix-connect").
/// Folders: company/ project/ signature/ seals/ certificates/.  Images are immutable: a replacement always gets a NEW,
/// versioned key, so an issued certificate (which stores the key it was issued with) keeps its original images.
/// </summary>
public sealed class CertificateAssets(IConfiguration config)
{
    private readonly Lazy<BlobContainerClient> container = new(() => new BlobContainerClient(
        config["AzureBlob:ConnectionString"] ?? throw new InvalidOperationException("Azure Blob not configured"),
        string.IsNullOrWhiteSpace(config["AzureBlob:Container"]) ? "narayanix-connect" : config["AzureBlob:Container"]!));

    public BlobContainerClient Store => container.Value;

    public bool Configured => !string.IsNullOrWhiteSpace(config["AzureBlob:ConnectionString"]);
    public string ContainerName => string.IsNullOrWhiteSpace(config["AzureBlob:Container"]) ? "narayanix-connect" : config["AzureBlob:Container"]!;

    /// <summary>Never read more than this into memory, whatever the upload limit in settings says.</summary>
    public const int HardReadLimit = 6 * 1024 * 1024;

    private static readonly Dictionary<string, string> Folders = new(StringComparer.Ordinal)
    {
        ["company"] = "company",
        ["project"] = "project",
        ["signature"] = "signature",
        ["seal"] = "seals",
    };

    // folder/filename.ext : the file name may contain letters, digits, space, '_', '.', '-' only (no slashes, no "..").
    private static readonly Regex KeyPattern = new(
        @"\A(company|project|signature|seals)/[a-zA-Z0-9][a-zA-Z0-9 _.-]{0,180}\.(?i:png|jpe?g|webp)\z",
        RegexOptions.Compiled | RegexOptions.CultureInvariant);

    public static bool IsKind(string? kind) => kind is not null && Folders.ContainsKey(kind);

    public static string? FolderOf(string? kind) => kind is not null && Folders.TryGetValue(kind, out var f) ? f : null;

    /// <summary>True only for a well-formed key inside the folder that belongs to <paramref name="kind"/>. Blocks arbitrary blob paths.</summary>
    public static bool Valid(string? key, string kind)
    {
        var folder = FolderOf(kind);
        return key is not null && folder is not null &&
               key.StartsWith(folder + "/", StringComparison.Ordinal) &&
               !key.Contains("..", StringComparison.Ordinal) &&
               KeyPattern.IsMatch(key);
    }

    public static string Mime(string key) => Path.GetExtension(key).ToLowerInvariant() switch
    {
        ".png" => "image/png",
        ".webp" => "image/webp",
        _ => "image/jpeg"
    };

    public async Task<byte[]?> Read(string key, CancellationToken ct)
    {
        var blob = Store.GetBlobClient(key);
        var props = (await blob.GetPropertiesAsync(cancellationToken: ct)).Value;
        if (props.ContentLength is <= 0 or > HardReadLimit) return null;
        var result = await blob.DownloadContentAsync(new BlobDownloadOptions
        {
            Conditions = new BlobRequestConditions { IfMatch = props.ETag }
        }, ct);
        return result.Value.Content.ToArray();
    }

    public async Task<bool> ExistsAsync(string key, CancellationToken ct) =>
        (await Store.GetBlobClient(key).ExistsAsync(ct)).Value;

    /// <summary>Keys of the valid image files in one folder (used by the "choose an image already in Azure" picker).</summary>
    public async Task<List<string>> ListAsync(string kind, CancellationToken ct)
    {
        var folder = FolderOf(kind) ?? throw new ArgumentException("Unknown kind", nameof(kind));
        var keys = new List<string>();
        await foreach (var blob in Store.GetBlobsAsync(prefix: folder + "/", cancellationToken: ct))
        {
            if (Valid(blob.Name, kind) && blob.Properties.ContentLength is > 0 and <= HardReadLimit)
                keys.Add(blob.Name);
        }
        keys.Sort(StringComparer.OrdinalIgnoreCase);
        return keys;
    }

    /// <summary>Stores a new, uniquely named, never-overwritten image and returns its key.</summary>
    public async Task<string> UploadAsync(string kind, string label, byte[] data, ImageInfo info, CancellationToken ct)
    {
        var folder = FolderOf(kind) ?? throw new ArgumentException("Unknown kind", nameof(kind));
        var key = NewKey(folder, label, info.Extension, DateTime.UtcNow);
        var options = new BlobUploadOptions
        {
            HttpHeaders = new BlobHttpHeaders
            {
                ContentType = info.ContentType,
                CacheControl = "private, max-age=31536000, immutable"
            },
            Conditions = new BlobRequestConditions { IfNoneMatch = ETag.All } // fail instead of overwriting
        };
        await Store.GetBlobClient(key).UploadAsync(BinaryData.FromBytes(data), options, ct);
        return key;
    }

    /// <summary>company/narayanix-logo-v20261213101500-1a2b3c4d.png (unique every time; the folder + name pattern always passes Valid()).</summary>
    public static string NewKey(string folder, string label, string extension, DateTime utcNow) =>
        $"{folder}/{CertificateRules.Slug(label, 60)}-v{utcNow:yyyyMMddHHmmss}-{Guid.NewGuid().ToString("N")[..8]}{extension}";
}
