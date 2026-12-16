using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using NarayanixConnect.Api.Data;
using NarayanixConnect.Api.Entities;
using NarayanixConnect.Api.Security;

namespace NarayanixConnect.Api.Services;

/// <summary>Append-only audit trail. Rows are added to the current DbContext; the caller's SaveChangesAsync persists them.</summary>
public sealed class AuditService(AppDbContext db)
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private readonly Dictionary<int, string?> names = new();

    public async Task AddAsync(ClaimsPrincipal user, string action, string summary, Certificate? cert = null,
        object? details = null, CancellationToken ct = default)
    {
        int? adminId = user.FindFirst("id") is { } c && int.TryParse(c.Value, out var id) ? id : null;
        string? adminName = null;
        if (adminId is int aid && !names.TryGetValue(aid, out adminName))
        {
            adminName = await db.Admins.AsNoTracking().Where(a => a.Id == aid).Select(a => a.Name).FirstOrDefaultAsync(ct);
            names[aid] = adminName;
        }

        db.CertificateAudits.Add(new CertificateAuditLog
        {
            CertificateRowId = cert?.Id > 0 ? cert.Id : null,
            CertificateCode = cert?.CertificateId,
            Action = action,
            Summary = summary.Length > 300 ? summary[..300] : summary,
            DetailsJson = details is null ? null : JsonSerializer.Serialize(details, Json),
            AdminId = adminId,
            AdminName = adminName is { Length: > 100 } ? adminName[..100] : adminName
        });
    }
}

public static class CertificateSettingsStore
{
    /// <summary>The singleton settings row, or defaults if it has not been saved yet (nothing is written on read).</summary>
    public static async Task<CertificateSetting> GetAsync(AppDbContext db, CancellationToken ct) =>
        await db.CertificateSettings.AsNoTracking().FirstOrDefaultAsync(s => s.Id == CertificateSetting.SingletonId, ct)
        ?? new CertificateSetting { Id = CertificateSetting.SingletonId };
}

public static class AssetImageHelper
{
    /// <summary>
    /// Turns an upload (or an image that already exists in Azure) into a validated, stored blob key.
    /// The content is checked by its bytes, not by file name or content type; a replaced image always gets a NEW key.
    /// </summary>
    public static async Task<(string? Key, ImageInfo? Info, string? Error)> ResolveAsync(
        CertificateAssets assets, IFormFile? file, string? existingKey, string kind, string label,
        int maxMb, bool required, CancellationToken ct)
    {
        if (!assets.Configured)
            return (null, null, "Azure Blob storage is not configured on the server (AzureBlob__ConnectionString).");

        try
        {
            if (file is not null && file.Length > 0)
            {
                var max = Math.Clamp(maxMb, 1, 5) * 1024L * 1024L;
                if (file.Length > max) return (null, null, $"The image is too large (maximum {Math.Clamp(maxMb, 1, 5)} MB).");

                using var ms = new MemoryStream((int)file.Length);
                await file.CopyToAsync(ms, ct);
                var bytes = ms.ToArray();
                if (!ImageInspector.TryInspect(bytes, out var info, out var error)) return (null, null, error);

                var key = await assets.UploadAsync(kind, label, bytes, info!, ct);
                return (key, info, null);
            }

            var existing = (existingKey ?? string.Empty).Trim();
            if (existing.Length > 0)
            {
                if (!CertificateAssets.Valid(existing, kind)) return (null, null, "That Azure image path is not allowed.");
                var bytes = await assets.Read(existing, ct);
                if (bytes is null) return (null, null, "That image was not found in Azure Blob storage.");
                if (!ImageInspector.TryInspect(bytes, out var info, out var error)) return (null, null, error);
                return (existing, info, null);
            }

            return required ? (null, null, "Please upload an image or choose one already in Azure.") : (null, null, null);
        }
        catch (Azure.RequestFailedException ex) when (ex.Status == 404)
        {
            return (null, null, "That image was not found in Azure Blob storage.");
        }
        catch (Azure.RequestFailedException)
        {
            return (null, null, "Azure Blob storage rejected the request. Check the container and credentials.");
        }
    }
}

public static class ExecutionHelpers
{
    /// <summary>Runs a unit of work in one transaction, compatible with EnableRetryOnFailure.</summary>
    public static Task InTransactionAsync(this AppDbContext db, Func<Task> work, CancellationToken ct = default)
    {
        var strategy = db.Database.CreateExecutionStrategy();
        return strategy.ExecuteAsync(async () =>
        {
            await using var tx = await db.Database.BeginTransactionAsync(ct);
            await work();
            await tx.CommitAsync(ct);
        });
    }

    public static bool IsUniqueViolation(this DbUpdateException ex) =>
        ex.InnerException?.Message.Contains("UNIQUE KEY", StringComparison.OrdinalIgnoreCase) == true ||
        ex.InnerException?.Message.Contains("duplicate key", StringComparison.OrdinalIgnoreCase) == true;
}
