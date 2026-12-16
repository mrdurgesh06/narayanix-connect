using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NarayanixConnect.Api.Data;
using NarayanixConnect.Api.Dtos;
using NarayanixConnect.Api.Entities;
using NarayanixConnect.Api.Security;
using NarayanixConnect.Api.Services;

namespace NarayanixConnect.Api.Controllers;

/// <summary>Bulk certificate generation (up to 500 rows per batch) and batch history.</summary>
[ApiController]
[Route("api/admin/certificates")]
[Authorize]
public class AdminCertificateBatchesController(AppDbContext db, BulkCertificateService bulk, AuditService audit,
    ILogger<AdminCertificateBatchesController> logger) : ControllerBase
{
    /// <summary>Checks every row and reports Valid / Invalid / Duplicate. Nothing is saved.</summary>
    [HttpPost("bulk/validate")]
    [RequirePermission(PermissionCatalog.CertificatesCreate)]
    public async Task<IActionResult> Validate([FromBody] BulkRequest? request, CancellationToken ct)
    {
        var shape = BulkCertificateService.ValidateShape(request);
        if (shape is not null) return BadRequest(new { success = false, message = shape });

        var (ctx, error) = await bulk.ResolveContextAsync(request!, ct);
        if (ctx is null) return BadRequest(new { success = false, message = error });

        var checkedRows = await bulk.CheckAsync(ctx, request!.Rows!, ct);
        var rows = checkedRows.Select(r => r.Dto).ToList();
        return Ok(new
        {
            success = true,
            data = new
            {
                rows,
                total = rows.Count,
                valid = rows.Count(r => r.Status == RowStatuses.Valid),
                invalid = rows.Count(r => r.Status == RowStatuses.Invalid),
                duplicates = rows.Count(r => r.Status == RowStatuses.Duplicate)
            }
        });
    }

    /// <summary>
    /// Issues the batch in ONE transaction (all or nothing). Every row must be valid, skipped by the admin, or an accepted duplicate.
    /// The same RequestKey can never create a second batch: a retry returns the batch that already exists.
    /// </summary>
    [HttpPost("bulk")]
    [RequirePermission(PermissionCatalog.CertificatesCreate)]
    public async Task<IActionResult> Create([FromBody] BulkRequest? request, CancellationToken ct)
    {
        var shape = BulkCertificateService.ValidateShape(request);
        if (shape is not null) return BadRequest(new { success = false, message = shape });
        var key = (request!.RequestKey ?? string.Empty).Trim();
        if (!CertificateRules.RequestKeyPattern.IsMatch(key))
            return BadRequest(new { success = false, message = "Missing or invalid request key. Reload the page and try again." });

        try
        {
            var replay = await db.CertificateBatches.AsNoTracking().FirstOrDefaultAsync(b => b.RequestKey == key, ct);
            if (replay is not null) return Ok(await ReplayAsync(replay, ct));

            var (ctx, error) = await bulk.ResolveContextAsync(request, ct);
            if (ctx is null) return BadRequest(new { success = false, message = error });

            var skipped = (request.SkippedRows ?? new()).GroupBy(s => s.RowNumber).Select(g => g.First()).ToDictionary(s => s.RowNumber);
            var accepted = (request.AcceptedDuplicateRows ?? new()).ToHashSet();
            var toCheck = request.Rows!.Where(r => !skipped.ContainsKey(r.RowNumber)).ToList();
            var checkedRows = await bulk.CheckAsync(ctx, toCheck, ct);

            var blocking = checkedRows.Where(r => r.Dto.Status == RowStatuses.Invalid ||
                (r.Dto.Status == RowStatuses.Duplicate && !accepted.Contains(r.Dto.Row))).Select(r => r.Dto).ToList();
            if (blocking.Count > 0)
                return UnprocessableEntity(new
                {
                    success = false,
                    code = "ROWS_NEED_ATTENTION",
                    message = $"{blocking.Count} row(s) must be corrected, skipped or confirmed before the batch can be created.",
                    rows = blocking
                });

            var issue = checkedRows.Select(r => (Row: r.Dto.Row, Entity: r.Entity!)).ToList();
            if (issue.Count == 0) return BadRequest(new { success = false, message = "Every row was skipped: nothing to issue." });

            await AssignIdsAsync(issue.Select(i => i.Entity).ToList(), ct);

            var report = new List<BatchReportRow>();
            report.AddRange(issue.Select(i => new BatchReportRow(i.Row, "Created", i.Entity.StudentName, i.Entity.CertificateId, null)));
            report.AddRange(skipped.Values.Select(s => new BatchReportRow(s.RowNumber, "Skipped", s.StudentName, null,
                string.IsNullOrWhiteSpace(s.Reason) ? "Skipped by admin" : s.Reason!.Trim())));
            report = report.OrderBy(r => r.Row).ToList();

            var adminId = User.AdminId();
            var now = DateTime.UtcNow;
            CertificateBatch? batch = null;
            var entities = issue.Select(i => i.Entity).ToList();

            try
            {
                await db.InTransactionAsync(async () =>
                {
                    db.ChangeTracker.Clear();
                    batch = new CertificateBatch
                    {
                        BatchCode = CertificateRules.NewBatchCode(now),
                        RequestKey = key,
                        FileName = Trim(request.FileName, 200),
                        ProgramType = ctx.DefaultProgramType,
                        Status = skipped.Count > 0 ? BatchStatuses.CompletedWithSkips : BatchStatuses.Completed,
                        TotalRows = request.Rows!.Count,
                        ValidRows = issue.Count,
                        InvalidRows = 0,
                        SkippedRows = skipped.Count,
                        CreatedCount = issue.Count,
                        CompanyLogoId = ctx.Logo?.Id,
                        ProjectId = ctx.DefaultProject?.Id,
                        SignatoryId = ctx.Signatory.Id,
                        SealKey = ctx.SealKey,
                        ReportJson = BulkCertificateService.SerializeReport(report),
                        CreatedByAdminId = adminId,
                        CompletedAt = now
                    };
                    db.CertificateBatches.Add(batch);
                    await db.SaveChangesAsync(ct);

                    foreach (var c in entities)
                    {
                        c.BatchId = batch.Id;
                        c.CreatedByAdminId = adminId;
                        db.Certificates.Add(c);
                    }
                    await audit.AddAsync(User, "Batch.Created", $"Batch {batch.BatchCode}: {entities.Count} certificate(s) issued, {skipped.Count} skipped", null,
                        new { batch.BatchCode, batch.FileName, issued = entities.Count, skipped = skipped.Count }, ct);
                    await db.SaveChangesAsync(ct);
                }, ct);
            }
            catch (DbUpdateException ex) when (ex.IsUniqueViolation())
            {
                db.ChangeTracker.Clear();
                var again = await db.CertificateBatches.AsNoTracking().FirstOrDefaultAsync(b => b.RequestKey == key, ct);
                if (again is not null) return Ok(await ReplayAsync(again, ct));
                throw;
            }

            var created = await db.Certificates.AsNoTracking().Where(c => c.BatchId == batch!.Id).OrderBy(c => c.Id).ToListAsync(ct);
            return StatusCode(StatusCodes.Status201Created, new
            {
                success = true,
                message = $"{created.Count} certificate(s) created.",
                data = new { replayed = false, batch = await ToDtoAsync(batch!, ct), certificates = created.Select(c => c.ToDto()), report }
            });
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Bulk certificate creation failed");
            return StatusCode(500, new { success = false, message = "The batch could not be created. Nothing was saved; you can safely try again." });
        }
    }

    [HttpGet("batches")]
    [RequirePermission(PermissionCatalog.CertificatesView)]
    public async Task<IActionResult> Batches([FromQuery] int page = 1, [FromQuery] int pageSize = 20, [FromQuery] string? search = null, CancellationToken ct = default)
    {
        var p = Math.Max(1, page);
        var size = Math.Clamp(pageSize, 1, 100);
        IQueryable<CertificateBatch> q = db.CertificateBatches.AsNoTracking();
        var term = (search ?? string.Empty).Trim();
        if (term.Length > 0) q = q.Where(b => b.BatchCode.Contains(term) || (b.FileName != null && b.FileName.Contains(term)));

        var total = await q.CountAsync(ct);
        var rows = await q.OrderByDescending(b => b.CreatedAt).ThenByDescending(b => b.Id).Skip((p - 1) * size).Take(size).ToListAsync(ct);
        var names = await AdminNamesAsync(rows.Select(r => r.CreatedByAdminId), ct);
        return Ok(new
        {
            success = true,
            data = new PagedResult<BatchDto>(rows.Select(b => ToDto(b, names)).ToList(), total, p, size)
        });
    }

    [HttpGet("batches/{id:int}")]
    [RequirePermission(PermissionCatalog.CertificatesView)]
    public async Task<IActionResult> Batch(int id, CancellationToken ct)
    {
        var batch = await db.CertificateBatches.AsNoTracking().FirstOrDefaultAsync(b => b.Id == id, ct);
        if (batch is null) return NotFound(new { success = false, message = "Batch not found." });
        return Ok(new { success = true, data = await DetailAsync(batch, false, ct) });
    }

    /* ---------------- helpers ---------------- */

    private async Task<object> ReplayAsync(CertificateBatch batch, CancellationToken ct) =>
        new { success = true, message = "This batch was already created; nothing new was issued.", data = await DetailAsync(batch, true, ct) };

    private async Task<object> DetailAsync(CertificateBatch batch, bool replayed, CancellationToken ct)
    {
        var certs = await db.Certificates.AsNoTracking().Where(c => c.BatchId == batch.Id).OrderBy(c => c.Id).ToListAsync(ct);
        return new
        {
            replayed,
            batch = await ToDtoAsync(batch, ct),
            certificates = certs.Select(c => c.ToDto()),
            report = BulkCertificateService.ParseReport(batch.ReportJson)
        };
    }

    private async Task<BatchDto> ToDtoAsync(CertificateBatch b, CancellationToken ct) =>
        ToDto(b, await AdminNamesAsync(new int?[] { b.CreatedByAdminId }, ct));

    private static BatchDto ToDto(CertificateBatch b, Dictionary<int, string> names) =>
        new(b.Id, b.BatchCode, b.FileName, b.ProgramType, b.Status, b.TotalRows, b.ValidRows, b.InvalidRows, b.SkippedRows,
            b.CreatedCount, b.CompanyLogoId, b.ProjectId, b.SignatoryId, b.SealKey, b.CreatedAt, b.CompletedAt,
            b.CreatedByAdminId is int a && names.TryGetValue(a, out var n) ? n : null);

    private async Task<Dictionary<int, string>> AdminNamesAsync(IEnumerable<int?> ids, CancellationToken ct)
    {
        var list = ids.Where(i => i.HasValue).Select(i => i!.Value).Distinct().ToList();
        if (list.Count == 0) return new();
        return await db.Admins.AsNoTracking().Where(a => list.Contains(a.Id)).ToDictionaryAsync(a => a.Id, a => a.Name, ct);
    }

    private async Task AssignIdsAsync(List<Certificate> entities, CancellationToken ct)
    {
        var used = new HashSet<string>();
        foreach (var c in entities) c.CertificateId = CertificateRules.NewCertificateId(c.ProgramType, c.IssueDate.Year, used);

        for (var round = 0; round < 5; round++)
        {
            var ids = entities.Select(e => e.CertificateId).ToList();
            var taken = (await db.Certificates.AsNoTracking().Where(c => ids.Contains(c.CertificateId)).Select(c => c.CertificateId).ToListAsync(ct)).ToHashSet();
            if (taken.Count == 0) return;
            foreach (var c in entities.Where(e => taken.Contains(e.CertificateId)))
                c.CertificateId = CertificateRules.NewCertificateId(c.ProgramType, c.IssueDate.Year, used);
        }
        throw new InvalidOperationException("Could not generate unique certificate IDs.");
    }

    private static string? Trim(string? v, int max)
    {
        var s = InputValidator.Clean(v);
        if (s.Length == 0) return null;
        return s.Length > max ? s[..max] : s;
    }
}
