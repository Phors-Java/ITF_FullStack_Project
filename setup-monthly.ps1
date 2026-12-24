if (-not (Test-Path "backend/artisan")) { Write-Error "Run inside MSM"; exit 1 }
foreach ($need in "web/src/features/monthly/sentences.js", "web/src/features/monthly/reportDocx.js") {
    if (-not (Test-Path $need)) { Write-Error "Missing $need. Create it in VS Code first (see the message)."; exit 1 }
}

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

Push-Location web
npm install docx
Pop-Location
Save-File "backend/database/migrations/2030_01_15_000000_create_monthly_reports_tables.php" @'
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
        Schema::create('work_logs', function (Blueprint $t) {
            $t->id();
            $t->string('unit', 20)->index();
            $t->date('log_date')->index();
            $t->string('description', 500);
            $t->unsignedBigInteger('created_by')->nullable();
            $t->timestamps();
        });

        Schema::create('monthly_reports', function (Blueprint $t) {
            $t->id();
            $t->string('unit', 20);
            $t->string('report_month', 7);
            $t->string('submit_month', 7);
            $t->string('manager_name', 150);
            $t->string('phone', 30)->nullable();
            $t->longText('activities');
            $t->longText('challenges');
            $t->longText('next_plans');
            $t->longText('requests');
            $t->string('lunar_date', 200)->nullable();
            $t->string('sign_date', 200)->nullable();
            $t->string('signer_title', 150)->nullable();
            $t->string('signer_name', 150)->nullable();
            $t->string('status', 10)->default('draft');
            $t->unsignedBigInteger('created_by')->nullable();
            $t->timestamps();
            $t->unique(['unit', 'report_month']);
        });

        // Technicians write the reports. Viewers do not see them unless an admin allows it.
        foreach (['view', 'create', 'update'] as $action) {
            $p = Permission::firstOrCreate(['name' => "monthly.$action"]);
            foreach (Role::where('name', 'technician')->get() as $role) {
                $role->permissions()->syncWithoutDetaching($p->id);
            }
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('monthly_reports');
        Schema::dropIfExists('work_logs');
    }
};
'@
Save-File "backend/app/Modules/Monthly/Controllers/MonthlyController.php" @'
<?php

