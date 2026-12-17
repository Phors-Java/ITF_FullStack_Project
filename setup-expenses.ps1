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
Save-File "backend/database/migrations/2030_01_14_000000_create_expenses_table.php" @'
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
        Schema::create('expenses', function (Blueprint $t) {
            $t->id();
            $t->string('item_name', 150);
            $t->string('category', 80)->index();
            $t->string('unit', 30);
            $t->decimal('quantity', 10, 2);
            $t->decimal('price', 12, 2);
            $t->string('reason', 255);
            $t->date('purchase_date')->index();
            $t->string('buyer', 150);
            $t->string('shop_name', 150)->nullable();
            $t->string('status', 10)->default('purchased')->index();
            $t->string('receipt_path')->nullable();
            $t->string('receipt_name', 150)->nullable();
            $t->unsignedInteger('receipt_size')->nullable();
            $t->unsignedBigInteger('created_by')->nullable();
            $t->timestamps();
        });

        // Financial data: technicians use the module, viewers do not see it by default.
        foreach (['view', 'create', 'update'] as $action) {
            $p = Permission::firstOrCreate(['name' => "expenses.$action"]);
            foreach (Role::where('name', 'technician')->get() as $role) {
                $role->permissions()->syncWithoutDetaching($p->id);
            }
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('expenses');
    }
};
'@

# ---------- backend ----------
Save-File "backend/app/Modules/Expenses/Controllers/ExpenseController.php" @'
<?php

namespace App\Modules\Expenses\Controllers;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use Illuminate\Http\Request;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;

class ExpenseController extends Controller
{
    private const COLUMNS = 'id, item_name, category, unit, quantity, price, ROUND(quantity * price, 2) as total, reason, purchase_date, buyer, shop_name, status, receipt_name, receipt_size, (receipt_path IS NOT NULL) as has_receipt, created_at';
    private const KEYS = ['item_name', 'category', 'unit', 'quantity', 'price', 'reason', 'purchase_date', 'buyer', 'shop_name', 'status'];
    private const MIME = [
        'pdf' => 'application/pdf',
        'jpg' => 'image/jpeg',
        'jpeg' => 'image/jpeg',
        'png' => 'image/png',
        'webp' => 'image/webp',
    ];

    private function can(Request $r, string $action): void
    {
        abort_unless($r->user()->hasPermission("expenses.$action"), 403);
    }

    private function raw(int $id)
    {
        return DB::table('expenses')->where('id', $id)->first() ?? abort(404);
    }

    private function find(int $id)
    {
        return DB::table('expenses')->selectRaw(self::COLUMNS)->where('id', $id)->first() ?? abort(404);
    }

    private function rules(): array
    {
        return [
            'item_name' => 'required|string|max:150',
            'category' => 'required|string|max:80',
            'unit' => 'required|string|max:30',
            'quantity' => 'required|numeric|decimal:0,2|min:0.01|max:100000',
            'price' => 'required|numeric|decimal:0,2|min:0|max:100000000',
            'reason' => 'required|string|max:255',
            'purchase_date' => 'required|date_format:Y-m-d|before_or_equal:tomorrow',
            'buyer' => 'required|string|max:150',
            'shop_name' => 'nullable|string|max:150',
            'status' => 'required|in:purchased,unpaid',
        ];
    }

    private function clean(array $input): array
    {
        $out = [];
        foreach (self::KEYS as $key) {
            $value = $input[$key] ?? null;
            $value = is_string($value) ? trim($value) : $value;
            $out[$key] = ($value === '' || $value === null) ? null : $value;
        }
        if (is_string($out['status'])) {
            $out['status'] = strtolower($out['status']);
        }

        return $out;
    }

    private function validated(Request $request): array
    {
        return Validator::make($this->clean($request->all()), $this->rules())->validate();
    }

    private function signatureOk(string $ext, string $path): bool
    {
        $head = (string) file_get_contents($path, false, null, 0, 12);

        return match (true) {
            $ext === 'pdf' => str_starts_with($head, '%PDF'),
            in_array($ext, ['jpg', 'jpeg'], true) => str_starts_with($head, "\xFF\xD8\xFF"),
            $ext === 'png' => str_starts_with($head, "\x89PNG"),
            $ext === 'webp' => substr($head, 0, 4) === 'RIFF' && substr($head, 8, 4) === 'WEBP',
            default => false,
        };
    }

    /** Validates and stores the receipt, returning the columns to save. */
    private function stored(Request $request): array
    {
        if (! $request->hasFile('receipt')) {
            return [];
        }
        $request->validate(['receipt' => 'file|max:5120|mimes:pdf,jpg,jpeg,png,webp']);
        $file = $request->file('receipt');
        $ext = strtolower((string) $file->getClientOriginalExtension());
        abort_unless(isset(self::MIME[$ext]), 422, 'This file type is not allowed');
        abort_unless($this->signatureOk($ext, $file->getRealPath()), 422, 'The file content does not match its type');

        $original = Arr::last(explode('/', str_replace('\\', '/', (string) $file->getClientOriginalName())));
        $name = preg_replace('/[\x00-\x1F\x7F\\\\\/:*?"<>|]+/u', '_', $original) ?? '';
        $name = Str::limit($name, 120, '');
        if ($name === '' || ! str_ends_with(strtolower($name), '.' . $ext)) {
            $name = Str::limit($name, 110, '') . '.' . $ext;
        }

        $path = Storage::disk('local')->putFileAs('receipts', $file, Str::uuid() . '.' . $ext);
        abort_unless($path, 500, 'Could not save the file');

        return ['receipt_path' => $path, 'receipt_name' => $name, 'receipt_size' => $file->getSize()];
    }

    private function discard(?string $path): void
    {
        if ($path && str_starts_with($path, 'receipts/')) {
            Storage::disk('local')->delete($path);
        }
    }

    public function index(Request $request)
    {
        $this->can($request, 'view');

        return DB::table('expenses')->selectRaw(self::COLUMNS)->orderByDesc('purchase_date')->orderByDesc('id')->get();
    }

    public function store(Request $request)
    {
        $this->can($request, 'create');
        $data = $this->validated($request);
        $file = $this->stored($request);

        try {
            $id = DB::table('expenses')->insertGetId($data + $file + ['created_by' => $request->user()->id, 'created_at' => now(), 'updated_at' => now()]);
        } catch (\Throwable $e) {
            $this->discard($file['receipt_path'] ?? null);
            throw $e;
        }
        AuditLog::record('expenses_created', $request->user()->id, null, null, ['id' => $id] + $data + Arr::only($file, ['receipt_name']));

        return response()->json($this->find($id), 201);
    }

    public function update(Request $request, int $id)
    {
        $this->can($request, 'update');
        $old = $this->raw($id);
        $data = $this->validated($request);

        $changes = $this->stored($request);
        if (! $changes && $request->boolean('remove_receipt')) {
            $changes = ['receipt_path' => null, 'receipt_name' => null, 'receipt_size' => null];
        }

        try {
            DB::table('expenses')->where('id', $id)->update($data + $changes + ['updated_at' => now()]);
        } catch (\Throwable $e) {
            $this->discard($changes['receipt_path'] ?? null);
            throw $e;
        }
        if ($changes && ! empty($old->receipt_path)) {
            $this->discard($old->receipt_path);
        }
        AuditLog::record('expenses_updated', $request->user()->id, null, Arr::except((array) $old, ['receipt_path']), ['id' => $id] + $data + Arr::only($changes, ['receipt_name']));

        return $this->find($id);
    }

    public function markPurchased(Request $request, int $id)
    {
        $this->can($request, 'update');
        $old = $this->raw($id);
        DB::table('expenses')->where('id', $id)->update(['status' => 'purchased', 'updated_at' => now()]);
        AuditLog::record('expenses_purchased', $request->user()->id, null, ['id' => $id, 'status' => $old->status], ['status' => 'purchased']);

        return $this->find($id);
    }

