if (-not (Test-Path "backend/artisan")) { Write-Error "Run inside MSM"; exit 1 }

function Read-File($path) { [IO.File]::ReadAllText((Join-Path (Get-Location).Path $path)) }
function Save-File($path, $text) {
    $full = Join-Path (Get-Location).Path $path
    New-Item -ItemType Directory -Force -Path (Split-Path $full) | Out-Null
    [IO.File]::WriteAllText($full, $text, (New-Object Text.UTF8Encoding $false))
    Write-Host "Saved $path"
}
function Swap($code, $old, $new) {
    if (-not $code.Contains($old)) { Write-Warning "Not found: $old" }
    $code.Replace($old, $new)
}

# ---------- database ----------
Save-File "backend/database/migrations/2030_01_13_000000_create_documents_tables.php" @'
<?php

use App\Models\Permission;
use App\Models\Role;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('documents_in', function (Blueprint $t) {
            $t->id();
            $t->string('bringer_name', 150);
            $t->string('phone', 20);
            $t->string('position', 100);
            $t->date('received_date')->index();
            $t->string('from_office', 150);
            $t->string('document_name', 200);
            $t->string('attachment_path')->nullable();
            $t->string('attachment_name', 150)->nullable();
            $t->unsignedInteger('attachment_size')->nullable();
            $t->unsignedBigInteger('created_by')->nullable();
            $t->timestamps();
        });

        Schema::create('documents_out', function (Blueprint $t) {
            $t->id();
            $t->string('document_name', 200);
            $t->string('category', 10);
            $t->string('recipient', 150);
            $t->string('phone', 20)->nullable();
            $t->string('sent_to', 150);
            $t->date('sent_date')->index();
            $t->date('received_date')->nullable();
            $t->string('status', 10)->default('pending');
            $t->unsignedBigInteger('created_by')->nullable();
            $t->timestamps();
        });

        // Documents may hold personal data: technicians use the module, viewers do not see it by default.
        foreach (['view', 'create', 'update'] as $action) {
            $p = Permission::firstOrCreate(['name' => "documents.$action"]);
            foreach (Role::where('name', 'technician')->get() as $role) {
                $role->permissions()->syncWithoutDetaching($p->id);
            }
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('documents_out');
        Schema::dropIfExists('documents_in');
    }
};
'@

# ---------- backend ----------
Save-File "backend/app/Modules/Documents/Controllers/DocumentController.php" @'
<?php

namespace App\Modules\Documents\Controllers;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use Illuminate\Http\Request;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;

class DocumentController extends Controller
{
    private const TABLES = ['in' => 'documents_in', 'out' => 'documents_out'];
    private const IN_KEYS = ['bringer_name', 'phone', 'position', 'received_date', 'from_office', 'document_name'];
    private const OUT_KEYS = ['document_name', 'category', 'recipient', 'phone', 'sent_to', 'sent_date', 'received_date', 'status'];
    private const MIME = [
        'pdf' => 'application/pdf',
        'doc' => 'application/msword',
        'docx' => 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'xls' => 'application/vnd.ms-excel',
        'xlsx' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'jpg' => 'image/jpeg',
        'jpeg' => 'image/jpeg',
        'png' => 'image/png',
        'webp' => 'image/webp',
    ];
    private const PHONE = '/^[0-9+\-\s()]{6,20}$/';

    private function can(Request $r, string $action): void
    {
        abort_unless($r->user()->hasPermission("documents.$action"), 403);
    }

    private function table(string $kind): string
    {
        return self::TABLES[$kind] ?? abort(404);
    }

    private function find(string $table, int $id)
    {
        return DB::table($table)->where('id', $id)->first() ?? abort(404);
    }

    private function ext(): array
    {
        return array_keys(self::MIME);
    }

    private function rules(string $kind): array
    {
        if ($kind === 'in') {
            return [
                'bringer_name' => 'required|string|max:150',
                'phone' => ['required', 'regex:' . self::PHONE],
                'position' => 'required|string|max:100',
                'received_date' => 'required|date_format:Y-m-d|before_or_equal:tomorrow',
                'from_office' => 'required|string|max:150',
                'document_name' => 'required|string|max:200',
            ];
        }

        return [
            'document_name' => 'required|string|max:200',
            'category' => 'required|in:office,faculty',
            'recipient' => 'required|string|max:150',
            'phone' => ['nullable', 'regex:' . self::PHONE],
            'sent_to' => 'required|string|max:150',
            'sent_date' => 'required|date_format:Y-m-d|before_or_equal:tomorrow',
            'received_date' => 'nullable|date_format:Y-m-d|after_or_equal:sent_date|before_or_equal:tomorrow',
            'status' => 'required|in:done,pending',
        ];
    }

    private function validated(Request $request, string $kind): array
    {
        $keys = $kind === 'in' ? self::IN_KEYS : self::OUT_KEYS;
        $input = $request->all();
        $clean = [];
        foreach ($keys as $key) {
            $value = $input[$key] ?? null;
            $value = is_string($value) ? trim($value) : $value;
            $clean[$key] = ($value === '' || $value === null) ? null : $value;
        }
        foreach (['category', 'status'] as $key) {
            if (isset($clean[$key]) && is_string($clean[$key])) {
                $clean[$key] = strtolower($clean[$key]);
            }
        }

        return Validator::make($clean, $this->rules($kind))->validate();
    }

    private function listQuery(string $kind)
    {
        $query = DB::table($this->table($kind));
        if ($kind === 'in') {
            return $query->selectRaw('id, bringer_name, phone, position, received_date, from_office, document_name, attachment_name, attachment_size, (attachment_path IS NOT NULL) as has_attachment, created_at')
                ->orderByDesc('received_date')->orderByDesc('id');
        }

        return $query->orderByDesc('sent_date')->orderByDesc('id');
    }