namespace App\Modules\Monthly\Controllers;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use Illuminate\Http\Request;
use Illuminate\Support\Arr;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class MonthlyController extends Controller
{
    private const MONTH = '/^\d{4}-(0[1-9]|1[0-2])$/';
    private const LISTS = ['activities', 'challenges', 'next_plans', 'requests'];

    private function can(Request $r, string $action): void
    {
        abort_unless($r->user()->hasPermission("monthly.$action"), 403);
    }

    private function range(string $month): array
    {
        $start = Carbon::createFromFormat('!Y-m-d', "$month-01");

        return [$start->toDateString(), $start->copy()->endOfMonth()->toDateString()];
    }

    private function log(int $id)
    {
        return DB::table('work_logs')->where('id', $id)->first() ?? abort(404);
    }

    private function logRules(): array
    {
        return [
            'unit' => 'required|in:it_office,it_faculty',
            'log_date' => 'required|date_format:Y-m-d|before_or_equal:tomorrow',
            'description' => 'required|string|max:500',
        ];
    }

    public function logs(Request $request)
    {
        $this->can($request, 'view');
        $data = $request->validate(['unit' => 'required|in:it_office,it_faculty', 'month' => ['required', 'regex:' . self::MONTH]]);
        [$from, $to] = $this->range($data['month']);

        return DB::table('work_logs')->where('unit', $data['unit'])->whereBetween('log_date', [$from, $to])
            ->orderBy('log_date')->orderBy('id')->get(['id', 'unit', 'log_date', 'description']);
    }

    public function storeLog(Request $request)
    {
        $this->can($request, 'create');
        $data = $request->validate($this->logRules());
        $id = DB::table('work_logs')->insertGetId($data + ['created_by' => $request->user()->id, 'created_at' => now(), 'updated_at' => now()]);
        AuditLog::record('work_log_created', $request->user()->id, null, null, ['id' => $id] + $data);

        return response()->json(DB::table('work_logs')->where('id', $id)->first(['id', 'unit', 'log_date', 'description']), 201);
    }

    public function updateLog(Request $request, int $id)
    {
        $this->can($request, 'update');
        $old = $this->log($id);
        $data = $request->validate($this->logRules());
        DB::table('work_logs')->where('id', $id)->update($data + ['updated_at' => now()]);
        AuditLog::record('work_log_updated', $request->user()->id, null, Arr::only((array) $old, ['unit', 'log_date', 'description']), ['id' => $id] + $data);

        return DB::table('work_logs')->where('id', $id)->first(['id', 'unit', 'log_date', 'description']);
    }

    public function destroyLog(Request $request, int $id)
    {
        $this->can($request, 'update');
        $old = $this->log($id);
        DB::table('work_logs')->where('id', $id)->delete();
        AuditLog::record('work_log_deleted', $request->user()->id, null, Arr::only((array) $old, ['unit', 'log_date', 'description']));

        return ['message' => 'Deleted'];
    }

    private function reportRules(): array
    {
        $rules = [
            'submit_month' => ['required', 'regex:' . self::MONTH],
            'manager_name' => 'required|string|max:150',
            'phone' => 'nullable|string|max:30',
            'lunar_date' => 'nullable|string|max:200',
            'sign_date' => 'nullable|string|max:200',
            'signer_title' => 'nullable|string|max:150',
            'signer_name' => 'nullable|string|max:150',
            'status' => 'required|in:draft,final',
        ];
        foreach (self::LISTS as $list) {
            $rules[$list] = 'present|array|max:100';
            $rules["$list.*"] = 'nullable|string|max:1000';
        }

        return $rules;
    }

    private function items(array $list): array
    {
        return array_values(array_filter(array_map(fn ($s) => trim((string) $s), $list), fn ($s) => $s !== ''));
    }

    private function present(object $row): array
    {
        $out = (array) $row;
        foreach (self::LISTS as $list) {
            $decoded = json_decode((string) ($out[$list] ?? '[]'), true);
            $out[$list] = is_array($decoded) ? array_values($decoded) : [];
        }
        unset($out['created_by']);

        return $out;
    }

    private function find(string $unit, string $month)
    {
        return DB::table('monthly_reports')->where('unit', $unit)->where('report_month', $month)->first();
    }

    public function index(Request $request)
    {
        $this->can($request, 'view');

        return DB::table('monthly_reports')->orderByDesc('report_month')->orderBy('unit')
            ->get(['id', 'unit', 'report_month', 'submit_month', 'status', 'updated_at']);
    }

    public function show(Request $request, string $unit, string $month)
    {
        $this->can($request, 'view');
        $row = $this->find($unit, $month);
        $last = DB::table('monthly_reports')->where('unit', $unit)->orderByDesc('report_month')->first();

        return [
            'report' => $row ? $this->present($row) : null,
            'defaults' => $last ? Arr::only((array) $last, ['manager_name', 'phone', 'signer_title', 'signer_name']) : null,
        ];
    }

    public function save(Request $request, string $unit, string $month)
    {
        $old = $this->find($unit, $month);
        $this->can($request, $old ? 'update' : 'create');
        $data = $request->validate($this->reportRules());

        if ($old && $old->status === 'final' && ! $request->user()->hasRole('admin')) {
            abort(403, 'This report is final. Ask an admin to reopen it.');
        }

        $row = Arr::except($data, self::LISTS);
        foreach (self::LISTS as $list) {
            $row[$list] = json_encode($this->items($data[$list]), JSON_UNESCAPED_UNICODE);
        }

        if ($old) {
            DB::table('monthly_reports')->where('id', $old->id)->update($row + ['updated_at' => now()]);
            $id = $old->id;
        } else {
            $id = DB::table('monthly_reports')->insertGetId($row + [
                'unit' => $unit, 'report_month' => $month, 'created_by' => $request->user()->id, 'created_at' => now(), 'updated_at' => now(),
            ]);
        }
        AuditLog::record(
            $old ? 'monthly_report_updated' : 'monthly_report_created',
            $request->user()->id,
            null,
            $old ? Arr::only((array) $old, ['status', 'submit_month']) : null,
            ['id' => $id, 'unit' => $unit, 'month' => $month, 'status' => $data['status']]
        );

        return $this->present(DB::table('monthly_reports')->where('id', $id)->first());
    }

    public function destroy(Request $request, int $id)
    {
        abort_unless($request->user()->hasRole('admin'), 403);
        $old = DB::table('monthly_reports')->where('id', $id)->first() ?? abort(404);
        DB::table('monthly_reports')->where('id', $id)->delete();
        AuditLog::record('monthly_report_deleted', $request->user()->id, null, Arr::only((array) $old, ['unit', 'report_month', 'status']));

        return ['message' => 'Deleted'];
    }

    /** Facts from the other modules, as numbers. The page turns them into sentences the user may add. */
    public function suggestions(Request $request)
    {
        $this->can($request, 'view');
        $data = $request->validate(['month' => ['required', 'regex:' . self::MONTH]]);
        [$from, $to] = $this->range($data['month']);
        $between = fn (string $table, string $column) => DB::table($table)->whereBetween($column, [$from, $to]);

        $out = ['repairs' => null, 'documents_in' => null, 'documents_out' => null, 'expenses' => null, 'inspections' => null, 'inventory_purchases' => null];

        if (Schema::hasTable('repair_tickets')) {
            $groups = $between('repair_tickets', 'completed_at')->selectRaw('requester_type, COUNT(*) as total')->groupBy('requester_type')->pluck('total', 'requester_type');
            $out['repairs'] = [
                'completed' => (int) $groups->sum(),
                'staff' => (int) $groups->get('staff', 0),
                'lecturer' => (int) $groups->get('lecturer', 0),
                'student' => (int) $groups->get('student', 0),
                'returned' => $between('repair_tickets', 'returned_at')->count(),
            ];
        }
        if (Schema::hasTable('documents_in')) {
            $out['documents_in'] = $between('documents_in', 'received_date')->count();
        }
        if (Schema::hasTable('documents_out')) {
            $out['documents_out'] = [
                'sent' => $between('documents_out', 'sent_date')->count(),
                'done' => $between('documents_out', 'sent_date')->where('status', 'done')->count(),
            ];
        }
        if (Schema::hasTable('expenses')) {
            $sum = $between('expenses', 'purchase_date')->selectRaw('COUNT(*) as items, COALESCE(SUM(quantity * price), 0) as total')->first();
            $out['expenses'] = ['items' => (int) $sum->items, 'total' => round((float) $sum->total, 2)];
        }
        if (Schema::hasTable('inspections')) {
            $out['inspections'] = $between('inspections', 'inspected_at')->count();
        }
        if (Schema::hasTable('inventory_items')) {
            $out['inventory_purchases'] = $between('inventory_items', 'purchase_date')->count();
        }

        return $out;
    }
}
'@
Save-File "backend/tests/Feature/MonthlyTest.php" @'
<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\DB;
use Tests\ApiTestCase;