    public function destroy(Request $request, int $id)
    {
        abort_unless($request->user()->hasRole('admin'), 403);
        $old = $this->raw($id);
        DB::table('expenses')->where('id', $id)->delete();
        $this->discard($old->receipt_path);
        AuditLog::record('expenses_deleted', $request->user()->id, null, Arr::except((array) $old, ['receipt_path']));

        return ['message' => 'Deleted'];
    }

    public function receipt(Request $request, int $id)
    {
        $this->can($request, 'view');
        $row = $this->raw($id);
        $path = $row->receipt_path;
        abort_unless($path && Storage::disk('local')->exists($path), 404);

        $ext = strtolower(pathinfo($path, PATHINFO_EXTENSION));
        AuditLog::record('expenses_receipt_opened', $request->user()->id, null, null, ['id' => $id, 'file' => $row->receipt_name]);

        return response(Storage::disk('local')->get($path), 200, [
            'Content-Type' => self::MIME[$ext] ?? 'application/octet-stream',
            'Content-Disposition' => "attachment; filename=\"receipt.$ext\"; filename*=UTF-8''" . rawurlencode((string) $row->receipt_name),
            'X-Content-Type-Options' => 'nosniff',
            'Cache-Control' => 'private, no-store',
        ]);
    }

    public function import(Request $request)
    {
        $this->can($request, 'create');
        $request->validate(['rows' => 'required|array|min:1|max:500']);

        $created = 0;
        $skipped = [];
        foreach ($request->input('rows') as $index => $raw) {
            $row = is_array($raw) ? $raw : [];
            $number = (int) ($row['row'] ?? $index + 2);
            $data = $this->clean($row);

            $validator = Validator::make($data, $this->rules());
            if ($validator->fails()) {
                $skipped[] = ['row' => $number, 'name' => $data['item_name'], 'reason' => $validator->errors()->first()];
                continue;
            }

            $same = DB::table('expenses')
                ->where('item_name', $data['item_name'])->where('purchase_date', $data['purchase_date'])
                ->where('buyer', $data['buyer'])->where('quantity', $data['quantity'])->where('price', $data['price'])
                ->exists();
            if ($same) {
                $skipped[] = ['row' => $number, 'name' => $data['item_name'], 'reason' => 'Already exists (same item, date, buyer, quantity and price)'];
                continue;
            }

            DB::table('expenses')->insert($data + ['created_by' => $request->user()->id, 'created_at' => now(), 'updated_at' => now()]);
            $created++;
        }
        AuditLog::record('expenses_imported', $request->user()->id, null, null, ['created' => $created, 'skipped' => count($skipped)]);

        return ['created' => $created, 'skipped' => $skipped];
    }
}
'@

$routes = Read-File "backend/routes/api.php"
if (-not $routes.Contains("v1/expenses")) {
    $routes += @'

Route::prefix('v1/expenses')->middleware(['auth:sanctum', \App\Http\Middleware\EnsureUserIsActive::class])->group(function () {
    $c = \App\Modules\Expenses\Controllers\ExpenseController::class;
    Route::get('/', [$c, 'index']);
    Route::post('/', [$c, 'store']);
    Route::post('import', [$c, 'import']);
    Route::get('{id}/receipt', [$c, 'receipt'])->whereNumber('id');
    Route::patch('{id}/purchased', [$c, 'markPurchased'])->whereNumber('id');
    Route::post('{id}', [$c, 'update'])->whereNumber('id');
    Route::delete('{id}', [$c, 'destroy'])->whereNumber('id');
});
'@
    Save-File "backend/routes/api.php" $routes
}

# ---------- tests ----------
Save-File "backend/tests/Feature/ExpensesTest.php" @'
<?php

namespace Tests\Feature;

use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\ApiTestCase;

class ExpensesTest extends ApiTestCase
{
    private const API = '/api/v1/expenses';
    private const PDF = "%PDF-1.4\n1 0 obj<<>>endobj\n%%EOF";

    private function valid(array $o = []): array
    {
        return $o + [
            'item_name' => 'A4 paper', 'category' => 'Office supplies', 'unit' => 'box', 'quantity' => 2, 'price' => 12.5,
            'reason' => 'Monthly printing', 'purchase_date' => '2026-12-15', 'buyer' => 'Sok Dara', 'shop_name' => 'Pen Shop', 'status' => 'purchased',
        ];
    }

    private function pdf(string $name = 'receipt.pdf'): UploadedFile
    {
        return UploadedFile::fake()->createWithContent($name, self::PDF);
    }

    private function technician(): string
    {
        return $this->token($this->makeUser('technician', ['expenses.view', 'expenses.create', 'expenses.update']));
    }

    public function test_access_follows_permissions_and_only_admin_deletes(): void
    {
        $none = $this->token($this->makeUser('guest'));
        $viewer = $this->token($this->makeUser('viewer', ['expenses.view']));
        $tech = $this->technician();
        $admin = $this->token($this->makeUser('admin'));

        $this->using($none)->getJson(self::API)->assertForbidden();
        $this->using($viewer)->getJson(self::API)->assertOk();
        $this->using($viewer)->postJson(self::API, $this->valid())->assertForbidden();

        $id = $this->using($tech)->postJson(self::API, $this->valid())->assertCreated()->json('id');
        $this->using($tech)->deleteJson(self::API . "/$id")->assertForbidden();
        $this->using($admin)->deleteJson(self::API . "/$id")->assertOk();

        $this->assertDatabaseMissing('expenses', ['id' => $id]);
        $this->assertDatabaseHas('audit_logs', ['action' => 'expenses_deleted']);
    }

    public function test_the_list_calculates_totals_and_hides_the_file_path(): void
    {
        $tech = $this->technician();
        $this->using($tech)->postJson(self::API, $this->valid())->assertCreated();
        $this->using($tech)->postJson(self::API, $this->valid(['item_name' => 'Cable', 'quantity' => 3, 'price' => 2.5, 'purchase_date' => '2026-12-10', 'status' => 'unpaid']))->assertCreated();

        $list = $this->using($tech)->getJson(self::API)->assertOk()->json();

        $this->assertCount(2, $list);
        $this->assertSame('A4 paper', $list[0]['item_name']);
        $this->assertEqualsWithDelta(25.0, (float) $list[0]['total'], 0.001);
        $this->assertEqualsWithDelta(7.5, (float) $list[1]['total'], 0.001);
        $this->assertArrayNotHasKey('receipt_path', $list[0]);
    }

    public function test_bad_values_are_rejected(): void
    {
        $tech = $this->technician();
        $bad = [
            ['item_name' => ''], ['category' => ''], ['unit' => ''], ['reason' => ''], ['buyer' => ''],
            ['quantity' => 0], ['quantity' => -1], ['quantity' => 'abc'], ['quantity' => 1.234], ['quantity' => 100001],
            ['price' => -1], ['price' => 1.234], ['price' => 100000001],
            ['status' => 'maybe'], ['purchase_date' => '15/12/2026'], ['purchase_date' => '2999-01-01'],
        ];
        foreach ($bad as $change) {
            $this->using($tech)->postJson(self::API, $this->valid($change))->assertUnprocessable();
        }
        $this->assertSame(0, DB::table('expenses')->count());

        $this->using($tech)->postJson(self::API, $this->valid(['price' => 0, 'shop_name' => '']))->assertCreated();
        $this->assertEquals(0, (float) DB::table('expenses')->first()->price);
        $this->assertNull(DB::table('expenses')->first()->shop_name);
    }