    private function signatureOk(string $ext, string $path): bool
    {
        $head = (string) file_get_contents($path, false, null, 0, 12);

        return match (true) {
            $ext === 'pdf' => str_starts_with($head, '%PDF'),
            in_array($ext, ['jpg', 'jpeg'], true) => str_starts_with($head, "\xFF\xD8\xFF"),
            $ext === 'png' => str_starts_with($head, "\x89PNG"),
            $ext === 'webp' => substr($head, 0, 4) === 'RIFF' && substr($head, 8, 4) === 'WEBP',
            in_array($ext, ['docx', 'xlsx'], true) => str_starts_with($head, 'PK'),
            in_array($ext, ['doc', 'xls'], true) => str_starts_with($head, "\xD0\xCF\x11\xE0"),
            default => false,
        };
    }

    /** Validates and stores the uploaded attachment, returning the columns to save. */
    private function stored(Request $request): array
    {
        if (! $request->hasFile('attachment')) {
            return [];
        }
        $request->validate(['attachment' => 'file|max:5120|mimes:' . implode(',', $this->ext())]);
        $file = $request->file('attachment');
        $ext = strtolower((string) $file->getClientOriginalExtension());
        abort_unless(in_array($ext, $this->ext(), true), 422, 'This file type is not allowed');
        abort_unless($this->signatureOk($ext, $file->getRealPath()), 422, 'The file content does not match its type');

        $original = Arr::last(explode('/', str_replace('\\', '/', (string) $file->getClientOriginalName())));
        $name = preg_replace('/[\x00-\x1F\x7F\\\\\/:*?"<>|]+/u', '_', $original) ?? '';
        $name = Str::limit($name, 120, '');
        if ($name === '' || ! str_ends_with(strtolower($name), '.' . $ext)) {
            $name = Str::limit($name, 110, '') . '.' . $ext;
        }

        $path = Storage::disk('local')->putFileAs('documents', $file, Str::uuid() . '.' . $ext);
        abort_unless($path, 500, 'Could not save the file');

        return ['attachment_path' => $path, 'attachment_name' => $name, 'attachment_size' => $file->getSize()];
    }

    private function discard(?string $path): void
    {
        if ($path && str_starts_with($path, 'documents/')) {
            Storage::disk('local')->delete($path);
        }
    }

    public function index(Request $request, string $kind)
    {
        $this->can($request, 'view');

        return $this->listQuery($kind)->get();
    }

    public function store(Request $request, string $kind)
    {
        $this->can($request, 'create');
        $table = $this->table($kind);
        $data = $this->validated($request, $kind);
        $file = $kind === 'in' ? $this->stored($request) : [];

        try {
            $id = DB::table($table)->insertGetId($data + $file + ['created_by' => $request->user()->id, 'created_at' => now(), 'updated_at' => now()]);
        } catch (\Throwable $e) {
            $this->discard($file['attachment_path'] ?? null);
            throw $e;
        }
        AuditLog::record("documents_{$kind}_created", $request->user()->id, null, null, ['id' => $id] + $data + Arr::only($file, ['attachment_name']));

        return response()->json($this->listQuery($kind)->where('id', $id)->first(), 201);
    }

    public function update(Request $request, string $kind, int $id)
    {
        $this->can($request, 'update');
        $table = $this->table($kind);
        $old = $this->find($table, $id);
        $data = $this->validated($request, $kind);

        $changes = [];
        if ($kind === 'in') {
            $changes = $this->stored($request);
            if (! $changes && $request->boolean('remove_attachment')) {
                $changes = ['attachment_path' => null, 'attachment_name' => null, 'attachment_size' => null];
            }
        }

        try {
            DB::table($table)->where('id', $id)->update($data + $changes + ['updated_at' => now()]);
        } catch (\Throwable $e) {
            $this->discard($changes['attachment_path'] ?? null);
            throw $e;
        }
        if ($changes && ! empty($old->attachment_path)) {
            $this->discard($old->attachment_path);
        }
        AuditLog::record("documents_{$kind}_updated", $request->user()->id, null, Arr::except((array) $old, ['attachment_path']), ['id' => $id] + $data + Arr::only($changes, ['attachment_name']));

        return $this->listQuery($kind)->where('id', $id)->first();
    }

    public function destroy(Request $request, string $kind, int $id)
    {
        abort_unless($request->user()->hasRole('admin'), 403);
        $table = $this->table($kind);
        $old = $this->find($table, $id);
        DB::table($table)->where('id', $id)->delete();
        $this->discard($old->attachment_path ?? null);
        AuditLog::record("documents_{$kind}_deleted", $request->user()->id, null, Arr::except((array) $old, ['attachment_path']));

        return ['message' => 'Deleted'];
    }

    public function markDone(Request $request, int $id)
    {
        $this->can($request, 'update');
        $old = $this->find('documents_out', $id);
        $changes = ['status' => 'done', 'received_date' => $old->received_date ?: max(now('Asia/Phnom_Penh')->toDateString(), (string) $old->sent_date)];
        DB::table('documents_out')->where('id', $id)->update($changes + ['updated_at' => now()]);
        AuditLog::record('documents_out_done', $request->user()->id, null, Arr::only((array) $old, ['status', 'received_date']), $changes);

        return $this->listQuery('out')->where('id', $id)->first();
    }