class MonthlyTest extends ApiTestCase
{
    private const API = '/api/v1/monthly';

    private function technician(): array
    {
        $user = $this->makeUser('technician', ['monthly.view', 'monthly.create', 'monthly.update']);

        return [$user, $this->token($user)];
    }

    private function report(array $o = []): array
    {
        return $o + [
            'submit_month' => '2026-12', 'manager_name' => 'Sok Dara', 'phone' => '096 63 77774',
            'activities' => ['Fixed a printer', '', '  Updated the website  '], 'challenges' => [], 'next_plans' => ['Buy a NAS'], 'requests' => [],
            'lunar_date' => '', 'sign_date' => 'Phnom Penh, 31 January 2026', 'signer_title' => 'Head of Office', 'signer_name' => 'Sok Dara', 'status' => 'draft',
        ];
    }

    public function test_access_follows_permissions_and_only_admin_deletes_reports(): void
    {
        $none = $this->token($this->makeUser('guest'));
        $viewer = $this->token($this->makeUser('viewer', ['monthly.view']));
        [, $tech] = $this->technician();
        $admin = $this->token($this->makeUser('admin'));

        $this->using($none)->getJson(self::API . '/reports')->assertForbidden();
        $this->using($none)->getJson(self::API . '/logs?unit=it_office&month=2026-12')->assertForbidden();
        $this->using($viewer)->getJson(self::API . '/reports')->assertOk();
        $this->using($viewer)->putJson(self::API . '/reports/it_office/2026-12', $this->report())->assertForbidden();
        $this->using($viewer)->postJson(self::API . '/logs', ['unit' => 'it_office', 'log_date' => '2026-12-01', 'description' => 'x'])->assertForbidden();

        $this->using($tech)->putJson(self::API . '/reports/it_office/2026-12', $this->report())->assertOk();
        $id = DB::table('monthly_reports')->value('id');
        $this->using($tech)->deleteJson(self::API . "/reports/$id")->assertForbidden();
        $this->using($admin)->deleteJson(self::API . "/reports/$id")->assertOk();

        $this->assertDatabaseMissing('monthly_reports', ['id' => $id]);
        $this->assertDatabaseHas('audit_logs', ['action' => 'monthly_report_deleted']);
    }

    public function test_daily_logs_are_validated_filtered_by_unit_and_month_and_editable(): void
    {
        [, $tech] = $this->technician();
        $json = fn (array $o = []) => $o + ['unit' => 'it_office', 'log_date' => '2026-12-01', 'description' => 'Generated student cards'];

        foreach ([['unit' => 'other'], ['log_date' => '01/12/2026'], ['log_date' => '2999-01-01'], ['description' => ''], ['description' => str_repeat('a', 501)]] as $bad) {
            $this->using($tech)->postJson(self::API . '/logs', $json($bad))->assertUnprocessable();
        }
        $this->assertSame(0, DB::table('work_logs')->count());

        $first = $this->using($tech)->postJson(self::API . '/logs', $json())->assertCreated()->json('id');
        $this->using($tech)->postJson(self::API . '/logs', $json(['log_date' => '2026-12-03', 'description' => 'Maintenance LAB1']))->assertCreated();
        $this->using($tech)->postJson(self::API . '/logs', $json(['log_date' => '2026-11-30', 'description' => 'Previous month']))->assertCreated();
        $this->using($tech)->postJson(self::API . '/logs', $json(['unit' => 'it_faculty', 'description' => 'Faculty work']))->assertCreated();

        $list = $this->using($tech)->getJson(self::API . '/logs?unit=it_office&month=2026-12')->assertOk()->json();
        $this->assertSame(['Generated student cards', 'Maintenance LAB1'], array_column($list, 'description'));
        $this->using($tech)->getJson(self::API . '/logs?unit=it_office&month=2026-13')->assertUnprocessable();

        $this->using($tech)->putJson(self::API . "/logs/$first", $json(['description' => 'Edited']))->assertOk()->assertJsonPath('description', 'Edited');
        $this->using($tech)->deleteJson(self::API . "/logs/$first")->assertOk();
        $this->assertDatabaseMissing('work_logs', ['id' => $first]);
        $this->using($tech)->deleteJson(self::API . '/logs/99999')->assertNotFound();
    }

