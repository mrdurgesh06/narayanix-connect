using Azure;
using Azure.Storage.Blobs.Models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using NarayanixConnect.Api.Security;
using NarayanixConnect.Api.Services;

namespace NarayanixConnect.Api.Controllers;

public record AssetProfile(string Id, string Kind, string Name, string Detail, string Key, bool Active);
public record ProfileChange(AssetProfile Profile, string Version);

[Authorize, ApiController, Route("api/admin/certificates/setup")]
public class CertificateSetupController(CertificateAssets assets) : ControllerBase
{
    private Azure.Storage.Blobs.BlobClient Catalog => assets.Store.GetBlobClient("setup/profiles.json");
    private bool Allowed => User.HasPermission(PermissionCatalog.CertificatesCreate) ||
                            User.HasPermission(PermissionCatalog.CertificatesEdit);

    private async Task<(List<AssetProfile> Items, string Version)> Read(CancellationToken ct)
    {
        try
        {
            var data = (await Catalog.DownloadContentAsync(ct)).Value;
            return (data.Content.ToObjectFromJson<List<AssetProfile>>() ?? [], data.Details.ETag.ToString());
        }
        catch (RequestFailedException ex) when (ex.ErrorCode == "BlobNotFound") { return ([], ""); }
    }

    [HttpGet]
    public async Task<IActionResult> Get(CancellationToken ct)
    {
        if (!Allowed) return Forbid();
        Response.Headers.CacheControl = "private, no-store";
        try
        {
            var (items, version) = await Read(ct);
            return Ok(new { items, version });
        }
        catch (Exception) { return StatusCode(503, new { message = "Cannot read certificate setup. Check Azure container and read access." }); }
    }

    [HttpPost]
    public async Task<IActionResult> Save(ProfileChange change, CancellationToken ct)
    {
        if (!Allowed) return Forbid();
        var p = change.Profile with { Name = change.Profile.Name.Trim(), Detail = change.Profile.Detail.Trim() };
        if (p.Kind is not ("project" or "company" or "signature") ||
            !CertificateAssets.Valid(p.Key, p.Kind) || p.Name.Length is 0 or > 150 || p.Detail.Length > 200 ||
            (p.Kind == "signature" && (p.Detail.Length is 0 or > 100 || p.Name.Length > 100)))
            return BadRequest(new { message = "Check name, image and designation." });
        var stale = new { message = "Setup changed. Refresh before editing again." };
        try
        {
            var (items, version) = await Read(ct);
            if (change.Version != version) return Conflict(stale);
            if (items.Any(x => x.Id != p.Id && x.Kind == p.Kind && x.Name.Equals(p.Name, StringComparison.OrdinalIgnoreCase)))
                return Conflict(new { message = "This name already exists. Edit its profile instead." });
            if (p.Active && await assets.Read(p.Key, ct) == null)
                return BadRequest(new { message = "Missing or oversized image." });
            if (p.Id == "") items.Add(p with { Id = Guid.NewGuid().ToString("N") });
            else
            {
                var i = items.FindIndex(x => x.Id == p.Id && x.Kind == p.Kind);
                if (i < 0) return NotFound();
                items[i] = p;
            }
            var options = new BlobUploadOptions {
                Conditions = version == "" ? new() { IfNoneMatch = ETag.All } : new() { IfMatch = new ETag(version) }
            };
            var saved = await Catalog.UploadAsync(BinaryData.FromObjectAsJson(items), options, ct);
            return Ok(new { items, version = saved.Value.ETag.ToString() });
        }
        catch (RequestFailedException ex) when (ex.Status is 409 or 412) { return Conflict(stale); }
        catch (Exception) { return StatusCode(503, new { message = "Cannot save setup. Check image and Azure write access." }); }
    }
}