    public function file(Request $request, int $id)
    {
        $this->can($request, 'view');
        $row = $this->find('documents_in', $id);
        $path = $row->attachment_path;
        abort_unless($path && Storage::disk('local')->exists($path), 404);

        $ext = strtolower(pathinfo($path, PATHINFO_EXTENSION));
        AuditLog::record('documents_in_file_opened', $request->user()->id, null, null, ['id' => $id, 'file' => $row->attachment_name]);

        return response(Storage::disk('local')->get($path), 200, [
            'Content-Type' => self::MIME[$ext] ?? 'application/octet-stream',
            'Content-Disposition' => "attachment; filename=\"download.$ext\"; filename*=UTF-8''" . rawurlencode((string) $row->attachment_name),
            'X-Content-Type-Options' => 'nosniff',
            'Cache-Control' => 'private, no-store',
        ]);
    }
}
'@

$routes = Read-File "backend/routes/api.php"
if (-not $routes.Contains("v1/documents")) {
    $routes += @'

Route::prefix('v1/documents')->middleware(['auth:sanctum', \App\Http\Middleware\EnsureUserIsActive::class])->group(function () {
    $c = \App\Modules\Documents\Controllers\DocumentController::class;
    Route::get('in/{id}/file', [$c, 'file'])->whereNumber('id');
    Route::patch('out/{id}/done', [$c, 'markDone'])->whereNumber('id');
    Route::get('{kind}', [$c, 'index'])->whereIn('kind', ['in', 'out']);
    Route::post('{kind}', [$c, 'store'])->whereIn('kind', ['in', 'out']);
    Route::post('{kind}/{id}', [$c, 'update'])->whereIn('kind', ['in', 'out'])->whereNumber('id');
    Route::delete('{kind}/{id}', [$c, 'destroy'])->whereIn('kind', ['in', 'out'])->whereNumber('id');
});
'@
    Save-File "backend/routes/api.php" $routes
}

# ---------- tests ----------
Save-File "backend/tests/Feature/DocumentsTest.php" @'
<?php

namespace Tests\Feature;

use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\ApiTestCase;

class DocumentsTest extends ApiTestCase
{
    private const API = '/api/v1/documents';
    private const PDF = "%PDF-1.4\n1 0 obj<<>>endobj\n%%EOF";

    private function incoming(array $o = []): array
    {
        return $o + ['bringer_name' => 'Sok Dara', 'phone' => '012 345 678', 'position' => 'Clerk', 'received_date' => '2026-12-15', 'from_office' => 'Registrar', 'document_name' => 'Exam report'];
    }

    private function outgoing(array $o = []): array
    {
        return $o + ['document_name' => 'Schedule', 'category' => 'faculty', 'recipient' => 'Dr. Chan', 'sent_to' => 'Faculty of IT', 'sent_date' => '2026-12-14', 'status' => 'pending'];
    }

    private function pdf(string $name = 'report.pdf'): UploadedFile
    {
        return UploadedFile::fake()->createWithContent($name, self::PDF);
    }

    private function technician(): string
    {
        return $this->token($this->makeUser('technician', ['documents.view', 'documents.create', 'documents.update']));
    }

    public function test_access_follows_permissions_and_only_admin_deletes(): void
    {
        $none = $this->token($this->makeUser('guest'));
        $viewer = $this->token($this->makeUser('viewer', ['documents.view']));
        $tech = $this->technician();
        $admin = $this->token($this->makeUser('admin'));

        $this->using($none)->getJson(self::API . '/in')->assertForbidden();
        $this->using($none)->getJson(self::API . '/out')->assertForbidden();
        $this->using($viewer)->getJson(self::API . '/in')->assertOk();
        $this->using($viewer)->postJson(self::API . '/out', $this->outgoing())->assertForbidden();
        $this->using($viewer)->getJson(self::API . '/unknown')->assertNotFound();

        $id = $this->using($tech)->postJson(self::API . '/out', $this->outgoing())->assertCreated()->json('id');
        $this->using($tech)->deleteJson(self::API . "/out/$id")->assertForbidden();
        $this->using($admin)->deleteJson(self::API . "/out/$id")->assertOk();

        $this->assertDatabaseMissing('documents_out', ['id' => $id]);
        $this->assertDatabaseHas('audit_logs', ['action' => 'documents_out_deleted']);
    }

    public function test_bad_values_are_rejected(): void
    {
        $tech = $this->technician();

        $badIncoming = [
            ['bringer_name' => ''], ['phone' => 'abc'], ['phone' => ''], ['position' => ''], ['from_office' => ''],
            ['document_name' => ''], ['received_date' => '15/12/2026'], ['received_date' => '2999-01-01'],
        ];
        foreach ($badIncoming as $change) {
            $this->using($tech)->postJson(self::API . '/in', $this->incoming($change))->assertUnprocessable();
        }

        $badOutgoing = [
            ['category' => 'shop'], ['status' => 'maybe'], ['recipient' => ''], ['sent_to' => ''], ['phone' => 'abc'],
            ['sent_date' => '2999-01-01'], ['received_date' => '2026-12-01'],
        ];
        foreach ($badOutgoing as $change) {
            $this->using($tech)->postJson(self::API . '/out', $this->outgoing($change))->assertUnprocessable();
        }

        $this->using($tech)->postJson(self::API . '/out', $this->outgoing(['phone' => '', 'received_date' => '2026-12-15']))->assertCreated();
        $this->assertSame(0, DB::table('documents_in')->count());
    }