    public function test_receipts_are_checked_stored_privately_and_downloaded_with_permission(): void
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
            $this->using($tech)->post(self::API, $this->valid(['receipt' => $bad]), $json)->assertUnprocessable();
        }
        $this->assertSame(0, DB::table('expenses')->count());

        $id = $this->using($tech)->post(self::API, $this->valid(['receipt' => $this->pdf('invoice.pdf')]), $json)->assertCreated()->json('id');
        $row = DB::table('expenses')->find($id);
        $this->assertSame('invoice.pdf', $row->receipt_name);
        Storage::disk('local')->assertExists($row->receipt_path);

        $res = $this->using($tech)->get(self::API . "/$id/receipt")->assertOk()->assertHeader('X-Content-Type-Options', 'nosniff');
        $this->assertSame(self::PDF, $res->getContent());
        $this->using($none)->get(self::API . "/$id/receipt")->assertForbidden();
    }

    public function test_replacing_removing_and_deleting_clean_up_the_files(): void
    {
        Storage::fake('local');
        $json = ['Accept' => 'application/json'];
        $tech = $this->technician();
        $admin = $this->token($this->makeUser('admin'));

        $id = $this->using($tech)->post(self::API, $this->valid(['receipt' => $this->pdf()]), $json)->assertCreated()->json('id');
        $first = DB::table('expenses')->find($id)->receipt_path;

        $this->using($tech)->post(self::API . "/$id", $this->valid(['reason' => 'Updated', 'receipt' => $this->pdf('new.pdf')]), $json)->assertOk();
        $second = DB::table('expenses')->find($id)->receipt_path;
        $this->assertNotSame($first, $second);
        Storage::disk('local')->assertMissing($first);
        Storage::disk('local')->assertExists($second);

        $this->using($tech)->post(self::API . "/$id", $this->valid(['reason' => 'Kept']), $json)->assertOk();
        $this->assertSame($second, DB::table('expenses')->find($id)->receipt_path);

        $this->using($tech)->post(self::API . "/$id", $this->valid(['remove_receipt' => '1']), $json)->assertOk();
        $this->assertNull(DB::table('expenses')->find($id)->receipt_path);
        Storage::disk('local')->assertMissing($second);

        $again = $this->using($tech)->post(self::API, $this->valid(['receipt' => $this->pdf()]), $json)->assertCreated()->json('id');
        $path = DB::table('expenses')->find($again)->receipt_path;
        $this->using($admin)->deleteJson(self::API . "/$again")->assertOk();
        Storage::disk('local')->assertMissing($path);
    }

    public function test_an_unpaid_expense_can_be_marked_as_purchased(): void
    {
        $tech = $this->technician();
        $viewer = $this->token($this->makeUser('viewer', ['expenses.view']));
        $id = $this->using($tech)->postJson(self::API, $this->valid(['status' => 'unpaid']))->assertCreated()->json('id');

        $this->using($viewer)->patchJson(self::API . "/$id/purchased")->assertForbidden();
        $this->using($tech)->patchJson(self::API . "/$id/purchased")->assertOk()->assertJsonPath('status', 'purchased');
        $this->assertDatabaseHas('expenses', ['id' => $id, 'status' => 'purchased']);

        $this->using($tech)->patchJson(self::API . '/99999/purchased')->assertNotFound();
    }

    public function test_import_adds_good_rows_and_reports_the_rest(): void
    {
        $tech = $this->technician();
        $viewer = $this->token($this->makeUser('viewer', ['expenses.view']));
        $this->using($tech)->postJson(self::API, $this->valid())->assertCreated();

        $two = $this->valid(['item_name' => 'Row two']);
        $rows = [
            ['row' => 2] + $two,
            ['row' => 3] + $this->valid(['item_name' => 'Bad status', 'status' => 'maybe']),
            ['row' => 4] + $this->valid(),
            ['row' => 5] + $two,
            ['row' => 6] + $this->valid(['item_name' => 'Negative', 'price' => -5]),
            ['row' => 7] + $this->valid(['item_name' => 'Row seven', 'shop_name' => null]),
        ];

        $this->using($viewer)->postJson(self::API . '/import', ['rows' => $rows])->assertForbidden();
        $res = $this->using($tech)->postJson(self::API . '/import', ['rows' => $rows])->assertOk();

        $this->assertEquals(2, $res->json('created'));
        $this->assertEquals([3, 4, 5, 6], array_column($res->json('skipped'), 'row'));
        $this->assertDatabaseHas('expenses', ['item_name' => 'Row seven']);
        $this->assertDatabaseMissing('expenses', ['item_name' => 'Bad status']);
        $this->assertDatabaseHas('audit_logs', ['action' => 'expenses_imported']);

        $this->using($tech)->postJson(self::API . '/import', ['rows' => []])->assertUnprocessable();
        $this->using($tech)->postJson(self::API . '/import', ['rows' => array_fill(0, 501, $this->valid())])->assertUnprocessable();
    }
}
'@

# ---------- styles ----------
$cssPath = Join-Path (Get-Location).Path "web/src/shared/theme/layout.css"
if (-not ([IO.File]::ReadAllText($cssPath)).Contains(".exp-card")) {
    $add = @'

/* expenses */
.exp-card { overflow: hidden; transition: transform .2s, box-shadow .2s; }
.exp-card:hover { transform: translateY(-3px); box-shadow: 0 12px 28px rgba(0, 0, 0, .2) !important; }
.exp-top { padding: .9rem 1rem; color: #fff; }
@media (prefers-reduced-motion: reduce) { .exp-card { transition: none; } }
'@
    [IO.File]::AppendAllText($cssPath, $add, (New-Object Text.UTF8Encoding $false))
    Write-Host "Appended expenses CSS"
}

# ---------- let the page read the Khmer dictionary (for Excel headers) ----------
$p = "web/src/shared/i18n/index.js"
$c = Read-File $p
if (-not $c.Contains("export const km")) {
    Save-File $p (Swap $c "const km = {" "export const km = {")
}

# ---------- page ----------
Save-File "web/src/features/expenses/ExpensesPage.jsx" @'
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api } from '../../shared/api/client'
import { getToken, clearToken } from '../../shared/auth'
import { tr, lang } from '../../shared/i18n'
import * as i18n from '../../shared/i18n'

const km = i18n.km || {}
const CURRENCY = '$'
const ALLOWED = ['pdf', 'jpg', 'jpeg', 'png', 'webp']
const IMAGES = ['jpg', 'jpeg', 'png', 'webp']
const MAX_BYTES = 5 * 1024 * 1024
const STATUSES = ['purchased', 'unpaid']
const PALETTE = ['#6366f1', '#10b981', '#f59e0b', '#06b6d4', '#ec4899', '#a855f7', '#ef4444', '#84cc16']
const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
const axis = { tick: { fill: 'var(--bs-secondary-color)', fontSize: 12 }, stroke: 'var(--bs-border-color)' }
const tip = {
  contentStyle: { background: 'var(--bs-body-bg)', border: '1px solid var(--bs-border-color)', borderRadius: 8, color: 'var(--bs-body-color)' },
  labelStyle: { color: 'var(--bs-body-color)' },
}
const legend = v => <span style={{ color: 'var(--bs-body-color)' }}>{v}</span>

const FIELDS = [
  { key: 'item_name', label: 'Item name', required: true, width: 28, aliases: ['itemname', 'name', 'item', 'description'] },
  { key: 'category', label: 'Category', required: true, width: 18, aliases: ['category', 'type'] },
  { key: 'unit', label: 'Unit', required: true, width: 10, aliases: ['unit'] },
  { key: 'quantity', label: 'Quantity', required: true, width: 10, aliases: ['quantity', 'qty'] },
  { key: 'price', label: 'Price', required: true, width: 12, aliases: ['price', 'unitprice'] },
  { key: 'reason', label: 'Reason for expense', required: true, width: 30, aliases: ['reasonforexpense', 'reason', 'purpose'] },
  { key: 'purchase_date', label: 'Purchase date', required: true, width: 16, aliases: ['purchasedate', 'date', 'dateofpurchase'] },
  { key: 'buyer', label: 'Buyer', required: true, width: 20, aliases: ['buyer', 'purchasedby', 'boughtby'] },
  { key: 'shop_name', label: 'Shop', width: 22, aliases: ['shop', 'shopname', 'store', 'vendor'] },
  { key: 'status', label: 'Status', required: true, width: 14, aliases: ['status', 'payment'] },
]
const IGNORE = ['total', 'amount', 'no', '#']

