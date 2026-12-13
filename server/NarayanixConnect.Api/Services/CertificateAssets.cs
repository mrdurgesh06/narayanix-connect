using Azure.Storage.Blobs;
using System.Text.RegularExpressions;

namespace NarayanixConnect.Api.Services;

public sealed class CertificateAssets(IConfiguration config)
{
    private readonly Lazy<BlobContainerClient> container = new(() => new BlobContainerClient(
        config["AzureBlob:ConnectionString"] ?? throw new InvalidOperationException("Azure Blob not configured"),
        config["AzureBlob:Container"] ?? "narayanix-connect"));

    public BlobContainerClient Store => container.Value;
    public const int Limit = 3 * 1024 * 1024;
    public static bool Valid(string? key, string kind) =>
        key != null && key.StartsWith(kind + "/", StringComparison.Ordinal) &&
        Regex.IsMatch(key, @"\A(company|project|signature)/[a-zA-Z0-9][a-zA-Z0-9 _.-]{0,180}\.(?i:png|jpe?g|webp)\z");

    public static string Mime(string key) => Path.GetExtension(key).ToLowerInvariant() switch
    {
        ".png" => "image/png", ".webp" => "image/webp", _ => "image/jpeg"
    };

    public async Task<byte[]?> Read(string key, CancellationToken ct)
    {
        var blob = Store.GetBlobClient(key);
        var props = (await blob.GetPropertiesAsync(cancellationToken: ct)).Value;
        if (props.ContentLength is <= 0 or > Limit) return null;
        var result = await blob.DownloadContentAsync(new Azure.Storage.Blobs.Models.BlobDownloadOptions
        {
            Conditions = new() { IfMatch = props.ETag }
        }, ct);
        return result.Value.Content.ToArray();
    }
}