    public function test_attachments_are_checked_stored_privately_and_downloaded_with_permission(): void
    {
        Storage::fake('local');
        $json = ['Accept' => 'application/json'];
        $tech = $this->technician();
        $none = $this->token($this->makeUser('guest'));

        foreach ([
            UploadedFile::fake()->createWithContent('run.exe', 'MZ program'),
            UploadedFile::fake()->createWithContent('fake.pdf', '<html><script>alert(1)</script></html>'),
            UploadedFile::fake()->createWithContent('big.pdf', self::PDF . str_repeat('a', 5300 * 1024)),
        ] as $bad) {
            $this->using($tech)->post(self::API . '/in', $this->incoming(['attachment' => $bad]), $json)->assertUnprocessable();
        }
        $this->assertSame(0, DB::table('documents_in')->count());

        $id = $this->using($tech)->post(self::API . '/in', $this->incoming(['attachment' => $this->pdf('របាយការណ៍.pdf')]), $json)->assertCreated()->json('id');
        $row = DB::table('documents_in')->find($id);
        $this->assertSame('របាយការណ៍.pdf', $row->attachment_name);
        Storage::disk('local')->assertExists($row->attachment_path);

        $list = $this->using($tech)->getJson(self::API . '/in')->assertOk()->json();
        $this->assertArrayNotHasKey('attachment_path', $list[0]);

        $res = $this->using($tech)->get(self::API . "/in/$id/file")->assertOk()->assertHeader('X-Content-Type-Options', 'nosniff');
        $this->assertSame(self::PDF, $res->getContent());
        $this->using($none)->get(self::API . "/in/$id/file")->assertForbidden();
    }

    public function test_replacing_removing_and_deleting_clean_up_the_files(): void
    {
        Storage::fake('local');
        $json = ['Accept' => 'application/json'];
        $tech = $this->technician();
        $admin = $this->token($this->makeUser('admin'));

        $id = $this->using($tech)->post(self::API . '/in', $this->incoming(['attachment' => $this->pdf()]), $json)->assertCreated()->json('id');
        $first = DB::table('documents_in')->find($id)->attachment_path;

        $this->using($tech)->post(self::API . "/in/$id", $this->incoming(['document_name' => 'Updated', 'attachment' => $this->pdf('new.pdf')]), $json)->assertOk();
        $second = DB::table('documents_in')->find($id)->attachment_path;
        $this->assertNotSame($first, $second);
        Storage::disk('local')->assertMissing($first);
        Storage::disk('local')->assertExists($second);

        $this->using($tech)->post(self::API . "/in/$id", $this->incoming(['document_name' => 'Kept']), $json)->assertOk();
        $this->assertSame($second, DB::table('documents_in')->find($id)->attachment_path);

        $this->using($tech)->post(self::API . "/in/$id", $this->incoming(['remove_attachment' => '1']), $json)->assertOk();
        $this->assertNull(DB::table('documents_in')->find($id)->attachment_path);
        Storage::disk('local')->assertMissing($second);

        $again = $this->using($tech)->post(self::API . '/in', $this->incoming(['attachment' => $this->pdf()]), $json)->assertCreated()->json('id');
        $path = DB::table('documents_in')->find($again)->attachment_path;
        $this->using($admin)->deleteJson(self::API . "/in/$again")->assertOk();
        Storage::disk('local')->assertMissing($path);
    }

    public function test_marking_an_outgoing_document_done_sets_the_receipt_date(): void
    {
        $tech = $this->technician();
        $viewer = $this->token($this->makeUser('viewer', ['documents.view']));
        $id = $this->using($tech)->postJson(self::API . '/out', $this->outgoing())->assertCreated()->json('id');

        $this->using($viewer)->patchJson(self::API . "/out/$id/done")->assertForbidden();
        $this->using($tech)->patchJson(self::API . "/out/$id/done")->assertOk()->assertJsonPath('status', 'done');
        $this->assertNotNull(DB::table('documents_out')->find($id)->received_date);

        $this->using($tech)->patchJson(self::API . '/out/99999/done')->assertNotFound();
    }
}
'@

# ---------- page ----------
Save-File "web/src/features/documents/DocumentsPage.jsx" @'
import { Fragment, useEffect, useMemo, useState } from 'react'
import { api } from '../../shared/api/client'
import { getToken, clearToken } from '../../shared/auth'
import { tr } from '../../shared/i18n'

const ALLOWED = ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'jpg', 'jpeg', 'png', 'webp']
const IMAGES = ['jpg', 'jpeg', 'png', 'webp']
const MAX_BYTES = 5 * 1024 * 1024

const todayStr = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Phnom_Penh' })
const extOf = name => String(name || '').split('.').pop().toLowerCase()
const hasFile = r => Number(r.has_attachment) === 1
const statusText = s => tr(s === 'done' ? 'Done' : 'Not done')
const sizeText = n => {
  const v = Number(n || 0)
  return v >= 1048576 ? `${(v / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(v / 1024))} KB`
}
const fileIcon = ext => ({
  pdf: 'file-earmark-pdf text-danger', doc: 'file-earmark-word text-primary', docx: 'file-earmark-word text-primary',
  xls: 'file-earmark-excel text-success', xlsx: 'file-earmark-excel text-success',
}[ext] || 'file-earmark-image text-info')

const headers = () => ({ Accept: 'application/json', Authorization: `Bearer ${getToken()}` })

function failure(res, data) {
  if (res.status === 401) { clearToken(); window.location.reload() }
  const first = data?.errors ? Object.values(data.errors)[0]?.[0] : ''
  return new Error(first || data?.message || 'Request failed')
}

async function sendForm(path, body) {
  const res = await fetch(`/api/v1${path}`, { method: 'POST', headers: headers(), body })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw failure(res, data)
  return data
}