    public function test_a_report_is_saved_cleaned_and_reloaded_with_defaults_for_the_next_month(): void
    {
        [, $tech] = $this->technician();

        $this->using($tech)->getJson(self::API . '/reports/it_office/2026-12')->assertOk()->assertJsonPath('report', null)->assertJsonPath('defaults', null);

        $saved = $this->using($tech)->putJson(self::API . '/reports/it_office/2026-12', $this->report())->assertOk();
        $this->assertSame(['Fixed a printer', 'Updated the website'], $saved->json('activities'));
        $this->assertSame([], $saved->json('challenges'));
        $this->assertDatabaseHas('audit_logs', ['action' => 'monthly_report_created']);

        $this->using($tech)->putJson(self::API . '/reports/it_office/2026-12', $this->report(['activities' => ['Only this']]))->assertOk();
        $this->assertSame(1, DB::table('monthly_reports')->count());
        $this->assertDatabaseHas('audit_logs', ['action' => 'monthly_report_updated']);

        $next = $this->using($tech)->getJson(self::API . '/reports/it_office/2027-01')->assertOk();
        $this->assertNull($next->json('report'));
        $this->assertSame('Sok Dara', $next->json('defaults.manager_name'));
        $this->assertSame('Head of Office', $next->json('defaults.signer_title'));

        $this->using($tech)->putJson(self::API . '/reports/it_faculty/2026-12', $this->report())->assertOk();
        $this->assertSame(2, DB::table('monthly_reports')->count());
        $this->using($tech)->getJson(self::API . '/reports')->assertOk()->assertJsonCount(2);
    }

    public function test_bad_report_values_and_bad_urls_are_rejected(): void
    {
        [, $tech] = $this->technician();
        $url = self::API . '/reports/it_office/2026-12';

        foreach ([
            ['status' => 'maybe'], ['manager_name' => ''], ['submit_month' => '2026-13'], ['submit_month' => 'next month'],
            ['activities' => 'not a list'], ['activities' => array_fill(0, 101, 'x')], ['activities' => [str_repeat('a', 1001)]], ['phone' => str_repeat('1', 31)],
        ] as $bad) {
            $this->using($tech)->putJson($url, $this->report($bad))->assertUnprocessable();
        }
        $missing = $this->report();
        unset($missing['requests']);
        $this->using($tech)->putJson($url, $missing)->assertUnprocessable();
        $this->assertSame(0, DB::table('monthly_reports')->count());

        $this->using($tech)->putJson(self::API . '/reports/it_office/2026-13', $this->report())->assertNotFound();
        $this->using($tech)->putJson(self::API . '/reports/stranger/2026-12', $this->report())->assertNotFound();
        $this->using($tech)->getJson(self::API . '/reports/it_office/December')->assertNotFound();
    }

    public function test_a_final_report_can_only_be_changed_by_an_admin(): void
    {
        [, $tech] = $this->technician();
        $admin = $this->token($this->makeUser('admin'));
        $creator = $this->token($this->makeUser('assistant', ['monthly.view', 'monthly.update']));
        $url = self::API . '/reports/it_office/2026-12';

        $this->using($creator)->putJson($url, $this->report())->assertForbidden();
        $this->using($tech)->putJson($url, $this->report(['status' => 'final']))->assertOk();

        $this->using($tech)->putJson($url, $this->report(['activities' => ['Changed after final']]))->assertForbidden();
        $this->assertStringNotContainsString('Changed after final', (string) DB::table('monthly_reports')->value('activities'));

        $this->using($admin)->putJson($url, $this->report(['status' => 'draft']))->assertOk()->assertJsonPath('status', 'draft');
        $this->using($tech)->putJson($url, $this->report(['activities' => ['Now allowed']]))->assertOk();
    }

    public function test_suggestions_count_the_work_done_in_the_month(): void
    {
        [$user, $tech] = $this->technician();
        $ticket = fn (string $type, ?string $done, ?string $returned = null) => DB::table('repair_tickets')->insert([
            'requester_type' => $type, 'requester_name' => 'Sok', 'item_name' => 'Printer', 'issue' => 'Jam', 'status' => $done ? 'completed' : 'pending',
            'received_at' => '2026-12-01', 'completed_at' => $done, 'returned_at' => $returned, 'technician_id' => $user->id, 'created_at' => now(), 'updated_at' => now(),
        ]);
        $ticket('staff', '2026-12-05');
        $ticket('staff', '2026-12-06');
        $ticket('student', '2026-12-07', '2026-12-09');
        $ticket('lecturer', '2026-11-30');
        $ticket('staff', null);

        $res = $this->using($tech)->getJson(self::API . '/suggestions?month=2026-12')->assertOk()
            ->assertJsonStructure(['repairs', 'documents_in', 'documents_out', 'expenses', 'inspections', 'inventory_purchases']);

        $this->assertEquals(3, $res->json('repairs.completed'));
        $this->assertEquals(2, $res->json('repairs.staff'));
        $this->assertEquals(0, $res->json('repairs.lecturer'));
        $this->assertEquals(1, $res->json('repairs.student'));
        $this->assertEquals(1, $res->json('repairs.returned'));

        $this->using($tech)->getJson(self::API . '/suggestions?month=2026-13')->assertUnprocessable();
        $this->using($this->token($this->makeUser('guest')))->getJson(self::API . '/suggestions?month=2026-12')->assertForbidden();
    }
}
'@
Save-File "web/src/features/monthly/MonthlyPage.jsx" @'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from '../../shared/api/client'
import { tr } from '../../shared/i18n'
import { UNITS, dayLine, monthLabel, signDateToday, suggestionLines } from './sentences'

const UNIT_KEYS = ['it_office', 'it_faculty']
const UNIT_NAME = { it_office: 'IT Technical Office', it_faculty: 'Faculty of IT' }
const LISTS = [['activities', 'Activities'], ['challenges', 'Challenges'], ['next_plans', 'Next plans'], ['requests', 'Requests']]

