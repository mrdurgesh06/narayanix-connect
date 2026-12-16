using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NarayanixConnect.Api.Data;
using NarayanixConnect.Api.Dtos;
using NarayanixConnect.Api.Entities;
using NarayanixConnect.Api.Security;
using NarayanixConnect.Api.Services;

namespace NarayanixConnect.Api.Controllers;

public class SignatoryForm
{
    public string? FullName { get; set; }
    public string? Designation { get; set; }
    public IFormFile? Signature { get; set; }
    public string? ExistingSignatureKey { get; set; }
    public IFormFile? Seal { get; set; }
    public string? ExistingSealKey { get; set; }
    public bool RemoveSeal { get; set; }
    public bool IsDefault { get; set; }
}

/// <summary>
/// Authorised signatories (name, designation, signature image, optional seal). Restricted: only Super Admins and staff who were
/// explicitly given the "certificates.signatories" permission can read or change them.
/// </summary>
[ApiController]
[Route("api/admin/certificates/signatories")]
[Authorize]
[RequirePermission(PermissionCatalog.CertificatesSignatories)]
public class AdminSignatoriesController(AppDbContext db, CertificateAssets assets, AuditService audit,
    ILogger<AdminSignatoriesController> logger) : ControllerBase
{
    private const long MaxRequest = 13 * 1024 * 1024;

    [HttpGet]
    public async Task<IActionResult> List([FromQuery] string? search, [FromQuery] string? status,
        [FromQuery] int page = 1, [FromQuery] int pageSize = 12, CancellationToken ct = default)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 100);

        IQueryable<Signatory> q = db.Signatories.AsNoTracking();
        q = status switch
        {
            "archived" => q.Where(x => x.IsArchived),
            "inactive" => q.Where(x => !x.IsArchived && !x.IsActive),
            "active" => q.Where(x => !x.IsArchived && x.IsActive),
            "all" => q,
            _ => q.Where(x => !x.IsArchived)
        };

        var term = (search ?? string.Empty).Trim();
        if (term.Length > 0) q = q.Where(x => x.FullName.Contains(term) || x.Designation.Contains(term));

        var total = await q.CountAsync(ct);
        var rows = await q.OrderByDescending(x => x.IsDefault).ThenBy(x => x.FullName)
            .Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ct);
        return Ok(new { success = true, data = new PagedResult<SignatoryDto>(rows.Select(x => x.ToDto()).ToList(), total, page, pageSize) });
    }

    [HttpPost]
    [RequestSizeLimit(MaxRequest)]
    [RequestFormLimits(MultipartBodyLengthLimit = MaxRequest)]
    public async Task<IActionResult> Create([FromForm] SignatoryForm form, CancellationToken ct)
    {
        var s = new Signatory { CreatedByAdminId = User.AdminId(), UpdatedByAdminId = User.AdminId() };
        var problem = await Fill(s, form, null, ct);
        if (problem is not null) return problem;

        try
        {
            var hasDefault = await db.Signatories.AnyAsync(x => x.IsDefault && !x.IsArchived && x.IsActive, ct);
            db.Signatories.Add(s);
            await audit.AddAsync(User, "Signatory.Created", $"Signatory '{s.FullName}' added", details: new { s.FullName, s.Designation, s.SignatureKey, s.SealKey }, ct: ct);
            await db.SaveChangesAsync(ct);
            if (form.IsDefault || !hasDefault) await MakeDefaultAsync(s, ct);
            return StatusCode(StatusCodes.Status201Created, new { success = true, message = "Signatory added.", data = s.ToDto() });
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Create signatory failed");
            return StatusCode(500, new { success = false, message = "Unable to save the signatory." });
        }
    }

    [HttpPut("{id:int}")]
    [RequestSizeLimit(MaxRequest)]
    [RequestFormLimits(MultipartBodyLengthLimit = MaxRequest)]
    public async Task<IActionResult> Update(int id, [FromForm] SignatoryForm form, CancellationToken ct)
    {
        var s = await db.Signatories.FirstOrDefaultAsync(x => x.Id == id, ct);
        if (s is null) return NotFound(new { success = false, message = "Signatory not found." });

        var oldSig = s.SignatureKey;
        var oldSeal = s.SealKey;
        var problem = await Fill(s, form, id, ct);
        if (problem is not null) return problem;

        s.UpdatedByAdminId = User.AdminId();
        await audit.AddAsync(User, "Signatory.Updated", $"Signatory '{s.FullName}' updated" +
            (oldSig != s.SignatureKey ? " (signature replaced)" : "") + (oldSeal != s.SealKey ? " (seal changed)" : ""),
            details: new { s.FullName, s.Designation, oldSignature = oldSig, newSignature = s.SignatureKey, oldSeal, newSeal = s.SealKey }, ct: ct);
        await db.SaveChangesAsync(ct);
        if (form.IsDefault && !s.IsDefault && s is { IsActive: true, IsArchived: false }) await MakeDefaultAsync(s, ct);
        return Ok(new { success = true, message = "Signatory updated.", data = s.ToDto() });
    }

    [HttpPost("{id:int}/default")]
    public async Task<IActionResult> SetDefault(int id, CancellationToken ct)
    {
        var s = await db.Signatories.FirstOrDefaultAsync(x => x.Id == id, ct);
        if (s is null) return NotFound(new { success = false, message = "Signatory not found." });
        if (s.IsArchived || !s.IsActive) return Conflict(new { success = false, message = "Only an active signatory can be the default." });
        await MakeDefaultAsync(s, ct);
        await audit.AddAsync(User, "Signatory.Default", $"'{s.FullName}' set as the default signatory", ct: ct);
        await db.SaveChangesAsync(ct);
        return Ok(new { success = true, message = "Default signatory updated.", data = s.ToDto() });
    }

    [HttpPost("{id:int}/activate")]
    public Task<IActionResult> Activate(int id, CancellationToken ct) => Change(id, "Signatory.Activated", ct,
        s => s.IsArchived ? "Restore the signatory first." : Apply(() => s.IsActive = true));

    [HttpPost("{id:int}/deactivate")]
    public Task<IActionResult> Deactivate(int id, CancellationToken ct) => Change(id, "Signatory.Deactivated", ct,
        s => s.IsDefault ? "Set another signatory as the default first." : Apply(() => s.IsActive = false));

    [HttpPost("{id:int}/archive")]
    public Task<IActionResult> Archive(int id, CancellationToken ct) => Change(id, "Signatory.Archived", ct,
        s => s.IsDefault ? "Set another signatory as the default first." : Apply(() => { s.IsArchived = true; s.IsActive = false; }));

    [HttpPost("{id:int}/restore")]
    public Task<IActionResult> Restore(int id, CancellationToken ct) => Change(id, "Signatory.Restored", ct,
        s => Apply(() => { s.IsArchived = false; s.IsActive = true; }));

    private static string? Apply(Action a) { a(); return null; }

    private async Task<IActionResult> Change(int id, string action, CancellationToken ct, Func<Signatory, string?> change)
    {
        var s = await db.Signatories.FirstOrDefaultAsync(x => x.Id == id, ct);
        if (s is null) return NotFound(new { success = false, message = "Signatory not found." });
        var problem = change(s);
        if (problem is not null) return Conflict(new { success = false, message = problem });

        s.UpdatedByAdminId = User.AdminId();
        await audit.AddAsync(User, action, $"Signatory '{s.FullName}': {action.Split('.')[1].ToLowerInvariant()}", ct: ct);
        await db.SaveChangesAsync(ct);
        return Ok(new { success = true, data = s.ToDto() });
    }

    private async Task<IActionResult?> Fill(Signatory s, SignatoryForm form, int? ignoreId, CancellationToken ct)
    {
        var name = InputValidator.Clean(form.FullName);
        var designation = InputValidator.Clean(form.Designation);
        if (name.Length < 2) return BadRequest(new { success = false, message = "Full name is required." });
        if (designation.Length < 2) return BadRequest(new { success = false, message = "Designation is required." });
        var tooLong = InputValidator.FirstTooLong(("Full name", name, 100), ("Designation", designation, 100));
        if (tooLong is not null) return BadRequest(new { success = false, message = tooLong });

        if (await db.Signatories.AnyAsync(x => x.Id != (ignoreId ?? 0) && !x.IsArchived && x.FullName == name && x.Designation == designation, ct))
            return Conflict(new { success = false, message = "This signatory (same name and designation) already exists." });

        var settings = await CertificateSettingsStore.GetAsync(db, ct);

        // Signature: required when creating; optional replacement when editing.
        if (form.Signature is { Length: > 0 } || !string.IsNullOrWhiteSpace(form.ExistingSignatureKey) || ignoreId is null)
        {
            var (key, info, error) = await AssetImageHelper.ResolveAsync(assets, form.Signature, form.ExistingSignatureKey, "signature",
                name + "-signature", settings.MaxImageMb, true, ct);
            if (key is null) return BadRequest(new { success = false, message = error });
            s.SignatureKey = key;
            _ = info; // PNG transparency is reported to the UI as a hint only; JPG signatures are allowed but look boxed.
        }

        if (form.Seal is { Length: > 0 } || !string.IsNullOrWhiteSpace(form.ExistingSealKey))
        {
            var (key, _, error) = await AssetImageHelper.ResolveAsync(assets, form.Seal, form.ExistingSealKey, "seal",
                name + "-seal", settings.MaxImageMb, true, ct);
            if (key is null) return BadRequest(new { success = false, message = error });
            s.SealKey = key;
        }
        else if (form.RemoveSeal) s.SealKey = null;

        s.FullName = name;
        s.Designation = designation;
        return null;
    }

    private Task MakeDefaultAsync(Signatory target, CancellationToken ct) => db.InTransactionAsync(async () =>
    {
        var others = await db.Signatories.Where(x => x.IsDefault && x.Id != target.Id).ToListAsync(ct);
        foreach (var o in others) o.IsDefault = false;
        await db.SaveChangesAsync(ct);
        target.IsDefault = true;
        await db.SaveChangesAsync(ct);
    }, ct);
}