async function fetchFile(id) {
  const res = await fetch(`/api/v1/documents/in/${id}/file`, { headers: headers() })
  if (!res.ok) throw failure(res, {})
  return res.blob()
}

function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1500)
}

function Modal({ title, onClose, children, large }) {
  return (
    <>
      <div className="modal-backdrop fade show" />
      <div className="modal fade show d-block" tabIndex="-1" role="dialog" onMouseDown={e => e.target === e.currentTarget && onClose()}>
        <div className={`modal-dialog modal-dialog-centered modal-dialog-scrollable ${large ? 'modal-lg' : ''}`}>
          <div className="modal-content">
            <div className="modal-header"><h5 className="modal-title">{title}</h5><button type="button" className="btn-close" onClick={onClose} aria-label={tr('Close')} /></div>
            {children}
          </div>
        </div>
      </div>
    </>
  )
}

function InForm({ item, offices, positions, onClose, onSaved }) {
  const [f, setF] = useState(item
    ? { bringer_name: item.bringer_name, phone: item.phone || '', position: item.position || '', received_date: item.received_date || '', from_office: item.from_office || '', document_name: item.document_name || '' }
    : { bringer_name: '', phone: '', position: '', received_date: todayStr(), from_office: '', document_name: '' })
  const [file, setFile] = useState(null)
  const [removeOld, setRemoveOld] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k, v) => setF(prev => ({ ...prev, [k]: v }))
  const oldFile = item && hasFile(item) && !removeOld && !file

  function pick(e) {
    const chosen = e.target.files[0]
    e.target.value = ''
    if (!chosen) return
    if (!ALLOWED.includes(extOf(chosen.name))) return setError('This file type is not allowed')
    if (chosen.size > MAX_BYTES) return setError('File must be under 5 MB')
    setError('')
    setFile(chosen)
    setRemoveOld(false)
  }

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const body = new FormData()
    Object.entries(f).forEach(([k, v]) => body.append(k, String(v).trim()))
    if (file) body.append('attachment', file)
    if (removeOld) body.append('remove_attachment', '1')
    try {
      await sendForm(item ? `/documents/in/${item.id}` : '/documents/in', body)
      onSaved()
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  const input = (k, label, type = 'text', extra = {}) => (
    <div className="col-md-6">
      <label className="form-label small mb-0">{tr(label)}</label>
      <input className="form-control" type={type} required value={f[k]} onChange={e => set(k, e.target.value)} {...extra} />
    </div>
  )

  return (
    <Modal title={tr(item ? 'Edit document' : 'Add incoming')} onClose={onClose} large>
      <form onSubmit={submit}>
        <div className="modal-body">
          {error && <div className="alert alert-danger">{error}</div>}
          <div className="row g-2">
            <div className="col-12"><label className="form-label small mb-0">{tr('Document name')}</label>
              <input className="form-control" required maxLength="200" value={f.document_name} onChange={e => set('document_name', e.target.value)} /></div>
            {input('bringer_name', 'Brought by', 'text', { maxLength: 150 })}
            {input('phone', 'Phone', 'tel', { maxLength: 20, placeholder: '012 345 678' })}
            <div className="col-md-6">
              <label className="form-label small mb-0">{tr('Position')}</label>
              <input className="form-control" list="doc-positions" required maxLength="100" value={f.position} onChange={e => set('position', e.target.value)} />
              <datalist id="doc-positions">{positions.map(p => <option key={p} value={p} />)}</datalist>
            </div>
            <div className="col-md-6">
              <label className="form-label small mb-0">{tr('From office')}</label>
              <input className="form-control" list="doc-offices" required maxLength="150" value={f.from_office} onChange={e => set('from_office', e.target.value)} />
              <datalist id="doc-offices">{offices.map(p => <option key={p} value={p} />)}</datalist>
            </div>
            {input('received_date', 'Date received', 'date', { max: todayStr() })}
            <div className="col-12">
              <label className="form-label small mb-1">{tr('Attachment')}</label>
              <div className="d-flex flex-wrap align-items-center gap-2">
                <label className="btn btn-sm btn-outline-primary mb-0"><i className="bi bi-paperclip" /> {tr('Choose file')}
                  <input type="file" hidden accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.webp" onChange={pick} />
                </label>
                {file && <span className="small"><i className={`bi bi-${fileIcon(extOf(file.name))}`} /> {file.name} ({sizeText(file.size)}) <button type="button" className="btn btn-link btn-sm text-danger p-0" onClick={() => setFile(null)}>{tr('Remove file')}</button></span>}
                {oldFile && <span className="small"><i className={`bi bi-${fileIcon(extOf(item.attachment_name))}`} /> {item.attachment_name} ({sizeText(item.attachment_size)}) <button type="button" className="btn btn-link btn-sm text-danger p-0" onClick={() => setRemoveOld(true)}>{tr('Remove file')}</button></span>}
              </div>
              <div className="form-text">{tr('Allowed files')}</div>
            </div>
          </div>
        </div>
        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose}>{tr('Cancel')}</button>
          <button className="btn btn-primary" disabled={busy}>{tr('Save')}</button>
        </div>
      </form>
    </Modal>
  )
}

