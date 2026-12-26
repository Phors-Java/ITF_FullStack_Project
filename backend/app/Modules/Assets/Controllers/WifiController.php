<?php

namespace App\Modules\Assets\Controllers;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class WifiController extends Controller
{
    private function authorizePermission(Request $request, string $action): void
    {
        abort_unless(
            $request->user()->hasPermission('speed_logs.' . $action),
            403,
            'You do not have permission to manage WiFi.'
        );
    }

    public function floors(Request $request)
    {
        $this->authorizePermission($request, 'view');

        return DB::table('wifi_floors')
            ->orderBy('name')
            ->get();
    }

    public function storeFloor(Request $request)
    {
        $this->authorizePermission($request, 'create');

        $data = $request->validate([
            'name' => [
                'required',
                'string',
                'max:100',
                'unique:wifi_floors,name',
            ],
        ]);

        $id = DB::table('wifi_floors')->insertGetId([
            'name' => trim($data['name']),
            'is_active' => true,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        AuditLog::record(
            'wifi_floor_created',
            $request->user()->id,
            null,
            null,
            ['id' => $id, 'name' => trim($data['name'])]
        );

        return response()->json(['id' => $id], 201);
    }

    public function updateFloor(Request $request, int $id)
    {
        $this->authorizePermission($request, 'update');

        $floor = DB::table('wifi_floors')->find($id);
        abort_unless($floor, 404, 'Floor not found.');

        $data = $request->validate([
            'name' => [
                'required',
                'string',
                'max:100',
                Rule::unique('wifi_floors', 'name')->ignore($id),
            ],
        ]);

        DB::table('wifi_floors')->where('id', $id)->update([
            'name' => trim($data['name']),
            'updated_at' => now(),
        ]);

        AuditLog::record(
            'wifi_floor_updated',
            $request->user()->id,
            null,
            (array) $floor,
            ['id' => $id, 'name' => trim($data['name'])]
        );

        return ['id' => $id];
    }

    public function toggleFloor(Request $request, int $id)
    {
        $this->authorizePermission($request, 'update');

        $floor = DB::table('wifi_floors')->find($id);
        abort_unless($floor, 404, 'Floor not found.');

        $active = ! (bool) $floor->is_active;

        DB::table('wifi_floors')->where('id', $id)->update([
            'is_active' => $active,
            'updated_at' => now(),
        ]);

        AuditLog::record(
            $active ? 'wifi_floor_enabled' : 'wifi_floor_disabled',
            $request->user()->id,
            null,
            (array) $floor,
            ['id' => $id, 'is_active' => $active]
        );

        return ['id' => $id, 'is_active' => $active];
    }

    public function checkItems(Request $request)
    {
        $this->authorizePermission($request, 'view');

        $request->validate([
            'floor_id' => 'required|integer|exists:wifi_floors,id',
        ]);

        return DB::table('wifi_check_items')
            ->where('floor_id', $request->floor_id)
            ->orderBy('sort_order')
            ->orderBy('id')
            ->get();
    }

    public function storeCheckItem(Request $request)
    {
        $this->authorizePermission($request, 'create');

        $data = $request->validate([
            'floor_id' => 'required|integer|exists:wifi_floors,id',
            'name' => 'required|string|max:150',
            'description' => 'nullable|string|max:1000',
            'sort_order' => 'nullable|integer|min:0',
            'input_type' => 'required|in:number,status,text',
            'unit' => 'nullable|string|max:30',
        ]);

        $floor = DB::table('wifi_floors')
            ->where('id', $data['floor_id'])
            ->where('is_active', true)
            ->first();

        abort_unless($floor, 422, 'Selected floor is disabled.');

        $unit = $data['input_type'] === 'number'
            ? (isset($data['unit']) ? trim((string) $data['unit']) : null)
            : null;
        if ($unit === '') {
            $unit = null;
        }

        $id = DB::table('wifi_check_items')->insertGetId([
            'floor_id' => $data['floor_id'],
            'name' => trim($data['name']),
            'description' => $data['description'] ?? null,
            'sort_order' => $data['sort_order'] ?? 0,
            'input_type' => $data['input_type'],
            'unit' => $unit,
            'is_active' => true,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        AuditLog::record(
            'wifi_check_item_created',
            $request->user()->id,
            null,
            null,
            ['id' => $id] + $data + ['unit' => $unit]
        );

        return response()->json(['id' => $id], 201);
    }

    public function updateCheckItem(Request $request, int $id)
    {
        $this->authorizePermission($request, 'update');

        $item = DB::table('wifi_check_items')->find($id);
        abort_unless($item, 404, 'Checklist item not found.');

        $data = $request->validate([
            'name' => 'required|string|max:150',
            'description' => 'nullable|string|max:1000',
            'sort_order' => 'nullable|integer|min:0',
            'input_type' => 'required|in:number,status,text',
            'unit' => 'nullable|string|max:30',
        ]);

        $unit = $data['input_type'] === 'number'
            ? (isset($data['unit']) ? trim((string) $data['unit']) : null)
            : null;
        if ($unit === '') {
            $unit = null;
        }

        DB::table('wifi_check_items')
            ->where('id', $id)
            ->update([
                'name' => trim($data['name']),
                'description' => $data['description'] ?? null,
                'sort_order' => $data['sort_order'] ?? $item->sort_order,
                'input_type' => $data['input_type'],
                'unit' => $unit,
                'updated_at' => now(),
            ]);

        AuditLog::record(
            'wifi_check_item_updated',
            $request->user()->id,
            null,
            (array) $item,
            ['id' => $id] + $data + ['unit' => $unit]
        );

        return ['id' => $id];
    }

    public function toggleCheckItem(Request $request, int $id)
    {
        $this->authorizePermission($request, 'update');

        $item = DB::table('wifi_check_items')->find($id);
        abort_unless($item, 404, 'Checklist item not found.');

        $active = ! (bool) $item->is_active;

        DB::table('wifi_check_items')
            ->where('id', $id)
            ->update([
                'is_active' => $active,
                'updated_at' => now(),
            ]);

        AuditLog::record(
            $active ? 'wifi_check_item_enabled' : 'wifi_check_item_disabled',
            $request->user()->id,
            null,
            (array) $item,
            ['id' => $id, 'is_active' => $active]
        );

        return ['id' => $id, 'is_active' => $active];
    }

    /**
     * Get daily checklist for a floor, date and shift.
     */
    public function dailyChecks(Request $request)
    {
        $this->authorizePermission($request, 'view');

        $data = $request->validate([
            'floor_id' => 'required|integer|exists:wifi_floors,id',
            'check_date' => 'required|date',
            'shift' => 'required|in:morning,afternoon,evening',
        ]);

        $floor = DB::table('wifi_floors')->find($data['floor_id']);
        abort_unless($floor, 404, 'Floor not found.');

        return DB::table('wifi_check_items as i')
            ->leftJoin('wifi_daily_checks as d', function ($join) use ($data) {
                $join->on('d.check_item_id', '=', 'i.id')
                    ->where('d.floor_id', '=', $data['floor_id'])
                    ->where('d.check_date', '=', $data['check_date'])
                    ->where('d.shift', '=', $data['shift']);
            })
            ->where('i.floor_id', $data['floor_id'])
            ->select([
                'i.id as check_item_id',
                'i.name as item_name',
                'i.description',
                'i.sort_order',
                'i.is_active',
                'i.input_type as configured_input_type',
                'i.unit as configured_unit',
                'd.id as daily_check_id',
                'd.status',
                'd.value',
                'd.input_type',
                'd.unit',
                'd.note',
                'd.inspector_name',
                'd.checked_at',
            ])
            ->orderBy('i.sort_order')
            ->orderBy('i.id')
            ->get();
    }

    /**
     * Save or update daily checklist results with input-type snapshots.
     */
    public function saveDailyChecks(Request $request)
    {
        $this->authorizePermission($request, 'update');

        $data = $request->validate([
            'floor_id' => 'required|integer|exists:wifi_floors,id',
            'check_date' => 'required|date',
            'shift' => 'required|in:morning,afternoon,evening',
            'inspector_name' => 'nullable|string|max:150',
            'checks' => 'required|array|min:1',
            'checks.*.check_item_id' => [
                'required',
                'integer',
                'distinct',
                'exists:wifi_check_items,id',
            ],
            'checks.*.status' => 'present|nullable|in:good,bad',
            'checks.*.value' => 'nullable|string|max:1000',
            'checks.*.note' => 'nullable|string|max:2000',
        ]);

        $floor = DB::table('wifi_floors')
            ->where('id', $data['floor_id'])
            ->where('is_active', true)
            ->first();

        abort_unless($floor, 422, 'Selected floor is disabled.');

        return DB::transaction(function () use ($request, $data, $floor) {
            $saved = [];

            foreach ($data['checks'] as $check) {
                $item = DB::table('wifi_check_items')
                    ->where('id', $check['check_item_id'])
                    ->where('floor_id', $floor->id)
                    ->where('is_active', true)
                    ->first();

                abort_unless(
                    $item,
                    422,
                    'Checklist item is invalid, disabled or belongs to another floor.'
                );

                $inputType = $item->input_type ?: 'status';
                $rawValue = array_key_exists('value', $check) && $check['value'] !== null
                    ? trim((string) $check['value'])
                    : null;

                if ($rawValue === '') {
                    $rawValue = null;
                }

                if ($inputType === 'number' && $rawValue !== null) {
                    abort_unless(is_numeric($rawValue), 422, 'Numeric checklist value must be a valid number.');
                }

                $status = $inputType === 'status'
                    ? ($check['status'] ?? null)
                    : ($check['status'] ?? null);

                $unit = $inputType === 'number' ? $item->unit : null;

                $hasEntry = $status !== null || $rawValue !== null;

                $key = [
                    'floor_id' => $floor->id,
                    'check_item_id' => $item->id,
                    'check_date' => $data['check_date'],
                    'shift' => $data['shift'],
                ];

                $old = DB::table('wifi_daily_checks')
                    ->where($key)
                    ->first();

                $values = [
                    'floor_name' => $floor->name,
                    'item_name' => $item->name,
                    'input_type' => $inputType,
                    'unit' => $unit,
                    'value' => $inputType === 'status' ? null : $rawValue,
                    'status' => $status,
                    'note' => $check['note'] ?? null,
                    'inspector_name' => $data['inspector_name'] ?? null,
                    'checked_at' => $hasEntry ? now() : null,
                    'updated_by' => $request->user()->id,
                    'updated_at' => now(),
                ];

                if ($old) {
                    DB::table('wifi_daily_checks')
                        ->where('id', $old->id)
                        ->update($values);

                    AuditLog::record(
                        'wifi_daily_check_updated',
                        $request->user()->id,
                        null,
                        (array) $old,
                        $values
                    );

                    $id = $old->id;
                } else {
                    $id = DB::table('wifi_daily_checks')->insertGetId(
                        $key + $values + [
                            'created_by' => $request->user()->id,
                            'created_at' => now(),
                        ]
                    );

                    AuditLog::record(
                        'wifi_daily_check_created',
                        $request->user()->id,
                        null,
                        null,
                        ['id' => $id] + $key + $values
                    );
                }

                $saved[] = $id;
            }

            return [
                'message' => 'Daily checklist saved successfully.',
                'saved_count' => count($saved),
                'ids' => $saved,
            ];
        });
    }

    /**
     * View daily checklist history.
     */
    public function dailyCheckHistory(Request $request)
    {
        $this->authorizePermission($request, 'view');

        $data = $request->validate([
            'floor_id' => 'required|integer|exists:wifi_floors,id',
            'from' => 'nullable|date',
            'to' => 'nullable|date|after_or_equal:from',
            'shift' => 'nullable|in:morning,afternoon,evening',
            'status' => 'nullable|in:good,bad',
        ]);

        $query = DB::table('wifi_daily_checks')
            ->where('floor_id', $data['floor_id']);

        if (!empty($data['from'])) {
            $query->whereDate('check_date', '>=', $data['from']);
        }

        if (!empty($data['to'])) {
            $query->whereDate('check_date', '<=', $data['to']);
        }

        if (!empty($data['shift'])) {
            $query->where('shift', $data['shift']);
        }

        if (!empty($data['status'])) {
            $query->where('status', $data['status']);
        }

        return $query
            ->orderByDesc('check_date')
            ->orderBy('shift')
            ->orderBy('id')
            ->paginate(50);
    }
}