const todayStr = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Phnom_Penh' })
const num = n => Number(n || 0)
const round2 = n => Math.round((num(n) + Number.EPSILON) * 100) / 100
const money = n => `${CURRENCY}${round2(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const ymd = s => ({ y: Number(String(s).slice(0, 4)), m: Number(String(s).slice(5, 7)) })
const quarterOf = m => Math.ceil(m / 3)
const extOf = name => String(name || '').split('.').pop().toLowerCase()
const hasReceipt = r => Number(r.has_receipt) === 1
const statusLabel = s => tr(s === 'unpaid' ? 'Unpaid' : 'Purchased')
const monthName = (m, long) => new Date(2000, m - 1, 1).toLocaleString(lang === 'km' ? 'km-KH' : 'en-GB', { month: long ? 'long' : 'short' })
const sizeText = n => {
  const v = num(n)
  return v >= 1048576 ? `${(v / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(v / 1024))} KB`
}
const fileIcon = ext => (ext === 'pdf' ? 'file-earmark-pdf text-danger' : 'file-earmark-image text-info')
const norm = s => String(s ?? '').toLowerCase().replace(/[\s_\-:.()/]/g, '')
const kmOf = key => km[key] || ''
const sum = (rows, pick) => round2(rows.reduce((n, r) => n + num(pick(r)), 0))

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

async function fetchReceipt(id) {
  const res = await fetch(`/api/v1/expenses/${id}/receipt`, { headers: headers() })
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

async function excel() {
  const mod = await import('exceljs')
  return mod.default || mod
}

function cellText(v) {
  if (v == null) return ''
  if (v instanceof Date) return v.toISOString().slice(0, 10)
  if (typeof v === 'object') {
    if (v.richText) return v.richText.map(t => t.text).join('')
    if ('result' in v) return cellText(v.result)
    if ('text' in v) return cellText(v.text)
    return ''
  }
  return String(v).trim()
}

function numberOf(value) {
  if (typeof value === 'number') return String(round2(value))
  return cellText(value).replace(/[$,\s]/g, '')
}

function statusOf(value) {
  const n = norm(value)
  if (!n) return ''
  if (['purchased', 'paid', 'bought', norm(kmOf('Purchased'))].includes(n)) return 'purchased'
  if (['unpaid', 'pending', 'notpaid', 'notyetpaid', norm(kmOf('Unpaid'))].includes(n)) return 'unpaid'
  return n
}

function isoDate(text) {
  const s = String(text || '').trim()
  if (!s) return ''
  const a = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/)
  const b = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/)
  let y, mo, d
  if (a) { y = a[1]; mo = a[2]; d = a[3] } else if (b) { d = b[1]; mo = b[2]; y = b[3] } else return s
  const iso = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`
  const t = new Date(`${iso}T00:00:00Z`)
  return Number.isNaN(t.getTime()) || t.toISOString().slice(0, 10) !== iso ? s : iso
}

const matches = (field, header) => {
  const n = norm(header)
  if (!n) return false
  return field.aliases.includes(n) || n === norm(field.label) || (kmOf(field.label) !== '' && n === norm(kmOf(field.label)))
}

async function readSheet(file) {
  const ExcelJS = await excel()
  const wb = new ExcelJS.Workbook()
  try {
    await wb.xlsx.load(await file.arrayBuffer())
  } catch {
    throw new Error('Cannot read this Excel file. Use the template (.xlsx)')
  }
  const ws = wb.worksheets[0]
  if (!ws) throw new Error('The file has no sheet')

  const columns = {}
  const unknown = []
  ws.getRow(1).eachCell({ includeEmpty: false }, (cell, col) => {
    const header = cellText(cell.value)
    const field = FIELDS.find(f => matches(f, header))
    if (field && !columns[field.key]) columns[field.key] = col
    else if (header && !IGNORE.includes(norm(header))) unknown.push(header)
  })
  const missing = FIELDS.filter(f => f.required && !columns[f.key]).map(f => f.label)

  const rows = []
  ws.eachRow({ includeEmpty: false }, (row, number) => {
    if (number === 1) return
    const item = { row: number }
    let any = false
    for (const f of FIELDS) {
      const raw = columns[f.key] ? row.getCell(columns[f.key]).value : null
      let text
      if (f.key === 'quantity' || f.key === 'price') text = numberOf(raw)
      else if (f.key === 'purchase_date') text = isoDate(cellText(raw))
      else if (f.key === 'status') text = statusOf(cellText(raw))
      else text = cellText(raw)
      if (text) any = true
      item[f.key] = text
    }
    if (any) rows.push(item)
  })
  return { rows, missing, unknown }
}

function rowProblems(r) {
  const out = FIELDS.filter(f => f.required && !r[f.key]).map(f => f.label)
  if (r.status && !STATUSES.includes(r.status) && !out.includes('Status')) out.push('Status')
  if (r.quantity && !(Number(r.quantity) > 0)) out.push('Quantity')
  if (r.price && !(Number(r.price) >= 0)) out.push('Price')
  return out
}

async function downloadTemplate() {
  const ExcelJS = await excel()
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('Expenses')
  ws.columns = FIELDS.map(f => ({ header: f.label, key: f.key, width: f.width }))
  ws.getRow(1).font = { bold: true }
  ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9E2F3' } }
  ws.getColumn('purchase_date').numFmt = 'yyyy-mm-dd'
  ws.getColumn('price').numFmt = '#,##0.00'
  for (let r = 2; r <= 501; r++) {
    ws.getCell(`J${r}`).dataValidation = { type: 'list', allowBlank: true, formulae: ['"purchased,unpaid"'] }
  }
  ws.views = [{ state: 'frozen', ySplit: 1 }]

  const notes = wb.addWorksheet('Notes')
  notes.getColumn(1).width = 120
  ;[
    'Fill in one purchase per row on the Expenses sheet. Do not rename the header row.',
    'Required columns: Item name, Category, Unit, Quantity, Price (per unit), Reason for expense, Purchase date, Buyer, Status.',
    'Shop is optional. Receipts cannot be imported: add them afterwards from the Edit form.',
    'Status: purchased or unpaid.',
    'Dates: YYYY-MM-DD (for example 2026-12-15) or DD/MM/YYYY. Quantity and Price are numbers with up to 2 decimals.',
    'Rows that match an existing purchase (same item, date, buyer, quantity and price) are skipped.',
    'Maximum 500 rows per import. Only .xlsx files.',
    'Example: A4 paper | Office supplies | box | 2 | 12.50 | Monthly printing | 2026-12-15 | Sok Dara | Pen Shop | purchased',
  ].forEach(line => notes.addRow([line]))
  saveBlob(new Blob([await wb.xlsx.writeBuffer()], { type: XLSX_TYPE }), 'expenses_template.xlsx')
}