function OutForm({ item, offices, onClose, onSaved }) {
  const [f, setF] = useState(item
    ? { document_name: item.document_name || '', category: item.category || 'office', recipient: item.recipient || '', phone: item.phone || '', sent_to: item.sent_to || '', sent_date: item.sent_date || '', received_date: item.received_date || '', status: item.status || 'pending' }
    : { document_name: '', category: 'office', recipient: '', phone: '', sent_to: '', sent_date: todayStr(), received_date: '', status: 'pending' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k, v) => setF(prev => ({ ...prev, [k]: v }))

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const body = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, String(v).trim() === '' ? null : String(v).trim()]))
    try {
      await api(item ? `/documents/out/${item.id}` : '/documents/out', { method: 'POST', body: JSON.stringify(body) })
      onSaved()
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  const input = (k, label, type = 'text', extra = {}) => (
    <div className="col-md-6">
      <label className="form-label small mb-0">{tr(label)}</label>
      <input className="form-control" type={type} value={f[k]} onChange={e => set(k, e.target.value)} {...extra} />
    </div>
  )

  return (
    <Modal title={tr(item ? 'Edit document' : 'Add outgoing')} onClose={onClose} large>
      <form onSubmit={submit}>
        <div className="modal-body">
          {error && <div className="alert alert-danger">{error}</div>}
          <div className="row g-2">
            <div className="col-12"><label className="form-label small mb-0">{tr('Document name')}</label>
              <input className="form-control" required maxLength="200" value={f.document_name} onChange={e => set('document_name', e.target.value)} /></div>
            <div className="col-md-6">
              <label className="form-label small mb-0">{tr('Category')}</label>
              <select className="form-select" value={f.category} onChange={e => set('category', e.target.value)}>
                <option value="office">{tr('office')}</option><option value="faculty">{tr('faculty')}</option>
              </select>
            </div>
            {input('recipient', 'Recipient', 'text', { required: true, maxLength: 150 })}
            {input('phone', 'Phone', 'tel', { maxLength: 20, placeholder: '012 345 678' })}
            <div className="col-md-6">
              <label className="form-label small mb-0">{tr('Sent to office')}</label>
              <input className="form-control" list="doc-sent-to" required maxLength="150" value={f.sent_to} onChange={e => set('sent_to', e.target.value)} />
              <datalist id="doc-sent-to">{offices.map(p => <option key={p} value={p} />)}</datalist>
            </div>
            {input('sent_date', 'Date sent', 'date', { required: true, max: todayStr() })}
            {input('received_date', 'Date of receipt', 'date', { min: f.sent_date || undefined, max: todayStr() })}
            <div className="col-md-6">
              <label className="form-label small mb-0">{tr('Status')}</label>
              <select className="form-select" value={f.status} onChange={e => set('status', e.target.value)}>
                <option value="pending">{tr('Not done')}</option><option value="done">{tr('Done')}</option>
              </select>
            </div>
          </div>
        </div>
        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose}>{tr('Cancel')}</button>
          <button className="btn btn-primary" disabled={busy}>{tr('Save')}</button>
        </div>
      </form>
    </Modal>
  )
}

function Attachment({ item, onZoom }) {
  const ext = extOf(item.attachment_name)
  const image = IMAGES.includes(ext)
  const [url, setUrl] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (!image) return undefined
    let alive = true
    let made = ''
    fetchFile(item.id).then(blob => { if (alive) { made = URL.createObjectURL(blob); setUrl(made) } }).catch(e => setError(e.message))
    return () => { alive = false; if (made) URL.revokeObjectURL(made) }
  }, [item.id, image])

  return (
    <div>
      {error && <div className="alert alert-danger py-1 small">{error}</div>}
      {image && url && <img src={url} alt={item.attachment_name} className="img-fluid rounded border mb-2" style={{ maxHeight: 280, cursor: 'zoom-in' }} onClick={() => onZoom(url)} />}
      <div className="d-flex align-items-center gap-2">
        <i className={`bi bi-${fileIcon(ext)} fs-4`} />
        <div className="small text-break">{item.attachment_name}<div className="text-muted">{sizeText(item.attachment_size)}</div></div>
        <button className="btn btn-sm btn-outline-primary ms-auto text-nowrap" onClick={() => fetchFile(item.id).then(b => saveBlob(b, item.attachment_name)).catch(e => setError(e.message))}>
          <i className="bi bi-download" /> {tr('Download file')}
        </button>
      </div>
    </div>
  )
}

function Details({ kind, item, canEdit, onClose, onEdit, onZoom }) {
  const rows = kind === 'in'
    ? [['Document name', item.document_name], ['Brought by', item.bringer_name], ['Position', item.position], ['Phone', item.phone ? <a href={`tel:${item.phone.replace(/\s+/g, '')}`}>{item.phone}</a> : '-'], ['From office', item.from_office], ['Date received', item.received_date]]
    : [['Document name', item.document_name], ['Category', tr(item.category)], ['Recipient', item.recipient], ['Phone', item.phone ? <a href={`tel:${item.phone.replace(/\s+/g, '')}`}>{item.phone}</a> : '-'], ['Sent to office', item.sent_to], ['Date sent', item.sent_date], ['Date of receipt', item.received_date || '-'], ['Status', statusText(item.status)]]
  return (
    <Modal title={tr('Document details')} onClose={onClose} large>
      <div className="modal-body">
        <dl className="row small mb-3">
          {rows.map(([k, v]) => <Fragment key={k}><dt className="col-sm-4">{tr(k)}</dt><dd className="col-sm-8">{v}</dd></Fragment>)}
        </dl>
        {kind === 'in' && (hasFile(item) ? <Attachment item={item} onZoom={onZoom} /> : <div className="text-muted small"><i className="bi bi-paperclip" /> {tr('No attachment')}</div>)}
      </div>
      <div className="modal-footer">
        {canEdit && <button className="btn btn-outline-primary" onClick={onEdit}><i className="bi bi-pencil-square" /> {tr('Edit')}</button>}
        <button className="btn btn-secondary" onClick={onClose}>{tr('Close')}</button>
      </div>
    </Modal>
  )
}

