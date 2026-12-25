<?php

namespace App\Modules\Assets\Controllers;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class DataController extends Controller
{
    private function config(Request $request, string $resource, string $action): array
    {
        $qty = ['qty_total' => 'required|integer|min:0', 'qty_broken' => 'required|integer|min:0|lte:qty_total', 'note' => 'nullable|string|max:255'];
        $all = [
            'equipment' => ['equipment', 'assets', ['floor' => 'required|string|max:50', 'name' => 'required|string|max:100', 'qty_repairable' => 'required|integer|min:0'] + $qty],
            'labs' => ['lab_items', 'labs', ['lab' => 'required|in:LAB1,LAB2', 'item' => 'required|string|max:100'] + $qty],
            'events' => ['events', 'events', [
                'title' => 'required|string|max:255',
                'event_date' => 'required|date',
                'due_date' => 'required|date',
                'status' => 'required|in:planned,designing,done',
                'note' => 'nullable|string|max:255',
            ]],
            
            'speed' => ['speed_logs', 'speed_logs', [
                'floor' => 'required|string|max:50',
                'download_mbps' => 'required|numeric|between:0,100000',
                'upload_mbps' => 'required|numeric|between:0,100000',
                'ping_ms' => 'required|integer|min:0',
                'measured_at' => 'required|date',

                // Network Details
                'subnet_mask' => 'nullable|string|max:50',
                'ip_address' => 'nullable|ip',
                'gateway' => 'nullable|ip',
                'dns_server' => 'nullable|string|max:100',
                'router_name' => 'nullable|string|max:150',

                'note' => 'nullable|string|max:255',
            ]],
        ];
        abort_unless(isset($all[$resource]), 404);
        abort_unless($request->user()->hasPermission($all[$resource][1] . '.' . $action), 403);

        return $all[$resource];
    }

    public function index(Request $request, string $resource)
    {
        [$table] = $this->config($request, $resource, 'view');

        return DB::table($table)->orderByDesc('id')->get();
    }

    public function store(Request $request, string $resource)
    {
        [$table, , $rules] = $this->config($request, $resource, 'create');
        $data = $request->validate($rules);
        abort_if(isset($data['qty_repairable']) && $data['qty_repairable'] + $data['qty_broken'] > $data['qty_total'], 422, 'Broken quantity is more than total');
        $id = DB::table($table)->insertGetId($data + ['created_at' => now(), 'updated_at' => now()]);
        AuditLog::record("{$resource}_created", $request->user()->id, null, null, ['id' => $id] + $data);

        return response()->json(['id' => $id], 201);
    }

    public function update(Request $request, string $resource, int $id)
    {
        [$table, , $rules] = $this->config($request, $resource, 'update');
        $data = $request->validate($rules);
        abort_if(isset($data['qty_repairable']) && $data['qty_repairable'] + $data['qty_broken'] > $data['qty_total'], 422, 'Broken quantity is more than total');
        $old = DB::table($table)->find($id);
        abort_unless($old, 404);
        DB::table($table)->where('id', $id)->update($data + ['updated_at' => now()]);
        AuditLog::record("{$resource}_updated", $request->user()->id, null, (array) $old, ['id' => $id] + $data);

        return ['id' => $id];
    }
}