const todayStr = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Phnom_Penh' })
const nextMonth = m => {
  const [y, mo] = m.split('-').map(Number)
  return mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, '0')}`
}
const monthEnd = m => {
  const [y, mo] = m.split('-').map(Number)
  return new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10)
}
const clean = list => list.map(s => String(s || '').trim()).filter(Boolean)

const blank = (unit, month, defaults) => ({
  submit_month: nextMonth(month),
  manager_name: defaults?.manager_name || '',
  phone: defaults?.phone || '',
  activities: [], challenges: [], next_plans: [], requests: [],
  lunar_date: '', sign_date: '',
  signer_title: defaults?.signer_title || UNITS[unit].signer,
  signer_name: defaults?.signer_name || '',
  status: 'draft',
})

const fromReport = r => ({
  submit_month: r.submit_month,
  manager_name: r.manager_name || '',
  phone: r.phone || '',
  activities: r.activities || [], challenges: r.challenges || [], next_plans: r.next_plans || [], requests: r.requests || [],
  lunar_date: r.lunar_date || '', sign_date: r.sign_date || '',
  signer_title: r.signer_title || '', signer_name: r.signer_name || '',
  status: r.status || 'draft',
})

function StatusBadge({ value }) {
  return <span className={`badge ${value === 'final' ? 'text-bg-success' : 'text-bg-warning'}`}>{tr(value === 'final' ? 'Final' : 'Draft')}</span>
}

function ListEditor({ title, items, onChange, disabled, extra }) {
  const set = (i, v) => onChange(items.map((x, j) => (j === i ? v : x)))
  const move = (i, d) => {
    const j = i + d
    if (j < 0 || j >= items.length) return
    const next = [...items]
    ;[next[i], next[j]] = [next[j], next[i]]
    onChange(next)
  }
  return (
    <div className="card border-0 shadow-sm mb-3">
      <div className="card-body">
        <div className="d-flex flex-wrap align-items-center gap-2 mb-2">
          <h6 className="mb-0 me-auto">{tr(title)}</h6>
          {extra}
        </div>
        {items.length === 0 && <div className="text-muted small mb-2">{tr('Empty = none')}</div>}
        {items.map((text, i) => (
          <div className="d-flex gap-2 mb-2" key={i}>
            <span className="text-muted pt-2 text-end" style={{ width: 28 }}>{i + 1}.</span>
            <textarea className="form-control" rows="2" maxLength="1000" disabled={disabled} value={text} onChange={e => set(i, e.target.value)} />
            {!disabled && (
              <div className="btn-group-vertical btn-group-sm">
                <button type="button" className="btn btn-outline-secondary" title={tr('Move up')} onClick={() => move(i, -1)}><i className="bi bi-chevron-up" /></button>
                <button type="button" className="btn btn-outline-secondary" title={tr('Move down')} onClick={() => move(i, 1)}><i className="bi bi-chevron-down" /></button>
                <button type="button" className="btn btn-outline-danger" title={tr('Delete')} onClick={() => onChange(items.filter((_, j) => j !== i))}><i className="bi bi-x-lg" /></button>
              </div>
            )}
          </div>
        ))}
        {!disabled && <button type="button" className="btn btn-sm btn-outline-primary" onClick={() => onChange([...items, ''])}><i className="bi bi-plus-lg" /> {tr('Add line')}</button>}
      </div>
    </div>
  )
}

function LogsPanel({ unit, month, logs, canCreate, canUpdate, reload }) {
  const first = `${month}-01`
  const last = monthEnd(month)
  const today = todayStr()
  const defaultDate = today >= first && today <= last ? today : first
  const [date, setDate] = useState(defaultDate)
  const [text, setText] = useState('')
  const [editing, setEditing] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => { setDate(defaultDate) }, [defaultDate])

  async function run(work) {
    setBusy(true)
    setError('')
    try {
      await work()
      await reload()
      return true
    } catch (err) {
      setError(err.message)
      return false
    } finally {
      setBusy(false)
    }
  }

  async function add(e) {
    e.preventDefault()
    if (await run(() => api('/monthly/logs', { method: 'POST', body: JSON.stringify({ unit, log_date: date, description: text }) }))) setText('')
  }

  async function saveEdit() {
    if (await run(() => api(`/monthly/logs/${editing.id}`, { method: 'PUT', body: JSON.stringify({ unit, log_date: editing.log_date, description: editing.description }) }))) setEditing(null)
  }

  const remove = l => window.confirm(`${tr('Delete this entry?')} ${l.description}`) && run(() => api(`/monthly/logs/${l.id}`, { method: 'DELETE' }))

  return (
    <div>
      {error && <div className="alert alert-danger">{error}</div>}
      {canCreate && (
        <form onSubmit={add} className="card border-0 shadow-sm mb-3">
          <div className="card-body row g-2 align-items-end">
            <div className="col-md-3">
              <label className="form-label small mb-0">{tr('Date')}</label>
              <input className="form-control" type="date" required min={first} max={today < last ? today : last} value={date} onChange={e => setDate(e.target.value)} />
            </div>
            <div className="col-md-7">
              <label className="form-label small mb-0">{tr('What was done')}</label>
              <textarea className="form-control" rows="2" required maxLength="500" value={text} onChange={e => setText(e.target.value)} />
              <div className="form-text text-end">{text.length}/500</div>
            </div>
            <div className="col-md-2"><button className="btn btn-primary w-100" disabled={busy}><i className="bi bi-plus-lg" /> {tr('Add entry')}</button></div>
          </div>
        </form>
      )}

      {logs.length === 0 ? <div className="text-center text-muted py-5"><i className="bi bi-journal-text fs-1" /><div>{tr('No entries this month')}</div></div> : (
        <div className="table-responsive">
          <table className="table table-sm align-middle">
            <thead><tr><th style={{ width: 130 }}>{tr('Date')}</th><th>{tr('What was done')}</th><th style={{ width: 110 }}></th></tr></thead>
            <tbody>
              {logs.map(l => (editing?.id === l.id ? (
                <tr key={l.id}>
                  <td><input className="form-control form-control-sm" type="date" min={first} max={last} value={editing.log_date} onChange={e => setEditing({ ...editing, log_date: e.target.value })} /></td>
                  <td><textarea className="form-control form-control-sm" rows="2" maxLength="500" value={editing.description} onChange={e => setEditing({ ...editing, description: e.target.value })} /></td>
                  <td className="text-nowrap">
                    <button className="btn btn-sm btn-primary me-1" disabled={busy} onClick={saveEdit}><i className="bi bi-check-lg" /></button>
                    <button className="btn btn-sm btn-secondary" onClick={() => setEditing(null)}><i className="bi bi-x-lg" /></button>
                  </td>
                </tr>
              ) : (
                <tr key={l.id}>
                  <td className="text-nowrap">{l.log_date}</td>
                  <td>{l.description}</td>
                  <td className="text-nowrap">
                    {canUpdate && (
                      <div className="btn-group btn-group-sm">
                        <button className="btn btn-outline-secondary" title={tr('Edit')} onClick={() => setEditing({ id: l.id, log_date: l.log_date, description: l.description })}><i className="bi bi-pencil-square" /></button>
                        <button className="btn btn-outline-danger" title={tr('Delete')} disabled={busy} onClick={() => remove(l)}><i className="bi bi-trash" /></button>
                      </div>
                    )}
                  </td>
                </tr>
              )))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

function HistoryPanel({ items, onOpen, canDelete, onDelete }) {
  if (items.length === 0) return <div className="text-center text-muted py-5"><i className="bi bi-folder2-open fs-1" /><div>{tr('No data')}</div></div>
  return (
    <div className="table-responsive">
      <table className="table table-sm table-hover align-middle">
        <thead><tr><th>{tr('Work month')}</th><th>{tr('Unit')}</th><th>{tr('Submission month')}</th><th>{tr('Status')}</th><th>{tr('Last updated')}</th><th></th></tr></thead>
        <tbody>
          {items.map(r => (
            <tr key={r.id}>
              <td>{r.report_month}</td><td>{tr(UNIT_NAME[r.unit] || r.unit)}</td><td>{r.submit_month}</td><td><StatusBadge value={r.status} /></td>
              <td className="text-nowrap">{String(r.updated_at || '').slice(0, 16)}</td>
              <td className="text-nowrap">
                <div className="btn-group btn-group-sm">
                  <button className="btn btn-outline-primary" onClick={() => onOpen(r)}><i className="bi bi-box-arrow-up-right" /> {tr('Open')}</button>
                  {canDelete && <button className="btn btn-outline-danger" title={tr('Delete')} onClick={() => onDelete(r)}><i className="bi bi-trash" /></button>}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export default function MonthlyPage({ user }) {
  const can = p => user.is_admin || user.permissions.includes(p)
  const [unit, setUnit] = useState('it_office')
  const [month, setMonth] = useState(todayStr().slice(0, 7))
  const [tab, setTab] = useState('logs')
  const [form, setForm] = useState(null)
  const [saved, setSaved] = useState(null)
  const [logs, setLogs] = useState([])
  const [suggest, setSuggest] = useState(null)
  const [history, setHistory] = useState([])
  const [loading, setLoading] = useState(true)
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [withDate, setWithDate] = useState(true)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const loadLogs = useCallback(async (u, m) => setLogs(await api(`/monthly/logs?unit=${u}&month=${m}`)), [])
  const loadHistory = useCallback(() => api('/monthly/reports').then(setHistory).catch(() => {}), [])

  const load = useCallback(async (u, m) => {
    setLoading(true)
    setError('')
    setMessage('')
    try {
      const [l, r, s] = await Promise.all([
        api(`/monthly/logs?unit=${u}&month=${m}`),
        api(`/monthly/reports/${u}/${m}`),
        u === 'it_office' ? api(`/monthly/suggestions?month=${m}`) : Promise.resolve(null),
      ])
      setLogs(l)
      setSuggest(s)
      setSaved(r.report)
      if (r.report) {
        setForm(fromReport(r.report))
        setDirty(false)
      } else {
        const f = blank(u, m, r.defaults)
        f.activities = l.map(x => dayLine(x.log_date, x.description, true))
        setForm(f)
        setDirty(f.activities.length > 0)
      }
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load(unit, month) }, [unit, month, load])
  useEffect(() => { loadHistory() }, [loadHistory])

  const guard = go => { if (!dirty || window.confirm(tr('Discard unsaved changes?'))) go() }
  const update = (key, value) => { setForm(f => ({ ...f, [key]: value })); setDirty(true) }

  const canCreate = can('monthly.create')
  const canUpdate = can('monthly.update')
  const locked = !!saved && saved.status === 'final' && !user.is_admin
  const readOnly = locked || (saved ? !canUpdate : !canCreate)
  const lines = useMemo(() => (suggest ? suggestionLines(suggest) : []), [suggest])

  const addToActivities = texts => {
    const fresh = texts.filter(t => !form.activities.includes(t))
    if (fresh.length) update('activities', [...form.activities, ...fresh])
    setMessage(`+${fresh.length}`)
  }
  const pull = () => addToActivities(logs.map(l => dayLine(l.log_date, l.description, withDate)))

  async function save(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const body = { ...form, activities: clean(form.activities), challenges: clean(form.challenges), next_plans: clean(form.next_plans), requests: clean(form.requests) }
      const r = await api(`/monthly/reports/${unit}/${month}`, { method: 'PUT', body: JSON.stringify(body) })
      setSaved(r)
      setForm(fromReport(r))
      setDirty(false)
      setMessage(tr('Report saved'))
      loadHistory()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function exportWord() {
    setBusy(true)
    setError('')
    try {
      const { toBlob } = await import('./reportDocx')
      const u = UNITS[unit]
      const blob = await toBlob({
        monthLabel: monthLabel(month), submitLabel: monthLabel(form.submit_month || nextMonth(month)),
        unitLabel: u.label, unitName: u.name, managerName: form.manager_name, phone: form.phone,
        activities: form.activities, challenges: form.challenges, nextPlans: form.next_plans, requests: form.requests,
        lunarDate: form.lunar_date, signDate: form.sign_date, signerTitle: form.signer_title, signerName: form.signer_name,
      })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `monthly_report_${unit}_${month}.docx`
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1500)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const openReport = r => guard(() => { setUnit(r.unit); setMonth(r.report_month); setTab('report') })
  const removeReport = r => {
    if (!window.confirm(tr('Delete this report?'))) return
    api(`/monthly/reports/${r.id}`, { method: 'DELETE' }).then(() => { loadHistory(); if (r.unit === unit && r.report_month === month) load(unit, month) }).catch(e => setError(e.message))
  }

  const field = (key, label, type = 'text', extra = {}, col = 'col-md-6') => (
    <div className={col}>
      <label className="form-label small mb-0">{tr(label)}</label>
      <input className="form-control" type={type} disabled={readOnly} value={form[key]} onChange={e => update(key, e.target.value)} {...extra} />
    </div>
  )

  return (
    <div>
      <div className="d-flex flex-wrap gap-2 align-items-center mb-3">
        <h4 className="mb-0 me-auto">{tr('Monthly reports')}</h4>
        <div className="btn-group">
          {UNIT_KEYS.map(u => (
            <button key={u} className={`btn btn-outline-secondary ${unit === u ? 'active' : ''}`} onClick={() => unit !== u && guard(() => setUnit(u))}>{tr(UNIT_NAME[u])}</button>
          ))}
        </div>
        <div>
          <input className="form-control" type="month" aria-label={tr('Work month')} value={month} onChange={e => e.target.value && guard(() => setMonth(e.target.value))} />
        </div>
      </div>

      <ul className="nav nav-pills mb-3">
        {[['logs', 'Daily log', 'journal-text'], ['report', 'Monthly report', 'file-earmark-text'], ['history', 'History', 'clock-history']].map(([id, label, icon]) => (
          <li className="nav-item" key={id}>
            <button className={`nav-link ${tab === id ? 'active' : ''}`} style={tab === id ? { background: 'var(--brand)' } : {}} onClick={() => setTab(id)}>
              <i className={`bi bi-${icon}`} /> {tr(label)}{id === 'logs' && <span className="badge text-bg-light ms-1">{logs.length}</span>}
            </button>
          </li>
        ))}
      </ul>

      {error && <div className="alert alert-danger">{error}</div>}
      {message && <div className="alert alert-info py-2">{message}</div>}

      {loading || !form ? <div className="text-center text-muted mt-5"><div className="spinner-border" /></div> : (
        <>
          {tab === 'logs' && <LogsPanel unit={unit} month={month} logs={logs} canCreate={canCreate} canUpdate={canUpdate} reload={() => loadLogs(unit, month)} />}

          {tab === 'history' && <HistoryPanel items={history} onOpen={openReport} canDelete={user.is_admin} onDelete={removeReport} />}

          {tab === 'report' && (
            <form onSubmit={save}>
              {locked && <div className="alert alert-warning py-2"><i className="bi bi-lock" /> {tr('This report is final')}</div>}
              {!saved && <div className="alert alert-secondary py-2">{tr('Not saved yet')}</div>}

              <div className="card border-0 shadow-sm mb-3">
                <div className="card-body row g-2">
                  <div className="col-12 fw-semibold">{tr(UNIT_NAME[unit])} &middot; {monthLabel(month)}</div>
                  {field('manager_name', 'Manager', 'text', { required: true, maxLength: 150 })}
                  {field('phone', 'Phone', 'tel', { maxLength: 30 })}
                  {field('submit_month', 'Submission month', 'month', { required: true })}
                  <div className="col-md-6">
                    <label className="form-label small mb-0">{tr('Status')}</label>
                    <select className="form-select" disabled={readOnly} value={form.status} onChange={e => update('status', e.target.value)}>
                      <option value="draft">{tr('Draft')}</option><option value="final">{tr('Final')}</option>
                    </select>
                  </div>
                </div>
              </div>

              {!readOnly && lines.length > 0 && (
                <div className="card border-0 shadow-sm mb-3">
                  <div className="card-body">
                    <div className="d-flex align-items-center mb-2">
                      <h6 className="mb-0 me-auto"><i className="bi bi-lightbulb" /> {tr('Suggestions from the system')}</h6>
                      <button type="button" className="btn btn-sm btn-outline-primary" onClick={() => addToActivities(lines)}>{tr('Add all')}</button>
                    </div>
                    {lines.map(t => (
                      <div className="d-flex align-items-start gap-2 mb-1" key={t}>
                        <button type="button" className="btn btn-sm btn-outline-secondary py-0" disabled={form.activities.includes(t)} onClick={() => addToActivities([t])}><i className="bi bi-plus-lg" /></button>
                        <span className="small">{t}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {LISTS.map(([key, label]) => (
                <ListEditor key={key} title={label} items={form[key]} disabled={readOnly} onChange={v => update(key, v)}
                  extra={key === 'activities' && !readOnly && (
                    <>
                      <label className="form-check mb-0 small"><input className="form-check-input" type="checkbox" checked={withDate} onChange={e => setWithDate(e.target.checked)} /><span className="form-check-label">{tr('Add the date to each line')}</span></label>
                      <button type="button" className="btn btn-sm btn-outline-primary" disabled={logs.length === 0} onClick={pull}><i className="bi bi-arrow-down-circle" /> {tr('Pull from daily log')} ({logs.length})</button>
                    </>
                  )} />
              ))}

              <div className="card border-0 shadow-sm mb-3">
                <div className="card-body row g-2">
                  {field('lunar_date', 'Lunar date', 'text', { maxLength: 200 }, 'col-12')}
                  <div className="col-md-8">
                    <label className="form-label small mb-0">{tr('Sign date')}</label>
                    <div className="input-group">
                      <input className="form-control" maxLength="200" disabled={readOnly} value={form.sign_date} onChange={e => update('sign_date', e.target.value)} />
                      {!readOnly && <button type="button" className="btn btn-outline-secondary" onClick={() => update('sign_date', signDateToday())}>{tr('Today')}</button>}
                    </div>
                  </div>
                  <div className="col-md-4" />
                  <div className="col-md-6">
                    <label className="form-label small mb-0">{tr('Signer title')}</label>
                    <textarea className="form-control" rows="2" maxLength="150" disabled={readOnly} value={form.signer_title} onChange={e => update('signer_title', e.target.value)} />
                  </div>
                  {field('signer_name', 'Signer name', 'text', { maxLength: 150 })}
                </div>
              </div>

              <div className="d-flex flex-wrap gap-2 align-items-center">
                {!readOnly && <button className="btn btn-primary" disabled={busy}><i className="bi bi-save" /> {tr('Save report')}</button>}
                <button type="button" className="btn btn-outline-success" disabled={busy} onClick={exportWord}><i className="bi bi-file-earmark-word" /> {tr('Export Word')}</button>
                {dirty && <span className="badge text-bg-warning">{tr('Unsaved changes')}</span>}
              </div>
            </form>
          )}
        </>
      )}
    </div>
  )
}
'@
$routes = Read-File "backend/routes/api.php"
if (-not $routes.Contains("v1/monthly")) {
    $routes += @'

Route::prefix('v1/monthly')->middleware(['auth:sanctum', \App\Http\Middleware\EnsureUserIsActive::class])->group(function () {
    $c = \App\Modules\Monthly\Controllers\MonthlyController::class;
    $report = ['unit' => 'it_office|it_faculty', 'month' => '\d{4}-(0[1-9]|1[0-2])'];
    Route::get('logs', [$c, 'logs']);
    Route::post('logs', [$c, 'storeLog']);
    Route::put('logs/{id}', [$c, 'updateLog'])->whereNumber('id');
    Route::delete('logs/{id}', [$c, 'destroyLog'])->whereNumber('id');
    Route::get('suggestions', [$c, 'suggestions']);
    Route::get('reports', [$c, 'index']);
    Route::get('reports/{unit}/{month}', [$c, 'show'])->where($report);
    Route::put('reports/{unit}/{month}', [$c, 'save'])->where($report);
    Route::delete('reports/{id}', [$c, 'destroy'])->whereNumber('id');
});
'@
    Save-File "backend/routes/api.php" $routes
}

$p = "web/src/shared/modules.jsx"
$c = Read-File $p
if (-not $c.Contains("MonthlyPage")) {
    $old = "{ id: 'users', label: 'Users'"
    if (-not $c.Contains($old)) { Write-Warning "Could not find the Users line in modules.jsx"; exit 1 }
    $entry = "{ id: 'monthly', label: 'Monthly reports', icon: 'file-earmark-text', group: 'Operations', perm: 'monthly.view', render: p => <MonthlyPage user={p.user} /> },`r`n  "
    $c = $c.Replace($old, $entry + $old)
    Save-File $p "import MonthlyPage from '../features/monthly/MonthlyPage'`r`n$c"
}

Push-Location backend
php artisan migrate
Pop-Location