export default function DocumentsPage({ user }) {
  const can = p => user.is_admin || user.permissions.includes(p)
  const [tab, setTab] = useState(localStorage.getItem('documents_tab') === 'out' ? 'out' : 'in')
  const [data, setData] = useState({ in: [], out: [] })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [category, setCategory] = useState('')
  const [status, setStatus] = useState('')
  const [sort, setSort] = useState('new')
  const [modal, setModal] = useState(null)
  const [zoom, setZoom] = useState(null)

  const load = () => Promise.all([api('/documents/in'), api('/documents/out')])
    .then(([i, o]) => setData({ in: i, out: o }))
    .catch(e => setError(e.message))
    .finally(() => setLoading(false))
  useEffect(() => { load() }, [])

  function changeTab(next) {
    setTab(next)
    localStorage.setItem('documents_tab', next)
    setSearch(''); setFrom(''); setTo(''); setCategory(''); setStatus(''); setSort('new')
  }
  const saved = () => { setModal(null); load() }

  const items = data[tab]
  const dateKey = tab === 'in' ? 'received_date' : 'sent_date'
  const offices = useMemo(() => [...new Set([...data.in.map(r => r.from_office), ...data.out.map(r => r.sent_to)].filter(Boolean))].sort(), [data])
  const positions = useMemo(() => [...new Set(data.in.map(r => r.position).filter(Boolean))].sort(), [data])

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase()
    const text = r => (tab === 'in'
      ? [r.document_name, r.bringer_name, r.position, r.phone, r.from_office, r.attachment_name]
      : [r.document_name, r.recipient, r.phone, r.sent_to]).join(' ').toLowerCase()
    const list = items.filter(r => (!from || r[dateKey] >= from) && (!to || r[dateKey] <= to)
      && (tab === 'in' || ((!category || r.category === category) && (!status || r.status === status)))
      && (!q || text(r).includes(q)))
    const order = {
      new: (a, b) => String(b[dateKey]).localeCompare(String(a[dateKey])) || b.id - a.id,
      old: (a, b) => String(a[dateKey]).localeCompare(String(b[dateKey])) || a.id - b.id,
      name: (a, b) => a.document_name.localeCompare(b.document_name),
    }[sort]
    return [...list].sort(order)
  }, [items, tab, dateKey, search, from, to, category, status, sort])

  async function run(work) {
    setError('')
    try { await work(); await load() } catch (e) { setError(e.message) }
  }
  const remove = r => window.confirm(`${tr('Delete this document?')} ${r.document_name}`) && run(() => api(`/documents/${tab}/${r.id}`, { method: 'DELETE' }))
  const markDone = r => run(() => api(`/documents/out/${r.id}/done`, { method: 'PATCH' }))

  const month = todayStr().slice(0, 7)
  const stats = tab === 'in'
    ? [['Total', shown.length, 'inbox', 'g1'], ['This month', shown.filter(r => String(r.received_date).startsWith(month)).length, 'calendar-event', 'g4'], ['With attachment', shown.filter(hasFile).length, 'paperclip', 'g2']]
    : [['Total', shown.length, 'send', 'g1'], ['Done', shown.filter(r => r.status === 'done').length, 'check2-circle', 'g2'], ['Not done', shown.filter(r => r.status !== 'done').length, 'hourglass-split', 'g3']]

  const actions = r => (
    <div className="btn-group btn-group-sm">
      <button className="btn btn-outline-primary" title={tr('View')} onClick={() => setModal({ type: 'view', item: r })}><i className="bi bi-eye" /></button>
      {can('documents.update') && <button className="btn btn-outline-secondary" title={tr('Edit')} onClick={() => setModal({ type: 'form', item: r })}><i className="bi bi-pencil-square" /></button>}
      {tab === 'out' && r.status !== 'done' && can('documents.update') && <button className="btn btn-outline-success" title={tr('Mark done')} onClick={() => markDone(r)}><i className="bi bi-check2-circle" /></button>}
      {user.is_admin && <button className="btn btn-outline-danger" title={tr('Delete')} onClick={() => remove(r)}><i className="bi bi-trash" /></button>}
    </div>
  )

  return (
    <div>
      <div className="d-flex flex-wrap gap-2 align-items-center mb-3">
        <h4 className="mb-0 me-auto">{tr('Documents')}</h4>
        {can('documents.create') && <button className="btn btn-primary" onClick={() => setModal({ type: 'form', item: null })}><i className="bi bi-plus-lg" /> {tr(tab === 'in' ? 'Add incoming' : 'Add outgoing')}</button>}
      </div>

      <ul className="nav nav-pills mb-3">
        {[['in', 'Incoming documents', 'box-arrow-in-down'], ['out', 'Outgoing documents', 'box-arrow-up']].map(([id, label, icon]) => (
          <li className="nav-item" key={id}>
            <button className={`nav-link ${tab === id ? 'active' : ''}`} style={tab === id ? { background: 'var(--brand)' } : {}} onClick={() => changeTab(id)}>
              <i className={`bi bi-${icon}`} /> {tr(label)} <span className="badge text-bg-light ms-1">{data[id].length}</span>
            </button>
          </li>
        ))}
      </ul>

      {error && <div className="alert alert-danger">{error}</div>}

      <div className="row g-3 mb-3">
        {stats.map(([label, value, icon, tone]) => (
          <div className="col-12 col-md-4" key={label}>
            <div className={`gcard ${tone} p-3 h-100`}>
              <i className={`bi bi-${icon} gicon`} />
              <div className="fs-3 fw-semibold lh-1 mt-2">{value}</div>
              <div className="small opacity-75 mt-1">{tr(label)}</div>
            </div>
          </div>
        ))}
      </div>

      <div className="row g-2 mb-3">
        <div className="col-lg-3"><div className="input-group"><span className="input-group-text"><i className="bi bi-search" /></span><input className="form-control" placeholder={tr('Search')} value={search} onChange={e => setSearch(e.target.value)} /></div></div>
        <div className="col-6 col-lg-2"><input className="form-control" type="date" aria-label={tr('From')} value={from} onChange={e => setFrom(e.target.value)} /></div>
        <div className="col-6 col-lg-2"><input className="form-control" type="date" aria-label={tr('To')} value={to} onChange={e => setTo(e.target.value)} /></div>
        {tab === 'out' && (
          <>
            <div className="col-6 col-lg-2"><select className="form-select" value={category} onChange={e => setCategory(e.target.value)}><option value="">{tr('All types')}</option><option value="office">{tr('office')}</option><option value="faculty">{tr('faculty')}</option></select></div>
            <div className="col-6 col-lg-2"><select className="form-select" value={status} onChange={e => setStatus(e.target.value)}><option value="">{tr('All status')}</option><option value="done">{tr('Done')}</option><option value="pending">{tr('Not done')}</option></select></div>
          </>
        )}
        <div className="col-12 col-lg-auto ms-lg-auto">
          <select className="form-select" value={sort} onChange={e => setSort(e.target.value)} aria-label={tr('Sort by')}>
            <option value="new">{tr('Newest first')}</option><option value="old">{tr('Oldest first')}</option><option value="name">{tr('Sort by')}: {tr('Name')}</option>
          </select>
        </div>
      </div>

      {loading ? <div className="text-center text-muted mt-5"><div className="spinner-border" /></div>
        : shown.length === 0 ? <div className="text-center text-muted py-5"><i className="bi bi-folder2-open fs-1" /><div>{tr('No data')}</div></div>
        : tab === 'in' ? (
          <div className="table-responsive">
            <table className="table table-sm table-hover align-middle">
              <thead><tr><th>{tr('Date received')}</th><th>{tr('Document name')}</th><th>{tr('Brought by')}</th><th>{tr('Position')}</th><th>{tr('Phone')}</th><th>{tr('From office')}</th><th></th><th></th></tr></thead>
              <tbody>
                {shown.map(r => (
                  <tr key={r.id}>
                    <td className="text-nowrap">{r.received_date}</td><td>{r.document_name}</td><td>{r.bringer_name}</td><td>{r.position}</td><td>{r.phone}</td><td>{r.from_office}</td>
                    <td>{hasFile(r) && <i className={`bi bi-${fileIcon(extOf(r.attachment_name))}`} title={r.attachment_name} />}</td>
                    <td className="text-nowrap">{actions(r)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="table-responsive">
            <table className="table table-sm table-hover align-middle">
              <thead><tr><th>{tr('Date sent')}</th><th>{tr('Document name')}</th><th>{tr('Category')}</th><th>{tr('Recipient')}</th><th>{tr('Phone')}</th><th>{tr('Sent to office')}</th><th>{tr('Date of receipt')}</th><th>{tr('Status')}</th><th></th></tr></thead>
              <tbody>
                {shown.map(r => (
                  <tr key={r.id}>
                    <td className="text-nowrap">{r.sent_date}</td><td>{r.document_name}</td>
                    <td><span className={`badge text-bg-${r.category === 'faculty' ? 'info' : 'secondary'}`}>{tr(r.category)}</span></td>
                    <td>{r.recipient}</td><td>{r.phone || '-'}</td><td>{r.sent_to}</td><td>{r.received_date || '-'}</td>
                    <td><span className={`badge ${r.status === 'done' ? 'text-bg-success' : 'text-bg-warning'}`}>{statusText(r.status)}</span></td>
                    <td className="text-nowrap">{actions(r)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

      {modal?.type === 'form' && (tab === 'in'
        ? <InForm item={modal.item} offices={offices} positions={positions} onClose={() => setModal(null)} onSaved={saved} />
        : <OutForm item={modal.item} offices={offices} onClose={() => setModal(null)} onSaved={saved} />)}
      {modal?.type === 'view' && <Details kind={tab} item={modal.item} canEdit={can('documents.update')} onClose={() => setModal(null)} onEdit={() => setModal({ type: 'form', item: modal.item })} onZoom={setZoom} />}

      {zoom && (
        <div className="position-fixed top-0 start-0 w-100 h-100 d-flex align-items-center justify-content-center" style={{ background: 'rgba(0,0,0,.85)', zIndex: 2000, cursor: 'zoom-out' }} onClick={() => setZoom(null)}>
          <img src={zoom} alt="" style={{ maxWidth: '92vw', maxHeight: '92vh', borderRadius: 12 }} />
        </div>
      )}
    </div>
  )
}
'@

# ---------- menu ----------
$p = "web/src/shared/modules.jsx"
$c = Read-File $p
if (-not $c.Contains("DocumentsPage")) {
    $old = "{ id: 'users', label: 'Users'"
    if (-not $c.Contains($old)) { Write-Warning "Could not find the Users line in modules.jsx"; exit 1 }
    $entry = "{ id: 'documents', label: 'Documents', icon: 'folder2-open', group: 'Operations', perm: 'documents.view', render: p => <DocumentsPage user={p.user} /> },`r`n  "
    $c = $c.Replace($old, $entry + $old)
    Save-File $p "import DocumentsPage from '../features/documents/DocumentsPage'`r`n$c"
}

Push-Location backend
php artisan migrate
Pop-Location