async function exportExcel(rows, label) {
  const ExcelJS = await excel()
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('Expenses')
  ws.columns = [
    { header: 'Item name', key: 'item_name', width: 28 }, { header: 'Category', key: 'category', width: 18 }, { header: 'Unit', key: 'unit', width: 10 },
    { header: 'Quantity', key: 'quantity', width: 10 }, { header: `Price (${CURRENCY})`, key: 'price', width: 12 }, { header: `Total (${CURRENCY})`, key: 'total', width: 14 },
    { header: 'Reason for expense', key: 'reason', width: 30 }, { header: 'Purchase date', key: 'purchase_date', width: 16 }, { header: 'Buyer', key: 'buyer', width: 20 },
    { header: 'Shop', key: 'shop_name', width: 22 }, { header: 'Status', key: 'status', width: 12 },
  ]
  rows.forEach(r => ws.addRow({ ...r, quantity: num(r.quantity), price: num(r.price), total: num(r.total), shop_name: r.shop_name || '' }))
  const total = ws.addRow({ item_name: 'Total', total: sum(rows, r => r.total) })
  total.font = { bold: true }
  ws.getRow(1).font = { bold: true }
  ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9E2F3' } }
  ws.getColumn('price').numFmt = '#,##0.00'
  ws.getColumn('total').numFmt = '#,##0.00'
  ws.views = [{ state: 'frozen', ySplit: 1 }]

  const group = key => {
    const map = new Map()
    rows.forEach(r => map.set(key(r), round2((map.get(key(r)) || 0) + num(r.total))))
    return [...map].sort((a, b) => String(a[0]).localeCompare(String(b[0])))
  }
  const sm = wb.addWorksheet('Summary')
  sm.getColumn(1).width = 30
  sm.getColumn(2).width = 18
  const block = (title, entries) => {
    const head = sm.addRow([title, `Total (${CURRENCY})`])
    head.font = { bold: true }
    head.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9E2F3' } }
    entries.forEach(e => sm.addRow(e))
    sm.addRow([])
  }
  sm.addRow([`Filter: ${label}`]).font = { italic: true }
  sm.addRow([])
  block('By category', group(r => r.category))
  block('By month', group(r => String(r.purchase_date).slice(0, 7)))
  block('By status', group(r => r.status))
  const all = sm.addRow(['All expenses', sum(rows, r => r.total)])
  all.font = { bold: true }
  sm.getColumn(2).numFmt = '#,##0.00'

  saveBlob(new Blob([await wb.xlsx.writeBuffer()], { type: XLSX_TYPE }), `expenses_${todayStr()}.xlsx`)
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

function ExpenseForm({ item, categories, buyers, shops, onClose, onSaved }) {
  const [f, setF] = useState(item
    ? { item_name: item.item_name, category: item.category, unit: item.unit || '', quantity: item.quantity, price: item.price, reason: item.reason || '', purchase_date: item.purchase_date, buyer: item.buyer || '', shop_name: item.shop_name || '', status: item.status }
    : { item_name: '', category: '', unit: '', quantity: '1', price: '', reason: '', purchase_date: todayStr(), buyer: '', shop_name: '', status: 'purchased' })
  const [file, setFile] = useState(null)
  const [removeOld, setRemoveOld] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k, v) => setF(prev => ({ ...prev, [k]: v }))
  const oldFile = item && hasReceipt(item) && !removeOld && !file
  const total = round2(num(f.quantity) * num(f.price))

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
    if (file) body.append('receipt', file)
    if (removeOld) body.append('remove_receipt', '1')
    try {
      await sendForm(item ? `/expenses/${item.id}` : '/expenses', body)
      onSaved()
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  const input = (k, label, type = 'text', extra = {}, col = 'col-md-6') => (
    <div className={col}>
      <label className="form-label small mb-0">{tr(label)}</label>
      <input className="form-control" type={type} value={f[k]} onChange={e => set(k, e.target.value)} {...extra} />
    </div>
  )
  const list = (k, label, id, options, required) => (
    <div className="col-md-6">
      <label className="form-label small mb-0">{tr(label)}</label>
      <input className="form-control" list={id} required={required} maxLength="150" value={f[k]} onChange={e => set(k, e.target.value)} />
      <datalist id={id}>{options.map(o => <option key={o} value={o} />)}</datalist>
    </div>
  )

  return (
    <Modal title={tr(item ? 'Edit expense' : 'Add expense')} onClose={onClose} large>
      <form onSubmit={submit}>
        <div className="modal-body">
          {error && <div className="alert alert-danger">{error}</div>}
          <div className="row g-2">
            {input('item_name', 'Item name', 'text', { required: true, maxLength: 150 }, 'col-12')}
            {list('category', 'Category', 'exp-categories', categories, true)}
            {input('unit', 'Unit', 'text', { required: true, maxLength: 30, placeholder: 'pcs, box, roll' })}
            {input('quantity', 'Quantity', 'number', { required: true, min: '0.01', step: '0.01' })}
            {input('price', `${tr('Unit price')} (${CURRENCY})`, 'number', { required: true, min: '0', step: '0.01' })}
            <div className="col-12">
              <div className="rounded border p-2 small bg-body-tertiary">{tr('Total')}: <strong>{money(total)}</strong></div>
            </div>
            {input('reason', 'Reason for expense', 'text', { required: true, maxLength: 255 }, 'col-12')}
            {input('purchase_date', 'Purchase date', 'date', { required: true, max: todayStr() })}
            {list('buyer', 'Buyer', 'exp-buyers', buyers, true)}
            {list('shop_name', 'Shop', 'exp-shops', shops, false)}
            <div className="col-md-6">
              <label className="form-label small mb-0">{tr('Status')}</label>
              <select className="form-select" value={f.status} onChange={e => set('status', e.target.value)}>
                {STATUSES.map(s => <option key={s} value={s}>{statusLabel(s)}</option>)}
              </select>
            </div>
            <div className="col-12">
              <label className="form-label small mb-1">{tr('Receipt')}</label>
              <div className="d-flex flex-wrap align-items-center gap-2">
                <label className="btn btn-sm btn-outline-primary mb-0"><i className="bi bi-paperclip" /> {tr('Choose file')}
                  <input type="file" hidden accept=".pdf,.jpg,.jpeg,.png,.webp" onChange={pick} />
                </label>
                {file && <span className="small"><i className={`bi bi-${fileIcon(extOf(file.name))}`} /> {file.name} ({sizeText(file.size)}) <button type="button" className="btn btn-link btn-sm text-danger p-0" onClick={() => setFile(null)}>{tr('Remove file')}</button></span>}
                {oldFile && <span className="small"><i className={`bi bi-${fileIcon(extOf(item.receipt_name))}`} /> {item.receipt_name} ({sizeText(item.receipt_size)}) <button type="button" className="btn btn-link btn-sm text-danger p-0" onClick={() => setRemoveOld(true)}>{tr('Remove file')}</button></span>}
              </div>
              <div className="form-text">{tr('Receipt files')}</div>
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

function ReceiptView({ item, onZoom }) {
  const ext = extOf(item.receipt_name)
  const image = IMAGES.includes(ext)
  const [url, setUrl] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (!image) return undefined
    let alive = true
    let made = ''
    fetchReceipt(item.id).then(blob => { if (alive) { made = URL.createObjectURL(blob); setUrl(made) } }).catch(e => setError(e.message))
    return () => { alive = false; if (made) URL.revokeObjectURL(made) }
  }, [item.id, image])

  return (
    <div>
      {error && <div className="alert alert-danger py-1 small">{error}</div>}
      {image && url && <img src={url} alt={item.receipt_name} className="img-fluid rounded border mb-2" style={{ maxHeight: 300, cursor: 'zoom-in' }} onClick={() => onZoom(url)} />}
      <div className="d-flex align-items-center gap-2">
        <i className={`bi bi-${fileIcon(ext)} fs-4`} />
        <div className="small text-break">{item.receipt_name}<div className="text-muted">{sizeText(item.receipt_size)}</div></div>
        <button className="btn btn-sm btn-outline-primary ms-auto text-nowrap" onClick={() => fetchReceipt(item.id).then(b => saveBlob(b, item.receipt_name)).catch(e => setError(e.message))}>
          <i className="bi bi-download" /> {tr('Download file')}
        </button>
      </div>
    </div>
  )
}

function Details({ item, canEdit, onClose, onEdit, onZoom }) {
  const rows = [
    ['Item name', item.item_name], ['Category', item.category], ['Quantity', `${num(item.quantity)} ${item.unit || ''}`],
    ['Unit price', money(item.price)], ['Total', <strong key="t">{money(item.total)}</strong>], ['Reason for expense', item.reason],
    ['Purchase date', item.purchase_date], ['Buyer', item.buyer], ['Shop', item.shop_name || '-'],
    ['Status', <span key="s" className={`badge ${item.status === 'unpaid' ? 'text-bg-warning' : 'text-bg-success'}`}>{statusLabel(item.status)}</span>],
  ]
  return (
    <Modal title={tr('Expense details')} onClose={onClose} large>
      <div className="modal-body">
        <dl className="row small mb-3">
          {rows.map(([k, v]) => <Fragment key={k}><dt className="col-sm-4">{tr(k)}</dt><dd className="col-sm-8">{v}</dd></Fragment>)}
        </dl>
        {hasReceipt(item) ? <ReceiptView item={item} onZoom={onZoom} /> : <div className="text-muted small"><i className="bi bi-paperclip" /> {tr('No receipt')}</div>}
      </div>
      <div className="modal-footer">
        {canEdit && <button className="btn btn-outline-primary" onClick={onEdit}><i className="bi bi-pencil-square" /> {tr('Edit')}</button>}
        <button className="btn btn-secondary" onClick={onClose}>{tr('Close')}</button>
      </div>
    </Modal>
  )
}

function ImportDialog({ onClose, onDone }) {
  const [parsed, setParsed] = useState(null)
  const [result, setResult] = useState(null)
  const [fileName, setFileName] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function pick(e) {
    const file = e.target.files[0]
    e.target.value = ''
    if (!file) return
    setError('')
    setParsed(null)
    setResult(null)
    if (!/\.xlsx$/i.test(file.name)) return setError('Please choose an .xlsx file')
    if (file.size > 5000000) return setError('File must be under 5 MB')
    setBusy(true)
    try {
      const data = await readSheet(file)
      if (data.rows.length > 500) throw new Error('Maximum 500 rows per import')
      setParsed(data)
      setFileName(file.name)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function run() {
    setBusy(true)
    setError('')
    try {
      setResult(await api('/expenses/import', { method: 'POST', body: JSON.stringify({ rows: parsed.rows }) }))
      onDone()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const problems = parsed ? parsed.rows.filter(r => rowProblems(r).length).length : 0
  const blocked = !parsed || parsed.rows.length === 0 || parsed.missing.length > 0
  const preview = ['item_name', 'category', 'quantity', 'price', 'purchase_date', 'buyer', 'status']

  return (
    <Modal title={tr('Import Excel')} onClose={onClose} large>
      <div className="modal-body">
        {error && <div className="alert alert-danger">{error}</div>}

        {!result && (
          <div className="d-flex flex-wrap gap-2 align-items-center mb-3">
            <label className={`btn btn-primary mb-0 ${busy ? 'disabled' : ''}`}><i className="bi bi-file-earmark-excel" /> {tr('Choose Excel file')}
              <input type="file" accept=".xlsx" hidden onChange={pick} disabled={busy} />
            </label>
            <button type="button" className="btn btn-outline-secondary" onClick={() => downloadTemplate().catch(err => setError(err.message))}><i className="bi bi-download" /> {tr('Download template')}</button>
            {fileName && <span className="text-muted small">{fileName}</span>}
            {busy && <span className="spinner-border spinner-border-sm" />}
          </div>
        )}

        {parsed && !result && (
          <>
            {parsed.missing.length > 0 && <div className="alert alert-danger py-2">Missing column: {parsed.missing.join(', ')}</div>}
            {parsed.unknown.length > 0 && <div className="alert alert-warning py-2 small">Ignored columns: {parsed.unknown.join(', ')}</div>}
            <div className="mb-2">
              {tr('Rows found')}: <strong>{parsed.rows.length}</strong>
              {problems > 0 && <span className="ms-3 text-warning">{tr('Rows with problems')}: <strong>{problems}</strong></span>}
            </div>
            <div className="table-responsive">
              <table className="table table-sm align-middle">
                <thead><tr><th>{tr('Row')}</th>{preview.map(k => <th key={k}>{tr(FIELDS.find(f => f.key === k).label)}</th>)}</tr></thead>
                <tbody>
                  {parsed.rows.slice(0, 10).map(r => (
                    <tr key={r.row} className={rowProblems(r).length ? 'table-warning' : ''}>
                      <td>{r.row}</td>{preview.map(k => <td key={k}>{r[k] || '-'}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {parsed.rows.length > 10 && <div className="small text-muted">+ {parsed.rows.length - 10} ...</div>}
          </>
        )}

        {result && (
          <>
            <div className="alert alert-success">{tr('Imported')}: <strong>{result.created}</strong>{result.skipped.length > 0 && <> · {tr('Skipped')}: <strong>{result.skipped.length}</strong></>}</div>
            {result.skipped.length > 0 && (
              <div className="table-responsive">
                <table className="table table-sm">
                  <thead><tr><th>{tr('Row')}</th><th>{tr('Item name')}</th><th>{tr('Reason')}</th></tr></thead>
                  <tbody>{result.skipped.map(s => <tr key={s.row}><td>{s.row}</td><td>{s.name || '-'}</td><td>{s.reason}</td></tr>)}</tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>
      <div className="modal-footer">
        <button className="btn btn-secondary" onClick={onClose}>{tr('Close')}</button>
        {!result && <button className="btn btn-primary" disabled={busy || blocked} onClick={run}>{tr('Import now')}</button>}
      </div>
    </Modal>
  )
}

function Stat({ tone, icon, label, value, children }) {
  return (
    <div className="col-6 col-xl-3">
      <div className={`gcard ${tone} p-3 h-100`}>
        <i className={`bi bi-${icon} gicon`} />
        <div className="fs-3 fw-semibold lh-1 mt-2">{value}</div>
        <div className="small opacity-75 mt-1">{tr(label)}</div>
        {children}
      </div>
    </div>
  )
}

function Panel({ title, tone, className, children }) {
  return (
    <div className={className}>
      <div className={`card panel-card ${tone} h-100`}>
        <div className="card-body"><h6 className="mb-3">{title}</h6>{children}</div>
      </div>
    </div>
  )
}

export default function ExpensesPage({ user }) {
  const can = p => user.is_admin || user.permissions.includes(p)
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [at, setAt] = useState(null)
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [buyer, setBuyer] = useState('')
  const [status, setStatus] = useState('')
  const [mode, setMode] = useState('all')
  const [year, setYear] = useState(Number(todayStr().slice(0, 4)))
  const [month, setMonth] = useState(Number(todayStr().slice(5, 7)))
  const [quarter, setQuarter] = useState(quarterOf(Number(todayStr().slice(5, 7))))
  const [sort, setSort] = useState('new')
  const [view, setView] = useState(localStorage.getItem('expenses_view') || 'cards')
  const [modal, setModal] = useState(null)
  const [zoom, setZoom] = useState(null)

  const load = useCallback(() => api('/expenses')
    .then(r => { setItems(r); setAt(new Date()); setError('') })
    .catch(e => setError(e.message))
    .finally(() => setLoading(false)), [])

  useEffect(() => {
    load()
    const timer = setInterval(() => { if (!document.hidden) load() }, 30000)
    const onShow = () => { if (!document.hidden) load() }
    document.addEventListener('visibilitychange', onShow)
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', onShow) }
  }, [load])

  const changeView = v => { setView(v); localStorage.setItem('expenses_view', v) }
  const saved = () => { setModal(null); load() }

  const categories = useMemo(() => [...new Set(items.map(i => i.category))].sort(), [items])
  const buyers = useMemo(() => [...new Set(items.map(i => i.buyer))].sort(), [items])
  const shops = useMemo(() => [...new Set(items.map(i => i.shop_name).filter(Boolean))].sort(), [items])
  const years = useMemo(() => [...new Set([Number(todayStr().slice(0, 4)), ...items.map(i => ymd(i.purchase_date).y)])].sort((a, b) => b - a), [items])
  const catIndex = useMemo(() => Object.fromEntries(categories.map((c, i) => [c, i])), [categories])

  const base = useMemo(() => {
    const q = search.trim().toLowerCase()
    return items.filter(r => (!category || r.category === category) && (!buyer || r.buyer === buyer) && (!status || r.status === status)
      && (!q || [r.item_name, r.category, r.reason, r.buyer, r.shop_name, r.unit].join(' ').toLowerCase().includes(q)))
  }, [items, search, category, buyer, status])

  const shown = useMemo(() => {
    const inPeriod = r => {
      if (mode === 'all') return true
      const { y, m } = ymd(r.purchase_date)
      if (y !== year) return false
      if (mode === 'month') return m === month
      if (mode === 'quarter') return quarterOf(m) === quarter
      return true
    }
    const order = {
      new: (a, b) => String(b.purchase_date).localeCompare(String(a.purchase_date)) || b.id - a.id,
      old: (a, b) => String(a.purchase_date).localeCompare(String(b.purchase_date)) || a.id - b.id,
      high: (a, b) => num(b.total) - num(a.total),
      name: (a, b) => a.item_name.localeCompare(b.item_name),
    }[sort]
    return base.filter(inPeriod).sort(order)
  }, [base, mode, year, month, quarter, sort])

  const totalAll = sum(shown, r => r.total)
  const totalPaid = sum(shown.filter(r => r.status !== 'unpaid'), r => r.total)
  const totalUnpaid = sum(shown.filter(r => r.status === 'unpaid'), r => r.total)
  const paidShare = totalAll > 0 ? (totalPaid / totalAll) * 100 : 0

  const chartYear = mode === 'all' ? (items.length ? Math.max(...items.map(r => ymd(r.purchase_date).y)) : Number(todayStr().slice(0, 4))) : year
  const monthly = useMemo(() => {
    const rows = Array.from({ length: 12 }, (_, i) => ({ month: monthName(i + 1), purchased: 0, unpaid: 0 }))
    base.forEach(r => {
      const { y, m } = ymd(r.purchase_date)
      if (y === chartYear && m >= 1 && m <= 12) rows[m - 1][r.status === 'unpaid' ? 'unpaid' : 'purchased'] += num(r.total)
    })
    return rows.map(r => ({ ...r, purchased: round2(r.purchased), unpaid: round2(r.unpaid) }))
  }, [base, chartYear])

  const byCategory = useMemo(() => {
    const map = new Map()
    shown.forEach(r => map.set(r.category, (map.get(r.category) || 0) + num(r.total)))
    const list = [...map].map(([name, value]) => ({ name, value: round2(value) })).sort((a, b) => b.value - a.value)
    if (list.length <= 7) return list
    return [...list.slice(0, 7), { name: tr('Other'), value: round2(list.slice(7).reduce((n, x) => n + x.value, 0)) }]
  }, [shown])

  const periodLabel = mode === 'all' ? tr('All time')
    : mode === 'year' ? `${year}`
    : mode === 'quarter' ? `${tr('Quarter')} ${quarter} ${year}`
    : `${monthName(month, true)} ${year}`

  async function run(work) {
    setError('')
    try { await work(); await load() } catch (e) { setError(e.message) }
  }
  const remove = r => window.confirm(`${tr('Delete this expense?')} ${r.item_name}`) && run(() => api(`/expenses/${r.id}`, { method: 'DELETE' }))
  const markPurchased = r => run(() => api(`/expenses/${r.id}/purchased`, { method: 'PATCH' }))

  const actions = r => (
    <div className="btn-group btn-group-sm">
      <button className="btn btn-outline-primary" title={tr('View')} onClick={() => setModal({ type: 'view', item: r })}><i className="bi bi-eye" /></button>
      {can('expenses.update') && <button className="btn btn-outline-secondary" title={tr('Edit')} onClick={() => setModal({ type: 'form', item: r })}><i className="bi bi-pencil-square" /></button>}
      {r.status === 'unpaid' && can('expenses.update') && <button className="btn btn-outline-success" title={tr('Mark purchased')} onClick={() => markPurchased(r)}><i className="bi bi-check2-circle" /></button>}
      {user.is_admin && <button className="btn btn-outline-danger" title={tr('Delete')} onClick={() => remove(r)}><i className="bi bi-trash" /></button>}
    </div>
  )

  const statusBadge = r => <span className={`badge ${r.status === 'unpaid' ? 'text-bg-warning' : 'text-bg-success'}`}>{statusLabel(r.status)}</span>

  return (
    <div>
      <div className="d-flex flex-wrap gap-2 align-items-center mb-3">
        <h4 className="mb-0 me-auto">{tr('Expenses')}</h4>
        <span className="badge rounded-pill border text-body d-flex align-items-center gap-2 px-3 py-2"><span className="live-dot" />{tr('Live')}</span>
        {at && <span className="text-muted small">{tr('Updated')}: {at.toLocaleTimeString('en-GB', { timeZone: 'Asia/Phnom_Penh' })}</span>}
        <button className="btn btn-sm btn-outline-secondary" onClick={load} title={tr('Refresh')} aria-label={tr('Refresh')}><i className="bi bi-arrow-clockwise" /></button>
        <div className="btn-group">
          <button className={`btn btn-outline-secondary ${view === 'cards' ? 'active' : ''}`} onClick={() => changeView('cards')} title={tr('Cards')}><i className="bi bi-grid-3x3-gap" /></button>
          <button className={`btn btn-outline-secondary ${view === 'table' ? 'active' : ''}`} onClick={() => changeView('table')} title={tr('Table')}><i className="bi bi-list-ul" /></button>
        </div>
        {can('expenses.create') && <button className="btn btn-outline-primary" onClick={() => setModal({ type: 'import' })}><i className="bi bi-file-earmark-arrow-up" /> {tr('Import Excel')}</button>}
        <button className="btn btn-outline-success" disabled={!shown.length} onClick={() => exportExcel(shown, periodLabel).catch(e => setError(e.message))}><i className="bi bi-file-earmark-excel" /> {tr('Export Excel')}</button>
        {can('expenses.create') && <button className="btn btn-primary" onClick={() => setModal({ type: 'form', item: null })}><i className="bi bi-plus-lg" /> {tr('Add expense')}</button>}
      </div>

      {error && <div className="alert alert-danger">{error}</div>}

      <div className="d-flex flex-wrap gap-2 align-items-center mb-3">
        <span className="text-muted small">{tr('Period')}:</span>
        <div className="btn-group">
          {[['all', 'All time'], ['year', 'Year'], ['quarter', 'Quarter'], ['month', 'Month']].map(([id, label]) => (
            <button key={id} className={`btn btn-outline-secondary ${mode === id ? 'active' : ''}`} onClick={() => setMode(id)}>{tr(label)}</button>
          ))}
        </div>
        {mode !== 'all' && <select className="form-select w-auto" value={year} onChange={e => setYear(Number(e.target.value))} aria-label={tr('Year')}>{years.map(y => <option key={y} value={y}>{y}</option>)}</select>}
        {mode === 'quarter' && <select className="form-select w-auto" value={quarter} onChange={e => setQuarter(Number(e.target.value))} aria-label={tr('Quarter')}>{[1, 2, 3, 4].map(q => <option key={q} value={q}>{tr('Quarter')} {q}</option>)}</select>}
        {mode === 'month' && <select className="form-select w-auto" value={month} onChange={e => setMonth(Number(e.target.value))} aria-label={tr('Month')}>{Array.from({ length: 12 }, (_, i) => i + 1).map(m => <option key={m} value={m}>{monthName(m, true)}</option>)}</select>}
      </div>

      <div className="row g-3 mb-3">
        <Stat tone="g1" icon="cash-stack" label="Total spending" value={money(totalAll)}>
          <div className="progress mt-2" style={{ height: 6, background: 'rgba(255,255,255,.3)' }}><div className="progress-bar bg-light" style={{ width: `${paidShare}%` }} /></div>
        </Stat>
        <Stat tone="g2" icon="bag-check" label="Purchased" value={money(totalPaid)} />
        <Stat tone="g3" icon="hourglass-split" label="Unpaid" value={money(totalUnpaid)} />
        <Stat tone="g4" icon="receipt" label="Items" value={shown.length} />
      </div>

      <div className="row g-3 mb-3">
        <Panel tone="p1" className="col-lg-8" title={`${tr('Monthly spending')} ${chartYear}`}>
          <ResponsiveContainer width="100%" height={250}>
            <BarChart data={monthly} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--bs-border-color)" vertical={false} />
              <XAxis dataKey="month" {...axis} />
              <YAxis {...axis} tickFormatter={v => `${CURRENCY}${v}`} />
              <Tooltip {...tip} cursor={{ fill: 'rgba(128,128,128,.12)' }} formatter={v => money(v)} />
              <Legend formatter={legend} />
              <Bar dataKey="purchased" stackId="a" name={tr('Purchased')} fill="#10b981" />
              <Bar dataKey="unpaid" stackId="a" name={tr('Unpaid')} fill="#f59e0b" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Panel>
        <Panel tone="p5" className="col-lg-4" title={tr('Spending by category')}>
          {byCategory.length === 0 ? <div className="text-muted py-4 text-center">{tr('No data')}</div> : (
            <ResponsiveContainer width="100%" height={250}>
              <PieChart>
                <Pie data={byCategory} dataKey="value" nameKey="name" innerRadius={52} outerRadius={84} paddingAngle={2} stroke="none">
                  {byCategory.map((c, i) => <Cell key={c.name} fill={PALETTE[i % PALETTE.length]} />)}
                </Pie>
                <Tooltip {...tip} formatter={v => money(v)} />
                <Legend formatter={legend} />
              </PieChart>
            </ResponsiveContainer>
          )}
        </Panel>
      </div>

      <div className="row g-2 mb-3">
        <div className="col-lg-3"><div className="input-group"><span className="input-group-text"><i className="bi bi-search" /></span><input className="form-control" placeholder={tr('Search')} value={search} onChange={e => setSearch(e.target.value)} /></div></div>
        <div className="col-6 col-lg-2"><select className="form-select" value={category} onChange={e => setCategory(e.target.value)}><option value="">{tr('All categories')}</option>{categories.map(c => <option key={c}>{c}</option>)}</select></div>
        <div className="col-6 col-lg-2"><select className="form-select" value={buyer} onChange={e => setBuyer(e.target.value)}><option value="">{tr('All buyers')}</option>{buyers.map(b => <option key={b}>{b}</option>)}</select></div>
        <div className="col-6 col-lg-2"><select className="form-select" value={status} onChange={e => setStatus(e.target.value)}><option value="">{tr('All status')}</option>{STATUSES.map(s => <option key={s} value={s}>{statusLabel(s)}</option>)}</select></div>
        <div className="col-6 col-lg-3">
          <select className="form-select" value={sort} onChange={e => setSort(e.target.value)} aria-label={tr('Sort by')}>
            <option value="new">{tr('Newest first')}</option><option value="old">{tr('Oldest first')}</option>
            <option value="high">{tr('Highest first')}</option><option value="name">{tr('Sort by')}: {tr('Name')}</option>
          </select>
        </div>
      </div>

      {loading ? <div className="text-center text-muted mt-5"><div className="spinner-border" /></div>
        : shown.length === 0 ? <div className="text-center text-muted py-5"><i className="bi bi-wallet2 fs-1" /><div>{tr('No data')}</div></div>
        : view === 'cards' ? (
          <div className="row g-3">
            {shown.map(r => (
              <div className="col-sm-6 col-lg-4 col-xxl-3" key={r.id}>
                <div className="card h-100 border-0 shadow-sm exp-card">
                  <div className={`exp-top g${((catIndex[r.category] || 0) % 6) + 1}`}>
                    <div className="small opacity-75 text-truncate">{r.category}</div>
                    <div className="fs-4 fw-semibold lh-1 my-1">{money(r.total)}</div>
                    <div className="small opacity-75">{r.purchase_date}</div>
                  </div>
                  <div className="card-body">
                    <div className="fw-semibold text-truncate" title={r.item_name}>{r.item_name}</div>
                    <div className="small text-muted">{num(r.quantity)} {r.unit} × {money(r.price)}</div>
                    <div className="small text-truncate mt-1" title={r.reason}>{r.reason}</div>
                    <div className="small mt-2 text-truncate"><i className="bi bi-person me-2" />{r.buyer}</div>
                    <div className="small text-truncate"><i className="bi bi-shop me-2" />{r.shop_name || '-'}</div>
                    <div className="d-flex align-items-center justify-content-between mt-2">
                      {statusBadge(r)}
                      {hasReceipt(r) && <i className={`bi bi-${fileIcon(extOf(r.receipt_name))}`} title={r.receipt_name} />}
                    </div>
                  </div>
                  <div className="card-footer bg-transparent border-0 pt-0 pb-3">{actions(r)}</div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="table-responsive">
            <table className="table table-sm table-hover align-middle">
              <thead><tr><th>{tr('Purchase date')}</th><th>{tr('Item name')}</th><th>{tr('Category')}</th><th className="text-end">{tr('Quantity')}</th><th>{tr('Unit')}</th><th className="text-end">{tr('Price')}</th><th className="text-end">{tr('Total')}</th><th>{tr('Buyer')}</th><th>{tr('Shop')}</th><th>{tr('Status')}</th><th></th><th></th></tr></thead>
              <tbody>
                {shown.map(r => (
                  <tr key={r.id}>
                    <td className="text-nowrap">{r.purchase_date}</td><td>{r.item_name}</td><td>{r.category}</td>
                    <td className="text-end">{num(r.quantity)}</td><td>{r.unit}</td><td className="text-end">{money(r.price)}</td><td className="text-end fw-semibold">{money(r.total)}</td>
                    <td>{r.buyer}</td><td>{r.shop_name || '-'}</td><td>{statusBadge(r)}</td>
                    <td>{hasReceipt(r) && <i className={`bi bi-${fileIcon(extOf(r.receipt_name))}`} title={r.receipt_name} />}</td>
                    <td className="text-nowrap">{actions(r)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr className="fw-bold"><td colSpan="6">{tr('Total')}</td><td className="text-end">{money(totalAll)}</td><td colSpan="5"></td></tr></tfoot>
            </table>
          </div>
        )}

      {modal?.type === 'form' && <ExpenseForm item={modal.item} categories={categories} buyers={buyers} shops={shops} onClose={() => setModal(null)} onSaved={saved} />}
      {modal?.type === 'view' && <Details item={modal.item} canEdit={can('expenses.update')} onClose={() => setModal(null)} onEdit={() => setModal({ type: 'form', item: modal.item })} onZoom={setZoom} />}
      {modal?.type === 'import' && <ImportDialog onClose={() => setModal(null)} onDone={load} />}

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
if (-not $c.Contains("ExpensesPage")) {
    $old = "{ id: 'users', label: 'Users'"
    if (-not $c.Contains($old)) { Write-Warning "Could not find the Users line in modules.jsx"; exit 1 }
    $entry = "{ id: 'expenses', label: 'Expenses', icon: 'wallet2', group: 'Operations', perm: 'expenses.view', render: p => <ExpensesPage user={p.user} /> },`r`n  "
    $c = $c.Replace($old, $entry + $old)
    Save-File $p "import ExpensesPage from '../features/expenses/ExpensesPage'`r`n$c"
}

Push-Location backend
php artisan migrate
Pop-Location