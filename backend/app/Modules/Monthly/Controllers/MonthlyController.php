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

    private const LISTS = [
        'activities',
        'challenges',
        'next_plans',
        'requests',
    ];

    private function can(Request $r, string $action): void
    {
        abort_unless($r->user()->hasPermission("monthly.$action"), 403);
    }

    private function range(string $month): array
    {
        $start = Carbon::createFromFormat('!Y-m-d', "$month-01");

        return [
            $start->toDateString(),
            $start->copy()->endOfMonth()->toDateString(),
        ];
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

    /*
    |--------------------------------------------------------------------------
    | Monthly Report Defaults
    |--------------------------------------------------------------------------
    */

    private function reportDefaults(string $unit): array
    {
        $prefix = "monthly_{$unit}_";

        $keys = [
            'report_header',
            'manager_name',
            'phone',
            'signer_title',
            'signer_name',
        ];

        $settings = DB::table('settings')
            ->whereIn('key', array_map(
                fn ($field) => $prefix . $field,
                $keys
            ))
            ->pluck('value', 'key');

        $last = DB::table('monthly_reports')
            ->where('unit', $unit)
            ->orderByDesc('report_month')
            ->first();

        $fallback = $last ? (array) $last : [];

        $defaults = [];

        foreach ($keys as $field) {
            $settingValue = $settings->get($prefix . $field);

            $oldValue = $fallback[$field] ?? '';

            $defaults[$field] = filled($settingValue)
                ? $settingValue
                : $oldValue;
        }

        return $defaults;
    }

    /*
    |--------------------------------------------------------------------------
    | Daily Work Logs
    |--------------------------------------------------------------------------
    */

    public function logs(Request $request)
    {
        $this->can($request, 'view');

        $data = $request->validate([
            'unit' => 'required|in:it_office,it_faculty',
            'month' => ['required', 'regex:' . self::MONTH],
        ]);

        [$from, $to] = $this->range($data['month']);

        return DB::table('work_logs')
            ->where('unit', $data['unit'])
            ->whereBetween('log_date', [$from, $to])
            ->orderBy('log_date')
            ->orderBy('id')
            ->get(['id', 'unit', 'log_date', 'description']);
    }

    public function storeLog(Request $request)
    {
        $this->can($request, 'create');

        $data = $request->validate($this->logRules());

        $id = DB::table('work_logs')->insertGetId(
            $data + [
                'created_by' => $request->user()->id,
                'created_at' => now(),
                'updated_at' => now(),
            ]
        );

        AuditLog::record(
            'work_log_created',
            $request->user()->id,
            null,
            null,
            ['id' => $id] + $data
        );

        return response()->json(
            DB::table('work_logs')->where('id', $id)
                ->first(['id', 'unit', 'log_date', 'description']),
            201
        );
    }

    public function updateLog(Request $request, int $id)
    {
        $this->can($request, 'update');

        $old = $this->log($id);

        $data = $request->validate($this->logRules());

        DB::table('work_logs')->where('id', $id)->update(
            $data + ['updated_at' => now()]
        );

        AuditLog::record(
            'work_log_updated',
            $request->user()->id,
            null,
            Arr::only((array) $old, ['unit', 'log_date', 'description']),
            ['id' => $id] + $data
        );

        return DB::table('work_logs')->where('id', $id)
            ->first(['id', 'unit', 'log_date', 'description']);
    }

    public function destroyLog(Request $request, int $id)
    {
        $this->can($request, 'update');

        $old = $this->log($id);

        DB::table('work_logs')->where('id', $id)->delete();

        AuditLog::record(
            'work_log_deleted',
            $request->user()->id,
            null,
            Arr::only((array) $old, ['unit', 'log_date', 'description'])
        );

        return ['message' => 'Deleted'];
    }

    /*
    |--------------------------------------------------------------------------
    | Report Validation
    |--------------------------------------------------------------------------
    */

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
        return array_values(array_filter(
            array_map(fn ($s) => trim((string) $s), $list),
            fn ($s) => $s !== ''
        ));
    }

    private function present(object $row): array
    {
        $out = (array) $row;

        foreach (self::LISTS as $list) {
            $decoded = json_decode((string) ($out[$list] ?? '[]'), true);

            $out[$list] = is_array($decoded)
                ? array_values($decoded)
                : [];
        }

        unset($out['created_by']);

        return $out;
    }

    private function find(string $unit, string $month)
    {
        return DB::table('monthly_reports')
            ->where('unit', $unit)
            ->where('report_month', $month)
            ->first();
    }

    /*
    |--------------------------------------------------------------------------
    | Report List
    |--------------------------------------------------------------------------
    */

    public function index(Request $request)
    {
        $this->can($request, 'view');

        return DB::table('monthly_reports')
            ->orderByDesc('report_month')
            ->orderBy('unit')
            ->get([
                'id',
                'unit',
                'report_month',
                'submit_month',
                'status',
                'updated_at',
            ]);
    }

    /*
    |--------------------------------------------------------------------------
    | Show Monthly Report
    |--------------------------------------------------------------------------
    */

    public function show(Request $request, string $unit, string $month)
    {
        $this->can($request, 'view');

        abort_unless(
            in_array($unit, ['it_office', 'it_faculty'], true),
            404
        );

        abort_unless(
            preg_match(self::MONTH, $month),
            404
        );

        $row = $this->find($unit, $month);

        return [
            'report' => $row
                ? $this->present($row)
                : null,

            'defaults' => $this->reportDefaults($unit),
        ];
    }

    /*
    |--------------------------------------------------------------------------
    | Save Monthly Report
    |--------------------------------------------------------------------------
    */

    public function save(Request $request, string $unit, string $month)
    {
        abort_unless(
            in_array($unit, ['it_office', 'it_faculty'], true),
            404
        );

        abort_unless(
            preg_match(self::MONTH, $month),
            404
        );

        $old = $this->find($unit, $month);

        $this->can($request, $old ? 'update' : 'create');

        $data = $request->validate($this->reportRules());

        if (
            $old &&
            $old->status === 'final' &&
            ! $request->user()->hasRole('admin')
        ) {
            abort(403, 'This report is final. Ask an admin to reopen it.');
        }

        $row = Arr::except($data, self::LISTS);

        foreach (self::LISTS as $list) {
            $row[$list] = json_encode(
                $this->items($data[$list]),
                JSON_UNESCAPED_UNICODE
            );
        }

        if ($old) {
            DB::table('monthly_reports')
                ->where('id', $old->id)
                ->update($row + ['updated_at' => now()]);

            $id = $old->id;
        } else {
            $id = DB::table('monthly_reports')->insertGetId(
                $row + [
                    'unit' => $unit,
                    'report_month' => $month,
                    'created_by' => $request->user()->id,
                    'created_at' => now(),
                    'updated_at' => now(),
                ]
            );
        }

        AuditLog::record(
            $old ? 'monthly_report_updated' : 'monthly_report_created',
            $request->user()->id,
            null,
            $old ? Arr::only((array) $old, ['status', 'submit_month']) : null,
            [
                'id' => $id,
                'unit' => $unit,
                'month' => $month,
                'status' => $data['status'],
            ]
        );

        return $this->present(
            DB::table('monthly_reports')->where('id', $id)->first()
        );
    }

    /*
    |--------------------------------------------------------------------------
    | Delete Monthly Report
    |--------------------------------------------------------------------------
    */

    public function destroy(Request $request, int $id)
    {
        abort_unless($request->user()->hasRole('admin'), 403);

        $old = DB::table('monthly_reports')
            ->where('id', $id)
            ->first() ?? abort(404);

        DB::table('monthly_reports')->where('id', $id)->delete();

        AuditLog::record(
            'monthly_report_deleted',
            $request->user()->id,
            null,
            Arr::only((array) $old, ['unit', 'report_month', 'status'])
        );

        return ['message' => 'Deleted'];
    }

    /*
    |--------------------------------------------------------------------------
    | Suggestions From Other Modules
    |--------------------------------------------------------------------------
    */

    public function suggestions(Request $request)
    {
        $this->can($request, 'view');

        $data = $request->validate([
            'month' => ['required', 'regex:' . self::MONTH],
        ]);

        [$from, $to] = $this->range($data['month']);

        $between = fn (string $table, string $column) =>
            DB::table($table)->whereBetween($column, [$from, $to]);

        $out = [
            'repairs' => null,
            'documents_in' => null,
            'documents_out' => null,
            'expenses' => null,
            'inspections' => null,
            'inventory_purchases' => null,
        ];

        if (Schema::hasTable('repair_tickets')) {
            $groups = $between('repair_tickets', 'completed_at')
                ->selectRaw('requester_type, COUNT(*) as total')
                ->groupBy('requester_type')
                ->pluck('total', 'requester_type');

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
                'done' => $between('documents_out', 'sent_date')
                    ->where('status', 'done')
                    ->count(),
            ];
        }

        if (Schema::hasTable('expenses')) {
            $sum = $between('expenses', 'purchase_date')
                ->selectRaw('COUNT(*) as items, COALESCE(SUM(quantity * price), 0) as total')
                ->first();

            $out['expenses'] = [
                'items' => (int) $sum->items,
                'total' => round((float) $sum->total, 2),
            ];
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